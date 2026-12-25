// A synthetic loopback transport, not a live inventory or latency benchmark.
// No real token, uploaded assets, upstream installation, or source build is used.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const bundle = resolve(process.argv[2]);
const scenario = process.argv[3] ?? 'inventory';
const statusByScenario = { inventory: 200, vanished: 404, forbidden: 403, unavailable: 503, 'missing-repository': 404 };
assert.ok(Object.hasOwn(statusByScenario, scenario), `unknown scenario: ${scenario}`);
const status = statusByScenario[scenario];
const expectSuccess = scenario === 'inventory' || scenario === 'vanished';
const marker = `fixture-${scenario}`;
const legacy = process.env.ACTION_REF === process.env.BASELINE_REF;
const repo = 'fixture/inventory';
const tag = 'page-two-draft';
const base = `/repos/${repo}/releases`;
// Two same-tag drafts on page two, newest first. The older ID must win.
const nodes = Array.from({ length: 200 }, (_, i) => ({
  databaseId: 200 - i,
  tagName: i === 130 || i === 140 ? tag : `unrelated-${200 - i}`,
}));
const matches = nodes.filter(node => node.tagName === tag);
const canonical = Math.min(...matches.map(node => node.databaseId));
const assets = Array.from({ length: 32 }, (_, i) => ({ id: i + 1, name: `file-${i}.zip` }));
function release({ databaseId: id, tagName: tag_name }) {
  return {
    id, tag_name, name: tag_name, draft: true, prerelease: false,
    target_commitish: 'main', body: 'seed', html_url: `https://example.invalid/${id}`,
    upload_url: `https://example.invalid/${id}/assets`, assets: tag_name === tag ? [] : assets,
  };
}

const requests = [];
const hydrationTimes = [];
const violations = [];
let pageBytes = 0;
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const send = (status, data, headers = {}, isPage = false) => {
    const body = JSON.stringify(data);
    if (isPage) pageBytes += Buffer.byteLength(body);
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(body);
  };
  const readJson = async () => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks));
  };
  try {
    if (req.method === 'GET' && url.pathname === `${base}/tags/${tag}`) {
      requests.push('tag');
      return send(404, { message: 'Not Found' });
    }
    if (req.method === 'POST' && url.pathname === '/graphql') {
      assert.ok(!legacy, 'stable did not use GraphQL');
      const { query, variables } = await readJson();
      assert.equal(variables.owner, 'fixture');
      assert.equal(variables.repo, 'inventory');
      assert.match(query, /first:\s*100\b/);
      assert.match(query, /after:\s*\$cursor\b/);
      assert.match(query, /nodes\s*\{\s*databaseId\s+tagName\s*\}/);
      assert.doesNotMatch(query, /\b(?:assets|releaseAssets)\b/);
      assert.ok(variables.cursor === null || variables.cursor === 'page2', 'scan exceeded two pages');
      const page = variables.cursor === null ? 1 : 2;
      requests.push(`graphql-${page}`);
      if (scenario === 'missing-repository') {
        return send(200, { data: { repository: null }, errors: [
          { type: 'NOT_FOUND', path: ['repository'], message: marker },
        ] });
      }
      return send(200, { data: { repository: { releases: {
        nodes: nodes.slice((page - 1) * 100, page * 100),
        pageInfo: { hasNextPage: true, endCursor: `page${page + 1}` },
      } } } }, {}, true);
    }
    if (req.method === 'GET' && url.pathname === base) {
      assert.ok(legacy, 'unexpected full REST inventory on a GraphQL-capable host');
      assert.equal(url.searchParams.get('per_page'), '100');
      const page = Number(url.searchParams.get('page') ?? 1);
      assert.ok(page === 1 || page === 2, 'scan exceeded two pages');
      requests.push(`rest-${page}`);
      // The legacy transport has no hydration window. Model denial/unavailability
      // at listing time; a successful list is one self-contained snapshot.
      if (scenario === 'missing-repository' || (!expectSuccess && page === 2)) {
        return send(status, { message: marker });
      }
      return send(200, nodes.slice((page - 1) * 100, page * 100).map(release), {
        link: `<${origin}${base}?per_page=100&page=${page + 1}>; rel="next"`,
      }, true);
    }
    const match = matches.find(node => url.pathname === `${base}/${node.databaseId}`);
    if (req.method === 'GET' && match) {
      const hydrationStatus = match === matches[0] ? status : 200;
      hydrationTimes.push(performance.now());
      requests.push(`hydrate-${match.databaseId}:${hydrationStatus}`);
      if (hydrationStatus !== 200) return send(hydrationStatus, { message: marker });
      return send(200, release(match));
    }
    if (req.method === 'PATCH' && url.pathname === `${base}/${canonical}`) {
      const patch = await readJson();
      assert.equal(patch.body, 'updated');
      assert.equal(patch.tag_name, tag);
      // v3.2.0 leaves draft out, so an update cannot unpublish a release. Never publish here.
      assert.notEqual(patch.draft, false);
      requests.push(`update-${canonical}`);
      return send(200, { ...release(matches.find(node => node.databaseId === canonical)), ...patch });
    }
    throw new Error(`unexpected ${req.method} ${url.pathname}`);
  } catch (error) {
    violations.push(error.message);
    send(400, { message: error.message });
  }
});

