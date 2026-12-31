-- 2026-12-30 · Wholesale customer service on the site
-- Additive only: three new tables and one private folder for photos. No table, column, function or row that exists is changed.
-- Run it before the version of the app that uses it goes live; until then the back office says what is missing.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- 1. One conversation with one customer, who needs no account.
create table if not exists public.wholesale_chats (
  id            uuid primary key default gen_random_uuid(),
  secrets       text[] not null default '{}',              -- SHA-256 of what each of the customer's browsers keeps; empty: the team wrote first and nobody has come for it yet
  order_number  text,                                      -- the latest order sent from there (wholesale_orders.number)
  name          text not null default '',
  contact       text not null default '',                  -- WhatsApp number or e-mail, as the customer left it
  contact_kind  text check (contact_kind in ('whatsapp', 'email')),
  city          text not null default '',
  shop          text,
  note          text not null default '',                  -- only the team sees it
  language      text not null default 'es' check (language in ('es', 'en', 'zh')),
  source        text,                                      -- the post or site that brought the customer
  push          jsonb,                                     -- where the customer's browser takes notices: {address, keys}
  status        text not null default 'open' check (status in ('open', 'closed')),
  waiting_since timestamptz,                               -- the customer said the last word, and this is how long they wait
  told_at       timestamptz,                               -- when the team was last told by e-mail that this customer waits
  last_text     text not null default '',
  last_zh       text,
  last_side     text check (last_side in ('customer', 'team')),
  last_order    boolean not null default false,            -- the last word is an order: it waits no longer once somebody works on that
  last_at       timestamptz not null default now(),
  read_to       bigint not null default 0,                 -- the last message of the team that the customer has seen
  seen_at       timestamptz,                               -- when the customer was last on the site
  created_at    timestamptz not null default now()
);
create index if not exists idx_wholesale_chats_secrets on public.wholesale_chats using gin (secrets);
create index if not exists idx_wholesale_chats_last    on public.wholesale_chats (last_at desc);
create index if not exists idx_wholesale_chats_waiting on public.wholesale_chats (waiting_since) where waiting_since is not null;
create index if not exists idx_wholesale_chats_order   on public.wholesale_chats (order_number) where order_number is not null;
-- Two requests at the same moment begin one conversation, not two: the same browser, and the team about the same order.
create unique index if not exists uq_wholesale_chats_browser on public.wholesale_chats ((secrets[1])) where secrets <> '{}';
create unique index if not exists uq_wholesale_chats_begun   on public.wholesale_chats (order_number) where secrets = '{}' and order_number is not null;

-- 2. What was said in it.
create table if not exists public.wholesale_messages (
  id            bigint generated always as identity primary key,
  chat_id       uuid not null references public.wholesale_chats(id) on delete cascade,
  side          text not null check (side in ('customer', 'team')),
  text          text not null default '' check (length(text) <= 4000),
  zh            text,                                      -- the same in Chinese, for the team
  photo         text,                                      -- its name in the private folder mayoreo-chat
  about         text,                                      -- code of the product the customer was looking at
  order_number  text,                                      -- the message is this order
  mark          text not null,                             -- made up by whoever writes: a message sent twice is there once
  author        uuid,                                      -- who of the team wrote it
  created_at    timestamptz not null default now(),
  unique (chat_id, mark)
);
create index if not exists idx_wholesale_messages_chat  on public.wholesale_messages (chat_id, id);
create index if not exists idx_wholesale_messages_order on public.wholesale_messages (order_number) where order_number is not null;

-- 3. Who of the team is told when a customer writes, on the devices they switched notices on (push_devices).
create table if not exists public.wholesale_watchers (
  user_id       uuid primary key,
  language      text not null default 'zh' check (language in ('es', 'zh')),
  created_at    timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['wholesale_chats', 'wholesale_messages', 'wholesale_watchers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- 4. Photos of a conversation: no public address. The server gives out links that work for a day.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('mayoreo-chat', 'mayoreo-chat', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select to_regclass('public.wholesale_chats'), to_regclass('public.wholesale_messages'), to_regclass('public.wholesale_watchers'), (select public from storage.buckets where id = 'mayoreo-chat');
