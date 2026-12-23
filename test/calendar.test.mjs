import assert from 'node:assert/strict';
import { buildServices, isActive, dayNum } from '../scripts/lib/calendar.mjs';
const start = '20261205', n = 30, off = d => dayNum(d) - dayNum(start);
// 1) calendar.txt + exceptions : lundi-vendredi du 07/12 au 18/12, suppression du 09/12, ajout du samedi 12/12
const A = buildServices({ start, nDays: n,
  calendar: [{ service_id: 'S', monday: '1', tuesday: '1', wednesday: '1', thursday: '1', friday: '1', saturday: '0', sunday: '0', start_date: '20261207', end_date: '20261218' }],
  dates: [{ service_id: 'S', date: '20261209', exception_type: '2' }, { service_id: 'S', date: '20261212', exception_type: '1' }] });
const on = d => isActive(A.svc.S.bits, off(d));
assert.ok(on('20261207')); assert.ok(!on('20261209')); assert.ok(on('20261210')); assert.ok(on('20261212'));
assert.ok(!on('20261213')); assert.ok(!on('20261205')); assert.ok(!on('20261219')); assert.equal(A.stats.orphanRemovals, 0);
// 2) sans calendar.txt : ajouts explicites seulement, jamais de jour inventé
const B = buildServices({ start, nDays: n, dates: [{ service_id: 'X', date: '20261210', exception_type: '1' }] });
assert.ok(isActive(B.svc.X.bits, off('20261210'))); assert.ok(!isActive(B.svc.X.bits, off('20261211')));
// 3) suppression sans calendrier de base : signalée, jamais appliquée comme un ajout
const C = buildServices({ start, nDays: n, dates: [{ service_id: 'Y', date: '20261210', exception_type: '2' }] });
assert.equal(C.stats.orphanRemovals, 1); assert.ok(!isActive(C.svc.Y.bits, off('20261210')));
// 4) hors période : ignoré et compté ; bornes de isActive
const D = buildServices({ start, nDays: n, dates: [{ service_id: 'Z', date: '20300101', exception_type: '1' }] });
assert.equal(D.stats.outOfRange, 1); assert.ok(!isActive(D.svc.Z.bits, -1)); assert.ok(!isActive(D.svc.Z.bits, 9999));
console.log('calendrier OK');
