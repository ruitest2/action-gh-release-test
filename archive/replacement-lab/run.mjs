// Trusted, offline checkouts only. This experiment is not release qualification.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {writeSync} from 'node:fs';
import {pinned as references} from '../compare-resources.mjs';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {provider, tag} from './provider.mjs';

const [suite, original, pinned, lab, pilot] = process.argv.slice(2);
// node scripts/replacement-lab/run.mjs compare STABLE FROZEN FINAL FINAL_SHA > observations.jsonl
const compare = suite === 'compare';
const builds = new Map();
async function register(name, file, expected) {
  const digest = createHash('sha256').update(await readFile(file)).digest('hex');
  if (expected) assert.equal(digest, expected);
  builds.set(name,{file, digest});
}
async function committed(name, dir, sha, digest) {
  assert.match(sha,/^[0-9a-f]{40}$/);
  const git = (...args) => execFileSync('git',['-C',dir,...args],{encoding:'utf8',env:{PATH:process.env.PATH}}).trim();
  assert.equal(git('rev-parse','HEAD'),sha);
  assert.equal(git('hash-object','--no-filters','action.yml'),git('rev-parse','HEAD:action.yml'));
  assert.equal(git('hash-object','--no-filters','dist/index.js'),git('rev-parse','HEAD:dist/index.js'));
  await register(name,resolve(dir,'dist/index.js'),digest);
  builds.get(name).sha = sha;
}
await committed('stable', original,'76df9a0d4636bcedaa4271df5a97749b18adabf5','e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba');
if (compare) {
  assert.equal(process.argv.length,7,'compare STABLE FROZEN FINAL FINAL_SHA');
  await committed('reference',pinned,references.reference);
  await committed('candidate',lab,pilot);
} else {
  await committed('frozen', pinned,'aa29aa0c8101f78575350c106ba845ed032368cc','cedfe7bf540916fdcabb823cdf757dc8b4eef3e343f03d6e5bda7d16f277699a');
  if (pilot) await register('pipeline',resolve(pilot,'dist/index.js'),'6c90bda3fd144eeaeab01e027e9b421490295147eb758446940cea7fe2d9c591');
  for (const name of ['adaptive','stage','backup','swap','skip','restore']) await register(name,resolve(lab,'experimental.cjs'));
}
assert.equal(process.versions.node.split('.')[0],'24');
const staged = ['stage','backup','swap','restore'];
const sha = data => 'sha256:' + createHash('sha256').update(data).digest('hex');
async function inputs(dir,spec) {
  const data = new Map();
  for (let i=0; i<spec.count; i++) {
    const name = `file-${i}.${spec.large ? 'bin' : i%2 ? 'sha256' : 'json'}`;
    const size = spec.large ? 8*1024*1024 : i%2 ? 96 : 2048;
    const bytes = Buffer.alloc(size, i%251);
    bytes.writeUInt32LE(i);
    const file = join(dir,name), prior = join(dir,`original-${i}`);
    await writeFile(file,bytes);
    const entry = {size,sha:sha(bytes),prior};
    if (spec.kind !== 'identical') bytes[4] ^= 255;
    entry.oldSha = sha(bytes);
    await writeFile(prior,bytes);
    data.set(name,entry);
  }
  return data;
}
async function trial(spec, mode, round) {
  const dir = await mkdtemp(join(tmpdir(),'asset-study-'));
  let server;
  try {
    const files = await inputs(dir,spec);
    server = await provider(dir,files,spec);
    const {origin} = server;
    const {file,digest} = builds.get(mode);
    const output = join(dir,'outputs');
    const args = ['--import',resolve(import.meta.dirname,'../resources.mjs'),file];
    if (spec.constrained) args.unshift('-c','ulimit -n 64 && exec "$@"','sh',process.execPath,'--max-old-space-size=64');
    const attempts = spec.interruptions ?? Number(!!spec.rerun);
    async function invoke(attempt) {
      const rerun = attempt > 0;
      const names = [...files.keys()];
      // Start each interrupted rerun on intact names, preserving earlier gaps.
      if (spec.interruptions) names.push(...names.splice(0,attempt*24));
      await writeFile(output,'');
      const start = performance.now();
      const child = spawn(spec.constrained ? '/bin/sh' : process.execPath,args,{
        cwd:dir,stdio:['ignore','pipe','pipe','pipe'],timeout:60000,killSignal:'SIGKILL',env:{
          HOME:dir,GITHUB_WORKSPACE:dir,GITHUB_OUTPUT:output,GITHUB_TOKEN:'fixture-only',INPUT_TOKEN:'fixture-only',
          GITHUB_API_URL:origin,GITHUB_SERVER_URL:origin,GITHUB_GRAPHQL_URL:origin+'/graphql',GITHUB_REPOSITORY:'fixture/study',
          GITHUB_REF:`refs/tags/${tag}`,INPUT_TAG_NAME:tag,INPUT_FILES:names.join('\n'),
          INPUT_PRESERVE_ORDER:String(!!spec.ordered),INPUT_OVERWRITE_FILES:String(!spec.skip),
          INPUT_FAIL_ON_UNMATCHED_FILES:'true',LAB_STRATEGY:mode,
        }});
      server.attach(child);
      let stats = '', log = '';
      child.stdio[3].on('data',chunk=>stats+=chunk);
      for (const s of [child.stdout,child.stderr]) s.on('data',chunk=>log+=chunk);
      const [code,signal] = await once(child,'close');
      const wallMs = performance.now()-start;
      const text = await readFile(output,'utf8');
      if (code !== 0) assert.equal(text,'');
      const outputs = code === 0 && Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)].map(m=>[m[1],m[3]]));
      const state = await server.inspect(outputs, attempt < attempts, mode === 'skip', attempt+1 < attempts);
      const error = log.match(/::error::(.*)/)?.[1];
      if (compare) {
        const row = {round,mode,sha:builds.get(mode).sha,bundle:digest,node:process.version,...spec,
          attempt,rerun,code,signal,error,wallMs,...state,...(stats && JSON.parse(stats))};
        const record = Buffer.from(JSON.stringify(row)+'\n');
        assert.equal(writeSync(1,record),record.length,'partial observation');
        assert.equal(state.draft,false);
        assert.equal(state.publications,0);
        if (attempt < attempts) {
          assert.equal(signal,'SIGKILL');
          assert.equal(state.killedByProvider,true);
          assert.equal(state.deleted,spec.width);
          assert.equal(state.missing,state.inheritedGone+state.deleted-(state.operations.upload ?? 0));
          assert.equal(state.gone,state.missing);
          assert.equal(state.downloaded+state.missing,spec.count);
          return;
        }
        assert.equal(code,0,error || log.slice(-300));
        assert.equal(row.openAtExit,0);
        assert.equal(state.downloaded,spec.count);
        assert.equal(state.missing+state.gone+state.temporary+state.unchangedIds,0);
        assert.equal(state.operations.upload,spec.count);
        assert.equal(state.deleted,spec.kind === 'mixed' ? Math.ceil(spec.count/2) : spec.count-state.inheritedGone);
        return;
      }
      if (signal) assert(spec.fault?.status === 'cancel' && !rerun && state.fired && signal === 'SIGKILL');
      else {
        assert(stats, `${mode} ${spec.name} missing process counters: ${log.slice(-250)}`);
        const usage = JSON.parse(stats);
        assert.equal(usage.openAtExit,0);
        if (mode !== 'stable') assert(usage.peakOpenFiles <= 8 && state.peakExposed <= 8 && state.peakGone <= 8);
        if (spec.ordered) assert(state.peakActive <= 1);
        Object.assign(state,usage);
      }
      const blocked = rerun && staged.includes(mode) && state.temporary > 0;
      const full = spec.count === 1000 && staged.includes(mode) && state.capacity;
      const exhausted = mode === 'stable' && (spec.constrained || spec.count === 1000) && (state.emfile || state.socketEmfile);
      if (spec.restoreFailure && !rerun) {
        assert.equal(state.operations.restore,1);
        assert.equal(state.temporary,1);
        assert.equal(state.missing,1);
        assert.equal(state.gone,0);
      }
      if (spec.name === 'confirmed-restore' && !rerun) {
        assert.equal(state.operations.restore,1);
        assert.equal(state.unchangedIds,1);
        assert.equal(state.missing + state.gone + state.temporary,0);
      }
      if (spec.immutable && !rerun) {
        assert.equal(state.unchangedIds,spec.count);
        assert.equal(state.missing + state.gone + state.temporary,0);
      }
      if (spec.noDigest && staged.includes(mode)) {
        assert.equal(code,1);
        assert.match(error,/unverified POST|missing recovery evidence/);
        assert.equal(state.unchangedIds,spec.count);
        assert.equal(state.operations.delete ?? 0,0);
        assert.equal(state.operations.cleanup ?? 0,0);
      } else if (spec.fault && !rerun) {
        assert(state.fired, `${mode} did not exercise ${spec.name}`);
        assert(code !== 0 && state.publications === 0 && state.draft, `false success: ${mode} ${spec.name}`);
      } else if (blocked) {
        assert(code === 1 && error?.includes('inspect temporary') && !Object.keys(state.operations).length && state.draft);
      } else if (full || exhausted) {
        assert(code === 1 && !state.publications && (full ? state.capacity : /EMFILE|fetch failed/.test(error)));
      } else {
        assert.equal(code,0,`${mode} ${spec.name}: ${error || log.slice(-300)}`);
        assert(!state.missing && !state.gone && !state.temporary);
        if (!spec.skip && mode !== 'skip') assert.equal(state.unchangedIds,0);
      }
      console.log(JSON.stringify({round,mode,bundle:digest,node:process.version,...spec,rerun,code,signal,error,wallMs,...state}));
    }
    for (let attempt=0; attempt<=attempts; attempt++) await invoke(attempt);
  } finally {
    server?.close();
    await rm(dir,{recursive:true,force:true});
  }
}

