// Trusted checkouts only. This is an isolated API fixture, not a sandbox for unreviewed code.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';

const [checkout, sha] = process.argv.slice(2);
assert.ok(process.argv.length === 4 && isAbsolute(checkout) && /^[0-9a-f]{40}$/.test(sha),
  'usage: node scripts/faults.mjs /absolute/action-checkout FULL_COMMIT_SHA');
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
const declared = manifest.split(/^outputs:\s*$/m)[1].split(/^runs:/m)[0];
const lifecycle = /^  created:/m.test(declared);
const finalBody = /^  body:/m.test(declared);
assert.equal(lifecycle, /^  tag_name:/m.test(declared));
assert.match(manifest,
  /^runs:\s*\n\s+using:\s*['"]?node24['"]?\s*\n\s+main:\s*['"]?dist\/index\.js['"]?\s*$/m);
const bundle = await committed('dist/index.js');
console.log(JSON.stringify({ sha, node: process.version, bundle_sha256: createHash('sha256').update(bundle).digest('hex') }));

const token = `synthetic-${randomUUID()}`;
const tag = `faults-${randomUUID()}`;
const repo = 'fixture/faults';
const base = `/repos/${repo}/releases`;
const id = 71;
const lookup = `GET ${base}/tags/${tag}`;
const hydrate = `GET ${base}/${id}`;
const patch = `PATCH ${base}/${id}`;
const graph = 'POST /graphql';
const reset = 'reset';
const networkError = /fetch failed|other side closed|socket hang up|ECONNRESET/i;
const draftDiscovery = ['lookup:404', 'graph:200', 'hydrate:200'];
const dir = await mkdtemp(join(tmpdir(), 'qualify-faults-'));
const output = join(dir, 'output');
let origin, respond, violation;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const [status, data, headers] = respond(`${req.method} ${url.pathname}`, url, Buffer.concat(chunks), req.headers);
    if (status === reset) return req.socket.destroy(); // Fully received, no response delivered.
    res.writeHead(status, { 'content-type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json',
      'x-github-request-id': 'FIXTURE', ...headers });
    res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
  } catch (error) {
    // Report assertions in the caller, where the finally block still cleans up.
    violation ??= error;
    res.writeHead(400);
    res.end();
  }
});

