-- 20261014000009_consent_gate.sql
-- Mandatory consent gate revision:
-- 1. Make consent columns in public.profiles nullable.
-- 2. Update handle_new_user:
--    - Display name fallback: NEVER uses email prefix or real name. Uses provider username if present,
--      otherwise 'Builder' plus a short random suffix.
--    - Timezone defaults to 'UTC'.
--    - IGNORES any consent timestamps or version numbers passed in user metadata.
--    - Stamps now() and version constants ('1.0') ONLY when metadata contains consent_confirmed = true.
-- 3. accept_terms(p_terms_version text, p_privacy_version text):
--    - SECURITY DEFINER, search_path = '', auth.uid() check.
--    - Accepts ONLY the current allowed version strings ('1.0').
--    - Writes ONLY if the consent columns are NULL (never overwrites an earlier acceptance).
--    - Executable by authenticated only.
-- 4. has_accepted_terms() helper function:
--    - Returns boolean indicating caller's profile has non-null consent timestamps.
-- 5. Enforce consent gate in projects INSERT policy.
-- 6. Enforce consent gate in RPCs:
--    - save_daily_log: Rebuilt from latest definition in 20261014000006_create_secure_functions_and_rpcs.sql (lines 778-907), adding consent check.
--    - create_challenge_group: Rebuilt from latest definition in 20261014000006_create_secure_functions_and_rpcs.sql (lines 98-204), adding consent check.
--    - join_challenge_group: Rebuilt from latest definition in 20261014000006_create_secure_functions_and_rpcs.sql (lines 320-424), adding consent check.

-- =====================================================================
-- 1. Make Consent Columns Nullable
-- =====================================================================

ALTER TABLE public.profiles
  ALTER COLUMN adult_attested_at DROP NOT NULL,
  ALTER COLUMN accepted_terms_version DROP NOT NULL,
  ALTER COLUMN accepted_terms_at DROP NOT NULL,
  ALTER COLUMN accepted_privacy_version DROP NOT NULL,
  ALTER COLUMN accepted_privacy_at DROP NOT NULL;

-- =====================================================================
-- 2. Update handle_new_user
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
    NULLIF(TRIM(NEW.raw_user_meta_data #>> '{user_metadata,user_name}'), '')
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

  -- 2. Timezone defaults to 'UTC'
  v_timezone := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'timezone_name'), ''), 'UTC');

  -- 3. Consent fields:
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

-- =====================================================================
-- 3. has_accepted_terms Helper Function
-- =====================================================================

CREATE OR REPLACE FUNCTION public.has_accepted_terms()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_has_consent BOOLEAN;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT (
    adult_attested_at IS NOT NULL
    AND accepted_terms_at IS NOT NULL
    AND accepted_privacy_at IS NOT NULL
  ) INTO v_has_consent
  FROM public.profiles
  WHERE id = v_caller_id;

  RETURN COALESCE(v_has_consent, FALSE);
END;
$$;

REVOKE ALL ON FUNCTION public.has_accepted_terms() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_accepted_terms() TO authenticated;

-- =====================================================================
-- 4. accept_terms RPC
-- =====================================================================

