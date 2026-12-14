-- Keep promotions for relevance, but respect the buyer's explicit order before paging.
DO $sort$
DECLARE
    definition text;
    old_sort text := 'coalesce((m.r).is_promoted, false) DESC,';
    new_sort text := 'CASE WHEN p_sort = ''relevance'' THEN coalesce((m.r).is_promoted, false) END DESC,';
BEGIN
    SELECT pg_get_functiondef('public.search_catalog(timestamptz,uuid,text,text[],text,double precision,double precision,double precision,numeric,numeric,text,text,integer,integer)'::regprocedure)
    INTO definition;
    IF strpos(definition, new_sort) > 0 THEN RETURN; END IF;
    IF strpos(definition, old_sort) = 0 THEN RAISE EXCEPTION 'Unexpected catalog order'; END IF;
    EXECUTE replace(definition, old_sort, new_sort);
END
$sort$;
