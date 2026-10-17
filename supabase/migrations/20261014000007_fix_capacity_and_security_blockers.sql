-- 20261014000007_fix_capacity_and_security_blockers.sql
-- Patch migration:
-- 1. Updates list_my_groups & get_group_overview to use max_members (replaces invalid capacity column/key).
-- 2. Enforces null-safe owner checks across owner-gated RPCs and get_group_leaderboard.
-- 3. Locks down group_members with column-level update privilege (share_milestones only) and update guard trigger.
-- 4. Enforces daily_logs insert guard against forged created_at timestamps.
-- 5. Hardens sync_group_lifecycle and close_group with FOR UPDATE row locks.

-- =====================================================================
-- 1. Daily Logs Insert Guard (Rejects Forged created_at Timestamps)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.guard_daily_log_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.created_at IS NOT NULL AND abs(extract(epoch from (NEW.created_at - now()))) > 5 THEN
    RAISE EXCEPTION 'FORGED_CREATED_AT_DENIED' USING ERRCODE = '22000';
  END IF;
  NEW.created_at := now();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_daily_logs_guard_insert ON public.daily_logs;
CREATE TRIGGER trg_daily_logs_guard_insert
  BEFORE INSERT ON public.daily_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_daily_log_insert();

-- =====================================================================
-- 2. Group Members Update Guard (Blocks Direct Client Updates of Protected Fields)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.guard_group_members_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- If invoked directly by an authenticated user (not running as trusted postgres / service_role)
  IF (current_user = 'authenticated' OR (session_user != 'postgres' AND current_user != 'postgres' AND COALESCE(auth.role(), '') = 'authenticated')) THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_ROLE' USING ERRCODE = '42501';
    END IF;
    IF NEW.left_at IS DISTINCT FROM OLD.left_at THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_LEFT_AT' USING ERRCODE = '42501';
    END IF;
    IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_PROJECT_ID' USING ERRCODE = '42501';
    END IF;
    IF NEW.final_rank IS DISTINCT FROM OLD.final_rank THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_FINAL_RANK' USING ERRCODE = '42501';
    END IF;
    IF NEW.final_days_logged IS DISTINCT FROM OLD.final_days_logged THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_FINAL_DAYS_LOGGED' USING ERRCODE = '42501';
    END IF;
    IF NEW.final_milestones_completed IS DISTINCT FROM OLD.final_milestones_completed THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_FINAL_MILESTONES' USING ERRCODE = '42501';
    END IF;
    IF NEW.finalized_at IS DISTINCT FROM OLD.finalized_at THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_FINALIZED_AT' USING ERRCODE = '42501';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.group_id IS DISTINCT FROM OLD.group_id THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_IMMUTABLE_KEYS' USING ERRCODE = '42501';
    END IF;
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_group_members_guard_update ON public.group_members;
CREATE TRIGGER trg_group_members_guard_update
  BEFORE UPDATE ON public.group_members
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_group_members_update();

-- =====================================================================
-- 3. Column-Level Permissions on group_members
-- =====================================================================
REVOKE INSERT, UPDATE, DELETE ON public.group_members FROM authenticated;
GRANT UPDATE (share_milestones) ON public.group_members TO authenticated;

-- =====================================================================
-- 4. Lifecycle Synchronization Helper (Hardened with FOR UPDATE)
-- =====================================================================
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
        project_id = NULL,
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

-- =====================================================================
-- 5. rotate_group_invite (Null-Safe Owner Check)
-- =====================================================================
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

-- =====================================================================
-- 6. remove_group_member (Null-Safe Owner Check)
-- =====================================================================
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

-- =====================================================================
-- 7. transfer_group_owner (Null-Safe Owner Check)
-- =====================================================================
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

-- =====================================================================
-- 8. close_group (Null-Safe Owner Check & FOR UPDATE)
-- =====================================================================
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

-- =====================================================================
-- 9. get_group_leaderboard (Null-Safe Owner Check)
-- =====================================================================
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

-- =====================================================================
-- 10. list_my_groups (Uses max_members & JSON key 'max_members')
-- =====================================================================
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
  -- 1. Enforce authentication
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- 2. Synchronize lifecycle for all active groups caller belongs to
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

-- =====================================================================
-- 11. get_group_overview (Uses max_members, JSON key 'max_members' & Null-Safe Owner Check)
-- =====================================================================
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
  -- 1. Enforce authentication
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  -- 2. Fetch group record
  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- 3. Authorization: caller must be active member or owner (handles ownerless groups safely without NULL bypass)
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_caller_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- 4. Verify caller membership row for details
  SELECT role, project_id, share_milestones, joined_at
  INTO v_member
  FROM public.group_members
  WHERE group_id = p_group_id
    AND user_id = v_caller_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- 5. Synchronize lifecycle state
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-fetch group after lifecycle sync in case status changed
  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  -- 6. Count active members
  SELECT COUNT(*) INTO v_member_count
  FROM public.group_members
  WHERE group_id = p_group_id AND left_at IS NULL;

  -- 7. Fetch owner display name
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

-- =====================================================================
-- 12. delete_user_data (Service-Role Only Guard)
-- =====================================================================
CREATE OR REPLACE FUNCTION public.delete_user_data(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Strict Administrative Role Guard
  IF COALESCE(auth.role(), '') != 'service_role' THEN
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

