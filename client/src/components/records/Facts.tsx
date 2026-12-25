import { Fragment, type ReactNode } from 'react';

export interface Fact {
    label: string;
    value: ReactNode;
    note?: ReactNode;
}

/** What is known about one record. Facts without a value are left out. */
export default function Facts({ facts }: { facts: (Fact | false | null)[] }) {
    return (
        <dl className="rec-facts">
            {facts.map(
                (fact) =>
                    fact && (
                        <Fragment key={fact.label}>
                            <dt>{fact.label}</dt>
                            <dd>
                                {fact.value}
                                {fact.note && <span className="rec-soft">{fact.note}</span>}
                            </dd>
                        </Fragment>
                    )
            )}
        </dl>
    );
}
