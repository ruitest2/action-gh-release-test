// Trusted checkouts only. The loopback API is not a sandbox for contributor code.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';

const [checkout, sha] = process.argv.slice(2);
assert.ok(process.argv.length === 4 && isAbsolute(checkout) && /^[0-9a-f]{40}$/.test(sha),
  'usage: node scripts/identity.mjs /absolute/action-checkout FULL_COMMIT_SHA');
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

const original = (id, name, label = null) => ({ id, name, label, bytes: Buffer.from(`old:${id}:${name}`) });
const payload = path => Buffer.from(`new:${path}`);
const conflict = /ambiguous|collision|conflict|refusing|already[ _]exists|422/i;
const unavailable = /fixture unavailable/;
function aliases(count, exactFirst, failure) {
  const files = Array.from({ length: count }, (_, i) => `asset-${i}.txt`);
  const originals = files.flatMap((name, i) => {
    const exact = original(2 * i + 1, name);
    const shadow = original(2 * i + 2, `legacy-${name}`, name);
    return exactFirst ? [exact, shadow] : [shadow, exact];
  });
  return { files, originals, remove: files.map((_, i) => 2 * i + 1), failure };
}
const page = Array.from({ length: 100 }, (_, i) => original(100 + i, `other-${i}`, `label-${i}`));
const cases = [
  ['eight-failed-label-first', aliases(8, false, unavailable)],
  ['24-label-first', aliases(24, false)],
  ['24-exact-first', aliases(24, true)],
  ['duplicate-labels-exact', { files: ['pkg'], originals: [original(1, 'a', 'pkg'), original(2, 'b', 'pkg'),
    original(3, 'pkg', 'previous display name')], remove: [3] }],
  ['label-only', { files: ['pkg'], originals: [original(1, 'legacy', 'pkg')], failure: conflict }],
  ['duplicate-labels-only', { files: ['pkg'], originals: [original(1, 'a', 'pkg'), original(2, 'b', 'pkg')],
    failure: conflict }],
  // A valid earlier replacement must not start when any later target is ambiguous.
  ['duplicate-names', { files: ['safe', 'pkg'], originals: [original(1, 'safe'), original(2, 'pkg'),
    original(3, 'pkg', 'other')], failure: conflict }],
  ['raw-and-normalized', { files: ['a b'], originals: [original(1, 'a b'), original(2, 'a.b')], failure: conflict }],
  ['normalized', { files: ['a b', '.config'], originals: [original(1, 'legacy', 'a b'), original(2, 'a.b', 'a b'),
    original(3, 'old', '.config'), original(4, 'default.config')], remove: [2, 4],
    stored: { 'a b': 'a.b', '.config': 'default.config' } }],
  ['local-same-name', { files: ['left/pkg', 'right/pkg'], originals: [original(1, 'pkg')], failure: conflict }],
  ['local-normalized', { files: ['a b', 'a.b'], originals: [original(1, 'a.b')], failure: conflict,
    stored: { 'a b': 'a.b' } }],
  ['local-dotfile', { files: ['.config', 'default.config'], originals: [original(1, 'default.config')],
    failure: conflict, stored: { '.config': 'default.config' } }],
  ['paginated', { files: ['pkg'], originals: [...page, original(1, 'pkg')], remove: [1], paginated: true }],
  // A previous run's asset is absent from the embedded release snapshot, not from the provider.
  ['stale-422-page-two', { files: ['pkg'], originals: [...page, original(1, 'pkg')], hidden: 1, failure: conflict }],
  // The provider's name index still rejects the POST after DELETE. A refresh
  // would expose a different object with a matching label, never a new grant.
  ['422-after-delete', { files: ['pkg'], originals: [original(1, 'pkg'), original(2, 'other', 'pkg')],
    remove: [1], tombstone: true, failure: conflict }],
  ['gitea-scoped-delete', { files: ['pkg'], originals: [original(1, 'legacy', 'pkg'), original(2, 'pkg')],
    remove: [2], gitea: true }],
];

