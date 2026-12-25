-- 2026-12-25 · Wholesale search that looks for the thing itself
-- Additive only: three columns with defaults that only the ranking writes, two small tables, functions. Nothing that a product
-- says is changed, and the functions of 2026-12-24_wholesale_scale.sql stay as they are: the older version of the app goes on
-- working. Run it before the version of the app that uses it goes live. It can be run again.

begin;
set local lock_timeout = '5s';
set local statement_timeout = '180s';
set local search_path = public, extensions;

-- 1. How well a product does with customers (database/migrations/2026-12-25_events_and_ranking.sql fills it in): 0 = as expected or not known yet.
alter table public.wholesale_products
  add column if not exists rank_score real not null default 0;

create index if not exists idx_wholesale_in_group on public.wholesale_products (shelf_grp) where status = 'active';

-- 2. The words of the catalogue, to tell a misspelt one from a rare one
create table if not exists public.wholesale_vocab (word text primary key, n integer not null);
create index if not exists idx_wholesale_vocab on public.wholesale_vocab using gin (word extensions.gin_trgm_ops);
-- 3. What the assistant made of sentences: asked once, kept for everybody. No sentence says who asked.
create table if not exists public.search_meanings (
  side text not null default 'mayoreo', q text not null, meaning jsonb not null, used integer not null default 1,
  created_at timestamptz not null default now(), used_at timestamptz not null default now(), primary key (side, q)
);
alter table public.wholesale_vocab enable row level security;
alter table public.search_meanings enable row level security;
revoke all on public.wholesale_vocab, public.search_meanings from public, anon, authenticated;
grant select, insert, update, delete on public.wholesale_vocab, public.search_meanings to service_role;

/* Reads the words of all names again; once an hour is plenty. */
create or replace function public.wholesale_learn_words() returns integer
language plpgsql volatile set search_path = public set statement_timeout = '120s' as $$
declare n integer;
begin
  if not pg_try_advisory_xact_lock(hashtext('wholesale_learn_words')) then return 0; end if;
  delete from wholesale_vocab where true;
  insert into wholesale_vocab (word, n)
  select w, count(*) from (select unnest(string_to_array(trim(split_part(heading, '|', 1)), ' ')) w from wholesale_products where status = 'active') t
  where w ~ '^[a-z]{3,24}$' group by w;
  get diagnostics n = row_count;
  return n;
end $$;
/* For each word: whether names say it (or something that begins so), and the word that looks most like it. */
create or replace function public.wholesale_spell(p_words text[]) returns jsonb
language sql stable set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('word', w, 'known', exists (select 1 from wholesale_vocab v where v.word like left(w, greatest(4, length(w) - 2)) || '%' and v.n > 1 and abs(length(v.word) - length(w)) < 4 and (v.word like w || '%' or w like v.word || '%')),
    'like', (select v.word from wholesale_vocab v where v.word % w and v.n > 2 order by similarity(v.word, w) * 4 + ln(v.n) * 0.12 desc, v.word limit 1))), '[]')
  from unnest(p_words[1:6]) w
$$;

-- 4. The search. What is looked for comes from api/_lib/domain/wholesaleQuery.ts.
/* Any of these, each of which are several patterns at once: [["% 耳环 %"], ["% 耳钉 %", "% 钉 %"]] */
create or replace function public.wholesale_any(p_all jsonb, p_how text) returns text
language sql immutable set search_path = public as $$
  select '(' || coalesce(string_agg('(' || one || ')', ' or '), 'false') || ')' from (
    select (select string_agg(format('w.words %s %L', p_how, x), ' and ') from jsonb_array_elements_text(e) x) one from jsonb_array_elements(coalesce(p_all, '[]')) e) t where one is not null
