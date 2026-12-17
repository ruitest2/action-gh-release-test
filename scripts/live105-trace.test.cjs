const {test} = require('node:test');
const assert = require('node:assert/strict');
const {pace} = require('./live105-trace.cjs');
const {failureSummary} = require('./live105.cjs');
const fs = require('node:fs');
const {join} = require('node:path');
const {tmpdir} = require('node:os');

test('failed runs report only aggregate counts, never arbitrary trace data', t => {
  const root = fs.mkdtempSync(join(tmpdir(),'failure-summary-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  const file = join(root,'trace');
  assert.deepEqual(failureSummary(file), {traceAvailable:false});
  fs.writeFileSync(file, JSON.stringify({requests:42, pending:'private', url:'private',
    responses:{'upload:502':1, 'other:transport':2,'delete:403':'private','private':51}}));
  assert.deepEqual(failureSummary(file), {traceAvailable:true, requests:42,
    responses:{'upload:502':1, 'other:transport':2}});
});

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

test('an interrupted upload records only sanitized codes, socket reuse and body progress', async t => {
  const {createServer} = require('node:http');
  const {spawn} = require('node:child_process');
  const {once} = require('node:events');
  const {classify} = require('./live105-trace.cjs');
  assert.deepEqual(classify(Object.assign(new TypeError('fetch failed https://private'),
    {cause: Object.assign(new Error('other side closed private'), {code: 'UND_ERR_SOCKET', cause: {code: 'private value'}})})),
    {name: 'TypeError', codes: ['UND_ERR_SOCKET']});
  const root = fs.mkdtempSync(join(tmpdir(), 'trace-'));
  const commits = [];
  const server = createServer((req, res) => {
    if (req.method === 'GET') return void res.end('{}');
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    // The provider commits the bytes, then the connection ends without a response.
    req.on('end', () => { commits.push(Buffer.concat(chunks).length); req.socket.destroy(); });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); fs.rmSync(root, {recursive: true, force: true}); });
  const trace = join(root, 'trace');
  const base = `http://127.0.0.1:${server.address().port}/repos/o/r/releases`;
  const child = spawn(process.execPath, ['--require', join(__dirname, 'live105-trace.cjs'), '-e', `(async () => {
    await (await fetch('${base}/tags/x')).text();
    await new Promise(resolve => setTimeout(resolve, 50));
    await fetch('${base}/9/assets?name=a', {method: 'POST', body: Buffer.alloc(4096)}).then(() => process.exit(3), () => {});
  })()`], {env: {PATH: process.env.PATH, LIVE105_TRACE: trace}, stdio: 'ignore'});
  assert.deepEqual(await once(child, 'exit'), [0, null]);
  assert.deepEqual(commits, [4096]);
  const summary = failureSummary(trace);
  assert.deepEqual(summary.responses, {'other:200': 1, 'upload:transport': 1});
  assert.equal(summary.transports.length, 1);
  const [record] = summary.transports;
  assert.deepEqual({...record, elapsedMs: 0, afterBodyMs: 0, sinceWaveMs: 0, socketIdleMs: 0}, {kind: 'upload',
    name: 'SocketError', codes: record.codes, origin: 'other', headersSent: true, bodySent: true, elapsedMs: 0,
    afterBodyMs: 0, wave: 0, sinceWaveMs: 0, socketId: 1, socketUses: 1, socketIdleMs: 0, inflight: 1});
  assert.ok(record.codes.includes('UND_ERR_SOCKET'));
  assert.ok(record.socketIdleMs >= 40 && record.afterBodyMs <= record.elapsedMs);
  assert.deepEqual(summary.connections, {other: 1});
  assert.ok(!JSON.stringify(summary).includes('127.0.0.1'));
});