const temp = await mkdtemp(join(tmpdir(), 'qualify-lookup-'));
let origin;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  const output = join(temp, 'output');
  await writeFile(output, '');
  const child = spawn(process.execPath, [bundle], {
    cwd: temp, timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'], env: {
      PATH: process.env.PATH, GITHUB_WORKSPACE: temp, GITHUB_OUTPUT: output,
      GITHUB_SERVER_URL: origin, GITHUB_API_URL: origin, GITHUB_GRAPHQL_URL: `${origin}/graphql`,
      GITHUB_REPOSITORY: repo, GITHUB_REF: `refs/tags/${tag}`, INPUT_TOKEN: 'synthetic-fixture',
      INPUT_TAG_NAME: tag, INPUT_DRAFT: 'true', INPUT_BODY: 'updated',
    },
  });
  let diagnostic = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { diagnostic += chunk; });
  const [code, signal] = await once(child, 'close');
  // Record only fixture metadata, even when an assertion fails in a red control.
  console.log(JSON.stringify({ fixture: 'synthetic two-page inventory, third page advertised', scenario,
    fixtureSize: nodes.length, embeddedAssetsPerUnrelatedRESTRelease: assets.length,
    pageBytes, requests, bundleExit: code, signal }));
  assert.deepEqual(violations, []);
  assert.equal(code, expectSuccess ? 0 : 1, `${scenario}: unexpected bundle exit (${code ?? signal})`);
  const expected = ['tag', `${legacy ? 'rest' : 'graphql'}-1`];
  if (scenario !== 'missing-repository') {
    expected.push(`${legacy ? 'rest' : 'graphql'}-2`);
    if (!legacy) {
      expected.push(`hydrate-${matches[0].databaseId}:${status}`);
      // Earlier bundles stop at the first 503. A bounded retry must target
      // the same read, back off and still propagate the final service failure.
      if (status === 503 && hydrationTimes.length > 1) {
        assert.equal(hydrationTimes.length, 3);
        assert.ok(hydrationTimes[1] - hydrationTimes[0] >= 240, 'missing initial backoff');
        assert.ok(hydrationTimes[2] - hydrationTimes[1] >= 490, 'missing second backoff');
        expected.push(`hydrate-${matches[0].databaseId}:503`, `hydrate-${matches[0].databaseId}:503`);
      }
      if (expectSuccess) expected.push(`hydrate-${matches[1].databaseId}:200`);
    }
  }
  if (expectSuccess) expected.push(`update-${canonical}`);
  assert.deepEqual(requests, expected);
  const outputs = await readFile(output, 'utf8');
  if (expectSuccess) {
    assert.match(outputs, new RegExp(`^id<<([^\\n]+)\\n${canonical}\\n\\1$`, 'm'));
  } else {
    assert.ok(diagnostic.includes(marker), 'fixture error did not reach the action diagnostic');
    assert.equal(outputs, '', 'failed discovery must not report release outputs');
    if (scenario === 'missing-repository') {
      assert.ok(diagnostic.includes('while checking existing releases'), 'missing repository access diagnostic');
    }
  }
} finally {
  server.close();
  await rm(temp, { recursive: true, force: true });
}
