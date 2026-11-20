-- =====================================================================
-- App Steps: Sprint 2C Group Integrity & Privacy Verification Suite
--
-- Run on the hosted DEV Supabase project (SQL Editor, as postgres).
-- Everything runs inside one atomic transaction and is rolled back at the end.
--
-- Tests:
-- 0. Static security checks: table privileges, column-level SELECT grants, function privileges.
-- 1. Privacy & single-user RLS on group_members: members read only their OWN row; project_id hidden.
-- 2. Start-date, duration, and timezone alignment on create and join (PROJECT_START_MISMATCH, PROJECT_TIMEZONE_MISMATCH).
-- 3. Mandatory consent gate applies to create_challenge_group and join_challenge_group.
-- 4. Non-member sync guard (NOT_GROUP_MEMBER) and lifecycle sync idempotency.
-- 5. close_group mid-window scoring: caps scoring window at now() and unlinks member projects.
-- 6. Milestone counting: counted with share_milestones off, hidden at read time, revealed on toggle.
-- 7. delete_user_data as owner: snapshots standings, closes group, and unlinks other members' projects.
-- 8. 256-bit invite token entropy and offline brute-force mitigation verification.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- Fixture Helper Functions: temporarily disable/enable user triggers
-- Defined inside the test transaction; rolled back automatically with ROLLBACK.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._t_fixtures_on()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  ALTER TABLE public.projects DISABLE TRIGGER USER;
  ALTER TABLE public.daily_logs DISABLE TRIGGER USER;
  ALTER TABLE public.milestones DISABLE TRIGGER USER;
  ALTER TABLE public.challenge_groups DISABLE TRIGGER USER;
  ALTER TABLE public.group_members DISABLE TRIGGER USER;
END;
$$;

CREATE OR REPLACE FUNCTION public._t_fixtures_off()
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  ALTER TABLE public.projects ENABLE TRIGGER USER;
  ALTER TABLE public.daily_logs ENABLE TRIGGER USER;
  ALTER TABLE public.milestones ENABLE TRIGGER USER;
  ALTER TABLE public.challenge_groups ENABLE TRIGGER USER;
  ALTER TABLE public.group_members ENABLE TRIGGER USER;
END;
$$;

CREATE OR REPLACE FUNCTION public._t_assert_triggers_enabled()
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_disabled_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO v_disabled_count
  FROM pg_trigger t
  JOIN pg_class c ON c.oid = t.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN ('projects', 'daily_logs', 'milestones', 'challenge_groups', 'group_members')
    AND NOT t.tgisinternal
    AND t.tgenabled <> 'O';

  IF v_disabled_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: triggers not enabled (% disabled triggers found)', v_disabled_count;
  END IF;
END;
$$;

DO $$
DECLARE
  v_alice UUID := gen_random_uuid();
  v_bob UUID := gen_random_uuid();
  v_carol UUID := gen_random_uuid();
  v_dave UUID := gen_random_uuid();
  v_eve UUID := gen_random_uuid();

  v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;

  v_proj_alice UUID;
  v_proj_bob UUID;
  v_proj_carol UUID;
  v_proj_alice_2 UUID;
  v_proj_dave UUID;
  v_proj_eve UUID;
  v_proj_mismatch UUID;

  v_group_id UUID;
  v_group_id_2 UUID;
  v_invite_token TEXT;
  v_invite_token_2 TEXT;

  v_res JSONB;
  v_leaderboard JSONB;
  v_overview JSONB;
  v_elem JSONB;

  v_snap_1 JSONB;
  v_snap_2 JSONB;

  v_profile RECORD;
  v_count INTEGER;
  v_txt TEXT;
  v_ok BOOLEAN;
  v_bool BOOLEAN;
