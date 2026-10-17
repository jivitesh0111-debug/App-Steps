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
  v_my_groups JSONB;
  v_scores_before JSONB;
  v_scores_after JSONB;
  v_caught_exception BOOLEAN;
  v_item JSONB;
  v_proj_name TEXT;
BEGIN
  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'STARTING APP STEPS RLS & SECURITY VERIFICATION SUITE';
  RAISE NOTICE '=====================================================';

  ---------------------------------------------------------------------
  -- TEST SETUP: Provision Test Auth Users & Profiles (Admin)
  ---------------------------------------------------------------------
  RESET ROLE;

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES 
    (v_user_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'alice@test.local', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Alice Builder","timezone_name":"America/New_York"}'::jsonb, now(), now()),
    (v_user_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bob@test.local', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Bob Challenger","timezone_name":"America/New_York"}'::jsonb, now(), now()),
    (v_user_c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'charlie@test.local', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Charlie NonMember","timezone_name":"America/New_York"}'::jsonb, now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- Ensure profile data is accurate (using ON CONFLICT DO UPDATE in case handle_new_user trigger created initial row)
  INSERT INTO public.profiles (
    id, display_name, timezone_name, adult_attested_at,
    accepted_terms_version, accepted_terms_at,
    accepted_privacy_version, accepted_privacy_at
  ) VALUES 
    (v_user_a, 'Alice Builder', 'America/New_York', now(), '1.0', now(), '1.0', now()),
    (v_user_b, 'Bob Challenger', 'America/New_York', now(), '1.0', now(), '1.0', now()),
    (v_user_c, 'Charlie NonMember', 'America/New_York', now(), '1.0', now(), '1.0', now())
  ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    timezone_name = EXCLUDED.timezone_name,
    adult_attested_at = EXCLUDED.adult_attested_at,
    accepted_terms_version = EXCLUDED.accepted_terms_version,
    accepted_terms_at = EXCLUDED.accepted_terms_at,
    accepted_privacy_version = EXCLUDED.accepted_privacy_version,
    accepted_privacy_at = EXCLUDED.accepted_privacy_at,
    updated_at = now();

  RAISE NOTICE '[SETUP] Created 3 test auth users and profiles (Alice, Bob, Charlie).';

  ---------------------------------------------------------------------
  -- TEST 1: Cross-User Tenant Isolation (Projects, Logs, Milestones)
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 1] Testing Cross-User Tenant Isolation ---';

  -- Simulate User A authenticated session
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- User A creates a 15-day project
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status)
  VALUES (v_user_a, 'Alice React Native App', 'Building mobile client', 15, 'America/New_York', 'active')
  RETURNING id INTO v_proj_a;

  -- User A creates a daily log using save_daily_log RPC
  SELECT (public.save_daily_log(
    v_proj_a,
    (now() AT TIME ZONE 'America/New_York')::DATE,
    'Setup auth flows and navigation scaffolding',
    'None',
    'Build UI',
    120
  )->>'id')::UUID INTO v_log_a;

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
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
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
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT name INTO v_proj_name FROM public.projects WHERE id = v_proj_a;
  IF v_proj_name = 'Hacked Name' THEN RAISE EXCEPTION 'FAIL: User B was able to modify User A project!'; END IF;

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- User B attempts to read User A's private daily logs
  SELECT COUNT(*) INTO v_test_count FROM public.daily_logs WHERE id = v_log_a;
  IF v_test_count != 0 THEN RAISE EXCEPTION 'FAIL: User B can read User A daily log (RLS breach!)'; END IF;

  -- User B attempts to read User A's milestones
  SELECT COUNT(*) INTO v_test_count FROM public.milestones WHERE id = v_milestone_a;
  IF v_test_count != 0 THEN RAISE EXCEPTION 'FAIL: User B can read User A milestone (RLS breach!)'; END IF;

  RAISE NOTICE 'PASS [TEST 1]: Cross-User tenant isolation verified for projects, logs, and milestones.';

  ---------------------------------------------------------------------
  -- TEST 2: Adversarial - Direct Insert into daily_logs with Forged created_at is Denied
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 2] Adversarial: Direct Insert with Forged created_at Denied ---';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  v_caught_exception := FALSE;
  BEGIN
    INSERT INTO public.daily_logs (
      project_id,
      work_date,
      what_completed,
      created_at
    ) VALUES (
      v_proj_a,
      (now() AT TIME ZONE 'America/New_York')::DATE - 1,
      'Forged timestamp attempt to backfill created_at',
      '2021-01-01 00:00:00+00'::timestamptz
    );
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%FORGED_CREATED_AT_DENIED%' OR SQLSTATE IN ('22000', '42501') THEN
      v_caught_exception := TRUE;
    END IF;
  END;

  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Direct insert into daily_logs with forged created_at was NOT denied!';
  END IF;

  RAISE NOTICE 'PASS [TEST 2]: Direct insert into daily_logs with forged created_at is strictly denied.';

  ---------------------------------------------------------------------
  -- TEST 3: Challenge Group Creation & Non-Member Access Blocking
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 3] Testing Group Creation & Guessed ID Protection ---';

  -- User A creates an Upcoming challenge group
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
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
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_c::text, 'role', 'authenticated')::text, true);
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

  -- Charlie calls get_group_leaderboard(v_group_id) -> must throw NOT_GROUP_MEMBER or 42501
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: get_group_leaderboard did NOT reject non-member Charlie!';
  END IF;

  -- Charlie calls get_group_overview(v_group_id) -> must throw NOT_GROUP_MEMBER or 42501
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.get_group_overview(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: get_group_overview did NOT reject non-member Charlie!';
  END IF;

  RAISE NOTICE 'PASS [TEST 3]: Guessed ID protection verified; non-members receive 0 rows and RPC access rejection.';

  ---------------------------------------------------------------------
  -- TEST 4: Invite Verification & Group Joining Flow
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 4] Testing Invite Verification & Join Flow ---';

  -- User B previews invite with valid raw token
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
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

  RAISE NOTICE 'PASS [TEST 4]: Invite preview and group joining completed successfully.';

  ---------------------------------------------------------------------
  -- TEST 5: list_my_groups and get_group_overview Run Successfully
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 5] Testing list_my_groups and get_group_overview ---';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- 5a. Test list_my_groups for active member Alice
  v_my_groups := public.list_my_groups();
  IF jsonb_array_length(v_my_groups) < 1 THEN
    RAISE EXCEPTION 'FAIL: list_my_groups returned empty array for active member Alice!';
  END IF;

  IF (v_my_groups->0->>'group_id')::UUID != v_group_id THEN
    RAISE EXCEPTION 'FAIL: list_my_groups returned unexpected group_id';
  END IF;

  IF (v_my_groups->0->>'member_count')::INTEGER != 2 THEN
    RAISE EXCEPTION 'FAIL: list_my_groups member_count expected 2, got %', (v_my_groups->0->>'member_count');
  END IF;

  -- 5b. Test get_group_overview for active member Alice
  v_overview := public.get_group_overview(v_group_id);
  IF (v_overview->>'id')::UUID != v_group_id THEN
    RAISE EXCEPTION 'FAIL: get_group_overview returned mismatched group id';
  END IF;

  IF (v_overview->>'my_role') != 'owner' THEN
    RAISE EXCEPTION 'FAIL: get_group_overview returned unexpected my_role: %', (v_overview->>'my_role');
  END IF;

  IF (v_overview->>'owner_display_name') != 'Alice Builder' THEN
    RAISE EXCEPTION 'FAIL: get_group_overview failed to resolve owner_display_name';
  END IF;

  IF (v_overview->>'member_count')::INTEGER != 2 THEN
    RAISE EXCEPTION 'FAIL: get_group_overview member_count expected 2, got %', (v_overview->>'member_count');
  END IF;

  -- 5c. Test get_group_overview for active member Bob
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  v_overview := public.get_group_overview(v_group_id);
  IF (v_overview->>'my_role') != 'member' THEN
    RAISE EXCEPTION 'FAIL: Bob get_group_overview expected role member, got %', (v_overview->>'my_role');
  END IF;

  RAISE NOTICE 'PASS [TEST 5]: list_my_groups and get_group_overview executed successfully with valid payloads.';

  ---------------------------------------------------------------------
  -- TEST 6: Adversarial - Direct Update of left_at, role, project_id, and final_rank is Denied
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 6] Adversarial: Direct Update of Protected Membership Fields Denied ---';
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  -- 6a. Attempt direct update of role to 'owner'
  v_caught_exception := FALSE;
  BEGIN
    UPDATE public.group_members SET role = 'owner' WHERE user_id = v_user_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE IN ('42501', '42000') OR SQLERRM LIKE '%CANNOT_DIRECTLY_UPDATE_ROLE%' OR SQLERRM LIKE '%permission denied%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Direct update of role was NOT denied!';
  END IF;

  -- 6b. Attempt direct update of left_at
  v_caught_exception := FALSE;
  BEGIN
    UPDATE public.group_members SET left_at = now() WHERE user_id = v_user_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE IN ('42501', '42000') OR SQLERRM LIKE '%CANNOT_DIRECTLY_UPDATE_LEFT_AT%' OR SQLERRM LIKE '%permission denied%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Direct update of left_at was NOT denied!';
  END IF;

  -- 6c. Attempt direct update of project_id
  v_caught_exception := FALSE;
  BEGIN
    UPDATE public.group_members SET project_id = v_proj_a WHERE user_id = v_user_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE IN ('42501', '42000') OR SQLERRM LIKE '%CANNOT_DIRECTLY_UPDATE_PROJECT_ID%' OR SQLERRM LIKE '%permission denied%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Direct update of project_id was NOT denied!';
  END IF;

  -- 6d. Attempt direct update of final_rank
  v_caught_exception := FALSE;
  BEGIN
    UPDATE public.group_members SET final_rank = 1 WHERE user_id = v_user_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE IN ('42501', '42000') OR SQLERRM LIKE '%CANNOT_DIRECTLY_UPDATE_FINAL_RANK%' OR SQLERRM LIKE '%permission denied%' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Direct update of final_rank was NOT denied!';
  END IF;

  -- 6e. Legitimate update: Bob updates share_milestones (must succeed)
  UPDATE public.group_members SET share_milestones = true WHERE user_id = v_user_b AND group_id = v_group_id;
  SELECT share_milestones INTO v_caught_exception FROM public.group_members WHERE user_id = v_user_b AND group_id = v_group_id;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Legitimate update of share_milestones failed!';
  END IF;

  RAISE NOTICE 'PASS [TEST 6]: Direct updates to left_at, role, project_id, and final_rank are strictly denied while share_milestones remains editable.';

  ---------------------------------------------------------------------
  -- TEST 7: Invite Token Failure States & Rotation
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 7] Testing Invite Failure States & Rotation ---';

  -- Charlie attempts to preview with invalid token
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_c::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.preview_group_invite('bad_token_1234567890abcdef');
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%INVITE_INVALID%' OR SQLSTATE = '42501' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Invalid invite token was not rejected with INVITE_INVALID';
  END IF;

  -- User A (Owner) rotates invite token
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  v_item := public.rotate_group_invite(v_group_id);

  -- Old raw token should now fail
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_c::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.preview_group_invite(v_raw_token);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%INVITE_INVALID%' OR SQLSTATE = '42501' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Rotated old token was not invalidated!';
  END IF;

  RAISE NOTICE 'PASS [TEST 7]: Invite failure states and instant token revocation on rotation verified.';

  ---------------------------------------------------------------------
  -- TEST 8: Departed Member Access Revocation & Roster Privacy
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 8] Testing Departed Member Revocation & Roster Privacy ---';

  -- User B leaves the group
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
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

  -- User B calling get_group_leaderboard should be rejected with NOT_GROUP_MEMBER or 42501
  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501' THEN
      v_caught_exception := TRUE;
    END IF;
  END;
  IF NOT v_caught_exception THEN 
    RAISE EXCEPTION 'FAIL: Departed User B could still view leaderboard!'; 
  END IF;

  -- User A (Active member) views group_members: should NOT see User B's departed row
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  SELECT COUNT(*) INTO v_test_count 
  FROM public.group_members 
  WHERE group_id = v_group_id AND user_id = v_user_b;
  IF v_test_count != 0 THEN 
    RAISE EXCEPTION 'FAIL: Active member Alice can see departed User B row (Active Roster privacy breach!)'; 
  END IF;

  RAISE NOTICE 'PASS [TEST 8]: Departed member access revoked immediately and departed rows hidden from active members.';

  ---------------------------------------------------------------------
  -- TEST 9: Adversarial - Non-Members Cannot Read Ownerless Group Leaderboard
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 9] Adversarial: Non-Members Cannot Read Ownerless Group Leaderboard ---';

  -- Simulate an ownerless group as admin (owner account was deleted, owner_id set to NULL)
  RESET ROLE;
  UPDATE public.challenge_groups SET owner_id = NULL WHERE id = v_group_id;

  -- Charlie (non-member) tries to read the ownerless group's leaderboard
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_c::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  v_caught_exception := FALSE;
  BEGIN
    PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501' THEN
      v_caught_exception := TRUE;
    END IF;
  END;

  IF NOT v_caught_exception THEN
    RAISE EXCEPTION 'FAIL: Non-member Charlie was able to read an ownerless group leaderboard!';
  END IF;

  -- Restore Alice as owner (Admin)
  RESET ROLE;
  UPDATE public.challenge_groups SET owner_id = v_user_a WHERE id = v_group_id;
  RAISE NOTICE 'PASS [TEST 9]: Non-members strictly cannot read an ownerless group leaderboard.';

  ---------------------------------------------------------------------
  -- TEST 10: Idempotent Finalization
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 10] Idempotent Finalization ---';

  -- Admin setup: simulate end of challenge date
  RESET ROLE;
  UPDATE public.challenge_groups 
  SET start_date = CURRENT_DATE - 16, 
      end_date = CURRENT_DATE - 1, 
      status = 'active'
  WHERE id = v_group_id;

  -- Add in-window fixture logs as admin
  INSERT INTO public.daily_logs (
    project_id, work_date, what_completed, blockers, next_step, minutes_spent, created_at, updated_at
  ) VALUES (
    v_proj_a,
    CURRENT_DATE - 5,
    'Fixture daily log completed inside the 15-day challenge window',
    'None',
    'Keep momentum',
    60,
    (CURRENT_DATE - 5)::timestamp AT TIME ZONE 'America/New_York',
    (CURRENT_DATE - 5)::timestamp AT TIME ZONE 'America/New_York'
  );

  -- First finalization execution as admin
  PERFORM public.sync_group_lifecycle(v_group_id);

  -- Record snapshot scores
  SELECT jsonb_agg(jsonb_build_object('id', id, 'days', final_days_logged, 'rank', final_rank))
  INTO v_scores_before
  FROM public.group_members
  WHERE group_id = v_group_id AND left_at IS NULL;

  -- Second execution as admin simulating concurrent caller acquiring lock right after
  PERFORM public.sync_group_lifecycle(v_group_id);

  SELECT jsonb_agg(jsonb_build_object('id', id, 'days', final_days_logged, 'rank', final_rank))
  INTO v_scores_after
  FROM public.group_members
  WHERE group_id = v_group_id AND left_at IS NULL;

  IF v_scores_before IS DISTINCT FROM v_scores_after THEN
    RAISE EXCEPTION 'FAIL: Concurrent finalization corrupted or cleared snapshot scores!';
  END IF;

  RAISE NOTICE 'PASS [TEST 10]: Idempotent finalization preserves snapshot scores and ranks.';

  ---------------------------------------------------------------------
  -- TEST 11: Leaderboard Privacy & Data Minimization
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 11] Testing Leaderboard Data Minimization ---';

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

  v_leaderboard := public.get_group_leaderboard(v_group_id);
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

  RAISE NOTICE 'PASS [TEST 11]: Leaderboard data minimization strictly preserves user privacy.';

  ---------------------------------------------------------------------
  -- TEST 12: Direct Client Execution Denial on delete_user_data
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 12] Testing Direct Execution Denial on delete_user_data ---';

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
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

  RAISE NOTICE 'PASS [TEST 12]: delete_user_data strictly rejects non-service-role callers.';

  RESET ROLE;
  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'ALL 12 SECURITY, RLS & ADVERSARIAL TESTS PASSED!';
  RAISE NOTICE '=====================================================';
END $$;

-- Rollback transaction to ensure zero test pollution
ROLLBACK;
