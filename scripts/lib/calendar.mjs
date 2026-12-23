// Construction des jours de circulation (GTFS : calendar.txt + calendar_dates.txt).
// Règle GTFS : jours de base = calendar.txt (jours de semaine entre start_date et end_date),
// puis calendar_dates : exception_type 1 = ajout, 2 = suppression. Sans calendar.txt,
// calendar_dates.txt seul définit un service valide (ajouts explicites uniquement).
export const dayNum = s => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)) / 864e5;
const DOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export function buildServices({ calendar = null, dates = [], start, nDays }) {
  const bytes = Math.ceil(nDays / 8), s0 = dayNum(start), svc = {};
  const stats = { hasCalendarTxt: !!calendar, adds: 0, removals: 0, orphanRemovals: 0, outOfRange: 0 };
  const get = id => svc[id] ??= { base: false, bits: new Uint8Array(bytes) };
  const set = (b, d, v) => { if (v) b[d >> 3] |= 1 << (d & 7); else b[d >> 3] &= ~(1 << (d & 7)); };
  for (const c of calendar || []) { const e = get(c.service_id); e.base = true;
    const a = Math.max(dayNum(c.start_date), s0), z = Math.min(dayNum(c.end_date), s0 + nDays - 1);
    for (let d = a; d <= z; d++) if (c[DOW[new Date(d * 864e5).getUTCDay()]] === '1') set(e.bits, d - s0, 1); }
  for (const r of dates) { const d = dayNum(r.date) - s0, e = get(r.service_id);
    if (d < 0 || d >= nDays) { stats.outOfRange++; continue; }
    if (r.exception_type === '1') { set(e.bits, d, 1); stats.adds++; }
    else if (r.exception_type === '2') { stats.removals++; if (!e.base) stats.orphanRemovals++; set(e.bits, d, 0); } }
  return { svc, stats };
}
export const isActive = (bits, dayOffset) => dayOffset >= 0 && dayOffset < bits.length * 8 && ((bits[dayOffset >> 3] >> (dayOffset & 7)) & 1) === 1;
