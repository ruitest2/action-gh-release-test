import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {createReadStream, createWriteStream} from 'node:fs';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {pipeline} from 'node:stream/promises';
import {setTimeout as delay} from 'node:timers/promises';

const base = '/repos/fixture/study/releases';
const releasePath = `${base}/71`;
const assets = `${releasePath}/assets`;
const temporary = name => name.startsWith('lab-');
export const tag = 'study-release';

// Observe the provider's state, not client promises. Exposure starts when the
// old DELETE arrives. Count an actual absence only after deletion/rename. A
// recoverable backup is not loss; a staged new file is not the old original.
export async function provider(dir, inputs, spec) {
  const records = new Map(), names = new Map(), seeds = new Map();
  const missing = new Set(), exposed = new Set(), gone = new Set();
  const violations = [], operations = [];
  let next = 10000, origin, exists = spec.kind !== 'create', draft = Boolean(spec.fault);
  let child, fault, serial = 0, checking = false, active = 0;
  let metrics;
  function reset() {
    metrics = {requests:0, peakActive:0, peakExposed:exposed.size, peakMissing:missing.size,
      peakGone:gone.size, peakTemps:temps, publications:0, operations:{}, fired:false, capacity:false};
    checking = false;
    fault = spec.fault;
    operations.length = 0;
  }
  function insert(name, file, sha, size, original = name) {
    assert(!names.has(name));
    const r = {id:next++, name, file, sha, size, original};
    names.set(name, r);
    records.set(r.id, r);
    return r;
  }
  let i = 0;
  for (const [name, input] of inputs) {
    if (spec.kind === 'create' || (spec.kind === 'mixed' && i++ % 2)) continue;
    const seed = insert(name, input.prior, input.oldSha, input.size);
    seeds.set(name, seed.id);
  }
  const originalIds = new Map(seeds);
  const info = r => ({id:r.id, name:r.name, size:r.size, state:'uploaded',
    digest:spec.noDigest ? null : r.sha, browser_download_url:`${origin}/download/${r.id}`});
  const release = () => ({id:71, name:tag, tag_name:tag, draft, prerelease:false, body:'', target_commitish:'main',
    upload_url:`${origin}${assets}{?name,label}`, html_url:origin + '/release', assets:[...records.values()].map(info)});
  const replaced = name => names.has(name) && names.get(name).id !== seeds.get(name) && names.get(name).sha === inputs.get(name).sha;
  let temps = 0;
  function observe(name) {
    metrics.peakTemps = Math.max(metrics.peakTemps, temps);
    if (!seeds.has(name)) {
      if (replaced(name)) { missing.delete(name); gone.delete(name); }
      return;
    }
    if (names.has(name)) missing.delete(name); else missing.add(name);
    if (replaced(name)) { exposed.delete(name); gone.delete(name); }
    else if (!records.has(seeds.get(name))) gone.add(name);
    metrics.peakMissing = Math.max(metrics.peakMissing, missing.size);
    metrics.peakGone = Math.max(metrics.peakGone, gone.size);
  }
  async function serve(req, res) {
    const url = new URL(req.url, origin);
    const path = url.pathname;
    const reply = (status, body, headers = {}) => {
      res.writeHead(status, {'content-type':'application/json', ...headers});
      res.end(JSON.stringify(body));
    };
    if (checking && path.startsWith('/download/')) {
      const item = records.get(Number(path.split('/').at(-1)));
      assert(item);
      return pipeline(createReadStream(item.file), res);
    }
    assert(!checking, 'request after action exit');
    metrics.requests++;
    metrics.peakActive = Math.max(metrics.peakActive, ++active);
    res.once('close', () => active--);
    const method = req.method;
    const payload = [];
    if (method !== 'POST' || path !== assets) for await (const chunk of req) payload.push(chunk);
    const body = () => JSON.parse(Buffer.concat(payload));
    if (path === `${base}/tags/${tag}` && method === 'GET') return exists && !draft ? reply(200,release()) : reply(404,{message:'Not Found'});
    if (path === '/graphql') return reply(200,{data:{repository:{releases:{nodes:exists ? [{databaseId:71, tagName:tag}] : [],pageInfo:{hasNextPage:false,endCursor:null}}}}});
    if (path === base && method === 'GET') return reply(200, exists ? [release()] : []);
    if (path === base && method === 'POST') {
      assert(!exists && body().tag_name === tag && body().draft);
      exists = true; draft = true; return reply(201, release());
    }
    if (path === releasePath && method === 'GET') return reply(200,release());
    if (path === releasePath && method === 'PATCH') {
      assert.equal(body().draft,false);
      assert(draft && !metrics.fired && !temps && [...inputs].every(([name,item]) => names.get(name)?.sha === item.sha), 'premature publication');
      metrics.publications++;
      draft = false;
      return reply(200,release());
    }
    if (path === assets && method === 'GET') {
      const page = Number(url.searchParams.get('page') || 1);
      const all = [...records.values()];
      const headers = page * 100 < all.length ? {link:`<${origin}${assets}?per_page=100&page=${page+1}>; rel="next"`} : {};
      return reply(200,all.slice((page-1)*100,page*100).map(info),headers);
    }
    let op, item, name, file, sha, size, original;
    if (method === 'POST' && path === assets) {
      name = url.searchParams.get('name');
      op = temporary(name) ? 'stage' : 'upload';
      original = op === 'stage' ? records.get(Number(name.split('-').at(-1)))?.original : name;
      assert(inputs.has(original), 'not a fixture path');
      file = join(dir, `received-${++serial}`);
      const hash = createHash('sha256');
      size = 0;
      req.on('data', chunk => {hash.update(chunk); size += chunk.length;});
      await pipeline(req, createWriteStream(file));
      sha = `sha256:${hash.digest('hex')}`;
      assert.equal(sha, inputs.get(original).sha);
      assert.equal(size, inputs.get(original).size);
      assert.equal(Number(req.headers['content-length']),size);
    } else {
      assert(path.startsWith(base + '/assets/') && ['DELETE','PATCH'].includes(method), `${method} ${path}`);
      item = records.get(Number(path.split('/').at(-1)));
      assert(item, 'unexpected, stale or replayed asset mutation');
      original = item.original;
      if (method === 'DELETE') {
        op = temporary(item.name) ? 'cleanup' : 'delete';
        assert.equal(item.id, seeds.get(original), 'wrong delete ID');
        if (op === 'cleanup') assert(replaced(original), 'cleanup without canonical replacement');
        else {
          exposed.add(original);
          metrics.peakExposed = Math.max(metrics.peakExposed, exposed.size);
        }
      } else {
        name = body().name;
        op = temporary(name) ? 'park' : item.id === seeds.get(original) ? 'restore' : 'promote';
        assert(op === 'park' ? item.id === seeds.get(original) : name === original && temporary(item.name));
      }
    }
    operations.push(`${op}:${original}`);
    metrics.operations[op] = (metrics.operations[op] || 0) + 1;
    if (op === 'restore' && spec.restoreFailure) return reply(403,{message:'fixture recovery denied'});
    const inject = !metrics.fired && fault?.op === op;
    if (inject) metrics.fired = true;
    if (spec.ms) await delay(spec.ms);
    if (inject && Number.isInteger(fault.status)) {
      if (op === 'delete') exposed.delete(original);
      return reply(fault.status, {message:spec.immutable ? 'immutable release' : 'fixture refusal'}, fault.status === 429 ? {'retry-after':'120'} : {});
    }
    if (inject && fault.status === 'disconnect') return req.socket.destroy();
    if (inject && fault.status === 'collision') return reply(422,{message:'fixture name occupied'});
    if (method === 'DELETE') {
      records.delete(item.id); names.delete(item.name);
      if (temporary(item.name)) temps--;
    } else if (method === 'PATCH') {
      assert(!names.has(name));
      names.delete(item.name); item.name = name; names.set(name,item);
      temps += temporary(name) ? 1 : -1;
    } else {
      if (records.size >= 1000) {
        metrics.capacity = true;
        return reply(422,{message:'fixture asset limit'});
      }
      item = insert(name,file,sha,size,original);
      if (temporary(name)) temps++;
    }
    observe(original);
    if (inject && fault.status === 'cancel') { child.kill('SIGKILL'); return req.socket.destroy(); }
    if (inject && fault.status === 'lost') return req.socket.destroy();
    if (method === 'DELETE') return reply(204);
    const receipt = info(item);
    if (inject && fault.status === 'digest') receipt.digest = 'sha256:' + '0'.repeat(64);
    if (inject && fault.status === 'identity') receipt.id++;
    return reply(method === 'POST' ? 201 : 200,receipt);
  }
  const server = createServer((req,res) => serve(req,res).catch(error => {
    violations.push(error); res.destroy();
  }));
  server.listen(0,'127.0.0.1',2048);
  await once(server,'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  reset();
  return {
    origin, attach(process) { child = process; },
    async inspect(outputs, rerun, digestControl) {
      assert.deepEqual(violations, []);
      assert.equal(active,0);
      assert.equal(new Set(operations).size, operations.length, 'mutation replayed');
      if (spec.ordered) {
        const visited = new Set(operations.map(op => op.split(':')[1]));
        assert.deepEqual([...visited], [...inputs.keys()], 'publication order changed');
      }
      checking = true;
      let downloaded = 0;
      for (const r of records.values()) {
        const result = await fetch(`${origin}/download/${r.id}`);
        assert.equal(result.status,200);
        const h = createHash('sha256');
        for await (const chunk of result.body) h.update(chunk);
        const expected = r.id === originalIds.get(r.original) ? inputs.get(r.original).oldSha : inputs.get(r.original).sha;
        assert.equal('sha256:' + h.digest('hex'), expected);
        downloaded++;
      }
      assert.deepEqual(violations,[]);
      if (outputs) {
        assert(!draft && !temps && records.size === inputs.size);
        assert.equal(outputs.id,'71');
        // The listing retains ID insertion order, even when a PATCH renamed the item.
        const expected = [...records.values()].filter(r => !spec.skip || !seeds.has(r.name)).map(info);
        assert.deepEqual(JSON.parse(outputs.assets),expected);
        if (digestControl) {
          assert([...seeds].every(([name,id]) => names.get(name).id === id && names.get(name).sha === inputs.get(name).sha));
          metrics.contractViolation = 'retained original IDs despite overwrite';
        } else {
          assert([...inputs.keys()].every(name => spec.skip && seeds.has(name) ? names.get(name).id === seeds.get(name) : replaced(name)));
        }
      }
      const result = {...metrics, downloaded, draft, missing:missing.size, gone:gone.size, temporary:temps,
        unchangedIds:[...seeds].filter(([name,id]) => names.get(name)?.id === id).length};
      if (rerun) {
        // Preserve the actual inventory. Rebase the old-ID guard only for the
        // explicitly requested next invocation, not for an in-flight retry.
        seeds.clear();
        for (const r of records.values()) if (!temporary(r.name)) {
          seeds.set(r.name,r.id);
        }
        exposed.clear(); reset(); fault = undefined;
      }
      return result;
    },
    close() {server.close(); server.closeAllConnections();},
  };
}
