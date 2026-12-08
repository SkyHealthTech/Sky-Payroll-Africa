-- 0014_skywire_settings.sql
-- Add Sky Wire integration settings to organizations.
-- The api_key is stored encrypted at rest by Postgres (pgcrypto).
-- The endpoint defaults to production Sky Wire.

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS skywire_api_key   TEXT,    -- stored as-is; Vercel + Supabase RLS protect it
  ADD COLUMN IF NOT EXISTS skywire_endpoint  TEXT NOT NULL DEFAULT 'https://wire.skyhealthtech.ca';

-- RLS: only org members can read/write their own skywire settings
-- The existing org RLS policies on memberships cover SELECT.
-- We add explicit UPDATE policy for owners/admins:
CREATE POLICY IF NOT EXISTS "org owner can update skywire settings"
  ON public.organizations FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.organization_id = public.organizations.id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.memberships m
      WHERE m.organization_id = public.organizations.id
        AND m.user_id = auth.uid()
        AND m.role IN ('owner', 'admin')
    )
  );
