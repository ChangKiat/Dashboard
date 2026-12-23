// Self-check for statement dates and line matching, no database: npx tsx scripts/test-card-statements.ts
import assert from 'node:assert/strict';
import { periodOfCharge, periodOfPayment } from '../server/cardStatements';
import { likeness, matchLines, type MatchEntry, type StatementLine } from '../server/statementMatch';
import { parseStatementText } from '../client/src/utils/statementText';
import { dueDateAfter, statementPeriodToDateRange } from '../server/statementPeriod';

const line = (date: string, description: string, amount: number, ignored?: boolean): StatementLine => ({ date, description, amount, ignored });
const entry = (key: string, date: string, description: string, amount: number): MatchEntry => ({ key, date, description, amount });
const states = (...args: Parameters<typeof matchLines>) => matchLines(...args).map((m) => `${m.state}:${m.key ?? ''}`);

// Every day lands on exactly one statement, whatever the statement day, short months included.
for (let day = 1; day <= 31; day++) {
    for (let n = 0; n < 800; n++) {
        const date = new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);
        const period = periodOfCharge(day, date);
        const { start, end } = statementPeriodToDateRange(period, day);
        assert.ok(date >= start && date <= end, `${date} day ${day} in ${period}`);
        const paid = statementPeriodToDateRange(periodOfPayment(day, date), day).end;
        assert.ok(paid <= date, `payment ${date} day ${day}`);
    }
}
assert.equal(periodOfPayment(23, '2026-12-22'), '2026-12'); // paid on the closing day
assert.equal(periodOfPayment(23, '2026-12-21'), '2026-11');

assert.equal(dueDateAfter('2026-12-22', 11), '2027-01-11');
assert.equal(dueDateAfter('2026-12-11', 31), '2026-12-31');
assert.equal(dueDateAfter('2027-01-31', 30), '2027-02-28');

// Two at one price: the nearest date and the like name win, and each entry is used once.
assert.deepEqual(
    states(
        [line('2026-12-05', 'GRAB*RIDE KUALA LUMPUR', 12), line('2026-12-03', 'STARBUCKS KLCC', 12), line('2026-12-06', 'GRAB', 12)],
        [entry('a', '2026-12-03', 'Starbucks', 12), entry('b', '2026-12-05', 'Grab to work', 12)],
        [], []
    ),
    ['matched:b', 'matched:a', 'missing:']
);
// A refund never matches a purchase; a payment is not a missing refund.
assert.deepEqual(
    states(
        [line('2026-12-05', 'SHOPEE', -20), line('2026-12-02', 'PAYMENT - THANK YOU', -500), line('2026-12-20', 'CASHBACK', -5), line('2026-12-21', 'PAYMENT RECEIVED', -9)],
        [entry('a', '2026-12-05', 'Shopee', 20), entry('c', '2026-12-20', 'Cashback', -5)],
        [], [entry('p', '2026-12-02', 'Payment to card', -500)]
    ),
    ['missing:', 'payment:p', 'matched:c', 'payment:']
);
// On the next statement; another amount with a like name; a foreign price a little off; a line set aside.
assert.deepEqual(
    states(
        [line('2026-12-23', 'LOTUS', 88), line('2026-12-10', 'PETRONAS KLANG', 61), line('2026-12-11', 'CLAUDE.AI SUBSCRIPTION', 449.9), line('2026-12-11', 'FEE', 1, true)],
        [entry('p', '2026-12-10', 'Petronas', 60), entry('c', '2026-12-10', 'Claude AI', 455.28)],
        [entry('l', '2026-12-22', 'Lotus groceries', 88)], []
    ),
    ['elsewhere:l', 'amount:p', 'amount:c', 'ignored:']
);
assert.equal(likeness('123 456', '123'), 0);
// A refund is not a card payment, even when it says so.
assert.deepEqual(states([line('2026-12-08', 'SHOPEE PAYMENT REFUND', -45)], [], [], []), ['missing:']);
// The first line gives up its nearest entry, because the second fits no other.
assert.deepEqual(
    states([line('2026-12-04', 'PARKING', 5), line('2026-12-14', 'PARKING', 5)], [entry('a', '2026-12-01', 'Parking', 5), entry('b', '2026-12-05', 'Parking', 5)], [], []),
    ['matched:a', 'matched:b']
);

