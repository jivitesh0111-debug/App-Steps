-- Migration: 20261014000011_milestone_due_date.sql
-- Purpose:
-- 1. Backfill existing NULL milestone due dates with the project's end date (start_date + duration_days - 1).
-- 2. Enforce NOT NULL constraint on public.milestones.due_date.
-- 3. Rebuild guard_milestone_integrity() trigger function (from its latest definition in
--    supabase/migrations/20261014000010_project_integrity.sql) to require due_date to be
--    within the project's challenge window [start_date, start_date + duration_days - 1]
--    on INSERT and whenever due_date changes on UPDATE.

-- Step 1: Backfill existing NULL due dates with the project's end date
UPDATE public.milestones m
SET due_date = p.start_date + (p.duration_days - 1)
FROM public.projects p
WHERE m.project_id = p.id
  AND m.due_date IS NULL;

-- Step 2: Set column NOT NULL
ALTER TABLE public.milestones
  ALTER COLUMN due_date SET NOT NULL;

-- Step 3: Rebuild guard_milestone_integrity() from migration 20261014000010_project_integrity.sql
CREATE OR REPLACE FUNCTION public.guard_milestone_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
  v_start_date DATE;
  v_end_date DATE;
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

  -- Validate due_date is provided and falls within the project's challenge window
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.due_date IS DISTINCT FROM OLD.due_date) THEN
    IF NEW.due_date IS NULL THEN
      RAISE EXCEPTION 'MILESTONE_DUE_DATE_REQUIRED: Milestone due date is required'
        USING ERRCODE = '22000';
    END IF;

    SELECT start_date, start_date + (duration_days - 1)
    INTO v_start_date, v_end_date
    FROM public.projects
    WHERE id = NEW.project_id;

    IF v_start_date IS NULL THEN
      RAISE EXCEPTION 'PROJECT_NOT_FOUND' USING ERRCODE = 'P0002';
    END IF;

    IF NEW.due_date < v_start_date OR NEW.due_date > v_end_date THEN
      RAISE EXCEPTION 'MILESTONE_DUE_DATE_OUT_OF_RANGE: Milestone due date must be within project challenge window (% to %)',
        v_start_date, v_end_date
        USING ERRCODE = '22000';
    END IF;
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

REVOKE ALL ON FUNCTION public.guard_milestone_integrity() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.guard_milestone_integrity() TO authenticated;
