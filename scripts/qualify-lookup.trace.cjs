// Preload into the *bundle process* to observe actual HTTP responses. Never log
// headers, tokens, variables, bodies, repository names, or raw URLs.
const assert = require('node:assert/strict');
const { subscribe } = require('node:diagnostics_channel');
const { appendFileSync, readFileSync } = require('node:fs');
const trace = process.env.LOOKUP_TRACE;

if (require.main !== module) {
  const api = new URL(process.env.GITHUB_API_URL);
  subscribe('undici:request:headers', ({ request, response }) => {
    if (request.origin !== api.origin) return;
    const { pathname, searchParams } = new URL(request.path, request.origin);
    const { method } = request;
    let route;
    if (pathname.endsWith('/graphql') && method === 'POST') route = 'graphql';
    if (pathname.endsWith('/releases')) {
      if (method === 'POST') route = 'create';
      if (method === 'GET') route = `list-${searchParams.get('per_page')}-${searchParams.get('page') || 1}`;
    }
    if (/\/releases\/tags\/[^/]+$/.test(pathname) && method === 'GET') route = 'tag';
    if (/\/releases\/\d+$/.test(pathname) && method === 'GET') route = 'hydrate';
    if (route) appendFileSync(trace, `${route} ${response.statusCode}\n`);
  });
} else {
  const mode = process.argv[2];
  const events = readFileSync(trace, 'utf8').trimEnd().split('\n');
  const has = event => assert.ok(events.includes(event), `missing ${event}`);
  console.log(JSON.stringify({ mode, events }));
  has('tag 404');
  const lists = events.filter(e => e.startsWith('list-'));
  assert.ok(lists.every(e => /^list-100-[12] 200$/.test(e)), 'unexpected REST page or size');
  const graphql = events.filter(e => e.startsWith('graphql '));
  const legacy = process.env.ACTION_REF === process.env.BASELINE_REF;
  if (mode === 'github') {
    assert.equal(process.env.ACTION_OUTCOME, 'failure');
    has('create 403');
    assert.ok(!events.some(e => e.startsWith('hydrate ')), 'hydrated a nonmatching release');
    if (legacy) {
      has('list-100-1 200');
      assert.equal(graphql.length, 0);
    } else {
      has('graphql 200');
      assert.ok(graphql.every(e => e === 'graphql 200'));
      assert.equal(lists.length, 0, 'unexpected full REST list on GitHub');
    }
  } else {
    assert.equal(mode, 'gitea');
    has('create 201');
    has('list-100-1 200');
    if (legacy) assert.equal(graphql.length, 0);
    else {
      assert.ok(graphql.length > 0 && graphql.every(e => /^graphql (404|405|501)$/.test(e)),
        'expected an explicitly unsupported GraphQL endpoint');
      assert.ok(events.indexOf(graphql[0]) < events.indexOf('list-100-1 200'), 'expected REST fallback after GraphQL');
    }
  }
}
