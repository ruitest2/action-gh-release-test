const test = require('node:test');
const assert = require('node:assert/strict');
const admit = require('./admit-candidate.cjs');

function fixture() {
  const head = 'a'.repeat(40), base = 'b'.repeat(40);
  const repo = {id: 204253808, full_name: 'softprops/action-gh-release'};
  const pull = {state: 'open', draft: false, user: {id: 1580956},
    base: {ref: 'master', repo, sha: base}, head: {repo: {...repo}, sha: head}};
  const reviews = [{id: 5, user: {id: 2242}, state: 'APPROVED', commit_id: head}];
  const status = {status: 'ahead'};
  const context = {eventName: 'workflow_dispatch', ref: 'refs/heads/main',
    payload: {repository: {id: 999839448}, inputs: {pr: '15', action_ref: head, base}}};
  const github = {paginate: async () => reviews, rest: {
    pulls: {get: async () => ({data: pull})}, repos: {
      compareCommitsWithBasehead: async () => ({data: status}),
      getBranch: async () => ({data: {commit: {sha: base}}}),
    },
  }};
  return {pull, reviews, status, context, github, attempt: '1'};
}

test('only an approved, current, upstream head is eligible', async () => {
  const {github, context} = fixture();
  await admit(github, context, '1');
});
for (const [name, change] of Object.entries({
  fork: f => f.pull.head.repo.id++,
  outsider: f => f.pull.user.id++,
  self: f => f.reviews[0].user = f.pull.user,
  unapproved: f => f.reviews.pop(),
  dismissed: f => f.reviews.push({...f.reviews[0], state: 'DISMISSED'}),
  changes: f => f.reviews.push({...f.reviews[0], state: 'CHANGES_REQUESTED'}),
  stale: f => f.reviews[0].commit_id = 'd'.repeat(40),
  moved: f => f.pull.head.sha = 'c'.repeat(40),
  behind: f => f.status.status = 'diverged',
  retarget: f => f.pull.base.ref = 'next',
  advanced: f => f.pull.base.sha = f.context.payload.inputs.base = 'c'.repeat(40),
  abbreviated: f => f.context.payload.inputs.action_ref = 'abc1234',
  branch: f => f.context.ref = 'refs/heads/other',
  rerun: f => f.attempt = '2',
  closed: f => f.pull.state = 'closed',
})) test(`reject ${name}`, async () => {
  const f = fixture();
  change(f);
  await assert.rejects(admit(f.github, f.context, f.attempt), {code: 'ERR_ASSERTION'});
});