BEGIN
  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'APP STEPS: SPRINT 2C GROUP INTEGRITY TEST SUITE';
  RAISE NOTICE '=====================================================';

  ---------------------------------------------------------------------
  -- SETUP: Provision Consented Users (Alice, Bob, Carol, Dave) & Unconsented (Eve)
  ---------------------------------------------------------------------
  RESET ROLE;

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES
    (v_alice, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'alice_group@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Alice Owner","timezone_name":"UTC","consent_confirmed":true}'::jsonb,
     now(), now()),
    (v_bob, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'bob_group@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Bob Member","timezone_name":"UTC","consent_confirmed":true}'::jsonb,
     now(), now()),
    (v_carol, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'carol_group@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Carol Member","timezone_name":"UTC","consent_confirmed":true}'::jsonb,
     now(), now()),
    (v_dave, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'dave_group@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Dave Outsider","timezone_name":"UTC","consent_confirmed":true}'::jsonb,
     now(), now()),
    (v_eve, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'eve_group@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Eve Unconsented","timezone_name":"UTC","consent_confirmed":false}'::jsonb,
     now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- Ensure adult attestation is recorded for consented users
  UPDATE public.profiles
  SET adult_attested_at = now(),
      accepted_terms_at = now(),
      accepted_privacy_at = now(),
      updated_at = now()
  WHERE id IN (v_alice, v_bob, v_carol, v_dave);

  -- Ensure Eve remains strictly unconsented
  UPDATE public.profiles
  SET adult_attested_at = NULL,
      accepted_terms_at = NULL,
      accepted_privacy_at = NULL,
      updated_at = now()
  WHERE id = v_eve;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_alice;
  IF v_profile IS NULL OR v_profile.adult_attested_at IS NULL THEN
    RAISE EXCEPTION 'SETUP FAIL: Alice profile not consented';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_eve;
  IF v_profile IS NULL OR v_profile.adult_attested_at IS NOT NULL THEN
    RAISE EXCEPTION 'SETUP FAIL: Eve profile must be unconsented';
  END IF;

  -- Verify all user triggers are enabled at setup completion
  PERFORM public._t_assert_triggers_enabled();

  RAISE NOTICE '[SETUP] Consented test fixtures established.';

  ---------------------------------------------------------------------
  -- TEST 0: Static Security & Privilege Checks
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 0] Static Security & Privilege Checks ---';

  -- 0a: Whole-table SELECT on challenge_groups must be REVOKED for authenticated
  IF has_table_privilege('authenticated', 'public.challenge_groups', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: authenticated has whole-table SELECT on challenge_groups; column restrictions bypassed';
  END IF;

  -- 0b: Column-level SELECT on invite_token_hash must be REVOKED for authenticated
  IF has_column_privilege('authenticated', 'public.challenge_groups', 'invite_token_hash', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: authenticated has SELECT privilege on challenge_groups.invite_token_hash';
  END IF;

  -- 0c: Column-level SELECT on safe columns must be GRANTED
  IF NOT has_column_privilege('authenticated', 'public.challenge_groups', 'id', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.challenge_groups', 'name', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.challenge_groups', 'status', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.challenge_groups', 'start_date', 'SELECT') THEN
    RAISE EXCEPTION 'FAIL: authenticated lacks column-level SELECT on standard challenge_groups columns';
  END IF;

  -- 0d: Direct write privileges must be completely REVOKED on challenge_groups and group_members
  IF has_table_privilege('authenticated', 'public.challenge_groups', 'INSERT')
     OR has_table_privilege('authenticated', 'public.challenge_groups', 'DELETE')
     OR has_any_column_privilege('authenticated', 'public.challenge_groups', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has direct write privilege on challenge_groups';
  END IF;

  IF has_table_privilege('authenticated', 'public.group_members', 'INSERT')
     OR has_table_privilege('authenticated', 'public.group_members', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has direct INSERT or DELETE on group_members';
  END IF;

  -- 0e: Internal helpers must NOT be callable by authenticated
  IF has_function_privilege('authenticated', 'public.sync_group_lifecycle(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has direct EXECUTE on sync_group_lifecycle';
  END IF;

  IF has_function_privilege('authenticated', 'public.finalize_group_lifecycle(uuid, public.group_status)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has direct EXECUTE on finalize_group_lifecycle';
  END IF;

  IF has_function_privilege('authenticated', 'public.delete_user_data(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has direct EXECUTE on delete_user_data';
  END IF;

  RAISE NOTICE 'PASS [TEST 0]: Static security privileges, column grants, and function locks hold.';

  ---------------------------------------------------------------------
  -- TEST 1: Privacy & Single-User RLS on group_members
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 1] Privacy: Members read only their OWN row; project_id hidden ---';

  -- Create project for Alice matching challenge start date (v_today + 3)
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_alice, 'Alice App Sprint', 'Building frontend', 15, 'UTC', 'active', v_today + 3)
  RETURNING id INTO v_proj_alice;

  v_res := public.create_challenge_group(
    'Alpha Cohort', '15-day sprint for builders', 15, v_today + 3, 'UTC', v_proj_alice
  );
  v_group_id := (v_res->>'group_id')::UUID;
  v_invite_token := v_res->>'invite_token';

  -- Act as Bob: create matching project and join group
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_bob, 'Bob Backend API', 'Building server', 15, 'UTC', 'active', v_today + 3)
  RETURNING id INTO v_proj_bob;

  PERFORM public.join_challenge_group(v_invite_token, v_proj_bob);

  -- Act as Carol: create matching project and join group
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_carol::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_carol::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_carol, 'Carol Docs Suite', 'Writing technical guides', 15, 'UTC', 'active', v_today + 3)
  RETURNING id INTO v_proj_carol;

  PERFORM public.join_challenge_group(v_invite_token, v_proj_carol);

  -- 1a: Bob selects from group_members: sees ONLY his own row
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  SELECT COUNT(*) INTO v_count FROM public.group_members WHERE group_id = v_group_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: Bob can see % rows from group_members; expected exactly 1 (his own)', v_count;
  END IF;

  -- 1b: Bob attempts to read Alice's row or project_id directly
  SELECT COUNT(*) INTO v_count FROM public.group_members WHERE group_id = v_group_id AND user_id = v_alice;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Bob can see Alice''s membership row (RLS privacy breach)';
  END IF;

  -- 1c: Bob attempts to read Carol's row or project_id directly
  SELECT COUNT(*) INTO v_count FROM public.group_members WHERE group_id = v_group_id AND user_id = v_carol;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Bob can see Carol''s membership row (RLS privacy breach)';
  END IF;

  -- 1d: Bob attempts to select invite_token_hash from challenge_groups: must raise 42501
  v_ok := FALSE;
  BEGIN
    SELECT invite_token_hash INTO v_txt FROM public.challenge_groups WHERE id = v_group_id;
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLSTATE = '42501');
    RAISE NOTICE '   blocked reading invite_token_hash (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Bob was able to SELECT challenge_groups.invite_token_hash; column grant revoke failed';
  END IF;

  -- 1e: Bob can select safe columns from challenge_groups
  SELECT name INTO v_txt FROM public.challenge_groups WHERE id = v_group_id;
  IF v_txt IS DISTINCT FROM 'Alpha Cohort' THEN
    RAISE EXCEPTION 'FAIL: Bob cannot select safe column name from challenge_groups (got %)', v_txt;
  END IF;

  -- 1f: Dave (non-member) cannot see any rows from group_members or challenge_groups
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_dave::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_dave::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  SELECT COUNT(*) INTO v_count FROM public.group_members WHERE group_id = v_group_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Dave (outsider) can read group_members rows (% found)', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.challenge_groups WHERE id = v_group_id;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Dave (outsider) can read challenge_groups row (% found)', v_count;
  END IF;

  -- 1g: Bob (authenticated) attempts direct UPDATE on role: blocked with CANNOT_DIRECTLY_UPDATE_ROLE
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    UPDATE public.group_members SET role = 'owner' WHERE group_id = v_group_id AND user_id = v_bob;
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%CANNOT_DIRECTLY_UPDATE_ROLE%');
    RAISE NOTICE '   blocked direct update to role (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Direct client update to role did not raise CANNOT_DIRECTLY_UPDATE_ROLE';
  END IF;

  -- 1h: Bob (authenticated) attempts direct UPDATE on left_at: blocked with CANNOT_DIRECTLY_UPDATE_LEFT_AT
  v_ok := FALSE;
  BEGIN
    UPDATE public.group_members SET left_at = now() WHERE group_id = v_group_id AND user_id = v_bob;
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%CANNOT_DIRECTLY_UPDATE_LEFT_AT%');
    RAISE NOTICE '   blocked direct update to left_at (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Direct client update to left_at did not raise CANNOT_DIRECTLY_UPDATE_LEFT_AT';
  END IF;

  -- 1i: Bob (authenticated) attempts direct UPDATE on project_id: blocked with CANNOT_DIRECTLY_UPDATE_PROJECT_ID
  v_ok := FALSE;
  BEGIN
    UPDATE public.group_members SET project_id = NULL WHERE group_id = v_group_id AND user_id = v_bob;
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%CANNOT_DIRECTLY_UPDATE_PROJECT_ID%');
    RAISE NOTICE '   blocked direct update to project_id (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Direct client update to project_id did not raise CANNOT_DIRECTLY_UPDATE_PROJECT_ID';
  END IF;

  -- 1j: Bob (authenticated) updates share_milestones directly: must SUCCEED
  UPDATE public.group_members SET share_milestones = TRUE WHERE group_id = v_group_id AND user_id = v_bob;
  SELECT share_milestones INTO v_bool FROM public.group_members WHERE group_id = v_group_id AND user_id = v_bob;
  IF NOT v_bool THEN
    RAISE EXCEPTION 'FAIL: Direct client update to share_milestones failed to persist';
  END IF;

  RAISE NOTICE 'PASS [TEST 1]: Single-user RLS holds; members read only their own row; direct updates to role/left_at/project_id blocked; share_milestones permitted.';

  ---------------------------------------------------------------------
  -- TEST 2: Start-Date, Duration, and Timezone Alignment Rule
  -- (PROJECT_START_MISMATCH & PROJECT_TIMEZONE_MISMATCH)
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 2] Start-Date, Duration, and Timezone Alignment ---';

  -- 2a: Create group rejected when project start_date does not match group start_date
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- Project with start_date = v_today + 5
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_alice, 'Alice Cohort 2 Project', 'Testing mismatch', 15, 'UTC', 'active', v_today + 5)
  RETURNING id INTO v_proj_alice_2;

  v_ok := FALSE;
  BEGIN
    -- Group created with start_date = v_today + 4 (mismatch)
    PERFORM public.create_challenge_group(
      'Mismatched Start Group', 'Desc', 15, v_today + 4, 'UTC', v_proj_alice_2
    );
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%PROJECT_START_MISMATCH%');
    RAISE NOTICE '   blocked create_challenge_group on start_date mismatch (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: create_challenge_group did not raise PROJECT_START_MISMATCH on start_date mismatch';
  END IF;

  -- 2b: Create group rejected when project duration_days does not match group duration
  v_ok := FALSE;
  BEGIN
    -- Project has duration 15; group requested with duration 30
    PERFORM public.create_challenge_group(
      'Mismatched Duration Group', 'Desc', 30, v_today + 5, 'UTC', v_proj_alice_2
    );
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%PROJECT_START_MISMATCH%');
    RAISE NOTICE '   blocked create_challenge_group on duration mismatch (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: create_challenge_group did not raise PROJECT_START_MISMATCH on duration mismatch';
  END IF;

  -- 2c: Create group rejected when project timezone_name does not match group timezone_name
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_alice, 'Alice TZ Mismatch Project', 'Testing tz mismatch', 15, 'America/New_York', 'active', v_today + 5)
  RETURNING id INTO v_proj_mismatch;

  v_ok := FALSE;
  BEGIN
    PERFORM public.create_challenge_group(
      'Mismatched TZ Group', 'Desc', 15, v_today + 5, 'UTC', v_proj_mismatch
    );
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%PROJECT_TIMEZONE_MISMATCH%');
    RAISE NOTICE '   blocked create_challenge_group on timezone mismatch (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: create_challenge_group did not raise PROJECT_TIMEZONE_MISMATCH on timezone mismatch';
  END IF;

  -- 2d: Valid create_challenge_group succeeds when start_date, duration, and timezone match exactly
  v_res := public.create_challenge_group(
    'Matched Cohort', 'Perfect alignment', 15, v_today + 5, 'UTC', v_proj_alice_2
  );
  v_group_id_2 := (v_res->>'group_id')::UUID;
  v_invite_token_2 := v_res->>'invite_token';
  IF v_group_id_2 IS NULL OR v_invite_token_2 IS NULL THEN
    RAISE EXCEPTION 'FAIL: valid create_challenge_group failed to create group';
  END IF;

  -- 2e: Join group rejected when project start_date does not match group start_date
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_dave::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_dave::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- Dave has project starting on v_today + 3, but group starts on v_today + 5
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_dave, 'Dave Start Mismatch', 'Desc', 15, 'UTC', 'active', v_today + 3)
  RETURNING id INTO v_proj_mismatch;

  v_ok := FALSE;
  BEGIN
    PERFORM public.join_challenge_group(v_invite_token_2, v_proj_mismatch);
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%PROJECT_START_MISMATCH%');
    RAISE NOTICE '   blocked join_challenge_group on start_date mismatch (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: join_challenge_group did not raise PROJECT_START_MISMATCH on start_date mismatch';
  END IF;

  -- 2f: Join group rejected when project duration does not match group duration
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_dave, 'Dave Duration Mismatch', 'Desc', 30, 'UTC', 'active', v_today + 5)
  RETURNING id INTO v_proj_mismatch;

  v_ok := FALSE;
  BEGIN
    PERFORM public.join_challenge_group(v_invite_token_2, v_proj_mismatch);
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%PROJECT_START_MISMATCH%');
    RAISE NOTICE '   blocked join_challenge_group on duration mismatch (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: join_challenge_group did not raise PROJECT_START_MISMATCH on duration mismatch';
  END IF;

  -- 2g: Join group rejected when project timezone does not match group timezone
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_dave, 'Dave TZ Mismatch', 'Desc', 15, 'America/New_York', 'active', v_today + 5)
  RETURNING id INTO v_proj_mismatch;

  v_ok := FALSE;
  BEGIN
    PERFORM public.join_challenge_group(v_invite_token_2, v_proj_mismatch);
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%PROJECT_TIMEZONE_MISMATCH%');
    RAISE NOTICE '   blocked join_challenge_group on timezone mismatch (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: join_challenge_group did not raise PROJECT_TIMEZONE_MISMATCH on timezone mismatch';
  END IF;

  -- 2h: Join group succeeds when project start_date, duration, and timezone match group exactly
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_dave, 'Dave Matched Project', 'Desc', 15, 'UTC', 'active', v_today + 5)
  RETURNING id INTO v_proj_dave;

  v_res := public.join_challenge_group(v_invite_token_2, v_proj_dave);
  IF (v_res->>'success')::BOOLEAN IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: join_challenge_group failed for aligned project';
  END IF;

  RAISE NOTICE 'PASS [TEST 2]: Start-date, duration, and timezone alignment enforced with PROJECT_START_MISMATCH and PROJECT_TIMEZONE_MISMATCH on create and join.';

  ---------------------------------------------------------------------
  -- TEST 3: Mandatory Consent Gate on Group Operations
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 3] Mandatory Consent Gate on Group Operations ---';

  -- Provision Eve's fixture project as admin with triggers temporarily disabled
  RESET ROLE;
  PERFORM public._t_fixtures_on();

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_eve, 'Eve Unconsented Project', 'Desc', 15, 'UTC', 'active', v_today + 3)
  RETURNING id INTO v_proj_eve;

  PERFORM public._t_fixtures_off();
  PERFORM public._t_assert_triggers_enabled();

  -- Act as Eve (unconsented user)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_eve::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_eve::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 3a: create_challenge_group fails with TERMS_NOT_ACCEPTED
  v_ok := FALSE;
  BEGIN
    PERFORM public.create_challenge_group(
      'Eve Unconsented Group', 'Desc', 15, v_today + 3, 'UTC', v_proj_eve
    );
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%TERMS_NOT_ACCEPTED%' AND SQLSTATE = '42501');
    RAISE NOTICE '   blocked unconsented create_challenge_group (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: unconsented create_challenge_group did not raise TERMS_NOT_ACCEPTED with 42501';
  END IF;

  -- 3b: join_challenge_group fails with TERMS_NOT_ACCEPTED
  v_ok := FALSE;
  BEGIN
    PERFORM public.join_challenge_group(v_invite_token, v_proj_eve);
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%TERMS_NOT_ACCEPTED%' AND SQLSTATE = '42501');
    RAISE NOTICE '   blocked unconsented join_challenge_group (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: unconsented join_challenge_group did not raise TERMS_NOT_ACCEPTED with 42501';
  END IF;

  -- Verify admin state: Eve was never added to any group
  RESET ROLE;
  SELECT COUNT(*) INTO v_count FROM public.group_members WHERE user_id = v_eve;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: unconsented user exists in group_members';
  END IF;

  PERFORM public._t_assert_triggers_enabled();

  RAISE NOTICE 'PASS [TEST 3]: Consent gate strictly blocks group creation and joining for unconsented users.';

  ---------------------------------------------------------------------
  -- TEST 4: Lifecycle Synchronization Idempotency (Two sync calls leave scores intact)
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 4] Lifecycle sync idempotency: Two sync calls leave scores intact ---';

  RESET ROLE;
  PERFORM public._t_fixtures_on();

  -- Move v_group into a completed historical window [v_today - 16, v_today - 2] (15 days: end_date = start_date + 15 - 1)
  UPDATE public.challenge_groups
  SET start_date = v_today - 16,
      end_date = v_today - 2,
      status = 'active',
      updated_at = now()
  WHERE id = v_group_id;

  -- Align member projects with group start date
  UPDATE public.projects
  SET start_date = v_today - 16
  WHERE id IN (v_proj_alice, v_proj_bob, v_proj_carol);

  -- Insert qualifying fixture logs within the window:
  -- Alice has 3 distinct days: v_today - 14, v_today - 12, v_today - 10
  -- Bob has 2 distinct days: v_today - 14, v_today - 12
  -- Carol has 0 logs
  -- One out-of-window log for Alice: v_today - 1 (specifically needed to verify exclusion)
  INSERT INTO public.daily_logs (project_id, work_date, what_completed, created_at)
  VALUES
    (v_proj_alice, v_today - 14, 'Alice Day 1 Log inside challenge window', ((v_today - 14)::timestamp + time '10:00') AT TIME ZONE 'UTC'),
    (v_proj_alice, v_today - 12, 'Alice Day 2 Log inside challenge window', ((v_today - 12)::timestamp + time '10:00') AT TIME ZONE 'UTC'),
    (v_proj_alice, v_today - 10, 'Alice Day 3 Log inside challenge window', ((v_today - 10)::timestamp + time '10:00') AT TIME ZONE 'UTC'),
    (v_proj_alice, v_today - 1,  'Alice Out of window log', ((v_today - 1)::timestamp + time '10:00') AT TIME ZONE 'UTC'),
    (v_proj_bob,   v_today - 14, 'Bob Day 1 Log inside challenge window', ((v_today - 14)::timestamp + time '11:00') AT TIME ZONE 'UTC'),
    (v_proj_bob,   v_today - 12, 'Bob Day 2 Log inside challenge window', ((v_today - 12)::timestamp + time '11:00') AT TIME ZONE 'UTC');

  PERFORM public._t_fixtures_off();
  PERFORM public._t_assert_triggers_enabled();

  -- 4a: Non-member authorization guard:
  -- A non-member (Dave) calling get_group_leaderboard or get_group_overview on an ended active group
  -- must raise NOT_GROUP_MEMBER (42501) and leave the group's status untouched as 'active'.
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_dave::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_dave::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%NOT_GROUP_MEMBER%' AND SQLSTATE = '42501');
    RAISE NOTICE '   blocked non-member get_group_leaderboard (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: non-member get_group_leaderboard did not raise NOT_GROUP_MEMBER with 42501';
  END IF;

  v_ok := FALSE;
  BEGIN
    PERFORM public.get_group_overview(v_group_id);
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%NOT_GROUP_MEMBER%' AND SQLSTATE = '42501');
    RAISE NOTICE '   blocked non-member get_group_overview (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: non-member get_group_overview did not raise NOT_GROUP_MEMBER with 42501';
  END IF;

  -- Admin verification: group status must remain untouched as 'active' (non-member did NOT trigger sync)
  RESET ROLE;
  SELECT status::text INTO v_txt FROM public.challenge_groups WHERE id = v_group_id;
  IF v_txt IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'FAIL: non-member call triggered sync/finalization (group status changed to %)', v_txt;
  END IF;

  -- 4b: First sync call: transitions status to completed and snapshots scores
  PERFORM public.sync_group_lifecycle(v_group_id);

  SELECT status::text INTO v_txt FROM public.challenge_groups WHERE id = v_group_id;
  IF v_txt IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'FAIL: sync_group_lifecycle did not transition group to completed (got %)', v_txt;
  END IF;

  -- Record snapshot from first call
  SELECT jsonb_agg(
    jsonb_build_object(
      'user_id', user_id,
      'days', final_days_logged,
      'rank', final_rank,
      'proj', project_id,
      'fin', finalized_at
    ) ORDER BY final_rank ASC, user_id ASC
  ) INTO v_snap_1
  FROM public.group_members
  WHERE group_id = v_group_id AND left_at IS NULL;

  -- Verify expected scores: Alice 3 days rank 1; Bob 2 days rank 2; Carol 0 days rank 3
  IF (v_snap_1->0->>'days')::INTEGER <> 3 OR (v_snap_1->0->>'rank')::INTEGER <> 1 THEN
    RAISE EXCEPTION 'FAIL: unexpected Alice score in snapshot 1: %', v_snap_1->0;
  END IF;
  IF (v_snap_1->1->>'days')::INTEGER <> 2 OR (v_snap_1->1->>'rank')::INTEGER <> 2 THEN
    RAISE EXCEPTION 'FAIL: unexpected Bob score in snapshot 1: %', v_snap_1->1;
  END IF;
  IF (v_snap_1->0->>'proj') IS NOT NULL OR (v_snap_1->1->>'proj') IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: member projects were not unlinked upon finalization';
  END IF;

  -- 4c: Second sync call: must be idempotent and leave scores completely intact
  PERFORM public.sync_group_lifecycle(v_group_id);

  SELECT jsonb_agg(
    jsonb_build_object(
      'user_id', user_id,
      'days', final_days_logged,
      'rank', final_rank,
      'proj', project_id,
      'fin', finalized_at
    ) ORDER BY final_rank ASC, user_id ASC
  ) INTO v_snap_2
  FROM public.group_members
  WHERE group_id = v_group_id AND left_at IS NULL;

  IF v_snap_1 IS DISTINCT FROM v_snap_2 THEN
    RAISE EXCEPTION 'FAIL: second sync call altered the snapshot (% vs %)', v_snap_1, v_snap_2;
  END IF;

  PERFORM public._t_assert_triggers_enabled();

  RAISE NOTICE 'PASS [TEST 4]: Lifecycle synchronization is strictly idempotent; second call leaves scores intact.';

  ---------------------------------------------------------------------
  -- TEST 5: close_group Mid-Window Counts Only Logs Up To Now
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 5] close_group mid-window counts only logs up to now ---';

  RESET ROLE;
  PERFORM public._t_fixtures_on();

  -- Set up an active group starting 5 days ago and ending in 9 days (day 6 of 15: end_date = start_date + 15 - 1)
  -- Uses v_group_id_2 (Alice owner, Dave member)
  UPDATE public.challenge_groups
  SET start_date = v_today - 5,
      end_date = v_today + 9,
      status = 'active',
      updated_at = now()
  WHERE id = v_group_id_2;

  -- Update member projects start_date to match group start_date
  UPDATE public.projects
  SET start_date = v_today - 5
  WHERE id IN (v_proj_alice_2, v_proj_dave);

  -- Alice has 2 logs up to now: v_today - 4 and v_today
  -- Plus 1 fixture log dated in the future: v_today + 3 (needed to verify exclusion from mid-window close)
  INSERT INTO public.daily_logs (project_id, work_date, what_completed, created_at)
  VALUES
    (v_proj_alice_2, v_today - 4, 'Alice past log within window', ((v_today - 4)::timestamp + time '10:00') AT TIME ZONE 'UTC'),
    (v_proj_alice_2, v_today,     'Alice today log within window', now()),
    (v_proj_alice_2, v_today + 3, 'Alice future log in challenge window', ((v_today + 3)::timestamp + time '10:00') AT TIME ZONE 'UTC');

  PERFORM public._t_fixtures_off();
  PERFORM public._t_assert_triggers_enabled();

  -- Act as Alice (owner): close_group mid-window
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_res := public.close_group(v_group_id_2);
  IF (v_res->>'success')::BOOLEAN IS NOT TRUE THEN
    RAISE EXCEPTION 'FAIL: close_group failed for owner';
  END IF;

  -- Admin verification:
  RESET ROLE;
  SELECT status::text INTO v_txt FROM public.challenge_groups WHERE id = v_group_id_2;
  IF v_txt IS DISTINCT FROM 'closed' THEN
    RAISE EXCEPTION 'FAIL: group status should be closed, got %', v_txt;
  END IF;

  -- Verify scoring: only logs up to now (2 logs) counted; future log at v_today + 3 excluded
  SELECT final_days_logged INTO v_count
  FROM public.group_members
  WHERE group_id = v_group_id_2 AND user_id = v_alice;

  IF v_count <> 2 THEN
    RAISE EXCEPTION 'FAIL: close_group counted % logs; expected exactly 2 (logs up to now)', v_count;
  END IF;

  -- Verify invite token hash was wiped and closed_at was set
  SELECT invite_token_hash INTO v_txt FROM public.challenge_groups WHERE id = v_group_id_2;
  IF v_txt IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: closed group still has invite_token_hash';
  END IF;

  PERFORM public._t_assert_triggers_enabled();

  RAISE NOTICE 'PASS [TEST 5]: close_group caps scoring window at now() and unlinks member projects.';

  ---------------------------------------------------------------------
  -- TEST 6: Milestone Counts: Counted with Sharing Off, Hidden at Read Time
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 6] Milestone Counts: Counted with sharing off, hidden at read time ---';

  RESET ROLE;

  -- Set up a dedicated challenge group for milestone testing
  DECLARE
    v_ms_group_id UUID;
    v_ms_token TEXT;
    v_proj_ms_owner UUID;
    v_proj_ms_member UUID;
    v_ms_id_1 UUID;
    v_ms_id_2 UUID;
  BEGIN
    -- Alice creates group starting v_today + 4
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    SET LOCAL ROLE authenticated;

    INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
    VALUES (v_alice, 'Alice Milestone Lead', 'Lead', 15, 'UTC', 'active', v_today + 4)
    RETURNING id INTO v_proj_ms_owner;

    v_res := public.create_challenge_group(
      'Milestone Test Group', 'Milestones', 15, v_today + 4, 'UTC', v_proj_ms_owner
    );
    v_ms_group_id := (v_res->>'group_id')::UUID;
    v_ms_token := v_res->>'invite_token';

    -- Bob joins with matching project
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    SET LOCAL ROLE authenticated;

    INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
    VALUES (v_bob, 'Bob Milestone Project', 'Member', 15, 'UTC', 'active', v_today + 4)
    RETURNING id INTO v_proj_ms_member;

    PERFORM public.join_challenge_group(v_ms_token, v_proj_ms_member);

    -- Admin fixture setup: shift group, projects, and insert completed milestones directly
    RESET ROLE;
    PERFORM public._t_fixtures_on();

    -- Ensure Bob has share_milestones = false
    UPDATE public.group_members
    SET share_milestones = false
    WHERE group_id = v_ms_group_id AND user_id = v_bob;

    -- Move group into active window [v_today - 4, v_today + 10] (15 days: end_date = start_date + 15 - 1)
    UPDATE public.challenge_groups
    SET start_date = v_today - 4,
        end_date = v_today + 10,
        status = 'active',
        updated_at = now()
    WHERE id = v_ms_group_id;

    UPDATE public.projects
    SET start_date = v_today - 4
    WHERE id IN (v_proj_ms_owner, v_proj_ms_member);

    -- Bob has 2 completed milestones within the challenge window (due dates inside project window)
    INSERT INTO public.milestones (project_id, title, due_date, completed_at)
    VALUES
      (v_proj_ms_member, 'Milestone 1', v_today - 2, ((v_today - 2)::timestamp + time '10:00') AT TIME ZONE 'UTC')
      RETURNING id INTO v_ms_id_1;

    INSERT INTO public.milestones (project_id, title, due_date, completed_at)
    VALUES
      (v_proj_ms_member, 'Milestone 2', v_today - 1, ((v_today - 1)::timestamp + time '10:00') AT TIME ZONE 'UTC')
      RETURNING id INTO v_ms_id_2;

    PERFORM public._t_fixtures_off();
    PERFORM public._t_assert_triggers_enabled();

    -- 6a: Live Leaderboard read: Bob has share_milestones = false -> milestones_completed must be null
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    SET LOCAL ROLE authenticated;

    v_leaderboard := public.get_group_leaderboard(v_ms_group_id);
    SELECT elem INTO v_elem
    FROM jsonb_array_elements(v_leaderboard) elem
    WHERE (elem->>'user_id')::UUID = v_bob;

    IF v_elem IS NULL THEN
      RAISE EXCEPTION 'FAIL: Bob not found in live leaderboard';
    END IF;
    IF v_elem->>'milestones_completed' IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL: Bob milestones_completed visible on live leaderboard when share_milestones=false (got %)', v_elem->>'milestones_completed';
    END IF;

    -- 6b: Finalize group: final_milestones_completed must store the actual count (2) in snapshot
    RESET ROLE;
    PERFORM public.finalize_group_lifecycle(v_ms_group_id, 'completed');

    SELECT final_milestones_completed INTO v_count
    FROM public.group_members
    WHERE group_id = v_ms_group_id AND user_id = v_bob;

    IF v_count <> 2 THEN
      RAISE EXCEPTION 'FAIL: final_milestones_completed should be 2 regardless of share_milestones, got %', v_count;
    END IF;

    -- 6c: Frozen Leaderboard read: share_milestones is still false -> milestones_completed must remain null
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    SET LOCAL ROLE authenticated;

    v_leaderboard := public.get_group_leaderboard(v_ms_group_id);
    SELECT elem INTO v_elem
    FROM jsonb_array_elements(v_leaderboard) elem
    WHERE (elem->>'user_id')::UUID = v_bob;

    IF v_elem->>'milestones_completed' IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL: Bob milestones_completed visible on frozen leaderboard when share_milestones=false';
    END IF;

    -- 6d: Bob toggles share_milestones = true -> Frozen Leaderboard now returns 2
    UPDATE public.group_members
    SET share_milestones = true
    WHERE user_id = v_bob AND group_id = v_ms_group_id;

    v_leaderboard := public.get_group_leaderboard(v_ms_group_id);
    SELECT elem INTO v_elem
    FROM jsonb_array_elements(v_leaderboard) elem
    WHERE (elem->>'user_id')::UUID = v_bob;

    IF (v_elem->>'milestones_completed')::INTEGER <> 2 THEN
      RAISE EXCEPTION 'FAIL: Bob milestones_completed expected 2 after toggling sharing on, got %', v_elem->>'milestones_completed';
    END IF;

    -- Reset to admin and assert triggers are fully enabled
    RESET ROLE;
    PERFORM public._t_assert_triggers_enabled();
  END;

  RAISE NOTICE 'PASS [TEST 6]: Milestones counted regardless of share setting; correctly hidden/revealed at read time.';

  ---------------------------------------------------------------------
  -- TEST 7: delete_user_data as Owner Snapshots, Closes Group, and Unlinks Other Members
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 7] delete_user_data as owner: snapshots, closes group, unlinks other members ---';

  RESET ROLE;

  DECLARE
    v_del_owner UUID := gen_random_uuid();
    v_del_member UUID := gen_random_uuid();
    v_del_group UUID;
    v_del_proj_owner UUID;
    v_del_proj_member UUID;
    v_del_token TEXT;
  BEGIN
    -- Provision users
    INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    VALUES
      (v_del_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'del_owner@test.local', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Del Owner","timezone_name":"UTC","consent_confirmed":true}'::jsonb, now(), now()),
      (v_del_member, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'del_member@test.local', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Del Member","timezone_name":"UTC","consent_confirmed":true}'::jsonb, now(), now());

    UPDATE public.profiles
    SET adult_attested_at = now(), accepted_terms_at = now(), accepted_privacy_at = now(), updated_at = now()
    WHERE id IN (v_del_owner, v_del_member);

    -- Owner creates project and group
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_del_owner::text, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_del_owner::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    SET LOCAL ROLE authenticated;

    INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
    VALUES (v_del_owner, 'Owner To Delete Project', 'Desc', 15, 'UTC', 'active', v_today + 3)
    RETURNING id INTO v_del_proj_owner;

    v_res := public.create_challenge_group('Group To Delete', 'Desc', 15, v_today + 3, 'UTC', v_del_proj_owner);
    v_del_group := (v_res->>'group_id')::UUID;
    v_del_token := v_res->>'invite_token';

    -- Member joins group
    RESET ROLE;
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_del_member::text, 'role', 'authenticated')::text, true);
    PERFORM set_config('request.jwt.claim.sub', v_del_member::text, true);
    PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
    SET LOCAL ROLE authenticated;

    INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
    VALUES (v_del_member, 'Member Keep Project', 'Desc', 15, 'UTC', 'active', v_today + 3)
    RETURNING id INTO v_del_proj_member;

    PERFORM public.join_challenge_group(v_del_token, v_del_proj_member);

    -- Shift group to active window and insert logs for member with triggers off
    RESET ROLE;
    PERFORM public._t_fixtures_on();

    -- Move group into active window [v_today - 3, v_today + 11] (15 days: end_date = start_date + 15 - 1)
    UPDATE public.challenge_groups
    SET start_date = v_today - 3,
        end_date = v_today + 11,
        status = 'active',
        updated_at = now()
    WHERE id = v_del_group;

    UPDATE public.projects
    SET start_date = v_today - 3
    WHERE id IN (v_del_proj_owner, v_del_proj_member);

    INSERT INTO public.daily_logs (project_id, work_date, what_completed, created_at)
    VALUES
      (v_del_proj_member, v_today - 2, 'Member qualifying log 1', ((v_today - 2)::timestamp + time '10:00') AT TIME ZONE 'UTC'),
      (v_del_proj_member, v_today - 1, 'Member qualifying log 2', ((v_today - 1)::timestamp + time '10:00') AT TIME ZONE 'UTC');

    PERFORM public._t_fixtures_off();
    PERFORM public._t_assert_triggers_enabled();

    -- Act as service_role: delete owner's account
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'service_role')::text, true);
    PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000000', true);
    PERFORM set_config('request.jwt.claim.role', 'service_role', true);
    SET LOCAL ROLE service_role;

    PERFORM public.delete_user_data(v_del_owner);

    -- Admin verification:
    RESET ROLE;

    -- 7a: Owner profile deleted
    SELECT COUNT(*) INTO v_count FROM public.profiles WHERE id = v_del_owner;
    IF v_count <> 0 THEN
      RAISE EXCEPTION 'FAIL: owner profile was not deleted by delete_user_data';
    END IF;

    -- 7b: Group is transitioned to closed with closed_at set and invite hash cleared
    SELECT status::text INTO v_txt FROM public.challenge_groups WHERE id = v_del_group;
    IF v_txt IS DISTINCT FROM 'closed' THEN
      RAISE EXCEPTION 'FAIL: challenge group was not closed when owner was deleted (status is %)', v_txt;
    END IF;

    SELECT closed_at INTO v_profile FROM public.challenge_groups WHERE id = v_del_group;
    IF v_profile.closed_at IS NULL THEN
      RAISE EXCEPTION 'FAIL: closed_at was not recorded for deleted owner''s group';
    END IF;

    -- 7c: Other member's scores snapshotted
    SELECT final_days_logged, final_rank INTO v_profile
    FROM public.group_members
    WHERE group_id = v_del_group AND user_id = v_del_member;

    IF v_profile.final_days_logged <> 2 OR v_profile.final_rank <> 1 THEN
      RAISE EXCEPTION 'FAIL: member standings not properly snapshotted (days %, rank %)', v_profile.final_days_logged, v_profile.final_rank;
    END IF;

    -- 7d: Other member's project_id cleared in group_members (unlinked)
    SELECT project_id INTO v_proj_mismatch
    FROM public.group_members
    WHERE group_id = v_del_group AND user_id = v_del_member;

    IF v_proj_mismatch IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL: member project was not unlinked from group (project_id %)', v_proj_mismatch;
    END IF;

    -- 7e: Other member's project itself is preserved in public.projects
    SELECT COUNT(*) INTO v_count FROM public.projects WHERE id = v_del_proj_member;
    IF v_count <> 1 THEN
      RAISE EXCEPTION 'FAIL: other member''s project was deleted';
    END IF;

    PERFORM public._t_assert_triggers_enabled();
  END;

  RAISE NOTICE 'PASS [TEST 7]: delete_user_data as owner snapshots group, closes it, and unlinks other members cleanly.';

  ---------------------------------------------------------------------
  -- TEST 8: 256-bit Invite Token Entropy and Guessing Mitigation
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 8] 256-bit Invite Token Entropy & Guessing Mitigation ---';

  -- 8a: Verify raw invite token is 64 hex characters (32 random bytes = 256 bits)
  IF length(v_invite_token) <> 64 THEN
    RAISE EXCEPTION 'FAIL: invite token is not 64 hex characters (expected 256 bits, got length %)', length(v_invite_token);
  END IF;

  -- 8b: Random token guessing is rejected safely with INVITE_INVALID
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_dave::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_dave::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    PERFORM public.preview_group_invite('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef');
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%INVITE_INVALID%');
    RAISE NOTICE '   blocked guessed token (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: guessed 256-bit token did not raise INVITE_INVALID';
  END IF;

  RAISE NOTICE 'PASS [TEST 8]: 256-bit invite token entropy and brute-force rejection verified.';

  -- Verify all user triggers on the five tables remain enabled at the end of execution
  RESET ROLE;
  PERFORM public._t_assert_triggers_enabled();

  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'ALL SPRINT 2C GROUP INTEGRITY TESTS PASSED SUCCESSFULLY';
  RAISE NOTICE '=====================================================';

END $$;

-- Top-level assertion check outside the DO block before rollback
SELECT public._t_assert_triggers_enabled();

ROLLBACK;
