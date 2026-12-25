const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { counts, summarize } = require('./compare-resources.mjs');
const released = require('./released.json');

function fixture(repeats = 5, stableCap = 96) {
  const builds = {
    stable: { sha: released.sha, bundleSha256: '1'.repeat(64) },
    candidate: { sha: 'c'.repeat(40), bundleSha256: '3'.repeat(64) },
  };
  function suite(role, limit) {
    return Object.entries(counts).map(([scenario, count]) => {
      const fault = { rate_limit: 429, partial_failure: 422, stall: 422 }[scenario] ?? 0;
      const uploads = fault ? Math.min(count, limit + 2) : count;
      const accepted = uploads - Number(Boolean(fault));
      return { ...builds[role], scenario, count, limit, node: 'v24.0.0', platform: 'linux', arch: 'x64',
        totalBytes: count * 16384, bytesPerFile: 16384, latencyMs: 20, fdLimit: scenario === 'limited_fds' ? 64 : null,
        heapLimitMiB: scenario === 'memory_limited' ? 64 : null, stallMs: scenario === 'stall' ? 250 : 0,
        pausedMs: scenario === 'limited_cpu' ? 50 : 0,
        uploads, accepted, acceptedBytes: accepted * 16384, requests: uploads + 5, notSent: count - uploads,
        fault, failure: fault || null, publications: fault ? 0 : 1, rejected: uploads - accepted, activeAtError: fault ? 0 : null,
        wallMs: 100, uploadMs: 60, peakRssKiB: 100000, peakOpenFiles: 1, opened: uploads, openAtExit: 0,
        peakActive: scenario === 'stall' ? limit : 1, peakLargeActive: 0, emfile: 0, socketEmfile: 0 };
    });
  }
  const manifest = { builds, repeats, limit: 96 };
  const rounds = Array.from({ length: repeats }, () => ({
    stable: suite('stable', stableCap), candidate: suite('candidate', 96),
  }));
  const row = (i, role = 'candidate', name = 'small') => rounds[i][role].find(r => r.scenario === name);
  const score = () => summarize(manifest, rounds);
  return { rounds, manifest, row, score };
}

const workload = (result, name = 'small') => result.workloads.find(r => r.scenario === name);

test('the summary names the released version, which must have run with its own cap', () => {
  const result = fixture().score();
  assert.ok(result.ok);
  assert.equal(result.stableVersion, released.version);
  assert.throws(fixture(5, 8).score, /wrong cap/);
});

test('paired ratios catch a regression hidden by equal medians, even with the 10% noise ceiling', () => {
  const { row, score } = fixture();
  [50, 80, 100, 120, 140].forEach((ms, i) => { row(i, 'stable').wallMs = ms; });
  [80, 100, 120, 140, 50].forEach((ms, i) => { row(i).wallMs = ms; });
  const result = score();
  assert.equal(result.ok, false);
  const small = workload(result);
  assert.equal(small.maxWallRatio, 1.1);
  assert.equal(small.wallRatio.median, 1.2);
  assert.deepEqual(small.failures, ['wallMs']);
  assert.ok(!('p95' in small.wallRatio));
});

test('only measured baseline noise grants tolerance; timed drains cannot hide behind faster uploads', () => {
  const { row, score } = fixture();
  [98, 99, 100, 101, 102].forEach((ms, i) => {
    row(i, 'stable').wallMs = ms;
    row(i).wallMs = ms * 1.02;
    row(i).uploadMs = 30;
  });
  const result = score();
  assert.ok(result.ok);
  assert.equal(workload(result).maxWallRatio, 1.02);
  assert.equal(workload(result).throughputRatio.median, 2);
  for (let i = 0; i < 5; i++) row(i, 'candidate', 'stall').wallMs = 100.01;
  const stall = workload(score(), 'stall');
  assert.equal(stall.maxWallRatio, 1);
  assert.deepEqual(stall.failures, ['wallMs']);
  assert.equal(stall.candidate.MiBPerSec, null);
});

test('nearest-rank tail at 20 rounds; compare each API and RSS observation, not averages', () => {
  const { row, score } = fixture(20);
  for (let i = 0; i < 20; i++) row(i).wallMs = 80 + i;
  row(1).peakRssKiB += 16384;
  row(2, 'stable').peakRssKiB = 200000;
  row(2).peakRssKiB = 220000;
  assert.equal(workload(score()).candidate.wallMs.p95, 98);
  assert.ok(score().ok);
  row(2).peakRssKiB++;
  row(7).requests++;
  assert.deepEqual(workload(score()).failures, ['requests', 'peakRssKiB']);
  row(2).peakRssKiB--;
  row(1).peakRssKiB++;
  assert.ok(!score().ok && workload(score()).failures.includes('peakRssKiB'));
});

test('replay recomputes the gate from rotating observations, ignoring stale summaries', t => {
  const dir = mkdtempSync(join(tmpdir(), 'score-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const save = (file, data) => writeFileSync(join(dir, file), JSON.stringify(data));
  const { rounds, manifest, row } = fixture();
  save('manifest.json', manifest);
  save('summary.json', { ok: true });
  row(3).requests++;
  const roles = ['stable', 'candidate'];
  rounds.forEach((round, i) => {
    for (let j = 0; j < roles.length; j++) {
      const role = roles[(i + j) % roles.length];
      save(`${i + 1}-${j + 1}-${role}.json`, round[role]);
    }
  });
  const replay = () => spawnSync(process.execPath, [require.resolve('./compare-resources.mjs'), '--summarize', dir],
    { encoding: 'utf8' });
  const result = replay();
  // A wrong runtime also exits 1, before printing a summary.
  assert.ok(result.status === 1 && result.stdout, result.stderr);
  assert.deepEqual(workload(JSON.parse(result.stdout)).failures, ['requests']);
  save('6-1-candidate.json', rounds[0].candidate);
  assert.match(replay().stderr, /extra observations/);
});

for (const [name, corrupt] of Object.entries({
  'missing round': f => f.rounds.pop(),
  'missing suite entry': f => f.rounds[0].stable.pop(),
  'duplicate workload': f => f.row(2).scenario = 'large',
  'changed baseline pin': f => f.manifest.builds.stable.sha = 'a'.repeat(40),
  'mixed SHA': f => f.row(4).sha = released.sha,
  'wrong bundle': f => f.row(1, 'stable').bundleSha256 = '0'.repeat(64),
  'changed bytes': f => f.row(0).totalBytes++,
  'partial acceptance': f => f.row(3).acceptedBytes--,
  'missing RSS': f => delete f.row(4).peakRssKiB,
  'excess handles': f => f.row(2).peakOpenFiles = 9,
  'undrained fault': f => f.row(0, 'candidate', 'stall').activeAtError = 1,
  'opened queued files after a stall': f => f.row(0, 'candidate', 'stall').opened = 192,
  'unconstrained CPU': f => f.row(0, 'stable', 'limited_cpu').pausedMs = 0,
  'premature publication': f => f.row(4, 'candidate', 'rate_limit').publications = 1,
  ...Object.fromEntries(['stable', 'candidate'].map(role => [`${role} exhaustion`, f => Object.assign(f.row(2, role, 'limited_fds'), {
    failure: 'EMFILE', socketEmfile: 1, publications: 0, uploads: 1, accepted: 1, acceptedBytes: 16384, notSent: 95 })])),
})) test(`reject ${name}`, () => {
  const f = fixture();
  corrupt(f);
  assert.throws(f.score, { code: 'ERR_ASSERTION' });
});
