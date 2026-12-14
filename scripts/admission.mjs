// Trusted checkouts only. A clean child environment is not a sandbox.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';
import { provider, tag } from './replacement-lab/provider.mjs';

const [checkout, sha, scope] = process.argv.slice(2);
assert.ok((process.argv.length === 4 || (process.argv.length === 5 && scope === '--immutable-only')) &&
  isAbsolute(checkout) && /^[0-9a-f]{40}$/.test(sha),
  'usage: node scripts/admission.mjs /absolute/action-checkout FULL_COMMIT_SHA [--immutable-only]');
assert.equal(process.versions.node.split('.')[0], '24', 'use the action runtime: Node 24');
const git = (...args) => execFileSync('git', ['--no-replace-objects', '-C', checkout, ...args],
  { encoding: 'utf8', env: { PATH: process.env.PATH } }).trim();
assert.equal(git('rev-parse', 'HEAD'), sha);
async function committed(path) {
  const bytes = await readFile(join(checkout, path));
  const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
  assert.equal(blob, git('rev-parse', `${sha}:${path}`), `checkout differs: ${path}`);
  return bytes;
}
const manifest = (await committed('action.yml')).toString();
assert.match(manifest, /^runs:\s*\n\s+using:\s*['"]?node24['"]?\s*\n\s+main:\s*['"]?dist\/index\.js['"]?\s*$/m);
const bundle = await committed('dist/index.js');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
console.log(JSON.stringify({ sha, node: process.version, bundle_sha256: hash(bundle) }));

const width = 8;
const repo = 'fixture/study';
const base = `/repos/${repo}/releases`;
const assets = `${base}/71/assets`;
const dir = await mkdtemp(join(tmpdir(), 'qualify-admission-'));
const output = join(dir, 'output');
const token = `synthetic-${randomUUID()}`;
const small = [], streams = [];
const bytes = new Map();

async function invoke(origin, files, { observe, attach, inputs } = {}) {
  await writeFile(output, '');
  const child = spawn(process.execPath, ['--require', join(import.meta.dirname, 'admission-trace.cjs'), 'index.js'], {
    cwd: dir, timeout: 10000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    env: { HOME: dir, GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: repo,
      GITHUB_SERVER_URL: origin, GITHUB_API_URL: origin, GITHUB_GRAPHQL_URL: `${origin}/graphql`,
      GITHUB_REF: `refs/tags/${tag}`, INPUT_TAG_NAME: tag, INPUT_TOKEN: token, INPUT_FILES: files.join('\n'),
      INPUT_OVERWRITE_FILES: 'true', INPUT_FAIL_ON_UNMATCHED_FILES: 'true', ...inputs },
  });
  attach?.(child);
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', part => { log += part; });
  if (observe) createInterface({ input: child.stdio[3] }).on('line', observe);
  else child.stdio[3].resume();
  const [code, signal] = await once(child, 'close');
  const text = await readFile(output, 'utf8');
  assert.ok(!log.includes(token) && !text.includes(token), 'credential appeared in action output');
  const errors = [...log.matchAll(/^::error(?: [^:]*)?::(.*)$/gm)].map(match => match[1]);
  return { code, signal, text, errors, unresolved:/unresolved replacement of original asset IDs/.test(log) };
}

function outputs(text) {
  return Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)].map(m => [m[1], m[3]]));
}

