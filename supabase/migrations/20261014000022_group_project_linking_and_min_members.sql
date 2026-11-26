-- =====================================================================
-- Migration: 20261014000022_group_project_linking_and_min_members.sql
-- Description:
-- 1. Sets 'waiting' as default status on public.challenge_groups.
-- 2. Relaxes exact project.start_date = group.start_date requirement in
--    create_challenge_group and join_challenge_group: allows linking ANY
--    active project matching duration_days, not already linked to an active/waiting group.
-- 3. Allows group.start_date to be today or later (>= current_date in group timezone).
-- 4. Enforces minimum 2 members to start a Challenge Group via public.start_challenge_group(UUID).
-- 5. Preserves 100% fair leaderboard scoring (daily_logs counted only within group sprint window).
-- 6. Clean migration with no storage schema modifications.
-- =====================================================================

-- 1. Update default status on public.challenge_groups to 'waiting'
ALTER TABLE public.challenge_groups ALTER COLUMN status SET DEFAULT 'waiting'::public.group_status;

-- 2. Create compatibility view for public.challenge_group_members
CREATE OR REPLACE VIEW public.challenge_group_members AS
SELECT * FROM public.group_members;

GRANT SELECT ON public.challenge_group_members TO authenticated;

-- ---------------------------------------------------------------------
-- 3. Rebuild create_challenge_group:
--    - Sets newly created group status to 'waiting'
--    - Allows start_date >= current_date in group timezone (today or later)
--    - Relaxes project matching: project duration_days must match group,
--      project must be active and owned by caller, and not linked to any
--      active or waiting challenge group (regardless of project start date)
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

  -- Generate 256-bit cryptographically unpredictable token (32 random bytes)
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
-- 4. Rebuild join_challenge_group:
--    - Allows joining when group status is 'waiting' or 'upcoming'
--    - Relaxes project matching: project duration_days must match group,
--      project must be active and owned by caller, and not linked to any
--      active or waiting challenge group (regardless of project start date)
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

  RETURN jsonb_build_object(
    'success', true,
    'group_id', v_group.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_challenge_group(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_challenge_group(TEXT, UUID) TO authenticated;

-- ---------------------------------------------------------------------
-- 5. Update sync_group_lifecycle to guard 'waiting' status:
--    Groups in 'waiting' status remain in waiting lobby until explicitly
--    started by group owner with at least 2 members.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_group_lifecycle(p_group_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_group RECORD;
  v_start_instant TIMESTAMPTZ;
  v_end_instant TIMESTAMPTZ;
  v_now TIMESTAMPTZ := now();
BEGIN
  IF p_group_id IS NULL THEN
    RETURN;
  END IF;

  -- 1. Lock the group row FOR UPDATE to serialize concurrent execution
  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE id = p_group_id 
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- 2. Idempotency guard: terminal states are never re-evaluated
  IF v_group.status = 'closed' OR v_group.status = 'completed' THEN
    RETURN;
  END IF;

  -- 3. Groups in 'waiting' status stay in waiting lobby until owner starts
  IF v_group.status = 'waiting' THEN
    RETURN;
  END IF;

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  -- 4. Transition: upcoming -> active
  IF v_group.status = 'upcoming' AND v_now >= v_start_instant AND v_now < v_end_instant THEN
    UPDATE public.challenge_groups
    SET status = 'active',
        updated_at = v_now
    WHERE id = p_group_id;
    v_group.status := 'active';
  END IF;

  -- 5. Transition: upcoming/active -> completed
  IF (v_group.status = 'active' OR v_group.status = 'upcoming') AND v_now >= v_end_instant THEN
    PERFORM public.finalize_group_lifecycle(p_group_id, 'completed');
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_group_lifecycle(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_group_lifecycle(UUID) TO postgres, service_role;

-- ---------------------------------------------------------------------
-- 6. Create start_challenge_group:
--    - Enforces minimum 2 members before group can start.
--    - Verified caller must be group owner and status = 'waiting'.
--    - Updates status = 'active', start_date = GREATEST(start_date, current_date in tz),
--      and recalculates end_date = start_date + (duration_days - 1).
--    - Returns updated group row as JSONB.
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

  RETURN to_jsonb(v_updated_group);
END;
$$;

REVOKE ALL ON FUNCTION public.start_challenge_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_challenge_group(UUID) TO authenticated;
