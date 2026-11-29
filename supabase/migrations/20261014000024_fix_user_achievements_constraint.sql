-- 20261014000024_fix_user_achievements_constraint.sql
-- Fixes chk_achievement_key constraint on public.user_achievements to include all valid keys
-- and allow any valid snake_case achievement_key (^[a-z0-9_]{2,64}$).
-- Also ensures save_daily_log awards achievements safely and idempotently.

-- 1. Drop outdated check constraint and recreate with comprehensive allowlist & snake_case check
ALTER TABLE public.user_achievements DROP CONSTRAINT IF EXISTS chk_achievement_key;

ALTER TABLE public.user_achievements
  ADD CONSTRAINT chk_achievement_key
  CHECK (
    achievement_key IN (
      'first_log',
      'first_log_created',
      'first_milestone',
      'seven_days_logged',
      'first_project_completed',
      'first_project',
      'first_group_completed',
      'group_join',
      'sprint_complete',
      'streak_3',
      'streak_5',
      'streak_7',
      'streak_15',
      'streak_30'
    )
    OR achievement_key ~ '^[a-z0-9_]{2,64}$'
  );

-- 2. Update save_daily_log to ensure achievement awarding is safe, idempotent, and awards both first_log and first_log_created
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
  v_project_end_date DATE;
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

  -- 2. Date validation: must match current calendar date in project timezone
  v_project_today := (now() AT TIME ZONE v_project.timezone_name)::DATE;
  IF p_work_date IS NULL OR p_work_date != v_project_today THEN
    RAISE EXCEPTION 'LOG_DATE_INVALID' USING ERRCODE = '22000';
  END IF;

  v_project_end_date := COALESCE(v_project.end_date, v_project.start_date + (v_project.duration_days - 1));

  -- Challenge window validation: work_date must be within [start_date, project_end_date]
  IF p_work_date < v_project.start_date THEN
    RAISE EXCEPTION 'LOG_BEFORE_PROJECT_START' USING ERRCODE = '22000';
  END IF;

  IF p_work_date > v_project_end_date THEN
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

  -- 4. Atomically Upsert Log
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
    NULLIF(trim(COALESCE(p_blockers, '')), ''),
    NULLIF(trim(COALESCE(p_next_step, '')), ''),
    p_minutes_spent,
    now(),
    now()
  )
  ON CONFLICT (project_id, work_date)
  DO UPDATE SET
    what_completed = EXCLUDED.what_completed,
    blockers = EXCLUDED.blockers,
    next_step = EXCLUDED.next_step,
    minutes_spent = EXCLUDED.minutes_spent,
    updated_at = now()
  RETURNING * INTO v_log;

  -- 5. Track achievements
  SELECT count(DISTINCT work_date) INTO v_logged_days_count
  FROM public.daily_logs
  WHERE project_id = p_project_id
    AND length(trim(what_completed)) >= 10;

  IF v_logged_days_count >= 1 THEN
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    VALUES (v_caller_id, 'first_log', now())
    ON CONFLICT (user_id, achievement_key) DO NOTHING;

    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    VALUES (v_caller_id, 'first_log_created', now())
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  IF v_logged_days_count >= 7 THEN
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    VALUES (v_caller_id, 'seven_days_logged', now())
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  RETURN to_jsonb(v_log);
END;
$$;

REVOKE ALL ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) TO authenticated;
