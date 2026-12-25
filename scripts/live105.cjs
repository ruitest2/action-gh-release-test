// Archived v3.1.0 replacement campaign with frozen pins. Not part of a normal release.
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {readFileSync, writeFileSync} = require('node:fs');
const {join, resolve} = require('node:path');
const fixtures = require('./live105-fixtures.cjs');
const {verify} = require('./live-fixture.cjs');

const {revisions} = fixtures;
const bundle = resolve('action-under-test/dist/index.js');
const file = name => join(process.env.RUNNER_TEMP, `live105-${name}`);

function identity(context) {
  const {pair, action_ref: sha} = context.payload.inputs;
  assert.match(pair, /^[1-5]$/);
  const role = Object.keys(revisions).find(key => revisions[key][0] === sha);
  assert.ok(role && sha === process.env.ACTION_REF);
  const bundleSha256 = createHash('sha256').update(readFileSync(bundle)).digest('hex');
  assert.equal(bundleSha256, revisions[role][1]);
  return {pair: Number(pair), role, sha, bundleSha256, runId: context.runId};
}

async function reserve(github, context) {
  assert.equal(process.env.GITHUB_RUN_ATTEMPT, '1');
  assert.equal(process.versions.node.split('.')[0], '24');
  identity(context);
  await verify(github, context);
  const {data} = await github.request('GET /rate_limit');
  assert.ok(data.resources.core.remaining >= 760, 'insufficient quota for uploads, readbacks and cleanup');
  await fixtures.reserve(github, context);
}

async function measure(phase, github, context) {
  const {TAG_NAME, INPUT_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_API_URL, GITHUB_SERVER_URL,
    GITHUB_GRAPHQL_URL, GITHUB_WORKSPACE, HOME, PATH} = process.env;
  identity(context);
  assert.ok(INPUT_TOKEN);
  await fixtures.prepare(phase);
  const trace = file(`${phase}.trace`);
  const output = file(`${phase}.outputs`);
  writeFileSync(output, '', {flag:'wx'});
  const start = performance.now();
  const child = spawnSync(process.execPath, ['--require', resolve('scripts/live105-trace.cjs'), bundle], {
    stdio: 'ignore', env: {INPUT_TOKEN, GITHUB_REPOSITORY, GITHUB_SHA, GITHUB_API_URL, GITHUB_SERVER_URL,
      GITHUB_GRAPHQL_URL, GITHUB_WORKSPACE, HOME, PATH, CI:'true', INPUT_TAG_NAME: TAG_NAME,
      INPUT_NAME:`Performance ${TAG_NAME}`, INPUT_PRERELEASE:'true', INPUT_MAKE_LATEST:'false',
      INPUT_FILES:'payload/*', INPUT_OVERWRITE_FILES:'true', INPUT_FAIL_ON_UNMATCHED_FILES:'true',
      GITHUB_OUTPUT: output, GITHUB_REF:`refs/tags/${TAG_NAME}`, LIVE105_TRACE: trace},
  });
  const wallMs = performance.now() - start;
  if (child.status !== 0) {
    // Never log the child's stdout, error, environment or raw trace.
    console.log('LIVE105_FAILURE ' + JSON.stringify({phase, status:child.status, ...failureSummary(trace)}));
    // Read-only: classify every expected name before the cleanup step deletes the fixture.
    try {
      console.log('LIVE105_RECONCILE ' + JSON.stringify(await fixtures.reconcile(phase, github, context)));
    } catch (error) {
      console.log('LIVE105_RECONCILE_ERROR ' + JSON.stringify({message: error instanceof assert.AssertionError ||
        /^GitHub request failed \((\d{3}|transport)\)$|^asset download failed$/.test(error?.message) ? error.message : 'unexpected'}));
    }
  }
  assert.equal(child.status, 0, `action failed during ${phase}; do not repeat the write`);
  const stats = JSON.parse(readFileSync(trace));
  assert.equal(stats.pending + stats.failures + stats.inflight + stats.openAtExit, 0);
  const count = fixtures.count();
  assert.equal(stats.latencies.upload.length, count);
  assert.equal(stats.latencies.delete.length, phase === 'create' ? 0 : count);
  assert.equal(stats.pauses, count === 12 ? 0 : phase === 'create' ? 1 : 3);
  assert.ok(stats.idleMs >= stats.pauses * 60990 && stats.idleMs < wallMs);
  assert.ok(stats.opened >= count && stats.peakOpenFiles > 0 && stats.peakActive <= 64);
  const validation = await fixtures.inspect(phase, github, context);
  writeFileSync(file(`${phase}.json`), JSON.stringify({...stats, wallMs, activeMs: wallMs - stats.idleMs, ...validation}), {flag:'wx'});
}

async function cleanup(github, context, success) {
  await fixtures.cleanup(github, context);
  console.log('Verified release and tag absence');
  if (!success) return;
  const read = phase => JSON.parse(readFileSync(file(`${phase}.json`)));
  const sample = {...identity(context), cleanup:true, create:read('create'), replace:read('replace')};
  assert.equal(sample.create.releaseId, sample.replace.releaseId);
  console.log(`LIVE${fixtures.count()} ` + JSON.stringify(sample));
}
function failureSummary(trace) {
  let stats;
  try {
    stats = JSON.parse(readFileSync(trace, 'utf8'));
  } catch {
    return {traceAvailable:false};
  }
  const result = {traceAvailable:true, responses:{}};
  for (const field of ['pending','inflight','failures','pauses','requests','peakActive','opened','openAtExit']) {
    if (Number.isSafeInteger(stats?.[field]) && stats[field]>=0) result[field]=stats[field];
  }
  for (const [key,count] of Object.entries(stats?.responses ?? {})) {
    if (/^(upload|delete|other):(transport|[1-5][0-9]{2})$/.test(key) && Number.isSafeInteger(count) && count>0) {
      result.responses[key]=count;
    }
  }
  const label = (value, pattern) => typeof value === 'string' && pattern.test(value) ? value : undefined;
  const number = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
  if (Array.isArray(stats?.transports)) result.transports = stats.transports.slice(0, 8).map(item => ({
    kind: label(item?.kind, /^(upload|delete|other)$/) ?? 'other',
    name: label(item?.name, /^[A-Za-z]{1,40}Error$/) ?? 'Other',
    codes: Array.isArray(item?.codes) ? item.codes.filter(code => label(code, /^(UND_ERR_[A-Z_]{1,40}|E[A-Z]{2,20})$/)).slice(0, 4) : [],
    origin: label(item?.origin, /^(api|uploads|other|unknown|unsent)$/) ?? 'other',
    headersSent: item?.headersSent === true, bodySent: item?.bodySent === true,
    ...Object.fromEntries(['elapsedMs','afterBodyMs','wave','sinceWaveMs','socketId','socketUses','socketIdleMs','inflight']
      .map(field => [field, number(item?.[field])])),
  }));
  if (stats?.connections && typeof stats.connections === 'object') result.connections = Object.fromEntries(
    Object.entries(stats.connections).filter(([key, value]) => /^(api|uploads|other)$/.test(key) && number(value) !== null));
  if (number(stats?.sockets) !== null) result.sockets = stats.sockets;
  return result;
}

module.exports = {reserve, measure, cleanup, failureSummary};
