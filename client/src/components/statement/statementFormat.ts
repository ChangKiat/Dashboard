/** "1,234.50" to 1234.5; null when it is not an amount. */
export function parseMoney(text: string): number | null {
    const clean = text.replace(/^\s*RM/i, '').replace(/[,\s]/g, '');
    return /^-?\d+(\.\d{1,2})?$/.test(clean) ? Number(clean) : null;
}

export function countOf(count: number, one: string, many = `${one}s`) {
    return `${count} ${count === 1 ? one : many}`;
}

/** "GRAB*RIDE KUALA LUMPUR" to "Grab*ride kuala lumpur". */
export function sentenceCase(text: string) {
    return text === text.toUpperCase() ? text.charAt(0) + text.slice(1).toLowerCase() : text;
}
