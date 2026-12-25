// Local only. Build the experiments in an empty directory, never over dist/.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join, resolve} from 'node:path';

const [source, destination] = process.argv.slice(2).map(p => resolve(p));
const git = (...args) => execFileSync('git', ['-C', source, ...args], {encoding:'utf8'}).trim();
assert.equal(git('rev-parse','HEAD'), 'aa29aa0c8101f78575350c106ba845ed032368cc');
assert.equal(git('status','--porcelain','--','src','package.json','package-lock.json','scripts/build.mjs'), '');
const require = createRequire(join(source,'package.json'));
const {build} = require('esbuild');
const {types} = require('mime-types');
mkdirSync(destination);
for (const trial of [false, true]) {
  const file = join(destination, trial ? 'experimental.cjs' : 'control.cjs');
  await build({absWorkingDir: source, entryPoints:['src/main.ts'], bundle:true, platform:'node', format:'cjs', target:'node24',
    minify:true, outfile:file, plugins:[{name:'lab', setup(builder) {
      builder.onResolve({filter:/^mime-types$/}, ({importer}) => {
        if (importer === join(source,'src/upload-transport.ts')) return {path:'types',namespace:'mime'};
      });
      builder.onLoad({filter:/.*/, namespace:'mime'}, () => ({contents:JSON.stringify({types}),loader:'json'}));
      if (trial) {
        builder.onResolve({filter:/^\.\/assets$/}, ({importer}) => {
          if (importer === join(source,'src/run.ts')) return {path:'choices',namespace:'lab'};
        });
        builder.onLoad({filter:/.*/,namespace:'lab'}, () => ({loader:'js', resolveDir:join(source,'src'),
          contents:readFileSync(join(import.meta.dirname,'strategies.mjs'),'utf8')}));
      }
    }}]});
  const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (!trial) assert.equal(sha256, 'cedfe7bf540916fdcabb823cdf757dc8b4eef3e343f03d6e5bda7d16f277699a');
  console.log(file,sha256);
}
