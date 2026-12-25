import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchAssets, type Asset } from '../api';
import { useFormatMYR } from '../hooks/useAmountVisibility';
import { useRefreshSignal } from '../hooks/useRefreshSignal';
import { assetTotals, monthsOwned, ownedFor } from '../utils/assetLog';
import { todayInKL } from '../utils/dateRange';
import AssetCard from './assets/AssetCard';
import AssetForm, { CATEGORIES, STATUS_LABELS } from './assets/AssetForm';
import { plural } from './bills/billsFormat';
import { BoxIcon } from './icons';
import AssetDetails from './records/AssetDetails';
import './AssetsSection.css';
import '../records.css';

export default function AssetsSection() {
    const money = useFormatMYR();
    const today = todayInKL();
    const [data, setData] = useState<Asset[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [filter, setFilter] = useState('All');
    const [viewingId, setViewingId] = useState<number | null>(null);
    const [editor, setEditor] = useState<number | 'new' | null>(null);
    const request = useRef(0);

    /** False when it failed. */
    const reload = useCallback(async (): Promise<boolean> => {
        const token = ++request.current;
        try {
            const result = await fetchAssets();
            if (token !== request.current) return true;
            setData(result);
            setError(null);
            return true;
        } catch (err) {
            if (token !== request.current) return true;
            setError(err instanceof Error ? err.message : 'Could not load your things.');
            return false;
        }
    }, []);
    useEffect(() => {
        void reload();
        return () => {
            request.current++;
        };
    }, [reload]);
    useRefreshSignal(reload);

    async function saved(gone = false) {
        const loaded = await reload();
        if (!loaded) setError(gone ? 'Deleted, but the page could not be updated.' : 'Saved, but the page could not be updated.');
        // The old details would look as if nothing was saved.
        if (gone || !loaded) setViewingId(null);
        // A new item has to be in sight.
        if (editor === 'new') setFilter('All');
        setEditor(null);
    }

    const all = data ?? [];
    const used = CATEGORIES.filter((category) => all.some((asset) => asset.category === category));
    const active = used.includes(filter) ? filter : 'All';
    // Newest purchase first.
    const shown = all.filter((asset) => active === 'All' || asset.category === active).reverse();
    const owned = shown.filter((asset) => asset.status === 'active');
    const past = shown.filter((asset) => asset.status !== 'active');
    const { paid, worth } = assetTotals(owned);
    const editing = typeof editor === 'number' ? all.find((asset) => asset.id === editor) : undefined;
    const viewing = all.find((asset) => asset.id === viewingId);

    const grid = (assets: Asset[], note: (asset: Asset) => string) => (
        <ul className="asset-grid">
            {assets.map((asset) => (
                <li key={asset.id}>
                    <AssetCard asset={asset} note={note(asset)} onOpen={() => setViewingId(asset.id)} />
                </li>
            ))}
        </ul>
    );

    return (
        <section className="panel assets-page">
            {data && (
                <div className="rec-top">
                    <p className="rec-sum">
                        {owned.length > 0 && (
                            <>
                                <strong>{plural(owned.length, 'thing')}</strong> · {money(paid)} paid
                                {worth !== null && ` · worth ${money(worth)} now`}
                            </>
                        )}
                    </p>
                    <button type="button" className="btn-primary" onClick={() => setEditor('new')}>
                        + Add item
                    </button>
                </div>
            )}
            {error && (
                <p role="alert" className="error">
                    {error}{' '}
                    <button type="button" className="btn-link" onClick={() => void reload()}>
                        Try again
                    </button>
                </p>
            )}
            {!data && !error && <p className="muted">Loading your things…</p>}
            {used.length > 1 && (
                <div className="pill-group assets-filter" role="group" aria-label="Category">
                    {['All', ...used].map((category) => (
                        <button
                            key={category}
                            type="button"
                            aria-pressed={active === category}
                            className={active === category ? 'pill-group-btn active' : 'pill-group-btn'}
                            onClick={() => setFilter(category)}
                        >
                            {category}
                        </button>
                    ))}
                </div>
            )}
            {owned.length > 0 &&
                grid(owned, (asset) => {
                    const time = ownedFor(asset.purchaseDate, today);
                    if (time === 'Under a month') return 'New';
                    return time === 'Not yet bought' ? time : `Owned ${time}`;
                })}
            {data && all.length === 0 && (
                <div className="card asset-empty">
                    <span className="category-icon category-icon--blue" aria-hidden="true">
                        <BoxIcon size={18} />
                    </span>
                    <p>Nothing here yet. Add something you own and turn its photo into a sticker.</p>
                </div>
            )}
            {past.length > 0 && (
                <section className="assets-past" aria-labelledby="assets-past-title">
                    <h3 id="assets-past-title">Sold or broken</h3>
                    {grid(past, (asset) => STATUS_LABELS[asset.status])}
                </section>
            )}
            {viewing && editor === null && (
                <AssetDetails
                    asset={viewing}
                    status={STATUS_LABELS[viewing.status]}
                    ownedFor={viewing.status === 'active' ? ownedFor(viewing.purchaseDate, today) : null}
                    monthsOwned={monthsOwned(viewing.purchaseDate, today)}
                    onEdit={() => setEditor(viewing.id)}
                    onClose={() => {
                        setViewingId(null);
                        // After an edit the page has lost its place.
                        requestAnimationFrame(() => document.getElementById(`asset-${viewing.id}`)?.focus({ preventScroll: true }));
                    }}
                />
            )}
            {data && (editor === 'new' || editing) && (
                <AssetForm key={editor} asset={editing} initialCategory={active === 'All' ? CATEGORIES[0] : active} onClose={() => setEditor(null)} onSaved={saved} />
            )}
        </section>
    );
}
