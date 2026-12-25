// Live consumer check for trusted upstream master history. Creates only its own
// tags and releases in this testbed, and removes them by exact ID.
// GITHUB_TOKEN=... node scripts/consumer.mjs /absolute/action-checkout FULL_SHA [names|globs|publish|targets]...
import assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { load, sha256 } from './action-under-test.mjs';

const repo = 'ruitest2/action-gh-release-test';
const [checkout, sha, ...requested] = process.argv.slice(2);
const token = process.env.GITHUB_TOKEN;
assert.ok(token, 'GITHUB_TOKEN with contents: write on the testbed is required');
const { bundle, digest, manifestDigest, strict } = await load(checkout, sha);
const windows = process.platform === 'win32';
const run = `consumer-${process.env.GITHUB_RUN_ID ?? `local${Date.now()}`}-${process.env.GITHUB_RUN_ATTEMPT ?? 1}-${process.platform}`;

async function api(method, path, { body, accept = 'application/vnd.github+json', ok = [200, 201, 204] } = {}) {
  const url = path.startsWith('https:') ? path : `https://api.github.com${path}`;
  // Retry reads only. A mutation is never repeated here.
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, { method, headers: { authorization: `Bearer ${token}`, accept, 'user-agent': 'consumer-check' },
      body: body && JSON.stringify(body) });
    if (ok.includes(response.status)) {
      const bytes = Buffer.from(await response.arrayBuffer());
      return { status: response.status, bytes, data: accept.includes('json') && bytes.length ? JSON.parse(bytes) : undefined };
    }
    if (method !== 'GET' || response.status < 500 || attempt === 3) throw new Error(`${method} ${new URL(url).pathname}: HTTP ${response.status}`);
    await delay(1000 * attempt);
  }
}
const base = `/repos/${repo}`;
const { status } = (await api('GET', `/repos/softprops/action-gh-release/compare/${sha}...master?per_page=1`)).data;
assert.ok(['ahead', 'identical'].includes(status), 'not upstream master history');

const root = await mkdtemp(join(tmpdir(), 'consumer-'));
const bundlePath = join(root, 'index.cjs');
await writeFile(bundlePath, bundle);
const evidence = [];
let step = 0;

async function action(tag, files, inputs = {}) {
  const dir = join(root, String(step++));
  for (const [path, data] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), data);
  }
  await mkdir(dir, { recursive: true });
  const output = join(dir, '.github-output');
  await writeFile(output, '');
  const started = performance.now();
  const child = spawn(process.execPath, [bundlePath], { cwd: dir, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe'], env: {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, HOME: root, USERPROFILE: root, GITHUB_WORKSPACE: dir,
    GITHUB_OUTPUT: output, GITHUB_REPOSITORY: repo, GITHUB_REF: 'refs/heads/main', GITHUB_API_URL: 'https://api.github.com',
    GITHUB_SERVER_URL: 'https://github.com', GITHUB_GRAPHQL_URL: 'https://api.github.com/graphql', INPUT_TOKEN: token,
    INPUT_TAG_NAME: tag, INPUT_NAME: tag, INPUT_MAKE_LATEST: 'false', INPUT_OVERWRITE_FILES: 'true',
    INPUT_FAIL_ON_UNMATCHED_FILES: 'true', INPUT_FILES: Object.keys(files).length ? 'files/*' : '', ...inputs } });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', part => { log += part; });
  const [code] = await once(child, 'close');
  const wallMs = Math.round(performance.now() - started);
  const text = await readFile(output, 'utf8');
  assert.ok(!log.includes(token) && !text.includes(token), 'credential appeared in action output');
  const outputs = Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)].map(([, key, , value]) => [key, value]));
  return { code, outputs, wallMs, error: log.match(/^::error(?: [^:]*)?::(.*)$/m)?.[1], log };
}
function passed(result) { assert.equal(result.code, 0, result.error); }

// A draft without a tag is owned through its name, which starts with this run's tag.
const owned = (release, tag) => release.tag_name === tag || (release.draft && !!release.name?.startsWith(`${tag} `));
const releases = async tag => {
  const found = [];
  for (let page = 1; ; page++) {
    const { data } = await api('GET', `${base}/releases?per_page=100&page=${page}`);
    found.push(...data.filter(release => owned(release, tag)));
    if (data.length < 100) return found;
  }
};
async function assets(id) {
  const { data } = await api('GET', `${base}/releases/${id}/assets?per_page=100`);
  return new Map(data.map(asset => [asset.name, asset]));
}
async function verify(id, expected) {
  const found = await assets(id);
  assert.deepEqual([...found.keys()].sort(), Object.keys(expected).sort());
  for (const [name, content] of Object.entries(expected)) {
    const asset = found.get(name);
    const { bytes } = await api('GET', `${base}/releases/assets/${asset.id}`, { accept: 'application/octet-stream' });
    assert.equal(bytes.toString(), content, `downloaded bytes: ${name}`);
    if (asset.digest) assert.equal(asset.digest, `sha256:${sha256(bytes)}`);
  }
  return found;
}
const prefixed = files => Object.fromEntries(Object.entries(files).map(([name, data]) => [`files/${name}`, data]));

