// Trusted checkouts only. Regression contracts for v3.1.1: provider filename
// normalization, publication recovery, optional labels and boolean inputs.
// Each hazard is paired with the ordinary workflow that must keep working.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { invoke, load, sha256 } from './action-under-test.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { group: { type: 'string', multiple: true } } });
const [checkout, sha] = positionals;
assert.equal(positionals.length, 2,
  'usage: node scripts/regressions.mjs /absolute/action-checkout FULL_COMMIT_SHA [--group names|publish|labels|booleans|states|globs]...');
const { bundle, digest, strict } = await load(checkout, sha);
console.log(JSON.stringify({ sha, node: process.version, platform: process.platform, bundle_sha256: digest }));

// Names recorded from GitHub, never computed here. The rest follow from rows in the same table.
const observed = JSON.parse(await readFile(new URL('../docs/github-asset-names.json', import.meta.url), 'utf8')).names;
const stored = Object.assign(Object.create(null), Object.fromEntries(observed.map(row => [row.name, row.stored])), {
  'plain.txt': 'plain.txt', 'a+b@c_d-e.txt': 'a+b@c_d-e.txt', 'my file.txt': 'my.file.txt', 'my~file.txt': 'my.file.txt',
  '.config': 'default.config', 'x(1).txt': 'x.1.txt', 'x[1].txt': 'x.1.txt', 'h#h.txt': 'h.h.txt',
});
const windows = process.platform === 'win32';
const usable = name => !windows || !/[<>:"|?*\\]/.test(name);
const repo = 'fixture/regressions';
const tag = 'v1';
const base = `/repos/${repo}/releases`;
const reset = 'reset';
const cut = Symbol('truncated body');
const bytes = value => Buffer.from(value);

// A small stateful provider. `github: false` models servers that keep names.
class Provider {
  constructor({ github = true, former, draft, assets = [], immutable, hook, exists = true, prerelease = false } = {}) {
    Object.assign(this, { github, former, hook, nextId: 1000, trace: [], blobs: new Map() });
    this.release = exists ? this.make({ draft: !!draft, prerelease, immutable }) : undefined;
    for (const asset of assets) this.add({ label: null, state: 'uploaded', bytes: bytes(`old ${asset.name}`), ...asset });
  }
  make(fields) {
    return { id: 71, tag_name: tag, name: tag, body: 'notes', target_commitish: 'main', assets: [], ...fields };
  }
  add({ bytes: data, ...asset }) {
    const row = { size: data.length, digest: `sha256:${sha256(data)}`, ...asset };
    this.release.assets.push(row);
    this.blobs.set(row.id, data);
    return row;
  }
  view(release = this.release) {
    const path = release.draft ? 'untagged-71' : release.tag_name;
    return { ...release, url: `${this.origin}${base}/71`, html_url: `${this.origin}/releases/${path}`, upload_url: `${this.origin}${base}/71/assets{?name,label}`,
      assets: release.assets.map(asset => ({ ...asset, browser_download_url: `${this.origin}/releases/download/${path}/${asset.name}` })) };
  }
  // Requests that change provider state, in order.
  get writes() { return this.trace.filter(row => row.write); }
  count(kind) { return this.trace.filter(row => row.kind === kind).length; }

  route(method, url, raw) {
    const path = url.pathname;
    const json = () => (raw.length ? JSON.parse(raw) : {});
    const { release } = this;
    if (path === '/graphql') return ['discover', () => [200, { data: { repository: { releases: {
      nodes: release ? [{ databaseId: release.id, tagName: release.tag_name }] : [], pageInfo: { hasNextPage: false, endCursor: null } } } } }]];
    if (path === `${base}/generate-notes`) return ['notes', () => [200, { name: tag, body: 'generated notes' }]];
    if (path === `${base}/tags/${tag}`) return ['lookup', () => (release && !release.draft ? [200, this.view()] : [404, { message: 'Not Found' }])];
    if (method === 'POST' && path === base) return ['create', () => {
      assert.ok(!release, 'second release created');
      const input = json();
      this.release = this.make({ draft: !!input.draft, prerelease: !!input.prerelease, name: input.name, body: input.body ?? null });
      return [201, this.view()];
    }, true];
    if (path === `${base}/71`) {
      if (method === 'GET') return ['read', () => (release ? [200, this.view()] : [404, { message: 'Not Found' }])];
      if (method === 'DELETE') return ['delete-release', () => { this.release = undefined; return [204]; }, true];
      const input = json();
      return [input.draft === false ? 'publish' : 'edit', () => { Object.assign(release, input); return [200, this.view()]; }, true];
    }
    if (method === 'GET' && path === `${base}/71/assets`) return ['list', () => [200, this.view().assets]];
    const id = Number(path.split('/').at(-1));
    if (method === 'DELETE') return ['delete', () => {
      const at = release.assets.findIndex(asset => asset.id === id);
      assert.ok(at >= 0, `unknown or repeated DELETE ${id}`);
      release.assets.splice(at, 1);
      return [204];
    }, true, id];
    if (method === 'PATCH') return ['label', () => {
      const asset = release.assets.find(row => row.id === id);
      const { label } = json();
      if (/[\u{10000}-\u{10ffff}]/u.test(label)) return [422, { message: 'Validation Failed',
        errors: [{ field: 'label', message: "label doesn't accept 4-byte Unicode" }] }];
      asset.label = label;
      return [200, this.view().assets.find(row => row.id === id)];
    }, true, id];
    assert.equal(`${method} ${path}`, `POST ${base}/71/assets`);
    const requested = url.searchParams.get('name');
    return ['upload', () => {
      const name = this.github ? stored[requested] ?? requested : requested;
      const same = other => (this.github ? other.toLowerCase() === name.toLowerCase() : other === name);
      if (release.assets.some(asset => same(asset.name))) return [422, { message: 'Validation Failed',
        errors: [{ resource: 'ReleaseAsset', code: 'already_exists', field: 'name' }] }];
      const row = this.add({ id: this.nextId++, name, label: null, state: 'uploaded', bytes: raw });
      return [201, this.view().assets.find(asset => asset.id === row.id)];
    }, true, requested];
  }

  async listen() {
    this.server = createServer(async (req, res) => {
      try {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        // GitHub redirects a repository's former name; 307 keeps the method.
        const old = `/repos/${this.former}/`;
        if (this.former && req.url.startsWith(old)) {
          this.trace.push({ kind: 'redirect', subject: req.method, status: 307 });
          return res.writeHead(307, { location: `${this.origin}/repos/${repo}/${req.url.slice(old.length)}` }).end();
        }
        const [kind, apply, write = false, subject] = this.route(req.method, new URL(req.url, this.origin), Buffer.concat(chunks));
        const row = { kind, write, subject };
        this.trace.push(row);
        // A hook decides whether the operation is applied and what the client sees.
        const [status, data, headers] = this.hook?.({ kind, subject, nth: this.count(kind), apply, provider: this }) ?? apply();
        row.status = status;
        if (status === reset) return req.socket.destroy();
        // Headers arrive, then the connection drops inside the body.
        if (data === cut) {
          res.writeHead(status, { 'content-type': 'application/json', 'content-length': '5000' });
          res.write('{"id":71,');
          return setTimeout(() => req.socket.destroy(), 50);
        }
        res.writeHead(status, { 'content-type': 'application/json',
          ...(this.github && { 'x-github-request-id': 'FIXTURE' }), ...headers });
        res.end(data === undefined ? undefined : JSON.stringify(data));
      } catch (error) {
        this.violation ??= error;
        res.writeHead(400).end();
      }
    });
    this.server.listen(0, '127.0.0.1');
    await once(this.server, 'listening');
    this.origin = `http://127.0.0.1:${this.server.address().port}`;
  }
  close() { this.server.close(); this.server.closeAllConnections(); }
}

const root = await mkdtemp(join(tmpdir(), 'qualify-regressions-'));
const bundlePath = join(root, 'index.cjs');
await writeFile(bundlePath, bundle);
let fixtures = 0;

// `files` maps a path to its contents. Glob a directory, so names never need escaping.
async function act(provider, files = {}, inputs = {}) {
  const dir = join(root, `run-${fixtures++}`);
  const groups = new Set();
  for (const [path, data] of Object.entries(files)) {
    const file = path.includes('/') ? path : `files/${path}`;
    groups.add(`${dirname(file)}/*`);
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(join(dir, file), data);
  }
  await mkdir(dir, { recursive: true });
  const result = await invoke(dir, bundlePath, { origin: provider.origin, repo, tag,
    inputs: { ...(groups.size && { INPUT_FILES: [...groups].join('\n') }), ...inputs } });
  if (provider.violation) throw provider.violation;
  return result;
}

const scenarios = [];
const scenario = (group, name, options, body) => scenarios.push({ group, name: `${group}/${name}`, options, body });
function succeeded(result) {
  assert.deepEqual(result.errors, []);
  assert.equal(result.code, 0);
}
function failed(result, pattern) {
  assert.equal(result.code, 1, 'expected a failed step');
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], pattern);
  assert.deepEqual(result.outputs, {}, 'failed step emitted outputs');
}
function inventory(provider, expected) {
  assert.deepEqual(provider.release.assets.map(({ id, name }) => [name, provider.blobs.get(id).toString()]).sort(), expected.sort());
}
const unchanged = (provider, before) => assert.deepEqual(provider.release.assets, before);
const refused = /ambiguous|collision|refusing|label/i;

