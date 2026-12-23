import type { StatementLine } from '../api';

const MONTHS = [
    'jan|january|januari',
    'feb|february|februari',
    'mar|march|mac',
    'apr|april',
    'may|mei',
    'jun|june',
    'jul|july|julai',
    'aug|august|ogos|ogo',
    'sep|sept|september',
    'oct|october|okt|oktober',
    'nov|november',
    'dec|december|dis|disember',
];
/** 04 Dec, 04DEC26, 4/12, 04-12-2026, 2026-12-04 */
const DATE = new RegExp(
    `^(?:(\\d{4})-(\\d{1,2})-(\\d{1,2})|(\\d{1,2})(?:[\\s/-]*(${MONTHS.join('|')})(?![a-z])|[/-](\\d{1,2}))(?:[/-](\\d{4}|\\d{2})|\\s*(20\\d{2}))?)(?=\\s|$)\\s*`,
    'i'
);
const AMOUNT = /(\()?([+-])?\s*(?:RM|MYR)?\s*([+-])?(\d[\d,]*\.\d{2})\s*(\))?\s*(CR|DR|[+-])?\s*$/i;
/** Lines that are sums, not purchases. */
const SUM_LINE = /\b(balance|baki|jumlah|sub-?total|total|minimum|credit limit)\b/i;
/** The names banks print next to the total, the clearest ones first. */
const TOTAL_LINES = [
    /\b((statement|current|new|closing)\s+(statement\s+|outstanding\s+)?balance|total\s+(amount\s+|payment\s+)?due|baki (semasa|penyata|akhir)|jumlah perlu)\b/i,
    /\b((total|outstanding)\s+(outstanding\s+|current\s+)?balance|total amount|jumlah (baki|semasa))\b/i,
];
/** The same on a dated line, where a shop can be called New Balance or Total. */
const DATED_SUM_LINE =
    /^((previous|opening|closing|statement|last|current|outstanding)\s+(statement\s+)?balance|balance\s+(b\/?f|c\/?f|brought|carried)|(sub-?\s?)?total$|baki (lalu|terdahulu|penyata))/i;
/** A price in another currency; the RM amount stands elsewhere. */
const FOREIGN = /\b(USD|SGD|EUR|GBP|AUD|NZD|CAD|JPY|CNY|RMB|HKD|TWD|THB|IDR|PHP|VND|KRW|INR|CHF|AED|SAR|BND|TRY|SEK|NOK|DKK)\s*$/i;
/** How far down a cell-by-cell copy can put the amount. */
const LOOK_AHEAD = 6;
const NOT_THE_TOTAL = /\b(previous|last|opening|minimum|brought|terdahulu|lalu|limit|instal?lments?|ansuran|plan|ezypay)\b/i;

export interface ParsedStatement {
    lines: StatementLine[];
    /** Lines that look like a purchase but could not be read. */
    skipped: string[];
    /** The statement's total, when one of the lines names it. */
    total: number | null;
}

/** A date without a year is the last such day up to a little after the statement closed. */
function resolveDate(match: RegExpMatchArray, closeDate: string): string | null {
    const [, isoYear, isoMonth, isoDay, day, name, number, yearA, yearB] = match;
    const d = Number(isoDay ?? day);
    const m = name
        ? MONTHS.findIndex((names) => names.split('|').includes(name.toLowerCase())) + 1
        : Number(isoMonth ?? number);
    const latest = new Date(`${closeDate}T00:00:00Z`);
    latest.setUTCDate(latest.getUTCDate() + 15);
    const yearText = isoYear ?? yearA ?? yearB;
    let year = yearText ? Number(yearText.length === 2 ? `20${yearText}` : yearText) : latest.getUTCFullYear();
    if (!yearText && Date.UTC(year, m - 1, d) > latest.getTime()) year--;
    const date = new Date(Date.UTC(year, m - 1, d));
    return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

function readAmount(text: string): { amount: number; before: string } | null {
    const match = text.match(AMOUNT);
    if (!match) return null;
    const head = text.slice(0, match.index);
    if (FOREIGN.test(head)) {
        const inRinggit = readAmount(head.replace(FOREIGN, '').trim());
        return inRinggit && { ...inRinggit, before: `${inRinggit.before} ${text.slice(head.search(FOREIGN)).trim()}` };
    }
    const value = Number(match[4].replace(/,/g, ''));
    const back = match[1] || match[2] === '-' || match[3] === '-' || /^(cr|-)$/i.test(match[6] ?? '');
    return { amount: back ? -value : value, before: head.trim() };
}

function readDates(text: string, closeDate: string): { date: string | null; rest: string } {
    let rest = text;
    const dates: string[] = [];
    // Banks print one or two dates: the purchase and the posting. The earlier one is the purchase.
    for (let i = 0; i < 2; i++) {
        const match = rest.match(DATE);
        const date = match && resolveDate(match, closeDate);
        if (!match || !date) break;
        dates.push(date);
        rest = rest.slice(match[0].length);
    }
    return { date: dates.sort()[0] ?? null, rest };
}

/** A name is left once amounts, dates and their marks are gone. */
function hasName(text: string): boolean {
    const rest = text
        .replace(/\b(RM|MYR|CR|DR)\b/gi, ' ')
        .replace(new RegExp(`\\d{1,2}\\s*(${MONTHS.join('|')})(?![a-z])`, 'gi'), ' ');
    return /\p{L}/u.test(rest);
}

/** Reads the text copied from a card statement: a date, a description and an amount on each line. */
export function parseStatementText(text: string, closeDate: string): ParsedStatement {
    const rows = text
        .split(/\r?\n/)
        .map((row) => row.replace(/[\s\u00a0]+/g, ' ').replace(/[\u2212\u2013]/g, '-').trim())
        .filter(Boolean);
    const lines: StatementLine[] = [];
    const skipped: string[] = [];
    let total: number | null = null;
    let totalRank = TOTAL_LINES.length;

    for (let i = 0; i < rows.length; i++) {
        const start = i;
        const { date, rest } = readDates(rows[i], closeDate);
        let body = rest;
        let found = readAmount(body);
        // A long description, or a copy with one cell on each row, puts the amount on a later row.
        const lastRow = Math.min(rows.length - 1, i + LOOK_AHEAD);
        for (let next = i + 1; date && !found && next <= lastRow; next++) {
            if (readDates(rows[next], closeDate).date || SUM_LINE.test(rows[next])) break;
            body = `${body} ${rows[next]}`;
            found = readAmount(body);
            if (found) i = next;
        }
        if (date && !found && hasName(body)) {
            skipped.push(body === rest ? rows[start] : `${rows[start]} ${body}`.trim());
            continue;
        }
        if ((date ? DATED_SUM_LINE : SUM_LINE).test(found?.before ?? body)) {
            const rank = found && !NOT_THE_TOTAL.test(found.before) ? TOTAL_LINES.findIndex((t) => t.test(found!.before)) : -1;
            if (found && rank >= 0 && rank < totalRank) {
                total = found.amount;
                totalRank = rank;
            }
            continue;
        }
        const description = found?.before ?? '';
        if (!found || !(date || hasName(description))) continue;
        if (!date || !hasName(description)) skipped.push(rows[start]);
        else if (found.amount !== 0) lines.push({ date, description, amount: found.amount });
    }
    return { lines, skipped, total };
}
