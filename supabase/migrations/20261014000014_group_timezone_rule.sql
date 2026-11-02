-- =====================================================================
-- Migration: 20261014000014_group_timezone_rule.sql
-- Description: Enforce Project Timezone Alignment and Guard Lifecycle Sync
--              Against Unauthorized Non-Member Invocations.
--
-- Source Migration for Rebuilt Objects:
-- All functions are rebuilt from their LATEST definitions in:
-- 20261014000013_group_integrity.sql
--
-- Enhancements:
-- 1. Timezone Alignment Rule (PROJECT_TIMEZONE_MISMATCH):
--    - create_challenge_group: requires project.timezone_name = p_timezone_name.
--    - join_challenge_group: requires project.timezone_name = group.timezone_name.
-- 2. Authorization Guard Before Lifecycle Sync:
--    In get_group_leaderboard, get_group_overview, leave_group, remove_group_member,
--    transfer_group_owner, close_group, and rotate_group_invite:
--    Membership and ownership checks run BEFORE calling sync_group_lifecycle,
--    preserving existing error codes/messages, preventing non-members from
--    triggering finalization or state changes on expired groups.
--    The group record is re-read immediately following the sync.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. create_challenge_group
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 300-405).
-- Adds PROJECT_TIMEZONE_MISMATCH validation.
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

  -- Start date must be in the future (at least tomorrow in specified timezone)
  BEGIN
    v_now_in_tz := (now() AT TIME ZONE p_timezone_name)::DATE;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'INVALID_TIMEZONE_NAME';
  END;

  IF p_start_date <= v_now_in_tz THEN
    RAISE EXCEPTION 'START_DATE_MUST_BE_IN_FUTURE';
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

  -- Start-date & duration rule: project must match challenge group window exactly
  IF v_project.start_date != p_start_date OR v_project.duration_days != p_duration_days THEN
    RAISE EXCEPTION 'PROJECT_START_MISMATCH';
  END IF;

  -- Timezone rule: project timezone must match group timezone
  IF v_project.timezone_name != p_timezone_name THEN
    RAISE EXCEPTION 'PROJECT_TIMEZONE_MISMATCH';
  END IF;

  -- Ensure project is not already linked to an active challenge group
  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE project_id = p_project_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'PROJECT_ALREADY_LINKED_TO_ACTIVE_GROUP';
  END IF;

  -- Generate 256-bit cryptographically unpredictable token (32 random bytes)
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


-- ---------------------------------------------------------------------
-- 2. join_challenge_group
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 411-538).
-- Adds PROJECT_TIMEZONE_MISMATCH validation.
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

  -- Start-date & duration rule: project must match challenge group window exactly
  IF v_project.start_date != v_group.start_date OR v_project.duration_days != v_group.duration_days THEN
    RAISE EXCEPTION 'PROJECT_START_MISMATCH';
  END IF;

  -- Timezone rule: project timezone must match group timezone
  IF v_project.timezone_name != v_group.timezone_name THEN
    RAISE EXCEPTION 'PROJECT_TIMEZONE_MISMATCH';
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


-- ---------------------------------------------------------------------
-- 3. leave_group
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 544-594).
-- Membership check runs BEFORE sync_group_lifecycle.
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

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Membership & owner checks run BEFORE sync
  IF NOT EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE group_id = p_group_id AND user_id = v_user_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'NOT_ACTIVE_MEMBER';
  END IF;

  IF v_group.owner_id IS NOT NULL AND v_group.owner_id = v_user_id THEN
    RAISE EXCEPTION 'OWNER_CANNOT_LEAVE_MUST_TRANSFER_OR_CLOSE';
  END IF;

  -- Synchronize group lifecycle after membership check
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-read group after sync
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;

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


-- ---------------------------------------------------------------------
-- 4. remove_group_member
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 600-656).
-- Ownership check runs BEFORE sync_group_lifecycle.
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

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Ownership checks run BEFORE sync
  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF p_member_user_id = v_user_id THEN
    RAISE EXCEPTION 'CANNOT_REMOVE_SELF_AS_OWNER';
  END IF;

  -- Synchronize group lifecycle after owner check
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-read group after sync
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;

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


-- ---------------------------------------------------------------------
-- 5. transfer_group_owner
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 662-726).
-- Ownership check runs BEFORE sync_group_lifecycle.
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

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Ownership check runs BEFORE sync
  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  -- Synchronize group lifecycle after owner check
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-read group after sync
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;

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


