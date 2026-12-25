// Trusted checkouts only. The synthetic loopback API is not a sandbox for contributor code.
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
  'usage: node scripts/publication.mjs /absolute/action-checkout FULL_COMMIT_SHA');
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

const keep = { id: 31, name: 'keep.bin', label: 'retained', bytes: Buffer.from([42]) };
const first = { id: 93, name: 'first.file.bin', label: 'first file.bin', bytes: Buffer.from([0, 255, 10]) };
const last = { id: 72, name: 'last.bin', label: null, bytes: Buffer.from([0, 128, 42, 10]) };
const wrong = Buffer.from([0, 129, 42, 10]);
const cases = [
  ['create-and-publish', { create: true }],
  ['publish-existing-no-digest', { noDigest: true }],
  ['publish-delayed-partial-list', { delayed: true }],
  ['publish-incomplete-final-snapshot', { incomplete: true }],
  ['keep-draft', { stayDraft: true }],
  ['update-published', { published: true }],
  ['create-first-list-wrong-bytes', { create: true, fault: 'digest' }],
  ['existing-first-list-wrong-bytes', { fault: 'digest', goodReceipt: true }],
  ['published-first-list-wrong-bytes', { published: true, fault: 'digest' }],
  ['partial-list-wrong-bytes', { delayed: true, fault: 'digest' }],
  ['partial-upload-denied', { fault: 'denied' }],
  ['missing-upload', { fault: 'missing' }],
  ['same-name-different-id', { fault: 'listing', change: { id: 108 } }],
  ['duplicate-listed-id', { fault: 'duplicate' }],
  ['missing-receipt-id', { fault: 'receipt', change: { id: undefined } }],
  ['duplicate-receipt-id', { noDigest: true, fault: 'receipt', change: { id: first.id } }],
  ['wrong-receipt-digest', { fault: 'receipt', change: { digest: `sha256:${hash(wrong)}` } }],
];
for (const fault of ['receipt', 'listing']) {
  cases.push([`${fault}-wrong-name`, { fault, change: { name: 'unrelated.bin' } }],
    [`${fault}-wrong-size`, { fault, change: { size: last.bytes.length + 1 } }],
    [`${fault}-wrong-state`, { fault, change: { state: 'starter' } }]);
}

