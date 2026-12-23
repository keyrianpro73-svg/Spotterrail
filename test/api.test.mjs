import assert from 'node:assert/strict';
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { createHandler } from '../netlify/lib/handler.mjs';
import { decodeTripUpdates, summarize, trainNo } from '../netlify/lib/gtfsrt.mjs';
// --- encodeur protobuf de test
const vi = n => { n = BigInt.asUintN(64, BigInt(n)); const o = []; do { let b = Number(n & 127n); n >>= 7n; if (n) b |= 128; o.push(b); } while (n); return o; };
const ld = (f, b) => [...vi(f << 3 | 2), ...vi(b.length), ...b], vf = (f, n) => [...vi(f << 3), ...vi(n)], s = x => [...Buffer.from(x)];
const tu = ld(3, [...ld(1, s('e1')), ...ld(3, [...ld(1, [...ld(1, s('OCESN862526F1187_F:x')), ...vf(4, 0)]),
  ...ld(2, [...ld(3, [...vf(1, -120), ...vf(2, 1780000000)]), ...ld(4, s('StopPoint:OCETrain TER-87686006'))]), ...vf(4, 1779999000)])]);
const feed = new Uint8Array([...ld(1, [...vf(3, 1779999500)]), ...ld(2, [...ld(1, s('e1')), ...ld(3, [...ld(1, [...ld(1, s('OCESN862526F1187_F:x'))]),
  ...ld(2, [...ld(3, [...vf(1, -120), ...vf(2, 1780000000)]), ...ld(4, s('StopPoint:OCETrain TER-87686006'))]), ...vf(4, 1779999000)])])]);
const dec = decodeTripUpdates(feed);
assert.equal(trainNo('OCESN862526F1187_F:x'), '862526');
assert.deepEqual(summarize(dec, ['87686006'])['862526|87686006'], [{ startDate: null, skipped: false, delay: -120, time: 1780000000, ts: 1779999000 }]);
// --- API avec stockage mémoire
const mem = new Map(), store = { get: async k => mem.get(k) ?? null, set: async (k, v) => void mem.set(k, structuredClone(v)), del: async k => void mem.delete(k),
  list: async p => [...mem.keys()].filter(k => k.startsWith(p)), setIfNew: async (k, v) => mem.has(k) ? false : (mem.set(k, v), true) };
const hasher = { hash: async p => { const sa = randomBytes(8); return sa.toString('hex') + ':' + scryptSync(p, sa, 32).toString('hex'); },
  verify: async (p, h) => { if (!h) return false; const [sa, x] = h.split(':'); return timingSafeEqual(scryptSync(p, Buffer.from(sa, 'hex'), 32), Buffer.from(x, 'hex')); } };
const api = createHandler({ store, hasher, fetchRT: async () => ({ ok: true, arrayBuffer: async () => feed.buffer }) });
const call = async (m, p, body, ck) => { const r = await api(new Request('https://x.test' + p, { method: m, body: body && JSON.stringify(body), headers: { cookie: ck || '', origin: 'https://x.test' } }));
  const c = (r.headers.get('set-cookie') || '').split(';')[0]; return { st: r.status, j: await r.json(), ck: c }; };
const ses = { name: 'Test', date: '2026-12-10', from: '08:00', to: '10:00', stations: ['Lyon'], trains: [{ id: 'a', no: '1', st: '87', t: 480, o: '', d: '', route: ['K1', 'x', 'y', ''] }] };
assert.equal((await call('POST', '/api/register', { pseudo: 'al', password: 'longpassword1' })).st, 400);
assert.equal((await call('POST', '/api/register', { pseudo: 'alice', password: 'court' })).st, 400);
const A = await call('POST', '/api/register', { pseudo: 'alice', password: 'longpassword1' }); assert.equal(A.st, 201);
assert.equal((await call('POST', '/api/register', { pseudo: 'ALICE', password: 'longpassword1' })).st, 409);
assert.ok(![...mem.values()].some(v => JSON.stringify(v).includes('longpassword1')));
for (let i = 0; i < 8; i++) assert.equal((await call('POST', '/api/login', { pseudo: 'alice', password: 'mauvais-mdp-12' })).st, 401);
assert.equal((await call('POST', '/api/login', { pseudo: 'alice', password: 'longpassword1' })).st, 429); // verrouillage après 8 échecs
mem.delete('rl/alice');
const B = await call('POST', '/api/register', { pseudo: 'bob', password: 'longpassword2' });
assert.equal((await call('GET', '/api/sessions')).st, 401);
const c = await call('POST', '/api/sessions', ses, A.ck); assert.equal(c.st, 201); const id = c.j.session.id;
assert.equal((await call('GET', '/api/sessions', null, A.ck)).j.sessions[0].count, 1);
assert.equal((await call('GET', '/api/sessions/' + id, null, B.ck)).st, 404);   // Bob ne voit pas la séance d'Alice
assert.equal((await call('DELETE', '/api/sessions/' + id, null, B.ck)).st, 404);
assert.equal((await call('GET', '/api/sessions/' + id, null, A.ck)).st, 200);
assert.equal((await call('POST', '/api/sessions', { ...ses, date: 'x' }, A.ck)).st, 400);
const L = await call('POST', '/api/login', { pseudo: 'Alice', password: 'longpassword1' }); assert.equal(L.st, 200);
assert.equal((await call('GET', '/api/me', null, L.ck)).j.user.pseudo, 'alice');
assert.equal((await call('DELETE', '/api/sessions/' + id, null, A.ck)).st, 200);
await call('POST', '/api/logout', {}, A.ck); assert.equal((await call('GET', '/api/me', null, A.ck)).j.user, null);
const rt = await call('GET', '/api/realtime?stops=87686006'); assert.equal(rt.j.trains['862526|87686006'][0].delay, -120);
const cross = await api(new Request('https://x.test/api/sessions', { method: 'POST', body: '{}', headers: { origin: 'https://evil.test', cookie: A.ck } })); assert.equal(cross.status, 403);
console.log('tous les tests passent');
