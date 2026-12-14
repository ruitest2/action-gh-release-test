// Node 24, trusted checkouts only. Each pair is PATH FULL_SHA, in stable/reference/candidate order.
// --out NEW_DIR [--repeats 5] [--expect-limit 96] or --summarize DIR (no execution).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { parseArgs } from 'node:util';

const roles = ['stable', 'reference', 'candidate'];
export const pinned = {
  stable: '76df9a0d4636bcedaa4271df5a97749b18adabf5',
  reference: 'bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3',
};
const historicalReference = '29f7d8d3776b6e2cd9f5e2807e6e230f893b6f62';
const referenceLimit = sha => sha === historicalReference ? 8 : 96;
export const counts = {
  small: 96, large: 20, preserve_order: 9, rate_limit: 32, partial_failure: 32,
  checksums_metadata: 96, large_streamed: 12, mixed: 32, high_latency: 96, limited_fds: 96,
  limited_cpu: 12, mixed_ordered: 16, bulk_100: 100, bulk_500: 500, bulk_1000: 1000,
  memory_limited: 12, stall: 192,
};
const scenarios = Object.keys(counts);
const faults = { rate_limit: 429, partial_failure: 422, stall: 422 };

function validateManifest({ builds, limit, repeats }, replay = false) {
  assert.ok(Number.isSafeInteger(repeats) && repeats >= 5, 'need at least five complete rounds');
  assert.ok([16, 24, 32, 48, 64, 96].includes(limit), 'invalid candidate limit');
  for (const role of roles) {
    const { sha, bundleSha256 } = builds[role];
    assert.match(sha, /^[0-9a-f]{40}$/);
    if (pinned[role] && !(replay && role === 'reference' && sha === historicalReference)) {
      assert.equal(sha, pinned[role], `wrong ${role} SHA`);
    }
    assert.match(bundleSha256, /^[0-9a-f]{64}$/);
  }
}

function stats(values) {
  values.sort((a, b) => a - b);
  const n = values.length;
  const middle = xs => (xs[(n - 1) >> 1] + xs[n >> 1]) / 2;
  const median = middle(values);
  const mad = middle(values.map(x => Math.abs(x - median)).sort((a, b) => a - b));
  const result = { median, mad, min: values[0], max: values[n - 1] };
  if (n >= 20) result.p95 = values[Math.ceil(n * 0.95) - 1];
  return result;
}

