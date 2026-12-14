const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');

// Repository owners and the designated maintainer. Review changes to this list on testbed main.
const maintainers = new Set([2242, 1580956]); // softprops, chenrui333
const upstream = {owner: 'softprops', repo: 'action-gh-release'};

module.exports = async function admit(github, context, attempt = process.env.GITHUB_RUN_ATTEMPT) {
  const {pr, action_ref: head, base, reviewed_bundle: digest} = context.payload.inputs;
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert(maintainers.has(context.payload.sender.id), 'not a trusted dispatcher');
  assert.equal(context.eventName, 'workflow_dispatch');
  assert.equal(context.payload.repository.id, 999839448);
  assert.equal(context.ref, 'refs/heads/main');
  assert.equal(attempt, '1', 'dispatch again to revalidate approvals');
  assert.match(pr, /^[1-9]\d*$/);
  for (const sha of [base, head]) assert.match(sha, /^[0-9a-f]{40}$/);
  const {repos, pulls} = github.rest;
  const args = {...upstream, pull_number: Number(pr)};
  const {data: request} = await pulls.get(args);
  assert.equal(request.state, 'open');
  assert.equal(request.draft, false);
  assert(maintainers.has(request.user.id), 'not a maintainer PR');
  for (const branch of [request.head, request.base]) {
    assert.equal(branch.repo.id, 204253808);
    assert.equal(branch.repo.full_name, 'softprops/action-gh-release');
  }
  // Exception for one reviewed maintenance PR, not a branch-name allowlist.
  const patch = request.base.ref === 'maintenance/3.0.x';
  if (patch) {
    assert.equal(pr, '918');
    assert.equal(base, '76df9a0d4636bcedaa4271df5a97749b18adabf5');
    assert.equal(head, 'f39143ca084eece81cffc8557e988d388ba44e57');
    assert.equal(digest, '22b548d5f715b65b76e15df496109172a42a40d2aff33ab254ef6844f49c0a94');
  } else assert.equal(request.base.ref, 'master');
  assert.equal(request.base.sha, base);
  assert.equal(request.head.sha, head);
  const {data: comparison} = await repos.compareCommitsWithBasehead({...upstream, basehead: `${base}...${head}`, per_page: 1});
  assert.equal(comparison.status, 'ahead', 'refresh on master before qualification');
  // GitHub does not allow self-approval. A deliberate dispatch attests to
  // local review of a maintainer's own single commit, not to a GitHub review.
  const {data: commit} = await repos.getCommit({...upstream, ref: head});
  if (patch) {
    const first = 'e33abae0738ea799cb601ee6630204fa479c237a';
    assert.equal(commit.commit.tree.sha, '333c7d1ae5da470e9d1c4f587c938704fd54ec26');
    assert.deepEqual(commit.parents.map(p => p.sha), [first]);
    const {data: backport} = await repos.getCommit({...upstream, ref:first});
    assert.deepEqual(backport.parents.map(p => p.sha), [base]);
    assert.equal(backport.author?.id, request.user.id);
    assert.equal(backport.committer?.id, request.user.id);
  } else assert.deepEqual(commit.parents.map(p => p.sha), [base], 'expected a single commit on current master');
  assert.equal(commit.author?.id, request.user.id);
  assert.equal(commit.committer?.id, request.user.id);
  const {data: file} = await repos.getContent({...upstream, path: 'dist/index.js', ref: head});
  assert.equal(file.encoding, 'base64');
  assert.equal(createHash('sha256').update(Buffer.from(file.content, 'base64')).digest('hex'), digest);
  const reviews = await github.paginate(pulls.listReviews, {...args, per_page: 100});
  const opinions = new Map();
  for (const review of reviews) {
    if (['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state)) opinions.set(review.user?.id, review);
  }
  for (const review of opinions.values()) {
    assert.equal(review.state, 'APPROVED', 'resolve requested changes and dismissed reviews');
    assert.equal(review.commit_id, head, 'stale review');
  }
  const {data: current} = await repos.getBranch({...upstream, branch: request.base.ref});
  assert.equal(current.commit.sha, base, 'base moved');
  console.log(JSON.stringify({pr, head, base, digest, dispatcher: context.payload.sender.id,
    reviews: [...opinions.values()].map(r => r.id), harness: context.sha}));
};
