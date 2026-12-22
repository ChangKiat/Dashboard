# Personal Dashboard

Charts for daily expenses, workouts, and meal macros. Reads data from your [AI Agent](../AI%20Agent) Supabase database via a local Express API.

For a fuller product/architecture summary, see [docs/PROJECT_OVERVIEW.md](docs/PROJECT_OVERVIEW.md).

## Setup

1. Install dependencies:
  ```bash
   npm install
  ```
2. Copy environment variables:
  ```bash
   cp .env.example .env
  ```
3. Fill in `.env`:
  - `DATABASE_URL` — copy from your AI Agent `.env`
  - `TELEGRAM_USER_ID` — optional: your Telegram user ID (`ctx.from.id` from the bot), for the bot and for reports
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `AUTH_ALLOWED_EMAILS` — Google sign-in (below)
  - `AUTH_SESSION_SECRET` — long random string (cookie signing)

## Google sign-in

Anyone who gets past Google can create an account, but only two lists of Google emails (comma-separated) open the dashboard. Everyone else sees just their profile page.

- `AUTH_ALLOWED_EMAILS`: the owner. The first listed one to sign in is also linked to `TELEGRAM_USER_ID`.
- `DATA_ACCESS_EMAILS`: other people, each with their own separate data. They start with preset budgets and payment accounts.

Telegram is optional: connecting it on the profile page adds the bot's reports, and disconnecting it does not close the dashboard. The bot itself still answers only the owner.

Sessions last 14 days. To give or take away access, change the list and restart the server; the person's data stays. Changing `AUTH_SESSION_SECRET` signs everyone out.

