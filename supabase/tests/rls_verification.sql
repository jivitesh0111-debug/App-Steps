-- supabase/tests/rls_verification.sql
-- Automated Security & RLS Verification Suite for App Steps
-- Can be executed via psql, Supabase SQL Editor, or pgTAP test runners.
-- All tests run within a transaction that rolls back at the conclusion, leaving no test data behind.

BEGIN;

DO $$
DECLARE
  v_user_a UUID := gen_random_uuid();
  v_user_b UUID := gen_random_uuid();
  v_user_c UUID := gen_random_uuid();
  
  v_proj_a UUID;
  v_proj_b UUID;
  v_log_a UUID;
  v_milestone_a UUID;
  
  v_group_res JSONB;
  v_group_id UUID;
  v_raw_token TEXT;
  
  v_test_count INTEGER;
  v_leaderboard JSONB;
  v_overview JSONB;
  v_caught_exception BOOLEAN;
  v_item JSONB;
BEGIN
  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'STARTING APP STEPS RLS & SECURITY VERIFICATION SUITE';
  RAISE NOTICE '=====================================================';

  ---------------------------------------------------------------------
  -- TEST SETUP: Provision Test Profiles
  ---------------------------------------------------------------------
  INSERT INTO public.profiles (
    id, display_name, timezone_name, adult_attested_at,
    accepted_terms_version, accepted_terms_at,
    accepted_privacy_version, accepted_privacy_at
  ) VALUES 
    (v_user_a, 'Alice Builder', 'America/New_York', now(), '1.0', now(), '1.0', now()),
    (v_user_b, 'Bob Challenger', 'America/New_York', now(), '1.0', now(), '1.0', now()),
    (v_user_c, 'Charlie NonMember', 'America/New_York', now(), '1.0', now(), '1.0', now());

  RAISE NOTICE '[SETUP] Created 3 test profiles (Alice, Bob, Charlie).';

  ---------------------------------------------------------------------
  -- TEST 1: Cross-User Tenant Isolation (Projects, Logs, Milestones)
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 1] Testing Cross-User Tenant Isolation ---';

  -- Simulate User A authenticated session
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- User A creates a 15-day project
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status)
  VALUES (v_user_a, 'Alice React Native App', 'Building mobile client', 15, 'America/New_York', 'active')
  RETURNING id INTO v_proj_a;

  -- User A creates a daily log
  INSERT INTO public.daily_logs (project_id, work_date, what_completed, blockers, next_step, minutes_spent)
  VALUES (v_proj_a, (now() AT TIME ZONE 'America/New_York')::DATE, 'Setup auth flows and navigation scaffolding', 'None', 'Build UI', 120)
  RETURNING id INTO v_log_a;

  -- User A creates a milestone
  INSERT INTO public.milestones (project_id, title, description, due_date)
  VALUES (v_proj_a, 'Auth Flow Complete', 'Sign up, sign in, verify email working', (now() AT TIME ZONE 'America/New_York')::DATE + 3)
  RETURNING id INTO v_milestone_a;

  -- Verify User A sees their own records
  SELECT COUNT(*) INTO v_test_count FROM public.projects WHERE id = v_proj_a;
  IF v_test_count != 1 THEN RAISE EXCEPTION 'FAIL: User A cannot see own project'; END IF;

  SELECT COUNT(*) INTO v_test_count FROM public.daily_logs WHERE id = v_log_a;
  IF v_test_count != 1 THEN RAISE EXCEPTION 'FAIL: User A cannot see own daily log'; END IF;

  SELECT COUNT(*) INTO v_test_count FROM public.milestones WHERE id = v_milestone_a;
  IF v_test_count != 1 THEN RAISE EXCEPTION 'FAIL: User A cannot see own milestone'; END IF;

  -- Switch context to User B (Bob)
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- User B creates own project
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status)
  VALUES (v_user_b, 'Bob Rust Backend', 'High performance API', 15, 'America/New_York', 'active')
  RETURNING id INTO v_proj_b;

  -- User B attempts to read User A's project
  SELECT COUNT(*) INTO v_test_count FROM public.projects WHERE id = v_proj_a;
  IF v_test_count != 0 THEN RAISE EXCEPTION 'FAIL: User B can read User A project (RLS breach!)'; END IF;

  -- User B attempts to update User A's project
  UPDATE public.projects SET name = 'Hacked Name' WHERE id = v_proj_a;
  -- Verify project was NOT updated
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  SELECT name INTO v_item FROM public.projects WHERE id = v_proj_a;
  IF (v_item#>>'{}') = 'Hacked Name' THEN RAISE EXCEPTION 'FAIL: User B was able to modify User A project!'; END IF;
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  -- User B attempts to read User A's private daily logs
  SELECT COUNT(*) INTO v_test_count FROM public.daily_logs WHERE id = v_log_a;
  IF v_test_count != 0 THEN RAISE EXCEPTION 'FAIL: User B can read User A daily log (RLS breach!)'; END IF;

  -- User B attempts to read User A's milestones
  SELECT COUNT(*) INTO v_test_count FROM public.milestones WHERE id = v_milestone_a;
  IF v_test_count != 0 THEN RAISE EXCEPTION 'FAIL: User B can read User A milestone (RLS breach!)'; END IF;

  RAISE NOTICE 'PASS [TEST 1]: Cross-User tenant isolation verified for projects, logs, and milestones.';

  ---------------------------------------------------------------------
  -- TEST 2: Challenge Group Creation & Non-Member Access Blocking
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 2] Testing Group Creation & Guessed ID Protection ---';

  -- User A creates an Upcoming challenge group
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  v_group_res := public.create_challenge_group(
    'October Builders Sprint',
    '15 days of focused mobile app building',
    15,
    CURRENT_DATE + 2,
    'America/New_York',
    v_proj_a
  );

  v_group_id := (v_group_res->>'group_id')::UUID;
  v_raw_token := v_group_res->>'invite_token';

  -- Verify User A is active member and owner
  SELECT COUNT(*) INTO v_test_count 
  FROM public.group_members 
  WHERE group_id = v_group_id AND user_id = v_user_a AND role = 'owner' AND left_at IS NULL;
  IF v_test_count != 1 THEN RAISE EXCEPTION 'FAIL: Owner membership not established on group create'; END IF;

  -- Switch context to User C (Charlie - Non-Member)
  PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- Charlie queries challenge_groups using guessed v_group_id
  SELECT COUNT(*) INTO v_test_count FROM public.challenge_groups WHERE id = v_group_id;
  IF v_test_count != 0 THEN 
    RAISE EXCEPTION 'FAIL: Non-member Charlie can discover challenge group via guessed ID!'; 
  END IF;

  -- Charlie queries group_members for this group
  SELECT COUNT(*) INTO v_test_count FROM public.group_members WHERE group_id = v_group_id;
  IF v_test_count != 0 THEN 
    RAISE EXCEPTION 'FAIL: Non-member Charlie can query group roster!'; 
  END IF;

  -- Charlie calls get_group_leaderboard(v_group_id) -> must throw NOT_GROUP_MEMBER
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%NOT_GROUP_MEMBER%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: get_group_leaderboard did NOT reject non-member Charlie!';
  END IF;

  -- Charlie calls get_group_overview(v_group_id) -> must throw NOT_GROUP_MEMBER
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.get_group_overview(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%NOT_GROUP_MEMBER%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: get_group_overview did NOT reject non-member Charlie!';
  END IF;

  RAISE NOTICE 'PASS [TEST 2]: Guessed ID protection verified; non-members receive 0 rows and RPC access rejection.';

  ---------------------------------------------------------------------
  -- TEST 3: Invite Verification & Joining Flow
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 3] Testing Invite Verification & Join Flow ---';

  -- User B previews invite with valid raw token
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  v_item := public.preview_group_invite(v_raw_token);
  IF (v_item->>'group_id')::UUID != v_group_id THEN
    RAISE EXCEPTION 'FAIL: Preview invite returned mismatched group_id';
  END IF;

  -- User B joins group with their matching 15-day project
  PERFORM public.join_challenge_group(v_raw_token, v_proj_b);

  -- Verify User B is now active member
  SELECT COUNT(*) INTO v_test_count 
  FROM public.group_members 
  WHERE group_id = v_group_id AND user_id = v_user_b AND left_at IS NULL;
  IF v_test_count != 1 THEN RAISE EXCEPTION 'FAIL: User B failed to join group'; END IF;

  -- Verify active member count is 2
  v_overview := public.get_group_overview(v_group_id);
  IF (v_overview->>'member_count')::INTEGER != 2 THEN
    RAISE EXCEPTION 'FAIL: Expected member_count 2, got %', (v_overview->>'member_count');
  END IF;

  RAISE NOTICE 'PASS [TEST 3]: Invite preview and group joining completed successfully.';

  ---------------------------------------------------------------------
  -- TEST 4: Invite Token Failure States
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 4] Testing Invite Failure States ---';

  -- Charlie attempts to preview with invalid token
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.preview_group_invite('bad_token_1234567890abcdef');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%INVITE_INVALID%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Invalid invite token was not rejected with INVITE_INVALID';
  END IF;

  -- User A (Owner) rotates invite token
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  v_item := public.rotate_group_invite(v_group_id);

  -- Old raw token should now fail
  PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.preview_group_invite(v_raw_token);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%INVITE_INVALID%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Rotated old token was not invalidated!';
  END IF;

  RAISE NOTICE 'PASS [TEST 4]: Invite failure states and instant token revocation on rotation verified.';

  ---------------------------------------------------------------------
  -- TEST 5: Departed Member Access Revocation & Roster Privacy
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 5] Testing Departed Member Revocation & Roster Privacy ---';

  -- User B leaves the group
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM public.leave_group(v_group_id);

  -- Verify User B's membership row has left_at set and project unlinked
  SELECT COUNT(*) INTO v_test_count 
  FROM public.group_members 
  WHERE group_id = v_group_id AND user_id = v_user_b AND left_at IS NOT NULL AND project_id IS NULL;
  IF v_test_count != 1 THEN RAISE EXCEPTION 'FAIL: User B left_at not recorded or project not unlinked'; END IF;

  -- User B should immediately lose group access via challenge_groups RLS
  SELECT COUNT(*) INTO v_test_count FROM public.challenge_groups WHERE id = v_group_id;
  IF v_test_count != 0 THEN 
    RAISE EXCEPTION 'FAIL: Departed User B can still SELECT challenge_groups!'; 
  END IF;

  -- User B calling get_group_leaderboard should be rejected with NOT_GROUP_MEMBER
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%NOT_GROUP_MEMBER%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN 
    RAISE EXCEPTION 'FAIL: Departed User B could still view leaderboard!'; 
  END IF;

  -- User A (Active member) views group_members: should NOT see User B's departed row
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT COUNT(*) INTO v_test_count 
  FROM public.group_members 
  WHERE group_id = v_group_id AND user_id = v_user_b;
  IF v_test_count != 0 THEN 
    RAISE EXCEPTION 'FAIL: Active member Alice can see departed User B row (Active Roster privacy breach!)'; 
  END IF;

  RAISE NOTICE 'PASS [TEST 5]: Departed member access revoked immediately and departed rows hidden from active members.';

  ---------------------------------------------------------------------
  -- TEST 6: Leaderboard Privacy & Data Minimization
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 6] Testing Leaderboard Data Minimization ---';

  -- User A fetches leaderboard
  v_leaderboard := public.get_group_leaderboard(v_group_id);

  -- Verify only active members are in the array (User A only, length 1)
  IF jsonb_array_length(v_leaderboard) != 1 THEN
    RAISE EXCEPTION 'FAIL: Expected 1 active member on leaderboard, got %', jsonb_array_length(v_leaderboard);
  END IF;

  v_item := v_leaderboard->0;

  -- Verify safe keys only: user_id, display_name, role, days_logged, rank, share_milestones, milestones_completed
  IF v_item ? 'what_completed' OR v_item ? 'blockers' OR v_item ? 'next_step' OR v_item ? 'minutes_spent' THEN
    RAISE EXCEPTION 'FAIL: Private daily log fields exposed in leaderboard payload!';
  END IF;

  IF v_item ? 'email' OR v_item ? 'raw_user_meta_data' THEN
    RAISE EXCEPTION 'FAIL: Private user auth fields exposed in leaderboard payload!';
  END IF;

  -- Since User A share_milestones is false, milestones_completed must be NULL
  IF v_item->>'milestones_completed' IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: milestones_completed should be NULL when share_milestones is false';
  END IF;

  RAISE NOTICE 'PASS [TEST 6]: Leaderboard data minimization strictly preserves user privacy.';

  ---------------------------------------------------------------------
  -- TEST 7: Direct Client Execution Denial on delete_user_data
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 7] Testing Direct Execution Denial on delete_user_data ---';

  -- Simulate ordinary authenticated user calling delete_user_data directly
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.delete_user_data(v_user_b);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%FORBIDDEN_SERVICE_ROLE_ONLY%' OR SQLSTATE = '42501' THEN
      v_caught_exception := TRUE;
    END IF;
  END;

  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Ordinary authenticated user was able to execute delete_user_data!';
  END IF;

  RAISE NOTICE 'PASS [TEST 7]: delete_user_data strictly rejects non-service-role callers.';

  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'ALL 7 SECURITY & RLS VERIFICATION TESTS PASSED!';
  RAISE NOTICE '=====================================================';
END $$;

-- Rollback transaction to ensure zero test pollution
ROLLBACK;
