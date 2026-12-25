import type { ReactNode } from 'react';
import type { Asset, CarServiceOverview, TaxReliefOverview, TripWithTotals } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { TAB_LABELS, type TabId } from '../../hooks/useSectionTab';
import { OPEN_TRIP_DAYS } from '../../utils/tripLog';
import { BoxIcon, CarIcon, PlaneIcon, ReceiptIcon } from '../icons';
import HomeCard from './HomeCard';
import { daysBetween, plural, shortDate } from './homeDates';
import type { CardData } from './useCardData';

type Fact = { value: string; sub: string; warn?: boolean };

/** The trip under way, else the next one, else the last one. */
function tripFact(trips: TripWithTotals[], today: string): Fact {
    const dated = trips
        .filter((trip) => trip.startDate !== null)
        .map((trip) => ({ name: trip.name, start: trip.startDate!, end: trip.endDate }))
        .sort((a, b) => a.start.localeCompare(b.start));
    const now = dated.find((trip) => trip.start <= today && trip.end !== null && trip.end >= today);
    if (now) return { value: now.name, sub: `On now, until ${shortDate(now.end!)}` };
    // No end date given: on now if it is the latest trip and began not long ago.
    const open = dated.filter((trip) => trip.start <= today).pop();
    if (open && open.end === null && daysBetween(open.start, today) <= OPEN_TRIP_DAYS) {
        return { value: open.name, sub: `On now, since ${shortDate(open.start)}` };
    }
    const next = dated.find((trip) => trip.start > today);
    if (next) {
        const days = daysBetween(today, next.start);
        return { value: next.name, sub: `Starts ${shortDate(next.start)}, in ${plural(days, 'day')}` };
    }
    const last = dated[dated.length - 1];
    return last ? { value: 'None planned', sub: `Last trip: ${last.name}` } : { value: 'None planned', sub: 'No trips yet' };
}

/** Due on the earlier of the date limit and the day the mileage is expected to get there. */
function carFact(car: CarServiceOverview, today: string): Fact {
    const next = car.summary.nextService;
    if (!next) return { value: 'Not known', sub: 'Add a service to see the next one' };
    const byKm = next.limitingFactor === 'km';
    const due = byKm ? next.predictedDate : next.byDate;
    const days = daysBetween(today, due);
    const km = `${next.byOdometerKm.toLocaleString('en-MY')} km`;
    let sub = days < 0 ? `Late by ${plural(-days, 'day')}` : 'Due today';
    if (days > 0) sub = byKm ? `In about ${plural(days, 'day')}, at ${km}` : `In ${plural(days, 'day')}, or at ${km} if sooner`;
    return {
        value: `${byKm ? 'About ' : ''}${shortDate(due)}${due.slice(0, 4) === today.slice(0, 4) ? '' : ` ${due.slice(0, 4)}`}`,
        sub,
        warn: days <= 30,
    };
}

interface Props {
    today: string;
    trips: CardData<TripWithTotals[]>;
    car: CardData<CarServiceOverview>;
    tax: CardData<TaxReliefOverview>;
    assets: CardData<Asset[]>;
}

export default function RecordsCard({ today, trips, car, tax, assets }: Props) {
    const formatMYR = useFormatMYR();
    const owned = (assets.data ?? []).filter((asset) => asset.status === 'active');

    const rows: { tab: TabId; label: string; icon: ReactNode; fact: Fact | null }[] = [
        {
            tab: 'trips',
            label: TAB_LABELS.trips,
            icon: <PlaneIcon size={18} />,
            fact: trips.data && tripFact(trips.data, today),
        },
        { tab: 'car', label: 'Car service', icon: <CarIcon size={18} />, fact: car.data && carFact(car.data, today) },
        {
            tab: 'tax',
            label: `Tax relief ${today.slice(0, 4)}`,
            icon: <ReceiptIcon size={18} />,
            fact: tax.data && {
                value: formatMYR(tax.data.summary.totalClaimed),
                sub: `${plural(tax.data.summary.claimCount, 'claim')} so far`,
            },
        },
        {
            tab: 'assets',
            label: TAB_LABELS.assets,
            icon: <BoxIcon size={18} />,
            fact: assets.data && {
                value: plural(owned.length, 'thing'),
                sub: `${formatMYR(owned.reduce((sum, asset) => sum + asset.purchaseValue, 0))} paid in total`,
            },
        },
    ];

    return (
        <HomeCard title="Records" sources={[trips, car, tax, assets]}>
            <ul className="home-rows">
                {rows
                    .filter((row) => row.fact !== null)
                    .map(({ tab, label, icon, fact }) => (
                        <li key={tab}>
                            <a className="home-row" href={`#${tab}`}>
                                <span className="home-row-icon">{icon}</span>
                                <span className="home-row-text">
                                    <span>{label}</span>
                                    <span className={fact!.warn ? 'home-small home-warn' : 'home-soft'}>{fact!.sub}</span>
                                </span>
                                <strong className="home-fact">{fact!.value}</strong>
                            </a>
                        </li>
                    ))}
            </ul>
        </HomeCard>
    );
}
