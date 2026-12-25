// Self-check for the tax relief and car part logs, no database: npx tsx scripts/test-records.ts
import assert from 'node:assert/strict';
import type { CarServiceVisit, TaxReliefClaim } from '../client/src/api';
import { buildParts, spanText } from '../client/src/utils/carParts';
import { countClaims } from '../client/src/utils/taxLog';
import { categoriesForYear } from '../agent/services/taxReliefService';

const claim = (id: number, date: string, category: string, amount: number): TaxReliefClaim => ({
    id, year: 2026, date, category, amount, description: `Claim ${id}`, notes: null, receipts: [],
});
// The limit goes to the earliest claims, whatever order they arrive in.
const counts = countClaims(
    [claim(4, '2026-12-01', 'lifestyle', 100), claim(3, '2026-11-17', 'lifestyle', 2000.1), claim(2, '2026-03-01', 'lifestyle', 1000.2), claim(1, '2026-03-01', 'other', 9000)],
    categoriesForYear(2026)
);
assert.deepEqual([1, 2, 3, 4].map((id) => counts.get(id)), [
    { counts: 9000, usedBefore: 0 }, { counts: 1000.2, usedBefore: 0 }, { counts: 1499.8, usedBefore: 1000.2 }, { counts: 0, usedBefore: 2500 },
]);

let item = 0;
const visit = (id: number, date: string, odometerKm: number | null, items: [string, number][]): CarServiceVisit => ({
    id, date, odometerKm, visitType: 'Normal service', notes: null, kmSincePrev: null, total: 0,
    items: items.map(([description, amount]) => ({ id: ++item, visitId: id, category: 'Material', description, amount })),
});
const parts = buildParts([
    visit(1, '2025-01-01', 10000, [['Oil Filter', 50]]),
    visit(2, '2025-07-01', null, [['oil  filter', 50.1], ['Tyre', 300], ['Tyre', 300]]),
    visit(3, '2026-01-01', 28000, [['Oil-filter', 65]]),
    visit(4, '2026-07-01', 38000, [['Oil Filter', 60]]),
]);
assert.deepEqual(parts.map((part) => [part.name, part.times.length, part.total]), [['Oil Filter', 4, 225.1], ['Tyre', 1, 600]]);
assert.deepEqual(parts[0].times.map((time) => [time.visit.id, time.kmSince, time.daysSince, time.change]), [
    [4, 10000, 181, -5], [3, null, 184, 14.9], [2, null, 181, 0.1], [1, null, null, null],
]);
assert.deepEqual([parts[0].everyKm, parts[0].everyDays, parts[1].everyKm], [10000, 182, null]);
// A lower reading (a typing mistake, or a new meter) gives no distance.
const [battery] = buildParts([visit(5, '2025-01-01', 50000, [['Battery', 300]]), visit(6, '2026-01-01', 45000, [['Battery', 300]])]);
assert.deepEqual([battery.times[0].kmSince, battery.everyKm, battery.everyDays], [null, null, 365]);
assert.deepEqual([1, 13, 21, 59, 61, 365, 731, 850].map(spanText), ['1 day', '13 days', '3 weeks', '8 weeks', '2 months', '12 months', '2 yr', '2 yr 4 mo']);

console.log('Records checks passed');
