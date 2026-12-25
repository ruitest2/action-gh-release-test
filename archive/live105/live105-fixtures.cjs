// Archived v3.1.0 replacement campaign with frozen pins. Not part of a normal release.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const {join} = require('node:path');
const {setTimeout: delay} = require('node:timers/promises');
const {matchingReleases} = require('./release-harness.js');

const repo = 'ruitest2/action-gh-release-test';
const revisions = {
  stable: ['76df9a0d4636bcedaa4271df5a97749b18adabf5', 'e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba'],
  frozen: ['bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3', 'cedfe7bf540916fdcabb823cdf757dc8b4eef3e343f03d6e5bda7d16f277699a'],
  candidate: ['b8fc24e13ab96efed5a0dd7ec0e96411a26065e3', '7d835dc71b530e3f4b027b86ac086ec9ed68ee9e711d1c97138fe929e13bf369'],
};
const [stable] = revisions.stable;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const validId = id => Number.isSafeInteger(id) && id > 0;
const temp = name => join(process.env.RUNNER_TEMP, name);

function count() {
  return process.env.SINGLE_WAVE === 'true' ? 12 : 105;
}

function payloads(phase) {
  assert.ok(phase === 'create' || phase === 'replace', 'invalid phase');
  const files = new Map();
  const version = phase === 'create' ? '1.0.0' : '1.0.1';
  for (let i = 0; i < count()/3; i++) {
    const base = `package-${String(i + 1).padStart(2, '0')}`;
    const file = `${base}.bin`;
    const size = 512 * (1 + (i * 7) % 32);
    const bytes = createHash('shake256', {outputLength: size}).update(`${file}:${version}`).digest();
    const sha256 = hash(bytes);
    files.set(file, bytes);
    files.set(`${base}.json`, Buffer.from(JSON.stringify({file, version, size, sha256}, null, 2) + '\n'));
    files.set(`${base}.sha256`, Buffer.from(`${sha256}  ${file}\n`));
  }
  return files;
}

function prepare(phase) {
  const files = payloads(phase);
  if (phase === 'create') fs.mkdirSync('payload');
  else {
    assert.ok(fs.lstatSync('payload').isDirectory(), 'unexpected payload directory');
    const prior = fs.readdirSync('payload', {withFileTypes: true});
    assert.ok(prior.length === files.size && prior.every(f => f.isFile() && files.has(f.name)), 'unexpected payload inventory');
  }
  for (const [name, bytes] of files) fs.writeFileSync(join('payload', name), bytes);
}

function runTag(context) {
  const {TAG_NAME: tag, GITHUB_RUN_ATTEMPT: attempt} = process.env;
  assert.ok(`${context.repo.owner}/${context.repo.repo}` === repo && /^[a-f0-9]{40}$/.test(context.sha), 'wrong testbed');
  assert.ok(validId(context.runId) && /^[1-9]\d*$/.test(attempt) && tag === `perf${count()}-${context.runId}-${attempt}`,
    'not this run and attempt');
  return tag;
}

// Do not propagate Octokit request objects, headers or response bodies to the runner.
async function api(request, allowMissing = false) {
  try { return await request; } catch (error) {
    if (allowMissing && error.status === 404) return null;
    throw new Error(`GitHub request failed (${Number.isInteger(error.status) ? error.status : 'transport'})`);
  }
}

async function checkRef(github, context, tag, expected) {
  // Only a successful DELETE can enter this consistency window. Re-read
  // the exact ref without ever retrying the deletion or accepting a move.
  for (const ms of expected === 'deleted' ? [0, 250, 1000, 2000] : [0]) {
    if (ms) await delay(ms);
    const result = await api(github.rest.git.getRef({...context.repo, ref: `tags/${tag}`}), true);
    if (expected === 'unused') return assert.ok(result === null, 'tag already exists');
    if (expected === 'deleted' && result === null) return;
    const ref = result?.data;
    assert.ok(ref?.ref === `refs/tags/${tag}` && ref.object.type === 'commit' && ref.object.sha === context.sha,
      'reserved tag missing or moved');
    if (expected === 'owned') return;
  }
  throw new Error('tag still visible after deletion; inspect without replaying the write');
}

async function reserve(github, context) {
  const tag = runTag(context);
  await checkRef(github, context, tag, 'unused');
  assert.ok(!(await api(matchingReleases(github, context.repo, tag))).length, 'release already exists');
  await api(github.rest.git.createRef({...context.repo, ref: `refs/tags/${tag}`, sha: context.sha}));
}

