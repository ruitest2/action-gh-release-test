const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {readFileSync} = require('node:fs');
const {matchingReleases, writeJsonSummary} = require('./release-harness.js');

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function verify(github, context) {
  const {action_repository, action_ref} = context.payload.inputs;
  assert.equal(context.payload.repository.id, 999839448);
  assert.equal(context.payload.repository.full_name, 'ruitest2/action-gh-release-test');
  assert.equal(context.ref, 'refs/heads/main');
  assert.equal(context.eventName, 'workflow_dispatch');
  assert.equal(action_repository, 'softprops/action-gh-release');
  const git = (...args) => execFileSync('git', ['-C', 'action-under-test', ...args], {encoding: 'utf8'}).trim();
  const sha = git('rev-parse', 'HEAD');
  // Standalone historical repros also accept release tags; compare-live always dispatches a SHA.
  if (!/^v\d+(?:\.\d+){0,2}$/.test(action_ref)) assert.equal(sha, action_ref);
  const {data} = await github.rest.repos.compareCommitsWithBasehead({
    owner: 'softprops', repo: 'action-gh-release', basehead: `${sha}...master`, per_page: 1,
  });
  assert.ok(['ahead', 'identical'].includes(data.status), 'not upstream master history');
  for (const file of ['action.yml', 'dist/index.js']) {
    assert.equal(git('hash-object', file), git('rev-parse', `HEAD:${file}`));
  }
  assert.match(readFileSync('action-under-test/action.yml', 'utf8'),
    /^runs:\s*\n\s+using:\s*['"]?node24['"]?\s*\n\s+main:\s*['"]?dist\/index\.js['"]?\s*$/m);
  console.log(`Live revision ${sha} bundle ${hash(readFileSync('action-under-test/dist/index.js'))}`);
}

async function reserve(github, context) {
  const tag = process.env.TAG_NAME;
  const prefix = {'repro-many-files': 'v335', 'repro-preserve-order': 'v645'}[context.workflow];
  assert.ok(prefix);
  assert.equal(tag, `${prefix}.${context.runId}.${process.env.GITHUB_RUN_ATTEMPT}`);
  assert.deepEqual(await matchingReleases(github, context.repo, tag), []);
  await github.rest.git.createRef({...context.repo, ref: `refs/tags/${tag}`, sha: context.sha});
}

async function inspect(github, context, core) {
  const {TAG_NAME: tag, ACTION_ID, ASSETS_OUTPUT, ASSET_COUNT} = process.env;
  const ordered = context.workflow === 'repro-preserve-order';
  const names = ordered ? ['z-last.txt', 'a-first.txt', 'm-middle.txt'] :
    Array.from({length: Number(ASSET_COUNT)}, (_, i) => `file-${i + 1}.txt`);
  const releases = await matchingReleases(github, context.repo, tag);
  assert.deepEqual(releases.map(r => r.id), [Number(ACTION_ID)]);
  const [release] = releases;
  assert.equal(release.draft, ordered);
  const assets = await github.paginate(github.rest.repos.listReleaseAssets,
    {...context.repo, release_id: release.id, per_page: 100});
  const inventory = new Map(assets.map(a => [a.name, a]));
  const receipts = JSON.parse(ASSETS_OUTPUT);
  for (const list of [assets, receipts]) {
    assert.deepEqual(list.map(a => a.name).sort(), [...names].sort());
    assert.equal(new Set(list.map(a => a.id)).size, names.length);
  }
  const downloads = [];
  for (const receipt of receipts) {
    const asset = inventory.get(receipt.name);
    assert.equal(asset.id, receipt.id);
    assert.equal(asset.state, 'uploaded');
    const expected = readFileSync(`${ordered ? 'preserve-order' : 'many-files'}/${asset.name}`);
    assert.equal(asset.size, expected.length);
    assert.equal(receipt.size, asset.size, `output size: ${asset.name}`);
    assert.equal(receipt.state, asset.state, `output state: ${asset.name}`);
    const digest = `sha256:${hash(expected)}`;
    for (const item of [asset, receipt]) if (item.digest != null) assert.equal(item.digest, digest);
    // Serial readbacks for every omitted provider digest and a deterministic sample otherwise.
    if (!asset.digest || asset.name === names[0] || asset.name === names[Math.floor(names.length / 2)] ||
        asset.name === names.at(-1)) {
      const {data} = await github.rest.repos.getReleaseAsset({...context.repo, asset_id: asset.id,
        headers: {accept: 'application/octet-stream'}});
      assert.deepEqual(Buffer.from(data), expected, `download mismatch: ${asset.name}`);
      downloads.push(asset.name);
    }
  }
  await writeJsonSummary(core, ordered ? 'Preserve order summary' : 'Many files summary', {
    tag_name: tag, release_id: release.id, asset_count: names.length, downloads,
    expected_order: ordered ? names : undefined, actual_order: ordered ? [...inventory.keys()] : undefined,
  });
}

module.exports = {verify, reserve, inspect};