// ---- Filenames ----------------------------------------------------------
for (const name of ['plain.txt', 'a+b@c_d-e.txt', 'my file.txt', '.config', 'pkg_1.0~rc1-1_amd64.deb', 'x(1).txt', 'a..b.txt',
  'h#h.txt', 'a:b.txt', 'ünï.txt', 'ß.txt', '中文.txt', '日本語-1.0.zip', 'a.中文', '中文', 'é', 'emoji😀.txt', 'é😀~(1).tar.gz']) {
  if (!usable(name)) continue;
  scenario('names', `rerun ${name}`, { exists: false }, async provider => {
    provider.release = provider.make({ draft: false });
    provider.add({ id: 5, name: 'unrelated.bin', label: 'keep', state: 'uploaded', bytes: bytes('keep') });
    for (const version of ['one', 'two', 'three']) {
      const before = provider.release.assets.find(asset => asset.name === stored[name])?.id;
      const result = await act(provider, { [name]: version });
      succeeded(result);
      inventory(provider, [['unrelated.bin', 'keep'], [stored[name], version]]);
      const asset = provider.release.assets.find(row => row.name === stored[name]);
      assert.notEqual(asset.id, before);
      assert.deepEqual(JSON.parse(result.outputs.assets).map(row => [row.id, row.digest]), [[asset.id, `sha256:${sha256(bytes(version))}`]]);
      if (stored[name] !== name && !/😀/u.test(name)) assert.equal(asset.label, name);
    }
    assert.equal(provider.release.assets[0].label, 'keep');
  });
}
scenario('names', 'skip a renamed asset without overwrite',
  { assets: [{ id: 1, name: 'a.b.txt', label: 'a~b.txt' }] }, async provider => {
    const before = structuredClone(provider.release.assets);
    const result = await act(provider, { 'a~b.txt': 'new' }, { INPUT_OVERWRITE_FILES: 'false' });
    succeeded(result);
    assert.equal(result.outputs.assets, '[]');
    unchanged(provider, before);
    assert.deepEqual(provider.writes, []);
  });
