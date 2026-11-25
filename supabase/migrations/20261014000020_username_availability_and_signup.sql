-- 20261014000020_username_availability_and_signup.sql
-- Safe Pre-Login Username Availability Check & Sign-Up Trigger Update:
-- 1. Create public.check_username_available(p_username text) returning boolean.
--    Executable by anon and authenticated without exposing any public.profiles rows.
-- 2. Update public.handle_new_user() to normalize and store username + username_changed_at
--    when provided in raw_user_meta_data->>'username' during sign-up.

-- =====================================================================
-- 1. Pre-login & In-app Username Availability Check RPC
-- =====================================================================

CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean text;
BEGIN
  v_clean := lower(trim(regexp_replace(trim(coalesce(p_username, '')), '^@+', '')));

  IF v_clean !~ '^[a-z0-9_]{3,20}$' THEN
    RETURN false;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE lower(username) = v_clean
      AND id IS DISTINCT FROM auth.uid()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO anon, authenticated;

-- =====================================================================
-- 2. Update handle_new_user() Auth Trigger
-- =====================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_display_name TEXT;
  v_timezone TEXT;
  v_provider_username TEXT;
  v_raw_username TEXT;
  v_clean_username TEXT;
  v_has_consent BOOLEAN := FALSE;
  c_terms_version CONSTANT TEXT := '1.0';
  c_privacy_version CONSTANT TEXT := '1.0';
BEGIN
  -- 1. Display name fallback:
  -- NEVER use email prefix or real name (e.g. full_name, name).
  -- Use provider username if present, otherwise 'Builder' + short random suffix.
  v_provider_username := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'user_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->>'preferred_username'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data->'user_metadata'->>'user_name'), '')
  );

  IF v_provider_username IS NOT NULL THEN
    v_display_name := trim(v_provider_username);
    IF length(v_display_name) < 2 THEN
      v_display_name := 'Builder-' || substr(md5(random()::text), 1, 4);
    ELSIF length(v_display_name) > 32 THEN
      v_display_name := substr(v_display_name, 1, 32);
    END IF;
  ELSE
    v_display_name := 'Builder-' || substr(md5(random()::text), 1, 4);
  END IF;

  -- 2. Optional @username passed during supabase.auth.signUp options.data
  v_raw_username := NEW.raw_user_meta_data->>'username';
  v_clean_username := nullif(lower(trim(regexp_replace(trim(coalesce(v_raw_username, '')), '^@+', ''))), '');
  IF v_clean_username IS NOT NULL THEN
    IF v_clean_username !~ '^[a-z0-9_]{3,20}$' OR EXISTS (
      SELECT 1 FROM public.profiles WHERE lower(username) = v_clean_username
    ) THEN
      v_clean_username := NULL;
    END IF;
  END IF;

  -- 3. Timezone defaults to 'UTC'
  v_timezone := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'timezone_name'), ''), 'UTC');

  -- 4. Consent fields:
  -- IGNORE any user-supplied timestamps or version numbers in metadata.
  -- Stamp now() ONLY when metadata contains consent_confirmed = true.
  IF NEW.raw_user_meta_data ? 'consent_confirmed' THEN
    BEGIN
      v_has_consent := (NEW.raw_user_meta_data->>'consent_confirmed')::BOOLEAN;
    EXCEPTION WHEN OTHERS THEN
      v_has_consent := FALSE;
    END;
  END IF;

  INSERT INTO public.profiles (
    id,
    display_name,
    username,
    username_changed_at,
    timezone_name,
    adult_attested_at,
    accepted_terms_version,
    accepted_terms_at,
    accepted_privacy_version,
    accepted_privacy_at
  )
  VALUES (
    NEW.id,
    v_display_name,
    v_clean_username,
    CASE WHEN v_clean_username IS NOT NULL THEN now() ELSE NULL END,
    v_timezone,
    CASE WHEN v_has_consent THEN now() ELSE NULL END,
    CASE WHEN v_has_consent THEN c_terms_version ELSE NULL END,
    CASE WHEN v_has_consent THEN now() ELSE NULL END,
    CASE WHEN v_has_consent THEN c_privacy_version ELSE NULL END,
    CASE WHEN v_has_consent THEN now() ELSE NULL END
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;
