import { config } from 'dotenv';
import { existsSync } from 'fs';
import { join, resolve } from 'path';

config({ path: resolve(__dirname, '../.env') });

import cookieParser from 'cookie-parser';
import express from 'express';
import { requireAuth, requireDataAccess } from './auth';
import { refuseOtherSites, securityHeaders } from './requestGuards';
import authRouter from './routes/auth';
import profileRouter from './routes/profile';
import expensesRouter from './routes/expenses';
import incomesRouter from './routes/incomes';
import cardStatementsRouter from './routes/cardStatements';
import paymentAccountsRouter from './routes/paymentAccounts';
import workoutsRouter from './routes/workouts';
import nutritionRouter from './routes/nutrition';
import syncRouter from './routes/sync';
import tripsRouter from './routes/trips';
import investmentsRouter from './routes/investments';
import interestSchedulesRouter from './routes/interestSchedules';
import carServiceRouter from './routes/carService';
import taxReliefRouter from './routes/taxRelief';
import assetsRouter from './routes/assets';
import schedulerRouter from './routes/scheduler';
import { isSchedulerEnabled, startScheduler } from './dailyJobs';
import { findOwnerUser } from './users';

const app = express();
const PORT = Number(process.env.PORT) || 3001;

app.disable('x-powered-by');
app.use(securityHeaders);
app.use('/api', refuseOtherSites);
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
    const hasDb = Boolean(process.env.DATABASE_URL);
    const hasUser = Boolean(process.env.TELEGRAM_USER_ID);
    res.json({
        ok: hasDb,
        database: hasDb ? 'configured' : 'missing DATABASE_URL',
        telegramUser: hasUser ? 'configured' : 'missing TELEGRAM_USER_ID',
        scheduler: isSchedulerEnabled() ? 'on' : 'off',
    });
});

app.use('/api/auth', authRouter);
app.use('/api/profile', requireAuth, profileRouter);
app.use('/api/expenses', requireAuth, requireDataAccess, expensesRouter);
app.use('/api/incomes', requireAuth, requireDataAccess, incomesRouter);
app.use('/api/payment-accounts', requireAuth, requireDataAccess, paymentAccountsRouter);
app.use('/api/card-statements', requireAuth, requireDataAccess, cardStatementsRouter);
app.use('/api/investments', requireAuth, requireDataAccess, investmentsRouter);
app.use('/api/interest-schedules', requireAuth, requireDataAccess, interestSchedulesRouter);
app.use('/api/workouts', requireAuth, requireDataAccess, workoutsRouter);
app.use('/api/nutrition', requireAuth, requireDataAccess, nutritionRouter);
app.use('/api/sync-status', requireAuth, requireDataAccess, syncRouter);
app.use('/api/trips', requireAuth, requireDataAccess, tripsRouter);
app.use('/api/car-service', requireAuth, requireDataAccess, carServiceRouter);
app.use('/api/tax-relief', requireAuth, requireDataAccess, taxReliefRouter);
app.use('/api/assets', requireAuth, requireDataAccess, assetsRouter);
// Bearer SCHEDULER_SECRET instead of the session cookie: called by a cron service, not the browser.
app.use('/api/scheduler', schedulerRouter);

const clientDist = resolve(__dirname, '../dist-client');
if (existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api).*/, (_req, res) => {
        res.sendFile(join(clientDist, 'index.html'));
    });
}

// Checks that the database answers and has the users table before taking requests.
findOwnerUser()
    .then((owner) => {
        if (!owner) console.warn('No account is linked to TELEGRAM_USER_ID, so the bot does not know its owner. The Dashboard works without it.');
        // BIND_HOST=127.0.0.1 on the server: only the web server in front of it can connect. Unset = every address.
        const server = app.listen({ port: PORT, host: process.env.BIND_HOST || undefined }, () => {
            console.log(`Dashboard API running at http://localhost:${PORT}`);
            startScheduler();
        });

        server.on('error', (err: NodeJS.ErrnoException) => {
            if (err.code === 'EADDRINUSE') {
                console.error(
                    `Port ${PORT} is already in use by another process. Stop the old Dashboard API (e.g. prior npm run dev) and restart.`
                );
                process.exit(1);
            }
            throw err;
        });
    })
    .catch((err) => {
        console.error('Failed to load startup config:', err);
        process.exit(1);
    });