// A skip must never hide a different file that GitHub would store under the same name.
for (const [name, assets] of [
  ['another file in the same script', [{ id: 1, name: 'default.txt', label: '한국어.txt' }], '中文.txt'],
  ['another punctuation variant', [{ id: 1, name: 'a.b.txt', label: 'a#b.txt' }], 'a~b.txt'],
  ['a name that differs only in case', [{ id: 1, name: 'A.B.txt' }], 'a.b.txt'],
].map(([title, rows, file]) => [title, [rows, file]])) scenario('names', `do not skip ${name}`, { draft: true, assets: assets[0] }, async provider => {
  const before = structuredClone(provider.release.assets);
  failed(await act(provider, { [assets[1]]: 'new' }, { INPUT_OVERWRITE_FILES: 'false' }), refused);
  unchanged(provider, before);
  assert.deepEqual(provider.writes, []);
  assert.equal(provider.release.draft, true, 'published without the file');
});
scenario('names', 'skip an asset whose label was edited by hand', { draft: true,
  assets: [{ id: 1, name: 'my.file.txt', label: 'Windows installer' }] }, async provider => {
  succeeded(await act(provider, { 'my file.txt': 'new' }, { INPUT_OVERWRITE_FILES: 'false' }));
  inventory(provider, [['my.file.txt', 'old my.file.txt']]);
  assert.equal(provider.release.draft, false);
});
for (const [left, right] of [['a~b.txt', 'a.b.txt'], ['x(1).txt', 'x[1].txt'], ['中文.txt', '한국어.txt'], ['my file.txt', 'my~file.txt'],
  ['1/App.txt', '2/app.txt']]) {
  for (const exists of [false, true]) scenario('names', `local conflict ${left} and ${right}, ${exists ? 'existing' : 'new'} release`,
    { exists }, async provider => {
      failed(await act(provider, { [left]: '1', [right]: '2' }, { INPUT_BODY: 'edited' }), refused);
      assert.deepEqual(provider.writes, [], 'mutated a release before rejecting local names');
    });
}
for (const [name, assets] of [
  ['label belongs to another file', [{ id: 1, name: 'a.b.txt', label: 'a#b.txt' }]],
  ['label alone', [{ id: 1, name: 'other.txt', label: 'a~b.txt' }]],
  ['duplicate stored names', [{ id: 1, name: 'a.b.txt', label: 'a~b.txt' }, { id: 2, name: 'a.b.txt', label: 'a~b.txt' }]],
  ['a name that differs only in case', [{ id: 1, name: 'A.B.txt' }]],
  ['duplicate IDs', [{ id: 1, name: 'a.b.txt', label: 'a~b.txt' }, { id: 1, name: 'z.txt' }]],
]) scenario('names', `refuse ${name}`, { assets }, async provider => {
  const before = structuredClone(provider.release.assets);
  failed(await act(provider, { 'a~b.txt': 'new' }, { INPUT_BODY: 'edited' }), refused);
  assert.deepEqual(provider.writes, []);
  unchanged(provider, before);
});
scenario('names', 'other labels do not block a renamed replacement', { assets: [
  { id: 1, name: 'legacy.txt', label: 'a~b.txt' }, { id: 2, name: 'a.b.txt', label: 'a~b.txt' }] }, async provider => {
  succeeded(await act(provider, { 'a~b.txt': 'new' }));
  assert.deepEqual(provider.writes.filter(row => row.kind === 'delete').map(row => row.subject), [2]);
  inventory(provider, [['legacy.txt', 'old legacy.txt'], ['a.b.txt', 'new']]);
});
for (const applied of [false, true]) scenario('names', `interrupted renamed replacement, upload ${applied ? 'applied' : 'lost'}`,
  { assets: [{ id: 1, name: 'a.b.txt', label: 'a~b.txt' }, { id: 2, name: 'keep.txt' }],
    hook: ({ kind, nth, apply }) => { if (kind === 'upload' && nth === 1) { if (applied) apply(); return [reset]; } } }, async provider => {
    failed(await act(provider, { 'a~b.txt': 'new' }), /./);
    assert.equal(provider.count('upload'), 1, 'upload replayed');
    assert.equal(provider.count('delete'), 1);
    inventory(provider, [['keep.txt', 'old keep.txt'], ...(applied ? [['a.b.txt', 'new']] : [])]);
    // The surviving upload never received its label. A deliberate rerun must still converge.
    succeeded(await act(provider, { 'a~b.txt': 'newer' }));
    inventory(provider, [['keep.txt', 'old keep.txt'], ['a.b.txt', 'newer']]);
    assert.equal(provider.release.assets.find(asset => asset.name === 'a.b.txt').label, 'a~b.txt');
  });