function release(draft, body = 'original') {
  return { id, tag_name: tag, name: tag, body, draft, prerelease: false, target_commitish: 'main',
    html_url: `${origin}/release/${id}`, upload_url: `${origin}${base}/${id}/assets{?name,label}`, assets: [] };
}
function inventory(raw, exists) {
  const { query, variables } = JSON.parse(raw);
  assert.match(query, /\breleases\s*\(/);
  assert.deepEqual(variables, { owner: 'fixture', repo: 'faults', cursor: null });
  return { data: { repository: { releases: { nodes: exists ? [{ databaseId: id, tagName: tag }] : [],
    pageInfo: { hasNextPage: false, endCursor: null } } } } };
}

async function run(scenario, route, inputs = {}) {
  const trace = [];
  const times = [];
  respond = (key, url, raw, headers) => {
    assert.ok([`token ${token}`, `bearer ${token}`].includes(headers.authorization?.toLowerCase()), 'missing fixture auth');
    if (key.startsWith('GET ') || key.startsWith('DELETE ')) assert.equal(raw.length, 0);
    const [operation, status, ...response] = route(key, url, raw, headers);
    times.push(performance.now());
    trace.push(`${operation}:${status}`);
    return [status, ...response];
  };
  await writeFile(output, '');
  const child = spawn(process.execPath, ['index.js'], { cwd: dir, timeout: 15000, killSignal: 'SIGKILL',
    stdio: ['ignore', 'pipe', 'pipe'], env: {
      HOME: dir, GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: output, GITHUB_SERVER_URL: origin,
      GITHUB_API_URL: origin, GITHUB_GRAPHQL_URL: `${origin}/graphql`, GITHUB_REPOSITORY: repo,
      GITHUB_REF: `refs/tags/${tag}`, INPUT_TAG_NAME: tag, INPUT_TOKEN: token, ...inputs,
    } });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', chunk => { log += chunk; });
  }
  const [code, signal] = await once(child, 'close');
  const errors = [...log.matchAll(/^::error(?: [^:]*)?::(.*)$/gm)].map(match => match[1]);
  const text = await readFile(output, 'utf8');
  assert.ok(!log.includes(token) && !text.includes(token), 'credential appeared in action output');
  console.log(JSON.stringify({ scenario, trace, code, signal, requests: trace.length,
    elapsed_ms: times.map(t => Math.round(t - times[0])), error: errors.at(-1) }));
  if (violation) throw violation;
  assert.equal(signal, null, `${scenario}: bundle terminated`);
  return {
    trace, times, code,
    failed(expected) {
      assert.equal(code, 1, `${scenario}: expected failure`);
      assert.equal(text, '', 'failed invocation emitted outputs');
      assert.equal(errors.length, 1, 'expected one final ::error:: diagnostic');
      assert.match(errors[0], expected);
    },
    succeeded(rel, created = false) {
      assert.equal(code, 0, `${scenario}: expected success`);
      assert.deepEqual(errors, []);
      const outputs = Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)]
        .map(([, key, , value]) => [key, value]));
      assert.equal(outputs.id, String(rel.id));
      assert.equal(outputs.url, rel.html_url);
      assert.equal(outputs.upload_url, rel.upload_url);
      if (lifecycle) {
        assert.equal(outputs.created, String(created));
        assert.equal(outputs.tag_name, rel.tag_name);
      }
      if (finalBody) assert.equal(outputs.body, rel.body ?? '');
      return JSON.parse(outputs.assets);
    },
  };
}

async function outputContract() {
  const text = 'First line\n\n第二行 🧪\n$(not a command)';
  let rel;
  const result = await run('create-draft', (key, url, raw) => {
    if (key === lookup) return ['lookup', 404, { message: 'draft not visible by tag' }];
    if (key === graph) return ['graph', 200, inventory(raw, !!rel)];
    if (key === hydrate && rel) return ['hydrate', 200, rel];
    assert.equal(key, `POST ${base}`);
    assert.equal(rel, undefined);
    const body = JSON.parse(raw);
    assert.equal(body.draft, true);
    assert.equal(body.body, text);
    rel = release(true, text);
    return ['create', 201, rel];
  }, { INPUT_DRAFT: 'true', INPUT_BODY: text });
  assert.deepEqual(result.succeeded(rel, true), []);

  const published = await run('publish-existing-draft', (key, url, raw) => {
    if (key === lookup) return ['lookup', 404, { message: 'draft' }];
    if (key === graph) return ['graph', 200, inventory(raw, true)];
    if (key === hydrate) return ['hydrate', 200, rel];
    assert.equal(key, patch);
    assert.deepEqual(JSON.parse(raw), { draft: false });
    rel = release(false, `${text}\nserver revision`);
    return ['publish', 200, rel];
  });
  assert.deepEqual(published.trace, [...draftDiscovery, 'publish:200']);
  assert.deepEqual(published.succeeded(rel), []);

  for (const [name, inputs, expected] of [
    ['generated', {INPUT_GENERATE_RELEASE_NOTES: 'true'}, text],
    ['append', {INPUT_APPEND_BODY: 'true', INPUT_BODY: text}, `original\n${text}`],
    ['limit', {INPUT_BODY: 'a'.repeat(125100)}, null],
    ['empty', {}, null],
  ]) {
    rel = release(false, name === 'empty' ? null : 'original');
    const response = await run(`body-${name}`, (key, url, raw) => {
      if (key === lookup) return ['lookup', 200, rel];
      if (key === `POST ${base}/generate-notes`) {
        assert.equal(JSON.parse(raw).tag_name, tag);
        return ['notes', 200, { name: tag, body: text }];
      }
      assert.equal(key, patch);
      const body = JSON.parse(raw).body;
      if (name === 'limit') {
        // Compare the output with the actual accepted payload on either side of the cutoff fix.
        assert.match(body, /^a{124999,125000}$/);
        if (sha === '76df9a0d4636bcedaa4271df5a97749b18adabf5') assert.equal(body.length, 124999);
        console.log(JSON.stringify({submitted_code_points: body.length}));
      } else {
        assert.equal(body, expected);
      }
      rel = release(false, body);
      return ['patch', 200, rel];
    }, inputs);
    assert.deepEqual(response.trace, ['lookup:200', ...(name === 'generated' ? ['notes:200'] : []),
      ...(name === 'empty' ? [] : ['patch:200'])]);
    assert.deepEqual(response.succeeded(rel), []);
  }
}

