// Local, trusted checkouts only. Compare separate, committed bundle builds with
// node scripts/resources.mjs /absolute/action-checkout FULL_SHA [--representative] [--expect-limit 4|8|16] [--csv]
// The limit is an assertion, never a scheduler or action input. Repeat on the same host.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { writeSync } from 'node:fs';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';

// Preloaded in the action process. Count actual asset FileHandles, including
// those waiting for a socket, rather than sampling the server's file table.
function observeFiles() {
  const inputs = new Set(process.env.INPUT_FILES.split('\n'));
  const open = fs.open;
  let opened = 0, active = 0, peak = 0, emfile = 0;
  fs.open = async (path, ...args) => {
    if (!inputs.has(basename(path))) return open(path, ...args);
    let handle;
    try {
      handle = await open(path, ...args);
    } catch (error) {
      if (error.code === 'EMFILE') emfile++;
      throw error;
    }
    opened++;
    peak = Math.max(peak, ++active);
    handle.once('close', () => active--);
    return handle;
  };
  syncBuiltinESMExports();
  process.on('exit', () => {
    const { maxRSS, userCPUTime, systemCPUTime } = process.resourceUsage();
    writeSync(3, JSON.stringify({
      opened, peakOpenFiles: peak, openAtExit: active, emfile, peakRssKiB: maxRSS,
      cpuMs: (userCPUTime + systemCPUTime) / 1000,
    }));
  });
}