scenario('names', 'raw provider keeps distinct names', { github: false }, async provider => {
  for (const version of ['one', 'two']) {
    succeeded(await act(provider, { 'a~b.txt': version, 'a.b.txt': `${version}!`, '中文.txt': version, '한국어.txt': `${version}!` }));
    inventory(provider, [['a~b.txt', version], ['a.b.txt', `${version}!`], ['中文.txt', version], ['한국어.txt', `${version}!`]]);
  }
});
scenario('names', 'raw provider keeps names that differ in case', { github: false }, async provider => {
  succeeded(await act(provider, { '1/App.txt': 'one', '2/app.txt': 'two' }));
  inventory(provider, [['App.txt', 'one'], ['app.txt', 'two']]);
});
scenario('names', 'raw provider replaces only the exact name',
  { github: false, assets: [{ id: 1, name: 'a~b.txt' }, { id: 2, name: 'a.b.txt' }] }, async provider => {
    succeeded(await act(provider, { 'a~b.txt': 'new' }));
    assert.deepEqual(provider.writes.filter(row => row.kind === 'delete').map(row => row.subject), [1]);
    inventory(provider, [['a~b.txt', 'new'], ['a.b.txt', 'old a.b.txt']]);
  });

// ---- Publication --------------------------------------------------------
const draft = { draft: true };
const publishing = (name, options, body) => scenario('publish', name, { ...draft, ...options }, body);
const onPublish = action => ({ kind, ...rest }) => (kind === 'publish' ? action(rest) : undefined);
const gateway = [502, { message: 'Server Error' }];
function published(provider, result, patches) {
  succeeded(result);
  assert.equal(provider.release.draft, false);
  assert.equal(provider.count('publish'), patches);
  assert.equal(result.outputs.id, '71');
  assert.equal(result.outputs.url, `${provider.origin}/releases/${tag}`);
  assert.equal(result.outputs.body, provider.release.body);
  const [asset] = JSON.parse(result.outputs.assets);
  assert.equal(asset.browser_download_url, `${provider.origin}/releases/download/${tag}/f.txt`);
  assert.equal(provider.count('upload'), 1, 'publication recovery repeated an upload');
  assert.equal(provider.count('create'), 0);
}
const file = { 'f.txt': 'data' };
publishing('ordinary', {}, async provider => {
  published(provider, await act(provider, file), 1);
  const at = provider.trace.findIndex(row => row.kind === 'publish');
  assert.deepEqual(provider.trace.slice(at + 1).filter(row => row.kind === 'read'), [], 'ordinary publication needs no recovery read');
});
for (const [label, response] of [['502', gateway], ['lost response', [reset]]]) {
  publishing(`${label}, not applied`, { hook: onPublish(({ nth }) => (nth === 1 ? response : undefined)) },
    async provider => published(provider, await act(provider, file), 2));
  publishing(`${label}, applied`, { hook: onPublish(({ nth, apply }) => { if (nth === 1) { apply(); return response; } }) },
    async provider => published(provider, await act(provider, file), 1));
}
publishing('response cut off in the body, applied', { hook: onPublish(({ nth, apply }) => { if (nth === 1) { apply(); return [200, cut]; } }) },
  async provider => published(provider, await act(provider, file), 1));
publishing('response cut off without files', { hook: onPublish(({ nth, apply }) => { if (nth === 1) { apply(); return [200, cut]; } }) },
  async provider => {
    const result = await act(provider);
    succeeded(result);
    assert.equal(result.outputs.url, `${provider.origin}/releases/${tag}`);
  });