async function boundary(scenario, files, { status, immutable, skip, metadata, missing } = {}) {
  const originals = new Map(files.map((name, i) => [100 + i, name]));
  if (missing) originals.delete(100);
  const deleted = new Set(), attempted = new Set(), committed = new Map();
  const writes = [], pending = [];
  const lost = status === 'lost';
  const message = `admission-rejected-${status}`;
  let origin, violation, lateDelete, first, timer;
  let starts = 0, peak = 0, confirmed = 0, uploads = 0, afterFailure = 0, afterBody = 0;
  let observed = false, complete = false, drained = 0, beforeBody = 0;
  let failureAt, lastDeleteAt, bodyAt;
  const seed = ([id, name]) => ({ id, name, size: 1, state: 'uploaded', browser_download_url: `${origin}/download/${id}` });
  const release = () => ({ id: 71, tag_name: tag, name: tag, draft: !immutable, immutable: !!immutable,
    body: 'original notes', prerelease: false, target_commitish: 'main', html_url: `${origin}/release`,
    upload_url: `${origin}${assets}{?name,label}`, assets: [...originals].map(seed) });
  function reply(res, code, data) {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(data));
  }
  function accept({ name, raw, res }) {
    committed.set(name, raw);
    reply(res, 201, { id: 1000 + committed.size, name, size: raw.length, state: 'uploaded', digest: `sha256:${hash(raw)}` });
  }

  // Freeze a full cohort: seven POSTs waiting for receipts, one DELETE already
  // applied but not acknowledged. No success can release a slot before the
  // client actually sees the negative headers (or the dropped connection).
  function inject() {
    if (!lateDelete || pending.length !== width - 1 || first) return;
    first = pending.shift();
    if (lost) {
      committed.set(first.name, first.raw);
      first.res.destroy();
    } else {
      first.res.writeHead(status, { 'content-type': 'application/json', ...(status === 429 && { 'retry-after': '120' }) });
      first.res.flushHeaders();
    }
  }
  function observe(event) {
    if (event === 'delete') {
      peak = Math.max(peak, ++starts - confirmed);
      lastDeleteAt = performance.now();
      if (observed) afterFailure++;
      if (complete) afterBody++;
    } else if (event === 'upload') {
      uploads++;
      if (complete) drained++;
    } else if (event === (lost ? 'lost' : `headers:${status}`)) {
      observed = true;
      failureAt = performance.now();
      for (const peer of pending) accept(peer);
    } else if (event === 'body:201') {
      confirmed++;
      if (confirmed === width - 2) {
        if (lost) reply(lateDelete, 204);
        else {
          // Leave the queue runnable while the original diagnostic is in flight.
          timer = setTimeout(() => first.res.end(JSON.stringify({ message })), 100);
        }
      }
    } else if (event === `body:${status}`) {
      complete = true;
      bodyAt = performance.now();
      beforeBody = confirmed;
      reply(lateDelete, 204);
    }
    if (event === 'lost') complete = true;
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, origin);
      const path = url.pathname;
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      assert.ok([`token ${token}`, `bearer ${token}`].includes(req.headers.authorization?.toLowerCase()), 'missing fixture auth');
      if (req.method === 'GET' && path === `${base}/tags/${tag}`) {
        return immutable ? reply(res, 200, release()) : reply(res, 404, { message: 'draft' });
      }
      if (req.method === 'POST' && path === '/graphql') return reply(res, 200, { data: { repository: { releases: {
        nodes: [{ databaseId: 71, tagName: tag }], pageInfo: { hasNextPage: false, endCursor: null },
      } } } });
      if (req.method === 'GET' && path === `${base}/71`) return reply(res, 200, release());
      if (req.method === 'GET' && path === assets) return reply(res, 200, release().assets);
      writes.push(`${req.method} ${path}`);
      if (immutable) return reply(res, 422, { message: 'provider refused mutation' });
      if (req.method === 'DELETE' && path.startsWith(`${base}/assets/`)) {
        const name = originals.get(Number(path.split('/').at(-1)));
        assert.ok(name && !deleted.has(name), 'stale or repeated DELETE');
        deleted.add(name);
        if (deleted.size !== width) return reply(res, 204);
        lateDelete = res;
        return inject();
      }
      assert.equal(`${req.method} ${path}`, `POST ${assets}`, 'unexpected mutation or publication');
      const name = url.searchParams.get('name');
      assert.ok(deleted.has(name) && !attempted.has(name), 'unexpected or replayed POST');
      attempted.add(name);
      const raw = Buffer.concat(chunks);
      assert.deepEqual(raw, bytes.get(name));
      const item = { name, raw, res };
      if (first) return accept(item);
      pending.push(item);
      inject();
    } catch (error) {
      violation ??= error;
      res.destroy();
    }
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    const { code, signal, errors, text, unresolved } = await invoke(origin, files, { observe, inputs: {
      ...(skip && { INPUT_OVERWRITE_FILES: 'false' }), ...(metadata && { INPUT_BODY: 'edited notes' }),
    } });
    console.log(JSON.stringify({ scenario, code, signal, errors, writes: writes.length, starts, peak, uploads,
      unresolved, lastDeleteRelativeMs: lastDeleteAt-failureAt, errorBodyDelayMs: bodyAt-failureAt,
      afterFailure, afterBody, beforeBody, drained, confirmed, stored: committed.size, queued: files.length - starts }));
    if (violation) throw violation;
    assert.equal(signal, null, 'bundle did not settle');
    if (immutable) assert.deepEqual(writes, [], 'immutable preflight must precede even the metadata PATCH');
    if (skip && !missing) {
      assert.equal(code, 0);
      assert.deepEqual(errors, []);
      const result = outputs(text);
      assert.equal(result.id, '71');
      assert.deepEqual(JSON.parse(result.assets), []);
      return;
    }
    assert.equal(code, 1);
    assert.equal(text, '', 'failed action emitted outputs');
    assert.equal(errors.length, 1, 'expected one final diagnostic');
    if (immutable) return assert.match(errors[0], /immutable release/i);
    if (lost) assert.match(errors[0], /fetch failed|other side closed|socket hang up|ECONNRESET/i);
    else assert.ok(errors[0].includes(message), 'lost the original provider error');
    assert.ok(observed && complete, 'missing client failure observation');
    assert.ok(unresolved, 'missing recovery diagnostic');
    assert.equal(afterFailure, 0, 'new DELETE after client observed upload failure');
    assert.equal(afterBody, 0);
    assert.equal(peak, width);
    assert.equal(starts, width);
    assert.equal(deleted.size, width);
    assert.deepEqual(attempted, deleted, 'acknowledged deletions must drain');
    assert.equal(uploads, width);
    assert.equal(drained, 1, 'last admitted DELETE must still get its POST');
    if (!lost) assert.equal(beforeBody, width - 2);
    assert.equal(confirmed, width - 1);
    assert.equal(committed.size, lost ? width : width - 1);
    assert.equal(committed.has(first.name), lost);
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}

