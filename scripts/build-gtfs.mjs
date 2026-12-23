// Usage : node scripts/build-gtfs.mjs <dossier_gtfs>   (défaut : ./gtfs)
// Produit public/data/* à partir des fichiers GTFS SNCF. Aucune dépendance.
import { buildServices, dayNum } from './lib/calendar.mjs';
import fs from 'node:fs'; import path from 'node:path'; import readline from 'node:readline';
const src = process.argv[2] || 'gtfs', out = 'public/data';
const csvLine = l => { const r = []; let c = '', q = false;
  for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { r.push(c); c = ''; } else c += ch; }
  r.push(c); return r; };
async function rows(f, cb) {
  const rl = readline.createInterface({ input: fs.createReadStream(path.join(src, f)), crlfDelay: Infinity });
  let h = null;
  for await (const l of rl) { if (!l) continue; const v = csvLine(l);
    if (!h) { h = v.map(x => x.replace(/^\uFEFF/, '')); continue; }
    const o = {}; h.forEach((k, i) => o[k] = v[i]); cb(o); }
}
const has = f => fs.existsSync(path.join(src, f));
const files = ['agency','routes','stops','trips','stop_times','calendar','calendar_dates','feed_info','shapes','transfers'].filter(n => has(n + '.txt'));
console.log('Fichiers GTFS présents :', files.join(', '));
const hm = t => { const [h, m] = t.split(':'); return +h * 60 + +m; };
const feed = {}; await rows('feed_info.txt', r => Object.assign(feed, r));
const d0 = dayNum;
const start = d0(feed.feed_start_date), nDays = d0(feed.feed_end_date) - start + 1;

// Arrêts : StopPoint -> gare (StopArea). Les autocars (« Car ») ne sont pas des gares.
const area = {}, point = {};
await rows('stops.txt', r => {
  if (r.location_type === '1') area[r.stop_id] = { uic: r.stop_id.replace('StopArea:OCE', ''), name: r.stop_name, lat: +r.stop_lat, lon: +r.stop_lon, rail: false };
  else point[r.stop_id] = { parent: r.parent_station, bus: /^StopPoint:OCECar/.test(r.stop_id) };
});
for (const p of Object.values(point)) if (!p.bus && area[p.parent]) area[p.parent].rail = true;

// Lignes ferrées uniquement (2 = train, 0 = tram-train) ; les autocars (3) sont ignorés
const routes = [], rIdx = {}, agencies = {};
await rows('agency.txt', r => agencies[r.agency_id] = r.agency_name);
await rows('routes.txt', r => { if (r.route_type === '3') return;
  rIdx[r.route_id] = routes.length; routes.push([r.route_short_name, r.route_long_name, agencies[r.agency_id] || '', r.route_color || '']); });

// Services : calendar.txt (si présent) + ajouts/suppressions de calendar_dates.txt
const cal = has('calendar.txt') ? [] : null, cdates = [];
if (cal) await rows('calendar.txt', r => cal.push(r));
if (has('calendar_dates.txt')) await rows('calendar_dates.txt', r => cdates.push(r));
const { svc: svcMap, stats: calStats } = buildServices({ calendar: cal, dates: cdates, start: feed.feed_start_date, nDays });
const sList = Object.keys(svcMap), svc = Object.fromEntries(sList.map((id, i) => [id, { i, bits: svcMap[id].bits }]));
const warnings = [];
if (!cal) warnings.push('calendar.txt absent : seuls les jours listés explicitement dans calendar_dates.txt sont considérés comme circulés.');
if (calStats.orphanRemovals) warnings.push(`${calStats.orphanRemovals} suppressions sans calendrier de base : jours non reconstructibles avec certitude.`);
if (!has('shapes.txt')) warnings.push('shapes.txt absent : aucun tracé géographique.');

const trips = {}; let noService = 0;
await rows('trips.txt', r => { const ri = rIdx[r.route_id]; if (ri === undefined) return; if (!svc[r.service_id]) { noService++; return; }
  trips[r.trip_id] = { n: r.trip_headsign, r: ri, s: svc[r.service_id].i }; });

const byStation = {}, byTrain = {}; let cur = null, buf = [];
let coaches = 0;
const flush = () => { if (!buf.length) return; const t = cur;
  if (buf.every(x => point[x.p]?.bus)) { coaches++; buf = []; return; } // service par autocar : pas un train
  const o = area[point[buf[0].p]?.parent], d = area[point[buf.at(-1).p]?.parent];
  for (const x of buf) { const a = area[point[x.p]?.parent]; if (!a) continue;
    (byStation[a.uic] ??= []).push([t.n, x.dep, x.arr, t.s, t.r, o?.uic ?? '', d?.uic ?? '', x.pk, x.dr]); }
  (byTrain[t.n] ??= []).push([t.s, t.r, buf.map(x => [area[point[x.p]?.parent]?.uic ?? '', x.arr, x.dep])]);
  buf = []; };
await rows('stop_times.txt', r => {
  if (r.trip_id !== cur?.id) { flush(); const t = trips[r.trip_id]; cur = t ? { ...t, id: r.trip_id } : null; }
  if (cur) buf.push({ p: r.stop_id, arr: hm(r.arrival_time), dep: hm(r.departure_time), pk: +r.pickup_type, dr: +r.drop_off_type }); });
flush();

fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out + '/st', { recursive: true }); fs.mkdirSync(out + '/tr');
const w = (f, o) => fs.writeFileSync(path.join(out, f), JSON.stringify(o));
const stations = Object.values(area).filter(a => a.rail && byStation[a.uic]).map(a => [a.uic, a.name, a.lat, a.lon]);
w('stations.json', stations); w('routes.json', routes);
w('services.json', sList.map(id => Buffer.from(svc[id].bits).toString('base64')));
w('meta.json', { files, warnings, calendar: calStats, tripsWithoutService: noService, coachTripsExcluded: coaches, start: feed.feed_start_date, end: feed.feed_end_date, version: feed.feed_version, built: new Date().toISOString() });
for (const [u, p] of Object.entries(byStation)) { p.sort((a, b) => a[1] - b[1]); w(`st/${u}.json`, p); }
const shards = {};
for (const [n, v] of Object.entries(byTrain)) (shards[n.slice(-2).padStart(2, '0')] ??= {})[n] = v;
for (const [k, o] of Object.entries(shards)) w(`tr/${k}.json`, o);
console.log(warnings.join('\n'), `\n${coaches} trajets 100 % autocar exclus, ${noService} circulations sans service`);
console.log(`${stations.length} gares, ${sList.length} services, ${routes.length} lignes, ${Object.keys(trips).length - coaches} circulations ferroviaires`);