publishing('first request commits late and the second is rejected', { hook: onPublish(({ nth, apply }) => {
  if (nth === 1) return gateway;
  apply();
  return [422, { message: 'Validation Failed' }];
}) }, async provider => published(provider, await act(provider, file), 2));
publishing('applied but briefly visible as a draft', { hook: ({ kind, nth, apply, provider }) => {
  if (kind === 'publish' && nth === 1) { apply(); return gateway; }
  if (kind === 'read' && provider.count('publish') && !provider.stale) {
    provider.stale = true;
    return [200, provider.view({ ...provider.release, draft: true })];
  }
} }, async provider => published(provider, await act(provider, file), 1));
publishing('persistent 502 is bounded', { hook: onPublish(() => gateway) }, async provider => {
  failed(await act(provider, file), /release 71.*draft|draft.*release 71/i);
  assert.equal(provider.count('publish'), 2);
  assert.equal(provider.release.draft, true);
  inventory(provider, [['f.txt', 'data']]);
  provider.hook = undefined;
  succeeded(await act(provider, file));
  assert.equal(provider.release.draft, false);
});
publishing('second response lost after commit', { hook: onPublish(({ nth, apply }) => { if (nth === 2) apply(); return gateway; }) },
  async provider => published(provider, await act(provider, file), 2));
for (const [label, alter] of [['tag changed', release => { release.tag_name = 'v2'; }],
  ['prerelease changed', release => { release.prerelease = true; }],
  ['target changed', release => { release.target_commitish = 'other'; }]]) {
  publishing(`uncertain: ${label}`, { hook: onPublish(({ provider }) => { alter(provider.release); return gateway; }) }, async provider => {
    failed(await act(provider, file), /release 71/i);
    assert.equal(provider.count('publish'), 1, 'published a release that changed');
  });
}
publishing('uncertain: release removed', { hook: onPublish(({ provider }) => { provider.release = undefined; return gateway; }) }, async provider => {
  failed(await act(provider, file), /release 71/i);
  assert.equal(provider.count('publish'), 1);
  assert.equal(provider.count('create'), 0);
});
publishing('uncertain: state unreadable', { hook: ({ kind, provider }) => {
  if (kind === 'publish') return gateway;
  if (kind === 'read' && provider.count('publish')) return [403, { message: 'fixture-read-denied' }];
} }, async provider => {
  failed(await act(provider, file), /release 71/i);
  assert.equal(provider.count('publish'), 1);
});
publishing('another publisher finished it', { hook: onPublish(({ provider }) => { provider.release.draft = false; return gateway; }) },
  async provider => published(provider, await act(provider, file), 1));
// Exact GitHub response, observed live when two runs publish one draft at the same time.
const overlap = [422, { message: 'Validation Failed',
  errors: [{ resource: 'Release', code: 'custom', message: 'Published releases must have a valid tag' }] }];
const overtaken = { hook: onPublish(({ provider }) => { provider.release.draft = false; return overlap; }) };
publishing('overlapping request loses to another publisher', overtaken, async provider => published(provider, await act(provider, file), 1));
if (strict) publishing('overlapping request reports the other release when asked', overtaken, async provider => {
  failed(await act(provider, file, { INPUT_FAIL_ON_PUBLISHED_RELEASE: 'true' }), /already has a published release/);
  assert.equal(provider.count('publish'), 1);
});
publishing('recovers an immutable publication', { hook: onPublish(({ nth, apply, provider }) => {
  if (nth === 1) { apply(); provider.release.immutable = true; return [reset]; }
}) }, async provider => published(provider, await act(provider, file), 1));
publishing('discussion request survives one retry', { hook: onPublish(({ nth }) => (nth === 1 ? gateway : undefined)) }, async provider => {
  provider.release.draft = true;
  published(provider, await act(provider, file, { INPUT_DISCUSSION_CATEGORY_NAME: 'Announcements' }), 2);
  assert.equal(provider.release.discussion_category_name, 'Announcements');
});
for (const [status, reason] of [[422, 'tag_name is not a valid tag'], [403, 'Resource not accessible by integration'], [404, 'Not Found'],
  [409, 'fixture-conflict']]) {
  publishing(`${status} rejection explains itself`, { hook: onPublish(() => [status, { message: reason }]) }, async provider => {
    const result = await act(provider, file);
    failed(result, new RegExp(reason));
    assert.match(result.errors[0], new RegExp(String(status)));
    assert.equal(provider.count('publish'), 1, 'replayed a definitive rejection');
    assert.equal(provider.release.draft, true);
  });
}
publishing('blocked tag removes only the draft this run created', { exists: false, hook: onPublish(() => [422, { message: 'Validation Failed',
  errors: [{ field: 'pre_receive', message: 'Repository rule violations: creations being restricted' }] }]) }, async provider => {
  failed(await act(provider, file), /blocked by repository rules/);
  assert.equal(provider.release, undefined);
  assert.equal(provider.count('publish'), 1);
});

