import type { CardStatement } from '../../api';
import { useFormatMYR } from '../../hooks/useAmountVisibility';
import { CardIcon } from '../icons';
import { cardAmount, cardBillStatus, isCardToPay, shortDate } from './billsFormat';
import { StatusChip } from './StatusMark';

/** A card statement on the day it has to be paid. */
export default function CardPaymentRow({ card }: { card: CardStatement }) {
    const formatMYR = useFormatMYR();
    const toPay = isCardToPay(card);
    const isOpen = card.status === 'open';
    const label = !toPay ? (card.status === 'past' ? 'Part paid' : 'Paid') : card.status === 'late' ? 'Late' : 'Due';

    return (
        <li className="bills-row">
            <div className="bills-row-main">
                <span className="bills-row-icon">
                    <CardIcon size={18} />
                </span>
                <div className="bills-row-text">
                    <span className="bills-name">Pay {card.name}</span>
                    <span className="bills-sub">
                        Statement {shortDate(card.periodStart)} to {shortDate(card.closeDate)}
                        {isOpen && ', still open'}
                        {toPay && card.paid > 0 && `. ${formatMYR(card.paid)} paid so far`}
                    </span>
                </div>
                <span className="bills-amount">
                    {toPay && isOpen && 'about '}
                    {formatMYR(cardAmount(card))}
                </span>
            </div>
            <div className="bills-row-foot">
                <StatusChip status={cardBillStatus(card)} label={label} />
                <a className="bills-manage" href={`#accounts/${card.accountId}.${card.period}`}>
                    {toPay && !isOpen ? 'Check and pay' : 'See statement'}
                </a>
            </div>
        </li>
    );
}
