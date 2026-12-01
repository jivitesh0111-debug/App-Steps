-- =====================================================================
-- Migration: 20261014000027_security_hardening_audit.sql
-- Description: Pre-public-repo comprehensive security hardening audit.
--
-- Hardening Summary:
-- 1. Enforce RLS enabled on EVERY table in schema public.
-- 2. Fix compatibility view public.challenge_group_members to run with
--    security_invoker = true and security_barrier = true so group_members
--    RLS and column privileges are never bypassed; revoke anon/PUBLIC access.
-- 3. Lock down anon/PUBLIC table & view privileges across ALL public
--    relations (including user_push_tokens and challenge_group_members),
--    and restore explicit authenticated DML grants on user_push_tokens.
-- 4. Re-assert strict ownership RLS policies (SELECT/INSERT/UPDATE/DELETE)
--    across profiles, projects, daily_logs, milestones, user_achievements,
--    user_push_tokens, and group_members, plus grant column UPDATE on
--    profiles.group_notifications_enabled.
-- 5. Pin search_path = '' on remaining trigger functions
--    (handle_updated_at, guard_daily_log_immutable_fields, guard_daily_log_insert)
--    and harden guard_project_integrity() against forged end_date values.
-- 6. Lock down check_username_available(text) to authenticated callers only
--    (prevents unauthenticated username harvesting & satisfies anon lockout),
--    validate p_avatar_url in update_user_profile_identity(text, text, text),
--    and include user_push_tokens cleanup in delete_user_data(uuid).
-- 7. Signature-proof REVOKE/GRANT EXECUTE enforcement across all public routines.
--
-- Constraints:
-- - Zero storage DDL/table alterations.
-- - Zero emojis.
-- =====================================================================

-- =====================================================================
-- 1. Ensure RLS is Enabled on Every Table in Schema public
-- =====================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_push_tokens ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT c.relname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
  ) LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', r.relname);
  END LOOP;
END $$;

-- =====================================================================
-- 2. Fix View Security Bypass on public.challenge_group_members
-- =====================================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'challenge_group_members'
      AND c.relkind = 'v'
  ) THEN
    REVOKE ALL ON public.challenge_group_members FROM PUBLIC, anon;
    ALTER VIEW public.challenge_group_members SET (
      security_invoker = true,
      security_barrier = true
    );
    GRANT SELECT ON public.challenge_group_members TO authenticated;
  END IF;
END $$;

-- =====================================================================
-- 3. Lock Down anon/PUBLIC Across All Public Tables & Views
-- =====================================================================

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT c.relname
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p', 'v', 'm')
  ) LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', r.relname);
  END LOOP;
END $$;

-- Ensure explicit authenticated grants match least-privilege model:
-- profiles: SELECT + column-level UPDATE only
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name, timezone_name, group_notifications_enabled) ON public.profiles TO authenticated;

-- projects: SELECT, INSERT, DELETE + column-level UPDATE
REVOKE ALL ON public.projects FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.projects TO authenticated;
GRANT UPDATE (name, description, category, status) ON public.projects TO authenticated;

-- daily_logs: SELECT and DELETE only (writes strictly via save_daily_log RPC)
REVOKE ALL ON public.daily_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.daily_logs TO authenticated;

-- milestones: SELECT, INSERT, DELETE + column-level UPDATE
REVOKE ALL ON public.milestones FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.milestones TO authenticated;
GRANT UPDATE (title, description, due_date) ON public.milestones TO authenticated;

-- challenge_groups: column-level SELECT only (omits invite_token_hash)
REVOKE ALL ON public.challenge_groups FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id,
  owner_id,
  name,
  description,
  duration_days,
  start_date,
  end_date,
  timezone_name,
  status,
  invite_expires_at,
  max_members,
  closed_at,
  finalized_at,
  created_at,
  updated_at
) ON public.challenge_groups TO authenticated;

