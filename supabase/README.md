# supabase/

- **Migrations** use the Supabase CLI's 14-digit timestamp version (`YYYYMMDDHHMMSS_name.sql`). The version must equal the one recorded in the remote `supabase_migrations.schema_migrations` table (check with `list_migrations`), or `supabase db push` refuses to push.
- **Tests** live in `tests/*.test.sql` (pgTAP) and run with `supabase test db`, which needs Docker.
  - Without Docker, they were run against a local Postgres 16 with `postgresql-16-pgtap` and a small stub of Supabase's roles, `auth.users` and `auth.uid()`, applying the migrations in order and then `psql -f tests/rls.test.sql`.
  - They were also run on the dev project through `execute_sql`, inside one transaction that is aborted at the end.
