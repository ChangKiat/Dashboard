import type { CarServiceCategory, CarServiceVisit } from '../api';

export interface PartTime {
    visit: CarServiceVisit;
    /** All lines of the part on this visit together. */
    amount: number;
    /** Since the time before; null for the first time, or without a reading on both visits that went up. */
    kmSince: number | null;
    daysSince: number | null;
    /** Price against the time before; null for the first time. */
    change: number | null;
}

export interface CarPart {
    key: string;
    name: string;
    category: CarServiceCategory;
    /** Newest first. */
    times: PartTime[];
    total: number;
    /** Usual gap between two times; null until there are two. */
    everyKm: number | null;
    everyDays: number | null;
}

const partKey = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
const average = (values: (number | null)[]) => {
    const known = values.filter((value): value is number => value !== null);
    return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : null;
};

/** Every part and job, with each time it was done. `visits` must be oldest first. The latest one done comes first. */
export function buildParts(visits: CarServiceVisit[]): CarPart[] {
    const parts = new Map<string, CarPart>();
    for (const visit of visits) {
        for (const item of visit.items) {
            const key = partKey(item.description) || item.description;
            let part = parts.get(key);
            if (!part) {
                part = { key, name: item.description, category: item.category, times: [], total: 0, everyKm: null, everyDays: null };
                parts.set(key, part);
            }
            part.name = item.description;
            part.category = item.category;
            part.total += item.amount;
            const latest = part.times[0];
            const km = latest && latest.visit.odometerKm !== null && visit.odometerKm !== null ? visit.odometerKm - latest.visit.odometerKm : 0;
            if (latest?.visit.id === visit.id) {
                latest.amount += item.amount;
                continue;
            }
            part.times.unshift({
                visit,
                amount: item.amount,
                kmSince: km > 0 ? km : null,
                daysSince: latest ? daysBetween(latest.visit.date, visit.date) : null,
                change: null,
            });
        }
    }
    for (const part of parts.values()) {
        part.times.forEach((time, index) => {
            const before = part.times[index + 1];
            time.change = before ? Math.round((time.amount - before.amount) * 100) / 100 : null;
        });
        part.everyKm = average(part.times.map((time) => time.kmSince));
        part.everyDays = average(part.times.map((time) => time.daysSince));
    }
    return [...parts.values()].sort((a, b) => b.times[0].visit.date.localeCompare(a.times[0].visit.date) || a.name.localeCompare(b.name));
}

/** "3 weeks", "8 months", "2 yr 3 mo" */
export function spanText(days: number): string {
    if (days < 14) return `${days} ${days === 1 ? 'day' : 'days'}`;
    if (days < 60) return `${Math.round(days / 7)} weeks`;
    const months = Math.round(days / 30.44);
    if (months < 24) return `${months} months`;
    return [`${Math.floor(months / 12)} yr`, months % 12 && `${months % 12} mo`].filter(Boolean).join(' ');
}
