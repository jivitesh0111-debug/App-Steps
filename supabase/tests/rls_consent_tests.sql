-- =====================================================================
-- App Steps: Mandatory Consent Gate Verification Suite (Revised)
--
-- Run on the hosted DEV Supabase project (SQL Editor, as postgres).
-- Everything runs inside one transaction and is rolled back at the end.
--
-- Tests:
-- 1. Trigger test: GitHub-style user created via auth.users only (no manual profile insert).
--    Verifies display_name uses provider username (never real name or email prefix)
--    and consent fields are NULL.
-- 2. OAuth user with no username gets 'Builder' + short random suffix.
-- 3. Forged metadata timestamps and version numbers are ignored; now() stamped only with consent_confirmed = true.
-- 4. Unconsented user blocked from protected operations:
--    Every RPC denial checks for 'TERMS_NOT_ACCEPTED' in the error message, not only the error code.
-- 5. accept_terms rejects invalid versions, records consent using server time,
--    and calling accept_terms twice leaves the first timestamps unchanged.
-- 6. Consented user can perform all operations successfully.
-- =====================================================================

BEGIN;

DO $$
DECLARE
  v_owner UUID := gen_random_uuid();
  v_github_user UUID := gen_random_uuid();
  v_google_user UUID := gen_random_uuid();
  v_forger_user UUID := gen_random_uuid();
  v_legit_email_user UUID := gen_random_uuid();
  v_today DATE := (now() AT TIME ZONE 'UTC')::DATE;
  v_owner_proj UUID;
  v_user_proj UUID;
  v_user_proj_join UUID;
  v_user_proj_2 UUID;
  v_group_res JSONB;
  v_group_id UUID;
  v_invite_token TEXT;
  v_ok BOOLEAN;
  v_profile RECORD;
  v_count INTEGER;
  v_first_adult TIMESTAMPTZ;
  v_first_terms TIMESTAMPTZ;
  v_first_privacy TIMESTAMPTZ;