async function run(dir, scenario, { files, originals, remove = [], failure, stored = {}, hidden, tombstone, paginated, gitea }) {
  const token = `synthetic-${randomUUID()}`;
  const tag = 'identity';
  const repo = 'fixture/identity';
  const base = `/repos/${repo}/releases`;
  const collection = `${base}/71/assets`;
  const output = join(dir, 'output');
  await writeFile(output, '');
  for (const path of files) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), payload(path));
  }
  const live = new Map(originals.map(asset => [asset.id, asset]));
  const deletes = [], probes = [], posts = [], patches = [], pages = [];
  const receipts = new Map();
  const rejected = Promise.withResolvers();
  let origin, violation, conflicts = 0, failures = 0, nextId = 1000;
  function metadata({ id, name, label, bytes }) {
    return { id, name, label, size: bytes.length, state: 'uploaded', browser_download_url: `${origin}/download/${id}`,
      ...(gitea ? {} : { digest: `sha256:${hash(bytes)}` }) };
  }
  const inventory = () => [...live.values()].map(metadata);
  async function route(req, raw) {
    const url = new URL(req.url, origin);
    const key = `${req.method} ${url.pathname}`;
    const id = Number(url.pathname.split('/').at(-1));
    if (key === `GET /download/${id}`) return [200, live.get(id).bytes];
    assert.ok([`token ${token}`, `bearer ${token}`].includes(req.headers.authorization?.toLowerCase()), 'fixture auth');
    if (key === `GET ${base}/tags/${tag}`) return [200, {
      id: 71, tag_name: tag, name: tag, draft: false, prerelease: false, target_commitish: 'main', body: '',
      html_url: `${origin}/release/71`, upload_url: `${origin}${collection}{?name,label}`,
      assets: inventory().filter(asset => asset.id !== hidden),
    }];
    if (key === `GET ${collection}`) {
      const number = Number(url.searchParams.get('page') ?? 1);
      pages.push(number);
      const rows = inventory();
      const end = number * 100;
      return [200, rows.slice(end - 100, end), end < rows.length
        ? { link: `<${origin}${collection}?per_page=100&page=${number + 1}>; rel="next"` } : {}];
    }
    if (req.method === 'DELETE') {
      if (gitea && key === `DELETE ${base}/assets/${id}`) {
        probes.push(id);
        return [404, { message: 'use release-scoped endpoint' }];
      }
      assert.equal(key, `DELETE ${gitea ? collection : `${base}/assets`}/${id}`);
      deletes.push(id);
      assert.ok(live.delete(id), `unknown or repeated DELETE ${id}`);
      return [204];
    }
    if (key === `PATCH ${base}/assets/${id}`) {
      const asset = live.get(id);
      const patch = JSON.parse(raw);
      assert.equal(patch.name, asset.name);
      patches.push(id);
      const updated = { ...asset, label: patch.label };
      live.set(id, updated);
      return [200, metadata(updated)];
    }
    assert.equal(key, `POST ${collection}`);
    const name = url.searchParams.get('name');
    const canonical = stored[name] ?? name;
    posts.push(name);
    assert.equal(req.headers['content-length'], String(raw.length));
    if ((tombstone && !conflicts) || [...live.values()].some(asset => asset.name === canonical)) {
      conflicts++;
      return [422, { message: 'Validation Failed', errors: [
        { resource: 'ReleaseAsset', field: 'name', code: 'already_exists' }] }];
    }
    if (failure === unavailable) {
      // Synchronize all eight attempts, including the second POST on a defective
      // bundle. No timer or scheduler race decides which workers saw the fault.
      if (++failures === files.length) rejected.resolve();
      await rejected.promise;
      return [503, { message: 'fixture unavailable' }];
    }
    const asset = { id: nextId++, name: canonical, label: null, bytes: raw };
    live.set(asset.id, asset);
    receipts.set(name, asset.id);
    return [201, metadata(asset)];
  }
  const server = createServer(async (req, res) => {
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const [status, data, headers] = await route(req, Buffer.concat(chunks));
      res.writeHead(status, { 'content-type': Buffer.isBuffer(data) ? 'application/octet-stream' : 'application/json',
        ...(!gitea && { 'x-github-request-id': 'FIXTURE' }), ...headers });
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
        INPUT_FILES: files.join('\n'), INPUT_FAIL_ON_UNMATCHED_FILES: 'true', INPUT_OVERWRITE_FILES: 'true',
      } });
    let log = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', chunk => { log += chunk; });
    }
    const [code, signal] = await once(child, 'close');
    const text = await readFile(output, 'utf8');
    assert.ok(!log.includes(token) && !text.includes(token), 'credential appeared in action output');
    const errors = [...log.matchAll(/^::error(?: [^:]*)?::(.*)$/gm)].map(match => match[1]);
    const actual = [];
    for (const { id, name, label, browser_download_url } of inventory()) {
      const response = await fetch(browser_download_url);
      assert.equal(response.status, 200);
      actual.push({ id, name, label, bytes: Buffer.from(await response.arrayBuffer()) });
    }
    const byId = (a, b) => a.id - b.id;
    const numeric = (a, b) => a - b;
    console.log(JSON.stringify({ scenario, code, signal, errors, deletes: deletes.sort(numeric),
      unauthorized: deletes.filter(id => !remove.includes(id)), posts: posts.length, conflicts, failures,
      pages, downloads: actual.length }));
    if (violation) throw violation;
    assert.equal(signal, null);
    assert.deepEqual(deletes, remove, 'unexpected original IDs deleted');
    assert.deepEqual(probes, gitea ? remove : [], 'unexpected fallback attempt');
    const duplicate = !!(hidden || tombstone);
    const attempted = failure === conflict && !duplicate ? [] : files.map(path => basename(path));
    assert.deepEqual(posts.sort(), attempted.sort(), 'unexpected POST or replay');
    assert.equal(conflicts, duplicate ? 1 : 0);
    assert.equal(failures, failure === unavailable ? files.length : 0);
    if (paginated) assert.ok(pages.includes(2), 'did not read second page');
    const uploaded = failure ? [] : files.map(path => {
      const name = basename(path);
      const id = receipts.get(name);
      assert.ok(id, `no receipt for ${name}`);
      return { id, name: stored[name] ?? name, label: stored[name] ? name : null, bytes: payload(path) };
    });
    assert.deepEqual(patches.sort(numeric), uploaded.filter(a => a.label).map(a => a.id).sort(numeric));
    const expected = originals.filter(asset => !remove.includes(asset.id)).concat(uploaded);
    assert.deepEqual(actual.sort(byId), expected.sort(byId), 'remote IDs, names, labels or downloaded bytes changed');
    if (failure) {
      assert.equal(code, 1);
      assert.equal(text, '', 'failed invocation emitted outputs');
      assert.equal(errors.length, 1);
      assert.match(errors[0], failure);
    } else {
      assert.equal(code, 0);
      assert.deepEqual(errors, []);
      const outputs = Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)]
        .map(([, key, , value]) => [key, value]));
      assert.equal(outputs.id, '71');
      assert.deepEqual(JSON.parse(outputs.assets).sort(byId), uploaded.map(metadata).sort(byId));
    }
  } finally {
    rejected.resolve();
    server.close();
    server.closeAllConnections();
  }
}

const dir = await mkdtemp(join(tmpdir(), 'qualify-identity-'));
try {
  await writeFile(join(dir, 'index.js'), bundle);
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
