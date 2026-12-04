-- 2026-12-04 · Seller service fee on online-paid orders
-- Additive only: one nullable column. Existing orders keep NULL, which the code reads as
-- "no seller fee", so every order created before this change pays out exactly as before.

ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS seller_fee numeric(12,2);

COMMENT ON COLUMN public.orders.seller_fee IS
  'Fee deducted from the seller payout (online orders created after 2026-12-04). NULL = none (older orders).';

-- Verify:
--   SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'seller_fee';
