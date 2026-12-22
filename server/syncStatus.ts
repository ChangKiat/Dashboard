import { and, count, eq, gte, lte, max } from 'drizzle-orm';
import { requireDb } from '../agent/db/client';
import { ownedBy } from '../agent/db/owner';
import {
    bodyWeightLogs,
    expenses,
    fixedExpenses,
    incomes,
    interestSchedules,
    meals,
    userSettings,
    workouts,
} from '../agent/db/schema';
import { parseMonth } from './dateUtils';
import { getTelegramUserId } from './telegramUser';

export type SyncScope = 'expenses' | 'health';

function stat(countVal: number | null, maxId: number | null): string {
    return `${countVal ?? 0}:${maxId ?? 0}`;
}

export async function getExpensesSyncFingerprint(month: string): Promise<string> {
    const { start, end } = parseMonth(month);
    const dateRange = and(ownedBy(expenses), gte(expenses.date, start), lte(expenses.date, end));
    const incomeDateRange = and(ownedBy(incomes), gte(incomes.date, start), lte(incomes.date, end));

    const db = requireDb();
    const userId = getTelegramUserId();

    const [expRow, incRow, fixRow, intRow, settings] = await Promise.all([
        db
            .select({ count: count(), maxId: max(expenses.id) })
            .from(expenses)
            .where(dateRange),
        db
            .select({ count: count(), maxId: max(incomes.id) })
            .from(incomes)
            .where(incomeDateRange),
        db
            .select({ count: count(), maxId: max(fixedExpenses.id) })
            .from(fixedExpenses)
            .where(and(ownedBy(fixedExpenses), eq(fixedExpenses.active, true))),
        db
            .select({ count: count(), maxId: max(interestSchedules.id) })
            .from(interestSchedules)
            .where(and(ownedBy(interestSchedules), eq(interestSchedules.active, true))),
        db
            .select({ salaryAfterTax: userSettings.salaryAfterTax })
            .from(userSettings)
            .where(eq(userSettings.telegramUserId, userId))
            .limit(1),
    ]);

    const expStats = stat(expRow[0]?.count ?? 0, expRow[0]?.maxId ?? 0);
    const incStats = stat(incRow[0]?.count ?? 0, incRow[0]?.maxId ?? 0);
    const fixStats = stat(fixRow[0]?.count ?? 0, fixRow[0]?.maxId ?? 0);
    const intStats = stat(intRow[0]?.count ?? 0, intRow[0]?.maxId ?? 0);
    const salary = settings[0]?.salaryAfterTax ?? '0';
    return `exp:${expStats}|inc:${incStats}|fix:${fixStats}|int:${intStats}|sal:${salary}`;
}

export async function getHealthSyncFingerprint(month: string): Promise<string> {
    const { start, end } = parseMonth(month);
    const userId = getTelegramUserId();

    const workoutRange = and(
        eq(workouts.telegramUserId, userId),
        gte(workouts.date, start),
        lte(workouts.date, end)
    );
    const mealRange = and(
        eq(meals.telegramUserId, userId),
        gte(meals.date, start),
        lte(meals.date, end)
    );
    const weightRange = and(
        eq(bodyWeightLogs.telegramUserId, userId),
        gte(bodyWeightLogs.date, start),
        lte(bodyWeightLogs.date, end)
    );

    const db = requireDb();

    const [workoutRow, mealRow, weightRow, settings] = await Promise.all([
        db
            .select({ count: count(), maxId: max(workouts.id) })
            .from(workouts)
            .where(workoutRange),
        db
            .select({ count: count(), maxId: max(meals.id) })
            .from(meals)
            .where(mealRange),
        db
            .select({ count: count(), maxId: max(bodyWeightLogs.id) })
            .from(bodyWeightLogs)
            .where(weightRange),
        db
            .select({
                dailyCalorieTarget: userSettings.dailyCalorieTarget,
                dailyProteinTargetG: userSettings.dailyProteinTargetG,
                dailyCarbsTargetG: userSettings.dailyCarbsTargetG,
                dailyFatTargetG: userSettings.dailyFatTargetG,
                bodyWeightKg: userSettings.bodyWeightKg,
            })
            .from(userSettings)
            .where(eq(userSettings.telegramUserId, userId))
            .limit(1),
    ]);

    const workoutStats = stat(workoutRow[0]?.count ?? 0, workoutRow[0]?.maxId ?? 0);
    const mealStats = stat(mealRow[0]?.count ?? 0, mealRow[0]?.maxId ?? 0);
    const weightStats = stat(weightRow[0]?.count ?? 0, weightRow[0]?.maxId ?? 0);
    const s = settings[0];
    const targets = s
        ? `${s.dailyCalorieTarget}:${s.dailyProteinTargetG}:${s.dailyCarbsTargetG}:${s.dailyFatTargetG}:${s.bodyWeightKg ?? ''}`
        : '0:0:0:0:';

    return `wkt:${workoutStats}|meal:${mealStats}|bw:${weightStats}|tgt:${targets}`;
}

export async function getSyncFingerprint(month: string, scope: SyncScope): Promise<string> {
    if (scope === 'expenses') return getExpensesSyncFingerprint(month);
    return getHealthSyncFingerprint(month);
}
