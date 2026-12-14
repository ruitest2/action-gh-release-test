const fs = require('node:fs');
const {createHash, randomUUID} = require('node:crypto');
const {join} = require('node:path');

const env = process.env;
const mode = process.argv[2];
const local = mode === 'gitea';
const testbed = 'ruitest2/action-gh-release-test';
const repo = local ? 'release-harness/replacement' : testbed;
const origin = local ? 'http://127.0.0.1:3000' : 'https://github.com';
const api = local ? `${origin}/api/v1` : 'https://api.github.com';
const base = `${api}/repos/${repo}`;
const provider = local ? `gitea-${env.GITEA_VERSION}` : 'github';
const tag = `replacement-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT}`;
const canonical = 'asset.txt';
const stage = 'stage.txt';
const backup = 'backup.txt';
const names = [canonical, stage, backup];
const validId = id => Number.isSafeInteger(id) && id > 0;
let phase = 'admission';
let releaseId;
let writes = 0;

function record(event, details) {
  const line = JSON.stringify({provider, tag, releaseId, phase, event, ...details});
  console.log(line);
  fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `    ${line}\n`);
}

function check(ok, reason) {
  if (!ok) {
    record('refused', {reason});
    throw new Error(reason);
  }
}

// No retries, credential forwarding, SDK request dumps or response text in logs.
async function request(url, method = 'GET', data, allow404 = false) {
  const headers = {authorization: local ? `Basic ${Buffer.from(`release-harness:${env.GITEA_PASSWORD}`).toString('base64')}` : `Bearer ${env.GH_TOKEN}`};
  let body = data;
  if (Buffer.isBuffer(data)) headers['content-type'] = 'application/octet-stream';
  else if (data && !(data instanceof FormData)) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(data);
  }
  if (method !== 'GET') check(++writes <= (mode === 'cleanup' ? 2 : 9), 'write budget');
  const response = await fetch(url, {method, headers, body, redirect: 'error', signal: AbortSignal.timeout(15000)});
  if (method !== 'GET' || !response.ok) record('http', {method, status: response.status});
  if (allow404 && response.status === 404) return null;
  check(response.ok, 'provider HTTP failure');
  if (method !== 'DELETE') return response.json();
}

const missingAllowed = url => request(url, 'GET', undefined, true);
const refPath = `${base}/git/ref/tags/${tag}`;
const releasePath = `${base}/releases`;
async function matches() {
  const found = [];
  for (let page = 1; ; page++) {
    const rows = await request(`${releasePath}?per_page=100&page=${page}`);
    found.push(...rows.filter(r => r.tag_name === tag));
    if (rows.length < 100) return found;
  }
}
function ownRef(ref) {
  check(ref?.ref === `refs/tags/${tag}` && ref.object.type === 'commit' && ref.object.sha === env.GITHUB_SHA, 'unexpected tag target');
}
function ownRelease(r, name) {
  check(validId(r.id) && r.tag_name === tag && r.name === name && r.author.login === (local ? 'release-harness' : 'github-actions[bot]'), 'release ownership');
}

async function cleanup(receipt) {
  phase = 'cleanup';
  if (!fs.existsSync(receipt)) return record('no reservation');
  const {name, id, reserved} = JSON.parse(fs.readFileSync(receipt, 'utf8'));
  const ref = await missingAllowed(refPath);
  if (ref) ownRef(ref);
  const found = await matches();
  check(found.length <= 1, 'ambiguous release');
  if (found.length) {
    releaseId = found[0].id;
    ownRelease(found[0], name);
    check(reserved && (!id || id === releaseId), 'release receipt mismatch');
    const path = `${releasePath}/${releaseId}`;
    const r = await request(path);
    ownRelease(r, name);
    check(r.id === releaseId && r.assets.every(a => names.includes(a.name)), 'unexpected fixture contents');
    await request(path, 'DELETE');
    check(await missingAllowed(path) === null, 'release still present');
  }
  check((await matches()).length === 0, 'release remains');
  if (ref) {
    check(reserved, 'unconfirmed tag creation; inspect manually');
    ownRef(await request(refPath));
    await request(`${base}/git/refs/tags/${tag}`, 'DELETE');
  }
  check(await missingAllowed(refPath) === null, 'tag remains');
  record('verified absent', {writes});
}

