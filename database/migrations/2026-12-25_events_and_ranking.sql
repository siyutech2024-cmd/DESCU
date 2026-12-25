-- 2026-12-25 · What visitors look for, see, press and order, and the order of the goods that follows from it
-- Additive only: new tables, one index and functions. No product, listing or order is changed; `rank_score`, which
-- 2026-12-25_wholesale_search.sql added, is the only thing written next to a product. Run it after that file. It can be run again.
--
-- Nothing here says who somebody is: no name, no email, no phone, no IP address. `visitor` is a number the browser made up.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '180s';
set local search_path = public, extensions;

-- 1. Everything that happens, one row each
create table if not exists public.site_events (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  name     text not null,                        -- page, leave, tap, search, filter, seen, click, view, dwell, add, qty, remove, list, lead, share, favorite, chat, offer, checkout, order, voice, language, error
  side     text not null default 'site',         -- mayoreo (wholesale), usado (second-hand), site
  visitor  uuid, visit uuid,
  path     text,
  surface  text,                                 -- where on the page: shelf, search, similar, feed, sheet…
  q        text,                                 -- the search it happened in, folded and without chatter
  grp      text,                                 -- category or group
  items    text[],                               -- codes (M-0001) or listing ids
  pos      integer[],                            -- the place of each of them, 1 is the first
  n        numeric,                              -- how many: results, pieces, seconds
  value    numeric,                              -- pesos
  lang     text, device text, source text, country text, region text, city text,
  extra    jsonb
);
create index if not exists idx_site_events_at   on public.site_events (at);
create index if not exists idx_site_events_name on public.site_events (name, at);

-- 2. The same by day, kept for ever. A visitor counts once a day per product, so that nobody presses a product to the top.
create table if not exists public.item_days (
  side text not null, item text not null, day date not null,
  seen integer not null default 0, exposure real not null default 0,        -- how often in sight; the same, less for places far down
  clicks integer not null default 0, views integer not null default 0, seconds integer not null default 0, adds integer not null default 0, leads integer not null default 0, sales integer not null default 0,
  primary key (side, item, day)
);
create index if not exists idx_item_days_day on public.item_days (day);
create table if not exists public.search_days (
  side text not null, q text not null, day date not null,
  searches integer not null default 0, visitors integer not null default 0, empty integer not null default 0, near integer not null default 0, clicks integer not null default 0, adds integer not null default 0, leads integer not null default 0,
  results integer not null default 0, primary key (side, q, day)
);
create index if not exists idx_search_days_day on public.search_days (day);

-- 3. What follows from it
create table if not exists public.wholesale_rank_q (q text not null, code text not null, boost real not null, primary key (q, code));
create table if not exists public.product_rank (product_id uuid primary key, score real not null, updated_at timestamptz not null default now());
create index if not exists idx_wholesale_ranked on public.wholesale_products (shelf_grp, in_stock desc, rank_score desc, created_at desc, id) where status = 'active' and lead;

