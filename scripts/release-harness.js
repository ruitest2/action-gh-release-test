const assert = require('node:assert/strict');

async function getReleaseByTagOrNull({ github, owner, repo, tag }) {
  try {
    const { data } = await github.rest.repos.getReleaseByTag({
      owner,
      repo,
      tag,
    });
    return data;
  } catch (error) {
    if (error.status === 404) {
      return null;
    }
    throw error;
  }
}

async function deleteTagIfExists({ github, owner, repo, tag }) {
  try {
    await github.request("DELETE /repos/{owner}/{repo}/git/refs/{ref}", {
      owner,
      repo,
      ref: `tags/${tag}`,
    });
  } catch (error) {
    if (
      error.status !== 404 &&
      !(error.status === 422 && /Reference does not exist/i.test(error.message))
    ) {
      throw error;
    }
  }
}

function writeJsonSummary(core, heading, summary) {
  return core.summary
    .addHeading(heading)
    .addCodeBlock(JSON.stringify(summary, null, 2), "json")
    .write();
}

async function matchingReleases(github, coords, tag) {
  return github.paginate(github.rest.repos.listReleases, {...coords, per_page: 100},
    page => page.data.filter(release => release.tag_name === tag));
}

// Only for suites that established absence/ownership before writing.
async function cleanupAssetFixture(github, context, core, tag) {
  const coords = context.repo;
  assert.equal(`${coords.owner}/${coords.repo}`, 'ruitest2/action-gh-release-test');
  const attempt = process.env.GITHUB_RUN_ATTEMPT;
  assert.match(attempt, /^\d+$/);
  assert.ok(Number.isSafeInteger(context.runId));
  const os = {Linux: 'ubuntu', Windows: 'windows', macOS: 'macos'}[process.env.RUNNER_OS];
  const prefix = {e2e: 've2e', 'repro-many-files': 'v335', 'repro-preserve-order': 'v645'}[context.workflow];
  if (prefix && context.eventName === 'workflow_dispatch') {
    assert.equal(tag, `${prefix}.${context.runId}.${attempt}`);
    const ref = await github.rest.git.getRef({...coords, ref: `tags/${tag}`});
    assert.equal(ref.data.object.sha, context.sha, 'ref moved; inspect before cleanup');
  } else {
    assert.ok(os && (tag === `qual-assets-${context.runId}-${attempt}-${os}-latest` ||
      tag === `v740.${context.runId}.${attempt}`), 'not this run/attempt/runner fixture');
  }
  const found = await matchingReleases(github, coords, tag);
  const live = prefix === 'v335' || prefix === 'v645';
  if (live) assert.ok(found.length <= 1, 'multiple releases; inspect before cleanup');
  for (const {id} of found) {
    const params = {...coords, release_id: id};
    const {data} = await github.rest.repos.getRelease(params);
    assert.equal(data.tag_name, tag);
    if (live) {
      assert.equal(data.name, `${prefix === 'v335' ? 'Many files' : 'Preserve order'} repro ${tag}`);
      assert.equal(data.author.login, 'github-actions[bot]');
      if (process.env.ACTION_ID) assert.equal(id, Number(process.env.ACTION_ID));
    }
    await github.rest.repos.deleteRelease(params);
  }
  await deleteTagIfExists({github, ...coords, tag});
  assert.deepEqual(await matchingReleases(github, coords, tag), []);
  await assert.rejects(github.rest.git.getRef({...coords, ref: `tags/${tag}`}), {status: 404});
  await writeJsonSummary(core, 'Fixture absence verified', {tag, deleted_release_ids: found.map(r => r.id)});
}

module.exports = {
  cleanupAssetFixture,
  matchingReleases,
  deleteTagIfExists,
  getReleaseByTagOrNull,
  writeJsonSummary,
};