async function identify(checkout, sha) {
  assert.ok(isAbsolute(checkout), 'expected an absolute action checkout path');
  assert.match(sha, /^[0-9a-f]{40}$/);
  const git = (...args) => execFileSync('git', ['-C', checkout, ...args], { encoding: 'utf8' }).trim();
  assert.equal(git('rev-parse', 'HEAD'), sha, 'wrong action checkout');
  for (const file of ['action.yml', 'package.json', 'dist/index.js']) {
    assert.equal(git('hash-object', '--no-filters', file), git('rev-parse', `${sha}:${file}`), `checkout differs: ${file}`);
  }
  const manifest = await fs.readFile(join(checkout, 'action.yml'), 'utf8');
  assert.match(manifest, /^runs:\s*\n\s+using:\s*['"]?node24['"]?\s*\n\s+main:\s*['"]?dist\/index\.js['"]?\s*$/m);
  return createHash('sha256').update(await fs.readFile(join(checkout, 'dist/index.js'))).digest('hex');
}

async function fixtures(dir, { count, size, sizes = [size], sidecars }) {
  const files = new Map();
  const buffer = sidecars ? null : Buffer.alloc(Math.max(...sizes));
  // Reverse lexical order so preserve_order cannot pass by sorting.
  for (let i = count; i > 0; i--) {
    const stem = `asset-${String(i).padStart(3, '0')}`;
    let name, bytes;
    if (sidecars) {
      const artifact = `build-${Math.ceil(i / 2)}.tar.gz`;
      const sha256 = createHash('sha256').update(artifact).digest('hex');
      name = `${stem}.${i % 2 ? 'sha256' : 'json'}`;
      bytes = Buffer.from(i % 2 ? `${sha256}  ${artifact}\n` : JSON.stringify({ artifact, sha256 }));
    } else {
      name = `${stem}.bin`;
      bytes = buffer.subarray(0, sizes[(count - i) % sizes.length]);
      bytes.fill(i);
      for (let offset = 0; offset + 4 <= bytes.length; offset += 4096) bytes.writeUInt32LE(offset, offset);
    }
    await fs.writeFile(join(dir, name), bytes);
    files.set(name, { size: bytes.length, digest: createHash('sha256').update(bytes).digest('hex') });
  }
  return files;
}

const repo = 'fixture/resources';
const base = `/repos/${repo}/releases`;
const id = 731;
const assetPath = `${base}/${id}/assets`;

async function measure(dir, bundle, limit, workload) {
  const { scenario, count, size, latencyMs = 20, fault = 0, ordered = false, fdLimit, throttle } = workload;
  const files = await fixtures(dir, workload);
  const names = [...files.keys()];
  let totalBytes = 0;
  for (const file of files.values()) totalBytes += file.size;
  const tag = `${basename(dir)}-${scenario}`;
  const output = join(dir, 'output');
  await fs.writeFile(output, '');
  const marker = `resource-fixture-${fault}`;
  const attempts = new Set();
  const stored = [];
  const violations = [];
  let requests = 0, active = 0, peakActive = 0, received = 0, publications = 0;
  let start, end, failedName, activeAtError;
  let origin, release;
  const server = createServer(async (req, res) => {
    requests++;
    const url = new URL(req.url, origin);
    const route = `${req.method} ${url.pathname}`;
    const send = (status, data, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(data));
    };
    try {
      if (route === `GET ${base}/tags/${tag}`) return send(404, { message: 'Not Found' });
      if (route === 'POST /graphql') {
        req.resume();
        return send(200, { data: { repository: { releases: {
          nodes: [{ databaseId: id, tagName: tag }], pageInfo: { hasNextPage: false, endCursor: null },
        } } } });
      }
      if (route === `GET ${base}/${id}`) return send(200, release);
      if (route === `POST ${assetPath}`) {
        start ??= performance.now();
        peakActive = Math.max(peakActive, ++active);
        res.once('finish', () => { active--; end = performance.now(); });
        assert.equal(release.draft, true);
        const name = url.searchParams.get('name');
        const file = files.get(name);
        assert.ok(file && !attempts.has(name), `unrecognized or replayed upload: ${name}`);
        attempts.add(name);
        assert.equal(req.headers['content-length'], String(file.size));
        const hash = createHash('sha256');
        let bytes = 0;
        for await (const chunk of req) {
          hash.update(chunk);
          bytes += chunk.length;
        }
        assert.equal(bytes, file.size, name);
        assert.equal(hash.digest('hex'), file.digest, name);
        // Two successes before rejection; hold other responses open so an
        // early failure diagnostic is observable separately from process exit.
        const ordinal = ++received;
        await delay(latencyMs + (fault && ordinal > 3 ? 60 : 0));
        if (fault && ordinal === 3) {
          failedName = name;
          return send(fault, { message: marker }, fault === 429 ? { 'retry-after': '1', 'x-ratelimit-remaining': '0' } : {});
        }
        const asset = { id: 1001 + stored.length, name, size: bytes };
        stored.push(asset);
        return send(201, asset);
      }
      if (route === `PATCH ${base}/${id}`) {
        publications++;
        let body = '';
        for await (const chunk of req) body += chunk;
        assert.equal(JSON.parse(body).draft, false);
        assert.ok(!fault && release.draft && stored.length === count, 'premature or repeated publication');
        release.draft = false;
        return send(200, release);
      }
      if (route === `GET ${assetPath}`) {
        assert.equal(release.draft, false);
        return send(200, [{ id: 999, name: 'unrelated.bin' }, ...stored]);
      }
      throw new Error(`unexpected ${route}`);
    } catch (error) {
      violations.push(error.message);
      send(400, { message: 'fixture contract violation' });
    }
  });

  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    release = { id, tag_name: tag, name: tag, draft: true, prerelease: false, assets: [],
      target_commitish: 'main', html_url: `${origin}/${tag}`, upload_url: `${origin}${assetPath}{?name,label}` };
    const args = ['--import', import.meta.url, bundle];
    // Limit both soft and hard descriptors before Node starts. Never alter the server's limits.
    if (fdLimit) args.unshift('-c', 'ulimit -n "$1" && shift && exec "$@"', 'sh', String(fdLimit), process.execPath);
    const startWall = performance.now();
    const child = spawn(fdLimit ? '/bin/sh' : process.execPath, args, {
      cwd: dir, timeout: 20000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe', 'pipe'], env: {
        HOME: dir, GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: repo,
        GITHUB_REF: `refs/tags/${tag}`, GITHUB_SERVER_URL: origin, GITHUB_API_URL: origin,
        GITHUB_GRAPHQL_URL: `${origin}/graphql`, INPUT_TOKEN: 'synthetic-fixture', INPUT_TAG_NAME: tag,
        INPUT_FILES: names.join('\n'), INPUT_FAIL_ON_UNMATCHED_FILES: 'true', INPUT_PRESERVE_ORDER: String(ordered),
      },
    });
    // Portable POSIX duty-cycle approximation, not CPU affinity. Include startup;
    // the server and its response timers keep running while the action is paused.
    let pausedAt, pausedMs = 0;
    if (throttle) {
      const timer = setInterval(() => {
        if (pausedAt === undefined) {
          if (child.kill('SIGSTOP')) pausedAt = performance.now();
        } else {
          child.kill('SIGCONT');
          pausedMs += performance.now() - pausedAt;
          pausedAt = undefined;
        }
      }, 10);
      child.once('exit', () => clearInterval(timer));
    }
    let stats = '', log = '';
    child.stdio[3].on('data', chunk => { stats += chunk; });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => {
      log += chunk;
      if ((fault || fdLimit) && activeAtError === undefined && log.includes('::error::')) activeAtError = active;
    });
    const [code, signal] = await once(child, 'close');
    const wallMs = performance.now() - startWall;
    assert.deepEqual(violations, []);
    const exhausted = fdLimit && !limit && code === 1;
    const failed = fault || exhausted;
    assert.equal(code, failed ? 1 : 0, `${scenario}: unexpected bundle exit ${code ?? signal}`);
    const telemetry = JSON.parse(stats);
    assert.equal(telemetry.emfile > 0, Boolean(exhausted), 'unexpected file descriptor exhaustion');
    assert.equal(telemetry.openAtExit, 0, 'asset handle leak');
    assert.ok(telemetry.opened >= attempts.size && telemetry.peakOpenFiles > 0, 'incomplete asset file telemetry');
    assert.equal(active, 0);
    assert.equal(publications, failed ? 0 : 1);
    assert.equal(release.draft, Boolean(failed));
    const outputs = await fs.readFile(output, 'utf8');
    if (failed) assert.equal(outputs, '', 'failure emitted release outputs');
    if (exhausted) {
      assert.match(log, /::error::[^\n]*EMFILE: too many open files, open [^\n]*asset-\d+\.(json|sha256)/);
      assert.ok(stored.length < count);
      assert.equal(stored.length, attempts.size);
    } else if (fault) {
      assert.ok(failedName && stored.length >= 2 && stored.every(asset => asset.name !== failedName));
      assert.equal(stored.length + 1, attempts.size);
      assert.match(log, new RegExp(`::error::[^\\n]*${marker}`));
      if (limit) {
        assert.ok(attempts.size <= limit + 2, 'scheduled beyond the two successes and in-flight workers');
        assert.equal(activeAtError, 0, 'reported failure before draining uploads');
      }
    } else {
      assert.equal(attempts.size, count);
      assert.match(outputs, new RegExp(`^id<<([^\\n]+)\\n${id}\\n\\1$`, 'm'));
      const assets = outputs.match(/^assets<<([^\n]+)\n(.*)\n\1$/m);
      assert.ok(assets, 'missing asset outputs');
      assert.deepEqual(JSON.parse(assets[2]), stored, 'asset IDs, sizes, names or output ordering differ');
    }
    if (ordered) assert.deepEqual([...attempts], names);
    if (limit && scenario === 'small') {
      assert.equal(telemetry.peakOpenFiles, limit, 'small workload did not exercise the requested worker limit');
    }
    if (ordered || limit) {
      const cap = ordered ? 1 : limit;
      assert.ok(peakActive <= cap && telemetry.peakOpenFiles <= cap, `exceeded concurrency ${cap}`);
    }
    const duration = attempts.size ? end - start : 0;
    const acceptedBytes = stored.reduce((sum, asset) => sum + asset.size, 0);
    const round = n => Number(n.toFixed(2));
    return { scenario, limit: limit ?? null, count, bytesPerFile: size ?? null, totalBytes, latencyMs, fault,
      fdLimit: fdLimit ?? null, pausedMs: round(pausedMs), wallMs: round(wallMs), uploadMs: round(duration),
      filesPerSec: duration ? round(stored.length * 1000 / duration) : null,
      MiBPerSec: duration ? round(acceptedBytes * 1000 / duration / 2 ** 20) : null, peakActive, ...telemetry,
      requests, uploads: attempts.size, accepted: stored.length, acceptedBytes,
      failure: exhausted ? 'EMFILE' : fault || null, rejected: attempts.size - stored.length,
      notSent: count - attempts.size, activeAtError: activeAtError ?? null, publications };
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

