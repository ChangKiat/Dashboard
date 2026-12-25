// Self-check for the tax relief, car part, trip and things I own logs, no database: npx tsx scripts/test-records.ts
import assert from 'node:assert/strict';
import type { Asset, CarServiceVisit, TaxReliefClaim, Trip, TripExpense, TripLeg } from '../client/src/api';
import { buildParts, spanText } from '../client/src/utils/carParts';
import { assetTotals, monthsOwned, ownedFor } from '../client/src/utils/assetLog';
import { countClaims } from '../client/src/utils/taxLog';
import { firstDays, firstTrip, foreignText, groupByDay, rateText, sortTrips, tripBadge, tripDatesText, tripLength } from '../client/src/utils/tripLog';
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

const trip = (id: number, startDate: string | null, endDate: string | null): Trip => ({ id, name: `Trip ${id}`, startDate, endDate, tripCurrency: 'VND', notes: null });
const island = trip(1, '2026-10-31', '2026-11-02');
assert.deepEqual(
    [island, trip(2, '2026-09-18', '2026-09-20'), trip(3, '2026-12-30', '2027-01-02'), trip(4, '2026-01-05', '2026-01-05'), trip(5, '2026-01-05', null), trip(6, null, null)].map(tripDatesText),
    ['31 Oct – 2 Nov 2026', '18 – 20 Sep 2026', '30 Dec 2026 – 2 Jan 2027', '5 Jan 2026', 'From 5 Jan 2026', 'No dates yet']
);
assert.deepEqual([tripLength(island), tripLength(trip(1, '2026-10-31', null))], [3, null]);
assert.deepEqual(
    ['2026-10-26', '2026-10-30', '2026-10-31', '2026-11-02', '2026-11-03'].map((today) => tripBadge(island, today)),
    ['In 5 days', 'Tomorrow', 'On now', 'On now', null]
);
assert.deepEqual([tripBadge(trip(1, '2026-10-01', null), '2026-10-31'), tripBadge(trip(1, '2026-10-01', null), '2026-11-01')], ['On now', null]);
const sorted = sortTrips([trip(2, '2026-09-26', '2026-09-29'), trip(4, '2026-09-18', '2026-09-20'), trip(7, null, null), island]);
assert.deepEqual(sorted.map((one) => one.id), [7, 1, 2, 4]);
assert.deepEqual([firstTrip(sorted, '2026-12-25')?.id, firstTrip(sorted, '2026-09-27')?.id, firstTrip([sorted[0]], '2026-09-27')?.id, firstTrip([], '2026-09-27')], [1, 2, 7, undefined]);

const spent = (id: number, date: string, amount: number, tripLeg: TripLeg | null = null, reimbursed = 0): TripExpense => ({
    id, date, amount, reimbursed, netAmount: amount - reimbursed, category: 'Food', description: `Entry ${id}`, paymentMethod: null, tripLeg, fxAmount: null, fxCurrency: null, fxRate: null,
});
const days = groupByDay([spent(1, '2026-10-23', 500, null, 200), spent(2, '2026-10-31', 20), spent(3, '2026-10-31', 400, 'exchange'), spent(4, '2026-11-02', 30, 'fund'), spent(5, '2026-11-03', 5)], island);
assert.deepEqual(days.map((day) => [day.date, day.label, day.total, day.rows.map((row) => row.id)]), [
    ['2026-11-03', '1 day after', 5, [5]], ['2026-11-02', 'Day 3', 30, [4]], ['2026-10-31', 'Day 1', 20, [3, 2]], ['2026-10-23', '8 days before', 300, [1]],
]);
assert.deepEqual([1, 3, 4, 9].map((count) => firstDays(days, count).length), [1, 3, 3, 4]);
assert.deepEqual([foreignText(2500000, 'VND'), foreignText(12.5, 'USD'), rateText(400, 2500000, 'VND'), rateText(420, 100, 'USD')], ['VND 2,500,000', 'USD 12.50', 'RM 1 = VND 6,250', 'USD 1 = RM 4.2']);

assert.deepEqual(
    ['2026-12-26', '2026-12-25', '2026-11-26', '2026-11-25', '2025-12-25', '2025-10-24', '2022-11-28'].map((date) => ownedFor(date, '2026-12-25')),
    ['Not yet bought', 'Under a month', 'Under a month', '1 mo', '1 yr', '1 yr 2 mo', '4 yr']
);
assert.equal(monthsOwned('2022-11-28', '2026-12-25'), 48);
const thing = (purchaseValue: number, currentValue: number | null) => ({ purchaseValue, currentValue }) as Asset;
assert.deepEqual([assetTotals([thing(100, null), thing(50, null)]), assetTotals([thing(100, null), thing(50, 0)]), assetTotals([])], [{ paid: 150, worth: null }, { paid: 150, worth: 100 }, { paid: 0, worth: null }]);

console.log('Records checks passed');
