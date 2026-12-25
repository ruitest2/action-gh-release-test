// Trusted checkouts only. The loopback fixture is not a sandbox for contributor code.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';

const [checkout, sha] = process.argv.slice(2);
assert.ok(process.argv.length === 4 && isAbsolute(checkout) && /^[0-9a-f]{40}$/.test(sha),
  'usage: node scripts/integrity.mjs /absolute/action-checkout FULL_COMMIT_SHA');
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
const bundleHash = hash(bundle);
console.log(JSON.stringify({ sha, node: process.version, bundle_sha256: bundleHash }));
// Preserve historical observations only for known pre-identity bundles. New
// candidates must reject both colliding inputs before the first upload.
const legacyCollision = new Set([
  'e695e39cc9b484225ce49c792b42bd704fc195a90986eec1afb0c8333ee25de4', // #906
  'efe6f77f09318e44435c7775e62ceb2da5267849db86cf451199e9f163b2aa6f', // #908 / #909
  'e1d8ddf8c6896152e73071176b6b0b6a14215a82f2eeeb4879a78136839cb052', // #910
  'cedfe7bf540916fdcabb823cdf757dc8b4eef3e343f03d6e5bda7d16f277699a', // #911 / #913
]).has(bundleHash);

const wanted = Buffer.from([0, 255, 42, 10]);
const other = Buffer.from([0, 254, 42, 10]);
const rejected = /fixture-upload-not-found/;
const mismatch = /SHA-256 mismatch/;
const cases = [
  // The embedded release snapshot predates a prior run's asset. No competing publisher.
  ['404-stale-same-size', { prior: other, noDigest: true, failure: rejected }],
  ['404-delayed-wrong-digest', { prior: other, delayed: true, failure: rejected }],
  ['404-equal-not-owned', { prior: wanted, failure: rejected }],
  ['404-after-delete', { replace: true, failure: rejected }],
  ['201-delayed', { delayed: true }],
  ['201-no-digest', { noDigest: true }],
  ['201-max-combined', { maxBody: true }],
  ['201-wrong-digest', { corrupt: 'receipt', failure: mismatch }],
  ['listing-wrong-digest', { corrupt: 'listing', failure: mismatch }],
  ['label-refresh-mismatch', { corrupt: 'label', label: 404, failure: mismatch }],
  ['partial-list-mismatch', { corrupt: 'partial', failure: mismatch }],
  ['201-label-denied', { label: 403 }],
  ['201-label-not-found', { label: 404 }],
  ['201-label-stale-id', { label: 404, replace: true }],
  ['same-name-replaced', { collision: true }],
  ['same-name-second-404', { collision: true, failure: rejected }],
];

