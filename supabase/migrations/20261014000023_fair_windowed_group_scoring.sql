-- =====================================================================
-- Migration: 20261014000023_fair_windowed_group_scoring.sql
-- Description:
-- 1. Adds end_date column to public.projects and backfills existing rows.
-- 2. Adds log_date generated column to public.daily_logs (mapped to work_date).
-- 3. Updates save_daily_log to allow logging up to COALESCE(end_date, start_date + duration_days - 1).
-- 4. Updates create_challenge_group, join_challenge_group, and start_challenge_group
--    to automatically extend/align linked project end_date to GREATEST(project.end_date, group.end_date).
-- 5. Rebuilds finalize_group_lifecycle to snapshot strictly windowed scores within group dates.
-- 6. Rebuilds get_group_leaderboard to enforce 100% fair zero-head-start scoring:
--    - days_logged strictly within [g.start_date, g.end_date]
--    - completion_pct calculated with denominator g.duration_days (15 or 30) equally
--    - current_streak calculated strictly within [g.start_date, g.end_date]
--    - tie-breaker (milestones) strictly within [v_start_instant, v_end_instant)
-- 7. Zero storage schema modifications.
-- =====================================================================

-- 1. Add end_date column to public.projects if not present
ALTER TABLE public.projects ADD COLUMN IF NOT EXISTS end_date DATE;
UPDATE public.projects
SET end_date = start_date + (duration_days - 1)
WHERE end_date IS NULL;

-- 2. Add log_date generated column to public.daily_logs if not present
DO $$
BEGIN
  ALTER TABLE public.daily_logs ADD COLUMN IF NOT EXISTS log_date DATE GENERATED ALWAYS AS (work_date) STORED;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- ---------------------------------------------------------------------
-- 3. Update save_daily_log to check against project end_date
-- ---------------------------------------------------------------------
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

  -- 5. Track first log achievement
  SELECT count(DISTINCT work_date) INTO v_logged_days_count
  FROM public.daily_logs
  WHERE project_id = p_project_id
    AND length(trim(what_completed)) >= 10;

  IF v_logged_days_count >= 1 THEN
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    VALUES (v_caller_id, 'first_log_created', now())
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  RETURN to_jsonb(v_log);
END;
$$;

REVOKE ALL ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) TO authenticated;

