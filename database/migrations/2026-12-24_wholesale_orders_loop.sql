-- 2026-12-24 · Wholesale orders from the list to the doorstep, and distributors
-- Additive only: new columns with defaults on wholesale_orders and two new tables. No existing order changes what it says.
-- Run it before the version of the app that uses it goes live; the older version goes on working with it.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. What happens to an order after the list was sent
alter table public.wholesale_orders
  add column if not exists address  text not null default '',            -- where the parcels go, as the customer wrote it
  add column if not exists adjust   numeric not null default 0,          -- taken off the goods (below zero) or added to them
  add column if not exists invoice  boolean not null default false,      -- with factura: 16 % IVA on top
  add column if not exists parcels  jsonb not null default '[]'::jsonb,  -- [{depot, count, carrier, tracking}], one entry per warehouse
  add column if not exists payments jsonb not null default '[]'::jsonb,  -- [{id, amount, method, note, at}]; never an account number
  add column if not exists issues   jsonb not null default '[]'::jsonb,  -- [{id, code, pieces, kind, solution, amount, note, at, solved_at}]
  add column if not exists bought   jsonb not null default '{}'::jsonb,  -- {"11": when the goods of this warehouse were bought}
  add column if not exists paid_at    timestamptz,
  add column if not exists shipped_at timestamptz,
  add column if not exists done_at    timestamptz,
  add column if not exists partner  text,                                -- code of the distributor whose link brought the customer
  add column if not exists payout   uuid;                                -- the settlement this order's commission was paid in
-- Orders from before: the history says when.
update public.wholesale_orders o set
  paid_at    = coalesce(paid_at,    (select max((h->>'at')::timestamptz) from jsonb_array_elements(o.history) h where h->>'status' = 'paid')),
  shipped_at = coalesce(shipped_at, (select max((h->>'at')::timestamptz) from jsonb_array_elements(o.history) h where h->>'status' = 'shipped')),
  done_at    = coalesce(done_at,    (select max((h->>'at')::timestamptz) from jsonb_array_elements(o.history) h where h->>'status' = 'done'))
where status in ('paid', 'shipped', 'done') and paid_at is null;
create index if not exists idx_wholesale_orders_open    on public.wholesale_orders(status, created_at desc) where status not in ('done', 'cancelled', 'replaced');
create index if not exists idx_wholesale_orders_partner on public.wholesale_orders(partner, created_at desc) where partner is not null;

-- 2. Distributors: anybody with an account shares a link and gets 2 % of what its customers order
create table if not exists public.wholesale_partners (
  id         uuid primary key default gen_random_uuid(),
  -- What the link carries: descu.ai/mayoreo?socio=K7Q2M
  code       text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{5}$'),
  user_id    uuid not null unique,
  name       text not null default '',
  phone      text not null default '',
  city       text not null default '',
  about      text not null default '',
  status     text not null default 'active' check (status in ('active', 'paused')),
  rate       numeric not null default 0.02 check (rate >= 0 and rate <= 0.2),
  note       text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- 3. What was paid to them, every two weeks. The money itself is sent by hand; no account numbers are kept here.
create table if not exists public.wholesale_payouts (
  id         uuid primary key default gen_random_uuid(),
  partner    text not null,
  amount     numeric not null check (amount >= 0),
  orders     jsonb not null default '[]'::jsonb,   -- [{number, goods, commission}]
  note       text not null default '',
  paid_by    uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_wholesale_payouts_partner on public.wholesale_payouts(partner, created_at desc);

alter table public.wholesale_partners enable row level security;
alter table public.wholesale_payouts enable row level security;
revoke all on public.wholesale_partners, public.wholesale_payouts from public, anon, authenticated;
grant select, insert, update, delete on public.wholesale_partners, public.wholesale_payouts to service_role;

/* A settlement and the orders it pays: all of it or nothing. An order whose commission is paid already, or that is not finished, stops it. */
create or replace function public.wholesale_pay_partner(p_partner text, p_orders uuid[], p_amount numeric, p_detail jsonb, p_note text, p_by uuid) returns uuid
language plpgsql volatile set search_path = public as $$
declare v_id uuid := gen_random_uuid(); n integer;
begin
  update wholesale_orders set payout = v_id, updated_at = now() where id = any (p_orders) and partner = p_partner and status = 'done' and payout is null;
  get diagnostics n = row_count;
  if n = 0 or n <> cardinality(p_orders) then raise exception 'These orders have changed' using errcode = '40001'; end if;
  insert into wholesale_payouts (id, partner, amount, orders, note, paid_by) values (v_id, p_partner, p_amount, coalesce(p_detail, '[]'), coalesce(p_note, ''), p_by);
  return v_id;
end $$;
revoke all on function public.wholesale_pay_partner(text, uuid[], numeric, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.wholesale_pay_partner(text, uuid[], numeric, jsonb, text, uuid) to service_role;

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select to_regclass('public.wholesale_partners'), to_regclass('public.wholesale_payouts'), (select count(*) from public.wholesale_orders);