// ---- Optional labels ----------------------------------------------------
const spaced = { 'my file.txt': 'data' };
const onLabel = action => ({ kind, ...rest }) => (kind === 'label' ? action(rest) : undefined);
const quota = [403, { message: 'API rate limit exceeded' }, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '4102444800' }];
const throttled = [429, { message: 'secondary rate limit' }, { 'retry-after': '120' }];
scenario('labels', 'ordinary', draft, async provider => {
  succeeded(await act(provider, spaced));
  assert.equal(provider.release.assets[0].label, 'my file.txt');
  assert.equal(provider.release.draft, false);
});
for (const [label, response] of [['429', throttled], ['quota 403', quota], ['permission 403', [403, { message: 'denied' }]],
  ['422', [422, { message: 'Validation Failed' }]], ['503', [503, { message: 'unavailable' }]], ['lost response', [reset]]]) {
  scenario('labels', `${label} does not invalidate verified uploads`, { ...draft, hook: onLabel(() => response) }, async provider => {
    const result = await act(provider, { ...spaced, 'b.txt': 'b', 'c.txt': 'c' });
    succeeded(result);
    assert.equal(provider.release.draft, false);
    inventory(provider, [['my.file.txt', 'data'], ['b.txt', 'b'], ['c.txt', 'c']]);
    assert.equal(JSON.parse(result.outputs.assets).length, 3);
    assert.match(result.log, /label/i);
  });
}
scenario('labels', 'throttling still protects later originals', { draft: true, hook: onLabel(() => throttled),
  assets: [{ id: 1, name: 'z.txt' }] }, async provider => {
  const before = structuredClone(provider.release.assets);
  failed(await act(provider, { '1/my file.txt': 'data', '2/z.txt': 'new' }, { INPUT_PRESERVE_ORDER: 'true' }), /./);
  assert.equal(provider.count('delete'), 0, 'deleted an original after quota evidence');
  assert.deepEqual(provider.release.assets.filter(asset => asset.id === 1), before);
  assert.equal(provider.release.draft, true);
});
scenario('labels', 'a real upload failure still fails', { draft: true, hook: ({ kind, subject }) => {
  if (kind === 'label') return throttled;
  if (kind === 'upload' && subject === 'z.txt') return [503, { message: 'fixture-upload-failed' }];
} }, async provider => {
  failed(await act(provider, { '1/my file.txt': 'data', '2/z.txt': 'new' }, { INPUT_PRESERVE_ORDER: 'true' }), /fixture-upload-failed/);
  assert.equal(provider.release.draft, true);
});
scenario('labels', 'a label response with wrong bytes still fails', { draft: true, hook: onLabel(({ apply, provider }) => {
  const [status, data] = apply();
  provider.release.assets[0].digest = `sha256:${'0'.repeat(64)}`;
  return [status, { ...data, digest: `sha256:${'0'.repeat(64)}` }];
}) }, async provider => {
  failed(await act(provider, spaced), /SHA-256 mismatch/);
  assert.equal(provider.release.draft, true);
});