async function queueControls() {
  const inputs = new Map();
  for (const name of small) {
    const prior = join(dir, `prior-${name}`);
    const old = Buffer.alloc(bytes.get(name).length, 255);
    await writeFile(prior, old);
    inputs.set(name, { prior, size: old.length, oldSha: `sha256:${hash(old)}`, sha: `sha256:${hash(bytes.get(name))}` });
  }
  // Without a fault all three waves must complete, not just the first eight.
  const healthy = await provider(dir, inputs, { kind: 'replace', frontier: true, draft: true, ms: 2 });
  try {
    const result = await invoke(healthy.origin, small);
    assert.equal(result.code, 0, JSON.stringify(result.errors));
    assert.deepEqual(result.errors, []);
    const state = await healthy.inspect(outputs(result.text));
    console.log(JSON.stringify({ scenario: 'healthy-queue', ...state }));
    assert.ok(state.peakExposed <= width);
    assert.equal(state.publications, 1);
    assert.equal(state.deleted, inputs.size);
    assert.equal(state.downloaded, inputs.size);
    assert.equal(state.unchangedIds, 0);
  } finally { healthy.close(); }

  for (const stress of ['late-digest','reject-wave']) {
    const failed = await provider(dir, inputs, {kind:'replace', frontier:true, draft:true, ms:2, stress});
    try {
      const result = await invoke(failed.origin, small);
      const state = await failed.inspect(undefined);
      console.log(JSON.stringify({scenario:stress, ...state}));
      assert.equal(result.code,1);
      assert.equal(result.text,'');
      assert.equal(result.unresolved,true);
      assert.match(result.errors[0],stress==='late-digest' ? /SHA-256 mismatch/ : /rejected cohort/);
      assert.equal(state.publications,0);
      assert.equal(state.draft,true);
      assert.ok(state.deleted>0 && state.deleted<=width);
      assert.equal(state.missing+state.corrupt,state.deleted);
      assert.equal(state.downloaded+state.missing,inputs.size);
    } finally {failed.close();}
  }

  // A per-invocation ceiling is not a cumulative loss bound. Keep the real
  // provider state, rotate the input order, and verify every surviving download.
  const api = await provider(dir, inputs, { kind: 'replace', frontier: true, stress: 'kill-wave', width });
  try {
    let previous = 0;
    for (const attempt of [1, 2]) {
      const offset = (attempt - 1) * width;
      const files = small.slice(offset).concat(small.slice(0, offset));
      const result = await invoke(api.origin, files, { attach: api.attach });
      const state = await api.inspect(undefined, attempt === 1, false, true);
      console.log(JSON.stringify({ scenario: 'termination', attempt, signal: result.signal, ...state }));
      assert.equal(result.signal, 'SIGKILL');
      assert.equal(result.text, '');
      assert.equal(state.killedByProvider, true);
      assert.equal(state.deleted, width);
      assert.equal(state.inheritedGone, previous);
      assert.equal(state.gone, previous + width - (state.operations.upload ?? 0));
      assert.equal(state.missing, state.gone);
      assert.equal(state.downloaded + state.missing, inputs.size);
      previous = state.gone;
    }
  } finally { api.close(); }
}

try {
  await writeFile(join(dir, 'index.js'), bundle);
  for (const list of [small, streams]) {
    for (let i = 0; i < width * 3; i++) {
      const name = `${list === small ? 'small' : 'stream'}-${i}.bin`;
      const data = Buffer.alloc(list === small ? 64 : 32768, i);
      await writeFile(join(dir, name), data);
      bytes.set(name, data);
      list.push(name);
    }
  }
  const failures = [];
  for (const [scenario, files, options] of [
    ['delayed-429', small, { status: 429 }],
    ['delayed-403', streams, { status: 403 }],
    ['delayed-503', [...small, ...streams], { status: 503 }],
    ['lost-receipt', small, { status: 'lost' }],
    ['immutable-metadata', small, { immutable: true, metadata: true }],
    ['immutable-overwrite', small, { immutable: true }],
    ['immutable-new-file', small, { immutable: true, skip: true, missing: true }],
    ['immutable-skip', small, { immutable: true, skip: true }],
  ]) {
    if (scope === '--immutable-only' && !options.immutable) continue;
    try { await boundary(scenario, files, options); }
    catch (error) { failures.push(`${scenario}: ${error.message}`); }
  }
  if (!scope) await queueControls();
  if (failures.length) throw new Error(failures.join('\n'));
} finally {
  await rm(dir, { recursive: true, force: true });
}
