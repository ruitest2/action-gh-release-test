const test = require('node:test');
const assert = require('node:assert/strict');
const {cleanupAssetFixture} = require('./release-harness.js');

const attempt = process.env.GITHUB_RUN_ATTEMPT || '1';
process.env.GITHUB_RUN_ATTEMPT = attempt;
const tag = `ve2e.314.${attempt}`;
const context = {workflow: 'e2e', eventName: 'workflow_dispatch', runId: 314, sha: 'a'.repeat(40),
  repo: {owner: 'ruitest2', repo: 'action-gh-release-test'}};
const summary = {addHeading() { return this; }, addCodeBlock() { return this; }, write() {}};

function fixture({sha = context.sha, tag: fixtureTag = tag, actual = fixtureTag, workflow = context.workflow} = {}) {
  const releases = new Map([[8, fixtureTag], [9, 'unrelated']]);
  const refs = new Map([[`tags/${fixtureTag}`, sha], ['tags/unrelated', context.sha]]);
  const github = {
    paginate: async (_, params, select) => select({data: [...releases].map(([id, tag_name]) => ({id, tag_name}))}),
    request: async (_, {ref}) => refs.delete(ref),
    rest: {
      git: {getRef: async ({ref}) => {
        if (!refs.has(ref)) throw Object.assign(new Error('missing'), {status: 404});
        return {data: {object: {sha: refs.get(ref)}}};
      }},
      repos: {getRelease: async () => ({data: {tag_name: actual, name: `Many files repro ${fixtureTag}`,
        author: {login: 'github-actions[bot]'}}}),
        deleteRelease: async ({release_id}) => releases.delete(release_id)},
    },
  };
  return {releases, refs, clean: name => cleanupAssetFixture(github, {...context, workflow}, {summary}, name)};
}

test('a second same-tag release voids ownership; never delete either or move the tag', async () => {
  const liveTag = `v335.314.${attempt}`;
  const f = fixture({tag: liveTag, workflow: 'repro-many-files'});
  f.releases.set(10, liveTag);
  await assert.rejects(f.clean(liveTag), /multiple releases/);
  assert.deepEqual([...f.releases.keys()], [8, 9, 10]);
  assert.ok(f.refs.has(`tags/${liveTag}`));
});

test('only deletes the reserved smoke fixture', async () => {
  const f = fixture();
  await f.clean(tag);
  assert.deepEqual([...f.releases], [[9, 'unrelated']]);
  assert.deepEqual([...f.refs.keys()], ['tags/unrelated']);
});
for (const [name, override, input] of [['other run', {}, 've2e.315.1'], ['moved ref', {sha: 'b'.repeat(40)}, tag],
  ['renamed release', {actual: 'unrelated'}, tag]]) {
  test(`refuses cleanup: ${name}`, async () => {
    const f = fixture(override);
    await assert.rejects(f.clean(input), {code: 'ERR_ASSERTION'});
    assert.equal(f.releases.size, 2);
    assert.equal(f.refs.size, 2);
  });
}