const lanes = {
  // Provider normalization: identical and changed reruns, labels and local conflicts.
  async names(tag) {
    const table = Object.fromEntries(JSON.parse(await readFile(new URL('../docs/github-asset-names.json', import.meta.url), 'utf8'))
      .names.map(row => [row.name, row.stored]));
    const names = ['pkg_1.0~rc1-1_amd64.deb', 'a (1).txt', 'ünï.txt', 'ß.txt', '日本語-1.0.zip', 'emoji😀.txt', 'a..b.txt', '.a', '中文.txt', 'app-1.0+build.5.zip'];
    let id, before;
    for (const version of ['one', 'two']) {
      const result = await action(tag, prefixed(Object.fromEntries(names.map(name => [name, `${version} ${name}`]))), { INPUT_DRAFT: 'true' });
      passed(result);
      id ??= Number(result.outputs.id);
      assert.equal(Number(result.outputs.id), id, 'rerun used another release');
      const found = await verify(id, Object.fromEntries(names.map(name => [table[name], `${version} ${name}`])));
      const receipts = new Map(JSON.parse(result.outputs.assets).map(asset => [asset.name, asset.id]));
      for (const name of names) {
        const asset = found.get(table[name]);
        assert.equal(receipts.get(asset.name), asset.id);
        if (before) assert.notEqual(asset.id, before.get(asset.name).id, `not replaced: ${name}`);
        if (table[name] !== name && !/\p{Emoji_Presentation}/u.test(name)) assert.equal(asset.label, name);
      }
      before = found;
    }
    const conflict = await action(tag, { 'files/c~d.txt': '1', 'files/c.d.txt': '2' }, { INPUT_DRAFT: 'true' });
    assert.equal(conflict.code, 1);
    assert.match(conflict.error, /collision/i);
    assert.deepEqual([...(await assets(id)).values()].map(asset => asset.id).sort(), [...before.values()].map(asset => asset.id).sort());
    return { names: names.length };
  },
  async globs(tag) {
    const tree = { 'files/a.zip': 'a', 'files/b.zip': 'b', 'files/c.txt': 'c', 'files/n1.bin': '1', 'files/n3.bin': '3', 'files/n03.bin': '03',
      'files/deep/er/d.txt': 'd', 'files/[lit].txt': 'lit' };
    const separator = windows ? '\\' : '/';
    const patterns = ['files/{a,b}.zip', 'files/a.zip', 'files/n{1..10..02}.bin', ['files', 'deep', '**', '*.txt'].join(separator), 'files/[[]lit].txt'];
    const result = await action(tag, tree, { INPUT_DRAFT: 'true', INPUT_FILES: patterns.join('\n') });
    passed(result);
    await verify(Number(result.outputs.id), { 'a.zip': 'a', 'b.zip': 'b', 'n1.bin': '1', 'n3.bin': '3', 'd.txt': 'd', 'lit.txt': 'lit' });
    return { patterns };
  },
  // Draft, keep, publish, rerun. Publishing needs a real tag, so reserve it first.
  async publish(tag) {
    const { data: main } = await api('GET', `${base}/git/ref/heads/main`);
    await api('POST', `${base}/git/refs`, { body: { ref: `refs/tags/${tag}`, sha: main.object.sha } });
    const created = await action(tag, { 'files/a.txt': 'one' }, { INPUT_DRAFT: 'True', INPUT_PRERELEASE: 'TRUE', INPUT_BODY: 'notes' });
    passed(created);
    const id = Number(created.outputs.id);
    assert.equal(created.outputs.created, 'true');
    let { data: release } = await api('GET', `${base}/releases/${id}`);
    assert.deepEqual([release.draft, release.prerelease], [true, true], 'capitalized booleans were ignored');
    const published = await action(tag, { 'files/a.txt': 'two', 'files/b.txt': 'b' }, { INPUT_NAME: '' });
    passed(published);
    assert.deepEqual([Number(published.outputs.id), published.outputs.created, published.outputs.body], [id, 'false', 'notes']);
    ({ data: release } = await api('GET', `${base}/releases/tags/${tag}`));
    assert.deepEqual([release.id, release.draft, release.prerelease, release.name], [id, false, true, tag]);
    for (const asset of JSON.parse(published.outputs.assets)) assert.ok(asset.browser_download_url.includes(`/download/${tag}/`), asset.browser_download_url);
    const before = await verify(id, { 'a.txt': 'two', 'b.txt': 'b' });
    const kept = await action(tag, { 'files/a.txt': 'three' }, { INPUT_OVERWRITE_FILES: 'no', INPUT_NAME: '' });
    // Either way, an unsupported value never enables replacement.
    if (strict) assert.equal(kept.code, 1, 'accepted overwrite_files: no');
    else {
      passed(kept);
      assert.equal(kept.outputs.assets, '[]');
    }
    assert.equal((await verify(id, { 'a.txt': 'two', 'b.txt': 'b' })).get('a.txt').id, before.get('a.txt').id);
    // Absolute wall time: a paired comparison cannot show a delay both builds share.
    return { createMs: created.wallMs, publishMs: published.wallMs };
  },

  // Target another repository by input, then the v3.2.0 rules for existing releases.
  async targets(tag) {
    const elsewhere = { GITHUB_REPOSITORY: 'softprops/action-gh-release', INPUT_REPOSITORY: repo, INPUT_TARGET_COMMITISH: 'main' };
    const guard = strict && { INPUT_FAIL_ON_PUBLISHED_RELEASE: 'true' };
    const draft = await action(tag, { 'files/a.txt': 'one' }, { ...elsewhere, ...guard, INPUT_DRAFT: 'true' });
    passed(draft);
    const published = await action(tag, { 'files/a.txt': 'two' }, { ...elsewhere, ...guard });
    passed(published);
    const id = Number(draft.outputs.id);
    assert.equal(Number(published.outputs.id), id, 'a guarded run must finish its own draft');
    const before = await verify(id, { 'a.txt': 'two' });
    if (!strict) return { repository: 'input' };
    const refused = await action(tag, { 'files/a.txt': 'three' }, { ...elsewhere, ...guard });
    assert.equal(refused.code, 1, 'changed a published release');
    assert.match(refused.error, /already has a published release/);
    assert.equal((await verify(id, { 'a.txt': 'two' })).get('a.txt').id, before.get('a.txt').id);

    // Without a tag, only a draft with the same name may be reused.
    const untagged = { INPUT_TAG_NAME: '', INPUT_DRAFT: 'true' };
    const [mine, other] = [`${tag} mine`, `${tag} other`];
    const first = await action(tag, { 'files/a.txt': 'one' }, { ...untagged, INPUT_NAME: other });
    passed(first);
    const second = await action(tag, { 'files/b.txt': 'one' }, { ...untagged, INPUT_NAME: mine });
    passed(second);
    const again = await action(tag, { 'files/b.txt': 'two' }, { ...untagged, INPUT_NAME: mine });
    passed(again);
    assert.notEqual(second.outputs.id, first.outputs.id, 'overwrote an unrelated draft');
    assert.equal(again.outputs.id, second.outputs.id);
    await verify(Number(first.outputs.id), { 'a.txt': 'one' });
    await verify(Number(second.outputs.id), { 'b.txt': 'two' });
    return { repository: 'input', guarded: true, untagged: 2 };
  },
};
const selected = requested.length ? requested : Object.keys(lanes);
for (const lane of selected) assert.ok(lanes[lane], `unknown lane ${lane}`);

