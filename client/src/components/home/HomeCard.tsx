import { useId, type ReactNode } from 'react';
import type { TabId } from '../../hooks/useSectionTab';
import type { CardData } from './useCardData';

type Source = Pick<CardData<unknown>, 'data' | 'error' | 'reload'>;

export function LoadError({ sources }: { sources: Source[] }) {
    const failed = sources.filter((source) => source.error !== null);
    if (failed.length === 0) return null;
    let message = 'Could not refresh this.';
    if (failed.some((source) => source.data === null)) {
        message = sources.some((source) => source.data !== null) ? 'Some of this did not load.' : 'Could not load this.';
    }
    return (
        <div className="home-error" role="status">
            <span className="error">{message}</span>
            <button
                type="button"
                className="btn-secondary home-retry"
                onClick={() => failed.forEach((source) => void source.reload())}
            >
                Try again
            </button>
        </div>
    );
}

export function Placeholder({ lines = 3 }: { lines?: number }) {
    return (
        <div className="home-placeholder" role="status" aria-label="Loading">
            {Array.from({ length: lines }, (_, i) => (
                <span key={i} />
            ))}
        </div>
    );
}

interface Props {
    title: string;
    /** The page behind the card. */
    link?: { tab: TabId; on?: string; label: string };
    /** What the card loads: it shows a placeholder while one is loading, and a retry for any that failed. */
    sources: Source[];
    children: ReactNode;
}

export default function HomeCard({ title, link, sources, children }: Props) {
    const titleId = useId();
    const loading = sources.some((source) => source.data === null && source.error === null);
    return (
        <section className="card home-card" aria-labelledby={titleId}>
            <div className="home-card-head">
                <h2 id={titleId}>{title}</h2>
                {link && (
                    <a className="home-link" href={`#${link.tab}${link.on ? `/${link.on}` : ''}`}>
                        {link.label}
                    </a>
                )}
            </div>
            <LoadError sources={sources} />
            {children}
            {loading && <Placeholder />}
        </section>
    );
}