-- group_members: SELECT + column-level UPDATE (share_milestones, updated_at) only
REVOKE ALL ON public.group_members FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.group_members TO authenticated;
GRANT UPDATE (share_milestones, updated_at) ON public.group_members TO authenticated;

-- user_achievements: SELECT only (writes strictly via server RPCs)
REVOKE ALL ON public.user_achievements FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_achievements TO authenticated;

-- user_push_tokens: SELECT, INSERT, UPDATE, DELETE strictly for own tokens
REVOKE ALL ON public.user_push_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_push_tokens TO authenticated;

-- =====================================================================
-- 4. Re-Assert Strict Ownership RLS Policies on All Tables
-- =====================================================================

-- 4a. profiles: users can read and update ONLY their own row
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS profiles_insert ON public.profiles;
CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = id);

DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

-- 4b. projects: strict auth.uid() = user_id (+ consent gate on INSERT, active group guard on DELETE)
DROP POLICY IF EXISTS projects_select ON public.projects;
CREATE POLICY projects_select ON public.projects
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS projects_insert ON public.projects;
CREATE POLICY projects_insert ON public.projects
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) = user_id
    AND public.has_accepted_terms()
  );

DROP POLICY IF EXISTS projects_update ON public.projects;
CREATE POLICY projects_update ON public.projects
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS projects_delete ON public.projects;
CREATE POLICY projects_delete ON public.projects
  FOR DELETE TO authenticated
  USING (
    (SELECT auth.uid()) = user_id
    AND NOT EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.project_id = projects.id
        AND gm.left_at IS NULL
    )
  );

-- 4c. daily_logs: strict ownership via parent project's user_id = auth.uid()
DROP POLICY IF EXISTS daily_logs_select ON public.daily_logs;
CREATE POLICY daily_logs_select ON public.daily_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS daily_logs_insert ON public.daily_logs;
CREATE POLICY daily_logs_insert ON public.daily_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS daily_logs_update ON public.daily_logs;
CREATE POLICY daily_logs_update ON public.daily_logs
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS daily_logs_delete ON public.daily_logs;
CREATE POLICY daily_logs_delete ON public.daily_logs
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