const workloads = [];
const all = [...builds.keys()].filter(x=>x!=='skip' && x!=='restore');
const add = (name,opts={},modes=all) => workloads.push([{name,count:24,kind:'replace',ms:8,...opts},modes]);
if (compare) {
  for (const kind of ['replace','mixed']) add(kind,{kind,count:105,frontier:true,draft:false});
} else if (suite === 'smoke') {
  for (const kind of ['create','replace','mixed','identical']) add(kind,{kind},kind==='identical'?[...all,'skip']:all);
} else if (suite === 'matrix') {
  for (const count of [24,105,500,1000]) for (const kind of ['create','replace','mixed','identical']) {
    add(`${kind}-${count}`,{count,kind},kind==='identical'?[...all,'skip']:all);
  }
  add('latency-105',{count:105,ms:120});
  add('constrained-105',{count:105,constrained:true});
  add('large-24',{large:true});
  add('mixed-large-24',{kind:'mixed',large:true});
  add('ordered-24',{ordered:true});
  add('overwrite-disabled',{kind:'mixed',skip:true});
} else if (suite === 'faults') {
  for (const status of [403,404,422,429,500,503,'disconnect','lost','cancel','digest']) {
    add(`upload-${status}`,{fault:{op:'upload',status},count:1,rerun:true},all.filter(x=>!['stage','swap'].includes(x) && !(x==='stable' && status==='digest')));
  }
  for (const op of ['stage','park','promote','cleanup','delete']) {
    const modes = {stage:['stage','swap'],park:['backup','swap'],promote:['stage','swap'],cleanup:['backup','swap'],delete:all.filter(x=>!['backup','swap'].includes(x))}[op];
    for (const status of [403,422,429,502,'lost','cancel']) add(`${op}-${status}`,{count:1,fault:{op,status},rerun:true},modes);
  }
  for (const op of ['stage','promote']) add(`${op}-collision`,{count:1,fault:{op,status:'collision'},rerun:true},['stage','swap']);
  add('partial-throttle',{fault:{op:'upload',status:429},count:105,ms:40},all.filter(x=>!['stage','swap'].includes(x)));
} else if (suite === 'recovery') {
  add('digest-unavailable',{count:1,noDigest:true},all.filter(m=>m!=='adaptive'));
  add('ordered-mutations',{ordered:true});
  for (const restoreFailure of [false,true]) {
    add(restoreFailure ? 'denied-restore' : 'confirmed-restore',
      {count:1,restoreFailure,fault:{op:'upload',status:422},rerun:true},['restore']);
  }
  for (const status of ['cancel','lost',429]) add(`no-replay-${status}`,{count:1,fault:{op:'upload',status},rerun:true},['restore']);
  for (const op of ['delete','stage','park']) {
    const modes = {delete:all.filter(x=>!staged.includes(x)),stage:['stage','swap'],park:['backup','restore']}[op];
    add(`immutable-${op}`,{count:1,immutable:true,fault:{op,status:422}},modes);
  }
  for (const status of [404,500,'identity','digest']) {
    add(`promotion-${status}`,{count:1,fault:{op:'promote',status},rerun:true},['stage','swap']);
  }
} else throw new Error('smoke, matrix, faults or recovery required');
for (let i=0;i<(compare || suite==='matrix'?5:1);i++) for (const [spec,modes] of workloads) {
  const start = i % modes.length;
  for (const mode of [...modes.slice(start),...modes.slice(0,start)]) await trial(spec,mode,i+1);
}
if (compare) {
  for (const interruptions of [1,3]) {
    await trial({name:`interrupt-${interruptions}`,count:105,kind:'replace',ms:8,frontier:true,draft:false,
      stress:'kill-wave',width:8,interruptions},'candidate',1);
  }
}
