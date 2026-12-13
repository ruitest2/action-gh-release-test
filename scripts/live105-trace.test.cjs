const {test} = require('node:test');
const assert = require('node:assert/strict');
const {pace} = require('./live105-trace.cjs');

test('quota waits exclude active work and queued mutations are never replayed', () => {
  let clock = 0, wake;
  const sent = [];
  const gate = pace(({id}) => { sent.push(id); gate.start(); }, () => clock, (cb, ms) => {
    assert.equal(ms, 61000);
    wake = () => { clock += ms; cb(); };
    return 1;
  });
  const ids = Array.from({length: 210}, (_, id) => id);
  for (const id of ids) gate.send({id, method: id % 2 ? 'POST' : 'DELETE'}, {});
  for (let wave = 1; wave <= 3; wave++) {
    assert.equal(sent.length, 64 * wave);
    for (let i = 0; i < 63; i++) gate.finish(200);
    assert.equal(gate.stats.pauses, wave - 1);
    assert.equal(wake, undefined);
    clock += 800;
    gate.finish(200);
    wake();
    wake = undefined;
  }
  for (let i = 0; i < 18; i++) gate.finish(200);
  assert.deepEqual(sent, ids);
  assert.deepEqual(gate.stats, {pauses:3, idleMs:183000, pending:0, inflight:0});
});

test('a quota denial stops queued and subsequent mutations', () => {
  let sent = 0, rejected = 0;
  const gate = pace(() => { sent++; gate.start(); });
  const post = () => gate.send({method:'POST'}, {onError: () => rejected++});
  for (let i = 0; i < 105; i++) post();
  gate.finish(429);
  post();
  assert.equal(sent, 64);
  assert.equal(rejected, 42);
  assert.equal(gate.stats.pending, 0);
});
