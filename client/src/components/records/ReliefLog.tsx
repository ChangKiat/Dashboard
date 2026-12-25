import { useState } from 'react';
import type { TaxReliefClaim, TaxReliefOverview } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import type { ClaimCount } from '../../utils/taxLog';
import { plural } from '../bills/billsFormat';
import { ChevronRightIcon } from '../icons';
import ClaimRow from './ClaimRow';

interface Props {
    data: TaxReliefOverview;
    counts: Map<number, ClaimCount>;
    isMissingReceipt: (claim: TaxReliefClaim) => boolean;
    /** The categories showing their claims. */
    open: string[];
    onToggle: (category: string) => void;
    onOpenClaim: (claim: TaxReliefClaim) => void;
    onAdd: (category: string) => void;
}

/** How the year's relief adds up: one line for each category, and its claims under it. */
export default function ReliefLog({ data, counts, isMissingReceipt, open, onToggle, onOpenClaim, onAdd }: Props) {
    const money = useFormatMYR();
    const [showAll, setShowAll] = useState(false);
    const rows = data.byCategory.filter((row) => showAll || row.claimCount > 0);
    const { individualRelief, totalEligible } = data.summary;

    return (
        <>
            <ul className="rec-list">
                <li className="rec-static">
                    <span className="rec-row-text">
                        <strong>Individual relief</strong>
                        <span className="rec-soft">Everyone gets this. No claim needed.</span>
                    </span>
                    <span className="rec-row-end">
                        <strong>{money(individualRelief)}</strong>
                    </span>
                </li>
                {rows.map((row) => {
                    const isOpen = open.includes(row.category);
                    const claims = data.claims.filter((claim) => claim.category === row.category);
                    const category = data.categories.find((entry) => entry.id === row.category);
                    const missing = claims.filter(isMissingReceipt).length;
                    // To the cent: the sum of many claims can be off by a hair.
                    const left = row.limit === null ? null : Math.round((row.limit - row.claimed) * 100) / 100;
                    const bodyId = `relief-${row.category}`;
                    let limitText = 'No fixed limit';
                    if (left !== null) limitText = left < 0 ? `${money(-left)} over the limit` : left === 0 ? 'Limit reached' : `${money(left)} left to use`;
                    return (
                        <li key={row.category}>
                            <button
                                type="button"
                                className="rec-row"
                                aria-expanded={isOpen}
                                aria-controls={isOpen ? bodyId : undefined}
                                onClick={() => onToggle(row.category)}
                            >
                                <span className="rec-row-text">
                                    <strong>{row.label}</strong>
                                    <span className="rec-soft">
                                        {claims.length > 0 && `${plural(claims.length, 'claim')} · `}
                                        {limitText}
                                    </span>
                                    {!isOpen && claims.length > 0 && <span className="rec-soft rec-cut">{claims.map((claim) => claim.description).join(', ')}</span>}
                                    {missing > 0 && <span className="rec-badge">{missing === 1 ? 'Receipt missing' : `${missing} receipts missing`}</span>}
                                </span>
                                <span className="rec-row-end">
                                    <strong>{money(row.eligible)}</strong>
                                    {row.limit !== null && <span className="rec-soft">of {money(row.limit)}</span>}
                                    {row.limit !== null && (
                                        <span className="rec-bar" aria-hidden="true">
                                            <span className={left !== null && left <= 0 ? 'rec-bar--full' : undefined} style={{ width: `${(row.eligible / row.limit) * 100}%` }} />
                                        </span>
                                    )}
                                </span>
                                <span className="rec-arrow" aria-hidden="true">
                                    <ChevronRightIcon size={16} />
                                </span>
                            </button>
                            {isOpen && (
                                <div id={bodyId} className="rec-open">
                                    <p className="rec-soft">{category?.hint}</p>
                                    {claims.length > 0 && (
                                        <ul className="rec-list">
                                            {claims.map((claim) => (
                                                <ClaimRow
                                                    key={claim.id}
                                                    claim={claim}
                                                    count={counts.get(claim.id)!}
                                                    missingReceipt={isMissingReceipt(claim)}
                                                    onOpen={() => onOpenClaim(claim)}
                                                />
                                            ))}
                                        </ul>
                                    )}
                                    <button type="button" className="btn-secondary" aria-label={`Add a claim to ${row.label}`} onClick={() => onAdd(row.category)}>
                                        + Add claim here
                                    </button>
                                </div>
                            )}
                        </li>
                    );
                })}
                <li className="rec-static rec-total">
                    <strong>Total relief for {data.year}</strong>
                    <strong>{money(totalEligible)}</strong>
                </li>
            </ul>
            <button type="button" className="rec-link" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
                {showAll ? 'Hide reliefs you have not used' : 'See other reliefs you can claim'}
            </button>
        </>
    );
}