async function lookupFault(name, status, { transient = false, rate = false } = {}) {
  const marker = `fixture-${name}`;
  const rel = release(false);
  let attempts = 0;
  const result = await run(name, key => {
    assert.equal(key, lookup);
    if (++attempts > 1 && transient) return ['lookup', 200, rel];
    if (rate) {
      const primary = status === 403;
      const reason = primary ? 'API rate limit exceeded' : 'You have exceeded a secondary rate limit';
      return ['lookup', status, { message: `${reason}: ${marker}` },
        { 'retry-after': '1', 'x-ratelimit-remaining': primary ? '0' : '100' }];
    }
    return ['lookup', status, { message: marker }];
  });
  // Characterize the shipped retry policy. A future retry must honor Retry-After,
  // recover on the first healthy response, and never retry ordinary auth failures.
  if (transient && attempts > 1) {
    assert.deepEqual(result.trace, [`lookup:${status}`, 'lookup:200']);
    if (rate) assert.ok(result.times[1] - result.times[0] >= 990, 'ignored Retry-After');
    assert.deepEqual(result.succeeded(rel), []);
  } else {
    assert.ok(attempts >= 1 && attempts <= (status === 503 ? 3 : 1), 'unexpected lookup retry count');
    assert.deepEqual(result.trace, Array(attempts).fill(`lookup:${status}`));
    result.failed(status === reset ? networkError : new RegExp(marker));
  }
}

async function missingRepository() {
  const result = await run('repository-404', (key, url, raw) => {
    if (key === lookup) return ['lookup', 404, { message: 'missing tag' }];
    if (key === graph) {
      inventory(raw, false);
      return ['graph', 404, { message: 'no GraphQL endpoint' }];
    }
    assert.equal(key, `GET ${base}`);
    return ['list', 404, { message: 'fixture-repository-denied' }];
  });
  assert.deepEqual(result.trace, ['lookup:404', 'graph:404', 'list:404']);
  result.failed(/404.*checking existing releases.*fixture-repository-denied/);
}

