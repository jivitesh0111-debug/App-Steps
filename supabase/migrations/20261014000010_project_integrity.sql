-- 20261014000010_project_integrity.sql
-- Sprint 2B Phase 1: Project Integrity, Milestones Hardening, and Project Completion
--
-- 1. Updates projects description constraint to accommodate encoded custom category prefix:
--    [Category: <40 chars>]\n (53 chars max) + 500 chars raw description = 553 chars.
-- 2. Projects integrity guard trigger:
--    - Name length: 1–80 chars.
--    - Start date: between (CURRENT_DATE - 1 day) and (CURRENT_DATE + 365 days).
--    - Timezone name: must exist in pg_catalog.pg_timezone_names.
--    - Guard immutable columns on update (id, user_id, duration_days, start_date, timezone_name, created_at).
--    - Status transitions: allows active <-> paused, active/paused -> abandoned, active/paused -> completed.
--    - Completed and abandoned statuses are terminal.
--    - Forged completed_at denied on direct insert or update. Automatically stamps completed_at on valid completion.
-- 3. Milestones hardening & integrity guard trigger (SECURITY INVOKER):
--    - Limit: maximum 10 milestones per project.
--    - Forged completed_at denied on direct insert or update when current_user is authenticated or anon.
--    - Guard immutable columns (id, project_id, created_at).
--    - Column-level UPDATE privilege on (title, description, due_date) only.
--    - RLS policies hardened with mandatory consent gate (public.has_accepted_terms()).
-- 4. RPC set_milestone_completed(p_milestone_id uuid, p_completed boolean):
--    - SECURITY DEFINER, search_path = '', auth.uid() check, consent check.
--    - Sets completed_at = now() (or NULL if uncompleted).
--    - Idempotently awards 'first_milestone' achievement.
-- 5. RPC save_daily_log (rebuilt from 20261014000009_consent_gate.sql lines 236–365):
--    - Adds challenge window bounds checks:
--      * p_work_date < start_date raises LOG_BEFORE_PROJECT_START (ERRCODE '22000').
--      * p_work_date > start_date + duration_days - 1 raises LOG_AFTER_CHALLENGE_END (ERRCODE '22000').
-- 6. RPC complete_project(p_project_id uuid):
--    - SECURITY DEFINER, search_path = '', auth.uid() check, consent check.
--    - Validates ownership, checks project is not abandoned.
--    - Transitions status to 'completed' with server now().
--    - Idempotently awards 'first_project_completed' achievement.
--    - Returns summary counting days_logged only inside challenge window with >= 10 trimmed characters.
-- 7. Function permissions:
--    - Revoked from anon and PUBLIC.
--    - Granted to authenticated only.

-- =====================================================================
-- 1. Projects Description Limit Update
-- =====================================================================

ALTER TABLE public.projects
  DROP CONSTRAINT IF EXISTS chk_project_description_length;

ALTER TABLE public.projects
  ADD CONSTRAINT chk_project_description_length
  CHECK (description IS NULL OR length(description) <= 553);

-- =====================================================================
-- 2. Projects Integrity Trigger
-- =====================================================================

CREATE OR REPLACE FUNCTION public.guard_project_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_auto_stamped BOOLEAN := FALSE;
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

    -- Guard status transitions
    IF OLD.status != NEW.status THEN
      -- Terminal states: completed and abandoned are final
      IF OLD.status IN ('completed', 'abandoned') THEN
        RAISE EXCEPTION 'CANNOT_CHANGE_TERMINAL_PROJECT_STATUS: Project status is % and cannot be changed', OLD.status
          USING ERRCODE = '22000';
      END IF;

      -- Legal transitions from active: paused, completed, abandoned
      IF OLD.status = 'active' AND NEW.status NOT IN ('paused', 'completed', 'abandoned') THEN
        RAISE EXCEPTION 'INVALID_PROJECT_STATUS_TRANSITION: Cannot transition from active to %', NEW.status
          USING ERRCODE = '22000';
      END IF;

      -- Legal transitions from paused: active, completed, abandoned
      IF OLD.status = 'paused' AND NEW.status NOT IN ('active', 'completed', 'abandoned') THEN
        RAISE EXCEPTION 'INVALID_PROJECT_STATUS_TRANSITION: Cannot transition from paused to %', NEW.status
          USING ERRCODE = '22000';
      END IF;

      -- If transitioning to completed, automatically stamp completed_at if not provided
      IF NEW.status = 'completed' THEN
        IF NEW.completed_at IS NULL THEN
          NEW.completed_at := now();
          v_auto_stamped := TRUE;
        END IF;

        -- Idempotently award first_project_completed achievement
        BEGIN
          INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
          VALUES (NEW.user_id, 'first_project_completed', now())
          ON CONFLICT (user_id, achievement_key) DO NOTHING;
        EXCEPTION WHEN insufficient_privilege THEN
          NULL;
        END;
      END IF;
    END IF;

    -- Guard completed_at: check current_user before allowing completed_at changes on UPDATE
    IF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      IF current_user IN ('authenticated', 'anon') AND NOT v_auto_stamped THEN
        RAISE EXCEPTION 'FORGED_COMPLETED_AT_DENIED: completed_at may only be set when project status transitions to completed'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    -- Guard completed_at: cannot be non-null unless status is completed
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