// resources.mjs verifies the actual bodies, outputs, diagnostics and draft state.
// Recheck evidence invariants on replay; never filter a failed or incomplete observation.
function validateRow(row, role, scenario, build, limit, base) {
  const id = `${role}/${scenario}`;
  assert.equal(row.sha, build.sha, `${id}: wrong SHA`);
  assert.equal(row.bundleSha256, build.bundleSha256, `${id}: wrong bundle`);
  assert.equal(row.limit, limit, `${id}: wrong cap`);
  assert.match(row.node, /^v24\./);
  for (const key of ['node', 'platform', 'arch', 'totalBytes', 'bytesPerFile', 'latencyMs', 'fdLimit', 'heapLimitMiB', 'stallMs']) {
    assert.ok(Object.hasOwn(row, key) && row[key] === base[key], `${id}: inconsistent ${key}`);
  }
  assert.equal(row.count, counts[scenario], `${id}: wrong workload`);
  assert.equal(row.fault, faults[scenario] ?? 0, `${id}: wrong fault`);
  if (scenario === 'limited_fds') assert.equal(row.fdLimit, 64);
  if (scenario === 'memory_limited') assert.equal(row.heapLimitMiB, 64);
  if (scenario === 'limited_cpu') assert.ok(Number.isFinite(row.pausedMs) && row.pausedMs > 0, `${id}: no CPU pauses`);
  if (scenario === 'stall') assert.ok(row.stallMs >= 250);
  for (const key of ['totalBytes', 'peakRssKiB', 'peakOpenFiles', 'opened', 'requests', 'peakActive', 'peakLargeActive',
    'uploads', 'accepted', 'acceptedBytes', 'rejected', 'notSent', 'emfile', 'socketEmfile']) {
    assert.ok(Number.isSafeInteger(row[key]) && row[key] >= 0, `${id}: invalid ${key}`);
  }
  assert.ok(Number.isFinite(row.wallMs) && row.wallMs > 0 && row.totalBytes > 0 && row.peakRssKiB > 0, id);
  assert.ok(row.opened >= row.uploads && row.peakOpenFiles > 0 && row.peakOpenFiles <= row.opened, id);
  assert.equal(row.openAtExit, 0, `${id}: leaked handles`);
  assert.ok(row.requests >= row.uploads && row.peakActive <= row.uploads && row.peakLargeActive <= row.peakActive, id);
  assert.equal(row.accepted + row.rejected, row.uploads, id);
  assert.equal(row.uploads + row.notSent, row.count, id);
  assert.ok(row.acceptedBytes <= row.totalBytes, id);
  if (limit) {
    assert.ok(row.peakOpenFiles <= 8 && row.peakLargeActive <= 8 && row.peakActive <= limit, `${id}: exceeded cap`);
    if (scenario === 'stall') assert.equal(row.peakActive, limit, `${id}: cap not exercised`);
  }
  if (scenario === 'preserve_order' || scenario === 'mixed_ordered') {
    assert.ok(row.peakActive === 1 && row.peakOpenFiles === 1, `${id}: not sequential`);
  }
  const exhausted = row.emfile + row.socketEmfile > 0;
  assert.equal(row.failure, exhausted ? 'EMFILE' : row.fault || null, `${id}: unexpected outcome`);
  assert.equal(row.publications, row.failure ? 0 : 1, `${id}: publication count`);
  assert.equal(row.rejected, row.fault ? 1 : 0, id);
  if (exhausted) {
    assert.ok(role === 'stable' && (scenario === 'limited_fds' || scenario.startsWith('bulk_')) && row.notSent > 0,
      `${id}: unexpected exhaustion`);
  } else if (row.fault) {
    assert.ok(row.accepted >= 2 && row.acceptedBytes < row.totalBytes, `${id}: missing partial failure`);
    if (limit) assert.ok(row.activeAtError === 0 && row.opened <= limit + 2, `${id}: did not stop and drain`);
  } else {
    assert.equal(row.accepted, row.count, `${id}: incomplete uploads`);
    assert.equal(row.acceptedBytes, row.totalBytes, `${id}: incomplete bytes`);
    assert.ok(row.peakActive > 0 && Number.isFinite(row.uploadMs) && row.uploadMs > 0, `${id}: invalid duration`);
  }
}

function describe(rows) {
  const metric = key => stats(rows.map(row => row[key]));
  return {
    failure: rows[0].failure, wallMs: metric('wallMs'), requests: metric('requests'),
    peakRssKiB: metric('peakRssKiB'), peakOpenFiles: metric('peakOpenFiles').max, peakActive: metric('peakActive').max,
    accepted: metric('accepted'), notSent: metric('notSent'),
    MiBPerSec: rows[0].failure ? null : stats(rows.map(row => row.acceptedBytes * 1000 / row.uploadMs / 2 ** 20)),
  };
}

export function summarize(manifest, rounds) {
  validateManifest(manifest, true);
  assert.equal(rounds.length, manifest.repeats, 'incomplete rounds');
  const limits = { stable: null, reference: referenceLimit(manifest.builds.reference.sha), candidate: manifest.limit };
  const samples = { stable: [], reference: [], candidate: [] };
  for (const round of rounds) for (const role of roles) {
    const rows = round[role];
    assert.ok(Array.isArray(rows) && rows.length === scenarios.length, `${role}: incomplete workload suite`);
    const indexed = new Map(rows.map(row => [row.scenario, row]));
    for (const scenario of scenarios) {
      const row = indexed.get(scenario);
      assert.ok(row, `${role}: missing ${scenario}`);
      validateRow(row, role, scenario, manifest.builds[role], limits[role], samples.stable[0]?.get(scenario) ?? row);
    }
    samples[role].push(indexed);
  }
  const workloads = scenarios.map(scenario => {
    const [stable, reference, candidate] = roles.map(role => samples[role].map(rows => rows.get(scenario)));
    const failures = [];
    const result = { scenario, totalBytes: stable[0].totalBytes, stable: describe(stable), reference: describe(reference),
      candidate: describe(candidate), failures };
    // Never mix partial EMFILE runs with complete uploads or present partial rates as a speedup.
    assert.ok(stable.every(row => row.failure === stable[0].failure), `${scenario}: inconsistent baseline outcomes`);
    if (stable[0].failure === 'EMFILE') return { ...result, incomparable: 'stable EMFILE' };
    const { median, mad } = result.stable.wallMs;
    result.maxWallRatio = 1 + Math.min(0.1, 2 * mad / median);
    result.wallRatio = stats(candidate.map((row, i) => row.wallMs / stable[i].wallMs));
    if (result.wallRatio.median > result.maxWallRatio) failures.push('wallMs');
    if (!stable[0].failure) {
      result.throughputRatio = stats(candidate.map((row, i) => stable[i].uploadMs / row.uploadMs));
      if (candidate.some((row, i) => row.requests > stable[i].requests)) failures.push('requests');
    }
    if (candidate.some((row, i) => row.peakRssKiB > stable[i].peakRssKiB + Math.max(16384, stable[i].peakRssKiB * 0.1))) {
      failures.push('peakRssKiB');
    }
    return result;
  });
  return { ...manifest, workloads, ok: workloads.every(row => !row.failures.length) };
}

