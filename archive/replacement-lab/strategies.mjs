// Laboratory module only. The controlled build resolves these imports against
// the pinned action checkout. Never use these counterfactuals for publishing.
import {basename} from 'node:path';
import {hash, randomUUID} from 'node:crypto';
import {upload as normal, listReleaseAssets} from './assets';
import {prepareFile, sendFile, mimeOrDefault, checkDigest} from './upload-transport';
export {listReleaseAssets};

const mode = process.env.LAB_STRATEGY;
const origin = process.env.GITHUB_API_URL;
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || process.env.INPUT_TOKEN !== 'fixture-only') {
  throw new Error('Loopback fixtures only');
}
const temporary = `lab-${randomUUID()}-`;
let failed, active = 0, capacity = mode === 'adaptive' ? 4 : 8;
const waiting = [];
function admit() {
  while (waiting.length && (failed || active < capacity)) {
    if (!failed) active++;
    waiting.shift()();
  }
}
async function windowed(work) {
  await new Promise(resolve => { waiting.push(resolve); admit(); });
  if (failed) throw failed;
  const start = performance.now();
  try {
    const value = await work();
    if (mode === 'adaptive' && performance.now() - start >= 5) capacity = Math.min(8, capacity + 1);
    return value;
  } catch (err) {
    failed ??= err;
    throw err;
  } finally {
    active--;
    admit();
  }
}

export async function upload(config, api, url, path, existing, releaseId, receipts, read) {
  if (!url.startsWith(origin + '/') || config.github_repository !== 'fixture/study') throw new Error('wrong fixture');
  const name = basename(path);
  const old = existing.find(a => a.name === name);
  // A new process cannot recognize an orphan by name as owned. Stop, never
  // scavenge or claim ownership of a previously interrupted transaction.
  if (existing.some(a => a.name.startsWith('lab-'))) throw new Error('inspect temporary assets before rerun');
  if (!old || config.input_overwrite_files === false) return normal(config, api, url, path, existing, releaseId, receipts, read);
  if (!Number.isSafeInteger(old.id) || old.id <= 0) throw new Error('invalid old ID');
  const coords = {owner:'fixture', repo:'study'};
  const remove = asset_id => api.deleteReleaseAsset({...coords, release_id:releaseId, asset_id});
  const rename = async (id, to, digest) => {
    const {data} = await api.updateReleaseAsset({...coords, asset_id:id, name:to, label:''});
    if (data.id !== id || data.name !== to || checkDigest(data,digest) !== 'verified') throw new Error('unverified rename');
    return data;
  };
  const backup = temporary + 'old-' + old.id;
  const staged = temporary + 'new-' + old.id;
  let source;
  try {
    source = await prepareFile(path, name, undefined, remove, read);
    if (failed) throw failed;
    const post = async (to) => {
      const target = new URL(url);
      target.searchParams.set('name', to);
      const file = source;
      source = undefined; // sendFile takes ownership, including failures
      const {response,digest} = await sendFile(api,config.github_token,target,to,mimeOrDefault(path),file);
      const receipt = response.data;
      if (response.status !== 201 || !Number.isSafeInteger(receipt.id) || receipt.id <= 0 || receipt.id === old.id ||
          receipt.name !== to || checkDigest(receipt,digest) !== 'verified') throw new Error('unverified POST');
      receipts.digests.set(receipt.id, digest);
      return receipt;
    };
    if (mode === 'skip' && Buffer.isBuffer(source) && old.digest === `sha256:${hash('sha256',source)}`) {
      return old; // Deliberate negative control: not valid overwrite semantics.
    }
    if (mode === 'stage') {
      const item = await post(staged);
      return await windowed(async () => {
        await remove(old.id);
        return rename(item.id, name, item.digest);
      });
    }
    if (mode === 'backup' || mode === 'swap' || mode === 'restore') {
      const item = mode === 'swap' ? await post(staged) : undefined;
      if (failed || !old.digest) throw new Error('missing recovery evidence');
      await rename(old.id, backup, old.digest);
      // On ambiguity retain both IDs for inspection. A blind rename back can
      // overwrite an accepted POST, or race a publisher after cancellation.
      let uploaded;
      try {
        uploaded = item ? await rename(item.id, name, item.digest) : await post(name);
      } catch (error) {
        // Test an in-process compensation only for a definitive validation
        // rejection. A crash or a lost response has no such authorization.
        if (mode === 'restore' && error.status === 422) {
          const now = await api.listReleaseAssets({...coords,release_id:releaseId});
          const parked = now.find(a => a.id === old.id && a.name === backup);
          if (parked && parked.digest === old.digest && !now.some(a => a.name === name)) {
            await rename(old.id,name,old.digest);
          }
        }
        throw error;
      }
      await remove(old.id); // canonical ID and content now confirmed
      return uploaded;
    }
    if (!['adaptive','skip'].includes(mode)) throw new Error('unknown trial');
    return await windowed(async () => {
      await remove(old.id);
      return post(name);
    });
  } catch (err) {
    failed ??= err;
    admit();
    throw err;
  } finally {
    if (source?.fh) await source.fh.close();
  }
}
