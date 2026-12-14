-- Requires 2026-12-04_features.sql and 2026-12-04_search_products.sql.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
-- Existing order pricing and negotiation handlers both use this timestamp.
alter table public.price_negotiations add column if not exists responded_at timestamptz;
alter table public.products add column if not exists condition text;
alter table public.orders add column if not exists meetup_proposal jsonb;
create table if not exists public.saved_searches (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    q text not null, category text not null, categories text[], region text not null,
    delivery text, max_price numeric, radius_km double precision, lat double precision, lng double precision,
    frequency text not null check (frequency in ('hourly','daily')),
    paused boolean not null default false,
    created_at timestamptz not null default now(),
    checked_at timestamptz not null default now(),
    expires_at timestamptz not null
);
alter table public.saved_searches add column if not exists product_id uuid references public.products(id) on delete cascade;
alter table public.saved_searches add column if not exists watch_price numeric;
alter table public.saved_searches add column if not exists currency text;
create unique index if not exists saved_search_price_watch on public.saved_searches(user_id,product_id) where product_id is not null;
alter table public.saved_searches enable row level security;
revoke all on public.saved_searches from public,anon,authenticated;
grant select,insert,update,delete on public.saved_searches to service_role;
create index if not exists saved_search_owner on public.saved_searches(user_id);
create index if not exists saved_search_due on public.saved_searches(checked_at) where not paused;

-- Activation includes approvals of an older draft. Existing listings do not trigger new alerts.
alter table public.products add column if not exists listed_at timestamptz;
create or replace function public.stamp_listing() returns trigger language plpgsql
set search_path=public as $$
begin
    if new.status='active' and (tg_op='INSERT' or old.status is distinct from 'active') then new.listed_at=clock_timestamp(); end if;
    return new;
end $$;
create or replace trigger stamp_listing before insert or update of status on public.products for each row execute function public.stamp_listing();

create index if not exists idx_products_listed_at on public.products(listed_at desc)
    where status='active' and deleted_at is null;

-- Same literal, distance and delivery filters for the public feed and private alerts.
-- A digest filters by approval time BEFORE pagination, even for old drafts.
CREATE OR REPLACE FUNCTION public.search_catalog(
  p_since timestamptz,
  p_exclude_seller uuid,
  p_q          text    DEFAULT NULL,   -- free text; every word must appear
  p_categories text[]  DEFAULT NULL,   -- stored spellings of one canonical category
  p_country    text    DEFAULT NULL,   -- ISO country code, e.g. 'MX'
  p_lat        double precision DEFAULT NULL,
  p_lng        double precision DEFAULT NULL,
  p_radius_km  double precision DEFAULT NULL,  -- needs p_lat/p_lng
  p_min_price  numeric DEFAULT NULL,
  p_max_price  numeric DEFAULT NULL,
  p_delivery   text    DEFAULT NULL,   -- 'meetup' | 'shipping' (listings marked 'both' match either)
  p_sort       text    DEFAULT 'relevance', -- relevance | newest | nearest | price_asc | price_desc
  p_limit      integer DEFAULT 20,
  p_offset     integer DEFAULT 0
)
RETURNS SETOF public.products
LANGUAGE sql STABLE
SET search_path = public, extensions
AS $$
  WITH terms AS (
    SELECT array_remove(regexp_split_to_array(public.descu_fold(trim(coalesce(p_q, ''))), '\s+'), '') AS words
  ),
  base AS (
    SELECT p AS r,
      public.descu_fold(concat_ws(' ', p.title, p.title_es, p.title_en, p.title_zh)) AS f_title,
      public.descu_fold(concat_ws(' ', p.title, p.title_es, p.title_en, p.title_zh,
                                       p.description, p.description_es, p.description_en, p.description_zh,
                                       p.category, p.subcategory, p.city, p.location_name)) AS f_all,
      CASE WHEN p_lat IS NULL OR p_lng IS NULL OR p.latitude IS NULL OR p.longitude IS NULL
             OR (p.latitude = 0 AND p.longitude = 0) THEN NULL
           ELSE 6371 * 2 * asin(sqrt(
                  power(sin(radians(p.latitude - p_lat) / 2), 2) +
                  cos(radians(p_lat)) * cos(radians(p.latitude)) *
                  power(sin(radians(p.longitude - p_lng) / 2), 2)))
      END AS dist_km
    FROM public.products p
    WHERE p.status = 'active'
      AND p.deleted_at IS NULL
      AND (p_since IS NULL OR (p.listed_at > p_since AND p.listed_at <= now()))
      AND (p_exclude_seller IS NULL OR p.seller_id <> p_exclude_seller)
      AND (p_categories IS NULL OR p.category = ANY (p_categories))
      AND (p_country IS NULL OR upper(coalesce(p.country, '')) = upper(p_country))
      AND (p_min_price IS NULL OR p.price >= p_min_price)
      AND (p_max_price IS NULL OR p.price <= p_max_price)
      AND (p_delivery IS NULL OR p.delivery_type IN (p_delivery, 'both'))
  ),
  matched AS (
    SELECT b.r, b.dist_km,
      (SELECT count(*) FROM unnest(t.words) w WHERE strpos(b.f_title,w)>0) AS title_hits
    FROM base b, terms t
    WHERE coalesce(array_length(t.words, 1), 0) = 0
       OR NOT EXISTS (SELECT 1 FROM unnest(t.words) w WHERE strpos(b.f_all,w)=0)
  )
  SELECT (m.r).*
  FROM matched m
  WHERE p_radius_km IS NULL OR m.dist_km <= p_radius_km
  ORDER BY
    coalesce((m.r).is_promoted, false) DESC,
    CASE WHEN p_sort = 'relevance' THEN m.title_hits END DESC NULLS LAST,
    CASE WHEN p_sort = 'price_asc'  THEN (m.r).price END ASC  NULLS LAST,
    CASE WHEN p_sort = 'price_desc' THEN (m.r).price END DESC NULLS LAST,
    CASE WHEN p_sort IN ('nearest', 'relevance') THEN m.dist_km END ASC NULLS LAST,
    (m.r).created_at DESC,
    (m.r).id
  LIMIT CASE WHEN p_since IS NULL THEN least(greatest(coalesce(p_limit, 20), 1), 100) END
  OFFSET greatest(coalesce(p_offset, 0), 0);
