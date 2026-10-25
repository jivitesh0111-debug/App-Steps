-- =====================================================================
-- App Steps: Sprint 2B Project Integrity & Milestones Verification Suite (Revised)
--
-- Run on the hosted DEV Supabase project (SQL Editor, as postgres).
-- Everything runs inside one transaction and is rolled back at the end.
--
-- Tests:
-- 0. Static checks: table privileges, column-level update grants, function security.
-- 1. Forged completed_at denied on milestones (insert & update); valid set_milestone_completed works; milestone due date validation.
-- 2. Project integrity: forged completed_at on insert/update denied; bad timezone/dates/description denied.
-- 3. Illegal status transitions denied; terminal status locked; allowed transitions succeed.
-- 4. Challenge window bounds in save_daily_log and complete_project (LOG_BEFORE_PROJECT_START, LOG_AFTER_CHALLENGE_END, boundary days, summary counting).
-- 5. Exact Sprint 2A actions succeed (create, edit details, pause, resume, log, abandon).
-- 6. Cross-user isolation with admin state verification: Bob cannot alter, complete, or delete Alice's records.
-- 7. Milestones limit (max 10) enforced; achievements awarded idempotently.
-- 8. Mandatory consent gate applies to all project and milestone operations.
-- 9. Achievement award rules: empty project finishes with no badge; direct status update awards nothing; qualifying log awards first_project_completed once and idempotently.
-- =====================================================================

BEGIN;

DO $$
DECLARE
  v_alice UUID := gen_random_uuid();
  v_bob UUID := gen_random_uuid();
  v_eve UUID := gen_random_uuid();
  v_carol UUID := gen_random_uuid();
  v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
  v_proj_alice UUID;
  v_proj_bob UUID;
  v_proj_temp UUID;
  v_proj_limit UUID;
  v_proj_win UUID;
  v_proj_empty UUID;
  v_proj_direct UUID;
  v_proj_qualifying UUID;
  v_ms_alice UUID;
  v_ms_id UUID;
  v_ms_due DATE;
  v_log_alice UUID;
  v_res JSONB;
  v_summary JSONB;
  v_profile RECORD;
  v_count INTEGER;
  v_txt TEXT;
  v_status public.project_status;
  v_completed_at TIMESTAMPTZ;
  v_ok BOOLEAN;
