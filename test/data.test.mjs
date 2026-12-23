import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
import { isActive, dayNum } from '../scripts/lib/calendar.mjs';
const J = f => JSON.parse(fs.readFileSync('public/data/' + f)), meta = J('meta.json'), stations = J('stations.json'), routes = J('routes.json');
const bits = J('services.json').map(b => Uint8Array.from(Buffer.from(b, 'base64')));
const ctx = vm.createContext({ Intl, Date }); vm.runInContext(fs.readFileSync('public/rt-match.js', 'utf8') + ';this.wp=windowPassages', ctx);
const active = (s, date, off) => isActive(bits[s], Math.round((Date.parse(date) - Date.UTC(2026, 11, 5)) / 864e5) + off);
const iso = d => d.toISOString().slice(0, 10), q = (u, d, a, b) => ctx.wp(J(`st/${u}.json`), u, d, a, b, active, routes, iso);
// gares : aucune gare « autocar seul », identifiants uniques, recherche sans accent possible
assert.equal(new Set(stations.map(s => s[0])).size, stations.length);
assert.ok(fs.readdirSync('public/data/st').length === stations.length, 'un fichier par gare ferroviaire exactement');
assert.ok(meta.coachTripsExcluded > 0 && meta.calendar.hasCalendarTxt === false);
// chronologie + validité : tout passage retourné est vérifiable dans le calendrier, dans la plage demandée
for (const u of ['87686006', '87271007', '87212027']) { if (!fs.existsSync(`public/data/st/${u}.json`)) continue;
  const l = q(u, '2026-12-08', 6 * 60, 12 * 60); assert.ok(l.length > 0 || u !== '87686006');
  for (const t of l) assert.ok(t.t >= 360 && t.t <= 720);
  const s = [...l].sort((a, b) => a.t - b.t); assert.deepEqual(s.map(x => x.id), [...new Set(s.map(x => x.id))]); }
// hors période : aucune circulation inventée
assert.equal(q('87686006', '2026-12-01', 0, 1439).length, 0); assert.equal(q('87686006', '2027-06-15', 0, 1439).length, 0);
// après minuit : tout passage « > 24 h » du service de la veille apparaît le lendemain à t-1440, jamais le jour même
const rows = J('st/87686006.json'), late = rows.find(r => r[2] >= 1440 && r[2] < 1700);
if (late) { const day = '2026-12-06'; let found = null;
  for (let i = 0; i < 170 && !found; i++) { const d = iso(new Date(Date.parse(day) + i * 864e5)); if (active(late[3], d, 0)) found = d; }
  assert.ok(found, 'service du passage tardif actif au moins un jour');
  const next = iso(new Date(Date.parse(found) + 864e5)), hit = q('87686006', next, 0, 300).find(t => t.no === late[0] && t.arr + 1440 === late[2]);
  assert.ok(hit, 'passage après minuit retrouvé le lendemain'); assert.equal(hit.t, late[2] - 1440); assert.equal(hit.sd, found.replace(/-/g, '')); }
console.log('données OK');