-- ---------------------------------------------------------------------
-- 4. Update create_challenge_group to extend linked project end_date
-- ---------------------------------------------------------------------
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
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_end_date DATE;
  v_start_instant TIMESTAMPTZ;
  v_invite_expires_at TIMESTAMPTZ;
  v_project RECORD;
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
  IF length(trim(COALESCE(p_name, ''))) < 3 OR length(trim(p_name)) > 60 THEN
    RAISE EXCEPTION 'INVALID_GROUP_NAME_LENGTH';
  END IF;

  IF p_duration_days NOT IN (15, 30) THEN
    RAISE EXCEPTION 'INVALID_DURATION_DAYS';
  END IF;

  -- Resolve today's date in group timezone
  BEGIN
    v_now_in_tz := (now() AT TIME ZONE p_timezone_name)::DATE;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'INVALID_TIMEZONE_NAME';
  END;

  -- Start date can be today or in the future
  IF p_start_date < v_now_in_tz THEN
    RAISE EXCEPTION 'START_DATE_CANNOT_BE_IN_PAST';
  END IF;

  -- Verify project ownership and active status
  SELECT * INTO v_project 
  FROM public.projects 
  WHERE id = p_project_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND_OR_NOT_OWNED';
  END IF;

  IF v_project.status != 'active' THEN
    RAISE EXCEPTION 'PROJECT_MUST_BE_ACTIVE';
  END IF;

  -- Duration rule: project duration must match challenge group duration
  IF v_project.duration_days != p_duration_days THEN
    RAISE EXCEPTION 'PROJECT_DURATION_MISMATCH';
  END IF;

  -- Timezone rule: project timezone must match group timezone
  IF v_project.timezone_name != p_timezone_name THEN
    RAISE EXCEPTION 'PROJECT_TIMEZONE_MISMATCH';
  END IF;

  -- Ensure project is not already linked to an active or waiting challenge group
  IF EXISTS (
    SELECT 1 
    FROM public.group_members gm
    JOIN public.challenge_groups cg ON cg.id = gm.group_id
    WHERE gm.project_id = p_project_id 
      AND gm.left_at IS NULL
      AND cg.status IN ('waiting', 'upcoming', 'active')
  ) THEN
    RAISE EXCEPTION 'PROJECT_ALREADY_LINKED_TO_ACTIVE_GROUP';
  END IF;

  -- Generate 256-bit cryptographically unpredictable token
  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  v_end_date := p_start_date + (p_duration_days - 1);
  v_start_instant := (p_start_date::timestamp AT TIME ZONE p_timezone_name);
  v_invite_expires_at := LEAST(now() + INTERVAL '7 days', v_start_instant);

  -- Insert challenge group with initial status 'waiting'
  INSERT INTO public.challenge_groups (
    owner_id, name, description, duration_days, start_date, end_date,
    timezone_name, status, invite_token_hash, invite_expires_at, max_members
  ) VALUES (
    v_user_id, trim(p_name), p_description, p_duration_days, p_start_date, v_end_date,
    p_timezone_name, 'waiting', v_token_hash, v_invite_expires_at, 10
  ) RETURNING id INTO v_group_id;

  -- Insert owner membership
  INSERT INTO public.group_members (
    group_id, user_id, project_id, role, share_milestones, joined_at
  ) VALUES (
    v_group_id, v_user_id, p_project_id, 'owner', false, now()
  );

  -- Automatically extend/align linked project end_date to GREATEST(project.end_date, group.end_date)
  UPDATE public.projects
  SET end_date = GREATEST(COALESCE(end_date, start_date + (duration_days - 1)), v_end_date),
      updated_at = now()
  WHERE id = p_project_id;

  RETURN jsonb_build_object(
    'group_id', v_group_id,
    'invite_token', v_raw_token,
    'invite_expires_at', v_invite_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_challenge_group(TEXT, TEXT, INTEGER, DATE, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_challenge_group(TEXT, TEXT, INTEGER, DATE, TEXT, UUID) TO authenticated;

-- ---------------------------------------------------------------------
-- 5. Update join_challenge_group to extend linked project end_date
-- ---------------------------------------------------------------------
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

  IF p_token IS NULL OR trim(p_token) = '' THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;

  IF p_project_id IS NULL THEN
    RAISE EXCEPTION 'PROJECT_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  -- Lock group row FOR UPDATE to resolve invite token
  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE invite_token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(v_group.id);

  -- Re-fetch group after lifecycle sync in case status transitioned
  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE id = v_group.id
  FOR UPDATE;

  -- Allowed statuses for joining are 'waiting' and 'upcoming'
  IF v_group.status NOT IN ('waiting', 'upcoming') THEN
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

  -- Duration rule: project duration must match challenge group duration
  IF v_project.duration_days != v_group.duration_days THEN
    RAISE EXCEPTION 'PROJECT_DURATION_MISMATCH';
  END IF;

  -- Timezone rule: project timezone must match group timezone
  IF v_project.timezone_name != v_group.timezone_name THEN
    RAISE EXCEPTION 'PROJECT_TIMEZONE_MISMATCH';
  END IF;

  -- Ensure project is not already linked to an active or waiting challenge group
  IF EXISTS (
    SELECT 1 
    FROM public.group_members gm
    JOIN public.challenge_groups cg ON cg.id = gm.group_id
    WHERE gm.project_id = p_project_id 
      AND gm.left_at IS NULL
      AND cg.status IN ('waiting', 'upcoming', 'active')
  ) THEN
    RAISE EXCEPTION 'PROJECT_ALREADY_LINKED_TO_ACTIVE_GROUP';
  END IF;

  -- Atomically insert membership
  INSERT INTO public.group_members (
    group_id, user_id, project_id, role, share_milestones, joined_at
  ) VALUES (
    v_group.id, v_user_id, p_project_id, 'member', false, now()
  );

  -- Automatically extend/align linked project end_date to GREATEST(project.end_date, group.end_date)
  UPDATE public.projects
  SET end_date = GREATEST(COALESCE(end_date, start_date + (duration_days - 1)), v_group.end_date),
      updated_at = now()
  WHERE id = p_project_id;

  RETURN jsonb_build_object(
    'success', true,
    'group_id', v_group.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_challenge_group(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_challenge_group(TEXT, UUID) TO authenticated;

-- ---------------------------------------------------------------------
-- 6. Update start_challenge_group to extend all member linked projects
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_challenge_group(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
  v_member_count INTEGER;
  v_today DATE;
  v_new_start_date DATE;
  v_new_end_date DATE;
  v_updated_group RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  IF NOT public.has_accepted_terms() THEN
    RAISE EXCEPTION 'TERMS_NOT_ACCEPTED' USING ERRCODE = '42501';
  END IF;

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_group.status != 'waiting' THEN
    RAISE EXCEPTION 'GROUP_NOT_WAITING';
  END IF;

  SELECT count(*) INTO v_member_count
  FROM public.group_members
  WHERE group_id = p_group_id AND left_at IS NULL;

  IF v_member_count < 2 THEN
    RAISE EXCEPTION 'At least 2 members are required before starting a Challenge Group';
  END IF;

  BEGIN
    v_today := (now() AT TIME ZONE v_group.timezone_name)::DATE;
  EXCEPTION WHEN OTHERS THEN
    v_today := current_date;
  END;

  v_new_start_date := GREATEST(v_group.start_date, v_today);
  v_new_end_date := v_new_start_date + (v_group.duration_days - 1);

  UPDATE public.challenge_groups
  SET status = 'active',
      start_date = v_new_start_date,
      end_date = v_new_end_date,
      updated_at = now()
  WHERE id = p_group_id
  RETURNING * INTO v_updated_group;

  -- Automatically extend/align every active member's linked project end_date
  UPDATE public.projects p
  SET end_date = GREATEST(COALESCE(p.end_date, p.start_date + (p.duration_days - 1)), v_new_end_date),
      updated_at = now()
  FROM public.group_members gm
  WHERE gm.group_id = p_group_id
    AND gm.left_at IS NULL
    AND p.id = gm.project_id;

  RETURN to_jsonb(v_updated_group);
END;
$$;

REVOKE ALL ON FUNCTION public.start_challenge_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_challenge_group(UUID) TO authenticated;

-- ---------------------------------------------------------------------
-- 7. Update finalize_group_lifecycle: Strictly Windowed Standings
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.finalize_group_lifecycle(
  p_group_id UUID,
  p_target_status public.group_status
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_group RECORD;
  v_start_instant TIMESTAMPTZ;
  v_end_instant TIMESTAMPTZ;
  v_effective_end TIMESTAMPTZ;
  v_now TIMESTAMPTZ := now();
BEGIN
  -- 1. Lock group row FOR UPDATE to serialize concurrent finalization calls
  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE id = p_group_id 
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- 2. Idempotency guard
  IF v_group.status = 'closed' OR v_group.status = 'completed' THEN
    RETURN;
  END IF;

  -- 3. Compute time boundaries in group's designated timezone
  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  -- 4. Calculate effective end time for scoring
  IF p_target_status = 'completed' THEN
    v_effective_end := v_end_instant;
  ELSE
    v_effective_end := LEAST(v_now, v_end_instant);
  END IF;

  -- 5. Snapshot standings for all active members strictly windowed within group dates
  WITH member_scores AS (
    SELECT 
      gm.id AS member_id,
      COUNT(DISTINCT dl.work_date) AS days_count,
      COUNT(DISTINCT m.id) FILTER (
        WHERE m.completed_at >= v_start_instant 
          AND (
            (p_target_status = 'completed' AND m.completed_at < v_effective_end)
            OR (p_target_status != 'completed' AND m.completed_at <= v_effective_end AND m.completed_at < v_end_instant)
          )
      ) AS milestone_count
    FROM public.group_members gm
    LEFT JOIN public.projects p ON p.id = gm.project_id
    LEFT JOIN public.daily_logs dl ON dl.project_id = p.id 
      AND length(trim(dl.what_completed)) >= 10
      AND dl.work_date >= v_group.start_date
      AND dl.work_date <= v_group.end_date
    LEFT JOIN public.milestones m ON m.project_id = p.id
    WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
    GROUP BY gm.id
  ),
  ranked_scores AS (
    SELECT 
      member_id,
      days_count,
      milestone_count,
      DENSE_RANK() OVER (ORDER BY days_count DESC, milestone_count DESC) as calc_rank
    FROM member_scores
  )
  UPDATE public.group_members gm
  SET final_days_logged = rs.days_count,
      final_milestones_completed = rs.milestone_count,
      final_rank = rs.calc_rank,
      finalized_at = v_now,
      project_id = NULL,
      updated_at = v_now
  FROM ranked_scores rs
  WHERE gm.id = rs.member_id;

  -- 6. Apply terminal status update
  IF p_target_status = 'completed' THEN
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    SELECT gm.user_id, 'first_group_completed', v_now
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id 
      AND gm.left_at IS NULL 
      AND COALESCE(gm.final_days_logged, 0) >= 1
    ON CONFLICT (user_id, achievement_key) DO NOTHING;

    UPDATE public.challenge_groups
    SET status = 'completed',
        finalized_at = v_now,
        updated_at = v_now
    WHERE id = p_group_id;
  ELSE
    UPDATE public.challenge_groups
    SET status = 'closed',
        closed_at = v_now,
        invite_token_hash = NULL,
        finalized_at = v_now,
        updated_at = v_now
    WHERE id = p_group_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_group_lifecycle(UUID, public.group_status) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_group_lifecycle(UUID, public.group_status) TO postgres, service_role;

-- ---------------------------------------------------------------------
-- 8. Rebuild get_group_leaderboard: Strict Zero-Head-Start Windowed Scoring
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_group_leaderboard(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
  v_today DATE;
  v_start_instant TIMESTAMPTZ;
  v_end_instant TIMESTAMPTZ;
  v_results JSONB;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Authorization check BEFORE sync: caller must be active member or owner
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_user_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- Synchronize group lifecycle after authorization check
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-read group after sync
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;

  BEGIN
    v_today := (now() AT TIME ZONE v_group.timezone_name)::DATE;
  EXCEPTION WHEN OTHERS THEN
    v_today := current_date;
  END;

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  IF v_group.status IN ('completed', 'closed') THEN
    -- Return frozen final results: milestones counted in snapshot, hidden at read time if share_milestones is false.
    -- Include username and avatar_url from public.profiles
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_id', gm.user_id,
        'display_name', prof.display_name,
        'username', prof.username,
        'avatar_url', prof.avatar_url,
        'role', gm.role,
        'days_logged', COALESCE(gm.final_days_logged, 0),
        'completion_pct', LEAST(100, ROUND((COALESCE(gm.final_days_logged, 0)::numeric / v_group.duration_days::numeric) * 100)::integer),
        'current_streak', 0,
        'rank', gm.final_rank,
        'share_milestones', gm.share_milestones,
        'milestones_completed', CASE WHEN gm.share_milestones THEN gm.final_milestones_completed ELSE NULL END
      ) ORDER BY gm.final_rank ASC, prof.display_name ASC
    ) INTO v_results
    FROM public.group_members gm
    JOIN public.profiles prof ON prof.id = gm.user_id
    WHERE gm.group_id = p_group_id AND gm.left_at IS NULL;

    RETURN COALESCE(v_results, '[]'::jsonb);
  ELSE
    -- Real-time calculation during active / waiting challenge:
    -- STRICT ZERO-HEAD-START SCORING:
    -- Count ONLY logs where log_date (work_date) >= v_group.start_date AND log_date <= v_group.end_date
    -- Denominator for completion_pct is always v_group.duration_days for every member equally.
    WITH member_activity AS (
      SELECT 
        gm.user_id,
        prof.display_name,
        prof.username,
        prof.avatar_url,
        gm.role,
        gm.share_milestones,
        COUNT(DISTINCT dl.work_date) AS days_count,
        COUNT(DISTINCT m.id) FILTER (
          WHERE m.completed_at IS NOT NULL
            AND m.completed_at >= v_start_instant
            AND m.completed_at < v_end_instant
        ) AS milestone_count,
        COALESCE((
          WITH member_qualifying_dates AS (
            SELECT DISTINCT dl2.work_date
            FROM public.daily_logs dl2
            WHERE dl2.project_id = gm.project_id
              AND dl2.work_date >= v_group.start_date
              AND dl2.work_date <= v_group.end_date
              AND length(trim(dl2.what_completed)) >= 10
          ),
          anchor AS (
            SELECT
              CASE
                WHEN EXISTS (SELECT 1 FROM member_qualifying_dates WHERE work_date = v_today) THEN v_today
                WHEN EXISTS (SELECT 1 FROM member_qualifying_dates WHERE work_date = v_today - 1)
                     AND v_today <= v_group.end_date + 1 THEN v_today - 1
                ELSE NULL
              END AS anchor_date
          )
          SELECT COUNT(*)
          FROM anchor a
          CROSS JOIN generate_series(0, 31) AS s(offset_days)
          WHERE a.anchor_date IS NOT NULL
            AND (a.anchor_date - s.offset_days) >= v_group.start_date
            AND EXISTS (
              SELECT 1 FROM member_qualifying_dates mqd
              WHERE mqd.work_date = a.anchor_date - s.offset_days
            )
            AND NOT EXISTS (
              SELECT 1 FROM generate_series(0, s.offset_days) AS g(gap_offset)
              WHERE NOT EXISTS (
                SELECT 1 FROM member_qualifying_dates mqd2
                WHERE mqd2.work_date = a.anchor_date - g.gap_offset
              )
            )
        ), 0) AS calc_current_streak
      FROM public.group_members gm
      JOIN public.profiles prof ON prof.id = gm.user_id
      LEFT JOIN public.daily_logs dl ON dl.project_id = gm.project_id
        AND dl.work_date >= v_group.start_date
        AND dl.work_date <= v_group.end_date
        AND length(trim(dl.what_completed)) >= 10
      LEFT JOIN public.milestones m ON m.project_id = gm.project_id
      WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
      GROUP BY gm.user_id, prof.display_name, prof.username, prof.avatar_url, gm.role, gm.share_milestones, gm.project_id
    ),
    ranked AS (
      SELECT 
        user_id,
        display_name,
        username,
        avatar_url,
        role,
        days_count,
        calc_current_streak AS current_streak,
        LEAST(100, ROUND((days_count::numeric / v_group.duration_days::numeric) * 100)::integer) AS completion_pct,
        milestone_count,
        share_milestones,
        DENSE_RANK() OVER (ORDER BY days_count DESC, milestone_count DESC) AS current_rank
      FROM member_activity
    )
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_id', user_id,
        'display_name', display_name,
        'username', username,
        'avatar_url', avatar_url,
        'role', role,
        'days_logged', days_count,
        'completion_pct', completion_pct,
        'current_streak', current_streak,
        'rank', current_rank,
        'share_milestones', share_milestones,
        'milestones_completed', CASE WHEN share_milestones THEN milestone_count ELSE NULL END
      ) ORDER BY current_rank ASC, display_name ASC
    ) INTO v_results
    FROM ranked;

    RETURN COALESCE(v_results, '[]'::jsonb);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_group_leaderboard(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_group_leaderboard(UUID) TO authenticated;
