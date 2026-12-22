-- 2026-12-22 · Search that understands: any of several words, in any language, the thing itself first
-- The API turns what a person says into the words sellers write ("自行车" → bicicleta, bici, bike…).
-- This function finds listings that match one of them and puts "Bicicleta de montaña" before
-- "Soporte de teléfono para bicicleta". Additive only: one function, no table or row is changed.
-- Until it exists the API searches with the single word, as before.

begin;
set local lock_timeout = '3s';

create or replace function public.search_any(
  p_terms      text[],                          -- words or short phrases, most important first; one match is enough
  p_categories text[]  default null,
  p_country    text    default null,
  p_lat        double precision default null,
  p_lng        double precision default null,
  p_radius_km  double precision default null,
  p_min_price  numeric default null,
  p_max_price  numeric default null,
  p_delivery   text    default null,
  p_sort       text    default 'relevance',      -- relevance | newest | nearest | price_asc | price_desc
  p_limit      integer default 20,
  p_offset     integer default 0
)
returns setof public.products
language sql stable
set search_path = public, extensions
as $$
  with terms as (
    select x.ord::int as ord,
      trim(translate(public.descu_fold(x.t), '%_\', '')) as raw,
      trim(regexp_replace(public.descu_fold(x.t), '[^a-z0-9]+', ' ', 'g')) as latin
    from unnest(p_terms) with ordinality as x(t, ord)
    where trim(translate(coalesce(x.t, ''), '%_\()[]{}*?.,;:!"''', '')) <> '' and x.ord <= 16
  ),
  base as materialized (
    select p as r,
      -- Titles with single spaces around every word, without "par de", "juego de", "4"…
      regexp_replace(' ' || regexp_replace(public.descu_fold(coalesce(p.title_es, p.title)), '[^a-z0-9]+', ' ', 'g') || ' ',
        '^ *((par|juego|kit|set|paquete|lote|pack|caja|[0-9]+) (de )?)+', ' ') as es,
      ' ' || regexp_replace(public.descu_fold(concat_ws(' ', p.title, p.title_en, p.subcategory)), '[^a-z0-9]+', ' ', 'g') || ' ' as latin,
      ' ' || regexp_replace(public.descu_fold(coalesce(p.title_en, '')), '[^a-z0-9]+', ' ', 'g') || ' ' as en,
      public.descu_fold(concat_ws(' ', p.title, p.title_zh)) as other,
      case when p_lat is null or p_lng is null or p.latitude is null or p.longitude is null
             or (p.latitude = 0 and p.longitude = 0) then null
           else 6371 * 2 * asin(sqrt(
                  power(sin(radians(p.latitude - p_lat) / 2), 2) +
                  cos(radians(p_lat)) * cos(radians(p.latitude)) *
                  power(sin(radians(p.longitude - p_lng) / 2), 2)))
      end as dist_km
    from public.products p
    where p.status = 'active'
      and p.deleted_at is null
      and (p_categories is null or p.category = any (p_categories))
      and (p_country is null or upper(coalesce(p.country, '')) = upper(p_country))
      and (p_min_price is null or p.price >= p_min_price)
      and (p_max_price is null or p.price <= p_max_price)
      and (p_delivery is null or p.delivery_type in (p_delivery, 'both'))
  ),
  named as materialized (
    select b.r, b.dist_km, (
      select min(case
        when t.latin <> '' and (
             b.es like ' ' || t.latin || ' %' or b.es like ' ' || t.latin || 's %' or b.es like ' ' || t.latin || 'es %'
          or b.en like '% ' || t.latin || ' ' or b.en like '% ' || t.latin || 's ') then t.ord
        when t.latin = '' and b.other like '%' || t.raw then t.ord
        when t.latin <> '' and (strpos(b.es || b.latin, ' ' || t.latin || ' ') > 0
          or strpos(b.es || b.latin, ' ' || t.latin || 's ') > 0 or strpos(b.es || b.latin, ' ' || t.latin || 'es ') > 0) then 100 + t.ord
        when t.latin = '' and strpos(b.other, t.raw) > 0 then 100 + t.ord
      end) from terms t
    ) as place
    from base b
  ),
  -- Not in the title: the description may still say it, for the words that matter most.
  matched as (
    select n.r, n.dist_km, coalesce(n.place, (
      select 200 + min(t.ord) from terms t,
        lateral (select public.descu_fold(concat_ws(' ', (n.r).description, (n.r).description_es)) as body) d
      where t.ord <= 3 and length(t.raw) > 2 and strpos(d.body, t.raw) > 0
    )) as place
    from named n
  )
  select (m.r).*
  from matched m
  where m.place is not null
    and (p_radius_km is null or m.dist_km <= p_radius_km)
  order by
    m.place / 100,                                                        -- the thing, then what mentions it
    case when p_sort = 'relevance' then coalesce((m.r).is_promoted, false) end desc nulls last,
    case when p_sort = 'price_asc'  then (m.r).price end asc  nulls last,
    case when p_sort = 'price_desc' then (m.r).price end desc nulls last,
    case when p_sort = 'nearest'    then m.dist_km end asc nulls last,
    case when p_sort = 'newest'     then (m.r).created_at end desc nulls last,
    m.place,
    m.dist_km asc nulls last,
    (m.r).created_at desc,
    (m.r).id
  limit least(greatest(coalesce(p_limit, 20), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.search_any(text[], text[], text, double precision, double precision, double precision, numeric, numeric, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.search_any(text[], text[], text, double precision, double precision, double precision, numeric, numeric, text, text, integer, integer) to service_role;
notify pgrst, 'reload schema';
commit;

-- Try it (reads only):
--   select title_es, price from public.search_any(array['自行车','bicicleta','bici','bike'], null, 'MX');