DROP TRIGGER IF EXISTS trg_projects_integrity ON public.projects;
CREATE TRIGGER trg_projects_integrity
  BEFORE INSERT OR UPDATE ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_project_integrity();

-- =====================================================================
-- 3. Milestones Integrity Trigger & Privilege Lockdown
-- =====================================================================

-- Note: guard_milestone_integrity is created as SECURITY INVOKER (the default)
-- so current_user reflects the calling role (e.g. 'authenticated' during direct client updates,
-- or 'postgres' when invoked inside the SECURITY DEFINER set_milestone_completed function).
CREATE OR REPLACE FUNCTION public.guard_milestone_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  -- Validate title length
  IF length(trim(NEW.title)) < 1 OR length(NEW.title) > 100 THEN
    RAISE EXCEPTION 'INVALID_MILESTONE_TITLE: Milestone title must be between 1 and 100 characters'
      USING ERRCODE = '22000';
  END IF;

  -- Validate description length
  IF NEW.description IS NOT NULL AND length(NEW.description) > 500 THEN
    RAISE EXCEPTION 'MILESTONE_DESCRIPTION_TOO_LONG: Milestone description must not exceed 500 characters'
      USING ERRCODE = '22000';
  END IF;

  -- INSERT-specific guards
  IF TG_OP = 'INSERT' THEN
    -- Limit: maximum 10 milestones per project
    SELECT count(*) INTO v_count
    FROM public.milestones
    WHERE project_id = NEW.project_id;

    IF v_count >= 10 THEN
      RAISE EXCEPTION 'MILESTONE_LIMIT_EXCEEDED: Maximum 10 milestones allowed per project'
        USING ERRCODE = '22000';
    END IF;

    -- completed_at cannot be set on direct insert
    IF NEW.completed_at IS NOT NULL THEN
      RAISE EXCEPTION 'FORGED_COMPLETED_AT_DENIED: completed_at may only be set via set_milestone_completed'
        USING ERRCODE = '42501';
    END IF;

    NEW.created_at := now();
    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  -- UPDATE-specific guards
  IF TG_OP = 'UPDATE' THEN
    -- Guard immutable fields
    IF NEW.id != OLD.id THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_MILESTONE_ID' USING ERRCODE = '22000';
    END IF;
    IF NEW.project_id != OLD.project_id THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_MILESTONE_PROJECT_ID' USING ERRCODE = '22000';
    END IF;
    IF NEW.created_at != OLD.created_at THEN
      RAISE EXCEPTION 'CANNOT_CHANGE_MILESTONE_CREATED_AT' USING ERRCODE = '22000';
    END IF;

    -- completed_at modification is strictly forbidden when current_user is authenticated or anon
    IF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      IF current_user IN ('authenticated', 'anon') THEN
        RAISE EXCEPTION 'FORGED_COMPLETED_AT_DENIED: completed_at may only be set via set_milestone_completed'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    NEW.updated_at := now();
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_milestones_integrity ON public.milestones;
CREATE TRIGGER trg_milestones_integrity
  BEFORE INSERT OR UPDATE ON public.milestones
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_milestone_integrity();

-- Lockdown privileges on public.milestones
REVOKE ALL ON public.milestones FROM anon, PUBLIC;
REVOKE ALL ON public.milestones FROM authenticated;

-- Authenticated table privileges: SELECT, INSERT, DELETE
GRANT SELECT, INSERT, DELETE ON public.milestones TO authenticated;

-- Authenticated UPDATE privilege strictly on title, description, and due_date
GRANT UPDATE (title, description, due_date) ON public.milestones TO authenticated;

-- Harden Milestones RLS policies with mandatory consent gate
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

-- =====================================================================
-- 4. RPC: set_milestone_completed
-- =====================================================================

