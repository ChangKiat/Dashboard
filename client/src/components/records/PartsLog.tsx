import type { CarServiceVisit } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { spanText, type CarPart } from '../../utils/carParts';
import { plural } from '../bills/billsFormat';
import { ChevronRightIcon } from '../icons';
import Facts from './Facts';
import { kmText, longDate } from './recordsFormat';

interface Props {
    parts: CarPart[];
    today: string;
    latestOdometerKm: number | null;
    /** The part showing its history. */
    open: string | null;
    onToggle: (key: string) => void;
    onOpenVisit: (visit: CarServiceVisit) => void;
}

const daysSince = (date: string, today: string) => Math.max(0, Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000));

/** Every part and job: when it was last done, what it cost, and all the times before. */
export default function PartsLog({ parts, today, latestOdometerKm, open, onToggle, onOpenVisit }: Props) {
    const money = useFormatMYR();
    return (
        <ul className="rec-list">
            {parts.map((part) => {
                const [last] = part.times;
                const isOpen = open === part.key;
                const bodyId = `part-${part.key}`;
                const kmAgo = latestOdometerKm !== null && last.visit.odometerKm !== null ? latestOdometerKm - last.visit.odometerKm : null;
                const days = daysSince(last.visit.date, today);
                const ago = days === 0 ? 'Today' : `${spanText(days)} ago`;
                const usual = [part.everyKm !== null && kmText(part.everyKm), part.everyDays !== null && spanText(Math.round(part.everyDays))].filter(Boolean);
                return (
                    <li key={part.key}>
                        <button type="button" className="rec-row" aria-expanded={isOpen} aria-controls={isOpen ? bodyId : undefined} onClick={() => onToggle(part.key)}>
                            <span className="rec-row-text">
                                <strong>{part.name}</strong>
                                <span className="rec-soft">
                                    Last done {longDate(last.visit.date)}
                                    {last.visit.odometerKm !== null && ` at ${kmText(last.visit.odometerKm)}`}
                                </span>
                            </span>
                            <span className="rec-row-end">
                                <strong>{money(last.amount)}</strong>
                                <span className="rec-soft">{plural(part.times.length, 'time')}</span>
                            </span>
                            <span className="rec-arrow" aria-hidden="true">
                                <ChevronRightIcon size={16} />
                            </span>
                        </button>
                        {isOpen && (
                            <div id={bodyId} className="rec-open">
                                <Facts
                                    facts={[
                                        { label: 'Last done', value: ago, note: kmAgo !== null && kmAgo > 0 && `${kmText(kmAgo)} before your latest reading` },
                                        usual.length > 0 && { label: 'Usually every', value: usual.join(' or ') },
                                        { label: 'Total paid', value: money(part.total) },
                                        { label: 'Type', value: part.category },
                                    ]}
                                />
                                <ul className="rec-list" aria-label={`Every time: ${part.name}`}>
                                    {part.times.map(({ visit, amount, kmSince, daysSince: gap, change }) => (
                                        <li key={visit.id}>
                                            <button type="button" className="rec-row" onClick={() => onOpenVisit(visit)}>
                                                <span className="rec-row-text">
                                                    <strong>{longDate(visit.date)}</strong>
                                                    <span className="rec-soft">
                                                        {[visit.notes || visit.visitType, visit.odometerKm !== null && kmText(visit.odometerKm)].filter(Boolean).join(' · ')}
                                                    </span>
                                                    {gap !== null && (
                                                        <span className="rec-soft">
                                                            {[kmSince !== null && kmText(kmSince), spanText(gap)].filter(Boolean).join(' and ')} after the time before
                                                        </span>
                                                    )}
                                                </span>
                                                <span className="rec-row-end">
                                                    <strong>{money(amount)}</strong>
                                                    {change !== null && change !== 0 && (
                                                        <span className="rec-soft">
                                                            {money(Math.abs(change))} {change > 0 ? 'more' : 'less'}
                                                        </span>
                                                    )}
                                                </span>
                                                <ChevronRightIcon size={16} />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