$$;
/* How much a product is one of these ways to say a thing: 1 when its name begins with it, less when it is only made for it or shows it. */
create or replace function public.wholesale_fits(p_ways jsonb) returns text
language sql immutable set search_path = public as $$
  select coalesce('greatest(0, ' || string_agg(format('%s * %s (%s)',
      e->>'q',
      case when e ? 'not' then format('case when w.heading ~ %L then 0.25 else 1 end *', e->>'not') else '' end,
      concat_ws(' + ',
        'case ' || concat_ws(' ',
          case when e ? 'start' then format('when w.bare ~ %1$L or (w.bare <> w.heading and w.heading ~ %1$L) then 1.0', e->>'start') end,
          case when e ? 'after' then format('when w.heading ~ %L then 0.4', e->>'after') end,
          case when e ? 'name' then format('when w.heading ~ %L then 0.7', e->>'name') end,
          case when e ? 'zhEnd' then format('when %s then 0.8', wholesale_any(e->'zhEnd', 'like')) end,
          case when e ? 'zh' then format('when %s then %s', wholesale_any(e->'zh', 'like'), case when (e->>'all')::boolean then '0.7' else '0.45' end) end,
          case when (e->>'all')::boolean then format('when w.shelf_grp = any (%L::text[]) then 0.6', array(select jsonb_array_elements_text(e->'grp'))) end,
          'when false then 0') || ' else 0 end',
        -- The Chinese name is the witness: with it for sure, against it less.
        case when e ? 'zh' and e ? 'name' then format('case when not w.heading ~ %L then 0 when %s then 0.2 when w.han %s then -0.25 else 0 end', e->>'name', wholesale_any(e->'zh', 'like'),
          case when e ? 'grp' then format('and not w.shelf_grp = any (%L::text[])', array(select jsonb_array_elements_text(e->'grp'))) else '' end) end,
        case when e ? 'grp' and e ? 'name' then format('case when w.shelf_grp = any (%L::text[]) and w.heading ~ %L then 0.15 else 0 end', array(select jsonb_array_elements_text(e->'grp')), e->>'name') end)
    ), ', ') || ')', '0')
  from jsonb_array_elements(p_ways) e
$$;
/* The products that may be meant at all, by the index. */
create or replace function public.wholesale_maybe(p_ways jsonb) returns text
language sql immutable set search_path = public as $$
  select '(' || coalesce(string_agg(nullif(concat_ws(' or ', case when jsonb_array_length(coalesce(e->'find', '[]')) > 0 then wholesale_any(e->'find', '~') end, case when e ? 'zh' then wholesale_any(e->'zh', 'like') when e ? 'zhEnd' then wholesale_any(e->'zhEnd', 'like') end,
    case when (e->>'all')::boolean then format('w.shelf_grp = any (%L::text[])', array(select jsonb_array_elements_text(e->'grp'))) end), ''), ' or '), 'false') || ')'
  from jsonb_array_elements(p_ways) e
$$;

/**
 * p: head [way], wishes [{w, ways, soft}], said, typed [pattern], broad, thrifty, strict (nothing that only comes close, when there is the thing itself); cat, grp, kind, size, depot, cheap, page, per; motifs, plugin, stock, shop + shop_cats,
 * max + quantity as in wholesale_find. Answers like it, and `exact`: how many designs are the thing with everything that was wished.
 * When there are enough of these the others are left out; else they follow after them.
 */
-- PostgreSQL thinks a pattern costs as little as a comparison and would rather read all hundred thousand names than use the index: ten times slower.
create or replace function public.wholesale_search(p jsonb) returns jsonb
language plpgsql volatile set search_path = public, extensions set statement_timeout = '20s' set enable_seqscan = off set cpu_operator_cost = 0.05 set jit = off as $$
declare
  v_where text := 'w.status = ''active'' and w.price is not null and w.shelf_grp is not null';
  v_cat text := p->>'cat'; v_grp text := p->>'grp'; v_in text; v_shown text; v_out jsonb; v_wish text; v_all text; v_order text;
  v_per integer := least(greatest(coalesce((p->>'per')::integer, 24), 1), 100);
  v_page integer := greatest(coalesce((p->>'page')::integer, 1), 1);
  v_typed text;
  v_learnt boolean := to_regclass('public.wholesale_rank_q') is not null;