async function ownedRelease(github, context, tag, cleaning = false) {
  const matches = await api(matchingReleases(github, context.repo, tag));
  if (cleaning && !matches.length) return null;
  assert.ok(matches.length === 1 && validId(matches[0].id), 'expected one release');
  const id = matches[0].id;
  const repos = github.rest.repos;
  // A failed action can leave a draft that is only addressable by ID.
  const {data} = await api(cleaning ? repos.getRelease({...context.repo, release_id: id}) :
    repos.getReleaseByTag({...context.repo, tag}));
  assert.ok(data.id === id && data.tag_name === tag && data.name === `Performance ${tag}` &&
    data.author?.login === 'github-actions[bot]', 'unexpected release owner or identity');
  return data;
}

function outputs(phase, optional = false) {
  const path = temp(`live105-${phase}.outputs`);
  const result = Object.create(null);
  if (optional && !fs.existsSync(path)) return result;
  const lines = fs.readFileSync(path, 'utf8').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]) continue;
    const match = /^(\w+)(=|<<)(.*)$/.exec(lines[i]);
    assert.ok(match && !Object.hasOwn(result, match[1]), 'malformed or duplicate action output');
    const [, key, op, value] = match;
    if (op === '=') result[key] = value;
    else {
      const end = lines.indexOf(value, i + 1);
      assert.ok(value && end > i, 'unterminated action output');
      result[key] = lines.slice(i + 1, end).join('\n');
      i = end;
    }
  }
  return result;
}

function json(text) {
  try { return JSON.parse(text); } catch { throw new Error('invalid fixture JSON'); }
}

async function download(url, token) {
  const signal = AbortSignal.timeout(30000);
  try {
    let response = await fetch(url, {signal, redirect: 'manual',
      headers: {authorization: `Bearer ${token}`, accept: 'application/octet-stream'}});
    if (response.status === 302) {
      await response.body?.cancel();
      const location = new URL(response.headers.get('location'));
      assert.ok(['https://release-assets.githubusercontent.com', 'https://objects.githubusercontent.com'].includes(location.origin)
        && !location.username && !location.password);
      response = await fetch(location, {signal, redirect: 'error', credentials: 'omit'});
    }
    assert.ok(response.status === 200);
    return Buffer.from(await response.arrayBuffer());
  } catch {
    // A signed redirect URL is itself a credential.
    throw new Error('asset download failed');
  }
}

async function inspect(phase, github, context) {
  const tag = runTag(context);
  const files = payloads(phase);
  const {ACTION_REF} = process.env;
  assert.ok(Object.values(revisions).some(([ref]) => ref === ACTION_REF), 'unexpected action revision');
  const out = outputs(phase);
  await checkRef(github, context, tag, 'owned');
  const release = await ownedRelease(github, context, tag);
  const releaseId = release.id;
  assert.ok(release.draft === false && release.prerelease === true, 'expected published prerelease');
  assert.ok(release.html_url === `https://github.com/${repo}/releases/tag/${tag}` &&
    release.upload_url === `https://uploads.github.com/repos/${repo}/releases/${releaseId}/assets{?name,label}`,
    'unexpected release URLs');
  const expected = {id: String(releaseId), url: release.html_url, upload_url: release.upload_url};
  if (ACTION_REF !== stable) Object.assign(expected, {
    created: String(phase === 'create'), tag_name: tag, body: release.body ?? '',
  });
  for (const [key, value] of Object.entries(expected)) assert.ok(out[key] === value, `unexpected ${key} output`);
  const receipts = json(out.assets);
  const assets = await api(github.paginate(github.rest.repos.listReleaseAssets,
    {...context.repo, release_id: releaseId, per_page: 100}));
  const inventories = [assets, receipts].map(list => {
    assert.ok(Array.isArray(list) && list.length === count(), `expected ${count()} assets`);
    const byName = new Map(list.map(item => [item.name, item]));
    assert.ok(byName.size === count() && list.every(item => files.has(item.name)), 'unexpected asset names');
    return byName;
  });
  const ids = new Set(assets.map(asset => asset.id));
  assert.ok(ids.size === count() && assets.every(asset => validId(asset.id)), 'invalid asset IDs');
  const state = temp(`${tag}.ids.json`);
  if (phase === 'replace') {
    const prior = json(fs.readFileSync(state, 'utf8'));
    assert.ok(prior.releaseId === releaseId, 'release ID changed');
    assert.ok(Array.isArray(prior.ids) && prior.ids.length === count() && new Set(prior.ids).size === count() &&
      prior.ids.every(id => validId(id) && !ids.has(id)), 'replacement retained prior asset ID or invalid prior inventory');
  }
  const {token} = await api(github.auth());
  assert.ok(typeof token === 'string' && token.length > 0, 'missing download credential');
  const records = [];
  for (const name of [...files.keys()].sort()) {
    const bytes = files.get(name);
    const sha256 = hash(bytes);
    const id = inventories[0].get(name).id;
    const url = `https://api.github.com/repos/${repo}/releases/assets/${id}`;
    for (const inventory of inventories) {
      const item = inventory.get(name);
      assert.ok(item.id === id && item.url === url &&
        item.browser_download_url === `https://github.com/${repo}/releases/download/${tag}/${name}` &&
        item.state === 'uploaded' && item.size === bytes.length && item.digest === `sha256:${sha256}`,
        `asset metadata mismatch: ${name}`);
    }
    assert.ok(bytes.equals(await download(url, token)), `download mismatch: ${name}`);
    records.push([name, bytes.length, sha256]);
  }
  if (phase === 'create') fs.writeFileSync(state, JSON.stringify({releaseId, ids: [...ids]}), {flag: 'wx', mode: 0o600});
  return {releaseId, verified: records.length, manifestSha256: hash(JSON.stringify(records))};
}

