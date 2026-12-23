/** Pairs the lines of a bank's card statement with what is logged here. No database access. */

export interface StatementLine {
    date: string;
    description: string;
    /** Positive for a charge, negative for money coming in. */
    amount: number;
    /** The user said this line needs nothing. */
    ignored?: boolean;
}

export interface MatchEntry {
    key: string;
    date: string;
    description: string;
    /** Same sign as StatementLine.amount. */
    amount: number;
}

/**
 * matched: logged with the same amount. payment: a card payment, which settles an earlier statement; without a
 * key it is not logged.
 * elsewhere: logged, but on another statement. amount: logged with another amount. missing: not logged.
 */
export type LineState = 'matched' | 'payment' | 'elsewhere' | 'amount' | 'missing' | 'ignored';

export interface LineMatch {
    state: LineState;
    /** The logged entry it is about. */
    key: string | null;
}

/** A bank posts a purchase on the day or some days after; a late night can also land a little before. */
const DAYS_BEFORE = 3;
const DAYS_AFTER = 10;

const MONEY_BACK_WORDS = /\b(refund|reversal|rebate|cash ?back|bayaran balik)\b/i;
const PAYMENT_WORDS = /\b(payment|pymt|pmt|bayaran|thank you|terima kasih)\b/i;

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000;
const sen = (amount: number) => Math.round(amount * 100);

function words(text: string): Set<string> {
    return new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !/^\d+$/.test(word)));
}

/** Share of the shorter text's words found in the other, 0 to 1. */
export function likeness(a: string, b: string): number {
    const [small, large] = [words(a), words(b)].sort((x, y) => x.size - y.size);
    if (small.size === 0) return 0;
    let shared = 0;
    for (const word of small) {
        if (large.has(word) || (word.length > 3 && [...large].some((w) => w.length > 3 && (w.startsWith(word) || word.startsWith(w))))) shared++;
    }
    return shared / small.size;
}

function inWindow(line: StatementLine, entry: MatchEntry): boolean {
    const gap = dayNumber(line.date) - dayNumber(entry.date);
    return gap >= -DAYS_BEFORE && gap <= DAYS_AFTER;
}

/** `entries` are on this statement, `others` on the statements around it, `payments` paid into the card. */
export function matchLines(
    lines: StatementLine[],
    entries: MatchEntry[],
    others: MatchEntry[],
    payments: MatchEntry[]
): LineMatch[] {
    const result: (LineMatch | null)[] = lines.map((line) => (line.ignored ? { state: 'ignored', key: null } : null));
    const used = new Set<string>();

    /** Gives each open line its best partner, best pairs first; each entry goes to one line. */
    function pair(
        state: LineState,
        pool: MatchEntry[],
        fits: (line: StatementLine, entry: MatchEntry, alike: number) => boolean
    ) {
        const pairs = lines.flatMap((line, index) => {
            if (result[index]) return [];
            return pool.flatMap((entry) => {
                if (used.has(entry.key) || !inWindow(line, entry) || line.amount > 0 !== entry.amount > 0) return [];
                const alike = likeness(line.description, entry.description);
                if (!fits(line, entry, alike)) return [];
                const gap = dayNumber(line.date) - dayNumber(entry.date);
                // The bank is rarely earlier than the purchase.
                return [{ index, key: entry.key, cost: (gap < 0 ? 1 - gap : gap) - alike * 1.5 }];
            });
        });
        pairs.sort((a, b) => a.cost - b.cost || a.index - b.index);
        const lineOf = new Map<string, number>();
        const give = (index: number, key: string) => {
            result[index] = { state, key };
            used.add(key);
            lineOf.set(key, index);
        };
        for (const { index, key } of pairs) {
            if (!result[index] && !used.has(key)) give(index, key);
        }
        // A line left over may still fit when the line that has its entry can take another one.
        const makeRoom = (index: number, tried: Set<string>): boolean => {
            for (const { key } of pairs.filter((p) => p.index === index)) {
                if (tried.has(key)) continue;
                tried.add(key);
                const holder = lineOf.get(key);
                if (holder === undefined || makeRoom(holder, tried)) {
                    give(index, key);
                    return true;
                }
            }
            return false;
        };
        for (const index of new Set(pairs.map((p) => p.index))) {
            if (!result[index]) makeRoom(index, new Set());
        }
    }
    const sameAmount = (line: StatementLine, entry: MatchEntry) => sen(line.amount) === sen(entry.amount);
    const saysPayment = (line: StatementLine) => 
        line.amount < 0 && PAYMENT_WORDS.test(line.description) && !MONEY_BACK_WORDS.test(line.description);

    pair('payment', payments, (line, entry) => saysPayment(line) && sameAmount(line, entry));
    pair('matched', entries, sameAmount);
    pair('payment', payments, sameAmount);
    lines.forEach((line, index) => {
        if (!result[index] && saysPayment(line)) result[index] = { state: 'payment', key: null };
    });
    pair('elsewhere', others, sameAmount);
    // Another amount needs a like name, or a small difference such as a foreign price's exchange rate.
    pair('amount', entries, (line, entry, alike) => {
        const ratio = line.amount / entry.amount;
        return (alike >= 0.5 && ratio > 0.5 && ratio < 2) || (alike > 0 && ratio > 0.9 && ratio < 1.1);
    });
    return result.map((match) => match ?? { state: 'missing', key: null });
}