begin
  if p ? 'depot' then v_where := v_where || format(' and coalesce(w.house, '''') = %L', p->>'depot'); end if;
  if (p->>'plugin')::boolean then v_where := v_where || ' and w.plugin_ok'; end if;
  if (p->>'stock')::boolean then v_where := v_where || ' and w.in_stock'; end if;
  if p ? 'shop' then
    v_where := v_where || format(' and (case when w.shops = ''{}'' then w.shelf_cat = any (%L::text[]) or w.shelf_cat = ''otros'' else w.shops @> array[%L] end)', array(select jsonb_array_elements_text(p->'shop_cats')), p->>'shop');
  end if;
  if p ? 'max' then
    v_where := v_where || format(' and (select (t->>''price'')::numeric from jsonb_array_elements(w.tiers) t where (t->>''min'')::integer <= greatest(%s, w.least) order by (t->>''min'')::integer desc limit 1) <= %s', coalesce((p->>'quantity')::integer, 0), (p->>'max')::numeric);
  end if;
  v_where := v_where || ' and ' || wholesale_maybe(p->'head');

  -- What it should be like: a sum, and whether everything is there.
  select string_agg(format('%s * least(1, (%s) * 1.6)', e->>'w', wholesale_fits(e->'ways')), ' + '), string_agg(format('(%s) > 0.2', wholesale_fits(e->'ways')), ' and ') filter (where not e ? 'soft')
    into v_wish, v_all from jsonb_array_elements(coalesce(p->'wishes', '[]')) e;
  select string_agg(format(' + case when f.heading ~ %L then 0.8 else 0 end', x), '') into v_typed from jsonb_array_elements_text(coalesce(p->'typed', '[]')) x;
  v_in := concat_ws(' and ', 'true', case when v_cat is not null then format('c = %L', v_cat) end, case when v_grp is not null then format('g = %L', v_grp) end);
  v_shown := concat_ws(' and ', v_in, case when p ? 'kind' then format('k @> array[%L]', p->>'kind') end, case when p ? 'size' then format('s = %L', p->>'size') end);
  v_order := case when (p->>'cheap')::boolean then 'st desc, sure desc, pr, pts desc, d' else 'st desc, sure desc, pts desc, at desc, d' end;

  execute format($q$
    with w as materialized (
      select w.*, regexp_replace(w.heading, '^ (?:(?:set|juego|kit|par|paquete|caja|lote|pack|mini|serie|coleccion|piezas?|pzas?|de|[0-9][0-9.]*) )+', ' ') bare, w.heading ~ '[一-龥]' han
      from (select id, coalesce(design_key, id::text) d, shelf_cat, shelf_grp, kinds, size_id, price, least, in_stock, created_at, images[1] im, heading, words, code, house, rank_score from wholesale_products w where %1$s) w
    ),
    f as materialized (select w.*, %2$s head, %3$s wish, %4$s every from w),
    -- Not enough of a match to show: a word that only stands somewhere in the name of something else, while there are plenty of the thing itself.
    m0 as materialized (
      select f.id, f.d, f.shelf_cat c, f.shelf_grp g, f.kinds k, f.size_id s, f.price pr, f.least le, f.in_stock st, f.created_at at, f.im, f.head >= 0.3 and f.every sure,
        10 * f.head + f.wish + 1.6 * f.rank_score %5$s %6$s pts,
        f.house || regexp_replace(split_part(f.heading, '|', 1), ' (color |con |de |para |[0-9]).*$', '') alike, split_part(f.bare, ' ', 2) thing
      from f %7$s where f.head > 0.02
    ),
    enough as (select count(distinct d) filter (where sure) >= case when %18$s then 1 else 24 end yes from m0),
    m as materialized (select m0.* from m0, enough where not enough.yes or m0.sure),
    shown as materialized (select * from m where %8$s),
    cards0 as (select d, (array_agg(g order by st desc, pr))[1] g, (array_agg(alike order by pts desc))[1] alike, (array_agg(thing order by pts desc))[1] thing, bool_or(st) st, bool_or(sure) sure, min(pr) pr, max(pts) pts, max(at) at from shown group by d),
    -- The tenth earring with a bow of the same warehouse waits until others were seen; when many things are meant, so does the tenth of anything that is called the same.
    cards as (select d, g, st, sure, pr, at, pts - 1.1 * ln(row_number() over (partition by alike, st order by pts desc, at desc, d)) %9$s pts from cards0),
    placed as (select d, row_number() over (order by %10$s) n from cards),
    page as (select * from placed where n > %11$s and n <= %12$s)
    select jsonb_build_object(
      'products', (select count(*) from shown), 'designs', (select count(*) from cards), 'exact', (select count(*) from cards where sure),
      'cards', coalesce((select jsonb_agg(x.card order by x.n) from (
        select page.n, jsonb_agg(wholesale_card(w) order by w.in_stock desc, shown.pts desc, w.price, w.id) card
        from page join shown using (d) join wholesale_products w on w.id = shown.id group by page.n) x), '[]'))
      || case when %13$s then '{}'::jsonb else jsonb_build_object(
      'from', (select min(pr) from shown), 'to', (select max(pr) from shown), 'least', (select min(le) from shown),
      'categories', coalesce((select jsonb_object_agg(c, jsonb_build_object('designs', n, 'picture', im)) from (select c, count(distinct d) n, (array_agg(im order by st desc, pts desc) filter (where im is not null))[1] im from m group by c) t), '{}'),
      'groups', coalesce((select jsonb_object_agg(g, jsonb_build_object('designs', n, 'picture', im)) from (select g, count(distinct d) n, (array_agg(im order by st desc, pts desc) filter (where im is not null))[1] im from m where c = %14$L group by g) t), '{}'),
      'kinds', case when %15$s then coalesce((select jsonb_object_agg(x, jsonb_build_object('designs', n, 'picture', im)) from (select x, count(distinct d) n, (array_agg(im order by (k[1] = x) desc, st desc, pts desc) filter (where im is not null))[1] im from m, unnest(k) x where %16$s group by x having count(distinct d) > 2) t), '{}') end,
      'sizes', case when %17$s then coalesce((select jsonb_object_agg(s, jsonb_build_object('designs', n, 'picture', im)) from (select s, count(distinct d) n, (array_agg(im order by st desc, pts desc) filter (where im is not null))[1] im from m where s is not null and %16$s group by s having count(distinct d) > 2) t), '{}') end
    ) end
  $q$, v_where, wholesale_fits(p->'head'), coalesce(v_wish, '0'), coalesce(v_all, 'true'),
    coalesce(v_typed, '') || case when (p->>'thrifty')::boolean then ' - 1.2 * ln(greatest(f.price, 1))' else '' end,
    case when v_learnt then ' + coalesce(4 * l.boost, 0)' else '' end, case when v_learnt then format(' left join wholesale_rank_q l on l.q = %L and l.code = f.code', p->>'said') else '' end,
    v_shown, case when (p->>'broad')::boolean then '- 1.5 * ln(row_number() over (partition by thing, st order by pts desc, at desc, d))' else '' end, v_order,
    (v_page - 1) * v_per, v_page * v_per, (v_page > 1)::text, v_cat, (v_grp is not null and coalesce((p->'motifs') ? v_cat, false))::text, v_in, (v_grp is not null)::text, coalesce((p->>'strict')::boolean, false)::text) into v_out;
  return v_out || jsonb_build_object('category', v_cat, 'group', v_grp, 'near', (v_out->>'exact')::integer = 0 and (v_out->>'designs')::integer > 0, 'page', v_page, 'pages', greatest(1, ceil((v_out->>'designs')::numeric / v_per)));
end $$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('wholesale_learn_words', 'wholesale_spell', 'wholesale_any', 'wholesale_fits', 'wholesale_maybe', 'wholesale_search') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
select public.wholesale_learn_words();

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select count(*) from public.wholesale_vocab;
