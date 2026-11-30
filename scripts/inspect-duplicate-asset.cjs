const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const { writeJsonSummary } = require('./release-harness.js');

// Read-only observation. A successful worker does not establish that its asset survived.
module.exports = async function inspect(github, context, core) {
  const tag = `v740.${context.runId}.${process.env.GITHUB_RUN_ATTEMPT}`;
  assert.equal(process.env.TAG_NAME, tag);
  const { data: release } = await github.rest.repos.getReleaseByTag({...context.repo, tag});
  const matches = await github.paginate(github.rest.repos.listReleases, {...context.repo, per_page: 100},
    page => page.data.filter(r => r.tag_name === tag).map(r => ({id: r.id, draft: r.draft})));
  const assets = await github.paginate(github.rest.repos.listReleaseAssets,
    {...context.repo, release_id: release.id, per_page: 100});
  await writeJsonSummary(core, 'Pre-cleanup release inventory', {
    tag, canonical_release_id: release.id, matching_releases: matches,
    assets: assets.map(({id, name, label, size}) => ({id, name, label, size})),
  });
  assert.equal(release.tag_name, tag);
  assert.equal(release.draft, false);
  assert.deepEqual(matches.filter(r => !r.draft).map(r => r.id), [release.id]);
  const receipts = [1, 2].map(slot => {
    const receipt = JSON.parse(fs.readFileSync(`uploader-results/uploader-${slot}.json`, 'utf8'));
    assert.equal(receipt.slot, slot);
    assert.equal(receipt.tag_name, tag);
    return receipt;
  });
  assert.equal(assets.length, 1, `expected one downloadable asset; found ${assets.length}`);
  const [asset] = assets;
  assert.equal(asset.label || asset.name, process.env.EXPECTED_DISPLAY_NAME);
  const payloads = receipts.map(({slot}) => Buffer.from(`shared asset from worker ${slot} for ${tag}\n`));
  assert.equal(asset.size, payloads[0].length, 'unexpected final asset size');
  const { data } = await github.rest.repos.getReleaseAsset({...context.repo, asset_id: asset.id,
    headers: {accept: 'application/octet-stream'}});
  const bytes = Buffer.from(data);
  const winner = receipts.find((_, i) => payloads[i].equals(bytes));
  await writeJsonSummary(core, 'Downloaded asset', {
    id: asset.id, sha256: createHash('sha256').update(bytes).digest('hex'), matching_slot: winner?.slot ?? null,
  });
  assert.ok(winner, 'download did not match either submitted payload');
  for (const receipt of receipts) {
    assert.equal(receipt.outcome, 'success', `worker ${receipt.slot} did not succeed`);
    assert.equal(receipt.release_id, String(release.id), 'worker did not return the canonical release ID');
    assert.equal(receipt.asset_ids.length, 1, 'worker did not report one uploaded asset');
    assert.ok(Number.isSafeInteger(receipt.asset_ids[0]) && receipt.asset_ids[0] > 0, 'invalid worker asset ID');
  }
  assert.deepEqual(winner.asset_ids, [asset.id], 'final ID did not match the worker whose bytes survived');
};