async function run(dir, scenario, { create, published, stayDraft, noDigest, delayed, incomplete, goodReceipt, fault, change }) {
  const token = `synthetic-${randomUUID()}`;
  const tag = `publication-${randomUUID()}`;
  const repo = 'fixture/publication';
  const base = `/repos/${repo}/releases`;
  const endpoint = `${base}/71`;
  const collection = `${endpoint}/assets`;
  const output = join(dir, 'output');
  await writeFile(output, '');
  const trace = [];
  const live = new Map(create ? [] : [[keep.id, keep]]);
  let origin, violation;
  let exists = !create;
  let draft = !published;
  let body = 'original';
  let posts = 0;
  let lists = 0;
  let publishedAt;
  let refreshed = false;
  let inspecting = false;
  function metadata({ id, name, label, bytes }) {
    return { id, name, label, size: bytes.length, state: 'uploaded',
      ...(!noDigest && { digest: `sha256:${hash(bytes)}` }),
      browser_download_url: `${origin}/download/${draft ? 'untagged-71' : tag}/${name}` };
  }
  const assets = () => [...live.values()].map(metadata);
  function release() {
    return { id: 71, tag_name: tag, name: tag, draft, prerelease: false, target_commitish: 'main', body,
      html_url: `${origin}/release/${draft ? 'draft/71' : tag}`,
      upload_url: `${origin}${collection}{?name,label}`, assets: assets() };
  }
  function listing() {
    if (posts < 2) return assets();
    lists++;
    // Only the first read exposes the wrong bytes. Retrying an incomplete page
    // must not erase a mismatch already observed for another uploaded ID.
    if (fault === 'digest') live.get(last.id).bytes = lists === 1 ? wrong : last.bytes;
    const rows = assets().filter(a => !(delayed && lists === 1 && a.id === first.id));
    if (fault === 'missing') return rows.filter(a => a.id !== last.id);
    const row = rows.find(a => a.id === last.id);
    if (fault === 'listing') Object.assign(row, change);
    if (fault === 'duplicate') rows.push(row);
    return rows;
  }
  function route(req, raw) {
    const url = new URL(req.url, origin);
    const key = `${req.method} ${url.pathname}`;
    if (key.startsWith('GET /download/')) {
      assert.ok(inspecting, 'action downloaded a payload during ordinary verification');
      const asset = assets().find(a => a.browser_download_url === url.href);
      assert.ok(asset, 'unknown or stale download URL');
      return [200, live.get(asset.id).bytes];
    }
    assert.ok([`token ${token}`, `bearer ${token}`].includes(req.headers.authorization?.toLowerCase()), 'fixture auth');
    if (publishedAt !== undefined && req.method === 'GET') refreshed = true;
    if (key === `GET ${base}/tags/${tag}`) return exists && !draft ? [200, release()] : [404, { message: 'not found' }];
    if (key === 'POST /graphql') {
      const { query, variables } = JSON.parse(raw);
      assert.match(query, /\breleases\s*\(/);
      assert.deepEqual(variables, { owner: 'fixture', repo: 'publication', cursor: null });
      return [200, { data: { repository: { releases: { nodes: exists ? [{ databaseId: 71, tagName: tag }] : [],
        pageInfo: { hasNextPage: false, endCursor: null } } } } }];
    }
    if (key === `POST ${base}`) {
      assert.ok(!exists, 'duplicate release creation');
      const input = JSON.parse(raw);
      assert.equal(input.tag_name, tag);
      assert.equal(input.draft, true, 'release created public before upload');
      exists = true;
      return [201, release()];
    }
    assert.ok(exists, 'release not created');
    if (key === `GET ${endpoint}`) return [200, release()];
    if (key === `GET ${collection}`) return [200, listing()];
    if (key === `PATCH ${endpoint}`) {
      const input = JSON.parse(raw);
      if (published) {
        assert.equal(body, 'original', 'replayed metadata update');
        assert.equal(input.body, 'revised');
        assert.notEqual(input.draft, true);
        body = input.body;
        return [200, release()];
      }
      assert.ok(draft, 'repeated publication');
      assert.equal(input.draft, false);
      publishedAt = lists;
      draft = false;
      body = 'published revision';
      const final = release();
      if (incomplete) final.assets = final.assets.filter(a => a.id !== last.id);
      return [200, final];
    }
    assert.ok(draft || published, 'asset mutation after finalization');
    if (key === `PATCH ${base}/assets/${first.id}`) {
      assert.deepEqual(JSON.parse(raw), { name: first.name, label: first.label });
      const stored = live.get(first.id);
      assert.equal(stored.label, null);
      stored.label = first.label;
      return [200, metadata(stored)];
    }
    if (fault === 'receipt' && change.name && key === `PATCH ${base}/assets/${last.id}`) {
      assert.deepEqual(JSON.parse(raw), { name: change.name, label: last.name });
      return [403, { message: 'fixture-label-denied' }];
    }
    assert.equal(key, `POST ${collection}`);
    const file = [first, last][posts++];
    assert.ok(file, 'upload replay');
    assert.equal(url.searchParams.get('name'), file.label ?? file.name);
    assert.equal(req.headers['content-length'], String(file.bytes.length));
    assert.deepEqual(raw, file.bytes);
    if (file === last && fault === 'denied') return [422, { message: 'fixture-upload-denied' }];
    const stored = { ...file, bytes: raw, label: null };
    live.set(file.id, stored);
    const receipt = metadata(stored);
    if (file === last && fault === 'digest' && !goodReceipt) delete receipt.digest;
    if (file === last && fault === 'receipt') Object.assign(receipt, change);
    return [201, receipt];
  }
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const [status, data] = route(req, Buffer.concat(chunks));
      trace.push(`${req.method} ${req.url}:${status}`);
      res.writeHead(status, { 'content-type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json',
        'x-github-request-id': 'FIXTURE' });
      res.end(Buffer.isBuffer(data) ? data : JSON.stringify(data));
    } catch (error) {
      violation ??= error;
      res.writeHead(400).end();
    }
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    const child = spawn(process.execPath, ['index.js'], { cwd: dir, timeout: 15000, killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'pipe'], env: {
        HOME: dir, GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: output, GITHUB_SERVER_URL: origin,
        GITHUB_API_URL: origin, GITHUB_GRAPHQL_URL: `${origin}/graphql`, GITHUB_REPOSITORY: repo,
        GITHUB_REF: `refs/tags/${tag}`, INPUT_TAG_NAME: tag, INPUT_TOKEN: token,
        INPUT_FILES: `${first.label}\n${last.name}`, INPUT_PRESERVE_ORDER: 'true',
        INPUT_FAIL_ON_UNMATCHED_FILES: 'true', INPUT_OVERWRITE_FILES: 'true',
        ...(stayDraft && { INPUT_DRAFT: 'true' }), ...(published && { INPUT_BODY: 'revised' }),
      } });
    let log = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', chunk => { log += chunk; });
    }
    const [code, signal] = await once(child, 'close');
    const text = await readFile(output, 'utf8');
    assert.ok(!log.includes(token) && !text.includes(token), 'credential appeared in action output');
    const errors = [...log.matchAll(/^::error(?: [^:]*)?::(.*)$/gm)].map(match => match[1]);
    console.log(JSON.stringify({ scenario, trace, code, signal, errors, draft, lists, publishedAt }));
    if (violation) throw violation;
    assert.equal(signal, null);
    assert.equal(posts, 2);
    assert.equal(exists, true);
    if (published) assert.equal(body, 'revised');
    const expected = create ? [first] : [keep, first];
    if (fault !== 'denied') expected.push(fault === 'digest' ? { ...last, bytes: wrong } : last);
    assert.deepEqual(assets(), expected.map(metadata), 'provider state differs from expected upload receipts');
    inspecting = true;
    for (const file of expected) {
      const response = await fetch(metadata(file).browser_download_url, { redirect: 'error' });
      assert.equal(response.status, 200);
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), file.bytes, file.name);
    }
    if (fault || published || stayDraft) {
      assert.equal(publishedAt, undefined, 'unexpected publication');
      assert.equal(draft, !published);
    } else {
      assert.ok(publishedAt >= (delayed ? 2 : 1), 'published before complete asset listing');
      if (incomplete) assert.ok(refreshed, 'missing final URLs were not refreshed');
    }
    if (fault) {
      if (fault === 'digest') assert.equal(lists, 1, 'first digest mismatch must be terminal');
      if (['listing', 'duplicate', 'missing'].includes(fault)) assert.ok(lists > 0, 'fault not exercised');
      assert.equal(code, 1, 'expected asset failure');
      assert.equal(text, '', 'failed invocation emitted outputs');
      assert.equal(errors.length, 1);
      assert.match(errors[0], fault === 'denied' ? /fixture-upload-denied/ : /asset|digest|upload|receipt/i);
      return;
    }
    assert.ok(lists > 0, 'missing post-upload verification');
    assert.equal(code, 0);
    assert.deepEqual(errors, []);
    const outputs = Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)]
      .map(([, key, , value]) => [key, value]));
    const rel = release();
    assert.equal(outputs.id, String(rel.id));
    assert.equal(outputs.created, String(!!create));
    assert.equal(outputs.url, rel.html_url);
    assert.equal(outputs.upload_url, rel.upload_url);
    assert.equal(outputs.tag_name, tag);
    assert.equal(outputs.body, rel.body);
    assert.deepEqual(JSON.parse(outputs.assets).sort((a, b) => a.id - b.id), [metadata(last), metadata(first)]);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

const dir = await mkdtemp(join(tmpdir(), 'qualify-publication-'));
try {
  await writeFile(join(dir, 'index.js'), bundle);
  await writeFile(join(dir, first.label), first.bytes);
  await writeFile(join(dir, last.name), last.bytes);
  for (const [scenario, options] of cases) {
    try {
      await run(dir, scenario, options);
    } catch (error) {
      console.error(`${scenario}: ${error.message}`);
      process.exitCode = 1;
    }
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
