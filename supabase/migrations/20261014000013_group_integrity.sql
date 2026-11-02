-- =====================================================================
-- Migration: 20261014000013_group_integrity.sql
-- Description: Sprint 2C Phase 1 Group Integrity, Lifecycle Synchronization,
--              Privacy Hardening, and Ownership Guardianship.
--
-- Source Migrations for Rebuilt Objects:
-- 1. Table Grants on public.challenge_groups:
--    Replaces whole-table SELECT grant from 20261014000005_enable_rls_and_policies.sql (line 61)
--    with column-level SELECT grants omitting invite_token_hash to protect against token extraction.
-- 2. Policy group_members_select:
--    Rebuilt from 20261014000005_enable_rls_and_policies.sql (lines 232-241)
--    to restrict client reads strictly to caller's own row (user_id = auth.uid()).
-- 3. public.finalize_group_lifecycle(UUID, public.group_status):
--    New shared helper consolidating scoring, ranking, project unlinking, and group closure
--    across sync completion, close_group, and delete_user_data.
-- 4. public.sync_group_lifecycle(UUID):
--    Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 87-178),
--    hardening FOR UPDATE row locking and status re-checking, delegating finalization to the shared helper.
--    Direct execution revoked per 20261014000008_lock_direct_writes.sql (line 108).
-- 5. public.create_challenge_group(TEXT, TEXT, INTEGER, DATE, TEXT, UUID):
--    Rebuilt from latest definition in 20261014000009_consent_gate.sql (lines 363-475),
--    adding start-date & duration alignment check (PROJECT_START_MISMATCH) and retaining consent check.
-- 6. public.join_challenge_group(TEXT, UUID):
--    Rebuilt from latest definition in 20261014000009_consent_gate.sql (lines 481-591),
--    calling sync_group_lifecycle first, re-checking status, adding start-date & duration alignment
--    check (PROJECT_START_MISMATCH), and retaining consent check.
-- 7. public.leave_group(UUID):
--    Rebuilt from latest definition in 20261014000006_create_secure_functions_and_rpcs.sql (lines 427-469),
--    calling sync_group_lifecycle first before enforcing owner and status guards.
-- 8. public.remove_group_member(UUID, UUID):
--    Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 237-288),
--    calling sync_group_lifecycle first before enforcing owner and status guards.
-- 9. public.transfer_group_owner(UUID, UUID):
--    Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 291-350),
--    calling sync_group_lifecycle first before enforcing owner and recipient guards.
-- 10. public.close_group(UUID):
--     Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 353-433),
--     calling sync_group_lifecycle first, locking FOR UPDATE, capping scoring at group end date,
--     and reusing the shared finalize helper.
-- 11. public.rotate_group_invite(UUID):
--     Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 181-234),
--     calling sync_group_lifecycle first before regenerating 256-bit token.
-- 12. public.get_group_leaderboard(UUID):
--     Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 436-542),
--     calling sync_group_lifecycle first, computing milestone counts regardless of share setting,
--     and hiding counts at read time if share_milestones is false. Never exposes member project_ids.
-- 13. public.get_group_overview(UUID):
--     Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 605-699),
--     calling sync_group_lifecycle first, returning only caller's my_project_id.
-- 14. public.list_my_groups():
--     Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 545-602),
--     calling sync_group_lifecycle first for each active membership, returning caller's my_project_id.
-- 15. public.preview_group_invite(TEXT):
--     Rebuilt from latest definition in 20261014000006_create_secure_functions_and_rpcs.sql (lines 261-315),
--     calling sync_group_lifecycle upon resolving group from token hash.
-- 16. public.delete_user_data(UUID):
--     Rebuilt from latest definition in 20261014000007_fix_capacity_and_security_blockers.sql (lines 703-744)
--     and permissions in 20261014000008_lock_direct_writes.sql (lines 104-105).
--     If deleted user owns upcoming or active groups, finalizes and snapshots standings, closes the
--     group, and unlinks other members' projects via the shared helper before profile deletion.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Privacy Hardening: Column-Level SELECT Grants on challenge_groups
-- ---------------------------------------------------------------------
-- Revoke broad table SELECT to prevent direct client access to invite_token_hash.
REVOKE SELECT ON public.challenge_groups FROM authenticated;

-- Explicitly grant SELECT on all safe columns to authenticated clients.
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