async function create(receipt) {
  phase = 'reserve';
  const name = `${tag}-${randomUUID()}`;
  if (local) {
    await request(`${api}/user/repos`, 'POST', {name: 'replacement', auto_init: true, default_branch: 'main', private: false});
  } else {
    check(await missingAllowed(refPath) === null && !(await matches()).length, 'fixture exists');
    fs.writeFileSync(receipt, JSON.stringify({name}), {flag: 'wx'});
    ownRef(await request(`${base}/git/refs`, 'POST', {ref: `refs/tags/${tag}`, sha: env.GITHUB_SHA}));
    fs.writeFileSync(receipt, JSON.stringify({name, reserved: true}));
  }
  phase = 'release';
  const r = await request(releasePath, 'POST', {name, tag_name: tag, target_commitish: local ? 'main' : env.GITHUB_SHA, prerelease: true});
  ownRelease(r, name);
  releaseId = r.id;
  if (!local) fs.writeFileSync(receipt, JSON.stringify({name, reserved: true, id: releaseId}));
  record('created');
}

const assets = () => `${releasePath}/${releaseId}/assets`;
const asset = id => `${local ? assets() : `${releasePath}/assets`}/${id}`;
async function upload(name, version) {
  const bytes = Buffer.from(`${tag}:${version}\n`);
  const url = local ? assets() : `https://uploads.github.com/repos/${repo}/releases/${releaseId}/assets`;
  const data = local ? new FormData() : bytes;
  if (local) data.append('attachment', new Blob([bytes]), name);
  const result = await request(`${url}?name=${name}`, 'POST', data);
  check(validId(result.id) && result.name === name, 'upload identity');
  return {id: result.id, name, bytes};
}

// A public name can outlive its inventory entry. Require independent bytes
// for each current ID before any further mutation of this disposable fixture.
async function verifyId(item) {
  const signal = AbortSignal.timeout(15000);
  let response = await fetch(asset(item.id), {signal, redirect: 'manual',
    headers: {authorization: `Bearer ${env.GH_TOKEN}`, accept: 'application/octet-stream'}});
  if (response.status === 302) {
    await response.body?.cancel();
    const target = new URL(response.headers.get('location'));
    check(['https://release-assets.githubusercontent.com', 'https://objects.githubusercontent.com'].includes(target.origin)
      && !target.username && !target.password, 'unexpected download host');
    response = await fetch(target, {signal, redirect: 'error', credentials: 'omit'});
  }
  check(response.status === 200 && Buffer.from(await response.arrayBuffer()).equals(item.bytes),
    'asset ID bytes mismatch');
  record('verified by ID', {id: item.id, name: item.name});
}

// Anonymous stable-name downloads, including the canonical URL while absent.
async function download(name, expected) {
  const url = `${origin}/${repo}/releases/download/${tag}/${name}`;
  const signal = AbortSignal.timeout(15000);
  const response = await fetch(url, {signal, redirect: 'follow', cache: 'no-store'});
  const bytes = response.ok ? Buffer.from(await response.arrayBuffer()) : null;
  const verified = expected ? bytes?.equals(expected.bytes) === true : response.status === 404;
  record('public download', {name, id: expected?.id, status: response.status, verified,
    sha256: bytes && createHash('sha256').update(bytes).digest('hex')});
  if (!verified) {
    // Preserve the failed public-URL gate. Only the ID-verified lab may
    // continue to collect the remaining independent observations.
    check(!local && [200, 404].includes(response.status), 'unexpected public bytes or availability');
    process.exitCode = 1;
  }
}

