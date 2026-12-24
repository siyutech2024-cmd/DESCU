-- Mayoreo: nobody waits for counting. Run after 2026-12-24_wholesale_scale.sql; can be run again. No product is changed.
--
-- With a hundred thousand products, counting what every group holds takes seconds, and much longer while thousands are being
-- written. Until now the first visitor after a change waited for it, and so did whoever was writing products. Now a page
-- answers with the numbers there are, and the server has them counted afterwards (wholesale_catch_up).
begin;

alter table public.wholesale_state add column if not exists took interval not null default '0 seconds';

/* Something changed. When somebody else is just saying so, there is no need to wait for them. */
create or replace function public.wholesale_touched() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update wholesale_state set dirty = true where id in (select s.id from wholesale_state s where not s.dirty for update skip locked);
  return null;
end $$;
-- `house` was in this list. PostgreSQL works out such a column again with every update, so counting itself (which sets `lead`) said
-- that something had changed, and everything was counted again every 30 seconds for ever. Now the columns it is made of.
create or replace trigger wholesale_touched
  after insert or delete or update of status, in_stock, tiers, shelf_grp, shelf_cat, depot, note_zh, design, images, title_es on public.wholesale_products
  for each statement execute function public.wholesale_touched();

/* Counts everything (p_now), or only when nothing was ever counted: what the functions behind the pages ask for. False: nothing to do, or somebody else is at it. */
create or replace function public.wholesale_recount(p_now boolean default false) returns boolean
language plpgsql volatile set search_path = public set statement_timeout = '120s' as $$
begin
  if not p_now and exists (select 1 from wholesale_counts) then return false; end if;
  if not pg_try_advisory_xact_lock(hashtext('wholesale_recount')) then return false; end if;
  with first as (
    select distinct on (design_key) id, design_key from wholesale_products
    where status = 'active' and price is not null and design_key is not null
    order by design_key, in_stock desc, price, id
  )
  update wholesale_products w set lead = (w.id = f.id) from first f
  where w.design_key = f.design_key and w.lead is distinct from (w.id = f.id);
  -- Supabase refuses a DELETE without a condition.
  delete from wholesale_counts where true;
  insert into wholesale_counts (grp, cat, depot, designs, products, in_stock, price_from, price_to, least, picture, changed)
  select shelf_grp, min(shelf_cat), coalesce(house, ''), count(*) filter (where lead), count(*), count(*) filter (where in_stock), min(price), max(price), min(least),
    (array_agg(images[1] order by in_stock desc, created_at desc, id) filter (where lead and images[1] is not null))[1], max(updated_at)
  from wholesale_products
  where status = 'active' and price is not null and shelf_grp is not null
  group by shelf_grp, coalesce(house, '');
  -- Last, so that nobody who writes a product meanwhile waits for this row. now() is when the counting began.
  update wholesale_state set dirty = false, counted_at = now(), took = clock_timestamp() - now() where id;
  return true;
end $$;

/* Counts again when something changed: at most every 30 seconds, and less often when it takes long, so that it never fills more than a tenth of the time. */
create or replace function public.wholesale_catch_up() returns boolean
language plpgsql volatile set search_path = public set statement_timeout = '120s' as $$
declare s wholesale_state;
begin
  select * into s from wholesale_state where id;
  if s.counted_at > now() - greatest(interval '30 seconds', s.took * 10) then return false; end if;
  -- What was being written while it counted the last time is not in the numbers yet, and nobody said so.
  if not s.dirty and not exists (select 1 from wholesale_products where updated_at > s.counted_at - interval '1 minute') then return false; end if;
  return wholesale_recount(true);
end $$;

-- Only the server calls it.
revoke all on function public.wholesale_catch_up() from public, anon, authenticated;
grant execute on function public.wholesale_catch_up() to service_role;

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select dirty, counted_at, took from public.wholesale_state;