async function mutation(mode) {
  const creating = mode === 'lost-create';
  let rel = creating ? undefined : release(false);
  const result = await run(mode, (key, url, raw) => {
    if (key === lookup) return rel && !rel.draft ? ['lookup', 200, rel] : ['lookup', 404, { message: 'missing tag' }];
    if (key === graph) return ['graph', 200, inventory(raw, !!rel)];
    if (key === hydrate && rel) return ['hydrate', 200, rel];
    assert.equal(key, creating ? `POST ${base}` : patch);
    const body = JSON.parse(raw);
    assert.equal(body.body, 'changed');
    if (creating) assert.equal(body.draft, true);
    const allowed = { body: 'changed', name: tag, tag_name: tag, draft: creating,
      prerelease: false, generate_release_notes: false };
    for (const field of Object.keys(body)) {
      assert.ok(Object.hasOwn(allowed, field), `unexpected mutation field: ${field}`);
      assert.equal(body[field], allowed[field]);
    }
    if (creating) assert.equal(body.tag_name, tag);
    if (mode === 'invalid-update') return ['patch', 422, { message: 'fixture-invalid-update',
      errors: [{ resource: 'Release', field: 'body', code: 'invalid' }] }];
    // Commit the mutation, then lose the response. A blind replay would duplicate the write.
    assert.notEqual(rel?.body, 'changed', 'replayed a committed mutation');
    rel = release(creating, body.body);
    return [creating ? 'create' : 'patch', reset];
  }, { INPUT_BODY: 'changed', INPUT_DRAFT: String(creating) });
  if (mode === 'invalid-update') {
    assert.deepEqual(result.trace, ['lookup:200', 'patch:422']);
    assert.deepEqual(rel, release(false));
    result.failed(/fixture-invalid-update/);
    return;
  }
  assert.deepEqual(rel, release(creating, 'changed'));
  const writesAt = result.trace.indexOf(creating ? 'create:reset' : 'patch:reset');
  if (creating) {
    assert.ok(writesAt >= 2 && writesAt <= 4);
    assert.deepEqual(result.trace.slice(0, writesAt), ['lookup:404', ...Array(writesAt - 1).fill('graph:200')]);
  } else {
    assert.deepEqual(result.trace.slice(0, writesAt), ['lookup:200']);
  }
  const reconciliation = result.trace.slice(writesAt + 1);
  if (!reconciliation.length) result.failed(networkError);
  else {
    if (creating) assert.deepEqual(reconciliation, draftDiscovery);
    else assert.ok(reconciliation.length === 1 && ['lookup:200', 'hydrate:200'].includes(reconciliation[0]));
    assert.deepEqual(result.succeeded(rel), []);
  }
}

const payloads = { 'first.bin': Buffer.from([0, 255, 1]), 'replace.bin': Buffer.from([0, 254, 2]),
  'last.bin': Buffer.from([0, 253, 3]) };

// A positive retry control: list recovery must not also replay the successful upload.
async function listRetry() {
  const rel = release(false);
  const asset = { name: 'first.bin', id: 99, browser_download_url: `${origin}/download/${tag}/first.bin` };
  let lists = 0;
  const result = await run('list-recovery', (key, url, raw) => {
    if (key === lookup) return ['lookup', 200, rel];
    if (key === `POST ${base}/${id}/assets`) {
      assert.equal(url.searchParams.get('name'), asset.name);
      assert.deepEqual(raw, payloads[asset.name]);
      rel.assets.push(asset);
      return ['upload', 201, asset];
    }
    assert.equal(key, `GET ${base}/${id}/assets`);
    if (++lists === 1) return ['list', 503, { message: 'fixture-list-unavailable' }];
    return ['list', 200, rel.assets];
  }, { INPUT_FILES: asset.name });
  assert.deepEqual(result.trace, ['lookup:200', 'upload:201', 'list:503', 'list:200']);
  assert.deepEqual(result.succeeded(rel), [asset]);
}

// Diagnostic only. Same-name metadata cannot establish which bytes survived a failed POST.
async function ambiguousUpload() {
  const rel = release(false);
  const name = 'replace.bin';
  const other = Buffer.from([0, 1, 2]);
  const asset = {id: 98, name, size: other.length, browser_download_url: `${origin}/download/${name}`};
  const result = await run('ambiguous-upload', (key, url, raw) => {
    if (key === lookup) return ['lookup', 200, rel];
    if (key === `POST ${base}/${id}/assets`) {
      assert.deepEqual(raw, payloads[name]);
      assert.equal(rel.assets.length, 0, 'unexpected replay');
      rel.assets.push(asset);
      return ['upload', 404, {message: 'fixture-ambiguous', documentation_url:
        'https://docs.github.com/rest/releases/assets#update-a-release-asset'}];
    }
    assert.equal(key, `GET ${base}/${id}/assets`);
    return ['list', 200, rel.assets];
  }, {INPUT_FILES: name});
  if (result.code === 1) {
    result.failed(/fixture-ambiguous/);
    assert.deepEqual(rel.assets, [asset]);
    return;
  }
  assert.deepEqual(result.succeeded(rel), [asset]);
  respond = key => {
    assert.equal(key, `GET /download/${name}`);
    return [200, other];
  };
  const response = await fetch(asset.browser_download_url);
  assert.equal(response.status, 200);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), payloads[name],
    'reported upload success, but same-name asset bytes differ');
}

