import { Router, type Request, type Response } from 'express';
import { loadPaymentAccounts, resolvePaymentMethod } from '../../agent/config/paymentMethods';
import { isIncomeInputError } from '../../agent/services/incomeService';
import { getPaymentAccountById, isValidStatementDay, updatePaymentAccount } from '../../agent/services/paymentAccountService';
import {
    getCardStatement,
    ignoreLine,
    isMissingTable,
    markEntry,
    payStatement,
    relabelStatements,
    saveDueDay,
    saveStatement,
    StatementError,
} from '../cardStatements';
import type { StatementLine } from '../statementMatch';
import { isNonEmptyString, isNonNegativeInteger, isPositiveNumber, isValidDate, parseIdParam } from '../validation';

const MAX_LINES = 500;

const isPeriod = (value: unknown): value is string =>
    typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const isMoney = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 1e9;

function parseLines(value: unknown): StatementLine[] | null {
    if (!Array.isArray(value) || value.length > MAX_LINES) return null;
    const lines = value.map((line): StatementLine | null =>
        line && isValidDate(line.date) && isMoney(line.amount) && line.amount !== 0 && typeof line.description === 'string'
            ? {
                  date: line.date,
                  description: line.description.trim().slice(0, 200),
                  amount: Math.round(line.amount * 100) / 100,
                  ...(line.ignored === true && { ignored: true }),
              }
            : null
    );
    return lines.every((line) => line !== null) ? lines : null;
}

const router = Router();

/** Runs a change, then answers with the statement as it is after it. */
function handle(change: (id: number, req: Request) => Promise<string | undefined>) {
    return async (req: Request, res: Response) => {
        try {
            const id = parseIdParam(String(req.params.id));
            if (!id) throw new StatementError('Invalid id');
            const period = await change(id, req);
            res.json(await getCardStatement(id, period));
        } catch (err) {
            if (err instanceof StatementError || isIncomeInputError(err)) {
                return res.status(400).json({ error: (err as Error).message });
            }
            console.error(`${req.method} /api/card-statements`, err);
            res.status(500).json({
                error: isMissingTable(err)
                    ? 'The database is not ready for this yet: run scripts/migrate-card-statements.sql'
                    : 'Something went wrong. Please try again.',
            });
        }
    };
}

function periodIn(body: { period?: unknown } | undefined): string {
    if (!isPeriod(body?.period)) throw new StatementError('Invalid statement');
    return body.period;
}

router.get('/:id', handle(async (_id, req) => (isPeriod(req.query.period) ? req.query.period : undefined)));

router.put('/:id/dates', handle(async (id, req) => {
    const { statementDay, dueDay } = req.body ?? {};
    if (!isValidStatementDay(statementDay)) throw new StatementError('Statement day must be from 1 to 31');
    if (dueDay != null && !isValidStatementDay(dueDay)) throw new StatementError('Payment day must be from 1 to 31');
    await saveDueDay(id, dueDay ?? null);
    const oldDay = (await getPaymentAccountById(id))?.statementDay;
    await updatePaymentAccount(id, { statementDay });
    if (oldDay != null) await relabelStatements(id, oldDay, statementDay);
    await loadPaymentAccounts();
    return undefined;
}));

router.put('/:id/statement', handle(async (id, req) => {
    const period = periodIn(req.body);
    const { bankTotal, lines } = req.body;
    if (bankTotal != null && !isMoney(bankTotal)) throw new StatementError('The total must be a number');
    const parsed = lines === undefined ? undefined : parseLines(lines);
    if (parsed === null) throw new StatementError('Some statement lines could not be read');
    await saveStatement(id, period, { bankTotal, lines: parsed });
    return period;
}));

router.put('/:id/lines/:index', handle(async (id, req) => {
    const period = periodIn(req.body);
    const index = Number(req.params.index);
    if (!isNonNegativeInteger(index) || typeof req.body.ignored !== 'boolean') throw new StatementError('Invalid line');
    await ignoreLine(id, period, index, req.body.ignored);
    return period;
}));

/** `period` is the statement on screen; `moveTo` puts the entry on another one, null where its date falls. */
router.put('/:id/entries', handle(async (id, req) => {
    const period = periodIn(req.body);
    const { key, checked, moveTo } = req.body;
    if (typeof key !== 'string' || !/^(expense|income):\d+$/.test(key)) throw new StatementError('Invalid entry');
    if (moveTo !== undefined) {
        if (moveTo !== null && !isPeriod(moveTo)) throw new StatementError('Invalid statement');
        await markEntry(id, key, { period: moveTo });
    } else {
        if (typeof checked !== 'boolean') throw new StatementError('Invalid entry');
        await markEntry(id, key, { checked });
    }
    return period;
}));

router.post('/:id/payments', handle(async (id, req) => {
    const period = periodIn(req.body);
    const { date, amount, from } = req.body;
    if (!isValidDate(date)) throw new StatementError('Enter the payment date');
    if (!isPositiveNumber(amount)) throw new StatementError('Enter an amount above 0');
    if (!isNonEmptyString(from) || !resolvePaymentMethod(from)) throw new StatementError('Pick the account you paid from');
    await payStatement(id, { period, date, amount: Math.round(amount * 100) / 100, from });
    return period;
}));

export default router;
