import { shortDate } from '../bills/billsFormat';

/** "24 Dec 2026" */
export function longDate(iso: string) {
    return `${shortDate(iso)} ${iso.slice(0, 4)}`;
}

export function kmText(km: number) {
    return `${Math.round(km).toLocaleString('en-MY')} km`;
}

export function fileSize(bytes: number) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