-- Ensure anon has no SELECT on challenge_groups
REVOKE ALL ON public.challenge_groups FROM anon;


-- ---------------------------------------------------------------------
-- 2. Privacy Hardening: Strict Single-User RLS Policy on group_members
-- ---------------------------------------------------------------------
-- Members may read only their OWN group_members row.
-- The group roster is available exclusively through get_group_leaderboard and get_group_overview,
-- ensuring that another member's project_id is never exposed to clients.
DROP POLICY IF EXISTS group_members_select ON public.group_members;
CREATE POLICY group_members_select ON public.group_members
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
  );


-- ---------------------------------------------------------------------
-- 3. Shared Finalize Helper: finalize_group_lifecycle
-- ---------------------------------------------------------------------
-- Consolidated scoring, ranking, milestone counting, project unlinking, and
-- status finalization reused across completion, close_group, and delete_user_data.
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

  -- 2. Idempotency guard: if already finalized into a terminal status, exit immediately
  IF v_group.status = 'closed' OR v_group.status = 'completed' THEN
    RETURN;
  END IF;

  -- 3. Compute time boundaries in group's designated timezone
  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  -- 4. Calculate effective end time for scoring:
  -- Completion: bounded by official challenge end instant
  -- Early closure (close_group or delete_user_data): bounded by LEAST(now(), challenge end instant)
  IF p_target_status = 'completed' THEN
    v_effective_end := v_end_instant;
  ELSE
    v_effective_end := LEAST(v_now, v_end_instant);
  END IF;

  -- 5. Snapshot standings for all active members:
  -- Milestone counts: count completed milestones regardless of share setting!
  -- The share_milestones setting only controls visibility at read time.
  WITH member_scores AS (
    SELECT 
      gm.id AS member_id,
      COUNT(DISTINCT (dl.created_at AT TIME ZONE v_group.timezone_name)::DATE) AS days_count,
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
      AND dl.created_at >= v_start_instant 
      AND (
        (p_target_status = 'completed' AND dl.created_at < v_effective_end)
        OR (p_target_status != 'completed' AND dl.created_at <= v_effective_end AND dl.created_at < v_end_instant)
      )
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

  -- 6. Apply terminal status update
  IF p_target_status = 'completed' THEN
    -- Award 'first_group_completed' achievement to qualifying members on legitimate completion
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
    -- Early closure (close_group or delete_user_data): revoke invite token and record closed_at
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
GRANT EXECUTE ON FUNCTION public.finalize_group_lifecycle(UUID, public.group_status) TO service_role;


-- ---------------------------------------------------------------------
-- 4. Lifecycle Synchronization: sync_group_lifecycle
-- ---------------------------------------------------------------------
-- Locks group row FOR UPDATE and re-checks status before finalizing.
-- Internal helper not exposed directly to client roles.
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

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  -- 3. Transition: upcoming -> active
  IF v_group.status = 'upcoming' AND v_now >= v_start_instant AND v_now < v_end_instant THEN
    UPDATE public.challenge_groups
    SET status = 'active',
        updated_at = v_now
    WHERE id = p_group_id;
    v_group.status := 'active';
  END IF;

  -- 4. Transition: upcoming/active -> completed
  IF (v_group.status = 'active' OR v_group.status = 'upcoming') AND v_now >= v_end_instant THEN
    PERFORM public.finalize_group_lifecycle(p_group_id, 'completed');
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_group_lifecycle(UUID) FROM PUBLIC, anon, authenticated;


-- ---------------------------------------------------------------------
-- 5. create_challenge_group: Enforces Start-Date and Duration Alignment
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

  -- Start-date rule: project.start_date = group.start_date and same duration, otherwise PROJECT_START_MISMATCH
  IF v_project.start_date != p_start_date OR v_project.duration_days != p_duration_days THEN
    RAISE EXCEPTION 'PROJECT_START_MISMATCH';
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
-- 6. join_challenge_group: Enforces Start-Date and Duration Alignment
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

  -- Start-date rule: project.start_date = group.start_date and same duration, otherwise PROJECT_START_MISMATCH
  IF v_project.start_date != v_group.start_date OR v_project.duration_days != v_group.duration_days THEN
    RAISE EXCEPTION 'PROJECT_START_MISMATCH';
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
-- 7. leave_group: Synchronizes Lifecycle First
-- ---------------------------------------------------------------------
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

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(p_group_id);

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NOT NULL AND v_group.owner_id = v_user_id THEN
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


-- ---------------------------------------------------------------------
-- 8. remove_group_member: Synchronizes Lifecycle First
-- ---------------------------------------------------------------------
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

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(p_group_id);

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


-- ---------------------------------------------------------------------
-- 9. transfer_group_owner: Synchronizes Lifecycle First
-- ---------------------------------------------------------------------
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

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(p_group_id);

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


-- ---------------------------------------------------------------------
-- 10. close_group: Reuses Shared Finalize Helper & Synchronizes First
-- ---------------------------------------------------------------------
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

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(p_group_id);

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

  -- Finalize scores, snapshot standings up to closed_at, unlink member projects, and close group
  PERFORM public.finalize_group_lifecycle(p_group_id, 'closed');

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.close_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_group(UUID) TO authenticated;


-- ---------------------------------------------------------------------
-- 11. rotate_group_invite: Synchronizes Lifecycle First
-- ---------------------------------------------------------------------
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

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(p_group_id);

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
-- 12. get_group_leaderboard: Counts Milestones Regardless of Sharing,
--     Hides at Read Time; Strips All Other Members' project_ids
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

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(p_group_id);

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Caller must be active member or owner (handles ownerless groups safely without NULL bypass)
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_user_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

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
        COUNT(DISTINCT (dl.created_at AT TIME ZONE v_group.timezone_name)::DATE) AS days_count,
        COUNT(DISTINCT m.id) FILTER (WHERE m.completed_at >= v_start_instant AND m.completed_at < v_end_instant) AS milestone_count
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


-- ---------------------------------------------------------------------
-- 13. get_group_overview: Synchronizes First & Protects Member Project IDs
-- ---------------------------------------------------------------------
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

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(p_group_id);

  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- Authorization: caller must be active member or owner (handles ownerless groups safely without NULL bypass)
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_caller_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- Verify caller membership row (returns only caller's own project_id)
  SELECT role, project_id, share_milestones, joined_at
  INTO v_member
  FROM public.group_members
  WHERE group_id = p_group_id
    AND user_id = v_caller_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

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


-- ---------------------------------------------------------------------
-- 14. list_my_groups: Synchronizes Active Memberships First
-- ---------------------------------------------------------------------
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

  -- Synchronize lifecycle for all active groups caller belongs to first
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


-- ---------------------------------------------------------------------
-- 15. preview_group_invite: Synchronizes Lifecycle First
-- ---------------------------------------------------------------------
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

  IF p_token IS NULL OR trim(p_token) = '' THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE invite_token_hash = v_token_hash;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;

  -- Synchronize group lifecycle first
  PERFORM public.sync_group_lifecycle(v_group.id);

  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE id = v_group.id;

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


-- ---------------------------------------------------------------------
-- 16. delete_user_data: Service-Role Only Account Deletion Guardian
-- ---------------------------------------------------------------------
-- If deleted user owns upcoming or active groups:
-- Finalizes and snapshots standings, closes the group, and unlinks other members' projects
-- using the shared helper before profile deletion.
CREATE OR REPLACE FUNCTION public.delete_user_data(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owned_group RECORD;
BEGIN
  -- Strict Administrative Role Guard
  IF COALESCE(auth.role(), '') != 'service_role' THEN
    RAISE EXCEPTION 'FORBIDDEN_SERVICE_ROLE_ONLY' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT_NULL_USER_ID' USING ERRCODE = '22004';
  END IF;

  -- 1. If deleted user owns upcoming or active groups:
  -- Finalize scores, snapshot standings, close group, and unlink all member projects
  FOR v_owned_group IN
    SELECT id FROM public.challenge_groups
    WHERE owner_id = p_user_id AND status IN ('upcoming', 'active')
    FOR UPDATE
  LOOP
    PERFORM public.finalize_group_lifecycle(v_owned_group.id, 'closed');
  END LOOP;

  -- 2. Clear project links across any remaining memberships for this user
  UPDATE public.group_members
  SET project_id = NULL,
      updated_at = now()
  WHERE user_id = p_user_id;

  -- 3. Delete profile record (cascades to user projects, logs, milestones, memberships, achievements)
  DELETE FROM public.profiles
  WHERE id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(UUID) TO service_role;
