-- Repair RLS settings for this single-user, no-login cockpit.
-- Run this in the Supabase SQL Editor for the same project configured in .env.local.
-- Do not use this access model for a public app without adding authentication and RLS policies.

alter table public.daily_plans disable row level security;
alter table public.trades disable row level security;

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.daily_plans, public.trades
  to anon, authenticated, service_role;

-- Confirm both tables have RLS disabled (relrowsecurity = false).
select c.relname as table_name,
       c.relrowsecurity as rls_enabled,
       c.relforcerowsecurity as force_rls
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('daily_plans', 'trades')
order by c.relname;
