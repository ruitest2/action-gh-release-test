const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {readFileSync, writeFileSync} = require('node:fs');
const {join, resolve} = require('node:path');
const fixtures = require('./live105-fixtures.cjs');
const {verify} = require('./live-fixture.cjs');

const revisions = {
  stable: ['76df9a0d4636bcedaa4271df5a97749b18adabf5', 'e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba'],
  candidate: ['b98ebead2a30fbc378a4972d25146e1605fbbc3b', '7d835dc71b530e3f4b027b86ac086ec9ed68ee9e711d1c97138fe929e13bf369'],
};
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
  assert.equal(child.status, 0, `action failed during ${phase}; do not repeat the write`);
  const stats = JSON.parse(readFileSync(trace));
  assert.equal(stats.pending + stats.failures + stats.inflight + stats.openAtExit, 0);
  assert.equal(stats.latencies.upload.length, 105);
  assert.equal(stats.latencies.delete.length, phase === 'create' ? 0 : 105);
  assert.equal(stats.pauses, phase === 'create' ? 1 : 3);
  assert.ok(stats.idleMs >= stats.pauses * 60990 && stats.idleMs < wallMs);
  assert.ok(stats.opened >= 105 && stats.peakOpenFiles > 0 && stats.peakActive <= 64);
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
  console.log('LIVE105 ' + JSON.stringify(sample));
}
module.exports = {reserve, measure, cleanup};
