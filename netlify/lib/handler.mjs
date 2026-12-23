import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { decodeTripUpdates, summarize } from './gtfsrt.mjs';
const RT_URL = 'https://proxy.transport.data.gouv.fr/resource/sncf-gtfs-rt-trip-updates';
const TTL = 30 * 864e5, sha = s => createHash('sha256').update(s).digest('hex');
const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
const err = (m, s = 400) => json({ error: m }, s);
const cookie = (v, age) => `sr_token=${v}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${age}`;
const clean = (s, n) => typeof s === 'string' ? s.trim().slice(0, n) : '';

function cleanSession(b) {
  const name = clean(b.name, 80), re = (r, v) => typeof v === 'string' && r.test(v);
  if (!name || !re(/^\d{4}-\d\d-\d\d$/, b.date) || !re(/^\d\d:\d\d$/, b.from) || !re(/^\d\d:\d\d$/, b.to)) return null;
  if (!Array.isArray(b.stations) || b.stations.length > 20 || !Array.isArray(b.trains) || b.trains.length > 500) return null;
  return { name, date: b.date, from: b.from, to: b.to, stations: b.stations.map(s => clean(s, 80)),
    trains: b.trains.map(t => ({ id: clean(t.id, 60), no: clean(t.no, 12), st: clean(t.st, 12), t: Number(t.t) | 0, o: clean(t.o, 12), d: clean(t.d, 12),
      ns: t.ns ? 1 : 0, sd: /^\d{8}$/.test(t.sd) ? t.sd : '', route: Array.isArray(t.route) ? t.route.slice(0, 4).map(x => clean(x, 80)) : [] })) };
}

export function createHandler({ store, hasher, fetchRT = u => fetch(u) }) {
  const auth = async req => { const m = /(?:^|;\s*)sr_token=([A-Za-z0-9_-]{20,})/.exec(req.headers.get('cookie') || ''); if (!m) return null;
    const t = await store.get('tok/' + sha(m[1])); if (!t || t.exp < Date.now()) return null;
    const u = await store.get('uid/' + t.uid); return u ? { ...u, token: m[1] } : null; };
  return async function handle(req) {
    const url = new URL(req.url), path = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean), m = req.method;
    if (m !== 'GET') { const o = req.headers.get('origin'); if (o && new URL(o).host !== url.host) return err('Origine refusée', 403); }
    let body = {}; if (m === 'POST') { const raw = await req.text(); if (raw.length > 300000) return err('Requête trop volumineuse', 413);
      try { body = raw ? JSON.parse(raw) : {}; } catch { return err('JSON invalide'); } }
    const r = path[0];
    if (r === 'register' && m === 'POST') {
      const pseudo = clean(body.pseudo, 24), pw = typeof body.password === 'string' ? body.password : '';
      if (!/^[\w.-]{3,24}$/.test(pseudo)) return err('Pseudo : 3 à 24 caractères (lettres, chiffres, _ . -).');
      if (pw.length < 10 || pw.length > 200) return err('Mot de passe : au moins 10 caractères.');
      const user = { id: randomUUID(), pseudo, hash: await hasher.hash(pw), createdAt: new Date().toISOString() };
      if (!await store.setIfNew('user/' + pseudo.toLowerCase(), { id: user.id })) return err('Ce pseudo est déjà pris.', 409);
      await store.set('uid/' + user.id, user);
      return startSession(user, 201); }
    if (r === 'login' && m === 'POST') {
      const key = clean(body.pseudo, 24).toLowerCase(), rl = await store.get('rl/' + key);
      if (rl?.until > Date.now()) return err('Trop de tentatives : réessayez dans quelques minutes.', 429);
      const ref = await store.get('user/' + key), u = ref && await store.get('uid/' + ref.id);
      const ok = await hasher.verify(typeof body.password === 'string' ? body.password : '', u?.hash);
      if (!u || !ok) { const n = (rl?.n || 0) + 1; await store.set('rl/' + key, { n, until: n >= 8 ? Date.now() + 15 * 60e3 : 0 }); return err('Pseudo ou mot de passe incorrect.', 401); }
      if (rl) await store.del('rl/' + key);
      return startSession(u, 200); }
    if (r === 'realtime' && m === 'GET') {
      const uics = (url.searchParams.get('stops') || '').split(',').filter(s => /^\d{8}$/.test(s)).slice(0, 60); if (!uics.length) return err('stops requis');
      try { const res = await fetchRT(RT_URL); if (!res.ok) throw 0; const dec = decodeTripUpdates(new Uint8Array(await res.arrayBuffer()));
        return json({ source: 'GTFS-RT Trip Updates', feedTimestamp: dec.timestamp, trains: summarize(dec, uics) }); }
      catch { return err('Flux temps réel indisponible.', 502); } }
    const me = await auth(req);
    if (r === 'me' && m === 'GET') return json({ user: me && { id: me.id, pseudo: me.pseudo, createdAt: me.createdAt } });
    if (r === 'logout' && m === 'POST') { if (me) await store.del('tok/' + sha(me.token)); return json({ ok: true }, 200, { 'set-cookie': cookie('', 0) }); }
    if (r === 'sessions') {
      if (!me) return err('Connexion requise.', 401);
      const key = id => `ses/${me.id}/${id}`; // la clé contient l'identifiant du propriétaire : aucun accès croisé possible
      if (!path[1] && m === 'GET') { const out = []; for (const k of await store.list(`ses/${me.id}/`)) { const s = await store.get(k);
          if (s) out.push({ id: s.id, name: s.name, date: s.date, from: s.from, to: s.to, stations: s.stations, count: s.trains.length, createdAt: s.createdAt }); }
        return json({ sessions: out.sort((a, b) => b.createdAt.localeCompare(a.createdAt)) }); }
      if (!path[1] && m === 'POST') { const c = cleanSession(body); if (!c) return err('Séance invalide.');
        const s = { ...c, id: randomUUID(), ownerId: me.id, createdAt: new Date().toISOString() }; await store.set(key(s.id), s); return json({ session: s }, 201); }
      if (path[1] && /^[0-9a-f-]{36}$/.test(path[1])) { const s = await store.get(key(path[1])); if (!s) return err('Séance introuvable.', 404);
        if (m === 'GET') return json({ session: s }); if (m === 'DELETE') { await store.del(key(path[1])); return json({ ok: true }); } }
    }
    return err('Route inconnue.', 404);
  };
  async function startSession(user, status) {
    const token = randomBytes(32).toString('base64url'); await store.set('tok/' + sha(token), { uid: user.id, exp: Date.now() + TTL });
    return json({ user: { id: user.id, pseudo: user.pseudo, createdAt: user.createdAt } }, status, { 'set-cookie': cookie(token, TTL / 1000) }); }
}
