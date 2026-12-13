const test = require('node:test');
const assert = require('node:assert/strict');
const check = require('./candidate-quota.cjs');

function fixture(...balances) {
  const waits = [];
  const github = {request: async route => {
    assert.equal(route, 'GET /rate_limit');
    const [remaining, reset] = balances.shift();
    return {data: {resources: {core: {remaining, reset}}}};
  }};
  return {waits, run: () => check(github, async ms => waits.push(ms), () => 100000)};
}

test('sufficient headroom needs no wait', async () => {
  const f = fixture([5000, 3600]);
  await f.run();
  assert.deepEqual(f.waits, []);
});

test('rechecks after the reset before admission', async () => {
  const f = fixture([0, 250], [5000, 3850]);
  await f.run();
  assert.deepEqual(f.waits, [155000]);
});

test('never keeps waiting after a second low reading', async () => {
  const f = fixture([10, 200], [30, 300]);
  await assert.rejects(f.run(), /Insufficient/);
  assert.deepEqual(f.waits, [105000]);
});

for (const reset of [null, 20, 2000]) {
  test(`refuses unknown, stale or distant reset ${reset}`, async () => {
    const f = fixture([0, reset]);
    await assert.rejects(f.run(), /Cannot verify|Insufficient/);
    assert.deepEqual(f.waits, []);
  });
}
