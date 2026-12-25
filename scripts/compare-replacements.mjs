// Trusted, offline checkouts only. Compare changed and mixed replacements with the version in released.json.
// node scripts/compare-replacements.mjs STABLE CANDIDATE CANDIDATE_SHA > observations.jsonl
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {writeSync} from 'node:fs';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import released from './released.json' with {type: 'json'};
import {provider, tag} from './replacement-provider.mjs';

assert.equal(process.versions.node.split('.')[0],'24');
assert.equal(process.argv.length,5,'expected STABLE CANDIDATE CANDIDATE_SHA');
const [stable, candidate, candidateSha] = process.argv.slice(2);
const builds = new Map();
async function committed(name, dir, sha) {
  assert.match(sha,/^[0-9a-f]{40}$/);
  const git = (...args) => execFileSync('git',['-C',dir,...args],{encoding:'utf8',env:{PATH:process.env.PATH}}).trim();
  assert.equal(git('rev-parse','HEAD'),sha);
  assert.equal(git('hash-object','--no-filters','action.yml'),git('rev-parse','HEAD:action.yml'));
  assert.equal(git('hash-object','--no-filters','dist/index.js'),git('rev-parse','HEAD:dist/index.js'));
  const file = resolve(dir,'dist/index.js');
  builds.set(name,{file, sha, digest:createHash('sha256').update(await readFile(file)).digest('hex')});
}
await committed('stable',stable,released.sha);
await committed('candidate',candidate,candidateSha);

const sha = data => 'sha256:' + createHash('sha256').update(data).digest('hex');
async function inputs(dir,spec) {
  const data = new Map();
  for (let i=0; i<spec.count; i++) {
    const name = `file-${i}.${i%2 ? 'sha256' : 'json'}`;
    const size = i%2 ? 96 : 2048;
    const bytes = Buffer.alloc(size, i%251);
    bytes.writeUInt32LE(i);
    const file = join(dir,name), prior = join(dir,`original-${i}`);
    await writeFile(file,bytes);
    const entry = {size,sha:sha(bytes),prior};
    bytes[4] ^= 255;
    entry.oldSha = sha(bytes);
    await writeFile(prior,bytes);
    data.set(name,entry);
  }
  return data;
}

async function trial(spec, mode, round) {
  const dir = await mkdtemp(join(tmpdir(),'replacement-'));
  let server;
  try {
    const files = await inputs(dir,spec);
    server = await provider(dir,files,spec);
    const {origin} = server;
    const build = builds.get(mode);
    const output = join(dir,'outputs');
    const attempts = spec.interruptions ?? 0;
    for (let attempt=0; attempt<=attempts; attempt++) {
      const names = [...files.keys()];
      // Start each interrupted rerun on intact names, preserving earlier gaps.
      if (attempts) names.push(...names.splice(0,attempt*24));
      await writeFile(output,'');
      const start = performance.now();
      const child = spawn(process.execPath,['--import',resolve(import.meta.dirname,'resources.mjs'),build.file],{
        cwd:dir,stdio:['ignore','pipe','pipe','pipe'],timeout:60000,killSignal:'SIGKILL',env:{
          HOME:dir,GITHUB_WORKSPACE:dir,GITHUB_OUTPUT:output,GITHUB_TOKEN:'fixture-only',INPUT_TOKEN:'fixture-only',
          GITHUB_API_URL:origin,GITHUB_SERVER_URL:origin,GITHUB_GRAPHQL_URL:origin+'/graphql',GITHUB_REPOSITORY:'fixture/study',
          GITHUB_REF:`refs/tags/${tag}`,INPUT_TAG_NAME:tag,INPUT_FILES:names.join('\n'),
          INPUT_PRESERVE_ORDER:'false',INPUT_OVERWRITE_FILES:'true',INPUT_FAIL_ON_UNMATCHED_FILES:'true',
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
      const state = await server.inspect(outputs, attempt < attempts, false, attempt+1 < attempts);
      const error = log.match(/::error::(.*)/)?.[1];
      const row = {round,mode,sha:build.sha,bundle:build.digest,node:process.version,...spec,
        attempt,rerun:attempt > 0,code,signal,error,wallMs,...state,...(stats && JSON.parse(stats))};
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
        continue;
      }
      assert.equal(code,0,error || log.slice(-300));
      assert.equal(row.openAtExit,0);
      assert.equal(state.downloaded,spec.count);
      assert.equal(state.missing+state.gone+state.temporary+state.unchangedIds,0);
      assert.equal(state.operations.upload,spec.count);
      assert.equal(state.deleted,spec.kind === 'mixed' ? Math.ceil(spec.count/2) : spec.count-state.inheritedGone);
    }
  } finally {
    server?.close();
    await rm(dir,{recursive:true,force:true});
  }
}

const workload = {count:105,ms:8,frontier:true,draft:false};
for (let round=1; round<=5; round++) for (const kind of ['replace','mixed']) {
  for (const mode of round%2 ? ['stable','candidate'] : ['candidate','stable']) await trial({name:kind,kind,...workload},mode,round);
}
for (const interruptions of [1,3]) {
  await trial({name:`interrupt-${interruptions}`,kind:'replace',...workload,stress:'kill-wave',width:8,interruptions},'candidate',1);
}
