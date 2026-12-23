import assert from 'node:assert/strict'; import fs from 'node:fs'; import vm from 'node:vm';
import { trainNo } from '../netlify/lib/gtfsrt.mjs';
const ctx = vm.createContext({ Intl, Date }); vm.runInContext(fs.readFileSync('public/rt-match.js', 'utf8') + ';this.rtMatch=rtMatch', ctx);
const { rtMatch } = ctx;
// identifiants : motif strict, vérifié sur les trip_id réels du GTFS
assert.equal(trainNo('OCESN862526F1187_F:TER:FR:Line::x:'), '862526'); assert.equal(trainNo('OCELO859601F5270_F:TT:FR'), '859601');
assert.equal(trainNo('autre-chose-123'), null); assert.equal(trainNo('OCESN12X'), null);
// 08:00 Paris le 2026-12-10 = 07:00 UTC
const t0 = Date.UTC(2026, 11, 10, 7, 0) / 1000, tr = { no: '1', st: '8', sd: '20261210', arr: 480, dep: 480 };
const m = (e) => rtMatch({ '1|8': e }, tr);
assert.equal(m([{ startDate: '20261210', delay: 180, time: t0 + 180 }]).delay, 180);       // concorde
assert.equal(m([{ startDate: '20261211', delay: 60, time: t0 + 60 }]), null);                // autre jour de service
assert.equal(m([{ delay: 60, time: t0 + 3600 + 60 }]), null);                                 // autre horaire théorique (+1 h)
assert.equal(m([{ delay: 0, time: t0 }, { delay: 0, time: t0 }]), null);                      // ambigu : on refuse de deviner
assert.equal(rtMatch({ '1|*': [{ tripCancelled: true, startDate: '20261210' }] }, tr).tripCancelled, true);
assert.equal(rtMatch({ '1|*': [{ tripCancelled: true, startDate: '20261209' }] }, tr), null);
// après minuit : train du 09/12 passant à 25:10 (=01:10 le 10/12) — heure théorique modulo 24 h
const late = { no: '2', st: '8', sd: '20261209', arr: 1510, dep: 1510 }, tl = Date.UTC(2026, 11, 10, 0, 10) / 1000;
assert.equal(rtMatch({ '2|8': [{ startDate: '20261209', delay: 120, time: tl + 120 }] }, late).delay, 120);
console.log('temps réel OK');