async function cleanup(tag) {
  for (const { id } of await releases(tag)) {
    const { data } = await api('GET', `${base}/releases/${id}`);
    assert.ok(owned(data, tag), 'release changed before cleanup');
    await api('DELETE', `${base}/releases/${id}`);
  }
  await api('DELETE', `${base}/git/refs/tags/${tag}`, { ok: [204, 404, 422] });
  for (let attempt = 0; ; attempt++) {
    const refs = (await api('GET', `${base}/git/matching-refs/tags/${tag}`)).data.filter(ref => ref.ref === `refs/tags/${tag}`);
    if (!refs.length && !(await releases(tag)).length) return;
    assert.ok(attempt < 5, `fixture still visible: ${tag}`);
    await delay(1000);
  }
}
try {
  for (const lane of selected) {
    const tag = `${run}-${lane}`;
    assert.equal((await releases(tag)).length, 0, 'fixture already exists');
    const row = { lane, tag, result: 'pass' };
    try {
      Object.assign(row, await lanes[lane](tag));
    } catch (error) {
      Object.assign(row, { result: 'FAIL', reason: error.message.slice(0, 500) });
      process.exitCode = 1;
    }
    try {
      await cleanup(tag);
      row.cleanup = 'verified';
    } catch (error) {
      row.cleanup = error.message;
      process.exitCode = 1;
    }
    evidence.push(row);
    console.log(JSON.stringify(row));
  }
} finally {
  await rm(root, { recursive: true, force: true });
}
const summary = { sha, bundle_sha256: digest, action_yml_sha256: manifestDigest, node: process.version, platform: process.platform, lanes: evidence };
if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `\`\`\`json\n${JSON.stringify(summary, null, 2)}\n\`\`\`\n`);