function main() {
  assert.equal(process.versions.node.split('.')[0], '24', 'use Node 24');
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    out: { type: 'string' }, summarize: { type: 'string' }, repeats: { type: 'string' }, 'expect-limit': { type: 'string' },
  } });
  const review = values.summarize !== undefined;
  const dir = values.summarize ?? values.out;
  assert.ok(dir, 'expected --out NEW_DIR or --summarize DIR');
  const load = file => JSON.parse(readFileSync(join(dir, file), 'utf8'));
  const save = (file, data) => writeFileSync(join(dir, file), data, { flag: 'wx' });
  const env = { PATH: process.env.PATH, TMPDIR: tmpdir() };
  let manifest;
  if (review) {
    assert.ok(!positionals.length && Object.keys(values).length === 1, 'use --summarize DIR alone');
    manifest = load('manifest.json');
    validateManifest(manifest, true);
    const files = readdirSync(dir).filter(file => !['manifest.json', 'summary.json'].includes(file));
    assert.equal(files.length, manifest.repeats * roles.length, 'missing or extra observations');
  } else {
    assert.equal(positionals.length, 6, 'expected STABLE SHA REFERENCE SHA CANDIDATE SHA');
    const builds = {};
    for (const [i, role] of roles.entries()) {
      const path = positionals[2 * i], sha = positionals[2 * i + 1];
      assert.ok(isAbsolute(path), `${role}: expected absolute checkout`);
      assert.match(sha, /^[0-9a-f]{40}$/);
      const git = (...args) => execFileSync('git', ['-C', path, ...args], { env, maxBuffer: 16 * 2 ** 20 });
      assert.equal(git('rev-parse', 'HEAD').toString().trim(), sha, `${role}: wrong checkout`);
      builds[role] = { sha, bundleSha256: createHash('sha256').update(git('cat-file', 'blob', `${sha}:dist/index.js`)).digest('hex') };
    }
    manifest = { builds, repeats: Number(values.repeats ?? 5), limit: Number(values['expect-limit'] ?? 96) };
    validateManifest(manifest);
    mkdirSync(dir);
  }
  const rounds = [];
  for (let round = 0; round < manifest.repeats; round++) {
    const observations = {};
    for (let slot = 0; slot < roles.length; slot++) {
      const i = (round + slot) % roles.length, role = roles[i];
      const file = `${round + 1}-${slot + 1}-${role}.json`;
      if (review) observations[role] = load(file);
      else {
        const args = [join(import.meta.dirname, 'resources.mjs'), positionals[2 * i], manifest.builds[role].sha, '--representative'];
        if (role !== 'stable') args.push('--expect-limit', String(role === 'reference' ? referenceLimit(pinned.reference) : manifest.limit));
        const raw = execFileSync(process.execPath, args, { env, encoding: 'utf8' });
        save(file, raw);
        observations[role] = JSON.parse(raw);
      }
    }
    rounds.push(observations);
  }
  if (!review) save('manifest.json', JSON.stringify(manifest));
  const summary = summarize(manifest, rounds);
  const json = JSON.stringify(summary);
  if (!review) save('summary.json', json);
  console.log(json);
  if (!summary.ok) process.exitCode = 1;
}

if (import.meta.main) main();