-- 4d. milestones: strict ownership via parent project's user_id = auth.uid() + consent check on mutations
DROP POLICY IF EXISTS milestones_select ON public.milestones;
CREATE POLICY milestones_select ON public.milestones
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS milestones_insert ON public.milestones;
CREATE POLICY milestones_insert ON public.milestones
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_accepted_terms()
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS milestones_update ON public.milestones;
CREATE POLICY milestones_update ON public.milestones
  FOR UPDATE TO authenticated
  USING (
    public.has_accepted_terms()
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.has_accepted_terms()
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS milestones_delete ON public.milestones;
CREATE POLICY milestones_delete ON public.milestones
  FOR DELETE TO authenticated
  USING (
    public.has_accepted_terms()
    AND EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

-- 4e. user_achievements: defense-in-depth strict auth.uid() = user_id policies on all DML
DROP POLICY IF EXISTS user_achievements_select ON public.user_achievements;
CREATE POLICY user_achievements_select ON public.user_achievements
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS user_achievements_insert ON public.user_achievements;
CREATE POLICY user_achievements_insert ON public.user_achievements
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS user_achievements_update ON public.user_achievements;
CREATE POLICY user_achievements_update ON public.user_achievements
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS user_achievements_delete ON public.user_achievements;
CREATE POLICY user_achievements_delete ON public.user_achievements
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 4f. user_push_tokens: strict auth.uid() = user_id policies + token integrity constraints
ALTER TABLE public.user_push_tokens
  DROP CONSTRAINT IF EXISTS chk_user_push_token_length;
ALTER TABLE public.user_push_tokens
  ADD CONSTRAINT chk_user_push_token_length
  CHECK (length(trim(expo_push_token)) BETWEEN 8 AND 512) NOT VALID;

ALTER TABLE public.user_push_tokens
  DROP CONSTRAINT IF EXISTS chk_user_push_platform;
ALTER TABLE public.user_push_tokens
  ADD CONSTRAINT chk_user_push_platform
  CHECK (platform IN ('ios', 'android', 'windows', 'macos', 'web', 'unknown')) NOT VALID;

DROP POLICY IF EXISTS "Users can view own push tokens" ON public.user_push_tokens;
CREATE POLICY "Users can view own push tokens" ON public.user_push_tokens
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own push tokens" ON public.user_push_tokens;
CREATE POLICY "Users can insert own push tokens" ON public.user_push_tokens
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own push tokens" ON public.user_push_tokens;
CREATE POLICY "Users can update own push tokens" ON public.user_push_tokens
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own push tokens" ON public.user_push_tokens;
CREATE POLICY "Users can delete own push tokens" ON public.user_push_tokens
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 4g. group_members: deduplicate policies and enforce strict single-row self-access
DROP POLICY IF EXISTS group_members_select ON public.group_members;
CREATE POLICY group_members_select ON public.group_members
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS group_members_update ON public.group_members;
DROP POLICY IF EXISTS group_members_update_own ON public.group_members;
CREATE POLICY group_members_update_own ON public.group_members
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);

-- =====================================================================
-- 5. Pin search_path on Trigger Functions & Harden Project End Date
-- =====================================================================

ALTER FUNCTION public.handle_updated_at() SET search_path = '';
ALTER FUNCTION public.guard_daily_log_immutable_fields() SET search_path = '';
ALTER FUNCTION public.guard_daily_log_insert() SET search_path = '';

-- Rebuild guard_project_integrity() (from 20261014000012) to also prevent
-- authenticated clients from forging extended end_date on direct INSERT or UPDATE.
CREATE OR REPLACE FUNCTION public.guard_project_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_auto_stamped BOOLEAN := FALSE;
  v_default_end_date DATE;
BEGIN
  -- Validate name length
  IF length(trim(NEW.name)) < 1 OR length(NEW.name) > 80 THEN
    RAISE EXCEPTION 'INVALID_PROJECT_NAME: Project name must be between 1 and 80 characters'
      USING ERRCODE = '22000';
  END IF;

  -- Validate description length (max 553 chars)
  IF NEW.description IS NOT NULL AND length(NEW.description) > 553 THEN
    RAISE EXCEPTION 'DESCRIPTION_TOO_LONG: Total description exceeds 553 characters'
      USING ERRCODE = '22000';
  END IF;

  -- Validate start_date range (no more than 1 day in the past and no more than 365 days ahead)
  IF (TG_OP = 'INSERT' OR NEW.start_date != OLD.start_date) THEN
    IF NEW.start_date < (CURRENT_DATE - INTERVAL '1 day')::date
       OR NEW.start_date > (CURRENT_DATE + INTERVAL '365 days')::date THEN
      RAISE EXCEPTION 'PROJECT_START_DATE_OUT_OF_RANGE: start_date must be between % and %',
        (CURRENT_DATE - INTERVAL '1 day')::date,
        (CURRENT_DATE + INTERVAL '365 days')::date
        USING ERRCODE = '22000';
    END IF;
  END IF;

  -- Validate timezone_name exists in pg_timezone_names catalog
  IF (TG_OP = 'INSERT' OR NEW.timezone_name != OLD.timezone_name) THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_timezone_names
      WHERE name = NEW.timezone_name
    ) THEN
      RAISE EXCEPTION 'INVALID_TIMEZONE: Timezone "%" does not exist in pg_timezone_names', NEW.timezone_name
        USING ERRCODE = '22023';
    END IF;
  END IF;

  -- INSERT-specific guards
  IF TG_OP = 'INSERT' THEN
    IF NEW.status != 'active' THEN
      RAISE EXCEPTION 'NEW_PROJECT_MUST_BE_ACTIVE: Newly created projects must have status active'
        USING ERRCODE = '22000';
    END IF;

    IF NEW.completed_at IS NOT NULL THEN
      RAISE EXCEPTION 'FORGED_COMPLETED_AT_DENIED: completed_at may only be set when project transitions to completed'
        USING ERRCODE = '42501';
    END IF;

    v_default_end_date := NEW.start_date + (NEW.duration_days - 1);
    IF NEW.end_date IS NOT NULL
       AND NEW.end_date IS DISTINCT FROM v_default_end_date
       AND current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'FORGED_END_DATE_DENIED: end_date is server-controlled'
        USING ERRCODE = '42501';
    END IF;
    NEW.end_date := COALESCE(NEW.end_date, v_default_end_date);

    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- UPDATE-specific guards
  IF TG_OP = 'UPDATE' THEN
    -- Guard immutable fields
    IF NEW.id != OLD.id THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_PROJECT_ID' USING ERRCODE = '22000';
    END IF;
    IF NEW.user_id != OLD.user_id THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_PROJECT_USER_ID' USING ERRCODE = '22000';
    END IF;
    IF NEW.duration_days != OLD.duration_days THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_PROJECT_DURATION' USING ERRCODE = '22000';
    END IF;
    IF NEW.start_date != OLD.start_date THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_PROJECT_START_DATE' USING ERRCODE = '22000';
    END IF;
    IF NEW.timezone_name != OLD.timezone_name THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_PROJECT_TIMEZONE' USING ERRCODE = '22000';
    END IF;
    IF NEW.created_at != OLD.created_at THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_PROJECT_CREATED_AT' USING ERRCODE = '22000';
    END IF;

    -- Guard end_date from direct authenticated/anon tampering (group RPCs extend it as SECURITY DEFINER)
    IF NEW.end_date IS DISTINCT FROM OLD.end_date THEN
      IF current_user IN ('authenticated', 'anon') THEN
        RAISE EXCEPTION 'FORGED_END_DATE_DENIED: end_date may only be updated by server functions'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    -- Guard status transitions
    IF OLD.status != NEW.status THEN
      IF OLD.status IN ('completed', 'abandoned') THEN
        RAISE EXCEPTION 'CANNOT_CHANGE_TERMINAL_PROJECT_STATUS: Project status is % and cannot be changed', OLD.status
          USING ERRCODE = '22000';
      END IF;

      IF OLD.status = 'active' AND NEW.status NOT IN ('paused', 'completed', 'abandoned') THEN
        RAISE EXCEPTION 'INVALID_PROJECT_STATUS_TRANSITION: Cannot transition from active to %', NEW.status
          USING ERRCODE = '22000';
      END IF;

      IF OLD.status = 'paused' AND NEW.status NOT IN ('active', 'completed', 'abandoned') THEN
        RAISE EXCEPTION 'INVALID_PROJECT_STATUS_TRANSITION: Cannot transition from paused to %', NEW.status
          USING ERRCODE = '22000';
      END IF;

      IF NEW.status = 'completed' THEN
        IF NEW.completed_at IS NULL THEN
          NEW.completed_at := now();
          v_auto_stamped := TRUE;
        END IF;
      END IF;
    END IF;

    IF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      IF current_user IN ('authenticated', 'anon') AND NOT v_auto_stamped THEN
        RAISE EXCEPTION 'FORGED_COMPLETED_AT_DENIED: completed_at may only be set when project status transitions to completed'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF NEW.status != 'completed' AND NEW.completed_at IS NOT NULL THEN
      RAISE EXCEPTION 'FORGED_COMPLETED_AT_DENIED: completed_at may only be set when project status is completed'
        USING ERRCODE = '42501';
    END IF;

    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- =====================================================================