CREATE OR REPLACE FUNCTION public.accept_terms(
  p_terms_version TEXT DEFAULT '1.0',
  p_privacy_version TEXT DEFAULT '1.0'
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  c_allowed_terms_version CONSTANT TEXT := '1.0';
  c_allowed_privacy_version CONSTANT TEXT := '1.0';
  v_profile RECORD;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Accept only the current allowed version strings
  IF p_terms_version IS DISTINCT FROM c_allowed_terms_version
     OR p_privacy_version IS DISTINCT FROM c_allowed_privacy_version THEN
    RAISE EXCEPTION 'INVALID_TERMS_VERSION' USING ERRCODE = '22000';
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_caller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROFILE_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- Write only if the consent columns are NULL (never overwrite an earlier acceptance)
  UPDATE public.profiles
  SET adult_attested_at = COALESCE(adult_attested_at, now()),
      accepted_terms_version = COALESCE(accepted_terms_version, c_allowed_terms_version),
      accepted_terms_at = COALESCE(accepted_terms_at, now()),
      accepted_privacy_version = COALESCE(accepted_privacy_version, c_allowed_privacy_version),
      accepted_privacy_at = COALESCE(accepted_privacy_at, now()),
      updated_at = CASE
        WHEN adult_attested_at IS NULL OR accepted_terms_at IS NULL OR accepted_privacy_at IS NULL THEN now()
        ELSE updated_at
      END
  WHERE id = v_caller_id
    AND (adult_attested_at IS NULL OR accepted_terms_at IS NULL OR accepted_privacy_at IS NULL);

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_terms(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_terms(TEXT, TEXT) TO authenticated;

-- =====================================================================
-- 5. Projects INSERT RLS Policy Hardened with Consent Check
-- =====================================================================

DROP POLICY IF EXISTS projects_insert ON public.projects;
CREATE POLICY projects_insert ON public.projects
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND public.has_accepted_terms()
  );

-- =====================================================================
-- 6. save_daily_log Enforcing Consent Gate
-- (Source: 20261014000006_create_secure_functions_and_rpcs.sql:778-907)
-- =====================================================================

CREATE OR REPLACE FUNCTION public.save_daily_log(
  p_project_id UUID,
  p_work_date DATE,
  p_what_completed TEXT,
  p_blockers TEXT DEFAULT NULL,
  p_next_step TEXT DEFAULT NULL,
  p_minutes_spent INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_project RECORD;
  v_project_today DATE;
  v_log RECORD;
  v_logged_days_count INTEGER;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Consent check
  IF NOT public.has_accepted_terms() THEN
    RAISE EXCEPTION 'TERMS_NOT_ACCEPTED' USING ERRCODE = '42501';
  END IF;

  IF p_project_id IS NULL THEN
    RAISE EXCEPTION 'PROJECT_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  -- 1. Validate project ownership and active status
  SELECT * INTO v_project
  FROM public.projects
  WHERE id = p_project_id AND user_id = v_caller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_OWNED' USING ERRCODE = '42501';
  END IF;

  IF v_project.status != 'active' THEN
    RAISE EXCEPTION 'PROJECT_NOT_ACTIVE' USING ERRCODE = '22000';
  END IF;

  -- 2. Date validation: must match current calendar date in project timezone (no backfill in MVP)
  v_project_today := (now() AT TIME ZONE v_project.timezone_name)::DATE;
  IF p_work_date IS NULL OR p_work_date != v_project_today THEN
    RAISE EXCEPTION 'LOG_DATE_INVALID' USING ERRCODE = '22000';
  END IF;

  -- 3. Field constraints validation
  IF length(trim(COALESCE(p_what_completed, ''))) < 10 OR length(p_what_completed) > 2000 THEN
    RAISE EXCEPTION 'INVALID_COMPLETION_SUMMARY' USING ERRCODE = '22000';
  END IF;

  IF p_blockers IS NOT NULL AND length(p_blockers) > 1000 THEN
    RAISE EXCEPTION 'INVALID_BLOCKERS_LENGTH' USING ERRCODE = '22000';
  END IF;

  IF p_next_step IS NOT NULL AND length(p_next_step) > 1000 THEN
    RAISE EXCEPTION 'INVALID_NEXT_STEP_LENGTH' USING ERRCODE = '22000';
  END IF;

  IF p_minutes_spent IS NOT NULL AND (p_minutes_spent < 0 OR p_minutes_spent > 1440) THEN
    RAISE EXCEPTION 'INVALID_MINUTES_SPENT' USING ERRCODE = '22000';
  END IF;

  -- 4. Upsert daily log (preserves created_at, project_id, work_date on conflict)
  INSERT INTO public.daily_logs (
    project_id,
    work_date,
    what_completed,
    blockers,
    next_step,
    minutes_spent,
    created_at,
    updated_at
  )
  VALUES (
    p_project_id,
    p_work_date,
    trim(p_what_completed),
    NULLIF(trim(p_blockers), ''),
    NULLIF(trim(p_next_step), ''),
    p_minutes_spent,
    now(),
    now()
  )
  ON CONFLICT (project_id, work_date) DO UPDATE
  SET what_completed = EXCLUDED.what_completed,
      blockers = EXCLUDED.blockers,
      next_step = EXCLUDED.next_step,
      minutes_spent = EXCLUDED.minutes_spent,
      updated_at = now()
  RETURNING * INTO v_log;

  -- 5. Idempotent achievement awards
  -- Award first_log
  INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
  VALUES (v_caller_id, 'first_log', now())
  ON CONFLICT (user_id, achievement_key) DO NOTHING;

  -- Award seven_days_logged if qualifying day count reaches 7
  SELECT COUNT(DISTINCT dl.work_date) INTO v_logged_days_count
  FROM public.daily_logs dl
  JOIN public.projects p ON p.id = dl.project_id
  WHERE p.user_id = v_caller_id
    AND length(trim(dl.what_completed)) >= 10;

  IF v_logged_days_count >= 7 THEN
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    VALUES (v_caller_id, 'seven_days_logged', now())
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'id', v_log.id,
    'project_id', v_log.project_id,
    'work_date', v_log.work_date,
    'what_completed', v_log.what_completed,
    'blockers', v_log.blockers,
    'next_step', v_log.next_step,
    'minutes_spent', v_log.minutes_spent,
    'created_at', v_log.created_at,
    'updated_at', v_log.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) TO authenticated;

-- =====================================================================
-- 7. create_challenge_group Enforcing Consent Gate
-- (Source: 20261014000006_create_secure_functions_and_rpcs.sql:98-204)
-- =====================================================================

CREATE OR REPLACE FUNCTION public.create_challenge_group(
  p_name TEXT,
  p_description TEXT,
  p_duration_days INTEGER,
  p_start_date DATE,
  p_timezone_name TEXT,
  p_project_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group_id UUID;
  v_project RECORD;
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_end_date DATE;
  v_start_instant TIMESTAMPTZ;
  v_invite_expires_at TIMESTAMPTZ;
  v_now_in_tz DATE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Consent check
  IF NOT public.has_accepted_terms() THEN
    RAISE EXCEPTION 'TERMS_NOT_ACCEPTED' USING ERRCODE = '42501';
  END IF;

  -- Validate inputs
  IF length(trim(p_name)) < 3 OR length(trim(p_name)) > 60 THEN
    RAISE EXCEPTION 'INVALID_GROUP_NAME_LENGTH';
  END IF;

  IF p_duration_days NOT IN (15, 30) THEN
    RAISE EXCEPTION 'INVALID_DURATION_DAYS';
  END IF;

  -- Start date must be at least tomorrow in the specified timezone
  BEGIN
    v_now_in_tz := (now() AT TIME ZONE p_timezone_name)::DATE;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'INVALID_TIMEZONE_NAME';
  END;

  IF p_start_date <= v_now_in_tz THEN
    RAISE EXCEPTION 'START_DATE_MUST_BE_IN_FUTURE';
  END IF;

  -- Verify project ownership, status, and duration
  SELECT * INTO v_project 
  FROM public.projects 
  WHERE id = p_project_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND_OR_NOT_OWNED';
  END IF;

  IF v_project.status != 'active' THEN
    RAISE EXCEPTION 'PROJECT_MUST_BE_ACTIVE';
  END IF;

  IF v_project.duration_days != p_duration_days THEN
    RAISE EXCEPTION 'PROJECT_DURATION_MISMATCH';
  END IF;

  -- Ensure project is not already linked to an active challenge group
  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE project_id = p_project_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'PROJECT_ALREADY_LINKED_TO_ACTIVE_GROUP';
  END IF;

  -- Generate 256-bit cryptographically unpredictable token
  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  v_end_date := p_start_date + (p_duration_days - 1);
  v_start_instant := (p_start_date::timestamp AT TIME ZONE p_timezone_name);
  v_invite_expires_at := LEAST(now() + INTERVAL '7 days', v_start_instant);

  -- Insert challenge group
  INSERT INTO public.challenge_groups (
    owner_id, name, description, duration_days, start_date, end_date,
    timezone_name, status, invite_token_hash, invite_expires_at, max_members
  ) VALUES (
    v_user_id, trim(p_name), p_description, p_duration_days, p_start_date, v_end_date,
    p_timezone_name, 'upcoming', v_token_hash, v_invite_expires_at, 10
  ) RETURNING id INTO v_group_id;

  -- Insert owner membership
  INSERT INTO public.group_members (
    group_id, user_id, project_id, role, share_milestones, joined_at
  ) VALUES (
    v_group_id, v_user_id, p_project_id, 'owner', false, now()
  );

  RETURN jsonb_build_object(
    'group_id', v_group_id,
    'invite_token', v_raw_token,
    'invite_expires_at', v_invite_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_challenge_group(TEXT, TEXT, INTEGER, DATE, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_challenge_group(TEXT, TEXT, INTEGER, DATE, TEXT, UUID) TO authenticated;

-- =====================================================================
-- 8. join_challenge_group Enforcing Consent Gate
-- (Source: 20261014000006_create_secure_functions_and_rpcs.sql:320-424)
-- =====================================================================

CREATE OR REPLACE FUNCTION public.join_challenge_group(
  p_token TEXT,
  p_project_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_token_hash TEXT;
  v_group RECORD;
  v_project RECORD;
  v_member_count INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Consent check
  IF NOT public.has_accepted_terms() THEN
    RAISE EXCEPTION 'TERMS_NOT_ACCEPTED' USING ERRCODE = '42501';
  END IF;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  -- Lock group row FOR UPDATE to prevent concurrency race conditions
  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE invite_token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;

  IF v_group.status != 'upcoming' THEN
    RAISE EXCEPTION 'GROUP_ALREADY_STARTED';
  END IF;

  IF now() >= v_group.invite_expires_at THEN
    RAISE EXCEPTION 'INVITE_EXPIRED';
  END IF;

  -- Check if user is already an active member
  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE group_id = v_group.id AND user_id = v_user_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'ALREADY_A_MEMBER';
  END IF;

  -- Rejoining previously left groups is explicitly disallowed in MVP
  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE group_id = v_group.id AND user_id = v_user_id AND left_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'MEMBER_PREVIOUSLY_LEFT';
  END IF;

  -- Check capacity
  SELECT COUNT(*) INTO v_member_count 
  FROM public.group_members 
  WHERE group_id = v_group.id AND left_at IS NULL;

  IF v_member_count >= v_group.max_members THEN
    RAISE EXCEPTION 'GROUP_FULL';
  END IF;

  -- Validate linked project
  SELECT * INTO v_project 
  FROM public.projects 
  WHERE id = p_project_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND_OR_NOT_OWNED';
  END IF;

  IF v_project.status != 'active' THEN
    RAISE EXCEPTION 'PROJECT_MUST_BE_ACTIVE';
  END IF;

  IF v_project.duration_days != v_group.duration_days THEN
    RAISE EXCEPTION 'PROJECT_DURATION_MISMATCH';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE project_id = p_project_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'PROJECT_ALREADY_LINKED_TO_ACTIVE_GROUP';
  END IF;

  -- Atomically insert membership
  INSERT INTO public.group_members (
    group_id, user_id, project_id, role, share_milestones, joined_at
  ) VALUES (
    v_group.id, v_user_id, p_project_id, 'member', false, now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'group_id', v_group.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_challenge_group(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_challenge_group(TEXT, UUID) TO authenticated;
