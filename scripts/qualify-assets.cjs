const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { matchingReleases, writeJsonSummary } = require('./release-harness.js');

const { ACTION_REF, TAG } = process.env;
const baseline = '8a0cd651e5b2365bd640854a3fa5dfc70e4875f3'; // v3.0.4 peeled
const dir = 'action-under-test';
const bundle = path.join(dir, 'dist/index.js');
const inputs = ['keep.bin', 'overlap/one.bin', 'left/shared.bin', 'right/shared.bin', 'replacement/shared.bin', 'fresh.bin'];
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function prepare(core) {
  assert.match(ACTION_REF, /^[a-f0-9]{40}$/);
  const git = (...args) => execFileSync('git', ['-C', dir, ...args], {encoding: 'utf8'}).trim();
  assert.equal(git('rev-parse', 'HEAD'), ACTION_REF);
  for (const file of ['action.yml', 'package.json', 'dist/index.js']) {
    assert.equal(git('hash-object', file), git('rev-parse', `HEAD:${file}`), `checkout differs: ${file}`);
  }
  const manifest = fs.readFileSync(path.join(dir, 'action.yml'), 'utf8');
  assert.match(manifest, /^runs:\s*\n\s+using:\s*['"]?node24['"]?\s*\n\s+main:\s*['"]?dist\/index\.js['"]?\s*$/m);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'))).engines.node, '>=24');
  assert.equal(process.versions.node.split('.')[0], '24', 'expected hosted runner Node 24');
  for (const [index, file] of inputs.entries()) {
    fs.mkdirSync(path.dirname(`fixture/${file}`), {recursive: true});
    // Binary, same-length payloads that identify the producing path and run.
    fs.writeFileSync(`fixture/${file}`, Buffer.concat([Buffer.from([0, 255, 128, index]), Buffer.from(TAG)]));
  }
  await writeJsonSummary(core, 'Action under test', {action_ref: ACTION_REF, bundle_sha256: hash(fs.readFileSync(bundle)),
    runner: process.env.RUNNER_OS, platform: process.platform, arch: process.arch, hosted_node: process.version, tag: TAG});
}

async function reserve(github, context) {
  const coords = context.repo;
  assert.equal(`${coords.owner}/${coords.repo}`, 'ruitest2/action-gh-release-test');
  assert.match(TAG, /^qual-assets-\d+-\d+-(ubuntu|windows|macos)-latest$/);
  assert.equal((await matchingReleases(github, coords, TAG)).length, 0, 'fixture tag already has releases');
  const {data: ref} = await github.rest.git.getRef({...coords, ref: `heads/${context.payload.repository.default_branch}`});
  // createRef fails on collision; only a successful reservation authorizes cleanup.
  await github.rest.git.createRef({...coords, ref: `refs/tags/${TAG}`, sha: ref.object.sha});
}

async function upload(core, github, context) {
  // Use the same hosted Node 24 as a node24 action, against the real API. Capture
  // the bundle's upload receipts: GitHub stores only the final asset for a name.
  const invoke = files => spawnSync(process.execPath, [bundle], {encoding: 'utf8', env: {...process.env,
    INPUT_TAG_NAME: TAG, INPUT_PRERELEASE: 'true', INPUT_MAKE_LATEST: 'false', INPUT_WORKING_DIRECTORY: 'fixture',
    INPUT_PRESERVE_ORDER: 'true', INPUT_FAIL_ON_UNMATCHED_FILES: 'true', INPUT_OVERWRITE_FILES: 'true',
    INPUT_FILES: files.join('\n')}});
  const historical = [baseline, '76df9a0d4636bcedaa4271df5a97749b18adabf5',
    '29f7d8d3776b6e2cd9f5e2807e6e230f893b6f62', 'aa29aa0c8101f78575350c106ba845ed032368cc',
    'bd0aa6c39501356e09f3b9a6a1e55e6d0061bdf3'].includes(ACTION_REF);
  const overlap = ['overlap/*.bin', 'overlap/one.bin'];
  const conflict = [...overlap, 'left/shared.bin', 'right/shared.bin'];
  if (!historical) {
    const result = invoke(conflict);
    if (result.error) throw result.error;
    assert.equal(result.status, 1);
    assert.match(result.stdout, /::error::Asset name collision/);
    const {data} = await github.rest.repos.getReleaseByTag({...context.repo, tag: TAG});
    const inventory = await github.paginate(github.rest.repos.listReleaseAssets,
      {...context.repo, release_id: data.id, per_page: 100});
    assert.deepEqual(inventory.map(a => [a.id,a.name]), [[JSON.parse(process.env.SEED_OUTPUT)[0].id,'keep.bin']]);
  }
  const child = invoke(historical ? conflict : [...overlap, 'right/shared.bin']);
  if (child.error) throw child.error;
  process.stdout.write(child.stdout);
  process.stderr.write(child.stderr);
  assert.equal(child.status, 0, 'committed action bundle failed');
  const receipts = Array.from(child.stdout.matchAll(/✅ Uploaded (one\.bin|shared\.bin)\r?$/gm), match => match[1]);
  // Only v3.0.4 is allowed to perform the extra upload on the overlapping path.
  const expected = ACTION_REF === baseline ? ['one.bin', 'one.bin', 'shared.bin', 'shared.bin']
    : historical ? ['one.bin', 'shared.bin', 'shared.bin'] : ['one.bin', 'shared.bin'];
  assert.deepEqual(receipts, expected, 'unexpected upload count/order');
  await writeJsonSummary(core, 'Successful uploads in order', receipts);
}

