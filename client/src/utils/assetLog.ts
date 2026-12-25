import type { Asset } from '../api';

/** Full months since it was bought; negative before that day. */
export function monthsOwned(purchaseDate: string, today: string): number {
    const [year, month, day] = purchaseDate.split('-').map(Number);
    const [nowYear, nowMonth, nowDay] = today.split('-').map(Number);
    return (nowYear - year) * 12 + (nowMonth - month) - (nowDay < day ? 1 : 0);
}

/** "4 yr", "1 yr 2 mo", "Under a month", "Not yet bought" */
export function ownedFor(purchaseDate: string, today: string): string {
    if (purchaseDate > today) return 'Not yet bought';
    const months = monthsOwned(purchaseDate, today);
    if (months < 1) return 'Under a month';
    const years = Math.floor(months / 12);
    return [years > 0 && `${years} yr`, months % 12 > 0 && `${months % 12} mo`].filter(Boolean).join(' ');
}

/** What was paid, and what it is worth now. An item without a current value counts at its price; null when none has one. */
export function assetTotals(assets: Asset[]): { paid: number; worth: number | null } {
    const paid = assets.reduce((sum, asset) => sum + asset.purchaseValue, 0);
    if (assets.every((asset) => asset.currentValue === null)) return { paid, worth: null };
    return { paid, worth: assets.reduce((sum, asset) => sum + (asset.currentValue ?? asset.purchaseValue), 0) };
}
