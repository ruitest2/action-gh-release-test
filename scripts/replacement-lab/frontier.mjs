// Offline experiments, not a release or a mechanism for running fork code.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {writeSync} from 'node:fs';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {provider,tag} from './provider.mjs';

const [suite,stable,frozen,prototype,prototypeHash] = process.argv.slice(2);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const builds={stable,frozen,prototype};
const hashes={stable:'e83ecc7d564bff536a2fd9f7fe971838ec453f3c5732f25344b013b2c5807eba',
  frozen:'cedfe7bf540916fdcabb823cdf757dc8b4eef3e343f03d6e5bda7d16f277699a',prototype:prototypeHash};
assert.equal(process.versions.node.split('.')[0],'24');
for(const [key,root] of Object.entries(builds)) {
  const file=resolve(root,'dist/index.js');
  assert.equal(sha(await readFile(file)),hashes[key]);
  builds[key]=file;
}
const caps=[4,8,12,16,20,24,32,64];
const fixed=caps.map(width=>({build:'prototype',policy:'fixed',width}));
const current={build:'frozen',policy:'frozen',width:8};
const baseline={build:'stable',policy:'stable',width:105};
const specials=['early','finish','adaptive','state'].flatMap(policy=>[8,32].map(width=>({build:'prototype',policy,width})));
const grid=[baseline,current,...fixed];