async function inspect(stage, github, context, core) {
  const coords = context.repo;
  const {data: release} = await github.rest.repos.getReleaseByTag({...coords, tag: TAG});
  assert.equal(release.draft, false);
  assert.equal(release.prerelease, true);
  assert.equal(release.id, Number(process.env.RELEASE_ID));
  assert.equal(release.id, Number(process.env.ACTION_ID));
  assert.deepEqual((await matchingReleases(github, coords, TAG)).map(r => r.id), [release.id], 'expected one canonical release for this tag');
  const assets = await github.paginate(github.rest.repos.listReleaseAssets, {...coords, release_id: release.id, per_page: 100});
  const expectedPaths = {'keep.bin': inputs[0], 'one.bin': inputs[1], 'shared.bin': stage === 'overlap' ? inputs[3] : inputs[4]};
  if (stage === 'absent') expectedPaths['fresh.bin'] = 'fresh.bin';
  assert.deepEqual(assets.map(asset => asset.name).sort(), Object.keys(expectedPaths).sort());
  const ids = Object.fromEntries(assets.map(asset => [asset.name, asset.id]));
  const output = JSON.parse(process.env.ASSETS_OUTPUT);
  // An identical-byte write may report an upload or reuse the existing ID.
  const uploaded = {overlap: ['one.bin', 'shared.bin'], replace: ['shared.bin'], skip: [],
    identical: output.length ? ['shared.bin'] : [], absent: ['fresh.bin']}[stage];
  assert.deepEqual(output.map(asset => asset.name).sort(), uploaded);
  for (const asset of output) assert.equal(asset.id, ids[asset.name]);
  const prior = 'fixture/previous.json';
  if (stage === 'overlap') {
    const manifest = fs.readFileSync(path.join(dir, 'action.yml'), 'utf8');
    const declared = manifest.split(/^outputs:\s*$/m)[1].split(/^runs:/m)[0];
    if (/^  created:/m.test(declared)) {
      assert.equal(process.env.SEED_CREATED, 'true', 'new prerelease did not claim creation');
      assert.equal(process.env.REUSED_CREATED, 'false', 'rerun claimed creation');
      assert.equal(process.env.SEED_TAG, release.tag_name);
      assert.equal(process.env.REUSED_TAG, release.tag_name);
    }
    const normalized = value => value.replace(/\r\n/g, '\n');
    assert.equal(normalized(release.body), `Release notes for ${TAG}\nUnicode: 東京`);
    if (/^  body:/m.test(declared)) {
      assert.equal(normalized(process.env.SEED_BODY), normalized(release.body));
      assert.equal(normalized(process.env.REUSED_BODY), normalized(release.body));
    }
    const seed = JSON.parse(process.env.SEED_OUTPUT);
    assert.deepEqual(seed.map(asset => [asset.name, asset.id]), [['keep.bin', ids['keep.bin']]]);
  } else {
    const previous = JSON.parse(fs.readFileSync(prior));
    for (const name of Object.keys(previous)) {
      if (stage === 'replace' && name === 'shared.bin') assert.notEqual(ids[name], previous[name], 'replacement retained old ID');
      else if (!uploaded.includes(name)) assert.equal(ids[name], previous[name], `${name} ID changed`);
    }
  }
  const evidence = [];
  for (const asset of assets) {
    const expected = fs.readFileSync(`fixture/${expectedPaths[asset.name]}`);
    const {data} = await github.rest.repos.getReleaseAsset({...coords, asset_id: asset.id, headers: {accept: 'application/octet-stream'}});
    const actual = Buffer.from(data);
    assert.deepEqual(actual, expected, `download mismatch: ${asset.name}`);
    evidence.push({name: asset.name, id: asset.id, bytes: actual.length, sha256: hash(actual)});
  }
  fs.writeFileSync(prior, JSON.stringify(ids));
  await writeJsonSummary(core, stage, {tag: TAG, release_id: release.id, release_url: release.html_url, uploaded, evidence});
}

module.exports = {prepare, reserve, upload, inspect};