// ---- Boolean inputs -----------------------------------------------------
const yes = ['true', 'True', 'TRUE', ' true ', '\ttRuE\n'];
const no = ['false', 'False', 'FALSE', ' false '];
const unknown = ['yes', 'no', 'on', '0', '1', 'truthy', '   '];
const show = value => (value === undefined ? 'omitted' : JSON.stringify(value));
// Before v3.2.0 an unrecognized value still means false, but never silently.
const warned = (result, input, value) => {
  const matching = result.warnings.filter(text => text.includes(input));
  assert.equal(matching.length, unknown.includes(value) ? 1 : 0, `warnings for ${input}: ${JSON.stringify(result.warnings)}`);
};
for (const value of [undefined, '', ...yes, ...no, ...unknown]) {
  const input = name => (value === undefined ? {} : { [name]: value });
  const on = yes.includes(value);
  if (strict && unknown.includes(value)) {
    for (const name of ['draft', 'prerelease', 'overwrite_files', 'fail_on_unmatched_files']) {
      scenario('booleans', `${name} ${show(value)}`, { assets: [{ id: 1, name: 'f.txt' }] }, async provider => {
        failed(await act(provider, file, { [`INPUT_${name.toUpperCase()}`]: value }), new RegExp(`(^|\\s|%0A)${name} is `));
        assert.deepEqual(provider.trace, [], 'contacted the provider before rejecting an input');
      });
    }
    continue;
  }
  scenario('booleans', `draft ${show(value)}`, { exists: false }, async provider => {
    const result = await act(provider, {}, input('INPUT_DRAFT'));
    succeeded(result);
    assert.equal(provider.release.draft, on, on ? 'published a release requested as a draft' : 'left a draft');
    warned(result, 'draft', value);
  });
  scenario('booleans', `prerelease ${show(value)}`, { exists: false }, async provider => {
    const result = await act(provider, {}, input('INPUT_PRERELEASE'));
    succeeded(result);
    assert.equal(provider.release.prerelease, on);
    warned(result, 'prerelease', value);
  });
  scenario('booleans', `overwrite_files ${show(value)}`, { assets: [{ id: 1, name: 'f.txt' }] }, async provider => {
    const result = await act(provider, file, { INPUT_OVERWRITE_FILES: undefined, ...input('INPUT_OVERWRITE_FILES') });
    succeeded(result);
    const replace = on || !value;
    assert.equal(provider.count('delete'), replace ? 1 : 0);
    inventory(provider, [['f.txt', replace ? 'data' : 'old f.txt']]);
    warned(result, 'overwrite_files', value);
  });
  scenario('booleans', `fail_on_unmatched_files ${show(value)}`, { exists: false }, async provider => {
    const result = await act(provider, {}, { INPUT_FILES: 'missing-*', ...input('INPUT_FAIL_ON_UNMATCHED_FILES') });
    if (on) {
      failed(result, /does not match any files/);
      assert.deepEqual(provider.writes, []);
    } else {
      succeeded(result);
      assert.equal(provider.release.draft, false);
    }
    warned(result, 'fail_on_unmatched_files', value);
  });
}
scenario('booleans', 'a long unrecognized value is not printed', { exists: false }, async provider => {
  const secret = 'S3cr3t'.repeat(40);
  const result = await act(provider, {}, { INPUT_PRERELEASE: secret });
  assert.ok(!result.log.includes('S3cr3tS3cr3t'), 'printed part of a value that the runner could not mask');
  if (strict) failed(result, /(^|\s|%0A)prerelease is /);
  else warned(result, 'prerelease', 'yes');
});
if (strict) {
  scenario('inputs', 'empty files with strict matching warns', { exists: false }, async provider => {
    const result = await act(provider, {}, { INPUT_FILES: '', INPUT_FAIL_ON_UNMATCHED_FILES: 'true' });
    succeeded(result);
    assert.match(result.warnings.join(), /files is empty/);
    assert.equal(provider.release.draft, false);
  });
  scenario('inputs', 'generated notes replace an unreadable body_path', { exists: false }, async provider => {
    const result = await act(provider, {}, { INPUT_BODY_PATH: 'missing.md', INPUT_GENERATE_RELEASE_NOTES: 'true' });
    succeeded(result);
    assert.match(result.warnings.join(), /body_path/);
    assert.equal(provider.release.body, 'generated notes');
  });
  scenario('inputs', 'a release without files still works', { exists: false }, async provider => {
    succeeded(await act(provider));
    assert.equal(provider.release.draft, false);
  });
  scenario('inputs', 'an unreadable body_path fails first', {}, async provider => {
    failed(await act(provider, file, { INPUT_BODY_PATH: 'missing.md' }), /body_path/);
    assert.deepEqual(provider.trace, []);
  });
  scenario('inputs', 'body is the fallback for an unreadable body_path', { exists: false }, async provider => {
    succeeded(await act(provider, file, { INPUT_BODY_PATH: 'missing.md', INPUT_BODY: 'fallback' }));
    assert.equal(provider.release.body, 'fallback');
  });
}
scenario('booleans', 'prerelease omitted preserves an existing prerelease', { prerelease: true }, async provider => {
  succeeded(await act(provider, {}, { INPUT_BODY: 'edited' }));
  assert.equal(provider.release.prerelease, true);
});

// ---- Renamed repository -------------------------------------------------
const former = 'fixture/former';
scenario('states', 'replace and label assets through a former repository name', { former,
  assets: [{ id: 1, name: 'my.file.txt', label: 'my file.txt' }] }, async provider => {
  for (const version of ['one', 'two']) {
    succeeded(await act(provider, { 'my file.txt': version }, { INPUT_REPOSITORY: former }));
    inventory(provider, [['my.file.txt', version]]);
    assert.equal(provider.release.assets[0].label, 'my file.txt');
  }
});
// GitHub turns a published release into a draft when an update sends draft: true.
const publishedMeanwhile = { draft: true, hook: ({ kind, provider, nth }) => {
  if (provider.published && provider.release.draft) provider.reverted = true;
  if (kind === 'edit' && nth === 1) { provider.release.draft = false; provider.published = true; }
} };
for (const draft of ['', 'true']) {
  scenario('states', `an update does not unpublish a release, draft ${show(draft)}`, publishedMeanwhile, async provider => {
    succeeded(await act(provider, file, { INPUT_BODY: 'edited', INPUT_DRAFT: draft }));
    assert.ok(provider.published && !provider.reverted, 'a published release became a draft');
    assert.equal(provider.release.draft, false);
  });
}
scenario('states', 'a refused redirect deletes nothing', { former, assets: [{ id: 1, name: 'f.txt' }],
  hook: ({ kind, apply }) => {
    const [status, data] = apply();
    return kind === 'lookup' ? [status, { ...data, url: 'https://example.invalid/repos/other/name/releases/71' }] : [status, data];
  } }, async provider => {
  const before = structuredClone(provider.release.assets);
  failed(await act(provider, file, { INPUT_REPOSITORY: former }), /redirect|renamed|current name/i);
  unchanged(provider, before);
});

