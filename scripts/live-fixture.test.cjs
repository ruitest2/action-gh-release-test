const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {inspect} = require('./live-fixture.cjs');

test('an omitted provider digest still requires the right bytes and output ID', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-assets-'));
  const cwd = process.cwd();
  t.after(() => { process.chdir(cwd); fs.rmSync(dir, {recursive: true}); });
  process.chdir(dir);
  fs.mkdirSync('many-files');
  const assets = Array.from({length: 24}, (_, i) => {
    const name = `file-${i + 1}.txt`;
    fs.writeFileSync(`many-files/${name}`, 'ok');
    return {name, id: i + 1, state: 'uploaded', size: 2};
  });
  const tag = 'v335.123.1';
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = {...env, TAG_NAME: tag, ACTION_ID: '42', ASSET_COUNT: '24', ASSETS_OUTPUT: JSON.stringify(assets)};
  const github = {
    paginate: async (_, args, select) => select ? select({data: [{id: 42, tag_name: tag, draft: false}]}) : assets,
    rest: {repos: {getReleaseAsset: async ({asset_id}) => ({data: asset_id === 7 ? 'no' : 'ok'})}},
  };
  const check = () => inspect(github, {workflow: 'repro-many-files', repo: {}}, {});
  await assert.rejects(check(), /download mismatch: file-7.txt/);
  for (const [field, wrong] of [['size', 0], ['state', 'starter']]) {
    process.env.ASSETS_OUTPUT = JSON.stringify([{...assets[0], [field]: wrong}, ...assets.slice(1)]);
    await assert.rejects(check(), new RegExp(`output ${field}: file-1.txt`));
  }
  process.env.ASSETS_OUTPUT = JSON.stringify(assets);
  assets[0].id = 999;
  await assert.rejects(check(), {code: 'ERR_ASSERTION', actual: 999, expected: 1});
});