BEGIN
  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'APP STEPS: MANDATORY CONSENT GATE TEST SUITE';
  RAISE NOTICE '=====================================================';

  ---------------------------------------------------------------------
  -- SETUP (admin): Create owner with consent_confirmed = true and fixtures
  ---------------------------------------------------------------------
  RESET ROLE;

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES (
    v_owner, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'owner@test.local', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Owner Alice","timezone_name":"UTC","consent_confirmed":true}'::jsonb,
    now(), now()
  );

  -- Verify owner profile was created by handle_new_user trigger with consent
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_owner;
  IF v_profile IS NULL OR v_profile.adult_attested_at IS NULL THEN
    RAISE EXCEPTION 'FAIL: Owner profile was not created with consent by trigger';
  END IF;

  -- Act as owner to create project and challenge group
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_owner::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_owner, 'Owner 15 Day Project', 'Owner project for testing', 15, 'UTC', 'active', v_today + 2)
  RETURNING id INTO v_owner_proj;

  v_group_res := public.create_challenge_group(
    'Consent Test Challenge', 'Testing consent enforcement', 15, v_today + 2, 'UTC', v_owner_proj
  );
  v_group_id := (v_group_res->>'group_id')::UUID;
  v_invite_token := (v_group_res->>'invite_token');

  RESET ROLE;
  RAISE NOTICE '[SETUP] Consented owner and challenge group fixtures established.';

  ---------------------------------------------------------------------
  -- TEST 1: GitHub user created through auth.users ONLY (no manual profile insert)
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 1] Trigger test: GitHub user through auth.users only ---';

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES (
    v_github_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'octocat@github.local', '', now(),
    '{"provider":"github","providers":["github"]}'::jsonb,
    '{"user_name":"octocat","preferred_username":"octocat","full_name":"Mona Lisa Octocat"}'::jsonb,
    now(), now()
  );

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_github_user;
  IF NOT FOUND OR v_profile.id IS NULL THEN
    RAISE EXCEPTION 'FAIL: handle_new_user trigger did not create profile for GitHub user (profile row missing)';
  END IF;

  -- Must use provider username ('octocat'), NOT full_name or email prefix
  IF v_profile.display_name <> 'octocat' THEN
    RAISE EXCEPTION 'FAIL: Expected display_name "octocat", got: %', v_profile.display_name;
  END IF;

  -- Consent fields must be NULL
  IF v_profile.adult_attested_at IS NOT NULL
     OR v_profile.accepted_terms_at IS NOT NULL
     OR v_profile.accepted_privacy_at IS NOT NULL
     OR v_profile.accepted_terms_version IS NOT NULL
     OR v_profile.accepted_privacy_version IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: GitHub user profile must have NULL consent columns';
  END IF;

  RAISE NOTICE 'PASS [TEST 1]: Trigger created profile with provider username and NULL consent.';

  ---------------------------------------------------------------------
  -- TEST 2: OAuth user with no username gets 'Builder' + short random suffix
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 2] OAuth user with no username gets Builder-suffix ---';

  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES (
    v_google_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'johndoe@gmail.com', '', now(),
    '{"provider":"google","providers":["google"]}'::jsonb,
    '{"full_name":"John Doe","name":"John Doe"}'::jsonb,
    now(), now()
  );

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_google_user;
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'FAIL: Trigger did not create profile for Google user';
  END IF;

  -- Must NOT use "John Doe" or "johndoe"
  IF v_profile.display_name = 'John Doe' OR v_profile.display_name = 'johndoe' THEN
    RAISE EXCEPTION 'FAIL: Used real name or email prefix instead of fallback';
  END IF;

  -- Must start with 'Builder-' and length between 2 and 32
  IF v_profile.display_name NOT LIKE 'Builder-%' OR length(v_profile.display_name) < 2 OR length(v_profile.display_name) > 32 THEN
    RAISE EXCEPTION 'FAIL: Expected Builder-<suffix>, got: %', v_profile.display_name;
  END IF;

  RAISE NOTICE 'PASS [TEST 2]: Display name safely fell back to %', v_profile.display_name;

  ---------------------------------------------------------------------
  -- TEST 3: Forged metadata timestamps are ignored
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 3] Forged metadata timestamps & versions are ignored ---';

  -- 3a: Forger passes fake 2020 timestamps and version 99.0 without consent_confirmed
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES (
    v_forger_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'forger@test.local', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Forger","adult_attested_at":"2020-01-01T00:00:00Z","accepted_terms_at":"2020-01-01T00:00:00Z","accepted_privacy_at":"2020-01-01T00:00:00Z","accepted_terms_version":"99.0","accepted_privacy_version":"99.0"}'::jsonb,
    now(), now()
  );

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_forger_user;
  IF v_profile.adult_attested_at IS NOT NULL
     OR v_profile.accepted_terms_at IS NOT NULL
     OR v_profile.accepted_privacy_at IS NOT NULL
     OR v_profile.accepted_terms_version IS NOT NULL
     OR v_profile.accepted_privacy_version IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: Forged metadata timestamps/versions were not ignored!';
  END IF;

  -- 3b: User with consent_confirmed = true and forged 2020 timestamps & versions
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES (
    v_legit_email_user, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    'legit@test.local', '', now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"display_name":"Legit Signup","consent_confirmed":true,"adult_attested_at":"2020-01-01T00:00:00Z","accepted_terms_version":"99.0"}'::jsonb,
    now(), now()
  );

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_legit_email_user;
  -- Must use server now() within 5 seconds, NOT 2020
  IF ABS(EXTRACT(EPOCH FROM (v_profile.adult_attested_at - now()))) > 5 THEN
    RAISE EXCEPTION 'FAIL: adult_attested_at used forged timestamp instead of server now()';
  END IF;
  -- Must use allowed version constant '1.0', NOT '99.0'
  IF v_profile.accepted_terms_version <> '1.0' OR v_profile.accepted_privacy_version <> '1.0' THEN
    RAISE EXCEPTION 'FAIL: accepted_terms_version used forged version instead of constant 1.0';
  END IF;

  RAISE NOTICE 'PASS [TEST 3]: Forged timestamps and versions completely ignored.';

  ---------------------------------------------------------------------
  -- TEST 4: RPC denials check for TERMS_NOT_ACCEPTED in error message
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 4] RPC denials check for TERMS_NOT_ACCEPTED error message ---';

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_github_user::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_github_user::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 4a. Direct project insert must fail via projects_insert policy
  v_ok := FALSE;
  BEGIN
    INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status)
    VALUES (v_github_user, 'Unconsented Project', 'Should fail', 15, 'UTC', 'active');
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLSTATE = '42501');
    RAISE NOTICE '   4a: blocked project insert (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: Unconsented user was able to insert a project directly';
  END IF;

  -- 4b. save_daily_log must fail with SQLSTATE 42501 AND message containing TERMS_NOT_ACCEPTED
  v_ok := FALSE;
  BEGIN
    PERFORM public.save_daily_log(
      v_owner_proj, v_today, 'Logging without consent should fail', NULL, NULL, 30
    );
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLSTATE = '42501' AND SQLERRM LIKE '%TERMS_NOT_ACCEPTED%');
    RAISE NOTICE '   4b: blocked save_daily_log (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: save_daily_log did not raise TERMS_NOT_ACCEPTED with SQLSTATE 42501';
  END IF;

  -- 4c. create_challenge_group must fail with SQLSTATE 42501 AND message containing TERMS_NOT_ACCEPTED
  v_ok := FALSE;
  BEGIN
    PERFORM public.create_challenge_group(
      'Unconsented Group', 'Should fail', 15, v_today + 2, 'UTC', v_owner_proj
    );
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLSTATE = '42501' AND SQLERRM LIKE '%TERMS_NOT_ACCEPTED%');
    RAISE NOTICE '   4c: blocked create_challenge_group (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: create_challenge_group did not raise TERMS_NOT_ACCEPTED with SQLSTATE 42501';
  END IF;

  -- 4d. join_challenge_group must fail with SQLSTATE 42501 AND message containing TERMS_NOT_ACCEPTED
  v_ok := FALSE;
  BEGIN
    PERFORM public.join_challenge_group(v_invite_token, v_owner_proj);
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLSTATE = '42501' AND SQLERRM LIKE '%TERMS_NOT_ACCEPTED%');
    RAISE NOTICE '   4d: blocked join_challenge_group (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: join_challenge_group did not raise TERMS_NOT_ACCEPTED with SQLSTATE 42501';
  END IF;

  -- 4e. Direct update of consent columns must fail via column privileges
  v_ok := FALSE;
  BEGIN
    UPDATE public.profiles
    SET adult_attested_at = now(),
        accepted_terms_at = now(),
        accepted_privacy_at = now()
    WHERE id = v_github_user;
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLSTATE = '42501');
    RAISE NOTICE '   4e: blocked direct consent column update (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: User was able to directly update consent columns on profiles';
  END IF;

  -- Admin check: verify no state changed
  RESET ROLE;
  SELECT COUNT(*) INTO v_count FROM public.projects WHERE user_id = v_github_user;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL: Project was created despite unconsented block'; END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE id = v_github_user;
  IF v_profile.adult_attested_at IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: Consent columns were modified directly';
  END IF;

  RAISE NOTICE 'PASS [TEST 4]: All RPCs raised TERMS_NOT_ACCEPTED (SQLSTATE 42501).';

  ---------------------------------------------------------------------
  -- TEST 5: accept_terms validation & idempotency (calling twice leaves timestamps unchanged)
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 5] accept_terms version validation & timestamp immutability ---';

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_github_user::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_github_user::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 5a: Invalid terms version must be rejected
  v_ok := FALSE;
  BEGIN
    PERFORM public.accept_terms('2.0', '1.0');
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLSTATE = '22000' AND SQLERRM LIKE '%INVALID_TERMS_VERSION%');
    RAISE NOTICE '   5a: blocked invalid version (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN
    RAISE EXCEPTION 'FAIL: accept_terms accepted an invalid version';
  END IF;

  -- 5b: Valid call succeeds and stamps server now()
  PERFORM public.accept_terms('1.0', '1.0');

  RESET ROLE;
  SELECT adult_attested_at, accepted_terms_at, accepted_privacy_at
  INTO v_first_adult, v_first_terms, v_first_privacy
  FROM public.profiles WHERE id = v_github_user;

  IF v_first_adult IS NULL OR v_first_terms IS NULL OR v_first_privacy IS NULL THEN
    RAISE EXCEPTION 'FAIL: accept_terms did not record consent';
  END IF;
  IF ABS(EXTRACT(EPOCH FROM (v_first_adult - now()))) > 5 THEN
    RAISE EXCEPTION 'FAIL: adult_attested_at did not use server time';
  END IF;

  -- 5c: Calling accept_terms a second time must leave the earlier timestamps unchanged.
  -- Since now() is constant in a single transaction, set timestamps to 2020-01-01 as admin first.
  RESET ROLE;
  UPDATE public.profiles
  SET adult_attested_at = '2020-01-01 00:00:00+00'::TIMESTAMPTZ,
      accepted_terms_at = '2020-01-01 00:00:00+00'::TIMESTAMPTZ,
      accepted_privacy_at = '2020-01-01 00:00:00+00'::TIMESTAMPTZ
  WHERE id = v_github_user;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_github_user::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_github_user::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  PERFORM public.accept_terms('1.0', '1.0');

  RESET ROLE;
  SELECT adult_attested_at, accepted_terms_at, accepted_privacy_at
  INTO v_profile
  FROM public.profiles WHERE id = v_github_user;

  IF v_profile.adult_attested_at <> '2020-01-01 00:00:00+00'::TIMESTAMPTZ
     OR v_profile.accepted_terms_at <> '2020-01-01 00:00:00+00'::TIMESTAMPTZ
     OR v_profile.accepted_privacy_at <> '2020-01-01 00:00:00+00'::TIMESTAMPTZ THEN
    RAISE EXCEPTION 'FAIL: Second call to accept_terms overwrote existing consent timestamps!';
  END IF;

  RAISE NOTICE 'PASS [TEST 5]: accept_terms enforces version and preserves initial timestamps on second call.';

  ---------------------------------------------------------------------
  -- TEST 6: Consented user operations succeed
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 6] Consented user operations succeed ---';

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_github_user::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_github_user::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- 6a: Create project succeeds
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_github_user, 'Consented User Project', 'Active project for logging', 15, 'UTC', 'active', v_today)
  RETURNING id INTO v_user_proj;

  IF v_user_proj IS NULL THEN
    RAISE EXCEPTION 'FAIL: Consented user could not insert project';
  END IF;

  -- 6b: save_daily_log succeeds
  PERFORM public.save_daily_log(
    v_user_proj, v_today, 'Successfully saving daily log after consent given', NULL, NULL, 60
  );

  -- 6c: join_challenge_group succeeds with project matching group start date (v_today + 2)
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_github_user, 'Joining Project for Group', 'Project to participate', 15, 'UTC', 'active', v_today + 2)
  RETURNING id INTO v_user_proj_join;

  PERFORM public.join_challenge_group(v_invite_token, v_user_proj_join);

  -- 6d: create_challenge_group succeeds with second project matching group start date (v_today + 2)
  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_github_user, 'Second Project for New Group', 'Project to lead', 15, 'UTC', 'active', v_today + 2)
  RETURNING id INTO v_user_proj_2;

  PERFORM public.create_challenge_group(
    'Consented Group Creation', 'Group created by user', 15, v_today + 2, 'UTC', v_user_proj_2
  );

  -- Admin verification
  RESET ROLE;
  SELECT COUNT(*) INTO v_count FROM public.daily_logs dl
  JOIN public.projects p ON p.id = dl.project_id
  WHERE p.user_id = v_github_user;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'FAIL: Daily log was not recorded for consented user';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.group_members WHERE user_id = v_github_user;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'FAIL: Expected 2 memberships (1 joined, 1 owned) for consented user, found %', v_count;
  END IF;

  RAISE NOTICE 'PASS [TEST 6]: Consented user successfully created projects, saved logs, joined and created groups.';

  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'ALL CONSENT GATE VERIFICATION TESTS PASSED.';
  RAISE NOTICE '=====================================================';
END $$;

-- Rollback entire test transaction cleanly
ROLLBACK;