1. In [Google Cloud Console](https://console.cloud.google.com/), pick a project (the one with the bot's Calendar service account works) and open **Google Auth Platform** (search for it; **APIs & Services → OAuth consent screen** opens it too). If it isn't set up yet, click **Get started**, enter an app name and your email, and pick **External** for the audience. A personal Gmail account can only pick External.
2. **Branding**: the **App name** is what Google's sign-in page shows ("to continue to …"), so name it something like Personal Dashboard.
3. **Audience**: leave **Publishing status** on **Testing**, and add your Google account under **Test users → + Add users**. While it's in Testing, only test users get past Google, so only they can create an account.
4. **Clients → + Create client**, application type **Web application**. Under **Authorized redirect URIs** add:
   - `http://localhost:5173/api/auth/google/callback` (development)
   - `https://<your-app>.onrender.com/api/auth/google/callback` (deployed)

   Click **Create** and copy the client secret right away: the console shows it only once. If you lose it, open the client and add a new secret.
5. Put the client ID and secret in `.env` and on Render as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Set `GOOGLE_REDIRECT_URI` to the redirect URI for that place: the localhost one in `.env`, the Render one on Render.
6. Set `AUTH_ALLOWED_EMAILS` to your Google email (the owner's account) and `AUTH_SESSION_SECRET` to the output of `openssl rand -hex 32`.

**Data Access** needs nothing added: sign-in asks Google only for your email (`openid email`).

Auth endpoints: `GET /api/auth/me`, `GET /api/auth/google` (starts sign-in), `GET /api/auth/google/callback` (Google returns here), `POST /api/auth/logout`.

## Run (development)

Start both API and frontend:

```bash
npm run dev
```

Or in separate terminals:

```bash
npm run dev:server   # http://localhost:3001
npm run dev:client   # http://localhost:5173 (proxies /api to server)
```

Open [http://localhost:5173](http://localhost:5173)

## Daily jobs (scheduler)

The server runs the jobs the Telegram bot used to run with node-cron ([server/dailyJobs.ts](server/dailyJobs.ts)), all in Asia/Kuala_Lumpur time, for each account in turn, with that account's own job times and data. Reports go through the bot to the Telegram that account connected; an account without Telegram still gets its bills and interest logged, but no messages. Problems with the scheduler itself go to `TELEGRAM_USER_ID`:

- 9:00 fixed bills, with unit trust buys, funding transfers and loan payments
- 9:00 interest accrual
- 21:30 check-in ([server/nightlyCheckIn.ts](server/nightlyCheckIn.ts)): today's calories and protein against your targets, spending by category (plus any category you spent in today that is at 80% of its monthly budget or more), workouts and steps. Nothing is sent on a day with nothing logged, and a missed evening is skipped, not sent the next day.

Nothing waits for an exact minute, because a free host may be asleep at 9:00. The server checks for due jobs when it starts, every 5 minutes while it's up, and on `POST /api/scheduler/run`. The `scheduled_job_runs` table (`AI Agent/scripts/migrate-scheduled-job-runs.sql`) keeps one row per account, job and day, so a day never runs twice. When the server was down, it catches up the bills and interest of up to 7 missed days, each dated on its own day. A failed day is retried twice, 30 minutes apart.

To turn it on:

1. Run `migrate-scheduled-job-runs.sql` once (the Supabase SQL editor works), then `migrate-per-user-jobs.sql` after the multi-user migrations. A database made with the current `init-db.sql` needs neither.
2. On the deployed server only, set `SCHEDULER_ENABLED=1`, `SCHEDULER_SECRET` (`openssl rand -hex 32`) and `TELEGRAM_BOT_TOKEN` (the same token as the AI Agent).
3. If the host sleeps when idle (Render free plan), have something wake it at 9:05 and 21:35. Waking it is enough: the server runs the due jobs as soon as it starts, so a plain `GET /api/health` will do, and the cron service never needs `SCHEDULER_SECRET`.
   - **Use [cron-job.org](https://cron-job.org)** (free, runs on the minute). Create a cron job with the URL `https://<your-app>.onrender.com/api/health`, a custom schedule of `5,35 9,21,22 * * *` and the time zone Asia/Kuala_Lumpur. That covers 9:05 and 21:35 with retries; the extra pings never run a day twice. If cron-job.org reports a timeout, that's fine: Render takes about 30 seconds to wake, longer than cron-job.org waits, and the request still wakes it.
   - The GitHub Actions Daily jobs workflow can be run manually with the repository secrets `DASHBOARD_URL` and `SCHEDULER_SECRET`.
4. Check that `GET /api/health` shows `"scheduler": "on"`.

## API endpoints


| Endpoint                                   | Description                                         |
| ------------------------------------------ | --------------------------------------------------- |
| `GET /api/health`                          | Config status                                       |
| `POST /api/scheduler/run`                  | Run the due daily jobs (`Authorization: Bearer <SCHEDULER_SECRET>`) |
| `GET /api/expenses/daily?start=&end=`      | Daily spending series                               |
| `GET /api/expenses/categories?start=&end=` | Category breakdown                                  |
| `GET /api/expenses/overview?month=`        | Monthly budget overview (tables, charts, totals)    |
| `GET /api/expenses/transactions?month=`    | Transaction log for the selected month              |
| `POST /api/expenses/transactions`          | Create a variable expense transaction (optional `reimbursements` for shared bills) |
| `PATCH /api/expenses/transactions/:id`     | Update a variable expense transaction               |
| `DELETE /api/expenses/transactions/:id`    | Delete a variable expense transaction               |
| `GET /api/expenses/fixed`                  | Active fixed/recurring expenses                     |
| `POST /api/expenses/fixed`                 | Create a fixed expense                              |
| `PATCH /api/expenses/fixed/:id`            | Update a fixed expense                              |
| `DELETE /api/expenses/fixed/:id`           | Deactivate a fixed expense                          |
| `GET /api/incomes/transactions?month=`   | Income log for the selected month                   |
| `GET /api/incomes/daily?start=&end=`       | Daily income series                                 |
| `POST /api/incomes/transactions`           | Create an income entry (claim, transfer, etc.)      |
| `PATCH /api/incomes/transactions/:id`    | Update an income entry                              |
| `DELETE /api/incomes/transactions/:id`   | Delete an income entry                              |
| `GET /api/workouts/daily?start=&end=`      | Sessions and sets per day                           |
| `GET /api/workouts/exercises?start=&end=`  | Top exercises and weight trend                      |
| `GET /api/workouts/prs`                    | All-time personal records (max weight per exercise) |
| `GET /api/workouts/history?start=&end=`    | Detailed workout log for date range                 |
| `POST /api/workouts`                       | Create a workout entry (optional `sessionId`, `sessionLabel`; label alone creates a new session) |
| `PATCH /api/workouts/:id`                  | Update a workout entry (including session fields) |
| `DELETE /api/workouts/:id`                 | Delete a workout entry                              |
| `GET /api/nutrition/daily?start=&end=`     | Daily macros vs targets                             |
| `GET /api/nutrition/settings`              | Nutrition targets + body weight                     |
| `PATCH /api/nutrition/settings`            | Update nutrition targets / body weight              |
| `GET /api/nutrition/meals?start=&end=`     | Meal log for date range                             |
| `POST /api/nutrition/meals`                | Create a meal entry                                 |
| `PATCH /api/nutrition/meals/:id`           | Update a meal entry                                 |
| `DELETE /api/nutrition/meals/:id`          | Delete a meal entry                                 |
| `GET /api/investments/accounts/:id/portfolio` | Holdings, events, cost/NAV summary for an investment account |
| `POST /api/investments/instruments`        | Create instrument (equity / fund / fd / other)      |
| `PATCH /api/investments/instruments/:id`   | Update instrument metadata / price / FD fields      |
| `DELETE /api/investments/instruments/:id`  | Soft-deactivate an instrument                       |
| `POST /api/investments/events/buy`         | Record buy + open lot (optional cash sync expense)  |
| `POST /api/investments/events/sell`        | Record sell FIFO (optional cash sync income)        |
| `POST /api/investments/events/dividend`    | Record dividend (credits income)                    |
| `POST /api/investments/events/interest`    | Record interest (optional cash sync)                |
| `POST /api/investments/events/price-mark`  | Set last price for unrealized P&L                   |
| `POST /api/investments/instruments/:id/accrue-fd` | Accrue FD interest from rate (or amount override) |


Date params use `YYYY-MM-DD`. Defaults to the last 30 days (Asia/Kuala_Lumpur).

The bot and the Dashboard share one database, and its schema and every migration live in [`AI Agent/scripts/`](../AI%20Agent/scripts). A new database runs `init-db.sql`, then this repo's own table scripts (listed in the AI Agent README, step 3), and last `migrate-owner-required.sql`; run that one again after adding any of these tables later, because it makes the database refuse rows without an owner. An existing one runs the missing `migrate-*.sql` files in the order listed in the AI Agent README (step 3, "Upgrading an existing database"). The Car tab requires `AI Agent/scripts/migrate-car-service.sql` followed by `AI Agent/scripts/migrate-car-service-visit-type.sql` and `AI Agent/scripts/migrate-car-repair-odometer.sql`. [`scripts/seed-car-service-visits.sql`](scripts/seed-car-service-visits.sql) is an optional seed of past car service visits: run it once, after `migrate-data-ownership.sql`, and first name the account it is for as the top of the file shows (a re-run skips visits that already exist).

## Expenses tab layout

Top to bottom:

1. Summary cards — salary, amount can use, fixed total, budget, actual spend
2. Variable budget cards with totals summary (full width, responsive grid)
3. Spending calendar + day detail panel (combined net spend / income stat, side-by-side expense and income tables with per-day CRUD)
4. Fixed expenses table (add/edit/delete)

Transactions and income are viewed, added, and edited per day via the spending calendar day panel. Expense create supports optional shared-bill reimbursements (`reimbursements: [{ source, amount }]`), which create linked `Transfer` income rows and reduce your net cost. Income categories: Claim (medical/OT), Transfer (bill share), Salary, Other.

Variable expense categories and salary come from the AI Agent database (`budgets` table and `user_settings.salary_after_tax`). The API loads categories at startup via `loadExpenseCategories()`.

## Health tabs

Health has its own sidebar group, split like the expense tabs. Each tab has a month picker and four summary cards on top:

- **Health**: body weight, training days, protein hit rate and net calories, then the body weight and calories burned charts
- **Health calendar**: training streak, steps, calories burned and meal days, then the activity calendar with the day panel for logging
- **Workouts**: sessions, training days, streak and personal records set this month, then volume, top exercises, lift progress and the records table
- **Meals**: calories and protein per day against their targets, protein hit rate and net calories, then the macros, adherence and net calorie charts

Details:

- Activity calendar with inline day summary panel; workouts grouped by session in the day panel (e.g. Shoulder + Abs day with exercises listed underneath); add workouts per day with optional session label or join an existing same-day session
- Workout entries use `session_id` and `session_label` in the database — run `AI Agent/scripts/migrate-workout-sessions.sql` on older DBs
- Workout analytics: volume, top exercises, weight trend, and personal records (no monthly log table)
- Daily macros chart (no monthly meal log table)
- Workout entries include `caloriesBurned` and `fatBurnG` when set via the bot
- Nutrition targets include `bodyWeightKg` from `user_settings`
### Configure job times in Dashboard

Open **Organize > Scheduler** to set each job's Malaysia time and on/off state.
Each account has its own settings.
Install `scripts/migrate-scheduler-settings.sql` before using Save (a table from an
earlier version also needs `AI Agent/scripts/migrate-per-user-jobs.sql`). Until that
migration is installed, the existing 09:00 / 21:30 defaults continue to work.
Settings persist in the database and are read on each check; no restart is needed.
`SCHEDULER_ENABLED=1` remains the server master switch, shown on the settings page.
Disabling a job does not interrupt an in-progress run. Re-enabling bills/interest
can catch up the existing seven-day window. Completed days are never repeated
merely because the time changed. On a sleeping host, update external wake-up
pings to cover the new times too.

Regression checks: `npx tsx server/dailyJobs.ts` and
`npx tsx scripts/test-scheduler-settings.ts` (the latter requires local Postgres
on port 5433, read from `DEV_DATABASE_URL`, and uses a disposable schema with
synthetic data only).
