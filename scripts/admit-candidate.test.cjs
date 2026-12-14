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
    payload: {sender: {id: 1580956}, repository: {id: 999839448}, inputs: {pr: '15', action_ref: head, base,
      reviewed_bundle: require('node:crypto').createHash('sha256').update('fixture').digest('hex')}}};
  const commit = {parents: [{sha: base}], author: {id: 1580956}, committer: {id: 1580956}};
  const github = {paginate: async () => reviews, rest: {
    pulls: {get: async () => ({data: pull})}, repos: {
      getCommit: async () => ({data: commit}),
      getContent: async () => ({data: {encoding: 'base64', content: Buffer.from('fixture').toString('base64')}}),
      compareCommitsWithBasehead: async () => ({data: status}),
      getBranch: async () => ({data: {commit: {sha: base}}}),
    },
  }};
  return {pull, reviews, status, context, github, commit, attempt: '1'};
}

test('maintainer dispatch attests to the exact bundle with or without a separate approval', async () => {
  const {github, context, reviews} = fixture();
  await admit(github, context, '1');
  reviews.pop();
  await admit(github, context, '1');
});
for (const [name, change] of Object.entries({
  fork: f => f.pull.head.repo.id++,
  outsider: f => f.pull.user.id++,
  dispatcher: f => f.context.payload.sender.id++,
  unreviewed: f => f.context.payload.inputs.reviewed_bundle = '',
  changed: f => f.context.payload.inputs.reviewed_bundle = '0'.repeat(64),
  author: f => f.commit.author.id++,
  committer: f => f.commit.committer.id++,
  merge: f => f.commit.parents.push({sha: 'c'.repeat(40)}),
  dismissed: f => f.reviews.push({...f.reviews[0], state: 'DISMISSED'}),
  changes: f => f.reviews.push({...f.reviews[0], state: 'CHANGES_REQUESTED'}),
  stale: f => f.reviews[0].commit_id = 'd'.repeat(40),
  moved: f => f.pull.head.sha = 'c'.repeat(40),
  behind: f => f.status.status = 'diverged',
  retarget: f => f.pull.base.ref = 'next',
  'unlisted maintenance head': f => f.pull.base.ref = 'maintenance/3.0.x',
  'wrong maintenance PR with valid pins': f => {
    f.pull.base.ref = 'maintenance/3.0.x';
    f.context.payload.inputs.action_ref = 'f39143ca084eece81cffc8557e988d388ba44e57';
    f.context.payload.inputs.base = '76df9a0d4636bcedaa4271df5a97749b18adabf5';
    f.context.payload.inputs.reviewed_bundle = '22b548d5f715b65b76e15df496109172a42a40d2aff33ab254ef6844f49c0a94';
  },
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
