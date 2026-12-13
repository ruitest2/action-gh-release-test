// Local, trusted checkouts only. Compare separate, committed bundle builds with
// node scripts/resources.mjs /absolute/action-checkout FULL_SHA [--expect-limit 4|8|16] [--csv]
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
  let opened = 0, active = 0, peak = 0;
  fs.open = async (path, ...args) => {
    const handle = await open(path, ...args);
    if (inputs.has(basename(path))) {
      opened++;
      peak = Math.max(peak, ++active);
      handle.once('close', () => active--);
    }
    return handle;
  };
  syncBuiltinESMExports();
  process.on('exit', () => writeSync(3, JSON.stringify({
    opened, peakOpenFiles: peak, openAtExit: active, peakRssKiB: process.resourceUsage().maxRSS,
  })));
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

async function fixtures(dir, count, size) {
  const hashes = new Map();
  const bytes = Buffer.alloc(size);
  // Reverse lexical order so preserve_order cannot pass by sorting.
  for (let i = count; i > 0; i--) {
    const name = `asset-${String(i).padStart(3, '0')}.bin`;
    bytes.fill(i);
    for (let offset = 0; offset < size; offset += 4096) bytes.writeUInt32LE(offset, offset);
    await fs.writeFile(join(dir, name), bytes);
    hashes.set(name, createHash('sha256').update(bytes).digest('hex'));
  }
  return hashes;
}

const repo = 'fixture/resources';
const base = `/repos/${repo}/releases`;
const id = 731;
const assetPath = `${base}/${id}/assets`;
const latencyMs = 20;

async function measure(dir, bundle, limit, { scenario, count, size, fault = 0, ordered = false }) {
  const hashes = await fixtures(dir, count, size);
  const names = [...hashes.keys()];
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
        assert.ok(hashes.has(name) && !attempts.has(name), `unrecognized or replayed upload: ${name}`);
        attempts.add(name);
        assert.equal(req.headers['content-length'], String(size));
        const hash = createHash('sha256');
        let bytes = 0;
        for await (const chunk of req) {
          hash.update(chunk);
          bytes += chunk.length;
        }
        assert.equal(bytes, size, name);
        assert.equal(hash.digest('hex'), hashes.get(name), name);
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
    const startWall = performance.now();
    const child = spawn(process.execPath, ['--import', import.meta.url, bundle], {
      cwd: dir, timeout: 20000, stdio: ['ignore', 'pipe', 'pipe', 'pipe'], env: {
        HOME: dir, GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: output, GITHUB_REPOSITORY: repo,
        GITHUB_REF: `refs/tags/${tag}`, GITHUB_SERVER_URL: origin, GITHUB_API_URL: origin,
        GITHUB_GRAPHQL_URL: `${origin}/graphql`, INPUT_TOKEN: 'synthetic-fixture', INPUT_TAG_NAME: tag,
        INPUT_FILES: names.join('\n'), INPUT_FAIL_ON_UNMATCHED_FILES: 'true', INPUT_PRESERVE_ORDER: String(ordered),
      },
    });
    let stats = '', log = '';
    child.stdio[3].on('data', chunk => { stats += chunk; });
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => {
      log += chunk;
      if (fault && activeAtError === undefined && log.includes('::error::')) activeAtError = active;
    });
    const [code, signal] = await once(child, 'close');
    const wallMs = performance.now() - startWall;
    assert.deepEqual(violations, []);
    assert.equal(code, fault ? 1 : 0, `${scenario}: unexpected bundle exit ${code ?? signal}`);
    const telemetry = JSON.parse(stats);
    assert.equal(telemetry.openAtExit, 0, 'asset handle leak');
    assert.ok(telemetry.opened >= attempts.size && telemetry.peakOpenFiles > 0, 'incomplete asset file telemetry');
    assert.equal(active, 0);
    assert.equal(publications, fault ? 0 : 1);
    assert.equal(release.draft, Boolean(fault));
    const outputs = await fs.readFile(output, 'utf8');
    if (fault) {
      assert.ok(failedName && stored.length >= 2 && stored.every(asset => asset.name !== failedName));
      assert.equal(stored.length + 1, attempts.size);
      assert.match(log, new RegExp(`::error::[^\\n]*${marker}`));
      assert.equal(outputs, '', 'failure emitted release outputs');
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
    const duration = end - start;
    const round = n => Number(n.toFixed(2));
    return { scenario, limit: limit ?? null, count, bytesPerFile: size, latencyMs, fault, wallMs: round(wallMs),
      uploadMs: round(duration), filesPerSec: round(stored.length * 1000 / duration),
      MiBPerSec: round(stored.length * size * 1000 / duration / 2 ** 20), peakActive, ...telemetry,
      requests, uploads: attempts.size, accepted: stored.length, activeAtError: activeAtError ?? null, publications };
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

async function main() {
  assert.equal(process.versions.node.split('.')[0], '24', 'use Node 24');
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    'expect-limit': { type: 'string' }, csv: { type: 'boolean' },
  } });
  assert.equal(positionals.length, 2, 'expected /absolute/action-checkout FULL_SHA');
  const [checkout, sha] = positionals;
  const limit = values['expect-limit'] === undefined ? undefined : Number(values['expect-limit']);
  if (limit !== undefined) assert.ok([4, 8, 16].includes(limit), 'expected limit 4, 8 or 16');
  const bundleSha256 = await identify(checkout, sha);
  const dir = await fs.mkdtemp(join(tmpdir(), 'resource-'));
  const rows = [];
  try {
    for (const workload of [
      { scenario: 'small', count: 96, size: 16384 },
      { scenario: 'large', count: 20, size: 4 * 2 ** 20 },
      { scenario: 'preserve_order', count: 9, size: 16384, ordered: true },
      { scenario: 'rate_limit', count: 32, size: 16384, fault: 429 },
      { scenario: 'partial_failure', count: 32, size: 16384, fault: 422 },
    ]) {
      const result = await measure(dir, join(checkout, 'dist/index.js'), limit, workload);
      rows.push({ sha, bundleSha256, node: process.version, platform: process.platform, arch: process.arch, ...result });
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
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
