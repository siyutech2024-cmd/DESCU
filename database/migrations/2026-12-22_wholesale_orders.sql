-- 2026-12-22 · Wholesale orders: the list a customer sends by WhatsApp, kept for the back office
-- Additive only: one new table. No existing row or table is changed.
-- The app works without it: until this runs, orders still go out by WhatsApp but are not recorded.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create table if not exists public.wholesale_orders (
  id          uuid primary key default gen_random_uuid(),
  -- The number the customer's message carries: day and four characters, "1222-7K3Q".
  number      text not null unique,
  status      text not null default 'new' check (status in ('new', 'confirmed', 'paid', 'shipped', 'done', 'cancelled', 'replaced')),
  shop        text,
  city        text not null default '',
  language    text not null default 'es',
  -- What the customer saw: code, names, pieces, price per piece and line total; `missing` when the supplier has none.
  items       jsonb not null,
  total       numeric not null,
  -- Filled in by the sales team.
  shipping    numeric check (shipping is null or shipping >= 0),
  customer    text not null default '',
  tracking    text not null default '',
  note        text not null default '',
  -- The later list of the same customer, when they changed it before anybody answered.
  replaced_by text,
  history     jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists idx_wholesale_orders_recent on public.wholesale_orders(created_at desc);
alter table public.wholesale_orders enable row level security;
revoke all on public.wholesale_orders from public, anon, authenticated;
grant select, insert, update, delete on public.wholesale_orders to service_role;

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select to_regclass('public.wholesale_orders'), (select count(*) from public.wholesale_orders);
