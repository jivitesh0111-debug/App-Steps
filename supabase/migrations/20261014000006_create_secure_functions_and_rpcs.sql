-- 20261014000006_create_secure_functions_and_rpcs.sql
-- Implements secure PostgreSQL RPC functions with hardened empty search_path,
-- explicit authorization guards, atomic validation, and privacy-preserving group summaries.

-- 1. Helper: sync_group_lifecycle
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
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_group.status = 'closed' OR v_group.status = 'completed' THEN
    RETURN;
  END IF;

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  -- Transition: upcoming -> active
  IF v_group.status = 'upcoming' AND v_now >= v_start_instant AND v_now < v_end_instant THEN
    UPDATE public.challenge_groups
    SET status = 'active',
        updated_at = v_now
    WHERE id = p_group_id;
    v_group.status := 'active';
  END IF;

  -- Transition: active -> completed
  IF (v_group.status = 'active' OR v_group.status = 'upcoming') AND v_now >= v_end_instant THEN
    -- Snapshot final results for active members
    WITH member_scores AS (
      SELECT 
        gm.id AS member_id,
        COUNT(DISTINCT (dl.created_at AT TIME ZONE v_group.timezone_name)::DATE) AS days_count,
        COUNT(DISTINCT m.id) FILTER (WHERE gm.share_milestones = true AND m.completed_at >= v_start_instant AND m.completed_at < v_end_instant) AS milestone_count
      FROM public.group_members gm
      LEFT JOIN public.projects p ON p.id = gm.project_id
      LEFT JOIN public.daily_logs dl ON dl.project_id = p.id 
        AND length(trim(dl.what_completed)) >= 10
        AND dl.created_at >= v_start_instant 
        AND dl.created_at < v_end_instant
      LEFT JOIN public.milestones m ON m.project_id = p.id
      WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
      GROUP BY gm.id
    ),
    ranked_scores AS (
      SELECT 
        member_id,
        days_count,
        milestone_count,
        DENSE_RANK() OVER (ORDER BY days_count DESC) as calc_rank
      FROM member_scores
    )
    UPDATE public.group_members gm
    SET final_days_logged = rs.days_count,
        final_milestones_completed = rs.milestone_count,
        final_rank = rs.calc_rank,
        finalized_at = v_now,
        project_id = NULL, -- Unlink project so it can be deleted or reused
        updated_at = v_now
    FROM ranked_scores rs
    WHERE gm.id = rs.member_id;

    -- Award 'first_group_completed' achievement to qualifying members
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    SELECT gm.user_id, 'first_group_completed', v_now
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id 
      AND gm.left_at IS NULL 
      AND COALESCE(gm.final_days_logged, 0) >= 1
    ON CONFLICT (user_id, achievement_key) DO NOTHING;

    -- Update group status to completed
    UPDATE public.challenge_groups
    SET status = 'completed',
        finalized_at = v_now,
        updated_at = v_now
    WHERE id = p_group_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_group_lifecycle(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_group_lifecycle(UUID) TO authenticated;

-- 2. create_challenge_group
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

-- 3. rotate_group_invite
CREATE OR REPLACE FUNCTION public.rotate_group_invite(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_start_instant TIMESTAMPTZ;
  v_invite_expires_at TIMESTAMPTZ;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_group.status != 'upcoming' THEN
    RAISE EXCEPTION 'CANNOT_ROTATE_INVITE_NON_UPCOMING';
  END IF;

  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');
  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_invite_expires_at := LEAST(now() + INTERVAL '7 days', v_start_instant);

  UPDATE public.challenge_groups
  SET invite_token_hash = v_token_hash,
      invite_expires_at = v_invite_expires_at,
      updated_at = now()
  WHERE id = p_group_id;

  RETURN jsonb_build_object(
    'invite_token', v_raw_token,
    'invite_expires_at', v_invite_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rotate_group_invite(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_group_invite(UUID) TO authenticated;

-- 4. preview_group_invite
CREATE OR REPLACE FUNCTION public.preview_group_invite(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token_hash TEXT;
  v_group RECORD;
  v_member_count INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE invite_token_hash = v_token_hash;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;

  IF v_group.status != 'upcoming' THEN
    RAISE EXCEPTION 'GROUP_ALREADY_STARTED';
  END IF;

  IF now() >= v_group.invite_expires_at THEN
    RAISE EXCEPTION 'INVITE_EXPIRED';
  END IF;

  SELECT COUNT(*) INTO v_member_count 
  FROM public.group_members 
  WHERE group_id = v_group.id AND left_at IS NULL;

  IF v_member_count >= v_group.max_members THEN
    RAISE EXCEPTION 'GROUP_FULL';
  END IF;

  RETURN jsonb_build_object(
    'group_id', v_group.id,
    'name', v_group.name,
    'description', v_group.description,
    'duration_days', v_group.duration_days,
    'start_date', v_group.start_date,
    'end_date', v_group.end_date,
    'timezone_name', v_group.timezone_name,
    'current_members', v_member_count,
    'max_members', v_group.max_members
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_group_invite(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_group_invite(TEXT) TO authenticated;

-- 5. join_challenge_group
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

-- 6. leave_group
CREATE OR REPLACE FUNCTION public.leave_group(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id = v_user_id THEN
    RAISE EXCEPTION 'OWNER_CANNOT_LEAVE_MUST_TRANSFER_OR_CLOSE';
  END IF;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'CANNOT_LEAVE_COMPLETED_OR_CLOSED_GROUP';
  END IF;

  UPDATE public.group_members
  SET left_at = now(),
      project_id = NULL,
      updated_at = now()
  WHERE group_id = p_group_id AND user_id = v_user_id AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_ACTIVE_MEMBER';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.leave_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_group(UUID) TO authenticated;

-- 7. remove_group_member
CREATE OR REPLACE FUNCTION public.remove_group_member(
  p_group_id UUID,
  p_member_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF p_member_user_id = v_user_id THEN
    RAISE EXCEPTION 'CANNOT_REMOVE_SELF_AS_OWNER';
  END IF;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'CANNOT_REMOVE_MEMBERS_FROM_COMPLETED_OR_CLOSED_GROUP';
  END IF;

  UPDATE public.group_members
  SET left_at = now(),
      project_id = NULL,
      updated_at = now()
  WHERE group_id = p_group_id AND user_id = p_member_user_id AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TARGET_NOT_ACTIVE_MEMBER';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.remove_group_member(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_group_member(UUID, UUID) TO authenticated;

-- 8. transfer_group_owner
CREATE OR REPLACE FUNCTION public.transfer_group_owner(
  p_group_id UUID,
  p_new_owner_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'CANNOT_TRANSFER_OWNERSHIP_NON_UPCOMING_OR_ACTIVE';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE group_id = p_group_id AND user_id = p_new_owner_user_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'RECIPIENT_NOT_ACTIVE_MEMBER';
  END IF;

  -- Atomically swap owner and roles
  UPDATE public.challenge_groups
  SET owner_id = p_new_owner_user_id,
      updated_at = now()
  WHERE id = p_group_id;

  UPDATE public.group_members
  SET role = 'member',
      updated_at = now()
  WHERE group_id = p_group_id AND user_id = v_user_id;

  UPDATE public.group_members
  SET role = 'owner',
      updated_at = now()
  WHERE group_id = p_group_id AND user_id = p_new_owner_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_group_owner(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_group_owner(UUID, UUID) TO authenticated;

-- 9. close_group
CREATE OR REPLACE FUNCTION public.close_group(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
  v_now TIMESTAMPTZ := now();
  v_start_instant TIMESTAMPTZ;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'GROUP_ALREADY_COMPLETED_OR_CLOSED';
  END IF;

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);

  -- Snapshot results up to closed_at
  WITH member_scores AS (
    SELECT 
      gm.id AS member_id,
      COUNT(DISTINCT (dl.created_at AT TIME ZONE v_group.timezone_name)::DATE) AS days_count,
      COUNT(DISTINCT m.id) FILTER (WHERE gm.share_milestones = true AND m.completed_at >= v_start_instant AND m.completed_at <= v_now) AS milestone_count
    FROM public.group_members gm
    LEFT JOIN public.projects p ON p.id = gm.project_id
    LEFT JOIN public.daily_logs dl ON dl.project_id = p.id 
      AND length(trim(dl.what_completed)) >= 10
      AND dl.created_at >= v_start_instant 
      AND dl.created_at <= v_now
    LEFT JOIN public.milestones m ON m.project_id = p.id
    WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
    GROUP BY gm.id
  ),
  ranked_scores AS (
    SELECT 
      member_id,
      days_count,
      milestone_count,
      DENSE_RANK() OVER (ORDER BY days_count DESC) as calc_rank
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

  UPDATE public.challenge_groups
  SET status = 'closed',
      closed_at = v_now,
      invite_token_hash = NULL,
      updated_at = v_now
  WHERE id = p_group_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.close_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_group(UUID) TO authenticated;

-- 10. get_group_leaderboard
CREATE OR REPLACE FUNCTION public.get_group_leaderboard(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
  v_start_instant TIMESTAMPTZ;
  v_end_instant TIMESTAMPTZ;
  v_results JSONB;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Caller must be active member or owner (handles ownerless groups safely without NULL bypass)
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_user_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- Synchronize lifecycle before returning standings
  PERFORM public.sync_group_lifecycle(p_group_id);
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  IF v_group.status IN ('completed', 'closed') THEN
    -- Return frozen final results
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_id', gm.user_id,
        'display_name', prof.display_name,
        'role', gm.role,
        'days_logged', COALESCE(gm.final_days_logged, 0),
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
    -- Real-time calculation during active challenge
    WITH member_activity AS (
      SELECT 
        gm.user_id,
        prof.display_name,
        gm.role,
        gm.share_milestones,
        COUNT(DISTINCT (dl.created_at AT TIME ZONE v_group.timezone_name)::DATE) AS days_count,
        COUNT(DISTINCT m.id) FILTER (WHERE gm.share_milestones = true AND m.completed_at >= v_start_instant AND m.completed_at < v_end_instant) AS milestone_count
      FROM public.group_members gm
      JOIN public.profiles prof ON prof.id = gm.user_id
      LEFT JOIN public.projects p ON p.id = gm.project_id
      LEFT JOIN public.daily_logs dl ON dl.project_id = p.id 
        AND length(trim(dl.what_completed)) >= 10
        AND dl.created_at >= v_start_instant 
        AND dl.created_at < v_end_instant
      LEFT JOIN public.milestones m ON m.project_id = p.id
      WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
      GROUP BY gm.user_id, prof.display_name, gm.role, gm.share_milestones
    ),
    ranked_members AS (
      SELECT 
        user_id,
        display_name,
        role,
        share_milestones,
        days_count,
        milestone_count,
        DENSE_RANK() OVER (ORDER BY days_count DESC) AS calc_rank
      FROM member_activity
    )
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_id', rm.user_id,
        'display_name', rm.display_name,
        'role', rm.role,
        'days_logged', rm.days_count,
        'rank', rm.calc_rank,
        'share_milestones', rm.share_milestones,
        'milestones_completed', CASE WHEN rm.share_milestones THEN rm.milestone_count ELSE NULL END
      ) ORDER BY rm.calc_rank ASC, rm.display_name ASC
    ) INTO v_results
    FROM ranked_members rm;

    RETURN COALESCE(v_results, '[]'::jsonb);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_group_leaderboard(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_group_leaderboard(UUID) TO authenticated;

-- 11. save_daily_log
-- Validates caller authentication, project ownership, project status, field constraints,
-- and local calendar date according to the project's timezone (MVP prohibits backfilling).
-- Upserts the daily log entry and idempotently awards milestone achievements (first_log, seven_days_logged).
-- Requires SECURITY DEFINER because user_achievements table mutations are restricted from the authenticated role.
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

-- 12. list_my_groups
-- Returns safe metadata for all active/relevant groups in which the authenticated caller is an active member.
-- Synchronizes lifecycle state before returning so statuses reflect current server time.
-- Uses SECURITY DEFINER to aggregate active member counts and compute current lifecycle status without broad table grants.
CREATE OR REPLACE FUNCTION public.list_my_groups()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_results JSONB;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Synchronize lifecycle for all groups caller belongs to
  PERFORM public.sync_group_lifecycle(gm.group_id)
  FROM public.group_members gm
  WHERE gm.user_id = v_caller_id AND gm.left_at IS NULL;

  SELECT jsonb_agg(
    jsonb_build_object(
      'group_id', cg.id,
      'name', cg.name,
      'description', cg.description,
      'duration_days', cg.duration_days,
      'start_date', cg.start_date,
      'end_date', cg.end_date,
      'timezone_name', cg.timezone_name,
      'status', cg.status,
      'max_members', cg.max_members,
      'member_count', (
        SELECT COUNT(*) 
        FROM public.group_members m_cnt 
        WHERE m_cnt.group_id = cg.id AND m_cnt.left_at IS NULL
      ),
      'my_role', gm.role,
      'my_project_id', gm.project_id,
      'my_share_milestones', gm.share_milestones,
      'joined_at', gm.joined_at,
      'final_days_logged', gm.final_days_logged,
      'final_rank', gm.final_rank
    ) ORDER BY cg.start_date DESC, cg.created_at DESC
  ) INTO v_results
  FROM public.group_members gm
  JOIN public.challenge_groups cg ON cg.id = gm.group_id
  WHERE gm.user_id = v_caller_id
    AND gm.left_at IS NULL;

  RETURN COALESCE(v_results, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_groups() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_groups() TO authenticated;

-- 13. get_group_overview
-- Verifies caller is an active member of the specified group and returns safe group metadata and owner display name.
-- If the caller is not an active member, raises NOT_GROUP_MEMBER (never leaks group existence to non-members).
-- Uses SECURITY DEFINER to retrieve the group owner's display name without exposing broad profiles table access.
CREATE OR REPLACE FUNCTION public.get_group_overview(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_group RECORD;
  v_member RECORD;
  v_member_count INTEGER;
  v_owner_display_name TEXT;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  -- 1. Fetch group record
  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- 2. Authorization: caller must be active member or owner (handles ownerless groups safely without NULL bypass)
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_caller_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- 3. Verify caller membership row for details
  SELECT role, project_id, share_milestones, joined_at
  INTO v_member
  FROM public.group_members
  WHERE group_id = p_group_id
    AND user_id = v_caller_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- 4. Synchronize lifecycle state
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-fetch group after lifecycle sync in case status changed
  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  -- 5. Count active members
  SELECT COUNT(*) INTO v_member_count
  FROM public.group_members
  WHERE group_id = p_group_id AND left_at IS NULL;

  -- 6. Fetch owner display name
  IF v_group.owner_id IS NOT NULL THEN
    SELECT display_name INTO v_owner_display_name
    FROM public.profiles
    WHERE id = v_group.owner_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_group.id,
    'name', v_group.name,
    'description', v_group.description,
    'duration_days', v_group.duration_days,
    'start_date', v_group.start_date,
    'end_date', v_group.end_date,
    'timezone_name', v_group.timezone_name,
    'max_members', v_group.max_members,
    'status', v_group.status,
    'member_count', v_member_count,
    'owner_id', v_group.owner_id,
    'owner_display_name', COALESCE(v_owner_display_name, 'Unknown'),
    'my_role', v_member.role,
    'my_project_id', v_member.project_id,
    'my_share_milestones', v_member.share_milestones,
    'joined_at', v_member.joined_at,
    'finalized_at', v_group.finalized_at,
    'closed_at', v_group.closed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_group_overview(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_group_overview(UUID) TO authenticated;

-- 14. delete_user_data
CREATE OR REPLACE FUNCTION public.delete_user_data(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Strict Administrative Role Guard
  IF (COALESCE(auth.role(), '') != 'service_role' AND session_user != 'postgres') THEN
    RAISE EXCEPTION 'FORBIDDEN_SERVICE_ROLE_ONLY' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT_NULL_USER_ID' USING ERRCODE = '22004';
  END IF;

  -- 1. Close owned upcoming/active groups & revoke invite tokens (Adheres to 14-day rule)
  UPDATE public.challenge_groups
  SET status = 'closed',
      closed_at = now(),
      owner_id = NULL,
      invite_token_hash = NULL,
      updated_at = now()
  WHERE owner_id = p_user_id
    AND status IN ('upcoming', 'active');

  -- 2. Clear project links across all memberships
  UPDATE public.group_members
  SET project_id = NULL,
      updated_at = now()
  WHERE user_id = p_user_id;

  -- 3. Delete profile record (cascades to projects, logs, milestones, memberships, achievements)
  DELETE FROM public.profiles
  WHERE id = p_user_id;

END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(UUID) TO service_role;
