-- 2026-12-24 · Wholesale for hundreds of thousands of products
-- The catalogue is searched, counted, sorted and paged in the database instead of being read into the server's memory.
-- Additive only: new columns, two small tables, indexes and functions. Nothing that a product says today is changed or filled in.
-- Run it before the version of the app that uses it goes live; the older version goes on working with it.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '180s';
set local search_path = public, extensions;

create extension if not exists pg_trgm with schema extensions;

-- 1. Codes go on after M-9999. lpad() alone cuts M-10000 down to M-1000, which is taken.
create or replace function public.next_wholesale_code() returns text
language plpgsql volatile set search_path = public as $$
declare n text := nextval('public.wholesale_code_seq')::text;
begin
  return 'M-' || lpad(n, greatest(4, length(n)), '0');
end $$;
alter table public.wholesale_products alter column code set default public.next_wholesale_code();

-- 2. Columns
alter table public.wholesale_products
  -- What the app reads from the name (api/_lib/domain/wholesaleIndex.ts), so that the database can search and count.
  add column if not exists shelf_cat  text,
  add column if not exists shelf_grp  text,
  add column if not exists filed      text not null default '',    -- where the supplier's file has it: helps to find its group, never shown
  add column if not exists family     text,                        -- said by the supplier's file: these are one design in several sizes or colours
  add column if not exists design     text,                        -- what all of a design have in common: the family, or the middle of the name
  add column if not exists kinds      text[] not null default '{}',
  add column if not exists size_id    text,
  add column if not exists heading    text not null default '',    -- the name, folded, a space around every word
  add column if not exists words      text not null default '',    -- everything that finds it, the same way
  add column if not exists plugin_ok  boolean not null default false,
  add column if not exists indexed_at timestamptz,
  -- One product speaks for its design: the cheapest in stock (wholesale_recount).
  add column if not exists lead       boolean not null default true,
  -- Said of the goods.
  add column if not exists pack       integer check (pack is null or pack > 0),   -- pieces inside one unit: a card with 4 clips
  add column if not exists doubt      text not null default '',    -- why somebody has to decide before customers see it
  -- Internal: never in what the public functions below return.
  add column if not exists cost         numeric check (cost is null or cost >= 0),  -- what one unit costs at the supplier
  add column if not exists supplier     text not null default '',
  add column if not exists supplier_sku text not null default '';
alter table public.wholesale_products
  add column if not exists price   numeric generated always as ((tiers->0->>'price')::numeric) stored,
  add column if not exists least   integer generated always as ((tiers->0->>'min')::integer) stored,
  add column if not exists code_no bigint  generated always as (nullif(regexp_replace(code, '\D', '', 'g'), '')::bigint) stored;
-- The first products say their warehouse (WH-11) and their reference (DS-MX-…) only in the internal note. Nothing is written into
-- them: `house` and `mark` are worked out by the database and say it for all of them. `depot` and `ref` are what somebody filled in.
alter table public.wholesale_products
  add column if not exists house text generated always as (coalesce(depot, ltrim(substring(note_zh from '\mWH-(\d{1,3})\M'), '0'))) stored,
  add column if not exists mark  text generated always as (coalesce(ref, substring(note_zh from 'DS-MX-\d+'))) stored;
-- Two warehouses never have the same design, however they call it; nor have bags and boxes.
alter table public.wholesale_products
  add column if not exists design_key text generated always as (case when design is null then null else
    coalesce(shelf_grp, '') || '|' || coalesce(depot, ltrim(substring(note_zh from '\mWH-(\d{1,3})\M'), '0'), '') || '|' || design end) stored;

-- 3. Indexes
create index if not exists idx_wholesale_words   on public.wholesale_products using gin (words extensions.gin_trgm_ops) where status = 'active';
create index if not exists idx_wholesale_group   on public.wholesale_products (shelf_grp, in_stock desc, created_at desc, id) where status = 'active' and lead;
create index if not exists idx_wholesale_depot   on public.wholesale_products (house, shelf_grp, in_stock desc, created_at desc, id) where status = 'active' and lead;
create index if not exists idx_wholesale_newest  on public.wholesale_products (created_at desc, id);
create index if not exists idx_wholesale_design  on public.wholesale_products (design_key) where design_key is not null;
create index if not exists idx_wholesale_code_no on public.wholesale_products (code_no);
create index if not exists idx_wholesale_unread  on public.wholesale_products (id) where indexed_at is null;
-- The same product of a supplier's file is there once, also when two imports run at the same time.
do $$ begin
  if not exists (select 1 from public.wholesale_products where mark is not null group by mark having count(*) > 1) then
    create unique index if not exists uq_wholesale_mark on public.wholesale_products (mark);
  else raise exception 'Some products share a ref: solve that first (select mark, array_agg(code) from wholesale_products where mark is not null group by mark having count(*) > 1)';
  end if;
end $$;

-- 4. How much there is of everything, counted again shortly after a change.
create table if not exists public.wholesale_counts (
  grp text not null, cat text not null, depot text not null default '',
  designs integer not null, products integer not null, in_stock integer not null,
  price_from numeric, price_to numeric, least integer, picture text, changed timestamptz,
  primary key (grp, depot)
);
create table if not exists public.wholesale_state (
  id boolean primary key default true check (id), dirty boolean not null default true, counted_at timestamptz not null default 'epoch'
);
insert into public.wholesale_state default values on conflict do nothing;
alter table public.wholesale_counts enable row level security;
alter table public.wholesale_state enable row level security;
revoke all on public.wholesale_counts, public.wholesale_state from public, anon, authenticated;
grant select, insert, update, delete on public.wholesale_counts, public.wholesale_state to service_role;

