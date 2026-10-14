-- 20261014000001_create_extensions_and_profiles.sql
-- Enables required cryptographic extensions and creates the profiles table

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Table: profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  timezone_name TEXT NOT NULL DEFAULT 'UTC',
  adult_attested_at TIMESTAMPTZ NOT NULL,
  accepted_terms_version TEXT NOT NULL,
  accepted_terms_at TIMESTAMPTZ NOT NULL,
  accepted_privacy_version TEXT NOT NULL,
  accepted_privacy_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_display_name_length CHECK (length(trim(display_name)) BETWEEN 2 AND 32)
);

-- Trigger to maintain updated_at on profiles
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();
