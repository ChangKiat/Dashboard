import type { TaxReliefCategory, TaxReliefClaim } from '../api';

export interface ClaimCount {
    /** How much of the claim still fits under the limit. */
    counts: number;
    /** What earlier claims of the year already used of the limit. */
    usedBefore: number;
}

const cents = (amount: number) => Math.round(amount * 100);

/** The limit is used up in date order, so the claims that went over it are the later ones. */
export function countClaims(claims: TaxReliefClaim[], categories: TaxReliefCategory[]): Map<number, ClaimCount> {
    const limits = new Map(categories.map((category) => [category.id, category.limit]));
    const used = new Map<string, number>();
    const result = new Map<number, ClaimCount>();
    for (const claim of [...claims].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)) {
        const before = used.get(claim.category) ?? 0;
        const limit = limits.get(claim.category);
        const counts = limit == null ? cents(claim.amount) : Math.min(cents(claim.amount), Math.max(0, cents(limit) - before));
        used.set(claim.category, before + counts);
        result.set(claim.id, { counts: counts / 100, usedBefore: before / 100 });
    }
    return result;
}