// ---- Existing release states --------------------------------------------
scenario('states', 'draft true keeps an existing draft and its renamed asset current', { draft: true }, async provider => {
  for (const version of ['one', 'two']) {
    succeeded(await act(provider, { 'a~b.txt': version }, { INPUT_DRAFT: 'true' }));
    assert.equal(provider.release.draft, true);
    inventory(provider, [['a.b.txt', version]]);
  }
  succeeded(await act(provider, {}, {}));
  assert.equal(provider.release.draft, false);
});
scenario('states', 'immutable release skips a renamed asset', { immutable: true,
  assets: [{ id: 1, name: 'a.b.txt', label: 'a~b.txt' }] }, async provider => {
  succeeded(await act(provider, { 'a~b.txt': 'new' }, { INPUT_OVERWRITE_FILES: 'false' }));
  assert.deepEqual(provider.writes, []);
});
scenario('states', 'immutable release refuses replacement before mutation', { immutable: true,
  assets: [{ id: 1, name: 'a.b.txt', label: 'a~b.txt' }] }, async provider => {
  failed(await act(provider, { 'a~b.txt': 'new' }, { INPUT_BODY: 'edited' }), /immutable|ambiguous/i);
  assert.deepEqual(provider.writes, []);
});

// ---- File patterns ------------------------------------------------------
const tree = { 'a.zip': '', 'b.zip': '', 'notes.txt': '', '[lit].txt': '', 'app-1.zip': '', 'app-2.zip': '', 'app-10.zip': '',
  'n1.bin': '', 'n01.bin': '', 'n3.bin': '', 'n03.bin': '', 'dist/x.txt': '', 'dist/deep/y.txt': '', 'dist/.hidden': '' };
const pattern = (files, expected, note = '') => scenario('globs', `${files.replaceAll('\n', ' + ')}${note}`, { draft: true, github: false },
  async provider => {
    const paths = Object.fromEntries(Object.keys(tree).map(name => [`${name.includes('/') ? '' : './'}${name}`, name]));
    succeeded(await act(provider, paths, { INPUT_DRAFT: 'true', INPUT_FILES: files, INPUT_FAIL_ON_UNMATCHED_FILES: 'true' }));
    assert.deepEqual(provider.release.assets.map(asset => asset.name).sort(), [...expected].sort());
  });
pattern('a.zip', ['a.zip']);
pattern('{a,b}.zip', ['a.zip', 'b.zip']);
pattern('app-{1..2}.zip', ['app-1.zip', 'app-2.zip']);
pattern('app-*.zip\napp-1.zip', ['app-1.zip', 'app-2.zip', 'app-10.zip'], ' overlapping');
pattern('n{1..3..2}.bin', ['n1.bin', 'n3.bin']);
pattern('n{01..3..2}.bin', ['n01.bin', 'n03.bin']);
// Bash pads a range when an endpoint is padded, not the increment. v3.1.0 did.
pattern('n{1..10..02}.bin', ['n1.bin', 'n3.bin'], ' follows Bash padding');
pattern('dist/**', ['x.txt', 'y.txt', '.hidden']);
pattern('dist/*.txt', ['x.txt']);
pattern('[[]lit].txt', ['[lit].txt'], ' literal bracket on every platform');
pattern(windows ? 'dist\\deep\\*.txt' : 'dist/deep/*.txt', ['y.txt'], ' native separators');
if (!windows) pattern('\\[lit\\].txt', ['[lit].txt'], ' POSIX escape');

const groups = [...new Set(scenarios.map(row => row.group))];
for (const group of values.group ?? []) assert.ok(groups.includes(group), `unknown group ${group}`);
const selected = scenarios.filter(row => !values.group || values.group.includes(row.group));
// Released defects, keyed by bundle so the record cannot excuse another build.
// The observed failures must match exactly: a missing one is also an error.
const { default: known } = await import('./regressions-known.mjs');
const expected = new Set((known[digest] ?? []).filter(name => selected.some(row => row.name === name)));
const failures = [];
async function check({ name, options, body }) {
  const provider = new Provider(options);
  await provider.listen();
  try {
    await body(provider);
  } catch (error) {
    failures.push(name);
    const trace = provider.trace.map(row => `${row.kind}${row.subject === undefined ? '' : `(${row.subject})`}:${row.status}`);
    console.log(JSON.stringify({ scenario: name, result: expected.has(name) ? 'known defect' : 'FAIL', reason: error.message.split('\n')[0], trace }));
  } finally {
    provider.close();
  }
}
try {
  const queue = [...selected];
  await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await check(queue.shift()); }));
} finally {
  await rm(root, { recursive: true, force: true });
}
const unexpected = failures.filter(name => !expected.has(name));
const repaired = [...expected].filter(name => !failures.includes(name));
console.log(JSON.stringify({ scenarios: selected.length, passed: selected.length - failures.length,
  known_defects: failures.length - unexpected.length, unexpected, no_longer_reproduced: repaired }));
if (unexpected.length || repaired.length) process.exitCode = 1;
