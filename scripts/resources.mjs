// Local, trusted checkouts only. Compare separate, committed bundle builds with
// node scripts/resources.mjs /absolute/action-checkout FULL_SHA [--representative] [--expect-limit N] [--csv]
// The limit is an assertion, never a scheduler or action input. Repeat on the same host.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { subscribe } from 'node:diagnostics_channel';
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
  let opened = 0, active = 0, peak = 0, emfile = 0, socketEmfile = 0;
  // Unbounded builds can also run out of descriptors connecting to the server.
  subscribe('undici:client:connectError', ({ error }) => {
    if (error.code === 'EMFILE') socketEmfile++;
  });
  fs.open = async (path, ...args) => {
    if (!inputs.has(basename(path)) && !(inputs.has('asset-*') && basename(path).startsWith('asset-'))) return open(path, ...args);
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
      opened, peakOpenFiles: peak, openAtExit: active, emfile, socketEmfile, peakRssKiB: maxRSS,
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

// Released versions without a request ceiling. Only they may run out of descriptors.
const unbounded = new Set([
  '76df9a0d4636bcedaa4271df5a97749b18adabf5', // v3.0.6
]);
const smallBytes = 16 * 1024;
const repo = 'fixture/resources';
const base = `/repos/${repo}/releases`;
const id = 731;
const assetPath = `${base}/${id}/assets`;

async function measure(dir, bundle, limit, workload, mayExhaust, beforePublish) {
  const { scenario, count, size, latencyMs = 20, fault = 0, ordered = false,
    fdLimit, throttle, heapLimitMiB, stallMs = 0 } = workload;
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
  let start, end, failedName, activeAtError, attemptsAtRejection;
  let connections = 0, connected = 0, peakConnections = 0, largeActive = 0, peakLargeActive = 0;
  // Keep the unrelated asset unless it would exceed GitHub's 1,000-asset limit.
  const unrelated = count < 1000 ? [{ id: 999, name: 'unrelated.bin' }] : [];
  const pages = Math.ceil((count + unrelated.length) / 100);
  let assetPages = 0;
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
        if (file.size > smallBytes) {
          peakLargeActive = Math.max(peakLargeActive, ++largeActive);
          res.once('finish', () => largeActive--);
        }
        assert.equal(req.headers['content-length'], String(file.size));
        // Cover the registered JSON type and both known and fallback binary types.
        assert.equal(req.headers['content-type'],
          name.endsWith('.json') ? 'application/json' : 'application/octet-stream', name);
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
        // The stall lets the initial wave fill, then keeps the other responses
        // pending across the rejection. Never use the expected cap to pace I/O.
        let responseDelay = latencyMs;
        if (ordinal === 3) responseDelay += stallMs;
        if (fault && ordinal > 3) responseDelay += stallMs ? 2 * stallMs : 60;
        await delay(responseDelay);
        if (fault && ordinal === 3) {
          if (stallMs) {
            assert.equal(publications, 0);
            assert.equal(stored.length, 2);
            assert.ok(active > 1, 'no stalled uploads to drain');
            attemptsAtRejection = attempts.size;
          }
          failedName = name;
          return send(fault, { message: marker }, fault === 429 ? { 'retry-after': '1', 'x-ratelimit-remaining': '0' } : {});
        }
        const asset = { id: 1001 + stored.length, name, size: bytes, digest: `sha256:${file.digest}` };
        stored.push(asset);
        return send(201, asset);
      }
      if (route === `PATCH ${base}/${id}`) {
        publications++;
        let body = '';
        for await (const chunk of req) body += chunk;
        assert.equal(JSON.parse(body).draft, false);
        assert.ok(!fault && release.draft && stored.length === count, 'premature or repeated publication');
        assert.equal(assetPages, beforePublish ? pages : 0, 'wrong publication boundary');
        release.draft = false;
        return send(200, {...release, assets:[...unrelated,...stored]});
      }
      if (route === `GET ${assetPath}`) {
        assert.equal(release.draft, beforePublish);
        assert.equal(url.searchParams.get('per_page'), '100');
        const page = Number(url.searchParams.get('page') ?? 1);
        assert.equal(page, ++assetPages, 'unexpected asset page');
        assert.ok(page <= pages);
        const offset = (page - 1) * 100 - unrelated.length;
        const assets = stored.slice(Math.max(0, offset), offset + 100);
        if (page === 1) assets.unshift(...unrelated);
        const headers = page < pages
          ? { link: `<${origin}${assetPath}?per_page=100&page=${page + 1}>; rel="next"` } : {};
        return send(200, assets, headers);
      }
      throw new Error(`unexpected ${route}`);
    } catch (error) {
      violations.push(error.message);
      send(400, { message: 'fixture contract violation' });
    }
  });

  try {
    server.on('connection', socket => {
      connections++;
      peakConnections = Math.max(peakConnections, ++connected);
      socket.once('close', () => connected--);
    });
    server.listen(0, '127.0.0.1', 1024);
    await once(server, 'listening');
    origin = `http://127.0.0.1:${server.address().port}`;
    release = { id, tag_name: tag, name: tag, draft: true, prerelease: false, assets: [],
      target_commitish: 'main', html_url: `${origin}/${tag}`, upload_url: `${origin}${assetPath}{?name,label}` };
    const args = ['--import', import.meta.url, bundle];
    // Bound V8 old space, not external Buffers; report process peak RSS separately.
    if (heapLimitMiB) args.unshift(`--max-old-space-size=${heapLimitMiB}`);
    // Limit both soft and hard descriptors before Node starts. Never alter the server's limits.
    if (fdLimit) args.unshift('-c', 'ulimit -n "$1" && shift && exec "$@"', 'sh', String(fdLimit), process.execPath);
    const startWall = performance.now();
    const child = spawn(fdLimit ? '/bin/sh' : process.execPath, args, {
      cwd: dir, timeout: 20000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe', 'pipe'], env: {
        HOME: dir, GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: repo,
        GITHUB_REF: `refs/tags/${tag}`, GITHUB_SERVER_URL: origin, GITHUB_API_URL: origin,
        GITHUB_GRAPHQL_URL: `${origin}/graphql`, INPUT_TOKEN: 'synthetic-fixture', INPUT_TAG_NAME: tag,
        INPUT_FILES: workload.wildcard ? 'asset-*' : names.join('\n'),
        INPUT_FAIL_ON_UNMATCHED_FILES: 'true', INPUT_PRESERVE_ORDER: String(ordered),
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
    const canExhaust = mayExhaust && !limit && (fdLimit || scenario.startsWith('bulk_'));
    let stats = '', log = '';
    child.stdio[3].on('data', chunk => { stats += chunk; });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => {
      log += chunk;
      if ((fault || canExhaust) && activeAtError === undefined && log.includes('::error::')) activeAtError = active;
    });
    const [code, signal] = await once(child, 'close');
    const wallMs = performance.now() - startWall;
    assert.deepEqual(violations, []);
    assert.ok(stats, `${scenario}: missing telemetry (${code ?? signal})`);
    const telemetry = JSON.parse(stats);
    const exhausted = telemetry.emfile + telemetry.socketEmfile > 0;
    if (exhausted) assert.ok(canExhaust, `${scenario}: unexpected file descriptor exhaustion`);
    const failed = fault || exhausted;
    assert.equal(code, failed ? 1 : 0, `${scenario}: unexpected bundle exit ${code ?? signal}: ${log.match(/::error::.*/)?.[0] ?? ''}`);
    assert.equal(telemetry.openAtExit, 0, 'asset handle leak');
    assert.ok(telemetry.opened >= attempts.size && telemetry.peakOpenFiles > 0, 'incomplete asset file telemetry');
    assert.equal(active, 0);
    assert.equal(assetPages, failed ? 0 : pages, 'incomplete or unexpected asset listing');
    assert.equal(publications, failed ? 0 : 1);
    assert.equal(release.draft, Boolean(failed));
    const outputs = await fs.readFile(output, 'utf8');
    if (failed) assert.equal(outputs, '', 'failure emitted release outputs');
    if (exhausted) {
      if (telemetry.socketEmfile && !fdLimit) {
        assert.match(log, /::error::[^\n]*(?:EMFILE|fetch failed)/);
      } else {
        assert.match(log, /::error::[^\n]*EMFILE: too many open files, open [^\n]*asset-\d+\.(json|sha256)/);
      }
      assert.ok(stored.length < count);
      assert.equal(stored.length, attempts.size);
    } else if (fault) {
      assert.ok(failedName && stored.length >= 2 && stored.every(asset => asset.name !== failedName));
      assert.equal(stored.length + 1, attempts.size);
      assert.match(log, new RegExp(`::error::[^\\n]*${marker}`));
      if (limit) {
        assert.ok(telemetry.opened <= limit + 2, 'scheduled beyond the two successes and in-flight workers');
        assert.equal(activeAtError, 0, 'reported failure before draining uploads');
        if (stallMs) {
          assert.equal(peakActive, limit, 'stalled wave did not exercise the concurrency limit');
          assert.equal(attempts.size, attemptsAtRejection, 'started uploads after stalled rejection');
          assert.ok(attempts.size < count, 'failed to stop scheduling queued uploads');
        }
      }
    } else {
      assert.equal(attempts.size, count);
      for (const key of ['id', 'assets', 'url', 'upload_url']) {
        assert.equal(outputs.match(new RegExp(`^${key}(?:<<|=)`, 'gm'))?.length, 1, `expected exactly one ${key} output`);
      }
      assert.match(outputs, new RegExp(`^id<<([^\\n]+)\\n${id}\\n\\1$`, 'm'));
      const assets = outputs.match(/^assets<<([^\n]+)\n(.*)\n\1$/m);
      assert.ok(assets, 'missing asset outputs');
      assert.deepEqual(JSON.parse(assets[2]), stored, 'asset IDs, sizes, names or output ordering differ');
    }
    if (ordered) assert.deepEqual([...attempts], names);
    if (limit <= 8 && scenario === 'small') {
      assert.equal(telemetry.peakOpenFiles, limit, 'small workload did not exercise the requested worker limit');
    }
    if (ordered || limit) {
      const cap = ordered ? 1 : limit;
      assert.ok(peakActive <= cap, `exceeded concurrency ${cap}`);
      const fileCap = Math.min(8, cap);
      assert.ok(peakLargeActive <= fileCap && telemetry.peakOpenFiles <= fileCap,
        `${scenario}: exceeded ${fileCap} concurrent large uploads or file handles`);
    }
    const duration = attempts.size ? end - start : 0;
    const acceptedBytes = stored.reduce((sum, asset) => sum + asset.size, 0);
    const round = n => Number(n.toFixed(2));
    return { scenario, limit: limit ?? null, count, bytesPerFile: size ?? null, totalBytes, latencyMs, fault,
      fdLimit: fdLimit ?? null, pausedMs: round(pausedMs), wallMs: round(wallMs), uploadMs: round(duration),
      filesPerSec: duration ? round(stored.length * 1000 / duration) : null,
      MiBPerSec: duration ? round(acceptedBytes * 1000 / duration / 2 ** 20) : null, peakActive, ...telemetry,
      connections, peakConnections, peakLargeActive, heapLimitMiB: heapLimitMiB ?? null, stallMs,
      requests, assetPages, uploads: attempts.size, accepted: stored.length, acceptedBytes,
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
    wildcard: { type: 'boolean' },
  } });
  assert.equal(positionals.length, 2, 'expected /absolute/action-checkout FULL_SHA');
  const [checkout, sha] = positionals;
  const limit = values['expect-limit'] === undefined ? undefined : Number(values['expect-limit']);
  if (limit !== undefined) assert.ok([4, 8, 16, 24, 32, 48, 64, 96].includes(limit), 'unsupported concurrency limit');
  const bundleSha256 = await identify(checkout, sha);
  const beforePublish = (await fs.readFile(join(checkout,'action.yml'),'utf8')).includes('checked before publishing a draft');
  assert(!(values.wildcard && values.representative), 'run wildcard and representative lanes separately');
  const workloads = values.wildcard ? [96,105,500,1000].map(count=>({
    scenario:`wildcard_${count}`, count, sidecars:true, wildcard:true, latencyMs:count===96?120:20,
  })) : [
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
      ...[100, 500, 1000].map(count => ({ scenario: `bulk_${count}`, count, sidecars: true })),
      { scenario: 'memory_limited', ...streamed, heapLimitMiB: 64 },
      { scenario: 'stall', count: 192, size: smallBytes, fault: 422, stallMs: 250 },
    );
  }
  const rows = [];
  for (const workload of workloads) {
    const dir = await fs.mkdtemp(join(tmpdir(), 'resource-'));
    try {
      const result = await measure(dir, join(checkout, 'dist/index.js'), limit, workload, unbounded.has(sha), beforePublish);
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