async function run(options, round) {
  const spec={frontier:true,count:105,kind:'replace',ms:10,...options};
  const {width,build,policy}=spec;
  const dir=await mkdtemp(join(tmpdir(),'policy-study-'));
  let api;
  try {
    const inputs=new Map();
    for(let i=0;i<spec.count;i++) {
      const name=`item-${i}.${spec.large?'bin':i%2?'json':'sha256'}`;
      const data=Buffer.alloc(spec.large?1024*1024:i%2?2048:96,i%251);
      data.writeUInt32LE(i);
      const prior=join(dir,`old-${i}`), entry={size:data.length,sha:`sha256:${sha(data)}`,prior};
      await writeFile(join(dir,name),data);
      if ((i*37)%100 >= (spec.percent ?? 0)) data[5]^=255;
      entry.oldSha=`sha256:${sha(data)}`;
      await writeFile(prior,data);
      inputs.set(name,entry);
    }
    api=await provider(dir,inputs,spec);
    const {origin}=api;
    const output=join(dir,'outputs');
    const args=['--import',resolve(import.meta.dirname,'../resources.mjs'),'--require',resolve(import.meta.dirname,'frontier-trace.cjs'),builds[build]];
    if(spec.sample) args.unshift('--require',resolve(import.meta.dirname,'frontier-fds.cjs'));
    if(spec.constrained) args.unshift('-c','ulimit -n 64 && exec "$@"','sh',process.execPath,'--max-old-space-size=64');
    const attempts=spec.interruptions ?? (spec.repeat?1:0);
    for(let attempt=0;attempt<=attempts;attempt++) {
      const rerun=attempt>0;
      // A rerun can rediscover the same files in a different order. Rotate to
      // intact names first so the prior holes are not incidentally filled.
      const files=[...inputs.keys()];
      if(spec.interruptions) files.push(...files.splice(0,attempt*24));
      await writeFile(output,'');
      const begin=performance.now();
      const stdio=['ignore','pipe','pipe','pipe','pipe'];
      if(spec.sample) stdio.push('pipe');
      const child=spawn(spec.constrained?'/bin/sh':process.execPath,args,{timeout:60000,killSignal:'SIGKILL',cwd:dir,stdio,env:{
        HOME:dir,GITHUB_WORKSPACE:dir,GITHUB_OUTPUT:output,INPUT_TOKEN:'fixture-only',GITHUB_API_URL:origin,GITHUB_SERVER_URL:origin,
        GITHUB_GRAPHQL_URL:origin+'/graphql',GITHUB_REPOSITORY:'fixture/study',GITHUB_REF:`refs/tags/${tag}`,INPUT_TAG_NAME:tag,
        INPUT_FILES:files.join('\n'),INPUT_PRESERVE_ORDER:String(!!spec.ordered),INPUT_OVERWRITE_FILES:String(!spec.skip),
        ...(spec.keepDraft?{INPUT_DRAFT:'true'}:{}),INPUT_SKIP_UNCHANGED_FILES:String(!!spec.reuse),
        INPUT_REPLACEMENT_CONCURRENCY:String(width),LAB_POLICY:policy,
      }});
      api.attach(child);
      let log='', stats='', trace='', descriptors='';
      if(spec.sample) child.stdio[5].on('data',c=>descriptors+=c);
      for(const s of [child.stdout,child.stderr]) s.on('data',c=>log+=c);
      child.stdio[3].on('data',c=>stats+=c);
      child.stdio[4].on('data',c=>trace+=c);
      const [code,signal]=await once(child,'close');
      const wallMs=performance.now()-begin;
      const text=await readFile(output,'utf8');
      const outputs=code===0 && Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)].map(m=>[m[1],m[3]]));
      const outcome=await api.inspect(outputs,attempt<attempts,false,attempt+1<attempts);
      const row={round,...spec,bundle:hashes[build],rerun,attempt,wallMs,code,signal,...outcome};
      const ceiling=spec.invalid?0:spec.ordered?1:spec.constrained?Math.min(8,width):policy==='state'&&!spec.draft?Math.min(8,width):width;
      const stress=rerun && attempt===attempts?null:spec.stress;
      if (signal) {
        assert.equal(stress,'kill-wave');assert.equal(signal,'SIGKILL');
        assert.equal(row.killedByProvider,true);
        // Prefetch can repair inherited gaps in parallel with new deletes.
        // No acknowledged delete is available for a replacement POST yet.
        assert.equal(row.deleted,width);
        assert.equal(row.missing,row.inheritedGone+width-(row.operations.upload??0));
        assert.equal(row.downloaded+row.missing,spec.count);
        assert.equal(row.gone,row.missing);
      } else {
        assert(stats && trace,`missing observer data: ${log.slice(-220)}`);
        Object.assign(row,JSON.parse(stats),JSON.parse(trace));
        if(spec.sample) {
          Object.assign(row,JSON.parse(descriptors));
          assert(row.samples>1 && row.sampledProcessFDs>=row.peakOpenFiles);
          if(spec.constrained) assert(row.sampledProcessFDs<=64);
        }
        assert.equal(row.openAtExit,0);
        if (build!=='stable') {
          assert(row.peakOpenFiles<=8 && row.peak<=96 && row.peakUpload<=(spec.large?8:96));
          if(stress!=='late-digest') assert(row.peakExposed<=ceiling && row.peakGone<=row.inheritedGone+ceiling,JSON.stringify(row));
        }
        if(spec.ordered) assert(row.peakActive<=1);
      }
      if(stress==='kill-wave' || stress==='reject-wave' || stress==='delayed-429' || stress==='late-digest' || spec.invalid || spec.immutableFlag) {
        assert.notEqual(code,0,JSON.stringify(row));assert.equal(text,'');
        if(stress!=='late-digest') assert.equal(row.publications,0);
        if(stress==='reject-wave') {
          assert.match(log,/rejected cohort|503/);
          assert(row.missing>0 && row.missing===row.deleted && row.deleted===row.refused);
        }
        if(stress==='delayed-429') {
          assert.match(log,/throttled fixture|429/);
          assert.equal(row.missing,1);
          if (['early','finish','adaptive'].includes(policy)) assert.equal(row.afterHeader,0);
        }
        if(spec.invalid) {
          assert.match(log,/invalid experimental width/);
          assert.equal(row.requests,0);
        }
        if(spec.immutableFlag) assert.match(log,/immutable/i);
        if(stress==='late-digest') {
          assert.match(log,/SHA-256 mismatch/);assert.equal(row.corrupt,spec.count);assert.equal(row.missing,0);
        }
        if(spec.invalid || spec.immutableFlag) assert.equal(row.deleted,0);
      } else {
        assert.equal(code,0,`${JSON.stringify(spec)} ${log.slice(-250)}`);
        assert.equal(row.missing+row.gone+row.corrupt,0);
        assert.equal(row.downloaded,inputs.size);
      }
      // Do not let console's ignored filesystem errors drop completed runs.
      const record=Buffer.from(JSON.stringify(row)+'\n');
      assert.equal(writeSync(1,record),record.length,'partial observation');
    }
  } finally {api?.close();await rm(dir,{recursive:true,force:true});}
}
const cases=[];
const add=(name,spec,variants)=>cases.push([name,spec,variants]);
let repeats=1;
if(suite==='frontier') {
  repeats=5;
  add('published',{ms:45},[...grid,...specials]);
  add('draft',{ms:45,draft:true,keepDraft:true},[...grid,...specials.filter(s=>s.policy==='state')]);
  add('small',{count:12},grid);
  add('hundreds',{count:320},grid);
  add('mixed',{count:120,kind:'mixed'},grid);
  add('latency-step',{count:72,stress:'slowdown'},[...grid,...specials]);
  for(const percent of [0,25,50,75,100]) add(`reuse-${percent}`,{count:100,percent},[baseline,current,...[8,24].map(width=>({build:'prototype',policy:'digest',width,reuse:true}))]);
} else if(suite==='failure') {
  for(const stress of ['reject-wave','kill-wave','delayed-429']) {
    const variants=stress==='kill-wave'?grid:[...grid,...specials];
    add(stress,{stress,repeat:true},variants);
    add('draft-'+stress,{stress,draft:true,keepDraft:true,repeat:true},[current,{policy:'state',build:'prototype',width:32}]);
  }
  for(const draft of [false,true]) add(draft?'bad-draft':'bad-published',{count:24,draft,stress:'late-digest'},[current,...fixed]);
  add('immutable',{immutableFlag:true,count:12},[current,...fixed]);
  add('limit',{constrained:true},[current,...fixed]);
  add('large',{count:12,large:true},[current,...fixed]);
  add('ordered',{count:12,ordered:true},[current,...fixed]);
  const reuse=[{build:'prototype',policy:'digest',width:8,reuse:true}];
  add('no-digest',{count:12,noDigest:true,percent:100},reuse);
  add('skip-precedence',{count:12,skip:true,percent:100},reuse);
  add('reuse-stream',{count:12,large:true,percent:100},reuse);
  add('invalid',{count:2,invalid:true},[0,65,-1,1.1].map(width=>({width,build:'prototype',policy:'fixed'})));
} else if(suite==='descriptors') {
  add('repeat-interrupt',{stress:'kill-wave',interruptions:3},[current,fixed[1]]);
  for(const constrained of [false,true]) {
    add(constrained?'fd64':'fd',{sample:true,constrained,ms:35},[current,...fixed]);
  }
} else if(suite==='smoke') {
  for(const s of [null,'delayed-429','kill-wave','late-digest','reject-wave']) add(`control-${s}`,{stress:s,repeat:!!s},[current,fixed[0],fixed.at(-1)]);
} else throw new Error('expected smoke, frontier or failure');
// Resume only an exact, contiguous prefix of completed trials after a host
// interruption. Never select individual pairs or overwrite prior observations.
const prefix = [];
if (process.env.FRONTIER_PREFIX) {
  assert.equal(suite,'frontier');
  const prior = await readFile(process.env.FRONTIER_PREFIX,'utf8');
  assert(prior.endsWith('\n'));
  for (const line of prior.trimEnd().split('\n')) prefix.push(JSON.parse(line));
}
let position=0;
for(let round=0;round<repeats;round++)for(const [name,spec,variants] of cases) {
  const offset=(round*7)%variants.length;
  for (const trial of [...variants.slice(offset),...variants.slice(0,offset)]) {
    const previous=prefix[position++];
    if(previous) {
      for(const [key,value] of Object.entries({name,...spec,...trial,round:round+1,code:0,bundle:hashes[trial.build]})) {
        assert.equal(previous[key],value,`mismatched prefix at ${position}: ${key}`);
      }
    } else await run({name,...spec,...trial},round+1);
  }
}
assert(position>=prefix.length);