BEGIN
  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'APP STEPS: SPRINT 2B PROJECT INTEGRITY TEST SUITE';
  RAISE NOTICE '=====================================================';

  ---------------------------------------------------------------------
  -- SETUP: Create Alice (consented), Bob (consented), Eve (unconsented), and Carol (consented)
  ---------------------------------------------------------------------
  RESET ROLE;

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES
    (v_alice, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'alice@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Alice Consented","timezone_name":"UTC","consent_confirmed":true}'::jsonb,
     now(), now()),
    (v_bob, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'bob@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Bob Consented","timezone_name":"UTC","consent_confirmed":true}'::jsonb,
     now(), now()),
    (v_eve, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'eve@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Eve Unconsented","timezone_name":"UTC","consent_confirmed":false}'::jsonb,
     now(), now()),
    (v_carol, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'carol@test.local', '', now(),
     '{"provider":"email","providers":["email"]}'::jsonb,
     '{"display_name":"Carol Consented","timezone_name":"UTC","consent_confirmed":true}'::jsonb,
     now(), now())
  ON CONFLICT (id) DO NOTHING;

  -- Verify setup profiles
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_alice;
  IF v_profile IS NULL OR v_profile.adult_attested_at IS NULL THEN
    RAISE EXCEPTION 'SETUP FAIL: Alice profile not consented';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_eve;
  IF v_profile IS NULL OR v_profile.adult_attested_at IS NOT NULL THEN
    RAISE EXCEPTION 'SETUP FAIL: Eve profile must be unconsented';
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_carol;
  IF v_profile IS NULL OR v_profile.adult_attested_at IS NULL THEN
    RAISE EXCEPTION 'SETUP FAIL: Carol profile not consented';
  END IF;

  RAISE NOTICE '[SETUP] Alice (consented), Bob (consented), Eve (unconsented), and Carol (consented) created.';

  ---------------------------------------------------------------------
  -- TEST 0: Static table privileges, column-level grants & function checks
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 0] Static privilege and grant checks ---';
  RESET ROLE;

  -- 1. RLS must be enabled on projects, milestones, user_achievements
  SELECT string_agg(c.relname, ', ') INTO v_txt
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN ('projects', 'milestones', 'user_achievements')
    AND NOT c.relrowsecurity;
  IF v_txt IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: RLS is not enabled on: %', v_txt;
  END IF;

  -- 2. anon must have NO table privileges on projects or milestones
  SELECT string_agg(c.relname, ', ') INTO v_txt
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN ('projects', 'milestones', 'user_achievements')
    AND (has_table_privilege('anon', c.oid, 'SELECT')
      OR has_table_privilege('anon', c.oid, 'INSERT')
      OR has_table_privilege('anon', c.oid, 'UPDATE')
      OR has_table_privilege('anon', c.oid, 'DELETE'));
  IF v_txt IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: anon has table privileges on: %', v_txt;
  END IF;

  -- 3. milestones: authenticated has NO full table UPDATE
  IF has_table_privilege('authenticated', 'public.milestones', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has full table UPDATE on milestones (must be column-level)';
  END IF;

  -- 4. milestones: column-level UPDATE granted on title, description, due_date
  IF NOT has_column_privilege('authenticated', 'public.milestones', 'title', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.milestones', 'description', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.milestones', 'due_date', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated lacks column-level UPDATE on milestones (title, description, due_date)';
  END IF;

  -- 5. milestones: column-level UPDATE NOT granted on completed_at, project_id, id, created_at
  IF has_column_privilege('authenticated', 'public.milestones', 'completed_at', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.milestones', 'project_id', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.milestones', 'id', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has UPDATE privilege on protected milestone columns';
  END IF;

  -- 6. projects: column-level UPDATE granted on name, description, category, status
  IF NOT has_column_privilege('authenticated', 'public.projects', 'name', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.projects', 'description', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.projects', 'category', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.projects', 'status', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated lacks column UPDATE on projects (name, description, category, status)';
  END IF;

  -- 7. projects: column-level UPDATE NOT granted on user_id, start_date, duration_days, timezone_name, completed_at
  IF has_column_privilege('authenticated', 'public.projects', 'user_id', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.projects', 'start_date', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.projects', 'duration_days', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.projects', 'timezone_name', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.projects', 'completed_at', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated has UPDATE privilege on protected project columns';
  END IF;

  RAISE NOTICE 'PASS [TEST 0]: Static permissions and column grants verified.';

  ---------------------------------------------------------------------
  -- TEST 1: Milestone completed_at forgery denied & RPC completion
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 1] Milestone completed_at forgery denied & RPC completion ---';

  -- Act as Alice
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_alice, 'Alice Milestone Test Project', 'Milestones verification', 15, 'UTC', 'active', v_today)
  RETURNING id INTO v_proj_alice;

  -- 1a. Try to insert milestone with forged completed_at (must fail)
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.milestones (project_id, title, description, due_date, completed_at)
    VALUES (v_proj_alice, 'Forged Insert Milestone', 'Attempting forgery', v_today + 5, now());
  EXCEPTION
    WHEN SQLSTATE '42501' THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' OR SQLERRM LIKE '%permission denied for table%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked forged milestone insert: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' OR SQLERRM LIKE '%permission denied for table%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked forged milestone insert: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Direct insert with forged completed_at succeeded without error';
  END IF;

  -- Admin state check: forged milestone was not inserted
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.milestones WHERE project_id = v_proj_alice;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Milestone was created despite forged completed_at';
  END IF;

  -- 1b. Insert valid milestone without completed_at (must succeed)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.milestones (project_id, title, description, due_date)
  VALUES (v_proj_alice, 'Valid Alice Milestone', 'Clean milestone', v_today + 5)
  RETURNING id INTO v_ms_alice;

  -- 1c. Try direct UPDATE of completed_at (must be blocked by column grant / trigger)
  v_ok := FALSE;
  BEGIN
    UPDATE public.milestones
    SET completed_at = now()
    WHERE id = v_ms_alice;
  EXCEPTION
    WHEN SQLSTATE '42501' THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' OR SQLERRM LIKE '%permission denied for table%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked direct UPDATE of completed_at: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' OR SQLERRM LIKE '%permission denied for table%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked direct UPDATE of completed_at: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Direct UPDATE of completed_at succeeded without error';
  END IF;

  -- Admin state check: completed_at remains NULL
  RESET ROLE;
  SELECT completed_at INTO v_completed_at FROM public.milestones WHERE id = v_ms_alice;
  IF v_completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: completed_at was modified by direct UPDATE';
  END IF;

  -- 1c-ii. Milestone-guard trigger test: temporarily grant UPDATE (completed_at) to authenticated
  -- to verify that the guard_milestone_integrity trigger itself enforces FORGED_COMPLETED_AT_DENIED
  RESET ROLE;
  GRANT UPDATE (completed_at) ON public.milestones TO authenticated;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    UPDATE public.milestones
    SET completed_at = now()
    WHERE id = v_ms_alice;
  EXCEPTION
    WHEN SQLSTATE '42501' THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Trigger blocked direct completed_at update despite column grant: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Trigger blocked direct completed_at update despite column grant: %', SQLERRM;
      END IF;
  END;

  RESET ROLE;
  REVOKE UPDATE (completed_at) ON public.milestones FROM authenticated;

  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: guard_milestone_integrity trigger failed to block direct completed_at update';
  END IF;

  -- 1d. Complete milestone via set_milestone_completed RPC (must succeed)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_res := public.set_milestone_completed(v_ms_alice, true);
  IF v_res->>'completed_at' IS NULL THEN
    RAISE EXCEPTION 'FAIL: set_milestone_completed did not return completed_at timestamp';
  END IF;

  -- Admin state check: completed_at is set, achievement 'first_milestone' is awarded
  RESET ROLE;
  SELECT completed_at INTO v_completed_at FROM public.milestones WHERE id = v_ms_alice;
  IF v_completed_at IS NULL THEN
    RAISE EXCEPTION 'FAIL: completed_at was not persisted by set_milestone_completed';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_alice AND achievement_key = 'first_milestone';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first_milestone achievement not awarded';
  END IF;

  -- 1e. Uncomplete milestone via set_milestone_completed(..., false)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_res := public.set_milestone_completed(v_ms_alice, false);
  IF v_res->>'completed_at' IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: completed_at was not cleared by set_milestone_completed(false)';
  END IF;

  -- Admin state check: completed_at is NULL, achievement remains preserved
  RESET ROLE;
  SELECT completed_at INTO v_completed_at FROM public.milestones WHERE id = v_ms_alice;
  IF v_completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: completed_at still non-null after uncompleting';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_alice AND achievement_key = 'first_milestone';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first_milestone achievement was improperly removed';
  END IF;

  -- 1f. Insert milestone with NULL due_date (must fail with MILESTONE_DUE_DATE_REQUIRED or NOT NULL constraint)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    INSERT INTO public.milestones (project_id, title, due_date)
    VALUES (v_proj_alice, 'Null Due Date Milestone', NULL);
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      IF SQLERRM LIKE '%MILESTONE_DUE_DATE_REQUIRED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked milestone with NULL due_date: %', SQLERRM;
      END IF;
    WHEN SQLSTATE '23502' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked milestone with NULL due_date (NOT NULL constraint): %', SQLERRM;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%MILESTONE_DUE_DATE_REQUIRED%' OR SQLERRM LIKE '%null value in column "due_date"%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked milestone with NULL due_date: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Milestone insert with NULL due_date was not rejected';
  END IF;

  -- 1g. Insert milestone with due_date before project start (must fail with MILESTONE_DUE_DATE_OUT_OF_RANGE)
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.milestones (project_id, title, due_date)
    VALUES (v_proj_alice, 'Before Start Due Date', v_today - 1);
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      IF SQLERRM LIKE '%MILESTONE_DUE_DATE_OUT_OF_RANGE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked milestone before project start: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%MILESTONE_DUE_DATE_OUT_OF_RANGE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked milestone before project start: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Milestone insert with due_date before start_date was not rejected';
  END IF;

  -- 1h. Insert milestone with due_date after project end (must fail with MILESTONE_DUE_DATE_OUT_OF_RANGE)
  -- v_proj_alice: start_date = v_today, duration_days = 15 -> valid window is [v_today, v_today + 14]
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.milestones (project_id, title, due_date)
    VALUES (v_proj_alice, 'After End Due Date', v_today + 15);
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      IF SQLERRM LIKE '%MILESTONE_DUE_DATE_OUT_OF_RANGE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked milestone after project end: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%MILESTONE_DUE_DATE_OUT_OF_RANGE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked milestone after project end: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Milestone insert with due_date after end_date was not rejected';
  END IF;

  -- 1i. Update milestone due_date out of range (must fail with MILESTONE_DUE_DATE_OUT_OF_RANGE)
  v_ok := FALSE;
  BEGIN
    UPDATE public.milestones
    SET due_date = v_today + 20
    WHERE id = v_ms_alice;
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      IF SQLERRM LIKE '%MILESTONE_DUE_DATE_OUT_OF_RANGE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked milestone update to out-of-range due_date: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%MILESTONE_DUE_DATE_OUT_OF_RANGE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked milestone update to out-of-range due_date: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Milestone update to out-of-range due_date was not rejected';
  END IF;

  -- 1j. Update milestone due_date to valid in-window date (must succeed)
  UPDATE public.milestones
  SET due_date = v_today + 10
  WHERE id = v_ms_alice;

  RESET ROLE;
  SELECT due_date INTO v_ms_due FROM public.milestones WHERE id = v_ms_alice;
  IF v_ms_due <> v_today + 10 THEN
    RAISE EXCEPTION 'FAIL: Milestone due_date was not updated, expected %, got %', v_today + 10, v_ms_due;
  END IF;

  RAISE NOTICE 'PASS [TEST 1]: Milestone completed_at forgery blocked; RPC completion and due date rules succeeded.';

  ---------------------------------------------------------------------
  -- TEST 2: Project integrity, forged completed_at, invalid timezone, dates & description
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 2] Project integrity, forged completed_at, timezone & dates ---';

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 2a. Direct project insert with forged completed_at (must fail)
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, completed_at, start_date)
    VALUES (v_alice, 'Forged Project Insert', 15, 'UTC', 'active', now(), v_today);
  EXCEPTION
    WHEN SQLSTATE '42501' THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' OR SQLERRM LIKE '%permission denied for table%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked forged project insert: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' OR SQLERRM LIKE '%permission denied for table%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked forged project insert: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Direct project insert with forged completed_at succeeded without error';
  END IF;

  -- Admin state check: forged project was not created
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.projects WHERE name = 'Forged Project Insert';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Forged project was created in database';
  END IF;

  -- 2b. Direct project update with forged completed_at while active (must fail)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    UPDATE public.projects
    SET completed_at = now()
    WHERE id = v_proj_alice;
  EXCEPTION
    WHEN SQLSTATE '42501' THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' OR SQLERRM LIKE '%permission denied for table%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked forged project update: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%FORGED_COMPLETED_AT_DENIED%' OR SQLERRM LIKE '%permission denied for table%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked forged project update: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Direct project update with forged completed_at succeeded without error';
  END IF;

  -- Admin state check: Alice's project completed_at remains NULL
  RESET ROLE;
  SELECT completed_at INTO v_completed_at FROM public.projects WHERE id = v_proj_alice;
  IF v_completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: Alice''s project completed_at was set by direct update';
  END IF;

  -- 2c. Invalid timezone rejected
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    INSERT INTO public.projects (user_id, name, duration_days, timezone_name, start_date)
    VALUES (v_alice, 'Bad Timezone Project', 15, 'Mars/Curiosity', v_today);
  EXCEPTION
    WHEN SQLSTATE '22023' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked non-existent timezone: %', SQLERRM;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%INVALID_TIMEZONE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked non-existent timezone: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Project with non-existent timezone succeeded without error';
  END IF;

  -- 2d. Start date 2 days in the past rejected (more than 1 day in past)
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.projects (user_id, name, duration_days, timezone_name, start_date)
    VALUES (v_alice, 'Ancient Start Date Project', 15, 'UTC', v_today - 2);
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked past start date: %', SQLERRM;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%PROJECT_START_DATE_OUT_OF_RANGE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked past start date: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Project with start_date 2 days in past succeeded without error';
  END IF;

  -- 2e. Start date 400 days in the future rejected (> 365 days)
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.projects (user_id, name, duration_days, timezone_name, start_date)
    VALUES (v_alice, 'Distant Future Project', 15, 'UTC', v_today + 400);
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked distant future start date: %', SQLERRM;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%PROJECT_START_DATE_OUT_OF_RANGE%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked distant future start date: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Project with start_date > 365 days ahead succeeded without error';
  END IF;

  -- 2f. Description > 553 characters rejected
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, start_date)
    VALUES (v_alice, 'Oversized Description Project', repeat('x', 554), 15, 'UTC', v_today);
  EXCEPTION
    WHEN SQLSTATE '22000' OR SQLSTATE '23514' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked oversized description (554 chars): %', SQLERRM;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%DESCRIPTION_TOO_LONG%' OR SQLERRM LIKE '%chk_project_description_length%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked oversized description: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Project with description > 553 chars succeeded without error';
  END IF;

  -- 2g. Valid boundary dates and descriptions succeed:
  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, start_date)
  VALUES (v_alice, 'Yesterday Project', 15, 'UTC', v_today - 1)
  RETURNING id INTO v_proj_temp;

  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, start_date)
  VALUES (v_alice, 'One Year Out Project', 30, 'UTC', v_today + 365);

  -- Description with category prefix up to 553 characters succeeds
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, start_date)
  VALUES (
    v_alice,
    'Custom Category 553 Chars Project',
    '[Category: Hardware Engineering]' || E'\n' || repeat('a', 500),
    15, 'UTC', v_today
  );

  RAISE NOTICE 'PASS [TEST 2]: Project integrity, forged completed_at, timezone & dates verified.';

  ---------------------------------------------------------------------
  -- TEST 3: Illegal status transitions denied & terminal states locked
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 3] Status transitions & terminal states ---';

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 3a. Active -> Paused (allowed)
  UPDATE public.projects SET status = 'paused' WHERE id = v_proj_temp;
  -- 3b. Paused -> Active (allowed)
  UPDATE public.projects SET status = 'active' WHERE id = v_proj_temp;
  -- 3c. Active -> Abandoned (allowed)
  UPDATE public.projects SET status = 'abandoned' WHERE id = v_proj_temp;

  -- Admin state check: status is abandoned
  RESET ROLE;
  SELECT status INTO v_status FROM public.projects WHERE id = v_proj_temp;
  IF v_status <> 'abandoned' THEN
    RAISE EXCEPTION 'FAIL: Project status was not set to abandoned';
  END IF;

  -- 3d. Abandoned is terminal: cannot transition to active, paused, or completed
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    UPDATE public.projects SET status = 'active' WHERE id = v_proj_temp;
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked abandoned -> active transition: %', SQLERRM;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%CANNOT_CHANGE_TERMINAL_PROJECT_STATUS%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked abandoned -> active transition: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Transition from abandoned to active succeeded without error';
  END IF;

  v_ok := FALSE;
  BEGIN
    UPDATE public.projects SET status = 'completed' WHERE id = v_proj_temp;
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked abandoned -> completed transition: %', SQLERRM;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%CANNOT_CHANGE_TERMINAL_PROJECT_STATUS%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked abandoned -> completed transition: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Transition from abandoned to completed succeeded without error';
  END IF;

  -- Admin state check: still abandoned
  RESET ROLE;
  SELECT status INTO v_status FROM public.projects WHERE id = v_proj_temp;
  IF v_status <> 'abandoned' THEN
    RAISE EXCEPTION 'FAIL: Abandoned status was modified';
  END IF;

  -- 3e. Completed is terminal: create a project, complete it, and verify locked status
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, start_date)
  VALUES (v_alice, 'Alice Completion Terminal Test', 15, 'UTC', v_today)
  RETURNING id INTO v_proj_temp;

  UPDATE public.projects SET status = 'completed' WHERE id = v_proj_temp;

  v_ok := FALSE;
  BEGIN
    UPDATE public.projects SET status = 'active' WHERE id = v_proj_temp;
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked completed -> active transition: %', SQLERRM;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%CANNOT_CHANGE_TERMINAL_PROJECT_STATUS%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked completed -> active transition: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Transition from completed to active succeeded without error';
  END IF;

  RAISE NOTICE 'PASS [TEST 3]: Illegal transitions blocked; terminal states strictly enforced.';

  ---------------------------------------------------------------------
  -- TEST 4: Challenge window enforcement in save_daily_log & complete_project
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 4] Challenge window bounds in save_daily_log & complete_project ---';

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 4a. Project starting tomorrow: log on today rejected with LOG_BEFORE_PROJECT_START
  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, start_date)
  VALUES (v_alice, 'Challenge Window Test Project', 15, 'UTC', 'active', v_today + 1)
  RETURNING id INTO v_proj_win;

  v_ok := FALSE;
  BEGIN
    PERFORM public.save_daily_log(
      v_proj_win,
      v_today,
      'Attempting to log before the project challenge has started',
      NULL, NULL, 45
    );
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      IF SQLERRM LIKE '%LOG_BEFORE_PROJECT_START%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked log before start date: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%LOG_BEFORE_PROJECT_START%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked log before start date: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Log before project start succeeded without raising LOG_BEFORE_PROJECT_START';
  END IF;

  -- Admin state check: nothing saved
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.daily_logs WHERE project_id = v_proj_win;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Log before project start was persisted in daily_logs';
  END IF;

  -- 4b. Challenge ended yesterday: log on today rejected with LOG_AFTER_CHALLENGE_END
  -- Duration 15 days, ended at v_today - 1 -> start_date = (v_today - 1) - (15 - 1) = v_today - 15
  RESET ROLE;
  ALTER TABLE public.projects DISABLE TRIGGER trg_projects_integrity;
  UPDATE public.projects SET start_date = v_today - 15 WHERE id = v_proj_win;
  ALTER TABLE public.projects ENABLE TRIGGER trg_projects_integrity;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    PERFORM public.save_daily_log(
      v_proj_win,
      v_today,
      'Attempting to log after the challenge has already finished',
      NULL, NULL, 45
    );
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      IF SQLERRM LIKE '%LOG_AFTER_CHALLENGE_END%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked log after challenge end: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%LOG_AFTER_CHALLENGE_END%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked log after challenge end: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Log after challenge end succeeded without raising LOG_AFTER_CHALLENGE_END';
  END IF;

  -- Admin state check: still nothing saved
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.daily_logs WHERE project_id = v_proj_win;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Log after challenge end was persisted in daily_logs';
  END IF;

  -- 4c. Boundary Day 1: Log on the first day of the challenge succeeds
  RESET ROLE;
  ALTER TABLE public.projects DISABLE TRIGGER trg_projects_integrity;
  UPDATE public.projects SET start_date = v_today WHERE id = v_proj_win;
  ALTER TABLE public.projects ENABLE TRIGGER trg_projects_integrity;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_res := public.save_daily_log(
    v_proj_win,
    v_today,
    'First day log on the challenge window boundary',
    'None',
    'Keep momentum',
    60
  );
  IF v_res->>'id' IS NULL THEN
    RAISE EXCEPTION 'FAIL: save_daily_log failed on the first day of the challenge';
  END IF;

  -- Boundary Day 15 (Last Day): Admin shifts start_date so today is the 15th (last) day
  -- start_date = v_today - 14, duration = 15 -> last day = (v_today - 14) + (15 - 1) = v_today
  RESET ROLE;
  ALTER TABLE public.projects DISABLE TRIGGER trg_projects_integrity;
  UPDATE public.projects SET start_date = v_today - 14 WHERE id = v_proj_win;
  ALTER TABLE public.projects ENABLE TRIGGER trg_projects_integrity;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_res := public.save_daily_log(
    v_proj_win,
    v_today,
    'Last day log on the challenge window boundary',
    'None',
    'Celebrate shipping',
    90
  );
  IF v_res->>'id' IS NULL THEN
    RAISE EXCEPTION 'FAIL: save_daily_log failed on the last day of the challenge';
  END IF;

  -- 4d. Complete project summary counts days_logged ONLY inside challenge window with >= 10 trimmed characters
  -- Admin inserts an extra log dated outside the challenge window (e.g. v_today - 25)
  RESET ROLE;
  INSERT INTO public.daily_logs (
    project_id, work_date, what_completed, created_at, updated_at
  ) VALUES (
    v_proj_win, v_today - 25, 'Direct admin log outside the challenge window', now(), now()
  );

  -- Call complete_project
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_summary := public.complete_project(v_proj_win);
  IF v_summary->>'status' <> 'completed' THEN
    RAISE EXCEPTION 'FAIL: complete_project did not set status to completed';
  END IF;

  -- Total logs in table is 2, but days_logged inside challenge window must be exactly 1
  IF (v_summary->>'days_logged')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL: days_logged in summary counted out-of-window log (got %, expected 1)', (v_summary->>'days_logged')::int;
  END IF;

  RAISE NOTICE 'PASS [TEST 4]: Challenge window bounds in save_daily_log and complete_project verified.';

  ---------------------------------------------------------------------
  -- TEST 5: Exact Sprint 2A actions continue to succeed
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 5] Sprint 2A actions backward compatibility ---';

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 5a. 2A Action: createProject with custom category label in description and explicit start_date
  INSERT INTO public.projects (
    user_id, name, description, category, start_date, duration_days, timezone_name, status
  ) VALUES (
    v_alice,
    '2A Mobile App Project',
    '[Category: Mobile Development]' || E'\n' || 'Working on React Native mobile app',
    'other',
    v_today,
    30,
    'UTC',
    'active'
  ) RETURNING id INTO v_proj_temp;

  -- 5b. 2A Action: updateProject (name, description, category)
  UPDATE public.projects
  SET name = '2A Mobile App Project Updated',
      description = '[Category: React Native]' || E'\n' || 'Cleaned up architecture',
      category = 'software'
  WHERE id = v_proj_temp;

  -- 5c. 2A Action: pauseProject (status: paused)
  UPDATE public.projects SET status = 'paused' WHERE id = v_proj_temp;

  -- 5d. 2A Action: resumeProject (status: active)
  UPDATE public.projects SET status = 'active' WHERE id = v_proj_temp;

  -- 5e. 2A Action: save_daily_log RPC
  v_res := public.save_daily_log(
    v_proj_temp,
    v_today,
    'Worked 2 hours on screen layouts and navigation bar',
    'None',
    'Connect milestones',
    120
  );
  v_log_alice := (v_res->>'id')::UUID;
  IF v_log_alice IS NULL THEN
    RAISE EXCEPTION 'FAIL: save_daily_log did not return log id';
  END IF;

  -- 5f. 2A Action: abandon project via edit screen
  UPDATE public.projects SET status = 'abandoned' WHERE id = v_proj_temp;

  -- Admin state check: project abandoned, daily log preserved
  RESET ROLE;
  SELECT status INTO v_status FROM public.projects WHERE id = v_proj_temp;
  IF v_status <> 'abandoned' THEN
    RAISE EXCEPTION 'FAIL: 2A abandon action failed';
  END IF;

  SELECT count(*) INTO v_count FROM public.daily_logs WHERE id = v_log_alice;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: 2A daily log was not preserved';
  END IF;

  RAISE NOTICE 'PASS [TEST 5]: All Sprint 2A actions executed successfully.';

  ---------------------------------------------------------------------
  -- TEST 6: Cross-user tenant isolation with admin state verification
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 6] Cross-user tenant isolation with state verification ---';

  -- Act as Bob
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- Bob creates his own project
  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, start_date)
  VALUES (v_bob, 'Bob Go Microservice', 15, 'UTC', 'active', v_today)
  RETURNING id INTO v_proj_bob;

  -- Bob cannot read Alice's project
  SELECT count(*) INTO v_count FROM public.projects WHERE id = v_proj_alice;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Bob can read Alice''s project (RLS breach)';
  END IF;

  -- Bob cannot read Alice's milestone
  SELECT count(*) INTO v_count FROM public.milestones WHERE id = v_ms_alice;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Bob can read Alice''s milestone (RLS breach)';
  END IF;

  -- Bob cannot update Alice's project (0 rows updated)
  UPDATE public.projects SET name = 'Bob Tampered Project' WHERE id = v_proj_alice;
  RESET ROLE;
  SELECT name INTO v_txt FROM public.projects WHERE id = v_proj_alice;
  IF v_txt <> 'Alice Milestone Test Project' THEN
    RAISE EXCEPTION 'FAIL: Alice''s project name was tampered with by Bob';
  END IF;

  -- Bob cannot delete Alice's project (0 rows deleted)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  DELETE FROM public.projects WHERE id = v_proj_alice;
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.projects WHERE id = v_proj_alice;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: Alice''s project was deleted by Bob';
  END IF;

  -- Bob cannot update Alice's milestone (0 rows updated)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  UPDATE public.milestones SET title = 'Bob Tampered Title' WHERE id = v_ms_alice;
  RESET ROLE;
  SELECT title INTO v_txt FROM public.milestones WHERE id = v_ms_alice;
  IF v_txt <> 'Valid Alice Milestone' THEN
    RAISE EXCEPTION 'FAIL: Alice''s milestone title was tampered with by Bob';
  END IF;

  -- Bob calls set_milestone_completed on Alice's milestone: rewritten with v_ok flag and admin state check
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    PERFORM public.set_milestone_completed(v_ms_alice, true);
  EXCEPTION
    WHEN OTHERS THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked cross-user set_milestone_completed: %', SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Bob called set_milestone_completed on Alice''s milestone without error';
  END IF;

  -- Admin state check after cross-user set_milestone_completed attempt:
  RESET ROLE;
  SELECT completed_at INTO v_completed_at FROM public.milestones WHERE id = v_ms_alice;
  IF v_completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: Alice''s milestone completed_at was set by Bob';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_bob AND achievement_key = 'first_milestone';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Bob was awarded first_milestone on Alice''s data';
  END IF;

  -- Bob calls complete_project on Alice's project: rewritten with v_ok flag and admin state check
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_bob::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_bob::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    PERFORM public.complete_project(v_proj_alice);
  EXCEPTION
    WHEN OTHERS THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked cross-user complete_project: %', SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Bob called complete_project on Alice''s project without error';
  END IF;

  -- Admin state check after cross-user complete_project attempt:
  RESET ROLE;
  SELECT status, completed_at INTO v_status, v_completed_at FROM public.projects WHERE id = v_proj_alice;
  IF v_status <> 'active' OR v_completed_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: Alice''s project was completed by Bob';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_bob AND achievement_key = 'first_project_completed';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Bob was awarded first_project_completed on Alice''s data';
  END IF;

  RAISE NOTICE 'PASS [TEST 6]: Cross-user tenant isolation with state verification verified.';

  ---------------------------------------------------------------------
  -- TEST 7: Milestones limit (max 10) & idempotent achievements
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 7] Milestones limit & idempotent achievements ---';

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, start_date)
  VALUES (v_alice, 'Alice 10 Milestones Project', 15, 'UTC', 'active', v_today)
  RETURNING id INTO v_proj_limit;

  -- Insert 10 milestones (must all succeed)
  FOR i IN 1..10 LOOP
    INSERT INTO public.milestones (project_id, title, due_date)
    VALUES (v_proj_limit, 'Milestone Step ' || i, v_today + i)
    RETURNING id INTO v_ms_id;
  END LOOP;

  -- Verify exactly 10 milestones
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.milestones WHERE project_id = v_proj_limit;
  IF v_count <> 10 THEN
    RAISE EXCEPTION 'FAIL: Expected 10 milestones, got %', v_count;
  END IF;

  -- 11th milestone must be rejected (rewritten with v_ok flag)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    INSERT INTO public.milestones (project_id, title, due_date)
    VALUES (v_proj_limit, 'Milestone Step 11', v_today + 11);
  EXCEPTION
    WHEN SQLSTATE '22000' THEN
      IF SQLERRM LIKE '%MILESTONE_LIMIT_EXCEEDED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked 11th milestone: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%MILESTONE_LIMIT_EXCEEDED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked 11th milestone: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: 11th milestone insert succeeded without error (limit exceeded)';
  END IF;

  -- Complete milestone 10 via set_milestone_completed
  PERFORM public.set_milestone_completed(v_ms_id, true);

  RESET ROLE;
  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_alice AND achievement_key = 'first_milestone';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first_milestone count should be 1, got %', v_count;
  END IF;

  -- Add a qualifying log and complete the project via complete_project RPC
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  PERFORM public.save_daily_log(
    v_proj_limit,
    v_today,
    'Final sprint log completing the project challenge',
    'None',
    'Celebrate',
    60
  );

  v_summary := public.complete_project(v_proj_limit);
  IF v_summary->>'status' <> 'completed'
     OR (v_summary->>'duration')::int <> 15
     OR (v_summary->>'days_logged')::int < 1
     OR (v_summary->>'milestones_completed')::int < 1 THEN
    RAISE EXCEPTION 'FAIL: complete_project returned unexpected summary: %', v_summary;
  END IF;

  -- Verify 'first_project_completed' achievement awarded exactly once
  RESET ROLE;
  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_alice AND achievement_key = 'first_project_completed';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first_project_completed count should be 1, got %', v_count;
  END IF;

  -- Call complete_project again (idempotent, still exactly 1 achievement)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_alice::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_alice::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_summary := public.complete_project(v_proj_limit);

  RESET ROLE;
  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_alice AND achievement_key = 'first_project_completed';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first_project_completed count changed on second complete_project call';
  END IF;

  RAISE NOTICE 'PASS [TEST 7]: Milestones limit enforced and achievements awarded idempotently.';

  ---------------------------------------------------------------------
  -- TEST 8: Consent gate enforcement with admin state verification
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 8] Mandatory consent gate enforcement with state verification ---';

  -- Act as Eve (unconsented user)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_eve::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_eve::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 8a. Unconsented user blocked from inserting project (rewritten with v_ok flag and admin state check)
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, start_date)
    VALUES (v_eve, 'Eve Unconsented Project', 15, 'UTC', 'active', v_today);
  EXCEPTION
    WHEN SQLSTATE '42501' THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked unconsented project insert: %', SQLERRM;
    WHEN OTHERS THEN
      v_ok := TRUE;
      RAISE NOTICE '   Blocked unconsented project insert (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Unconsented user created project directly without error';
  END IF;

  -- Admin state check for 8a: Eve has no projects
  RESET ROLE;
  SELECT count(*) INTO v_count FROM public.projects WHERE user_id = v_eve;
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: Eve was able to persist a project without consent';
  END IF;

  -- 8b. Unconsented user blocked from set_milestone_completed RPC (rewritten with v_ok flag)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_eve::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_eve::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN
    PERFORM public.set_milestone_completed(v_ms_alice, true);
  EXCEPTION
    WHEN SQLSTATE '42501' THEN
      IF SQLERRM LIKE '%TERMS_NOT_ACCEPTED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked unconsented set_milestone_completed: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%TERMS_NOT_ACCEPTED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked unconsented set_milestone_completed: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Unconsented user executed set_milestone_completed without TERMS_NOT_ACCEPTED error';
  END IF;

  -- 8c. Unconsented user blocked from complete_project RPC (rewritten with v_ok flag)
  v_ok := FALSE;
  BEGIN
    PERFORM public.complete_project(v_proj_alice);
  EXCEPTION
    WHEN SQLSTATE '42501' THEN
      IF SQLERRM LIKE '%TERMS_NOT_ACCEPTED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked unconsented complete_project: %', SQLERRM;
      END IF;
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%TERMS_NOT_ACCEPTED%' THEN
        v_ok := TRUE;
        RAISE NOTICE '   Blocked unconsented complete_project: %', SQLERRM;
      END IF;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Unconsented user executed complete_project without TERMS_NOT_ACCEPTED error';
  END IF;

  -- 8d. Eve accepts terms via accept_terms('1.0', '1.0')
  PERFORM public.accept_terms('1.0', '1.0');

  -- 8e. Now consented, Eve can create project and milestones
  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, start_date)
  VALUES (v_eve, 'Eve Consented Project', 15, 'UTC', 'active', v_today)
  RETURNING id INTO v_proj_temp;

  INSERT INTO public.milestones (project_id, title, due_date)
  VALUES (v_proj_temp, 'Eve Consented Milestone', v_today + 3)
  RETURNING id INTO v_ms_id;

  -- Eve can complete milestone
  v_res := public.set_milestone_completed(v_ms_id, true);
  IF v_res->>'completed_at' IS NULL THEN
    RAISE EXCEPTION 'FAIL: Consented Eve failed to complete milestone';
  END IF;

  -- Eve can complete project
  v_summary := public.complete_project(v_proj_temp);
  IF v_summary->>'status' <> 'completed' THEN
    RAISE EXCEPTION 'FAIL: Consented Eve failed to complete project';
  END IF;

  RAISE NOTICE 'PASS [TEST 8]: Mandatory consent gate strictly enforced before and after acceptance.';

  ---------------------------------------------------------------------
  -- TEST 9: Achievement rules (empty projects, direct updates, qualifying log requirement)
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 9] Achievement rules: empty projects, direct updates, qualifying logs ---';

  -- Act as Carol (consented user, clean achievement slate)
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_carol::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_carol::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 9a. Empty project completed via complete_project: succeeds, but awards 0 badges
  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, start_date)
  VALUES (v_carol, 'Carol Empty Project', 15, 'UTC', 'active', v_today)
  RETURNING id INTO v_proj_empty;

  v_summary := public.complete_project(v_proj_empty);
  IF v_summary->>'status' <> 'completed' OR (v_summary->>'days_logged')::int <> 0 THEN
    RAISE EXCEPTION 'FAIL: complete_project on empty project returned unexpected summary: %', v_summary;
  END IF;

  -- Admin check: Carol has 0 first_project_completed achievements
  RESET ROLE;
  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_carol AND achievement_key = 'first_project_completed';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: first_project_completed awarded for empty project (count = %)', v_count;
  END IF;

  -- 9b. Direct status update on project: allowed to transition to completed, but awards 0 badges
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_carol::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_carol::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, start_date)
  VALUES (v_carol, 'Carol Direct Complete Project', 15, 'UTC', 'active', v_today)
  RETURNING id INTO v_proj_direct;

  -- Carol logs a qualifying log on this project
  PERFORM public.save_daily_log(
    v_proj_direct,
    v_today,
    'Carol qualifying log with more than 10 characters',
    NULL, NULL, 30
  );

  -- Carol directly updates status to completed
  UPDATE public.projects
  SET status = 'completed'
  WHERE id = v_proj_direct;

  -- Admin check: guard_project_integrity trigger did NOT award first_project_completed
  RESET ROLE;
  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_carol AND achievement_key = 'first_project_completed';
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: first_project_completed was awarded on direct UPDATE status = completed (count = %)', v_count;
  END IF;

  -- 9c. Complete project with qualifying log via complete_project: awards first_project_completed once
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_carol::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_carol::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, duration_days, timezone_name, status, start_date)
  VALUES (v_carol, 'Carol Qualifying Project', 15, 'UTC', 'active', v_today)
  RETURNING id INTO v_proj_qualifying;

  PERFORM public.save_daily_log(
    v_proj_qualifying,
    v_today,
    'Substantial task completed successfully today',
    NULL, NULL, 45
  );

  v_summary := public.complete_project(v_proj_qualifying);
  IF v_summary->>'status' <> 'completed' OR (v_summary->>'days_logged')::int <> 1 THEN
    RAISE EXCEPTION 'FAIL: complete_project with qualifying log returned unexpected summary: %', v_summary;
  END IF;

  -- Admin check: Carol earned exactly 1 first_project_completed achievement
  RESET ROLE;
  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_carol AND achievement_key = 'first_project_completed';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first_project_completed was not awarded (count = %)', v_count;
  END IF;

  -- Re-calling complete_project is idempotent: still exactly 1 achievement
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_carol::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_carol::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_summary := public.complete_project(v_proj_qualifying);

  RESET ROLE;
  SELECT count(*) INTO v_count
  FROM public.user_achievements
  WHERE user_id = v_carol AND achievement_key = 'first_project_completed';
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: first_project_completed count changed on idempotent complete_project call (count = %)', v_count;
  END IF;

  RAISE NOTICE 'PASS [TEST 9]: Achievement rules verified: empty project awards 0, direct update awards 0, qualifying log awards 1 idempotently.';

  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'ALL SPRINT 2B DATABASE & INTEGRITY TESTS PASSED';
  RAISE NOTICE '=====================================================';
END $$;

ROLLBACK;
