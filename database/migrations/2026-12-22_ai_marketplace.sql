-- 2026-12-22 · Seller's assistant, stored listing answers, wholesale catalogue, view counter
-- Additive only: three new tables, one sequence, one function. No existing row or table is changed.
-- The app works without it: until this runs the assistant is hidden and the catalogue is empty.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- 1. Seller's assistant, per listing. floor_price is private to the seller.
create table if not exists public.listing_assistants (
  product_id       uuid primary key references public.products(id) on delete cascade,
  seller_id        uuid not null,
  enabled          boolean not null default true,
  floor_price      numeric check (floor_price is null or floor_price > 0),
  answer_questions boolean not null default true,
  negotiate        boolean not null default true,
  meetup_note      text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists idx_listing_assistants_seller on public.listing_assistants(seller_id);
alter table public.listing_assistants enable row level security;
revoke all on public.listing_assistants from public, anon, authenticated;
grant select, insert, update, delete on public.listing_assistants to service_role;

-- 2. Generated questions and answers, one row per listing and language.
create table if not exists public.listing_insights (
  product_id  uuid not null references public.products(id) on delete cascade,
  lang        text not null check (lang in ('es', 'en', 'zh')),
  fingerprint text not null,
  answers     jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  primary key (product_id, lang)
);
alter table public.listing_insights enable row level security;
revoke all on public.listing_insights from public, anon, authenticated;
grant select, insert, update, delete on public.listing_insights to service_role;

-- 3. Wholesale catalogue. floor_price and note_zh are internal (the public API never selects them).
create sequence if not exists public.wholesale_code_seq;
create table if not exists public.wholesale_products (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique default 'M-' || lpad(nextval('public.wholesale_code_seq')::text, 4, '0'),
  title_es       text not null,
  title_zh       text not null default '',
  description_es text not null default '',
  note_zh        text not null default '',
  category       text not null default 'otros',
  shops          text[] not null default '{}',
  images         text[] not null default '{}',
  tiers          jsonb not null,
  step           integer not null default 1 check (step > 0),
  box_units      integer,
  box_weight_kg  numeric,
  floor_price    numeric,
  in_stock       boolean not null default true,
  status         text not null default 'active' check (status in ('active', 'hidden')),
  created_by     uuid,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists idx_wholesale_products_public on public.wholesale_products(created_at desc) where status = 'active';
alter table public.wholesale_products enable row level security;
revoke all on public.wholesale_products from public, anon, authenticated;
grant select, insert, update, delete on public.wholesale_products to service_role;
grant usage, select on sequence public.wholesale_code_seq to service_role;

-- 4. Listing views: one atomic step, server only.
create or replace function public.bump_product_views(p_id uuid) returns void
language sql set search_path = public as $$
  update public.products set views_count = coalesce(views_count, 0) + 1
  where id = p_id and status = 'active' and deleted_at is null;
$$;
revoke all on function public.bump_product_views(uuid) from public, anon, authenticated;
grant execute on function public.bump_product_views(uuid) to service_role;

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select to_regclass('public.listing_assistants'), to_regclass('public.listing_insights'), to_regclass('public.wholesale_products');
