import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { generateVAPIDKeys } from 'web-push';
import { get, put, BlobPreconditionFailedError } from '@vercel/blob';

export const hosted = Boolean(process.env.VERCEL);
const dir = process.env.DATA_DIR || path.resolve('data');
const file = path.join(dir, 'notify.json');
const blob = 'notify/state.json';
function initial() {
  if (hosted && !process.env.ADMIN_SECRET) throw Error('Configure ADMIN_SECRET.');
  return { keys: generateVAPIDKeys(), admin: hosted ? undefined : randomBytes(32).toString('hex'), devices: [], jobs: [], last: null };
}
function localSave(state) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 });
  renameSync(file + '.tmp', file);
}
async function snapshot() {
  if (!hosted) {
    if (!existsSync(file)) localSave(initial());
    return { state: JSON.parse(readFileSync(file, 'utf8')) };
  }
  const result = await get(blob, { access: 'private', useCache: false });
  if (result) return { state: await new Response(result.stream).json(), etag: result.blob.etag };
  const state = initial();
  try {
    const created = await put(blob, JSON.stringify(state), { access: 'private', allowOverwrite: false });
    return { state, etag: created.etag };
  } catch (err) {
    const concurrent = await get(blob, { access: 'private', useCache: false });
    if (!concurrent) throw err;
    return { state: await new Response(concurrent.stream).json(), etag: concurrent.blob.etag };
  }
}
export async function read() { return (await snapshot()).state; }
export async function update(change) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const { state, etag } = hosted ? await snapshot() : { state: JSON.parse(readFileSync(file, 'utf8')) };
    const value = change(state);
    if (!hosted) { localSave(state); return value; }
    try {
      await put(blob, JSON.stringify(state), { access: 'private', allowOverwrite: true, ifMatch: etag });
      return value;
    } catch (err) { if (!(err instanceof BlobPreconditionFailedError)) throw err; }
  }
  throw Error('Estado ocupado. Tente novamente.');
}
