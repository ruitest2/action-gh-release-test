const assert = require('node:assert/strict');

// Repository owners and the designated maintainer. Review changes to this list on testbed main.
const maintainers = new Set([2242, 1580956]); // softprops, chenrui333
const upstream = {owner: 'softprops', repo: 'action-gh-release'};

module.exports = async function admit(github, context, attempt = process.env.GITHUB_RUN_ATTEMPT) {
  const {pr, action_ref: head, base} = context.payload.inputs;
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
  assert.equal(request.base.ref, 'master');
  assert.equal(request.base.sha, base);
  assert.equal(request.head.sha, head);
  const {data: comparison} = await repos.compareCommitsWithBasehead({...upstream, basehead: `${base}...${head}`, per_page: 1});
  assert.equal(comparison.status, 'ahead', 'refresh on master before qualification');
  const reviews = await github.paginate(pulls.listReviews, {...args, per_page: 100});
  // Reviews are chronological. A dismissal or change request invalidates prior approval.
  const opinions = new Map();
  for (const review of reviews) {
    const id = review.user?.id;
    if (!maintainers.has(id) || id === request.user.id) continue;
    if (['APPROVED', 'CHANGES_REQUESTED', 'DISMISSED'].includes(review.state)) opinions.set(id, review);
  }
  assert(opinions.size > 0 && [...opinions.values()].every(r => r.state === 'APPROVED' && r.commit_id === head),
    'independent maintainer approval required on this exact head');
  const {data: master} = await repos.getBranch({...upstream, branch: 'master'});
  assert.equal(master.commit.sha, base, 'master moved');
  console.log(JSON.stringify({pr, head, base, reviews: [...opinions.values()].map(r => r.id), harness: context.sha}));
};
