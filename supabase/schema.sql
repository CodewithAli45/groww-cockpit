-- Single-user private dashboard schema. RLS is intentionally disabled for a personal project.
-- Do not expose this database publicly without adding authentication and row-level policies.
create extension if not exists pgcrypto;

create table if not exists public.daily_plans (
  id uuid primary key default gen_random_uuid(),
  trade_date date unique not null default current_date,
  nifty_bias text,
  watchlist jsonb not null default '[]'::jsonb,
  discipline_score int not null default 0 check (discipline_score between 0 and 10),
  eod_lesson text,
  created_at timestamptz not null default now()
);

create table if not exists public.trades (
  id uuid primary key default gen_random_uuid(),
  groww_order_id text unique,
  trade_date date not null default current_date,
  stock text not null,
  side text not null check (side in ('BUY', 'SELL')),
  leverage numeric(4,1) not null default 5.0,
  qty int not null check (qty > 0),
  entry_time text,
  entry_price numeric(10,2) not null,
  exit_time text,
  exit_price numeric(10,2) not null,
  planned_sl numeric(10,2),
  planned_target numeric(10,2),
  mae numeric(10,2) not null default 0,
  mfe numeric(10,2) not null default 0,
  session_window text default 'Morning' check (session_window in ('Morning', 'Afternoon', 'Outside')),
  setup_type text default 'VWAP Pullback',
  mistake_tag text default 'Clean Execution',
  rule_followed boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id text primary key default 'default',
  sandbox_capital numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists trades_trade_date_idx on public.trades (trade_date desc);
create index if not exists trades_stock_trade_date_idx on public.trades (stock, trade_date desc);

alter table public.daily_plans disable row level security;
alter table public.trades disable row level security;
alter table public.app_settings disable row level security;

-- Newer Supabase projects may not grant Data API access to newly created tables by default.
-- The dashboard uses the anon key directly for this private single-user project.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on table public.daily_plans, public.trades, public.app_settings to anon, authenticated, service_role;

insert into public.app_settings (id, sandbox_capital)
values ('default', 0)
on conflict (id) do nothing;

-- Historical sandbox round trips.
insert into public.trades
  (trade_date, stock, side, qty, entry_time, entry_price, exit_time, exit_price, planned_sl, setup_type, mistake_tag, rule_followed, notes)
select date '2026-11-12', 'TATASTEEL', 'SELL', 5, null, 160.32, null, 161.06, null, 'Unplanned', 'Clean Execution', true, 'Historical sandbox trade'
where not exists (select 1 from public.trades where trade_date = '2026-11-12' and stock = 'TATASTEEL' and side = 'SELL' and qty = 5 and entry_price = 160.32 and exit_price = 161.06)
union all
select date '2026-12-15', 'SAIL', 'SELL', 20, null, 154.93, null, 155.70, 155.70, 'Unplanned', 'Against VWAP', false, 'Historical sandbox trade'
where not exists (select 1 from public.trades where trade_date = '2026-12-15' and stock = 'SAIL' and side = 'SELL' and qty = 20 and entry_price = 154.93 and exit_price = 155.70);