async function partial(fault) {
  const rel = release(true);
  const keep = Buffer.from([128, 0, 42]);
  const old = Buffer.from([255, 1, 0]);
  const assets = new Map([[11, { name: 'keep.bin', bytes: keep }], [12, { name: 'replace.bin', bytes: old }]]);
  let nextId = 13;
  function list() {
    return [...assets].map(([id, { name, bytes }]) => ({ id, name, size: bytes.length, state: 'uploaded',
      browser_download_url: `${origin}/download/${rel.draft ? 'untagged' : tag}/${name}` }));
  }
  const snapshot = () => ({ ...rel, assets: list() });
  async function inspect(expected) {
    respond = key => {
      if (key === hydrate) return [200, snapshot()];
      const asset = list().find(a => key === `GET /download/${rel.draft ? 'untagged' : tag}/${a.name}`);
      return asset ? [200, assets.get(asset.id).bytes] : [404];
    };
    const response = await fetch(`${origin}${base}/${id}`);
    if (violation) throw violation;
    assert.equal(response.status, 200);
    const current = await response.json();
    assert.deepEqual(current, { ...release(rel.draft), assets: list() });
    assert.deepEqual(current.assets.map(a => a.name).sort(), Object.keys(expected).sort());
    assert.equal(current.assets.find(a => a.name === 'keep.bin').id, 11);
    for (const asset of current.assets) {
      const download = await fetch(asset.browser_download_url);
      if (violation) throw violation;
      assert.equal(download.status, 200);
      assert.deepEqual(Buffer.from(await download.arrayBuffer()), expected[asset.name], asset.name);
    }
    console.log(JSON.stringify({ fault, draft: current.draft, release_id: current.id,
      verified_downloads: current.assets.map(({ name, id, size }) => ({ name, id, size })) }));
    return current.assets;
  }
  const inputs = { INPUT_FILES: Object.keys(payloads).join('\n'), INPUT_PRESERVE_ORDER: 'true',
    INPUT_OVERWRITE_FILES: 'true', INPUT_FAIL_ON_UNMATCHED_FILES: 'true' };
  let recovering = false;
  function route(key, url, raw, headers) {
    if (key === lookup) return ['lookup', 404, { message: 'draft' }];
    if (key === graph) return ['graph', 200, inventory(raw, true)];
    if (key === hydrate) return ['hydrate', 200, snapshot()];
    if (key === `GET ${base}/${id}/assets`) return ['list', 200, list()];
    if (key === patch) {
      assert.ok(recovering && rel.draft, 'premature or repeated publication');
      assert.deepEqual(JSON.parse(raw), { draft: false });
      for (const [name, bytes] of Object.entries(payloads)) {
        assert.deepEqual([...assets.values()].find(a => a.name === name)?.bytes, bytes);
      }
      rel.draft = false;
      return ['publish', 200, snapshot()];
    }
    assert.ok(rel.draft, 'asset mutation after publication');
    if (key.startsWith('DELETE ')) {
      const asset = list().find(a => key === `DELETE ${base}/assets/${a.id}`);
      assert.ok(asset && asset.id !== 11, 'unexpected deletion');
      if (!recovering && fault === 'delete') return [`delete-${asset.id}`, 403, { message: 'fixture-delete-denied' }];
      assets.delete(asset.id);
      return [`delete-${asset.id}`, 204];
    }
    assert.equal(key, `POST ${base}/${id}/assets`);
    const name = url.searchParams.get('name');
    assert.ok(Object.hasOwn(payloads, name) && !list().some(a => a.name === name));
    assert.deepEqual(raw, payloads[name]);
    assert.equal(headers['content-length'], String(raw.length));
    assert.equal(headers['content-type'], 'application/octet-stream');
    const op = `upload-${name}`;
    if (!recovering && name === 'replace.bin' && fault === 'upload') return [op, 422, { message: 'fixture-upload-rejected' }];
    assets.set(nextId++, { name, bytes: raw });
    if (!recovering && name === 'replace.bin' && fault === 'disconnect') return [op, reset];
    return [op, 201, list().at(-1)];
  }
  const first = await run(`partial-${fault}`, route, inputs);
  const prefix = [...draftDiscovery, 'upload-first.bin:201'];
  if (fault === 'delete') assert.deepEqual(first.trace, [...prefix, 'delete-12:403']);
  else assert.deepEqual(first.trace, [...prefix, 'delete-12:204', `upload-replace.bin:${fault === 'upload' ? 422 : reset}`]);
  first.failed({ delete: /fixture-delete-denied/, upload: /fixture-upload-rejected/, disconnect: networkError }[fault]);
  assert.equal(rel.draft, true);
  const expected = { 'keep.bin': keep, 'first.bin': payloads['first.bin'] };
  if (fault !== 'upload') expected['replace.bin'] = fault === 'delete' ? old : payloads['replace.bin'];
  const before = await inspect(expected);
  assert.equal(before.find(a => a.name === 'first.bin').id, 13);
  if (fault === 'delete') assert.equal(before.find(a => a.name === 'replace.bin').id, 12);

  recovering = true;
  const retry = await run(`rerun-${fault}`, route, inputs);
  assert.equal(rel.draft, false);
  const after = await inspect({ 'keep.bin': keep, ...payloads });
  const changes = [];
  const uploaded = [];
  for (const [name, bytes] of Object.entries(payloads)) {
    const prior = before.find(a => a.name === name);
    const asset = after.find(a => a.name === name);
    if (prior?.id === asset.id) {
      assert.deepEqual(expected[name], bytes, 'only identical bytes may retain the prior ID');
      continue;
    }
    if (prior) changes.push(`delete-${prior.id}:204`);
    changes.push(`upload-${name}:201`);
    uploaded.push(asset);
  }
  const beforePublish = manifest.includes('checked before publishing a draft');
  assert.deepEqual(retry.trace, [...draftDiscovery, ...changes,
    ...(beforePublish ? ['list:200', 'publish:200'] : ['publish:200', 'list:200'])]);
  const outputs = retry.succeeded(rel);
  assert.deepEqual(outputs.sort((a, b) => a.id - b.id), uploaded.sort((a, b) => a.id - b.id));
}

try {
  await writeFile(join(dir, 'index.js'), bundle);
  for (const [name, bytes] of Object.entries(payloads)) await writeFile(join(dir, name), bytes);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  if (process.env.OBSERVE_AMBIGUOUS_UPLOAD === '1') await ambiguousUpload();
  await lookupFault('authentication', 401);
  await lookupFault('permission', 403);
  await lookupFault('quota', 403, { rate: true, transient: true });
  await lookupFault('throttle', 429, { rate: true, transient: true });
  await lookupFault('unavailable', 503);
  await lookupFault('gateway', 502, { transient: true });
  await lookupFault('connection', reset, { transient: true });
  await missingRepository();
  await listRetry();
  await outputContract();
  for (const mode of ['invalid-update', 'lost-update', 'lost-create']) await mutation(mode);
  for (const fault of ['delete', 'upload', 'disconnect']) await partial(fault);
} finally {
  server.close();
  server.closeAllConnections();
  await rm(dir, { recursive: true, force: true });
}