async function snapshot(label, ...expected) {
  phase = label;
  const rows = await request(assets());
  record('inventory', {assets: rows.map(a => ({name: names.includes(a.name) ? a.name : 'unexpected', id: validId(a.id) ? a.id : null}))});
  check(rows.length === expected.length && expected.every(e => rows.some(a => a.id === e.id && a.name === e.name && a.size === e.bytes.length)), 'inventory mismatch');
  for (const item of expected) {
    if (!local) await verifyId(item);
    await download(item.name, item);
  }
  if (!expected.some(e => e.name === canonical)) await download(canonical);
  return rows;
}

async function rename(item, name, rows) {
  if (rows.some(a => a.name === name)) {
    record('client collision refusal', {name, id: item.id});
    return null;
  }
  const result = await request(asset(item.id), 'PATCH', {name});
  record('rename', {name, before: item.id, after: validId(result.id) ? result.id : null});
  check(result.id === item.id && result.name === name, 'rename did not preserve identity');
  return {...item, name};
}

async function removeOwned(item) {
  const current = await request(asset(item.id));
  check(current.id === item.id && current.name === item.name && current.size === item.bytes.length,
    'refusing changed asset');
  await request(asset(item.id), 'DELETE');
}

async function probe() {
  phase = 'seed';
  const old = await upload(canonical, 1);
  await snapshot('original', old);
  phase = 'stage';
  const staged = await upload(stage, 2);
  check(staged.id !== old.id, 'reused original ID');
  const both = await snapshot('stage visible', old, staged);
  check(await rename(staged, canonical, both) === null, 'collision not refused');

  // Bounds include deliberate verification reads. Not provider latency estimates.
  phase = 'delete original';
  const start = performance.now();
  await removeOwned(old);
  const gap = await snapshot('original gone; staged bytes recoverable', staged);
  phase = 'promote';
  const promoted = await rename(staged, canonical, gap);
  const current = await snapshot('promoted', promoted);
  const upperMs = performance.now() - start;
  record('stage bounds', {canonicalGapUpperMs: upperMs, oldDeletedUntilCanonicalVerifiedUpperMs: upperMs,
    oldDeletedBeforeAnyNewBytesVerified: false});
  await download(stage);

  // Reuse the verified promoted asset as the old one for the second strategy.
  phase = 'park original';
  const park = performance.now();
  const parked = await rename(promoted, backup, current);
  await snapshot('canonical absent; backup recoverable', parked);
  phase = 'upload canonical';
  const fresh = await upload(canonical, 3);
  check(fresh.id !== parked.id && fresh.id !== old.id, 'reused asset ID');
  await snapshot('canonical verified before backup deletion', fresh, parked);
  record('backup bounds', {canonicalGapUpperMs: performance.now() - park, oldDeletedUntilCanonicalVerifiedUpperMs: 0,
    oldDeletedBeforeAnyNewBytesVerified: false});
  phase = 'remove backup';
  await removeOwned(parked);
  await snapshot('final', fresh);
  await download(backup);
  record('complete', {writes});
}

async function main() {
  check(['github', 'cleanup', 'gitea'].includes(mode) && env.GITHUB_REPOSITORY === testbed && env.GITHUB_REF === 'refs/heads/main' &&
    env.GITHUB_EVENT_NAME === 'workflow_dispatch' && env.GITHUB_RUN_ATTEMPT === '1' && /^[1-9]\d*$/.test(env.GITHUB_RUN_ID) &&
    /^[a-f0-9]{40}$/.test(env.GITHUB_SHA) && (local ? env.GITEA_PASSWORD && ['1.24.7', '1.26.4'].includes(env.GITEA_VERSION) : env.GH_TOKEN), 'testbed only');
  const receipt = join(env.RUNNER_TEMP, `${tag}.json`);
  if (mode === 'cleanup') return cleanup(receipt);
  await create(receipt);
  await probe();
}
main().catch(() => {
  console.error(`Provider experiment failed during ${phase}; no response bodies logged.`);
  process.exitCode = 1;
});