// Read-only inventory after a failed action, before cleanup. Never retry,
// delete, rename or upload. Original assets keep their create-phase bytes.
async function reconcile(phase, github, context) {
  const tag = runTag(context);
  await checkRef(github, context, tag, 'owned');
  const release = await ownedRelease(github, context, tag, true);
  if (!release) return {phase, release: 'absent'};
  const files = payloads(phase);
  const originals = phase === 'replace' ? payloads('create') : new Map();
  let prior = new Set();
  if (phase === 'replace') {
    const state = json(fs.readFileSync(temp(`${tag}.ids.json`), 'utf8'));
    assert.ok(state.releaseId === release.id && Array.isArray(state.ids), 'release ID changed');
    prior = new Set(state.ids);
  }
  const assets = await api(github.paginate(github.rest.repos.listReleaseAssets,
    {...context.repo, release_id: release.id, per_page: 100}));
  const byName = new Map();
  let unexpected = 0, duplicates = 0;
  for (const asset of assets) {
    if (!files.has(asset.name)) unexpected++;
    else if (byName.has(asset.name)) duplicates++;
    else byName.set(asset.name, asset);
  }
  const {token} = await api(github.auth());
  const missing = [], mismatched = [];
  let replaced = 0, original = 0, downloads = 0;
  for (const name of [...files.keys()].sort()) {
    const asset = byName.get(name);
    if (!asset) {
      missing.push(name);
      continue;
    }
    const kept = prior.has(asset.id);
    const bytes = (kept ? originals : files).get(name);
    let valid = validId(asset.id) && asset.state === 'uploaded' && asset.size === bytes.length &&
      asset.digest === `sha256:${hash(bytes)}`;
    if (valid) {
      valid = bytes.equals(await download(`https://api.github.com/repos/${repo}/releases/assets/${asset.id}`, token));
      downloads++;
    }
    if (!valid) mismatched.push({name, id: validId(asset.id) ? asset.id : null, original: kept});
    else if (kept) original++;
    else replaced++;
  }
  return {phase, release: release.draft ? 'draft' : 'published', expected: files.size, total: assets.length,
    replaced, original, missing: missing.length, missingNames: missing.slice(0, 16), mismatched: mismatched.slice(0, 16),
    unexpected, duplicates, downloads};
}

async function cleanup(github, context) {
  const tag = runTag(context);
  await checkRef(github, context, tag, 'owned');
  const release = await ownedRelease(github, context, tag, true);
  const state = temp(`${tag}.ids.json`);
  if (fs.existsSync(state)) assert.ok(json(fs.readFileSync(state, 'utf8')).releaseId === release?.id, 'release ID changed');
  for (const phase of ['create', 'replace']) {
    const {id} = outputs(phase, true);
    if (id !== undefined) assert.ok(release && id === String(release.id), 'action release ID changed');
  }
  if (release) {
    await api(github.rest.repos.deleteRelease({...context.repo, release_id: release.id}));
    await checkRef(github, context, tag, 'owned');
  }
  await api(github.rest.git.deleteRef({...context.repo, ref: `tags/${tag}`}));
  await checkRef(github, context, tag, 'deleted');
  assert.ok(!(await api(matchingReleases(github, context.repo, tag))).length, 'release still present');
}

module.exports = {revisions, count, reserve, prepare, inspect, reconcile, cleanup};