-- ---------------------------------------------------------------------
-- 6. close_group
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 732-775).
-- Ownership check runs BEFORE sync_group_lifecycle.
CREATE OR REPLACE FUNCTION public.close_group(p_group_id UUID)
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

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Ownership check runs BEFORE sync
  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  -- Synchronize group lifecycle after owner check
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-read group after sync FOR UPDATE
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id FOR UPDATE;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'GROUP_ALREADY_COMPLETED_OR_CLOSED';
  END IF;

  -- Finalize scores, snapshot standings up to closed_at, unlink member projects, and close group
  PERFORM public.finalize_group_lifecycle(p_group_id, 'closed');

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.close_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_group(UUID) TO authenticated;


-- ---------------------------------------------------------------------
-- 7. rotate_group_invite
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 781-840).
-- Ownership check runs BEFORE sync_group_lifecycle.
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

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Ownership check runs BEFORE sync
  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  -- Synchronize group lifecycle after owner check
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-read group after sync
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;

  IF v_group.status != 'upcoming' THEN
    RAISE EXCEPTION 'CANNOT_ROTATE_INVITE_NON_UPCOMING';
  END IF;

  -- Generate 256-bit cryptographically unpredictable token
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


-- ---------------------------------------------------------------------
-- 8. get_group_leaderboard
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 847-970).
-- Membership/ownership check runs BEFORE sync_group_lifecycle.
-- Non-members receive NOT_GROUP_MEMBER (42501) without triggering sync.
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

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  IF v_group.status IN ('completed', 'closed') THEN
    -- Return frozen final results: milestones counted in snapshot, hidden at read time if share_milestones is false.
    -- Other members' project_ids are never exposed.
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
    -- Real-time calculation during active challenge:
    -- Count completed milestones regardless of share setting;
    -- the share setting only hides the number at read time.
    WITH member_activity AS (
      SELECT 
        gm.user_id,
        prof.display_name,
        gm.role,
        gm.share_milestones,
        COUNT(DISTINCT dl.work_date) AS days_count,
        COUNT(DISTINCT m.id) FILTER (
          WHERE m.completed_at IS NOT NULL
            AND m.completed_at >= v_start_instant
            AND m.completed_at < v_end_instant
        ) AS milestone_count
      FROM public.group_members gm
      JOIN public.profiles prof ON prof.id = gm.user_id
      LEFT JOIN public.daily_logs dl ON dl.project_id = gm.project_id
        AND dl.work_date >= v_group.start_date
        AND dl.work_date <= v_group.end_date
        AND length(trim(dl.what_completed)) >= 10
      LEFT JOIN public.milestones m ON m.project_id = gm.project_id
      WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
      GROUP BY gm.user_id, prof.display_name, gm.role, gm.share_milestones
    ),
    ranked AS (
      SELECT 
        user_id,
        display_name,
        role,
        days_count,
        milestone_count,
        share_milestones,
        DENSE_RANK() OVER (ORDER BY days_count DESC) AS current_rank
      FROM member_activity
    )
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_id', user_id,
        'display_name', display_name,
        'role', role,
        'days_logged', days_count,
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


-- ---------------------------------------------------------------------
-- 9. get_group_overview
-- ---------------------------------------------------------------------
-- Rebuilt from 20261014000013_group_integrity.sql (lines 975-1049).
-- Membership/ownership check runs BEFORE sync_group_lifecycle.
-- Non-members receive NOT_GROUP_MEMBER (42501) without triggering sync.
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

  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- Authorization check BEFORE sync: caller must be active member or owner
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_caller_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- Verify caller membership row
  SELECT role, project_id, share_milestones, joined_at
  INTO v_member
  FROM public.group_members
  WHERE group_id = p_group_id
    AND user_id = v_caller_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- Synchronize group lifecycle after authorization check
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-read group after sync
  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  -- Re-read caller membership row after sync
  SELECT role, project_id, share_milestones, joined_at
  INTO v_member
  FROM public.group_members
  WHERE group_id = p_group_id
    AND user_id = v_caller_id
    AND left_at IS NULL;

  -- Count active members
  SELECT COUNT(*) INTO v_member_count
  FROM public.group_members
  WHERE group_id = p_group_id AND left_at IS NULL;

  -- Fetch owner display name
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
