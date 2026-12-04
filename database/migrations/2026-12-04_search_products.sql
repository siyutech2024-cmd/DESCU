-- 2026-12-04 · Server-side product search
--
-- Before: the app downloaded 20 listings at a time and searched / filtered / sorted only
-- those in the browser, so anything not yet loaded could never be found.
-- After: one SQL function does text search (accent-insensitive, every word must match,
-- in any of the three languages), category / country / price / delivery filters,
-- distance radius and sorting, with paging. The API calls it with the service role.
--
-- Additive only: two extensions, one helper, one function, two indexes. No data changes.

CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;

-- unaccent() is STABLE; this wrapper pins the dictionary so it can be used consistently.
CREATE OR REPLACE FUNCTION public.descu_fold(t text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
SET search_path = extensions, public
AS $$ SELECT lower(extensions.unaccent('extensions.unaccent'::regdictionary, coalesce(t, ''))) $$;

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
  WITH terms AS (
    SELECT array_remove(regexp_split_to_array(public.descu_fold(trim(coalesce(p_q, ''))), '\s+'), '') AS words
  ),
  base AS (
    SELECT p.*,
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
      AND (p_categories IS NULL OR p.category = ANY (p_categories))
      AND (p_country IS NULL OR upper(coalesce(p.country, '')) = upper(p_country))
      AND (p_min_price IS NULL OR p.price >= p_min_price)
      AND (p_max_price IS NULL OR p.price <= p_max_price)
      AND (p_delivery IS NULL OR p.delivery_type IS NULL OR p.delivery_type IN (p_delivery, 'both'))
  ),
  matched AS (
    SELECT b.*,
      (SELECT count(*) FROM unnest(t.words) w WHERE b.f_title LIKE '%' || w || '%') AS title_hits
    FROM base b, terms t
    WHERE coalesce(array_length(t.words, 1), 0) = 0
       OR NOT EXISTS (SELECT 1 FROM unnest(t.words) w WHERE b.f_all NOT LIKE '%' || w || '%')
  )
  SELECT (m.*)::public.products FROM (
    SELECT m0.* FROM matched m0
    WHERE p_radius_km IS NULL OR m0.dist_km IS NULL OR m0.dist_km <= p_radius_km
  ) m
  ORDER BY
    coalesce(m.is_promoted, false) DESC,
    CASE WHEN p_sort = 'relevance' THEN m.title_hits END DESC NULLS LAST,
    CASE WHEN p_sort = 'price_asc'  THEN m.price END ASC  NULLS LAST,
    CASE WHEN p_sort = 'price_desc' THEN m.price END DESC NULLS LAST,
    CASE WHEN p_sort IN ('nearest', 'relevance') THEN m.dist_km END ASC NULLS LAST,
    m.created_at DESC,
    m.id
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 100)
  OFFSET greatest(coalesce(p_offset, 0), 0);
$$;

-- Server only (the API calls it with the service role).
REVOKE ALL ON FUNCTION public.search_products(text, text[], text, double precision, double precision, double precision, numeric, numeric, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_products(text, text[], text, double precision, double precision, double precision, numeric, numeric, text, text, integer, integer) TO service_role;
REVOKE ALL ON FUNCTION public.descu_fold(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.descu_fold(text) TO service_role;

-- The feed filters active, undeleted listings and sorts by recency.
CREATE INDEX IF NOT EXISTS idx_products_feed
  ON public.products (created_at DESC)
  WHERE status = 'active' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_products_category_active
  ON public.products (category)
  WHERE status = 'active' AND deleted_at IS NULL;

-- Smoke test:
--   SELECT id, title, price FROM public.search_products('bici', NULL, 'MX', 19.43, -99.13, 50, NULL, NULL, NULL, 'relevance', 10, 0);
