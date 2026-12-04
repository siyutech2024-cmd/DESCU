-- 2026-12-04 · Lock direct client access to DESCU tables
--
-- Audit of the live database (2026-12-04) found that the anon key — public, it ships in
-- the web bundle — and any signed-in user could go around the API:
--   * admin_ban_user / admin_unban_user: SECURITY DEFINER, executable by anon, no admin
--     check → anyone could ban any account (writes auth.users).
--   * orders: participants could UPDATE any column (status, payment_captured, amounts)
--     → bypassed the order state machine and escrow.
--   * price_negotiations: buyer could UPDATE status to 'accepted' at any price, which
--     createOrder then honours.
--   * users: SELECT USING(true) → every user's email / phone / location readable.
--   * products: SELECT USING(true) → listings in review, deleted listings and
--     seller_email readable.
--   * admin_users, system_settings: RLS off, authenticated could write.
--   * admin_daily_stats / admin_product_stats views readable by anon.
--
-- Since the 2026-09 refactor the web and Android apps reach these tables only through
-- the API (service role, which bypasses grants and RLS). The client keeps exactly:
--   * auth (supabase.auth)
--   * Storage uploads to the `products` bucket
--   * Realtime on conversations / messages (needs SELECT under the existing RLS)
--
-- This migration changes PERMISSIONS ONLY. No row is inserted, updated or deleted.
-- Tables of other apps sharing this project (kissy_*, riders, invitation_codes) are not touched.
-- Rollback: section at the end.

BEGIN;

-- 1. Functions: only the service role may call them.
DO $$
DECLARE fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'admin_ban_user(uuid, text)',
    'admin_unban_user(uuid)',
    'get_total_users()',
    'soft_delete_product(uuid)',
    'restore_product(uuid)',
    'increment_product_views(uuid)'
  ] LOOP
    IF to_regprocedure('public.' || fn) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', fn);
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', fn);
    END IF;
  END LOOP;
END $$;

-- 2. Tables the client never reads or writes directly: no client privileges at all.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'products', 'product_translations', 'orders', 'order_timeline', 'price_negotiations',
    'disputes', 'users', 'user_profiles', 'user_addresses', 'favorites', 'ratings', 'reviews',
    'credit_scores', 'sellers', 'seller_payouts', 'stripe_accounts', 'stripe_events',
    'notifications', 'reports', 'blocks', 'admins', 'admin_users', 'admin_logs', 'system_settings'
  ] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
    END IF;
  END LOOP;
END $$;

-- RLS on for the two tables that had it off (service role bypasses RLS).
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- 3. Admin statistics views: server only.
REVOKE ALL ON public.admin_daily_stats   FROM anon, authenticated;
REVOKE ALL ON public.admin_product_stats FROM anon, authenticated;
-- Public rating aggregates stay readable, but never writable.
REVOKE ALL ON public.user_rating_stats FROM anon, authenticated;
GRANT SELECT ON public.user_rating_stats TO anon, authenticated;

-- 4. Chat: Realtime needs SELECT for signed-in participants (enforced by the existing RLS
--    policies on user1_id/user2_id). Everything else goes through the API.
REVOKE ALL ON public.conversations FROM anon, authenticated;
REVOKE ALL ON public.messages      FROM anon, authenticated;
GRANT SELECT ON public.conversations TO authenticated;
GRANT SELECT ON public.messages      TO authenticated;

COMMIT;

-- Verify:
--   SELECT table_name, grantee, privilege_type FROM information_schema.role_table_grants
--   WHERE table_schema='public' AND grantee IN ('anon','authenticated') ORDER BY 1,2,3;
--   SELECT p.proname, has_function_privilege('anon', p.oid, 'EXECUTE') FROM pg_proc p
--   JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'admin_%';
--
-- Rollback (restores the previous, too-broad grants; RLS policies were not changed):
--   GRANT SELECT ON public.<table> TO anon;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON public.<table> TO authenticated;
--   GRANT EXECUTE ON FUNCTION public.<fn> TO PUBLIC;
--   ALTER TABLE public.admin_users DISABLE ROW LEVEL SECURITY;  -- likewise system_settings