create or replace function public.wholesale_touched() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update wholesale_state set dirty = true where not dirty;
  return null;
end $$;
drop trigger if exists wholesale_touched on public.wholesale_products;
-- Not for `lead`, which counting itself sets.
create trigger wholesale_touched
  after insert or delete or update of status, in_stock, tiers, shelf_grp, shelf_cat, house, design, images, title_es on public.wholesale_products
  for each statement execute function public.wholesale_touched();

create index if not exists idx_wholesale_updated on public.wholesale_products (updated_at);

/* Counts again when something changed, at most every 30 seconds; false: nothing to do, or somebody else is at it. */
create or replace function public.wholesale_recount(p_now boolean default false) returns boolean
language plpgsql volatile set search_path = public set statement_timeout = '120s' as $$
declare s wholesale_state;
begin
  select * into s from wholesale_state where id;
  if not p_now then
    if s.counted_at > now() - interval '30 seconds' then return false; end if;
    -- What was being written while it counted the last time is not in the numbers yet, and nobody said so.
    if not s.dirty and not exists (select 1 from wholesale_products where updated_at > s.counted_at - interval '1 minute') then return false; end if;
  end if;
  if not pg_try_advisory_xact_lock(hashtext('wholesale_recount')) then return false; end if;
  update wholesale_state set dirty = false, counted_at = now() where id;
  with first as (
    select distinct on (design_key) id, design_key from wholesale_products
    where status = 'active' and price is not null and design_key is not null
    order by design_key, in_stock desc, price, id
  )
  update wholesale_products w set lead = (w.id = f.id) from first f
  where w.design_key = f.design_key and w.lead is distinct from (w.id = f.id);
  delete from wholesale_counts;
  insert into wholesale_counts (grp, cat, depot, designs, products, in_stock, price_from, price_to, least, picture, changed)
  select shelf_grp, min(shelf_cat), coalesce(house, ''), count(*) filter (where lead), count(*), count(*) filter (where in_stock), min(price), max(price), min(least),
    (array_agg(images[1] order by in_stock desc, created_at desc, id) filter (where lead and images[1] is not null))[1], max(updated_at)
  from wholesale_products
  where status = 'active' and price is not null and shelf_grp is not null
  group by shelf_grp, coalesce(house, '');
  return true;
end $$;

-- 5. What customers see

/* One product as the page gets it. Nothing internal is in here. */
create or replace function public.wholesale_card(w public.wholesale_products) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('id', w.id, 'code', w.code, 'title_es', w.title_es, 'title_zh', w.title_zh, 'description_es', w.description_es,
    'images', to_jsonb(w.images), 'tiers', w.tiers, 'step', w.step, 'box_units', w.box_units, 'box_weight_kg', w.box_weight_kg, 'pack', w.pack,
    'in_stock', w.in_stock, 'category', w.shelf_cat, 'group', w.shelf_grp, 'depot', w.house, 'shops', to_jsonb(w.shops))
$$;

/* Conditions of a search: every word, in one of its spellings or as the name of a group. [{"like": ["% aret%"], "grp": ["aretes"]}, …] */
create or replace function public.wholesale_said(p_words jsonb, p_join text default ' and ') returns text
language sql immutable set search_path = public as $$
  select coalesce(string_agg('(' || one || ')', p_join), 'true') from (
    select concat_ws(' or ',
      (select string_agg(format('w.words like %L', x), ' or ') from jsonb_array_elements_text(e->'like') x),
      case when jsonb_array_length(coalesce(e->'grp', '[]')) > 0 then format('w.shelf_grp = any (%L::text[])', (select array_agg(x) from jsonb_array_elements_text(e->'grp') x)) end) as one
    from jsonb_array_elements(p_words) e) t
$$;

/**
 * Searching and narrowing. p: cat, grp, kind, size, depot, cheap, page, per; codes (exactly these products); words, wide, pieces
 * (see wholesale_said), plain (the words as said), home (groups the search is the name of), start (how a name begins that is
 * meant: [[" bolsa %"], [" bolsa%"]], the best first); groups (all group ids in the order goods are mixed); motifs (categories where the motif is what one chooses by); and
 * for the assistants plugin, stock, shop + shop_cats, max + quantity.
 */
create or replace function public.wholesale_find(p jsonb) returns jsonb
language plpgsql volatile set search_path = public, extensions set statement_timeout = '20s' as $$
declare
  v_where text := 'w.status = ''active'' and w.price is not null and w.shelf_grp is not null';
  v_rank text := '0'; v_near boolean := false; v_found boolean; v_most integer; v_n integer; v_hits text; v_said text; v_order text; v_out jsonb;
  v_cat text := p->>'cat'; v_grp text := p->>'grp';
  v_per integer := least(greatest(coalesce((p->>'per')::integer, 24), 1), 100);
  v_page integer := greatest(coalesce((p->>'page')::integer, 1), 1);
  v_words boolean := jsonb_array_length(coalesce(p->'words', '[]')) > 0;
  -- Narrowed only by what is counted already: category, group, warehouse.
  v_plain boolean := not v_words and not (p ?| array['codes', 'plugin', 'stock', 'shop', 'max']);
  v_in text; v_shown text;
