// Shared by local contract drivers: verify the exact committed bundle, then run
// it against a loopback server with a synthetic token. This is not a sandbox.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';

export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export async function load(checkout, sha) {
  assert.ok(isAbsolute(checkout) && /^[0-9a-f]{40}$/.test(sha), 'expected an absolute checkout and a full commit SHA');
  assert.equal(process.versions.node.split('.')[0], '24', 'use the action runtime: Node 24');
  const git = (...args) => execFileSync('git', ['--no-replace-objects', '-C', checkout, ...args],
    { encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot } }).trim();
  assert.equal(git('rev-parse', 'HEAD'), sha);
  async function committed(path) {
    const bytes = await readFile(join(checkout, path));
    const blob = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    assert.equal(blob, git('rev-parse', `${sha}:${path}`), `checkout differs: ${path}`);
    return bytes;
  }
  const manifest = await committed('action.yml');
  assert.match(manifest.toString(),
    /^runs:\s*\n\s+using:\s*['"]?node24['"]?\s*\n\s+main:\s*['"]?dist\/index\.js['"]?\s*$/m);
  const bundle = await committed('dist/index.js');
  // v3.2.0 documents that it rejects unsupported values. Earlier versions treat them as false.
  const strict = manifest.includes('Must be true or false.');
  return { bundle, digest: sha256(bundle), manifestDigest: sha256(manifest), strict };
}

export async function invoke(dir, bundlePath, { origin, repo, tag, inputs }) {
  const token = `synthetic-${randomUUID()}`;
  const output = join(dir, '.github-output');
  await writeFile(output, '');
  const child = spawn(process.execPath, [bundlePath], {
    cwd: dir, timeout: 30000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe'], env: {
      SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, HOME: dir, USERPROFILE: dir,
      GITHUB_WORKSPACE: dir, GITHUB_OUTPUT: output, GITHUB_SERVER_URL: origin, GITHUB_API_URL: origin,
      GITHUB_GRAPHQL_URL: `${origin}/graphql`, GITHUB_REPOSITORY: repo, GITHUB_REF: `refs/tags/${tag}`,
      INPUT_TOKEN: token, INPUT_OVERWRITE_FILES: 'true', ...inputs,
    },
  });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', part => { log += part; });
  const [code, signal] = await once(child, 'close');
  const text = await readFile(output, 'utf8');
  assert.equal(signal, null, 'bundle terminated');
  assert.ok(!log.includes(token) && !text.includes(token), 'credential appeared in action output');
  const annotations = kind => [...log.matchAll(new RegExp(`^::${kind}(?: [^:]*)?::(.*)$`, 'gm'))].map(m => m[1]);
  const outputs = Object.fromEntries([...text.matchAll(/^(\w+)<<([^\r\n]+)\r?\n([\s\S]*?)\r?\n\2\r?$/gm)]
    .map(([, key, , value]) => [key, value]));
  return { code, log, outputs, errors: annotations('error'), warnings: annotations('warning') };
}
