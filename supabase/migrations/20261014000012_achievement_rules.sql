-- Migration: 20261014000012_achievement_rules.sql
-- Purpose:
-- 1. Update complete_project RPC so first_project_completed is awarded ONLY if the project
--    has at least 1 qualifying in-window log (length(trim(what_completed)) >= 10).
--    Finishing an empty project is allowed with no badge awarded.
-- 2. Update guard_project_integrity trigger function to remove the automatic achievement
--    award on project completion, ensuring complete_project RPC is the single source of truth.

-- Step 1: Rebuild guard_project_integrity() without the user_achievements insert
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

REVOKE ALL ON FUNCTION public.guard_project_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guard_project_integrity() TO authenticated;

-- Step 2: Rebuild complete_project RPC with qualifying in-window log check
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

  -- Calculate summary metrics: count days_logged strictly inside challenge window with >= 10 trimmed characters
  SELECT count(DISTINCT work_date)::int INTO v_days_logged
  FROM public.daily_logs
  WHERE project_id = p_project_id
    AND work_date >= v_project.start_date
    AND work_date <= (v_project.start_date + (v_project.duration_days - 1))
    AND length(trim(what_completed)) >= 10;

  -- Award first_project_completed achievement ONLY if project has at least 1 qualifying in-window log
  IF v_days_logged >= 1 THEN
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    VALUES (v_caller_id, 'first_project_completed', v_now)
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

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