begin
  perform wholesale_recount();
  -- A catalogue with a single category starts inside it; a category with a single group too.
  if v_cat is null then select min(cat) into v_cat from wholesale_counts having count(distinct cat) = 1; end if;
  if v_grp is null and v_cat is not null then select min(grp) into v_grp from wholesale_counts where cat = v_cat having count(distinct grp) = 1; end if;

  if p ? 'depot' then v_where := v_where || format(' and coalesce(w.house, '''') = %L', p->>'depot'); end if;
  if (p->>'plugin')::boolean then v_where := v_where || ' and w.plugin_ok'; end if;
  if (p->>'stock')::boolean then v_where := v_where || ' and w.in_stock'; end if;
  if p ? 'shop' then
    v_where := v_where || format(' and (case when w.shops = ''{}'' then w.shelf_cat = any (%L::text[]) or w.shelf_cat = ''otros'' else w.shops @> array[%L] end)',
      array(select jsonb_array_elements_text(p->'shop_cats')), p->>'shop');
  end if;
  if p ? 'max' then
    v_where := v_where || format(' and (select (t->>''price'')::numeric from jsonb_array_elements(w.tiers) t where (t->>''min'')::integer <= greatest(%s, w.least) order by (t->>''min'')::integer desc limit 1) <= %s',
      coalesce((p->>'quantity')::integer, 0), (p->>'max')::numeric);
  end if;
  if p ? 'codes' then
    v_where := v_where || format(' and w.code = any (%L::text[])', array(select jsonb_array_elements_text(p->'codes')));
    v_rank := format('array_position(%L::text[], w.code)', array(select jsonb_array_elements_text(p->'codes')));
  elsif not v_words and v_cat is not null then
    v_where := v_where || format(' and w.shelf_cat = %L', v_cat) || case when v_plain and v_grp is not null then format(' and w.shelf_grp = %L', v_grp) else '' end;
  end if;

  if v_words then
    v_said := wholesale_said(p->'words');
    execute 'select exists (select 1 from wholesale_products w where ' || v_where || ' and ' || v_said || ')' into v_found;
    if not v_found and p ? 'wide' then
      v_said := wholesale_said(p->'wide');
      execute 'select exists (select 1 from wholesale_products w where ' || v_where || ' and ' || v_said || ')' into v_found;
    end if;
    if not v_found then
      -- Nothing has all the words: what has most of them, at least half.
      v_near := true;
      select string_agg('(' || wholesale_said(jsonb_build_array(e)) || ')::integer', ' + '), count(*) into v_hits, v_n from jsonb_array_elements(coalesce(p->'pieces', p->'words')) e;
      v_said := wholesale_said(coalesce(p->'pieces', p->'words'), ' or ');
      execute 'select max(' || v_hits || ') from wholesale_products w where ' || v_where || ' and (' || v_said || ')' into v_most;
      if v_most > 0 and v_most * 2 >= v_n then v_said := '(' || v_said || ') and (' || v_hits || ') = ' || v_most;
      elsif jsonb_array_length(coalesce(p->'plain', '[]')) > 0 then
        -- Written another way: "audifnos".
        perform set_config('pg_trgm.word_similarity_threshold', '0.45', true);
        select string_agg(format('%L <%% w.words', x), ' and '), string_agg(format('word_similarity(%L, w.words)', x), ' + ') into v_said, v_rank from jsonb_array_elements_text(p->'plain') x;
        v_rank := '-(' || v_rank || ')';
      else v_said := 'false';
      end if;
    end if;
    if v_rank = '0' then
      -- Names that have all the words before what only its group says; of these, goods of the group that is called so ("mochila":
      -- school bags before bags to carry a cat); then names that begin with the word.
      select format('case when %s then 0 else 100 end', replace(wholesale_said((select jsonb_agg(y.said - 'grp') from jsonb_array_elements(p->'words') y(said))), 'w.words', 'w.heading'))
        || case when jsonb_array_length(coalesce(p->'home', '[]')) > 0 then format(' + case when w.shelf_grp = any (%L::text[]) then 0 else 10 end', array(select jsonb_array_elements_text(p->'home'))) else '' end
        || ' + case ' || coalesce(string_agg(format('when %s then %s', (select string_agg(format('w.heading like %L', x), ' or ') from jsonb_array_elements_text(e) x), n - 1), ' ' order by n), 'when false then 0') || ' else 9 end'
        into v_rank from jsonb_array_elements(p->'start') with ordinality s(e, n);
    end if;
    v_where := v_where || ' and ' || v_said;
  end if;

  v_in := concat_ws(' and ', 'true', case when v_cat is not null then format('c = %L', v_cat) end, case when v_grp is not null then format('g = %L', v_grp) end);
  v_shown := concat_ws(' and ', v_in, case when p ? 'kind' then format('k @> array[%L]', p->>'kind') end, case when p ? 'size' then format('s = %L', p->>'size') end);
  -- Exactly these codes were asked for: wherever they are.
  if p ? 'codes' then v_in := 'true'; v_shown := 'true'; end if;
  v_order := case
    when (p->>'cheap')::boolean then 'st desc, pr, at desc, d'
    when v_words or p ? 'codes' then 'st desc, rk, at desc, d'
    when v_grp is not null then 'st desc, at desc, d'
    else format('st desc, turn, array_position(%L::text[], g), d', array(select jsonb_array_elements_text(p->'groups'))) end;

  execute format($q$
    with m as materialized (
      select w.id, coalesce(w.design_key, w.id::text) d, w.shelf_cat c, w.shelf_grp g, w.kinds k, w.size_id s, w.price pr, w.least le, w.in_stock st, w.created_at at, w.images[1] im, %1$s rk
      from wholesale_products w where %2$s
    ),
    shown as materialized (select * from m where %3$s),
    cards as (select d, (array_agg(g order by st desc, pr))[1] g, bool_or(st) st, min(pr) pr, min(rk) rk, max(at) at from shown group by d),
    -- One of every group in turn, so that the first screens show how much there is.
    turns as (select *, row_number() over (partition by g, st order by at desc, d) turn from cards),
    placed as (select d, row_number() over (order by %4$s) n from turns),
    page as (select * from placed where n > %5$s and n <= %6$s)
    select jsonb_build_object(
      'products', (select count(*) from shown), 'designs', (select count(*) from cards),
      'cards', coalesce((select jsonb_agg(x.card order by x.n) from (
        select page.n, jsonb_agg(wholesale_card(w) order by w.in_stock desc, %12$s w.price, w.id) card
        from page join shown using (d) join wholesale_products w on w.id = shown.id group by page.n) x), '[]'))
      || case when %7$s then '{}'::jsonb else jsonb_build_object(
      'from', (select min(pr) from shown), 'to', (select max(pr) from shown), 'least', (select min(le) from shown),
      'categories', coalesce((select jsonb_object_agg(c, jsonb_build_object('designs', n, 'picture', im)) from (select c, count(distinct d) n, (array_agg(im order by st desc, at desc) filter (where im is not null))[1] im from m group by c) t), '{}'),
      'groups', coalesce((select jsonb_object_agg(g, jsonb_build_object('designs', n, 'picture', im)) from (select g, count(distinct d) n, (array_agg(im order by st desc, at desc) filter (where im is not null))[1] im from m where c = %8$L group by g) t), '{}'),
      'kinds', case when %9$s then coalesce((select jsonb_object_agg(x, jsonb_build_object('designs', n, 'picture', im)) from (select x, count(distinct d) n, (array_agg(im order by (k[1] = x) desc, st desc, at desc) filter (where im is not null))[1] im from m, unnest(k) x where %10$s group by x having count(distinct d) > 2) t), '{}') end,
      'sizes', case when %11$s then coalesce((select jsonb_object_agg(s, jsonb_build_object('designs', n, 'picture', im)) from (select s, count(distinct d) n, (array_agg(im order by st desc, at desc) filter (where im is not null))[1] im from m where s is not null and %10$s group by s having count(distinct d) > 2) t), '{}') end
    ) end
  $q$, v_rank, v_where, v_shown, v_order, (v_page - 1) * v_per, v_page * v_per, (v_page > 1)::text, v_cat,
    (v_grp is not null and coalesce((p->'motifs') ? v_cat, false))::text, v_in, (v_grp is not null)::text, case when v_words and not v_near then 'shown.rk,' else '' end) into v_out;
  if v_plain and v_page = 1 then v_out := v_out || wholesale_ways(v_cat, p->>'depot'); end if;
  return v_out || jsonb_build_object('category', v_cat, 'group', v_grp, 'near', v_near, 'page', v_page, 'pages', greatest(1, ceil((v_out->>'designs')::numeric / v_per)));
end $$;

/**
 * Looking around without a search: a category, a group or everything, of one warehouse or all. Counts are ready, and only the
 * products of the page are read. p: cat, grp, depot, cheap, page, per, groups (all ids in the order goods are mixed).
 */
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
        select w.id, w.in_stock, row_number() over (partition by w.in_stock order by w.created_at desc, w.id) rn
        from (select id, in_stock, created_at from wholesale_products s
              where s.status = 'active' and s.lead and s.shelf_grp = g.grp and s.price is not null and (v_depot is null or coalesce(s.house, '') = v_depot)
              order by s.in_stock desc, s.created_at desc, s.id limit v_skip + v_per) w
      ) x
      order by 2 limit v_per offset v_skip) y, lateral wholesale_sizes(y.id) card;
  end if;

  select jsonb_build_object('products', coalesce(sum(products), 0), 'designs', coalesce(sum(designs), 0), 'from', min(price_from), 'to', max(price_to), 'least', min(least)) into v_out
  from wholesale_counts where (v_cat is null or cat = v_cat) and (v_grp is null or grp = v_grp) and (v_depot is null or depot = v_depot);
  if v_page = 1 then v_out := v_out || wholesale_ways(v_cat, v_depot); end if;
  return v_out || jsonb_build_object('cards', coalesce(v_cards, '[]'), 'category', v_cat, 'group', v_grp, 'near', false, 'page', v_page, 'pages', greatest(1, ceil((v_out->>'designs')::numeric / v_per)));
end $$;

/* A product with the other sizes of its design, in stock first, from the cheapest up. */
create or replace function public.wholesale_sizes(p_id uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_agg(wholesale_card(s) order by s.in_stock desc, s.price, s.id)
  from wholesale_products w join wholesale_products s on s.id = w.id or (w.design_key is not null and s.design_key = w.design_key)
  where w.id = p_id and s.status = 'active' and s.price is not null
$$;

/* Categories, and the groups of one, with what they hold: {"categories": {id: {designs, picture}}, "groups": {…}} */
create or replace function public.wholesale_ways(p_cat text, p_depot text) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'categories', coalesce((select jsonb_object_agg(cat, jsonb_build_object('designs', n, 'picture', im)) from (
      select cat, sum(designs) n, (array_agg(picture order by designs desc) filter (where picture is not null))[1] im from wholesale_counts where p_depot is null or depot = p_depot group by cat) t where n > 0), '{}'),
    'groups', coalesce((select jsonb_object_agg(grp, jsonb_build_object('designs', n, 'picture', im)) from (
      select grp, sum(designs) n, (array_agg(picture order by designs desc) filter (where picture is not null))[1] im from wholesale_counts where cat = p_cat and (p_depot is null or depot = p_depot) group by grp) t where n > 0), '{}'))
$$;

/* Motifs and sizes worth a button within one group: {"kinds": {id: {designs, picture}}, "sizes": {…}} */
create or replace function public.wholesale_traits(p_grp text, p_depot text, p_kinds boolean) returns jsonb
language sql stable set search_path = public as $$
  with m as materialized (
    select coalesce(w.design_key, w.id::text) d, w.kinds k, w.size_id s, w.images[1] im, w.in_stock st, w.created_at at from wholesale_products w
    where w.status = 'active' and w.price is not null and w.shelf_grp = p_grp and (p_depot is null or coalesce(w.house, '') = p_depot) and (w.size_id is not null or (p_kinds and w.kinds <> '{}')))
  select jsonb_build_object(
    'kinds', case when p_kinds then coalesce((select jsonb_object_agg(x, jsonb_build_object('designs', n, 'picture', im)) from (
      select x, count(distinct d) n, (array_agg(im order by (k[1] = x) desc, st desc, at desc) filter (where im is not null))[1] im from m, unnest(k) x group by x having count(distinct d) > 2) t), '{}') else '{}' end,
    'sizes', coalesce((select jsonb_object_agg(s, jsonb_build_object('designs', n, 'picture', im)) from (
      select s, count(distinct d) n, (array_agg(im order by st desc, at desc) filter (where im is not null))[1] im from m where s is not null group by s having count(distinct d) > 2) t), '{}'))
$$;

/* These products as they are today; what is not on sale is missing. */
create or replace function public.wholesale_goods(p_codes text[]) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(wholesale_card(w) order by x.n), '[]') from unnest(p_codes) with ordinality x(code, n) join wholesale_products w on w.code = upper(x.code)
  where w.status = 'active' and w.price is not null and w.shelf_grp is not null
$$;

/* One product, every size of its design and others like it: the same motif first, then the most alike by name. */
create or replace function public.wholesale_detail(p_code text, p_many integer default 8) returns jsonb
language sql stable set search_path = public, extensions as $$
  with own as (select w as r, w.id, w.shelf_grp, w.kinds[1] as motif, w.heading, w.design_key from wholesale_products w where code = upper(p_code) and status = 'active' and price is not null and shelf_grp is not null),
  alike as (
    select w.id, row_number() over (order by (w.kinds[1] = own.motif) is true desc, similarity(w.heading, own.heading) desc, w.created_at desc, w.id) n
    from own join wholesale_products w on w.shelf_grp = own.shelf_grp
    where w.status = 'active' and w.lead and w.in_stock and w.price is not null and w.id <> own.id and (own.design_key is null or w.design_key is distinct from own.design_key)
    order by 2 limit least(greatest(p_many, 1), 24))
  select jsonb_build_object('product', wholesale_card(own.r),
    'sizes', (select jsonb_agg(wholesale_card(s) order by s.price, s.id) from wholesale_products s where s.status = 'active' and s.price is not null and (s.id = own.id or s.design_key = own.design_key)),
    'similar', coalesce((select jsonb_agg(wholesale_card(w) order by a.n) from alike a join wholesale_products w on w.id = a.id), '[]'))
  from own
$$;

/* Every category and group with what it holds: [{grp, cat, designs, products, in_stock, from, to, least, picture, changed}] */
create or replace function public.wholesale_directory() returns jsonb
language plpgsql volatile set search_path = public as $$
begin
  perform wholesale_recount();
  return (select coalesce(jsonb_agg(to_jsonb(t)), '[]') from (
    select grp, min(cat) cat, sum(designs)::integer designs, sum(products)::integer products, sum(in_stock)::integer in_stock, min(price_from) "from", max(price_to) "to", min(least) least,
      (array_agg(picture order by designs desc) filter (where picture is not null))[1] picture, max(changed) changed
    from wholesale_counts group by grp) t);
end $$;

/**
 * What a first order is chosen from: of the warehouses that have most of what this shop sells, a few products of every group,
 * those first whose smallest order is nearest to an even share of the money.
 */
create or replace function public.wholesale_pool(p_groups text[], p_share numeric, p_most numeric, p_depots integer, p_each integer default 4, p_shop text default null, p_plugin boolean default false) returns jsonb
language sql volatile set search_path = public set statement_timeout = '20s' as $$
  with houses as (
    select depot from wholesale_counts where grp = any (p_groups) and in_stock > 0
    group by depot order by count(*) desc, sum(in_stock) desc, depot limit greatest(p_depots, 1)),
  chosen as (
    select x.id, x.n, h.depot, g.o from houses h cross join unnest(p_groups) with ordinality g(grp, o)
    cross join lateral (
      select w.id, row_number() over (order by abs(w.price * w.least - p_share), w.created_at desc, w.id) n from wholesale_products w
      where w.status = 'active' and w.lead and w.in_stock and coalesce(w.house, '') = h.depot and w.shelf_grp = g.grp and w.price * w.least <= p_most
        and (p_shop is null or w.shops = '{}' or w.shops @> array[p_shop]) and (not p_plugin or w.plugin_ok)
      order by 2 limit p_each) x)
  select coalesce(jsonb_agg(wholesale_card(w) order by c.n, c.o, c.depot), '[]') from chosen c join wholesale_products w on w.id = c.id
$$;

-- 6. For search engines, feeds and other machines: everything, in pieces

/* Products by number, a piece at a time: after p_after up to p_to. `first`: the lowest number of the design, when it comes in several. */
create or replace function public.wholesale_after(p_after bigint, p_many integer default 1000, p_to bigint default null, p_cat text default null, p_grp text default null) returns jsonb
language sql stable set search_path = public set statement_timeout = '20s' as $$
  select coalesce(jsonb_agg(jsonb_build_object('no', w.code_no, 'code', w.code, 'title_es', w.title_es, 'title_zh', w.title_zh, 'description_es', w.description_es, 'images', to_jsonb(w.images), 'tiers', w.tiers, 'step', w.step,
      'pack', w.pack, 'in_stock', w.in_stock, 'category', w.shelf_cat, 'group', w.shelf_grp, 'changed', w.updated_at, 'plugin', w.plugin_ok,
      'first', case when w.design_key is not null then (select case when count(*) > 1 then min(s.code_no) end from wholesale_products s where s.design_key = w.design_key and s.status = 'active' and s.price is not null) end) order by w.code_no), '[]')
  from (select * from wholesale_products where code_no > p_after and (p_to is null or code_no <= p_to) and status = 'active' and price is not null and shelf_grp is not null
          and (p_cat is null or shelf_cat = p_cat) and (p_grp is null or shelf_grp = p_grp)
        order by code_no limit least(greatest(p_many, 1), 2000)) w
$$;
/* The pieces of the site map: every p_size numbers, with the last change. */
create or replace function public.wholesale_parts(p_size integer) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('part', part, 'goods', n, 'changed', at) order by part), '[]')
  from (select (code_no - 1) / p_size + 1 part, count(*) n, max(updated_at) at from wholesale_products where status = 'active' and price is not null group by 1) t
$$;
/* What changed since, also what is not on sale any more. */
create or replace function public.wholesale_changed(p_since timestamptz, p_many integer default 10000) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'group', shelf_grp, 'category', shelf_cat)), '[]')
  from (select code, shelf_grp, shelf_cat from wholesale_products where updated_at > p_since and shelf_grp is not null order by updated_at desc limit p_many) t
$$;
/* The newest designs: [{card, sizes, at}] */
create or replace function public.wholesale_newest(p_cat text default null, p_grp text default null, p_many integer default 100) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('card', wholesale_card(w), 'sizes', greatest(1, (select count(*) from wholesale_products s where s.design_key = t.design_key and s.status = 'active')), 'at', created_at) order by created_at desc, id), '[]')
  from (select w, w.id, w.created_at, w.design_key from wholesale_products w where w.status = 'active' and w.lead and w.in_stock and w.price is not null and w.shelf_grp is not null and (p_cat is null or w.shelf_cat = p_cat) and (p_grp is null or w.shelf_grp = p_grp)
        order by w.created_at desc, w.id limit least(p_many, 200)) t
$$;

-- 7. For the back office

/* The condition the filters of the back office stand for. p: show, cat, grp, depot, q (words) */
create or replace function public.wholesale_filter(p jsonb, p_part text default 'all') returns text
language sql immutable set search_path = public as $$
  select concat_ws(' and ', 'true',
    case when p_part in ('all', 'show') then case p->>'show' when 'active' then 'w.status = ''active''' when 'hidden' then 'w.status = ''hidden''' when 'out' then 'not w.in_stock' when 'doubt' then 'w.doubt <> ''''' end end,
    case when p_part not in ('all', 'slug') then null when p ? 'grp' then format('w.shelf_grp = %L', p->>'grp') when p ? 'cat' then format('w.shelf_cat = %L', p->>'cat') end,
    case when p_part in ('all', 'depot') and p ? 'depot' then format('coalesce(w.house, '''') = %L', p->>'depot') end,
    case when p_part in ('all', 'words') then (select string_agg(format('lower(concat_ws('' '', w.title_zh, w.title_es, w.code, w.mark, w.supplier, w.supplier_sku, w.note_zh, w.doubt)) like %L', '%' || replace(replace(replace(lower(x), '\', '\\'), '%', '\%'), '_', '\_') || '%'), ' and ') from jsonb_array_elements_text(coalesce(p->'q', '[]')) x) end)
$$;
create or replace function public.wholesale_row(w public.wholesale_products) returns jsonb
language sql stable set search_path = public as $$ select to_jsonb(w) - array['words', 'heading', 'kinds', 'size_id', 'design_key', 'design', 'lead', 'indexed_at', 'code_no', 'price', 'least', 'plugin_ok', 'house', 'mark']
  || jsonb_build_object('category', w.shelf_cat, 'group', w.shelf_grp, 'depot', w.house, 'ref', w.mark) $$;

/* Fifty of what the filters show; every filter counts within the others, so a number on a button is what pressing it shows. */
create or replace function public.wholesale_stock(p jsonb) returns jsonb
language plpgsql stable set search_path = public set statement_timeout = '30s' as $$
declare v_out jsonb; v_per integer := least(greatest(coalesce((p->>'per')::integer, 50), 1), 200); v_page integer := greatest(coalesce((p->>'page')::integer, 1), 1);
begin
  execute format($q$
    with w as materialized (select w.id, w.status, w.in_stock, w.doubt, w.shelf_grp, w.shelf_cat, w.house, w.created_at from wholesale_products w where %1$s),
    page as (select id, row_number() over (order by created_at desc, id) n from w where %2$s and %3$s and %4$s order by created_at desc, id limit %5$s offset %6$s)
    select jsonb_build_object(
      'total', (select count(*) from wholesale_products),
      'unsorted', (select count(*) from wholesale_products where grp is null and shelf_grp = 'otros'),
      'shows', (select jsonb_build_object('all', count(*), 'active', count(*) filter (where status = 'active'), 'hidden', count(*) filter (where status = 'hidden'), 'out', count(*) filter (where not in_stock), 'doubt', count(*) filter (where doubt <> '')) from w where %3$s and %4$s),
      'groups', coalesce((select jsonb_object_agg(g, n) from (select coalesce(shelf_grp, 'otros') g, count(*) n from w where %2$s and %4$s group by 1) t), '{}'),
      'depots', coalesce((select jsonb_agg(jsonb_build_object('id', d, 'count', n)) from (select coalesce(house, '') d, count(*) n from w where %2$s and %3$s group by 1) t), '[]'),
      'found', (select count(*) from w where %2$s and %3$s and %4$s),
      'products', coalesce((select jsonb_agg(wholesale_row(x) order by page.n) from page join wholesale_products x on x.id = page.id), '[]'))
  $q$, wholesale_filter(p, 'words'), wholesale_filter(p, 'show'), wholesale_filter(p, 'slug'), wholesale_filter(p, 'depot'), v_per, (v_page - 1) * v_per) into v_out;
  return v_out;
end $$;

/* Products with everything internal, by code or by id. */
create or replace function public.wholesale_inside(p_codes text[] default '{}', p_ids uuid[] default '{}') returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(wholesale_row(w)), '[]') from wholesale_products w where w.code = any (p_codes) or w.id = any (p_ids)
$$;

/* Which references of a supplier's file are there already. */
create or replace function public.wholesale_known(p_refs text[]) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('ref', mark, 'id', id, 'code', code, 'images', to_jsonb(images), 'in_stock', in_stock, 'status', status, 'grp', grp)), '[]')
  from wholesale_products where mark = any (p_refs)
$$;

/**
 * The same change for many: by ids, or for everything the filters show, some thousands at a time. set: in_stock, status, or
 * grp with shelf_grp and shelf_cat; settled: somebody has decided, so the doubt is gone. Answers {changed, left}.
 */
create or replace function public.wholesale_change(p_ids uuid[], p_where jsonb, p_set jsonb, p_many integer default 3000) returns jsonb
language plpgsql volatile set search_path = public set statement_timeout = '60s' as $$
declare v_if text; v_not text; v_out jsonb; v_left bigint;
begin
  v_if := case when p_ids is not null then format('w.id = any (%L::uuid[])', p_ids) else wholesale_filter(p_where) end;
  -- What is that way already is not touched again.
  v_not := concat_ws(' or ', 'false',
    case when p_set ? 'in_stock' then format('w.in_stock is distinct from %L::boolean', p_set->>'in_stock') end,
    case when p_set ? 'status' then format('w.status is distinct from %L', p_set->>'status') end,
    case when p_set ? 'grp' then format('w.grp is distinct from %L or w.shelf_grp is distinct from %L', p_set->>'grp', p_set->>'grp') end,
    case when (p_set->>'settled')::boolean then 'w.doubt <> ''''' end);
  execute format($q$
    with few as (select w.id from wholesale_products w where (%1$s) and (%2$s) order by w.id limit %3$s for update),
    done as (
      update wholesale_products w set
        in_stock = coalesce((%4$L::jsonb->>'in_stock')::boolean, w.in_stock), status = coalesce(%4$L::jsonb->>'status', w.status),
        grp = coalesce(%4$L::jsonb->>'grp', w.grp), shelf_grp = coalesce(%4$L::jsonb->>'grp', w.shelf_grp), shelf_cat = coalesce(%4$L::jsonb->>'cat', w.shelf_cat),
        doubt = case when (%4$L::jsonb->>'settled')::boolean then '' else w.doubt end, updated_at = now()
      from few where w.id = few.id returning w.code, w.shelf_grp, w.shelf_cat)
    select jsonb_build_object('changed', (select count(*) from done), 'products', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'group', shelf_grp, 'category', shelf_cat)) from done), '[]'))
  $q$, v_if, v_not, least(greatest(p_many, 1), 5000), p_set) into v_out;
  if (v_out->>'changed')::integer < p_many then v_left := 0;
  else execute format('select count(*) from wholesale_products w where (%s) and (%s)', v_if, v_not) into v_left;
       v_left := v_left - (v_out->>'changed')::integer; end if;
  return v_out || jsonb_build_object('left', greatest(v_left, 0));
end $$;

/**
 * New prices from what things cost: cost ÷ p_by, up to whole pesos; 0.88 leaves 12 % of the price. For everything the filters show
 * that has a cost and a single price. The same call twice changes nothing the second time. p_try: only says how many.
 */
create or replace function public.wholesale_reprice(p_where jsonb, p_by numeric, p_try boolean default true, p_many integer default 5000) returns jsonb
language plpgsql volatile set search_path = public set statement_timeout = '60s' as $$
declare v_if text; v_out jsonb;
begin
  if p_by is null or p_by <= 0 or p_by > 1 then raise exception 'p_by has to be between 0 and 1' using errcode = '22023'; end if;
  v_if := wholesale_filter(p_where) || format(' and w.cost > 0 and jsonb_array_length(w.tiers) = 1 and w.price is distinct from ceil(w.cost / %s)', p_by);
  if p_try then execute 'select jsonb_build_object(''changed'', count(*)) from wholesale_products w where ' || v_if into v_out; return v_out; end if;
  execute format($q$
    with few as (select w.id from wholesale_products w where %1$s order by w.id limit %2$s for update),
    done as (update wholesale_products w set tiers = jsonb_build_array(jsonb_build_object('min', w.least, 'price', ceil(w.cost / %3$s))), updated_at = now() from few where w.id = few.id returning w.code, w.shelf_grp, w.shelf_cat)
    select jsonb_build_object('changed', (select count(*) from done), 'products', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'group', shelf_grp, 'category', shelf_cat)) from done), '[]'))
  $q$, v_if, least(greatest(p_many, 1), 5000), p_by) into v_out;
  return v_out;
end $$;

/**
 * A piece of a supplier's file. What is new is added; what is there already (the same ref) gets the names, prices and packing of
 * the file and keeps its code, its place and whether it is shown and in stock. p_stock: the file also says what is in stock.
 */
create or replace function public.wholesale_import(p_rows jsonb, p_by uuid default null, p_stock boolean default false) returns jsonb
language sql volatile set search_path = public set statement_timeout = '60s' as $$
  with said as (
    select r.*, e.n from jsonb_array_elements(p_rows) with ordinality e(v, n), lateral jsonb_populate_record(null::wholesale_products, e.v) r),
  put as (
    insert into wholesale_products as w (title_es, title_zh, description_es, note_zh, grp, depot, ref, shops, images, tiers, step, box_units, box_weight_kg, floor_price, in_stock, status,
      filed, shelf_cat, shelf_grp, family, design, kinds, size_id, heading, words, plugin_ok, indexed_at, pack, doubt, cost, supplier, supplier_sku, created_by, created_at)
    select title_es, coalesce(title_zh, ''), coalesce(description_es, ''), coalesce(note_zh, ''), grp, depot, ref, coalesce(shops, '{}'), coalesce(images, '{}'), tiers, coalesce(step, 1), box_units, box_weight_kg, floor_price,
      coalesce(in_stock, true), coalesce(status, 'active'), coalesce(filed, ''), shelf_cat, shelf_grp, family, design, coalesce(kinds, '{}'), size_id, coalesce(heading, ''), coalesce(words, ''), coalesce(plugin_ok, false), now(), pack, coalesce(doubt, ''), cost, coalesce(supplier, ''), coalesce(supplier_sku, ''), p_by, now() - n * interval '1 millisecond'  -- the first of the file is the newest
    from said order by n
    on conflict (mark) do update set
      ref = coalesce(w.ref, excluded.ref),
      title_es = excluded.title_es, title_zh = excluded.title_zh, description_es = coalesce(nullif(excluded.description_es, ''), w.description_es), note_zh = coalesce(nullif(excluded.note_zh, ''), w.note_zh),
      depot = excluded.depot, images = case when excluded.images = '{}' then w.images else excluded.images end, tiers = excluded.tiers, step = excluded.step,
      box_units = excluded.box_units, box_weight_kg = coalesce(excluded.box_weight_kg, w.box_weight_kg), floor_price = coalesce(excluded.floor_price, w.floor_price), pack = excluded.pack, cost = excluded.cost,
      supplier = excluded.supplier, supplier_sku = excluded.supplier_sku, in_stock = case when p_stock then excluded.in_stock else w.in_stock end,
      filed = excluded.filed,
      -- A group chosen by hand stays.
      grp = coalesce(w.grp, excluded.grp), shelf_cat = case when w.grp is null then excluded.shelf_cat else w.shelf_cat end, shelf_grp = case when w.grp is null then excluded.shelf_grp else w.shelf_grp end, family = excluded.family, design = excluded.design, kinds = excluded.kinds, size_id = excluded.size_id,
      heading = excluded.heading, words = excluded.words, plugin_ok = excluded.plugin_ok, indexed_at = now(), updated_at = now()
    returning w.mark as ref, w.code, w.status, w.shelf_grp, w.shelf_cat, (xmax = 0) as fresh)
  select jsonb_build_object('added', (select count(*) from put where fresh), 'renewed', (select count(*) from put where not fresh),
    'products', coalesce((select jsonb_agg(jsonb_build_object('ref', ref, 'code', code, 'group', shelf_grp, 'category', shelf_cat, 'fresh', fresh, 'status', status)) from put), '[]'))
$$;
/* After a complete file of a warehouse: what is not in it any more is sold out. p_try: only says how many. */
create or replace function public.wholesale_absent(p_depot text, p_refs text[], p_try boolean default true) returns integer
language plpgsql volatile set search_path = public set statement_timeout = '60s' as $$
declare n integer;
begin
  if p_try then select count(*) into n from wholesale_products where house = p_depot and in_stock and mark is not null and mark not in (select unnest(p_refs));
  else update wholesale_products set in_stock = false, updated_at = now() where house = p_depot and in_stock and mark is not null and mark not in (select unnest(p_refs)); get diagnostics n = row_count; end if;
  return n;
end $$;

/* Products whose name was not read yet (added before this version, or by hand in the database). */
create or replace function public.wholesale_unread(p_many integer default 500) returns jsonb
language sql stable set search_path = public as $$ select coalesce(jsonb_agg(wholesale_row(w)), '[]') from (select w from wholesale_products w where w.indexed_at is null order by w.id limit p_many) t $$;
create or replace function public.wholesale_read(p_rows jsonb) returns integer
language sql volatile set search_path = public as $$
  with r as (select * from jsonb_populate_recordset(null::wholesale_products, p_rows)),
  done as (update wholesale_products w set shelf_cat = r.shelf_cat, shelf_grp = r.shelf_grp, design = r.design, kinds = coalesce(r.kinds, '{}'), size_id = r.size_id, heading = r.heading, words = r.words, plugin_ok = r.plugin_ok, indexed_at = now()
    from r where w.id = r.id returning 1)
  select count(*)::integer from done
$$;
/* A name, group or price changed by hand, not through the app: read it again. */
create or replace function public.wholesale_forget() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.title_es, new.title_zh, new.grp, new.code) is distinct from (old.title_es, old.title_zh, old.grp, old.code) and new.indexed_at is not distinct from old.indexed_at and new.shelf_grp is not distinct from old.shelf_grp then new.indexed_at := null; end if;
  return new;
end $$;
drop trigger if exists wholesale_forget on public.wholesale_products;
create trigger wholesale_forget before update of title_es, title_zh, grp, code on public.wholesale_products for each row execute function public.wholesale_forget();

-- 8. Only the server calls these
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'wholesale\_%' or p.proname = 'next_wholesale_code') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select count(*), count(*) filter (where indexed_at is null) as unread, max(code_no) from public.wholesale_products;
