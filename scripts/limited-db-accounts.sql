-- Gives the Dashboard and the bot a database account each, instead of the superuser "postgres".
-- They can read and change rows. They cannot drop or empty (TRUNCATE) tables, change the schema,
-- delete people's accounts, create roles, or run commands on the server. Migrations and backups
-- keep using postgres. Safe to run again: it then only sets the passwords anew.
--   psql -U postgres -d tracking -v dashboard_password=... -v bot_password=... -f limited-db-accounts.sql
\set ON_ERROR_STOP on
begin;

select format('create role %I', name) from unnest(array['tracking_dashboard', 'tracking_bot']) as name
where not exists (select from pg_roles where rolname = name) \gexec

-- bypassrls: the tables have row-level security on with no policies (from Supabase), which would
-- show these accounts empty tables. Whose rows a query may touch is decided by ownedBy() in the code.
alter role tracking_dashboard login nosuperuser nocreatedb nocreaterole noreplication bypassrls password :'dashboard_password';
alter role tracking_bot login nosuperuser nocreatedb nocreaterole noreplication bypassrls password :'bot_password';

revoke create on schema public from public;
grant usage on schema public to tracking_dashboard, tracking_bot;
grant select, insert, update, delete on all tables in schema public to tracking_dashboard, tracking_bot;
grant usage, select on all sequences in schema public to tracking_dashboard, tracking_bot;
revoke delete on users from tracking_dashboard, tracking_bot;

-- Tables that postgres adds later in a migration.
alter default privileges for role postgres in schema public
    grant select, insert, update, delete on tables to tracking_dashboard, tracking_bot;
alter default privileges for role postgres in schema public
    grant usage, select on sequences to tracking_dashboard, tracking_bot;

commit;