async function main() {
  assert.equal(process.versions.node.split('.')[0], '24', 'use Node 24');
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    'expect-limit': { type: 'string' }, csv: { type: 'boolean' }, representative: { type: 'boolean' },
  } });
  assert.equal(positionals.length, 2, 'expected /absolute/action-checkout FULL_SHA');
  const [checkout, sha] = positionals;
  const limit = values['expect-limit'] === undefined ? undefined : Number(values['expect-limit']);
  if (limit !== undefined) assert.ok([4, 8, 16].includes(limit), 'expected limit 4, 8 or 16');
  const bundleSha256 = await identify(checkout, sha);
  const workloads = [
    { scenario: 'small', count: 96, size: 16384 },
    { scenario: 'large', count: 20, size: 4 * 2 ** 20 },
    { scenario: 'preserve_order', count: 9, size: 16384, ordered: true },
    { scenario: 'rate_limit', count: 32, size: 16384, fault: 429 },
    { scenario: 'partial_failure', count: 32, size: 16384, fault: 422 },
  ];
  if (values.representative) {
    assert.notEqual(process.platform, 'win32', '--representative requires POSIX signals and ulimit');
    const sidecars = { count: 96, sidecars: true };
    const streamed = { count: 12, size: 16 * 2 ** 20 };
    const sizes = [8 * 2 ** 20, 131072, 128, 2 * 2 ** 20, 2048, 2 ** 20, 256, 4096];
    workloads.push(
      { scenario: 'checksums_metadata', ...sidecars },
      { scenario: 'large_streamed', ...streamed },
      { scenario: 'mixed', count: 32, sizes },
      { scenario: 'high_latency', ...sidecars, latencyMs: 120 },
      { scenario: 'limited_fds', ...sidecars, fdLimit: 64 },
      { scenario: 'limited_cpu', ...streamed, throttle: true },
      { scenario: 'mixed_ordered', count: 16, sizes, ordered: true },
    );
  }
  const rows = [];
  for (const workload of workloads) {
    const dir = await fs.mkdtemp(join(tmpdir(), 'resource-'));
    try {
      const result = await measure(dir, join(checkout, 'dist/index.js'), limit, workload);
      rows.push({ sha, bundleSha256, node: process.version, platform: process.platform, arch: process.arch, ...result });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
  if (values.csv) {
    console.log(Object.keys(rows[0]).join(','));
    for (const row of rows) console.log(Object.values(row).join(','));
  } else {
    console.log(JSON.stringify(rows));
  }
}

if (import.meta.main ?? (process.argv[1] === import.meta.filename)) await main();
else observeFiles();