$$;

CREATE OR REPLACE FUNCTION public.search_products(
  p_q          text    DEFAULT NULL,   -- free text; every word must appear
  p_categories text[]  DEFAULT NULL,   -- stored spellings of one canonical category
  p_country    text    DEFAULT NULL,   -- ISO country code, e.g. 'MX'
  p_lat        double precision DEFAULT NULL,
  p_lng        double precision DEFAULT NULL,
  p_radius_km  double precision DEFAULT NULL,  -- needs p_lat/p_lng
  p_min_price  numeric DEFAULT NULL,
  p_max_price  numeric DEFAULT NULL,
  p_delivery   text    DEFAULT NULL,   -- 'meetup' | 'shipping' (listings marked 'both' match either)
  p_sort       text    DEFAULT 'relevance', -- relevance | newest | nearest | price_asc | price_desc
  p_limit      integer DEFAULT 20,
  p_offset     integer DEFAULT 0
)
RETURNS SETOF public.products
LANGUAGE sql STABLE
SET search_path = public, extensions
AS $$
  SELECT * FROM public.search_catalog(NULL,NULL,p_q,p_categories,p_country,p_lat,p_lng,
    p_radius_km,p_min_price,p_max_price,p_delivery,p_sort,p_limit,p_offset);
$$;

REVOKE ALL ON FUNCTION public.search_catalog(timestamptz, uuid, text, text[], text, double precision, double precision, double precision, numeric, numeric, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_catalog(timestamptz, uuid, text, text[], text, double precision, double precision, double precision, numeric, numeric, text, text, integer, integer) TO service_role;

-- One digest per search per interval, with row locks and atomic checkpoint + notification.
create or replace function public.match_saved_searches() returns integer language plpgsql
set search_path=public,extensions as $$
declare
  s public.saved_searches%rowtype;
  ids uuid[];
  matches bigint;
  item public.products%rowtype;
  sent integer:=0;
begin
  for s in select * from public.saved_searches
    where not paused and expires_at>now()
      and checked_at <= now() - case when frequency='daily' then interval '23 hours 59 minutes' else interval '59 minutes' end
    order by checked_at limit 200 for update skip locked
  loop
    if s.product_id is not null then
      select * into item from public.products where id=s.product_id and status='active' and deleted_at is null
        and price<s.watch_price and currency=s.currency and seller_id<>s.user_id;
      if found then
        insert into public.notifications(user_id,notification_type,title,body,data,related_product_id,is_read)
          values (s.user_id,'price_drop','Bajó de precio',item.title,
            jsonb_build_object('previous',s.watch_price,'price',item.price,'currency',item.currency),item.id,false);
        update public.saved_searches set watch_price=item.price where id=s.id;
        sent:=sent+1;
      end if;
      update public.saved_searches set checked_at=now() where id=s.id;
      continue;
    end if;
    select (array_agg(p.id order by p.listed_at desc))[1:20], count(*) into ids, matches
    from public.search_catalog(s.checked_at,s.user_id,nullif(s.q,''), s.categories, nullif(s.region,'Global'), s.lat,s.lng,
      s.radius_km,null,s.max_price,s.delivery,'newest',null,0) p;
    if ids is not null then
      insert into public.notifications(user_id,notification_type,title,body,data,related_product_id,is_read)
      values (s.user_id,'search_match','Novedades para tu búsqueda',s.q,
        jsonb_build_object('searchId',s.id,'count',matches,'ids',ids),ids[1],false);
      sent:=sent+1;
    end if;
    update public.saved_searches set checked_at=now() where id=s.id;
  end loop;
  return sent;
end $$;
revoke all on function public.match_saved_searches() from public,anon,authenticated;
grant execute on function public.match_saved_searches() to service_role;
-- Publish new columns and server-only RPCs to PostgREST after this transaction commits.
notify pgrst, 'reload schema';
commit;
