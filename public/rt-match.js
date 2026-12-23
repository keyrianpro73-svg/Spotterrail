// Rapprochement prudent entre un passage théorique (GTFS) et le temps réel (GTFS-RT).
// Une entrée n'est retenue que si elle est la SEULE à concorder (date de service, puis heure théorique).
function parisMin(epoch) {
  const p = new Intl.DateTimeFormat('fr', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(epoch * 1000));
  return +p.find(x => x.type === 'hour').value * 60 + +p.find(x => x.type === 'minute').value;
}
function rtMatch(RT, t) { // t : { no, st, sd (AAAAMMJJ), arr, dep } — arr/dep en minutes depuis le début du jour de service
  const c = [...(RT[t.no + '|' + t.st] || []), ...(RT[t.no + '|*'] || [])].filter(x => !x.startDate || x.startDate === t.sd);
  const gap = (m, a) => { const d = Math.abs(m - (a % 1440)); return Math.min(d, 1440 - d); };
  const ok = c.filter(x => { if (x.tripCancelled || x.time == null || x.delay == null) return true;
    const m = parisMin(x.time - x.delay); return gap(m, t.arr) <= 1 || gap(m, t.dep) <= 1; });
  return ok.length === 1 ? ok[0] : null;
}

// Passages d'une gare pour une date et une plage (minutes). Gère les horaires > 24 h :
// un passage à 25:10 du service de la veille apparaît à 01:10 le lendemain (off = 1).
function windowPassages(rows, u, date, s, e, activeFn, routes, iso) {
  const out = [], seen = new Set();
  for (const r of rows) { const t = r[2] === r[1] || r[6] === u ? r[2] : r[1];
    for (const off of [0, 1]) { const tt = t - 1440 * off, id = `${r[0]}|${u}|${tt}`;
      if (tt >= s && tt <= e && activeFn(r[3], date, -off) && !seen.has(id)) { seen.add(id);
        out.push({ id, no: r[0], st: u, t: tt, o: r[5], d: r[6], route: routes[r[4]], ns: r[7] === 1 && r[8] === 1 ? 1 : 0,
          sd: iso(new Date(Date.parse(date) - off * 864e5)).replace(/-/g, ''), arr: r[2] - 1440 * off, dep: r[1] - 1440 * off }); } } }
  return out;
}