-- 6. Harden SECURITY DEFINER RPCs (Auth, Avatar URL Validation & Cleanup)
-- =====================================================================

-- 6a. Restrict check_username_available to authenticated callers only
--     (Username selection occurs strictly post-verification in setup-profile,
--      consent, and account screens; blocking anon prevents enumeration.)
CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id uuid;
  v_clean text;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  v_clean := lower(trim(regexp_replace(trim(coalesce(p_username, '')), '^@+', '')));

  IF v_clean !~ '^[a-z0-9_]{3,20}$' THEN
    RETURN false;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE username IS NOT NULL
      AND lower(username) = v_clean
      AND id IS DISTINCT FROM v_caller_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO authenticated;

-- 6b. Harden update_user_profile_identity: validate p_avatar_url and lock caller profile row
CREATE OR REPLACE FUNCTION public.update_user_profile_identity(
  p_display_name text,
  p_username text,
  p_avatar_url text DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_trimmed_display text;
  v_username text;
  v_avatar_url text;
  v_old_username text;
  v_old_changed_at timestamptz;
  v_updated_profile public.profiles;
  v_should_update_username boolean := false;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Validate display name
  v_trimmed_display := trim(coalesce(p_display_name, ''));
  IF length(v_trimmed_display) < 2 OR length(v_trimmed_display) > 32 THEN
    RAISE EXCEPTION 'Display name must be between 2 and 32 characters' USING ERRCODE = '22000';
  END IF;

  -- Validate avatar_url: allow NULL (unchanged), preset ID, or Supabase public avatars URL in caller's own folder
  v_avatar_url := nullif(trim(coalesce(p_avatar_url, '')), '');
  IF v_avatar_url IS NOT NULL THEN
    IF length(v_avatar_url) > 512 THEN
      RAISE EXCEPTION 'INVALID_AVATAR_URL: Avatar URL exceeds maximum length' USING ERRCODE = '22000';
    END IF;
    IF NOT (
      v_avatar_url ~ '^preset:[a-z0-9_]{3,40}$'
      OR v_avatar_url ~* (
        '^https?://[A-Za-z0-9.:_-]+/storage/v1/object/public/avatars/'
        || v_user_id::text
        || '/[A-Za-z0-9_.-]+(\?[A-Za-z0-9=&_.-]+)?$'
      )
    ) THEN
      RAISE EXCEPTION 'INVALID_AVATAR_URL: Unsupported or unauthorized avatar URL' USING ERRCODE = '22000';
    END IF;
  END IF;

  -- Normalize username (strip leading '@', trim, lowercase, null if empty)
  v_username := nullif(lower(trim(regexp_replace(coalesce(p_username, ''), '^@+', ''))), '');

  -- Lock existing profile identity row
  SELECT username, username_changed_at
  INTO v_old_username, v_old_changed_at
  FROM public.profiles
  WHERE id = v_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_username IS NOT NULL THEN
    IF NOT (v_username ~ '^[a-z0-9_]{3,20}$') THEN
      RAISE EXCEPTION 'Username must be 3-20 characters using lowercase letters, numbers, or underscores' USING ERRCODE = '22000';
    END IF;

    IF v_username IS DISTINCT FROM lower(coalesce(v_old_username, '')) THEN
      IF v_old_username IS NOT NULL AND v_old_changed_at IS NOT NULL AND (now() - v_old_changed_at < interval '30 days') THEN
        RAISE EXCEPTION 'Username can only be changed once every 30 days. Next change available on %',
          to_char(v_old_changed_at + interval '30 days', 'Mon DD, YYYY')
          USING ERRCODE = '22000';
      END IF;

      IF EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id <> v_user_id AND lower(username) = v_username
      ) THEN
        RAISE EXCEPTION 'This username is already taken' USING ERRCODE = '23505';
      END IF;

      v_should_update_username := true;
    END IF;
  END IF;

  IF v_should_update_username THEN
    UPDATE public.profiles
    SET display_name = v_trimmed_display,
        username = v_username,
        username_changed_at = now(),
        avatar_url = coalesce(v_avatar_url, avatar_url),
        updated_at = now()
    WHERE id = v_user_id
    RETURNING * INTO v_updated_profile;
  ELSE
    UPDATE public.profiles
    SET display_name = v_trimmed_display,
        avatar_url = coalesce(v_avatar_url, avatar_url),
        updated_at = now()
    WHERE id = v_user_id
    RETURNING * INTO v_updated_profile;
  END IF;

  RETURN v_updated_profile;
