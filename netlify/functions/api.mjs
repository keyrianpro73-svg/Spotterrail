import { getStore } from '@netlify/blobs';
import { argon2id, argon2Verify } from 'hash-wasm';
import { randomBytes } from 'node:crypto';
import { createHandler } from '../lib/handler.mjs';
const s = getStore({ name: 'spotterrail', consistency: 'strong' });
const store = {
  get: k => s.get(k, { type: 'json' }), set: (k, v) => s.setJSON(k, v), del: k => s.delete(k),
  list: async p => (await s.list({ prefix: p })).blobs.map(b => b.key),
  setIfNew: async (k, v) => (await s.setJSON(k, v, { onlyIfNew: true })).modified,
};
const DUMMY = await argon2id({ password: 'x', salt: randomBytes(16), parallelism: 1, iterations: 3, memorySize: 19456, hashLength: 32, outputType: 'encoded' });
const hasher = {
  hash: password => argon2id({ password, salt: randomBytes(16), parallelism: 1, iterations: 3, memorySize: 19456, hashLength: 32, outputType: 'encoded' }),
  verify: async (password, hash) => { try { return await argon2Verify({ password, hash: hash || DUMMY }) && !!hash; } catch { return false; } },
};
export default createHandler({ store, hasher });
export const config = { path: '/api/*' };