async function run(dir, scenario, { prior, replace, delayed, noDigest, corrupt, label, collision, failure, maxBody }) {
  const token = `synthetic-${randomUUID()}`;
  const tag = `integrity-${randomUUID()}`;
  const repo = 'fixture/integrity';
  const base = `/repos/${repo}/releases`;
  const collection = `${base}/71/assets`;
  const name = label ? 'file name.bin' : 'file.bin';
  const stored = name.replace(' ', '.');
  const files = collision ? `first/${name}\n${name}` : corrupt === 'partial' ? `keep.bin\n${name}` : name;
  const output = join(dir, 'output');
  await writeFile(output, '');
  const trace = [];
  const mutations = [];
  let origin, violation, deleted, live;
  let lists = 0;
  let posts = 0;
  function metadata({ id, bytes }, receipt = false) {
    const asset = { id, name: stored, label: null, size: bytes.length, state: 'uploaded',
      browser_download_url: `${origin}/download/${id}` };
    if (!noDigest && (!receipt || !corrupt || corrupt === 'receipt')) asset.digest = `sha256:${hash(bytes)}`;
    // Model a large aggregate assets output without high-volume HTTP traffic.
    if (maxBody) asset.description = 'x'.repeat(300000);
    return asset;
  }
  function release() {
    return { id: 71, tag_name: tag, name: tag, draft: false, prerelease: false,
      body: maxBody ? '🧪'.repeat(125000) : 'unchanged',
      html_url: `${origin}/release/71`, upload_url: `${origin}${collection}{?name,label}`,
      assets: replace ? [metadata(live)] : [] };
  }
  function route(req, raw) {
    const url = new URL(req.url, origin);
    const key = `${req.method} ${url.pathname}`;
    if (live && key === `GET /download/${live.id}`) return [200, live.bytes];
    assert.ok([`token ${token}`, `bearer ${token}`].includes(req.headers.authorization?.toLowerCase()), 'fixture auth');
    if (key === `GET ${base}/tags/${tag}`) return [200, release()];
    if (key === `GET ${collection}`) {
      lists++;
      if (delayed && lists === 1) return [200, []];
      // Stale rows can still appear during label recovery or after ordered replacement.
      if (deleted && label && lists === 1) return [200, [metadata(deleted)]];
      const rows = live ? [metadata(live)] : [];
      if (lists > 1 && (corrupt === 'partial' || corrupt === 'label')) {
        delete rows[0].digest;
        if (corrupt === 'partial') rows.push({ id: 93, name: 'keep.bin' });
      }
      if (deleted && collision) rows.unshift(metadata(deleted));
      return [200, rows];
    }
    if (live && key === `DELETE ${base}/assets/${live.id}`) {
      mutations.push(`delete:${live.id}`);
      deleted = live;
      live = undefined;
      return [204];
    }
    if (label && key.startsWith(`PATCH ${base}/assets/`)) {
      assert.equal(key, `PATCH ${base}/assets/${live.id}`, 'label write targeted a stale ID');
      assert.deepEqual(JSON.parse(raw), { name: stored, label: name });
      return [label, { message: 'fixture-label-denied' }];
    }
    assert.equal(key, `POST ${collection}`);
    if (corrupt === 'partial' && url.searchParams.get('name') === 'keep.bin') {
      assert.deepEqual(raw, wanted);
      mutations.push('post');
      return [201, { id: 93, name: 'keep.bin' }];
    }
    assert.equal(url.searchParams.get('name'), name);
    assert.equal(req.headers['content-length'], String(raw.length));
    posts++;
    const first = collision && posts === 1;
    assert.deepEqual(raw, first ? other : wanted);
    mutations.push('post');
    if (!first && failure === rejected) return [404, { message: 'fixture-upload-not-found' }];
    if (live) return [422, { message: 'Validation Failed', errors: [
      { resource: 'ReleaseAsset', field: 'name', code: 'already_exists' }] }];
    live = { id: first ? 91 : 92, bytes: corrupt ? other : raw };
    return [201, metadata(live, true)];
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
    if (prior || replace) live = { id: 90, bytes: prior ?? other };
    const rel = release();
    const child = spawn(process.execPath, ['index.js'], { cwd: dir, timeout: 15000, killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'pipe'], env: {
        HOME: dir, GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: output, GITHUB_SERVER_URL: origin,
        GITHUB_API_URL: origin, GITHUB_GRAPHQL_URL: `${origin}/graphql`, GITHUB_REPOSITORY: repo,
        GITHUB_REF: `refs/tags/${tag}`, INPUT_TAG_NAME: tag, INPUT_TOKEN: token,
        INPUT_FILES: files, INPUT_PRESERVE_ORDER: 'true', INPUT_OVERWRITE_FILES: 'true',
      } });
    let log = '';
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding('utf8').on('data', chunk => { log += chunk; });
    }
    const [code, signal] = await once(child, 'close');
    const text = await readFile(output, 'utf8');
    assert.ok(!log.includes(token) && !text.includes(token), 'credential appeared in action output');
    const errors = [...log.matchAll(/^::error(?: [^:]*)?::(.*)$/gm)].map(match => match[1]);
    const outputs = Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)]
      .map(([, key, , value]) => [key, value]));
    const assets = outputs.assets && JSON.parse(outputs.assets);
    let bytes;
    if (live) {
      const response = await fetch(metadata(live).browser_download_url);
      assert.equal(response.status, 200);
      bytes = Buffer.from(await response.arrayBuffer());
    }
    console.log(JSON.stringify({ scenario, code, signal, errors, trace, output_ids: assets?.map(a => a.id),
      live_id: live?.id, bytes_match: bytes?.equals(wanted) }));
    if (violation) throw violation;
    assert.equal(signal, null);
    if (collision && !legacyCollision) {
      assert.deepEqual(mutations, [], 'colliding paths must fail before either upload');
      assert.equal(live, undefined);
      assert.equal(code, 1);
      assert.equal(text, '', 'failed invocation emitted outputs');
      assert.equal(errors.length, 1);
      assert.match(errors[0], /ambiguous|collision|conflict|refusing|already[ _]exists|422/i);
      return;
    }
    const expected = replace ? ['delete:90', 'post'] : ['post'];
    if (collision || corrupt === 'partial') expected.push('post');
    if (collision && !failure) expected.push('delete:91', 'post');
    assert.deepEqual(mutations, expected, 'unexpected delete or replay');
    if (failure === rejected) {
      assert.equal(live?.id, collision ? 91 : prior ? 90 : undefined);
      assert.deepEqual(bytes, collision ? other : prior);
    } else {
      assert.equal(live?.id, 92);
      assert.deepEqual(bytes, corrupt ? other : wanted);
    }
    if (failure) {
      assert.equal(code, 1, 'expected upload rejection');
      if (corrupt === 'receipt') assert.equal(lists, 0, 'receipt mismatch must stop before final listing');
      if (corrupt === 'listing') assert.ok(lists > 0, 'provider digest not yet visible');
      if (corrupt === 'label' || corrupt === 'partial') {
        assert.equal(lists, 1, 'mismatch must not disappear behind a refresh');
        assert.equal(trace.filter(line => line.startsWith('PATCH ')).length, label ? 1 : 0);
      }
      assert.equal(text, '', 'failed invocation emitted outputs');
      assert.equal(errors.length, 1);
      assert.match(errors[0], failure);
      return;
    }
    if (label) assert.ok(trace.includes(`PATCH ${base}/assets/92:${label}`), 'label failure not exercised');
    if (delayed) assert.ok(lists >= 2, 'missing ID was not refreshed');
    if (collision) assert.doesNotMatch(log, /missing uploaded IDs 91\b/);
    assert.equal(code, 0);
    assert.deepEqual(errors, []);
    assert.deepEqual(assets, [metadata(live)]);
    assert.equal(outputs.id, String(rel.id));
    assert.equal(outputs.url, rel.html_url);
    assert.equal(outputs.upload_url, rel.upload_url);
    assert.equal(outputs.tag_name, tag);
    assert.equal(outputs.created, 'false');
    assert.equal(outputs.body, rel.body);
    if (maxBody) {
      const utf16 = Object.values(outputs).reduce((sum, value) => sum + Buffer.byteLength(value, 'utf16le'), 0);
      assert.ok(utf16 > 1024 * 1024, 'expected job-output budget pressure');
      console.log(JSON.stringify({ step_outputs_utf16_bytes: utf16, promoted_to_job_outputs: false }));
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

const dir = await mkdtemp(join(tmpdir(), 'qualify-integrity-'));
try {
  await writeFile(join(dir, 'index.js'), bundle);
  await mkdir(join(dir, 'first'));
  await writeFile(join(dir, 'first/file.bin'), other);
  await writeFile(join(dir, 'file.bin'), wanted);
  await writeFile(join(dir, 'keep.bin'), wanted);
  await writeFile(join(dir, 'file name.bin'), wanted);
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
