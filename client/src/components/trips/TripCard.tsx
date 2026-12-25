import type { TripWithTotals } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { tripBadge, tripDatesText, tripLength } from '../../utils/tripLog';
import { plural } from '../bills/billsFormat';
import { PlaneIcon } from '../icons';

interface Props {
    trip: TripWithTotals;
    today: string;
    active: boolean;
    onOpen: () => void;
}

export default function TripCard({ trip, today, active, onOpen }: Props) {
    const money = useFormatMYR();
    const badge = tripBadge(trip, today);
    const days = tripLength(trip);
    return (
        <button type="button" id={`trip-${trip.id}`} className="trip-card" aria-pressed={active} onClick={onOpen}>
            <span className="trip-card-banner">
                <PlaneIcon size={26} />
                {badge && <span className="trip-badge">{badge}</span>}
            </span>
            <span className="trip-card-body">
                <strong className="trip-card-name">{trip.name}</strong>
                <span className="rec-soft">
                    {tripDatesText(trip)}
                    {days !== null && ` · ${plural(days, 'day')}`}
                </span>
                <strong className="trip-card-total">{money(trip.spentMyr)}</strong>
            </span>
        </button>
    );
}
