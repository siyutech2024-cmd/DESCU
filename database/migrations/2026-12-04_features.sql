-- 2026-12-04 · Notifications, paid promotion, identity verification
-- Additive only: new tables, new nullable columns, one private storage bucket, indexes.
-- No existing row is changed. Clients get no direct access (the API uses the service role).

BEGIN;

-- 1. Notifications: the table exists; add order link + structured payload for localized rendering.
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS related_order_id uuid;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications (user_id) WHERE is_read = false;

-- 2. Paid promotion ("Destacar").
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS promoted_until timestamptz;

CREATE TABLE IF NOT EXISTS public.promotions (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id               uuid NOT NULL,
  seller_id                uuid NOT NULL,
  plan                     text NOT NULL,              -- 'd1' | 'd3' | 'd7' | 'admin'
  hours                    integer NOT NULL CHECK (hours > 0),
  amount                   numeric(12,2) NOT NULL DEFAULT 0,
  currency                 text NOT NULL DEFAULT 'MXN',
  status                   text NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'active', 'expired', 'ended', 'failed', 'cancelled')),
  stripe_payment_intent_id text UNIQUE,
  starts_at                timestamptz,
  ends_at                  timestamptz,
  granted_by               uuid,                       -- admin who granted a free promotion
  impressions              integer NOT NULL DEFAULT 0,
  created_at               timestamptz NOT NULL DEFAULT now(),
  updated_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_promotions_product ON public.promotions (product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_promotions_seller ON public.promotions (seller_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_promotions_active_end ON public.promotions (ends_at) WHERE status = 'active';
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promotions FROM anon, authenticated;

-- 3. Identity verification.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS verified_at timestamptz;

CREATE TABLE IF NOT EXISTS public.identity_verifications (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL,
  doc_type         text NOT NULL CHECK (doc_type IN ('ine', 'passport', 'other')),
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  front_path       text NOT NULL,
  back_path        text,
  selfie_path      text NOT NULL,
  reject_reason    text,
  reviewed_by      uuid,
  reviewed_at      timestamptz,
  files_deleted_at timestamptz,
  submitted_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_identity_verifications_user ON public.identity_verifications (user_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_identity_verifications_pending ON public.identity_verifications (submitted_at) WHERE status = 'pending';
ALTER TABLE public.identity_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.identity_verifications FROM anon, authenticated;

-- Private bucket for ID photos: no public URL, no client policies. The API issues
-- signed upload URLs to the user and short-lived signed view URLs to reviewers.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('identity', 'identity', false, 8388608, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
ON CONFLICT (id) DO NOTHING;

COMMIT;

-- Verify:
--   SELECT column_name FROM information_schema.columns WHERE table_name IN ('notifications','products','users') AND column_name IN ('related_order_id','data','promoted_until','verified_at');
--   SELECT id, public FROM storage.buckets WHERE id = 'identity';
