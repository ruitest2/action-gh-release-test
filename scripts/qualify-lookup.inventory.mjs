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
      return send(200, nodes.slice((page - 1) * 100, page * 100).map(release), {
        link: `<${origin}${base}?per_page=100&page=${page + 1}>; rel="next"`,
      }, true);
    }
    const match = matches.find(node => url.pathname === `${base}/${node.databaseId}`);
    if (req.method === 'GET' && match) {
      requests.push(`hydrate-${match.databaseId}`);
      return send(200, release(match));
    }
    if (req.method === 'PATCH' && url.pathname === `${base}/${canonical}`) {
      const patch = await readJson();
      assert.equal(patch.body, 'updated');
      assert.equal(patch.tag_name, tag);
      assert.equal(patch.draft, true);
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
    cwd: temp, timeout: 30000, stdio: 'inherit', env: {
      PATH: process.env.PATH, GITHUB_WORKSPACE: temp, GITHUB_OUTPUT: output,
      GITHUB_SERVER_URL: origin, GITHUB_API_URL: origin, GITHUB_GRAPHQL_URL: `${origin}/graphql`,
      GITHUB_REPOSITORY: repo, GITHUB_REF: `refs/tags/${tag}`, INPUT_TOKEN: 'synthetic-fixture',
      INPUT_TAG_NAME: tag, INPUT_DRAFT: 'true', INPUT_BODY: 'updated',
    },
  });
  const [code, signal] = await once(child, 'exit');
  assert.deepEqual(violations, []);
  assert.equal(code, 0, `bundle failed (${code ?? signal})`);
  assert.deepEqual(requests, legacy
    ? ['tag', 'rest-1', 'rest-2', `update-${canonical}`]
    : ['tag', 'graphql-1', 'graphql-2', ...matches.map(m => `hydrate-${m.databaseId}`), `update-${canonical}`]);
  assert.match(await readFile(output, 'utf8'), new RegExp(`^id<<([^\\n]+)\\n${canonical}\\n\\1$`, 'm'));
  console.log(JSON.stringify({ fixture: 'synthetic two-page inventory, third page advertised',
    releasesServed: nodes.length, embeddedAssetsPerUnrelatedRESTRelease: assets.length,
    pageBytes, requests, canonicalReleaseId: canonical }));
} finally {
  server.close();
  await rm(temp, { recursive: true, force: true });
}
