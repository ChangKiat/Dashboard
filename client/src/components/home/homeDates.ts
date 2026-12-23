const DAY_MS = 86_400_000;

const at = (iso: string) => new Date(`${iso}T00:00:00Z`);
const part = (iso: string, options: Intl.DateTimeFormatOptions) =>
    at(iso).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

export function addDays(iso: string, days: number): string {
    return new Date(at(iso).getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

/** Days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
    return Math.round((at(to).getTime() - at(from).getTime()) / DAY_MS);
}

/** "25 Dec" */
export function shortDate(iso: string): string {
    return part(iso, { day: 'numeric', month: 'short' });
}

/** "Wednesday, 23 December" */
export function longDate(iso: string): string {
    return `${part(iso, { weekday: 'long' })}, ${part(iso, { day: 'numeric', month: 'long' })}`;
}

/** "Today", "Tomorrow", "Yesterday", otherwise "Fri 25 Dec". */
export function dayLabel(iso: string, today: string): string {
    const gap = daysBetween(today, iso);
    if (gap === 0) return 'Today';
    if (gap === 1) return 'Tomorrow';
    if (gap === -1) return 'Yesterday';
    return `${part(iso, { weekday: 'short' })} ${shortDate(iso)}`;
}

/** "today", "yesterday", "5 days ago" */
export function ago(iso: string, today: string): string {
    const days = daysBetween(iso, today);
    if (days <= 0) return 'today';
    return days === 1 ? 'yesterday' : `${days} days ago`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
    return `${count} ${count === 1 ? one : many}`;
}
