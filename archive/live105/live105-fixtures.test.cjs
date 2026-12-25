const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {reserve, prepare, inspect, reconcile, cleanup} = require('./live105-fixtures.cjs');

const context = {repo: {owner: 'ruitest2', repo: 'action-gh-release-test'}, runId: 47, sha: 'a'.repeat(40)};
const repo = 'ruitest2/action-gh-release-test';
const tag = 'perf105-47-3';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function fixture(t, stable = false, single = false) {
  const tag = single ? 'perf12-47-3' : 'perf105-47-3';
  const dir = fs.mkdtempSync(join(tmpdir(), 'live105-'));
  const cwd = process.cwd();
  const env = process.env;
  t.after(() => { process.chdir(cwd); process.env = env; fs.rmSync(dir, {recursive: true}); });
  process.chdir(dir);
  process.env = {...env, RUNNER_TEMP: dir, GITHUB_RUN_ATTEMPT: '3', TAG_NAME: tag, SINGLE_WAVE:String(single),
    ACTION_REF: stable ? '76df9a0d4636bcedaa4271df5a97749b18adabf5' : 'b8fc24e13ab96efed5a0dd7ec0e96411a26065e3'};
  const refs = new Map([['tags/other', context.sha]]);
  const releases = new Map([[1, {id: 1, tag_name: `${tag}-other`}]]);
  const release = {id: 9, author: {login: 'github-actions[bot]'}, name: `Performance ${tag}`, tag_name: tag,
    draft: false, prerelease: true, body: 'notes\nid=not-an-output', html_url: `https://github.com/${repo}/releases/tag/${tag}`,
    upload_url: `https://uploads.github.com/repos/${repo}/releases/9/assets{?name,label}`};
  const f = {refs, releases, release, reads: [], hosts: []};
  const github = {
    auth: async () => ({token: 'synthetic'}),
    paginate: async (method, params, select) => method === 'releases' ? select({data: [...releases.values()]}) : f.assets,
    rest: {
      git: {
        getRef: async ({ref}) => {
          if (!refs.has(ref)) throw Object.assign(new Error('missing'), {status: 404});
          return {data: {ref: `refs/${ref}`, object: {type: 'commit', sha: refs.get(ref)}}};
        },
        createRef: async ({ref, sha}) => refs.set(ref.slice(5), sha),
        deleteRef: async ({ref}) => refs.delete(ref),
      },
      repos: {listReleases: 'releases', listReleaseAssets: 'assets',
        getReleaseByTag: async () => ({data: release}),
        getRelease: async ({release_id}) => ({data: releases.get(release_id)}),
        deleteRelease: async ({release_id}) => releases.delete(release_id)},
    },
  };
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    const id = Number(url.pathname.split('/').at(-1));
    f.hosts.push(url.hostname);
    const headers = new Headers(options.headers);
    if (url.hostname === 'api.github.com') {
      assert.equal(url.pathname, `/repos/${repo}/releases/assets/${id}`);
      assert.ok(headers.get('authorization') === 'Bearer synthetic');
      assert.equal(headers.get('accept'), 'application/octet-stream');
      assert.equal(options.redirect, 'manual');
      if (id % 2 === 0) return new Response(null, {status: 302, headers: {
        location: `https://${f.host || 'release-assets.githubusercontent.com'}/${id}?signature=private`,
      }});
    } else {
      assert.ok(!headers.has('authorization'));
      assert.equal(options.redirect, 'error');
    }
    f.reads.push(id);
    return new Response(f.bytes.get(id));
  });
  f.git = github.rest.git;
  f.reserve = () => reserve(github, context);
  f.inspect = phase => inspect(phase, github, context);
  f.cleanup = () => cleanup(github, context);
  f.reconcile = phase => reconcile(phase, github, context);
  f.publish = phase => {
    prepare(phase);
    releases.set(release.id, release);
    f.bytes = new Map();
    f.reads = [];
    const records = [];
    f.assets = fs.readdirSync('payload').sort().map((name, i) => {
      const bytes = fs.readFileSync(join('payload', name));
      const id = (phase === 'create' ? 1000 : 2000) + i;
      f.bytes.set(id, bytes);
      records.push([name, bytes.length, hash(bytes)]);
      return {id, name, size: bytes.length, digest: `sha256:${hash(bytes)}`, state: 'uploaded',
        url: `https://api.github.com/repos/${repo}/releases/assets/${id}`,
        browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${name}`};
    });
    f.out = {id: '9', url: release.html_url, upload_url: release.upload_url, assets: JSON.stringify([...f.assets].reverse())};
    if (!stable) Object.assign(f.out, {created: String(phase === 'create'), tag_name: tag, body: release.body});
    f.write = (extra = '') => fs.writeFileSync(`live105-${phase}.outputs`, Object.entries(f.out)
      .map(([key, value]) => key === 'id' ? `id=${value}\n` : `${key}<<END\n${value}\nEND\n`).join('') + extra);
    f.write();
    return {releaseId: 9, verified: single ? 12 : 105, manifestSha256: hash(JSON.stringify(records))};
  };
  return f;
}

test('single-wave controls use separate tags and verify every receipt and byte', async t => {
  const f = fixture(t, false, true);
  await f.reserve();
  for (const phase of ['create','replace']) {
    const expected = f.publish(phase);
    assert.deepEqual(await f.inspect(phase), expected);
    assert.equal(f.reads.length,12);
  }
  process.env.TAG_NAME = tag;
  await assert.rejects(f.cleanup(), /not this run/);
  process.env.TAG_NAME = 'perf12-47-3';
  await f.cleanup();
  assert.ok(!f.refs.has('tags/perf12-47-3'));
});

test('candidate verifies every byte and changes every ID without changing filenames or sizes', async t => {
  const f = fixture(t);
  await f.reserve();
  const created = f.publish('create');
  const original = f.bytes;
  const names = f.assets.map(a => a.name);
  assert.deepEqual(await f.inspect('create'), created);
  assert.deepEqual(f.reads, [...original.keys()]);
  const replaced = f.publish('replace');
  assert.deepEqual(f.assets.map(a => a.name), names);
  for (const [id, bytes] of original) {
    assert.ok(bytes.length > 0 && bytes.length <= 16384);
    assert.equal(f.bytes.get(id + 1000).length, bytes.length);
    assert.ok(!f.bytes.get(id + 1000).equals(bytes));
  }
  f.assets.at(-1).id = 1000;
  await assert.rejects(f.inspect('replace'), /retained prior asset ID/);
  f.assets.at(-1).id = 2104;
  assert.deepEqual(await f.inspect('replace'), replaced);
  assert.deepEqual(f.reads, [...f.bytes.keys()]);
  await f.cleanup();
  assert.deepEqual([...f.refs.keys()], ['tags/other']);
  assert.deepEqual([...f.releases.keys()], [1]);
});

test.describe('a failed replacement is reconciled read-only before cleanup', () => {
  for (const commit of ['before', 'after']) test(`upload interrupted ${commit} provider commit`, async t => {
    const f = fixture(t);
    await f.reserve();
    f.publish('create');
    await f.inspect('create');
    const originals = f.assets, originalBytes = f.bytes;
    f.publish('replace');
    const replaced = f.assets;
    for (const [id, bytes] of originalBytes) f.bytes.set(id, bytes);
    // 10 committed, the interrupted one, then unattempted originals.
    const lost = replaced[10].name;
    f.assets = [...replaced.slice(0, commit === 'after' ? 11 : 10), ...originals.slice(11)];
    const refs = [...f.refs], releases = [...f.releases.keys()];
    f.reads = [];
    assert.deepEqual(await f.reconcile('replace'), {phase: 'replace', release: 'published', expected: 105,
      total: commit === 'after' ? 105 : 104, replaced: commit === 'after' ? 11 : 10, original: 94,
      missing: commit === 'after' ? 0 : 1, missingNames: commit === 'after' ? [] : [lost], mismatched: [],
      unexpected: 0, duplicates: 0, downloads: commit === 'after' ? 105 : 104});
    assert.equal(f.reads.length, commit === 'after' ? 105 : 104);
    assert.deepEqual([...f.refs], refs);
    assert.deepEqual([...f.releases.keys()], releases);
    // A committed upload with wrong bytes is reported, never accepted as a replacement.
    f.bytes.set(replaced[0].id, Buffer.from('corrupt'));
    f.release.draft = true;
    const result = await f.reconcile('replace');
    assert.deepEqual(result.mismatched, [{name: replaced[0].name, id: replaced[0].id, original: false}]);
    assert.equal(result.release, 'draft');
    await f.cleanup();
  });
});

test('stable requires exact receipts and readback past the first page, not lifecycle outputs', async t => {
  const f = fixture(t, true);
  await f.reserve();
  const expected = f.publish('create');
  const receipts = JSON.parse(f.out.assets);
  const original = receipts.at(-1);
  for (const bad of [{id: 7}, {size: 0}, {digest: null}, {url: 'wrong'}, {browser_download_url: 'wrong'}, {state: 'starter'}]) {
    receipts[receipts.length - 1] = {...original, ...bad};
    f.out.assets = JSON.stringify(receipts);
    f.write();
    await assert.rejects(f.inspect('create'), /asset metadata mismatch/);
  }
  receipts[receipts.length - 1] = original;
  f.out.assets = JSON.stringify(receipts);
  f.write();
  const last = f.bytes.get(1104);
  f.bytes.set(1104, Buffer.alloc(last.length));
  await assert.rejects(f.inspect('create'), /download mismatch/);
  f.bytes.set(1104, last);
  assert.deepEqual(await f.inspect('create'), expected);
});

test('rejects duplicate outputs, incorrect lifecycle and untrusted redirects without logging their contents', async t => {
  const f = fixture(t);
  await f.reserve();
  f.publish('create');
  f.write('id=9\n');
  await assert.rejects(f.inspect('create'), /duplicate action output/);
  f.out.created = 'false';
  f.write();
  await assert.rejects(f.inspect('create'), /created output/);
  f.out.created = 'true';
  f.write();
  f.host = 'release-assets.githubusercontent.com.invalid';
  await assert.rejects(f.inspect('create'), {message: 'asset download failed'});
  assert.deepEqual(f.hosts, ['api.github.com']);
});

test('refuses collisions and only removes an owned partial release or a bare reservation', async t => {
  const f = fixture(t);
  f.releases.set(9, f.release);
  await assert.rejects(f.reserve(), /release already exists/);
  assert.ok(!f.refs.has(`tags/${tag}`));
  f.releases.delete(9);
  await f.reserve();
  await assert.rejects(f.reserve(), /tag already exists/);
  await f.cleanup();
  await f.reserve();
  f.release.draft = true;
  f.releases.set(9, f.release);
  f.releases.set(10, {...f.release, id: 10});
  await assert.rejects(f.cleanup(), /expected one release/);
  f.releases.delete(10);
  f.refs.set(`tags/${tag}`, 'b'.repeat(40));
  await assert.rejects(f.cleanup(), /moved/);
  f.refs.set(`tags/${tag}`, context.sha);
  f.release.author.login = 'other';
  await assert.rejects(f.cleanup(), /owner or identity/);
  f.release.author.login = 'github-actions[bot]';
  assert.ok(f.releases.has(9) && f.refs.has(`tags/${tag}`));
  await f.cleanup();
  assert.ok(!f.releases.has(9) && !f.refs.has(`tags/${tag}`));
});

test('a stale read after a successful delete is checked again without replay', async t => {
  const f = fixture(t);
  await f.reserve();
  const remove = t.mock.method(f.git, 'deleteRef');
  const read = f.git.getRef;
  let stale = 0;
  t.mock.method(f.git, 'getRef', async args => {
    if (remove.mock.callCount() && stale++ === 0) {
      return {data:{ref:`refs/${args.ref}`,object:{type:'commit',sha:context.sha}}};
    }
    return read(args);
  });
  await f.cleanup();
  assert.equal(stale,2);
  assert.equal(remove.mock.callCount(),1);
  assert.deepEqual([...f.refs.keys()],['tags/other']);
});

test('a changed target after deletion halts verification without touching it', async t => {
  const f = fixture(t);
  await f.reserve();
  const changed = 'b'.repeat(40);
  const remove = t.mock.method(f.git, 'deleteRef', async ({ref}) => f.refs.set(ref,changed));
  await assert.rejects(f.cleanup(), /moved/);
  assert.equal(remove.mock.callCount(),1);
  assert.equal(f.refs.get(`tags/${tag}`),changed);
});

test('an action receipt protects cleanup even before inspection succeeds', async t => {
  const f = fixture(t);
  await f.reserve();
  f.publish('create');
  f.out.id = '8';
  f.write();
  await assert.rejects(f.cleanup(), /release ID changed/);
  assert.ok(f.releases.has(9) && f.refs.has(`tags/${tag}`));
});