CREATE OR REPLACE FUNCTION public.set_milestone_completed(
  p_milestone_id UUID,
  p_completed BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_milestone RECORD;
  v_updated RECORD;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Consent check
  IF NOT public.has_accepted_terms() THEN
    RAISE EXCEPTION 'TERMS_NOT_ACCEPTED' USING ERRCODE = '42501';
  END IF;

  -- Verify milestone exists and caller owns the parent project
  SELECT m.*, p.user_id, p.status AS project_status
  INTO v_milestone
  FROM public.milestones m
  JOIN public.projects p ON p.id = m.project_id
  WHERE m.id = p_milestone_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'MILESTONE_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_milestone.user_id != v_caller_id THEN
    RAISE EXCEPTION 'NOT_MILESTONE_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_milestone.project_status = 'abandoned' THEN
    RAISE EXCEPTION 'CANNOT_UPDATE_ABANDONED_PROJECT_MILESTONE' USING ERRCODE = '22000';
  END IF;

  UPDATE public.milestones
  SET completed_at = CASE WHEN p_completed THEN now() ELSE NULL END,
      updated_at = now()
  WHERE id = p_milestone_id;

  -- Idempotently award first_milestone achievement upon completion
  IF p_completed THEN
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    VALUES (v_caller_id, 'first_milestone', now())
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  SELECT * INTO v_updated FROM public.milestones WHERE id = p_milestone_id;
  RETURN to_jsonb(v_updated);
END;
$$;

REVOKE ALL ON FUNCTION public.set_milestone_completed(UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_milestone_completed(UUID, BOOLEAN) TO authenticated;

-- =====================================================================
-- 5. RPC: save_daily_log with Challenge Window Bounds Enforcement
-- (Source: 20261014000009_consent_gate.sql:236-365)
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

  -- Challenge window validation: work_date must be within [start_date, start_date + duration_days - 1]
  IF p_work_date < v_project.start_date THEN
    RAISE EXCEPTION 'LOG_BEFORE_PROJECT_START' USING ERRCODE = '22000';
  END IF;

  IF p_work_date > (v_project.start_date + (v_project.duration_days - 1)) THEN
    RAISE EXCEPTION 'LOG_AFTER_CHALLENGE_END' USING ERRCODE = '22000';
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
-- 6. RPC: complete_project
-- =====================================================================

CREATE OR REPLACE FUNCTION public.complete_project(
  p_project_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_project RECORD;
  v_days_logged INTEGER;
  v_milestones_completed INTEGER;
  v_total_milestones INTEGER;
  v_now TIMESTAMPTZ := now();
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Consent check
  IF NOT public.has_accepted_terms() THEN
    RAISE EXCEPTION 'TERMS_NOT_ACCEPTED' USING ERRCODE = '42501';
  END IF;

  -- Verify project exists and belongs to caller
  SELECT * INTO v_project
  FROM public.projects
  WHERE id = p_project_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_project.user_id != v_caller_id THEN
    RAISE EXCEPTION 'NOT_PROJECT_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_project.status = 'abandoned' THEN
    RAISE EXCEPTION 'CANNOT_COMPLETE_ABANDONED_PROJECT' USING ERRCODE = '22000';
  END IF;

  -- Transition status to completed if not already completed
  IF v_project.status != 'completed' THEN
    UPDATE public.projects
    SET status = 'completed',
        completed_at = COALESCE(completed_at, v_now),
        updated_at = v_now
    WHERE id = p_project_id;
  END IF;

  -- Idempotently award first_project_completed achievement
  INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
  VALUES (v_caller_id, 'first_project_completed', v_now)
  ON CONFLICT (user_id, achievement_key) DO NOTHING;

  -- Calculate summary metrics: count days_logged strictly inside challenge window with >= 10 trimmed characters
  SELECT count(DISTINCT work_date)::int INTO v_days_logged
  FROM public.daily_logs
  WHERE project_id = p_project_id
    AND work_date >= v_project.start_date
    AND work_date <= (v_project.start_date + (v_project.duration_days - 1))
    AND length(trim(what_completed)) >= 10;

  SELECT count(*)::int INTO v_milestones_completed
  FROM public.milestones
  WHERE project_id = p_project_id AND completed_at IS NOT NULL;

  SELECT count(*)::int INTO v_total_milestones
  FROM public.milestones
  WHERE project_id = p_project_id;

  RETURN jsonb_build_object(
    'project_id', v_project.id,
    'status', 'completed',
    'duration', v_project.duration_days,
    'duration_days', v_project.duration_days,
    'days_logged', v_days_logged,
    'milestones_completed', v_milestones_completed,
    'total_milestones', v_total_milestones,
    'completed_at', COALESCE(v_project.completed_at, v_now)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_project(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_project(UUID) TO authenticated;

-- Trigger functions execute in the caller's context (SECURITY INVOKER)
REVOKE ALL ON FUNCTION public.guard_project_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guard_project_integrity() TO authenticated;
REVOKE ALL ON FUNCTION public.guard_milestone_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guard_milestone_integrity() TO authenticated;
