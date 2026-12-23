-- 2026-12-23 · Wholesale for thousands of products: group, warehouse and the reference of the supplier's file
-- Additive only: three empty columns and two indexes. No existing row is changed; without a value the app
-- reads the group from the name and the warehouse from the internal note.

begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

alter table public.wholesale_products
  add column if not exists grp   text,  -- "bolsas-de-regalo", see api/_lib/domain/wholesaleGroups.ts
  add column if not exists depot text,  -- the warehouse it leaves from, a bare number: at least one parcel each
  add column if not exists ref   text;  -- the number in the file it was imported from, to recognise it next time
create index if not exists idx_wholesale_products_ref on public.wholesale_products(ref) where ref is not null;
create index if not exists idx_wholesale_products_updated on public.wholesale_products(updated_at);

notify pgrst, 'reload schema';
commit;

-- Verify:
--   select column_name from information_schema.columns where table_name = 'wholesale_products' and column_name in ('grp', 'depot', 'ref');
