// Vérifie sur le VRAI flux que les identifiants GTFS-RT correspondent aux trains du GTFS.
// Usage : node scripts/check-realtime.mjs   (nécessite Internet)
import fs from 'node:fs';
import { decodeTripUpdates, trainNo } from '../netlify/lib/gtfsrt.mjs';
const res = await fetch('https://proxy.transport.data.gouv.fr/resource/sncf-gtfs-rt-trip-updates'); if (!res.ok) throw Error('HTTP ' + res.status);
const dec = decodeTripUpdates(new Uint8Array(await res.arrayBuffer()));
let strict = 0, inGtfs = 0, cancelled = 0, withDate = 0, uicOk = 0, stopsTot = 0; const bad = [], cache = {};
for (const u of dec.updates) { const no = trainNo(u.tripId); if (u.cancelled) cancelled++; if (u.startDate) withDate++;
  for (const s of u.stops) { stopsTot++; if (/\d{8}$/.test(s.stopId || '')) uicOk++; }
  if (!no) { if (bad.length < 5) bad.push(u.tripId); continue; } strict++;
  const k = no.slice(-2).padStart(2, '0'); cache[k] ??= JSON.parse(fs.readFileSync(`public/data/tr/${k}.json`, 'utf8')); if (cache[k][no]) inGtfs++; else if (bad.length < 5) bad.push('absent du GTFS : ' + u.tripId); }
const n = dec.updates.length, pc = x => (100 * x / (n || 1)).toFixed(1) + ' %';
console.log({ flux: new Date(dec.timestamp * 1000).toISOString(), mises_a_jour: n, motif_strict: pc(strict), numero_present_dans_gtfs: pc(inGtfs), avec_start_date: pc(withDate), annulations: cancelled, arrets_avec_uic: `${uicOk}/${stopsTot}` });
if (bad.length) console.log('Exemples non rapprochés :', bad);