do $$ declare t text; begin
  foreach t in array array['site_events', 'item_days', 'search_days', 'wholesale_rank_q', 'product_rank'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

/* Machines that say they are people: hundreds of products pressed in a day. */
create or replace function public.events_people(p_from timestamptz, p_to timestamptz) returns table (visitor uuid)
language sql stable set search_path = public as $$
  select e.visitor from site_events e where e.at >= p_from and e.at < p_to and e.visitor is not null
  group by e.visitor having count(*) filter (where e.name = 'click') <= 300 and count(*) filter (where e.name = 'search') <= 300 and count(*) filter (where e.name = 'seen') <= 2000
$$;

/* Adds up the last days again (the same day twice gives the same numbers) and lets go of what is older than half a year. */
create or replace function public.events_digest(p_days integer default 2) returns jsonb
language plpgsql volatile set search_path = public set statement_timeout = '120s' as $$
declare v_day date; v_from timestamptz; v_to timestamptz; v_items integer := 0; v_n integer;
begin
  if not pg_try_advisory_xact_lock(hashtext('events_digest')) then return jsonb_build_object('busy', true); end if;
  for v_day in select generate_series((now() at time zone 'America/Mexico_City')::date - greatest(p_days, 1) + 1, (now() at time zone 'America/Mexico_City')::date, interval '1 day')::date loop
    v_from := v_day::timestamp at time zone 'America/Mexico_City'; v_to := (v_day + 1)::timestamp at time zone 'America/Mexico_City';
    delete from item_days where day = v_day;
    insert into item_days (side, item, day, seen, exposure, clicks, views, seconds, adds, leads, sales)
    with people as materialized (select visitor from events_people(v_from, v_to)),
    e as materialized (select e.* from site_events e join people using (visitor) where e.at >= v_from and e.at < v_to and e.items is not null and e.side in ('mayoreo', 'usado')),
    -- Of what one person sees over and over, three times count.
    sights as (select side, x.item, visitor, least(count(*), 3) n, avg(greatest(0.35, 1 / (1 + ln(greatest(coalesce(x.pos, 24), 1)) / 4))) w from e, unnest(e.items, e.pos) x(item, pos) where name = 'seen' and x.item is not null group by 1, 2, 3),
    seen as (select side, item, sum(n) seen, sum(n * w) exposure from sights group by 1, 2),
    done as (select side, x.item, count(distinct visitor) filter (where name = 'click') clicks, count(distinct visitor) filter (where name = 'view') views, sum(least(e.n, 300)) filter (where name = 'dwell') seconds,
        count(distinct visitor) filter (where name in ('add', 'favorite')) adds, count(distinct visitor) filter (where name in ('chat', 'offer', 'checkout')) leads
      from e, unnest(e.items) x(item) where x.item is not null and name in ('click', 'view', 'dwell', 'add', 'favorite', 'chat', 'offer', 'checkout') group by 1, 2),
    -- Lists sent by WhatsApp and what was paid come from the orders themselves.
    sent as (select 'mayoreo'::text side, i->>'code' item, count(*) leads from wholesale_orders o, jsonb_array_elements(o.items) i where o.created_at >= v_from and o.created_at < v_to and o.status <> 'replaced' and coalesce(i->>'code', '') <> '' group by 2),
    sold as (select 'mayoreo'::text side, i->>'code' item, count(*) sales from wholesale_orders o, jsonb_array_elements(o.items) i where coalesce(o.paid_at, case when o.status in ('paid', 'shipped', 'done') then o.updated_at end) >= v_from and coalesce(o.paid_at, case when o.status in ('paid', 'shipped', 'done') then o.updated_at end) < v_to and o.status not in ('replaced', 'cancelled') and coalesce(i->>'code', '') <> '' group by 2),
    ids as (select side, item from seen union select side, item from done union select side, item from sent union select side, item from sold)
    select ids.side, ids.item, v_day, coalesce(seen.seen, 0), coalesce(seen.exposure, 0), coalesce(done.clicks, 0), coalesce(done.views, 0), coalesce(done.seconds, 0), coalesce(done.adds, 0), coalesce(done.leads, 0) + coalesce(sent.leads, 0), coalesce(sold.sales, 0)
    from ids left join seen using (side, item) left join done using (side, item) left join sent using (side, item) left join sold using (side, item);
    get diagnostics v_n = row_count; v_items := v_items + v_n;

    delete from search_days where day = v_day;
    insert into search_days (side, q, day, searches, visitors, empty, near, clicks, adds, leads, results)
    select e.side, e.q, v_day, count(*) filter (where name = 'search'), count(distinct visitor) filter (where name = 'search'), count(*) filter (where name = 'search' and e.n = 0), count(*) filter (where name = 'search' and e.n > 0 and (extra->>'near')::boolean),
      count(distinct (visitor, e.items[1])) filter (where name = 'click'), count(distinct (visitor, e.items[1])) filter (where name = 'add'), count(distinct visitor) filter (where name in ('lead', 'chat', 'checkout')), coalesce(round(avg(e.n) filter (where name = 'search')), 0)
    from site_events e join events_people(v_from, v_to) using (visitor) where e.at >= v_from and e.at < v_to and coalesce(e.q, '') <> '' group by e.side, e.q having count(*) filter (where name = 'search') > 0;
  end loop;
  delete from site_events where id in (select id from site_events where at < now() - interval '180 days' order by id limit 50000);
  return jsonb_build_object('items', v_items);
end $$;

/**
 * How well every product does against the others of its group: what came of being seen (a click 1, on the list 5, sent by
 * WhatsApp 15, paid 40), newer days counting more. Between -0.6 and 1; 0 is as expected, or not known yet. Every day some of
 * those hardly anybody has seen get a good place, so that they have a chance to show what they can do.
 */
create or replace function public.rank_goods() returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp set statement_timeout = '120s' as $$
declare v_changed integer; v_q integer; v_used integer;
begin
  if not pg_try_advisory_xact_lock(hashtext('rank_goods')) then return jsonb_build_object('busy', true); end if;

  create temp table did on commit drop as
    select side, item, sum(exposure * f) exposure, sum((clicks + 5 * adds + 15 * leads + 40 * sales) * f) outcome
    from (select *, power(0.5, (current_date - day) / 21.0) f from item_days where day > current_date - 120) t group by side, item;

  with per_group as (
    select w.shelf_grp g, sum(d.exposure) e, sum(d.outcome) o from did d join wholesale_products w on w.code = d.item where d.side = 'mayoreo' group by 1),
  whole as (select (coalesce(sum(o), 0) + 2) / (coalesce(sum(e), 0) + 50) rate from per_group),
  usual as (select g, (o + 60 * whole.rate) / (e + 60) rate from per_group, whole),
  scored as (
    select w.id, greatest(-0.6, least(1.0, ln(((d.outcome + 30 * u.rate) / (d.exposure + 30)) / u.rate) / ln(6))) s
    from did d join wholesale_products w on w.code = d.item join usual u on u.g = w.shelf_grp where d.side = 'mayoreo'),
  -- Someone's turn: a few of every group each day, those nobody has seen yet.
  turns as (
    select id from (select w.id, row_number() over (partition by w.shelf_grp order by hashtext(w.code || current_date::text)) n, count(*) over (partition by w.shelf_grp) many
      from wholesale_products w left join did d on d.side = 'mayoreo' and d.item = w.code where w.status = 'active' and w.lead and w.in_stock and coalesce(d.exposure, 0) < 15) t
    where n <= least(24, greatest(3, many / 40))),
  wanted as (select w.id, round(greatest(coalesce(s.s, 0), case when t.id is not null then 0.3 else -1 end)::numeric, 2)::real r
    from wholesale_products w left join scored s on s.id = w.id left join turns t on t.id = w.id where s.id is not null or t.id is not null or w.rank_score <> 0)
  -- The biggest changes first; what is left waits for the next hour, so that the table is never written all over.
  update wholesale_products w set rank_score = x.r from (select t.id, greatest(t.r, case when t.r = -1 then 0 else -1 end) r from wanted t join wholesale_products o on o.id = t.id where abs(o.rank_score - case when t.r = -1 then 0 else t.r end) > 0.04 order by abs(o.rank_score - case when t.r = -1 then 0 else t.r end) desc limit 4000) x where x.id = w.id;
  get diagnostics v_changed = row_count;

  -- For the same words: what several people opened, listed or ordered after searching them.
  delete from wholesale_rank_q where true;
  insert into wholesale_rank_q (q, code, boost)
  select q, item, least(1, ln(1 + sum(w * f)) / ln(40))::real from (
    select e.q, x.item, e.visitor, max(case e.name when 'click' then 1 when 'add' then 5 when 'lead' then 12 end) w, max(power(0.5, extract(epoch from now() - e.at) / 86400 / 30)) f
    from site_events e, unnest(e.items) x(item) where x.item is not null and e.side = 'mayoreo' and e.name in ('click', 'add', 'lead') and coalesce(e.q, '') <> '' and e.visitor is not null and e.at > now() - interval '120 days' group by 1, 2, 3) t
  group by q, item having count(distinct visitor) >= 2;
  get diagnostics v_q = row_count;

  with usual as (select (coalesce(sum(outcome), 0) + 2) / (coalesce(sum(exposure), 0) + 50) rate from did where side = 'usado')
  insert into product_rank (product_id, score, updated_at)
  select d.item::uuid, round(greatest(-0.6, least(1.0, ln(((d.outcome + 30 * u.rate) / (d.exposure + 30)) / u.rate) / ln(6)))::numeric, 2), now()
  from did d, usual u where d.side = 'usado' and d.item ~ '^[0-9a-f]{8}-[0-9a-f-]{27}$'
  on conflict (product_id) do update set score = excluded.score, updated_at = now() where product_rank.score is distinct from excluded.score;
  get diagnostics v_used = row_count;
  return jsonb_build_object('changed', v_changed, 'searches', v_q, 'listings', v_used);
end $$;

-- 4. Looking around without a search: what does well first, the newest among equals
create or replace function public.wholesale_browse(p jsonb) returns jsonb
language plpgsql volatile set search_path = public set statement_timeout = '20s' as $$
declare
  v_cat text := p->>'cat'; v_grp text := p->>'grp'; v_depot text := p->>'depot'; v_out jsonb; v_cards jsonb;
  v_per integer := least(greatest(coalesce((p->>'per')::integer, 24), 1), 100);
  v_page integer := greatest(coalesce((p->>'page')::integer, 1), 1);
  v_skip integer := (v_page - 1) * v_per;
begin
  perform wholesale_recount();
  if v_cat is null then select min(cat) into v_cat from wholesale_counts having count(distinct cat) = 1; end if;
  if v_grp is null and v_cat is not null then select min(grp) into v_grp from wholesale_counts where cat = v_cat having count(distinct grp) = 1; end if;

  if (p->>'cheap')::boolean then
    select jsonb_agg(card order by n) into v_cards from (
      select row_number() over (order by w.in_stock desc, w.price, w.created_at desc, w.id) n, w.id from wholesale_products w
      where w.status = 'active' and w.lead and w.price is not null and w.shelf_grp = any (array(select distinct grp from wholesale_counts where (v_cat is null or cat = v_cat) and (v_grp is null or grp = v_grp)))
        and (v_depot is null or coalesce(w.house, '') = v_depot)
      order by w.in_stock desc, w.price, w.created_at desc, w.id limit v_per offset v_skip) x, lateral wholesale_sizes(x.id) card;
  else
    -- One of every group in turn, so that the first screens show how much there is.
    select jsonb_agg(card order by y.n) into v_cards from (
      select x.id, row_number() over (order by x.in_stock desc, x.rn, g.n) n
      from (select grp, array_position(array(select jsonb_array_elements_text(p->'groups')), grp) n from (select distinct grp from wholesale_counts where (v_cat is null or cat = v_cat) and (v_grp is null or grp = v_grp) and (v_depot is null or depot = v_depot)) t) g
      cross join lateral (
        select w.id, w.in_stock, row_number() over (partition by w.in_stock order by w.rank_score desc, w.created_at desc, w.id) rn
        from (select id, in_stock, rank_score, created_at from wholesale_products s
              where s.status = 'active' and s.lead and s.shelf_grp = g.grp and s.price is not null and (v_depot is null or coalesce(s.house, '') = v_depot)
              order by s.in_stock desc, s.rank_score desc, s.created_at desc, s.id limit v_skip + v_per) w
      ) x
      order by 2 limit v_per offset v_skip) y, lateral wholesale_sizes(y.id) card;
  end if;

  select jsonb_build_object('products', coalesce(sum(products), 0), 'designs', coalesce(sum(designs), 0), 'from', min(price_from), 'to', max(price_to), 'least', min(least)) into v_out
  from wholesale_counts where (v_cat is null or cat = v_cat) and (v_grp is null or grp = v_grp) and (v_depot is null or depot = v_depot);
  if v_page = 1 then v_out := v_out || wholesale_ways(v_cat, v_depot); end if;
  return v_out || jsonb_build_object('cards', coalesce(v_cards, '[]'), 'category', v_cat, 'group', v_grp, 'near', false, 'page', v_page, 'pages', greatest(1, ceil((v_out->>'designs')::numeric / v_per)));
end $$;

/* What the back office says about a product, without the words of the search and its place. */
create or replace function public.wholesale_row(w public.wholesale_products) returns jsonb
language sql stable set search_path = public as $$ select to_jsonb(w) - array['words', 'heading', 'kinds', 'size_id', 'design_key', 'design', 'lead', 'indexed_at', 'code_no', 'price', 'least', 'plugin_ok', 'house', 'mark', 'rank_score']
  || jsonb_build_object('category', w.shelf_cat, 'group', w.shelf_grp, 'depot', w.house, 'ref', w.mark) $$;

-- 5. Second-hand: "recommended" = new, near, complete and well received; never ten of the same seller in a row
create or replace function public.products_recommended(
  p_categories text[] default null, p_country text default null, p_lat double precision default null, p_lng double precision default null, p_radius_km double precision default null,
  p_min_price numeric default null, p_max_price numeric default null, p_delivery text default null, p_limit integer default 20, p_offset integer default 0)
returns setof public.products language sql stable set search_path = public as $$
  with base as (
    select p r, case when p_lat is null or p_lng is null or p.latitude is null or p.longitude is null or (p.latitude = 0 and p.longitude = 0) then null
      else 6371 * 2 * asin(sqrt(power(sin(radians(p.latitude - p_lat) / 2), 2) + cos(radians(p_lat)) * cos(radians(p.latitude)) * power(sin(radians(p.longitude - p_lng) / 2), 2))) end km
    from products p
    where p.status = 'active' and p.deleted_at is null and (p_categories is null or p.category = any (p_categories)) and (p_country is null or upper(coalesce(p.country, '')) = upper(p_country))
      and (p_min_price is null or p.price >= p_min_price) and (p_max_price is null or p.price <= p_max_price) and (p_delivery is null or p.delivery_type in (p_delivery, 'both'))),
  scored as (
    select b.r, coalesce((b.r).is_promoted, false) up, 1.2 * exp(-greatest(0, extract(epoch from now() - coalesce((b.r).listed_at, (b.r).created_at))) / 86400 / 30)
      + case when b.km is null then 0 else 1.2 * exp(-b.km / 15) end + coalesce(k.score, 0)
      + 0.1 * least(case when jsonb_typeof(to_jsonb((b.r).images)) = 'array' then jsonb_array_length(to_jsonb((b.r).images)) else 0 end, 3) + case when length(coalesce((b.r).description, '')) > 60 then 0.15 else 0 end
      -- A little different every day, the same all day long.
      + 0.15 * (abs(hashtext((b.r).id::text || current_date::text)) % 1000) / 1000.0 s
    from base b left join product_rank k on k.product_id = (b.r).id where p_radius_km is null or b.km <= p_radius_km),
  spread as (select r, up, s - 0.45 * ln(row_number() over (partition by (r).seller_id order by s desc, (r).id)) s from scored)
  select (r).* from spread order by up desc, s desc, (r).created_at desc, (r).id limit least(greatest(coalesce(p_limit, 20), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
$$;

-- 6. For the back office: everything about the last days in one answer
create or replace function public.events_report(p_days integer default 7, p_side text default 'mayoreo') returns jsonb
language sql stable set search_path = public set statement_timeout = '60s' as $$
  with span as (select ((now() at time zone 'America/Mexico_City')::date - p_days + 1)::timestamp at time zone 'America/Mexico_City' a),
  e as materialized (select e.*, (e.at at time zone 'America/Mexico_City')::date d from site_events e, span where e.at >= span.a and (p_side = 'all' or e.side = p_side or (e.side = 'site' and e.name in ('page', 'leave', 'tap') and case p_side when 'mayoreo' then e.path like '/mayoreo%' else e.path not like '/mayoreo%' end))),
  o as (select o.*, (o.created_at at time zone 'America/Mexico_City')::date d from wholesale_orders o, span where o.created_at >= span.a and o.status <> 'replaced' and p_side in ('mayoreo', 'all')),
  items as (select i.item, sum(seen) seen, sum(clicks) clicks, sum(views) views, sum(seconds) seconds, sum(adds) adds, sum(leads) leads, sum(sales) sales from item_days i where i.day > (now() at time zone 'America/Mexico_City')::date - p_days and i.side = case when p_side = 'all' then 'mayoreo' else p_side end group by i.item),
  named as (select i.*, coalesce(w.title_es, p.title_es, p.title, i.item) as title, w.title_zh, coalesce(w.images[1], to_jsonb(p.images)->>0) picture, coalesce(w.shelf_grp, p.category) grp, coalesce(w.price, p.price) price, w.rank_score
    from items i left join wholesale_products w on w.code = i.item left join products p on i.item ~ '^[0-9a-f]{8}-[0-9a-f-]{27}$' and p.id::text = i.item),
  s as (select q, sum(searches) searches, sum(visitors) visitors, sum(empty) empty, sum(near) near, sum(clicks) clicks, sum(adds) adds, sum(leads) leads, max(results) results from search_days where day > (now() at time zone 'America/Mexico_City')::date - p_days and (p_side = 'all' or side = p_side) group by q)
  select jsonb_build_object(
    'totals', (select jsonb_build_object('visitors', count(distinct visitor), 'visits', count(distinct visit), 'pages', count(*) filter (where name = 'page'), 'searches', count(*) filter (where name = 'search'), 'empty', count(*) filter (where name = 'search' and n = 0),
        'searchers', count(distinct visitor) filter (where name = 'search'), 'seen', coalesce(sum(cardinality(items)) filter (where name = 'seen'), 0), 'clicks', count(*) filter (where name = 'click'), 'clickers', count(distinct visitor) filter (where name = 'click'), 'viewers', count(distinct visitor) filter (where name = 'view'),
        'adds', count(*) filter (where name in ('add', 'favorite')), 'adders', count(distinct visitor) filter (where name in ('add', 'favorite')), 'leads', count(*) filter (where name in ('lead', 'chat', 'checkout')), 'leaders', count(distinct visitor) filter (where name in ('lead', 'chat', 'checkout')),
        'seconds', round(avg(n) filter (where name = 'leave')), 'voice', count(*) filter (where name = 'voice')) from e)
      || (select jsonb_build_object('orders', count(*), 'asked', coalesce(sum(total), 0), 'paid', count(*) filter (where status in ('paid', 'shipped', 'done')), 'paid_value', coalesce(sum(total) filter (where status in ('paid', 'shipped', 'done')), 0)) from o),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', g.d, 'visitors', coalesce(x.v, 0), 'searches', coalesce(x.s, 0), 'clicks', coalesce(x.c, 0), 'adds', coalesce(x.a, 0), 'leads', coalesce(x.l, 0), 'orders', (select count(*) from o where o.d = g.d)) order by g.d)
      from (select generate_series((now() at time zone 'America/Mexico_City')::date - p_days + 1, (now() at time zone 'America/Mexico_City')::date, interval '1 day')::date d) g
      left join (select d, count(distinct visitor) v, count(*) filter (where name = 'search') s, count(*) filter (where name = 'click') c, count(*) filter (where name in ('add', 'favorite')) a, count(*) filter (where name in ('lead', 'chat', 'checkout')) l from e group by d) x using (d)), '[]'),
    'searches', coalesce((select jsonb_agg(to_jsonb(t) order by t.searches desc, t.q) from (select * from s order by searches desc, q limit 100) t), '[]'),
    'empty', coalesce((select jsonb_agg(to_jsonb(t) order by t.empty desc, t.q) from (select * from s where empty > 0 or near * 2 > searches order by empty desc, searches desc, q limit 100) t), '[]'),
    'ignored', coalesce((select jsonb_agg(to_jsonb(t) order by t.searches desc, t.q) from (select * from s where clicks = 0 and empty = 0 and searches > 1 order by searches desc, q limit 60) t), '[]'),
    'best', coalesce((select jsonb_agg(to_jsonb(t) order by t.sales desc, t.leads desc, t.adds desc, t.clicks desc, t.item) from (select * from named order by sales desc, leads desc, adds desc, clicks desc, item limit 100) t), '[]'),
    'weak', coalesce((select jsonb_agg(to_jsonb(t) order by t.seen desc, t.item) from (select * from named where seen >= 20 and clicks = 0 and adds = 0 and leads = 0 order by seen desc, item limit 60) t), '[]'),
    'groups', coalesce((select jsonb_agg(to_jsonb(t) order by t.clicks desc) from (select grp, sum(seen) seen, sum(clicks) clicks, sum(adds) adds, sum(leads) leads, sum(sales) sales from named where grp is not null group by grp order by sum(clicks) desc limit 80) t), '[]'),
    'places', coalesce((select jsonb_agg(jsonb_build_object('pos', b, 'seen', n, 'clicks', c) order by b) from (
        select b, sum(s) n, sum(c) c from (
          select least((x.p - 1) / 6, 9) b, count(*) s, 0 c from e, unnest(e.pos) x(p) where name = 'seen' and x.p > 0 group by 1 union all select least((e.pos[1] - 1) / 6, 9), 0, count(*) from e where name = 'click' and e.pos[1] > 0 group by 1) u group by b) t), '[]'),
    'pages', coalesce((select jsonb_agg(to_jsonb(t) order by t.pages desc) from (select coalesce(path, '') path, count(*) filter (where name = 'page') pages, count(distinct visitor) visitors, round(avg(n) filter (where name = 'leave')) seconds, round(avg((extra->>'depth')::numeric) filter (where name = 'leave')) depth from e where name in ('page', 'leave') group by 1 order by 2 desc limit 60) t), '[]'),
    'taps', coalesce((select jsonb_agg(to_jsonb(t) order by t.taps desc) from (select extra->>'label' label, regexp_replace(coalesce(path, ''), '^/(mayoreo/)(M-\d+|m-\d+)$', '/\1…') path, count(*) taps, count(distinct visitor) visitors from e where name = 'tap' and extra ? 'label' group by 1, 2 order by 3 desc limit 80) t), '[]'),
    'sources', coalesce((select jsonb_agg(to_jsonb(t) order by t.visitors desc) from (select coalesce(nullif(source, ''), '') source, count(distinct visitor) visitors, count(distinct visitor) filter (where name in ('add', 'favorite')) adders, count(distinct visitor) filter (where name in ('lead', 'chat', 'checkout')) leaders from e group by 1 order by 2 desc limit 40) t), '[]'),
    'cities', coalesce((select jsonb_agg(to_jsonb(t) order by t.visitors desc) from (select coalesce(country, '') country, coalesce(region, '') region, coalesce(city, '') city, count(distinct visitor) visitors, count(distinct visitor) filter (where name in ('lead', 'chat', 'checkout')) leaders from e group by 1, 2, 3 order by 4 desc limit 40) t), '[]'),
    'devices', coalesce((select jsonb_agg(to_jsonb(t) order by t.visitors desc) from (select coalesce(device, '') device, coalesce(lang, '') lang, count(distinct visitor) visitors, count(distinct visitor) filter (where name in ('lead', 'chat', 'checkout')) leaders from e group by 1, 2 order by 3 desc limit 20) t), '[]'),
    'speed', (select jsonb_build_object('median', percentile_cont(0.5) within group (order by (extra->>'ms')::numeric), 'slow', percentile_cont(0.95) within group (order by (extra->>'ms')::numeric)) from e where name = 'search' and extra ? 'ms'))
$$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('events_people', 'events_digest', 'events_report', 'rank_goods', 'products_recommended', 'wholesale_browse', 'wholesale_row') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select public.events_digest(); select public.rank_goods(); select count(*) from public.site_events;