const read = parseStatementText(
    [
        'STATEMENT DATE 22 DEC 2026', 'PREVIOUS BALANCE 5,224.07', '21 NOV 23 NOV GRAB RIDES KUALA LUMPUR MY 12.50',
        '04DEC LOTUS KLANG 1,088.20', '05/12 06/12 CLAUDE.AI SUBSCRIPTION USD 100.00 449.90', '02 DEC PAYMENT - THANK YOU 5,224.07CR',
        '10-12-2026 CASHBACK -5.00', '21 MARKET STREET CAFE', '12 DEC SHOPEE MALAYSIA', 'KUALA LUMPUR 31.00', '02 JAN OLD YEAR FEE 1.00',
        '99 DEC BROKEN 3.00', 'MINIMUM PAYMENT DUE 50.00', 'NEW BALANCE RM 1,576.60', '2026-12-15 KEDAI KOPI (RM 4.00)',
    ].join('\n'),
    '2026-12-22'
);
assert.deepEqual(read.lines, [
    { date: '2026-11-21', description: 'GRAB RIDES KUALA LUMPUR MY', amount: 12.5 },
    { date: '2026-12-04', description: 'LOTUS KLANG', amount: 1088.2 },
    { date: '2026-12-05', description: 'CLAUDE.AI SUBSCRIPTION USD 100.00', amount: 449.9 },
    { date: '2026-12-02', description: 'PAYMENT - THANK YOU', amount: -5224.07 },
    { date: '2026-12-10', description: 'CASHBACK', amount: -5 },
    { date: '2026-12-12', description: 'SHOPEE MALAYSIA KUALA LUMPUR', amount: 31 },
    { date: '2027-01-02', description: 'OLD YEAR FEE', amount: 1 },
    { date: '2026-12-15', description: 'KEDAI KOPI', amount: -4 },
]);
assert.equal(read.total, 1576.6);
assert.deepEqual(read.skipped, ['99 DEC BROKEN 3.00']);
const readRows = (...rows: string[]) => parseStatementText(rows.join('\n'), '2026-12-22');
// A foreign price is not the RM amount, wherever the RM amount stands.
for (const rows of [
    ['04 DEC 05 DEC OPENAI USD 20.00', '94.50'],
    ['04 DEC 05 DEC OPENAI', 'USD 20.00', '94.50'],
    ['04 DEC 05 DEC OPENAI 94.50 USD 20.00'],
]) {
    assert.deepEqual(readRows(...rows).lines, [{ date: '2026-12-04', description: 'OPENAI USD 20.00', amount: 94.5 }]);
}
assert.equal(readRows('04 DEC OPENAI USD 20.00', '05 DEC GRAB 9.00').skipped.length, 1);
// One cell on each row.
assert.deepEqual(readRows('04 DEC 05 DEC', 'SHOPEE', 'KUALA LUMPUR MY', '12.00', '05 DEC GRAB 9.00').lines.map((l) => l.amount), [12, 9]);
// The statement's own total, not an instalment plan's; its summary rows are no purchases.
assert.equal(readRows('STATEMENT BALANCE 1,234.50', 'INSTALMENT PLAN TOTAL OUTSTANDING BALANCE 900.00', 'Total amount RM 80.00').total, 1234.5);
assert.deepEqual(readRows('22 DEC 2026 11 JAN 2027 RM 5,000.00 RM 250.00', '23 NOV 2026 - 22 DEC 2026', 'RM 1,234.50').lines, []);
assert.deepEqual(
    parseStatementText('22 NOV PREVIOUS BALANCE 9.00\n01 DEC NEW BALANCE KLCC 299.00', '2026-12-22').lines.map((l) => l.description),
    ['NEW BALANCE KLCC']
);
// A statement that closes in January still puts December lines in December.
assert.equal(parseStatementText('28 DEC GRAB 9.00', '2027-01-22').lines[0].date, '2026-12-28');
console.log('Card statement checks passed');
