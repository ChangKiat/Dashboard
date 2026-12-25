import type { Trip, TripExpense } from '../api';
import { plural, shortDate } from '../components/bills/billsFormat';

/** Without an end date, a trip is taken to be over after this many days. */
export const OPEN_TRIP_DAYS = 30;

type TripDates = Pick<Trip, 'startDate' | 'endDate'>;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Days away, the first and the last included; null without both dates. */
export function tripLength({ startDate, endDate }: TripDates): number | null {
    if (!startDate || !endDate || endDate < startDate) return null;
    return daysBetween(startDate, endDate) + 1;
}

/** "18 – 20 Sep 2026", "31 Oct – 2 Nov 2026", "From 5 Jan 2027" */
export function tripDatesText({ startDate: start, endDate: end }: TripDates): string {
    const full = (iso: string) => `${shortDate(iso)} ${iso.slice(0, 4)}`;
    if (start && end) {
        if (start === end) return full(end);
        if (start.slice(0, 7) === end.slice(0, 7)) return `${Number(start.slice(8))} – ${full(end)}`;
        return `${start.slice(0, 4) === end.slice(0, 4) ? shortDate(start) : full(start)} – ${full(end)}`;
    }
    if (start) return `From ${full(start)}`;
    if (end) return `Until ${full(end)}`;
    return 'No dates yet';
}

/** "On now" or "In 5 days"; null for a trip that is over or has no start date. */
export function tripBadge({ startDate, endDate }: TripDates, today: string): string | null {
    if (!startDate) return null;
    const days = daysBetween(today, startDate);
    if (days > 0) return days === 1 ? 'Tomorrow' : `In ${days} days`;
    const isOn = endDate ? today <= endDate : -days <= OPEN_TRIP_DAYS;
    return isOn ? 'On now' : null;
}

/** Latest trip first. One without a start date is still being planned, so it comes before them. */
export function sortTrips<T extends Trip>(trips: T[]): T[] {
    return [...trips].sort((a, b) => {
        if (!a.startDate || !b.startDate) return Number(Boolean(a.startDate)) - Number(Boolean(b.startDate)) || b.id - a.id;
        return b.startDate.localeCompare(a.startDate) || b.id - a.id;
    });
}

/** The trip to open first: the one that is on, else the latest. */
export function firstTrip<T extends Trip>(sorted: T[], today: string): T | undefined {
    return sorted.find((trip) => tripBadge(trip, today) === 'On now') ?? sorted.find((trip) => trip.startDate !== null) ?? sorted[0];
}

export interface TripDay {
    date: string;
    /** "Day 2", "8 days before", "5 days after"; null without a start date. */
    label: string | null;
    /** Spent that day. Exchanged money is not spent yet, so it is left out. */
    total: number;
    /** Newest first. */
    rows: TripExpense[];
}

function dayLabel(date: string, { startDate, endDate }: TripDates): string | null {
    if (!startDate) return null;
    const before = daysBetween(date, startDate);
    if (before > 0) return `${plural(before, 'day')} before`;
    if (endDate && date > endDate) return `${plural(daysBetween(endDate, date), 'day')} after`;
    return `Day ${1 - before}`;
}

/** The entries under their day, newest day first. */
export function groupByDay(expenses: TripExpense[], trip: TripDates): TripDay[] {
    const days = new Map<string, TripDay>();
    for (const row of [...expenses].sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id)) {
        let day = days.get(row.date);
        if (!day) {
            day = { date: row.date, label: dayLabel(row.date, trip), total: 0, rows: [] };
            days.set(row.date, day);
        }
        day.rows.push(row);
        if (row.tripLeg !== 'exchange') day.total += row.netAmount;
    }
    return [...days.values()];
}

/** Whole days until there are at least `count` entries, so that every total shown is complete. */
export function firstDays(days: TripDay[], count: number): TripDay[] {
    let shown = 0;
    const end = days.findIndex((day) => (shown += day.rows.length) >= count);
    return end === -1 ? days : days.slice(0, end + 1);
}

/** "VND 2,500,000", "USD 12.50" */
export function foreignText(amount: number, currency: string): string {
    const whole = Number.isInteger(Math.round(amount * 100) / 100);
    return `${currency} ${amount.toLocaleString('en-MY', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** The way round that reads best: "RM 1 = VND 6,250" or "USD 1 = RM 4.2". */
export function rateText(myr: number, foreign: number, currency: string): string {
    const short = (value: number) => value.toLocaleString('en-MY', { maximumSignificantDigits: 4 });
    return foreign >= myr ? `RM 1 = ${currency} ${short(foreign / myr)}` : `${currency} 1 = RM ${short(myr / foreign)}`;
}