END;
$$;

REVOKE ALL ON FUNCTION public.update_user_profile_identity(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_user_profile_identity(text, text, text) TO authenticated;

-- 6c. Include explicit user_push_tokens deletion inside delete_user_data(uuid)
CREATE OR REPLACE FUNCTION public.delete_user_data(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owned_group RECORD;
BEGIN
  IF COALESCE(auth.role(), '') != 'service_role' THEN
    RAISE EXCEPTION 'FORBIDDEN_SERVICE_ROLE_ONLY' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT_NULL_USER_ID' USING ERRCODE = '22004';
  END IF;

  -- 1. Finalize and close upcoming/active groups owned by the deleted user
  FOR v_owned_group IN
    SELECT id FROM public.challenge_groups
    WHERE owner_id = p_user_id AND status IN ('upcoming', 'active', 'waiting')
    FOR UPDATE
  LOOP
    PERFORM public.finalize_group_lifecycle(v_owned_group.id, 'closed');
  END LOOP;

  -- 2. Clear project links across any remaining memberships for this user
  UPDATE public.group_members
  SET project_id = NULL,
      updated_at = now()
  WHERE user_id = p_user_id;

  -- 3. Remove registered push notification tokens for this user
  DELETE FROM public.user_push_tokens
  WHERE user_id = p_user_id;

  -- 4. Delete profile record (cascades to user projects, logs, milestones, memberships, achievements)
  DELETE FROM public.profiles
  WHERE id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(UUID) TO service_role;

-- =====================================================================
-- 7. Signature-Proof Function Privilege Lockdown
-- =====================================================================

DO $$
DECLARE
  r RECORD;
  v_client_rpcs TEXT[] := ARRAY[
    'accept_terms',
    'has_accepted_terms',
    'check_username_available',
    'update_display_name',
    'update_user_profile_identity',
    'save_daily_log',
    'complete_project',
    'set_milestone_completed',
    'create_challenge_group',
    'rotate_group_invite',
    'preview_group_invite',
    'join_challenge_group',
    'start_challenge_group',
    'leave_group',
    'remove_group_member',
    'transfer_group_owner',
    'close_group',
    'delete_closed_group',
    'get_group_leaderboard',
    'get_group_overview',
    'list_my_groups',
    'is_active_member_of'
  ];
BEGIN
  -- Revoke EXECUTE on all public functions from PUBLIC and anon
  FOR r IN (
    SELECT p.oid::regprocedure::text AS func_sig
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p')
  ) LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || r.func_sig || ' FROM anon, PUBLIC';
  END LOOP;

  -- Grant EXECUTE strictly to authenticated for approved client RPCs
  FOR r IN (
    SELECT p.oid::regprocedure::text AS func_sig
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p')
      AND p.proname = ANY(v_client_rpcs)
  ) LOOP
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || r.func_sig || ' TO authenticated';
  END LOOP;
END $$;

-- Strictly isolate administrative / internal functions
REVOKE ALL ON FUNCTION public.delete_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.sync_group_lifecycle(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_group_lifecycle(UUID) TO postgres, service_role;

REVOKE ALL ON FUNCTION public.finalize_group_lifecycle(UUID, public.group_status) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_group_lifecycle(UUID, public.group_status) TO postgres, service_role;

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
