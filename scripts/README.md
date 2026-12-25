# Dashboard SQL scripts

Database migrations do not live here. The bot and the Dashboard share one database, and its schema (`init-db.sql`) and every `migrate-*.sql` file live in [`AI Agent/scripts/`](../../AI%20Agent/scripts). The AI Agent `README.md` (step 3, "Upgrading an existing database") lists them in run order.

`migrate-fixed-expense-instrument.sql`, `migrate-body-weight-logs.sql`, `migrate-transfer-fee.sql`, `migrate-daily-activity.sql` and `migrate-car-service.sql` used to be here; they moved to `AI Agent/scripts/` in the 2026-10 sync. Add new migrations there, not here.

Kept here because only the Dashboard uses the tables: `migrate-scheduler-settings.sql` and `migrate-card-statements.sql` (card payment due days, bank statement lines and checks). Without the second one, statements still show but nothing can be saved for them.

Personal data also stays in this folder:

- `seed-car-service-visits.sql`: optional seed of past car service visits for the Car tab. Run it once, after `AI Agent/scripts/migrate-data-ownership.sql`, and first name the account it is for (see the top of the file). A re-run skips visits that already exist.
- `limited-db-accounts.sql`: database accounts for the Dashboard and the bot that cannot drop or empty tables. Run it as `postgres`; migrations and backups keep using `postgres`.
