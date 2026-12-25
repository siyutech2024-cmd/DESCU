-- 2026-12-25 · Every deal comes to an end, and both people hear about it
-- Additive only: new tables, and new columns that are empty or have a default. No existing order, chat, offer or listing
-- changes what it says. What happens by itself (closing, refunding) only looks at orders with `closes_at`, and only orders
-- placed with the new version of the app have one; the same goes for offers and `expires_at`.
-- Run it before that version goes live; the older version goes on working with it.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

-- 1. Orders: when something happens by itself, and what became of the money
alter table public.orders
  add column if not exists closes_at       timestamptz,               -- what happens then: api/_lib/domain/deadlines.ts
  add column if not exists reminded_at     timestamptz,               -- the reminder before it was sent (once per step)
  add column if not exists paid_at         timestamptz,
  add column if not exists shipped_at      timestamptz,
  add column if not exists more_time       smallint not null default 0,  -- how often the buyer said it had not arrived yet
  add column if not exists cancel_asked_at timestamptz,               -- a buyer who paid online for a deal in person wants out
  add column if not exists closed_reason   text,                      -- buyer, seller, unpaid, not_shipped, no_meetup, sold, admin…
  add column if not exists refund_id       text,
  add column if not exists refunded_at     timestamptz,
  add column if not exists refund_error    text;                      -- the refund did not go through; it is tried again every hour
create index if not exists idx_orders_closes_at on public.orders (closes_at) where closes_at is not null;
create index if not exists idx_orders_refund_error on public.orders (updated_at) where refund_error is not null;
-- One open order for each person and thing. Older orders have no `closes_at`, so the doubles among them stay as they are.
create unique index if not exists orders_one_open_each on public.orders (product_id, buyer_id)
  where closes_at is not null and status in ('pending_payment', 'paid', 'escrow_held', 'meetup_arranged', 'shipped', 'delivered');

-- 2. Offers that nobody answered
alter table public.price_negotiations add column if not exists expired_at timestamptz;

-- 3. Disputes with pictures (addresses in the bucket `products`), and disputes that nobody opened: a deal that was paid online
--    and that neither of the two confirmed comes to support by itself.
alter table public.disputes add column if not exists photos jsonb not null default '[]'::jsonb;
alter table public.disputes alter column created_by drop not null;
-- What the admin panel marks in a chat. A table of its own: people read `messages` themselves (live chat), and this is not for them.
create table if not exists public.message_flags (
  message_id uuid primary key references public.messages (id) on delete cascade,
  reason     text,
  created_at timestamptz not null default now()
);

-- 4. Listings: how big the parcel is, and "in person only" said to somebody who asked
alter table public.products
  add column if not exists parcel         text check (parcel in ('s', 'm', 'l')),
  add column if not exists no_shipping_at timestamptz;

-- 5. What one person did with a chat; the other one never learns of it (which is why it is not in `conversations`)
create table if not exists public.chat_marks (
  user_id         uuid not null,
  conversation_id uuid not null,
  hidden_at       timestamptz,   -- out of the list until something newer is written in it
  read_at         timestamptz,   -- read up to here; counts for what the system writes, which has two readers
  mailed_at       timestamptz,   -- told by e-mail that something is waiting; not again until it was read
  primary key (user_id, conversation_id)
);

-- 6. How a person wants to be told, and where
create table if not exists public.notice_settings (
  user_id    uuid primary key,
  email      boolean not null default true,
  push       boolean not null default true,
  language   text not null default 'es' check (language in ('es', 'en', 'zh')),
  updated_at timestamptz not null default now()
);
create table if not exists public.push_devices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null,
  kind       text not null check (kind in ('web', 'app')),
  address    text not null unique,                  -- the browser's push address, or the phone's token
  keys       jsonb not null default '{}'::jsonb,    -- what a message to that browser is locked with
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index if not exists idx_push_devices_user on public.push_devices (user_id);
-- What was sent, without its words: keeps to the daily limit of the mail service. Removed after 60 days.
create table if not exists public.notice_log (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  channel    text not null check (channel in ('email', 'push')),
  kind       text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_notice_log_when on public.notice_log (created_at desc);

do $$
declare t text;
begin
  foreach t in array array['message_flags', 'chat_marks', 'notice_settings', 'push_devices', 'notice_log'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- 7. The chat list in one question: the newest message of each chat and how many wait for this person.
--    `p_cleared`: when they deleted the chat on their side; `p_read`: how far they have read. Both follow the order of `p_ids`.
create or replace function public.chat_overview(p_user text, p_ids uuid[], p_cleared timestamptz[], p_read timestamptz[])
returns table (conversation_id uuid, text text, content text, sender_id text, message_type text, created_at timestamptz, unread integer)
language sql stable set search_path = public as $$
  select c.id, m.text::text, m.content::text, m.sender_id::text, m.message_type::text, m.created_at::timestamptz, coalesce(u.n, 0)::integer
  from unnest(p_ids, p_cleared, p_read) as c(id, cleared, seen)
  left join lateral (
    select x.text, x.content, x.sender_id, x.message_type, x.created_at from messages x
    where x.conversation_id = c.id and x.deleted_at is null and (c.cleared is null or x.created_at > c.cleared)
    order by x.created_at desc, x.id desc limit 1
  ) m on true
  left join lateral (
    select count(*) as n from messages x
    where x.conversation_id = c.id and x.deleted_at is null and (c.cleared is null or x.created_at > c.cleared)
      and case when x.sender_id = 'system' and c.seen is not null then x.created_at > c.seen
               else x.sender_id <> p_user and not coalesce(x.is_read, false) end
  ) u on true;
$$;
revoke all on function public.chat_overview(text, uuid[], timestamptz[], timestamptz[]) from public, anon, authenticated;
grant execute on function public.chat_overview(text, uuid[], timestamptz[], timestamptz[]) to service_role;

-- 8. What the buyer pays for a parcel, by size. All three start at today's price; they are changed in the admin panel.
insert into public.system_settings (setting_key, setting_value, description) values
  ('shipping_fee_s', '50', '小件运费（比索）'),
  ('shipping_fee_m', '50', '中件运费（比索），没选大小的商品也按这个收'),
  ('shipping_fee_l', '50', '大件运费（比索）')
on conflict (setting_key) do nothing;

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select to_regclass('public.chat_marks'), to_regclass('public.push_devices'), (select count(*) from public.orders where closes_at is not null);
--   select * from public.system_settings where setting_key like 'shipping_fee_%';
