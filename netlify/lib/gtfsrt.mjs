// Décodeur Protobuf minimal pour GTFS-RT TripUpdates (aucune dépendance).
function reader(buf) {
  let p = 0;
  const varint = () => { let r = 0n, s = 0n, b; do { b = buf[p++]; r |= BigInt(b & 127) << s; s += 7n; } while (b & 128);
    return r; };
  const fields = [];
  while (p < buf.length) { const k = Number(varint()), f = k >> 3, w = k & 7;
    if (w === 0) fields.push([f, varint()]);
    else if (w === 2) { const n = Number(varint()); fields.push([f, buf.subarray(p, p + n)]); p += n; }
    else if (w === 1) { fields.push([f, buf.subarray(p, p + 8)]); p += 8; }
    else if (w === 5) { fields.push([f, buf.subarray(p, p + 4)]); p += 4; }
    else throw new Error('wire type inconnu'); }
  return fields;
}
const i32 = v => Number(BigInt.asIntN(32, v)), i64 = v => Number(BigInt.asIntN(64, v));
const str = b => Buffer.from(b).toString('utf8');
const ev = b => { const o = {}; for (const [f, v] of reader(b)) { if (f === 1) o.delay = i32(v); if (f === 2) o.time = i64(v); } return o; };

export function decodeTripUpdates(bytes) {
  const buf = Buffer.from(bytes), out = { timestamp: null, updates: [] };
  for (const [f, v] of reader(buf)) {
    if (f === 1) for (const [g, x] of reader(v)) { if (g === 3) out.timestamp = i64(x); }
    if (f !== 2) continue;
    for (const [g, tu] of reader(v)) { if (g !== 3) continue;
      const u = { tripId: '', startDate: null, cancelled: false, added: false, stops: [], timestamp: null };
      for (const [h, x] of reader(tu)) {
        if (h === 1) for (const [a, y] of reader(x)) { if (a === 1) u.tripId = str(y); if (a === 3) u.startDate = str(y); if (a === 4 && Number(y) === 3) u.cancelled = true; if (a === 4 && Number(y) === 1) u.added = true; }
        if (h === 2) { const s = {}; for (const [a, y] of reader(x)) {
            if (a === 2) s.arr = ev(y); if (a === 3) s.dep = ev(y); if (a === 4) s.stopId = str(y); if (a === 5) s.skipped = Number(y) === 1; }
          u.stops.push(s); }
        if (h === 4) u.timestamp = i64(x); }
      out.updates.push(u); } }
  return out;
}
// Numéro de train depuis un trip_id « OCESN862526F1187_F:... » : motif strict, sinon null (aucune devinette).
export const trainNo = id => (/^OCE[A-Z]{2}(\d+)[FR]\d+_[FR]:/.exec(id) || [])[1] || null;
// Résultat : { "numéro|uic": [entrées], "numéro|*": [annulations de train] }. Les ambiguïtés sont tranchées côté affichage.
export function summarize(dec, uics) {
  const res = {}, push = (k, v) => (res[k] ??= []).push(v);
  for (const u of dec.updates) { const no = trainNo(u.tripId); if (!no || u.added) continue; const ts = u.timestamp || dec.timestamp;
    if (u.cancelled) { push(`${no}|*`, { tripCancelled: true, startDate: u.startDate, ts }); continue; }
    for (const s of u.stops) { const uic = (/(\d{8})$/.exec(s.stopId || '') || [])[1]; if (!uic || !uics.includes(uic)) continue;
      const e = s.dep ?? s.arr; push(`${no}|${uic}`, { startDate: u.startDate, skipped: !!s.skipped, delay: e?.delay ?? null, time: e?.time ?? null, ts }); } }
  return res;
}
