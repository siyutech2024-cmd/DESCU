-- 2026-12-26 · Pages written in the back office, buy requests everybody can see, and hot words
-- Additive only: four new tables and two new functions. No table, column or row that exists is changed.
-- Until it has run the site works as before: the new pages answer "not found" and the back office says what is missing.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

-- 1. Guides (/guias/…), wanted pages (/busco/…) and themes (/mayoreo/t/…). The text is Markdown with {{…}} lines for goods of today.
create table if not exists public.site_pages (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('guia', 'busco', 'tema')),
  slug         text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  title        text not null check (length(title) between 3 and 160),
  description  text not null default '',
  body         text not null default '',
  faq          jsonb not null default '[]'::jsonb,
  q            text,                                      -- busco: the thing, "iPhone 13"
  words        text[] not null default '{}',              -- busco: what a listing must say, one of them is enough
  max_price    numeric check (max_price is null or max_price > 0),
  goods        text[] not null default '{}',              -- tema: codes of the chosen wholesale goods
  category     text,                                      -- the wholesale category or group it is about
  keyword      text,                                      -- the hot word it was written for
  status       text not null default 'draft' check (status in ('draft', 'published')),
  publish_at   timestamptz,                               -- in the future: it waits until then
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (kind, slug)
);
create index if not exists idx_site_pages_live on public.site_pages (kind, publish_at desc) where status = 'published';

-- 2. What people want to buy. Without an account they leave a WhatsApp number or an e-mail, which no page ever shows.
create table if not exists public.buy_requests (
  id           uuid primary key default gen_random_uuid(),
  page         text,                                      -- slug of the wanted page it belongs to
  q            text not null check (length(q) between 2 and 80),
  words        text[] not null,
  max_price    numeric check (max_price is null or max_price > 0),
  city         text,
  user_id      uuid references auth.users(id) on delete cascade,
  contact      text,
  contact_kind text check (contact_kind in ('whatsapp', 'email')),
  secret       text,                                      -- SHA-256 of what the browser keeps to take it down again
  shown        boolean not null default true,
  status       text not null default 'open' check (status in ('open', 'closed', 'hidden')),
  source       text,                                      -- the post or ad that brought them
  lang         text,
  created_at   timestamptz not null default now(),
  checked_at   timestamptz not null default now(),
  closed_at    timestamptz,
  expires_at   timestamptz not null default now() + interval '60 days',
  check (user_id is not null or contact is not null)
);
create index if not exists idx_buy_requests_open on public.buy_requests (created_at desc) where status = 'open';
create index if not exists idx_buy_requests_user on public.buy_requests (user_id) where user_id is not null;

-- Listings that came up for a request, and when the person was told.
create table if not exists public.buy_request_finds (
  request_id   uuid not null references public.buy_requests(id) on delete cascade,
  product_id   uuid not null references public.products(id) on delete cascade,
  found_at     timestamptz not null default now(),
  told_at      timestamptz,
  primary key (request_id, product_id)
);

-- 3. What Mexico searches today, and how much of it we have.
create table if not exists public.hot_words (
  day          date not null,
  word         text not null,
  traffic      integer,
  news         text,
  goods        integer not null default 0,
  listings     integer not null default 0,
  primary key (day, word)
);

do $$
declare t text;
begin
  foreach t in array array['site_pages', 'buy_requests', 'buy_request_finds', 'hot_words'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

-- Does a title say one of these? Every word of it must begin a word there: "bici" finds "Bicicleta", "iphone 13" not "iPhone X 2013".
create or replace function public.says_any(p_text text, p_words text[]) returns boolean
language sql immutable set search_path = public, extensions as $$
  select exists (
    select 1
    from (select trim(regexp_replace(public.descu_fold(w), '[^a-z0-9]+', ' ', 'g')) as said from unnest(p_words) w) x
    where x.said <> '' and not exists (
      select 1 from regexp_split_to_table(x.said, ' ') t
      where position(' ' || t in ' ' || regexp_replace(public.descu_fold(coalesce(p_text, '')), '[^a-z0-9]+', ' ', 'g')) = 0));
$$;

-- Every hour: listings that went live since the last look, for every open request. Members hear of it in DESCU; the others are in the back office.
create or replace function public.match_buy_requests() returns integer
language plpgsql set search_path = public, extensions as $$
declare
  r    public.buy_requests%rowtype;
  hits uuid[];
  sent integer := 0;
begin
  -- Numbers and addresses of people without account do not outlive their request by more than a month.
  delete from public.buy_requests where user_id is null and coalesce(closed_at, expires_at) < now() - interval '30 days';
  for r in select * from public.buy_requests where status = 'open' and expires_at > now() order by checked_at limit 1000 for update skip locked
  loop
    select array_agg(p.id order by p.listed_at desc) into hits from (
      select x.id, x.listed_at from public.products x
      where x.status = 'active' and x.deleted_at is null and x.listed_at > r.checked_at
        and (r.user_id is null or x.seller_id::text is distinct from r.user_id::text)
        and (r.max_price is null or (coalesce(x.currency, 'MXN') = 'MXN' and x.price <= r.max_price))
        and public.says_any(concat_ws(' ', x.title, x.title_es, x.title_en), r.words)
      order by x.listed_at desc limit 20) p;
    if hits is not null then
      insert into public.buy_request_finds (request_id, product_id, told_at)
        select r.id, f, case when r.user_id is null then null else now() end from unnest(hits) f on conflict do nothing;
      -- Somebody whose own alert says the same hears of it from that one.
      if r.user_id is not null and not exists (select 1 from public.saved_searches s where s.user_id = r.user_id and lower(s.q) = lower(r.q) and not s.paused and s.expires_at > now()) then
        insert into public.notifications (user_id, notification_type, title, body, data, related_product_id, is_read)
          values (r.user_id, 'search_match', 'Novedades para tu búsqueda', r.q, jsonb_build_object('requestId', r.id, 'count', cardinality(hits), 'ids', hits), hits[1], false);
      end if;
      sent := sent + 1;
    end if;
    update public.buy_requests set checked_at = now() where id = r.id;
  end loop;
  return sent;
end $$;

revoke all on function public.says_any(text, text[]) from public, anon, authenticated;
revoke all on function public.match_buy_requests() from public, anon, authenticated;
grant execute on function public.says_any(text, text[]) to service_role;
grant execute on function public.match_buy_requests() to service_role;

notify pgrst, 'reload schema';
commit;
