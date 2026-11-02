-- =====================================================================
-- App Steps: RLS and security verification suite (v2)
--
-- Run on the hosted DEV Supabase project only (SQL Editor, as postgres).
-- Everything runs inside one transaction and is rolled back at the end.
--
-- WHY v2: the SQL Editor runs as a superuser, and superusers bypass RLS.
-- Setting request.jwt.claim.sub only changes what auth.uid() returns; it does
-- NOT change the database role. Every "act as a user" step below therefore
-- does RESET ROLE, sets the JWT claims, then SET LOCAL ROLE authenticated.
-- Admin steps (fixtures, simulated states) use RESET ROLE.
--
-- DENIAL TESTS check STATE, not error codes: the attempt is made (errors
-- are swallowed and printed), then the data is re-read as admin to prove
-- nothing changed. This avoids passing or failing because of an error name.
--
-- Apply migrations 000001 to 000007 (including the security patch) first.
-- =====================================================================

BEGIN;

DO $$
DECLARE
  v_a UUID := gen_random_uuid();
  v_b UUID := gen_random_uuid();
  v_c UUID := gen_random_uuid();
  v_today DATE := (now() AT TIME ZONE 'America/New_York')::DATE;
  v_proj_a UUID;
  v_proj_b UUID;
  v_proj_a_group UUID;
  v_proj_b_group UUID;
  v_log_a UUID;
  v_ms_a UUID;
  v_group_id UUID;
  v_res JSONB;
  v_json JSONB;
  v_item JSONB;
  v_before JSONB;
  v_after JSONB;
  v_token TEXT;
  v_token2 TEXT;
  v_txt TEXT;
  v_n INTEGER;
  v_ok BOOLEAN;
  v_bool BOOLEAN;
BEGIN
  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'APP STEPS RLS & SECURITY VERIFICATION SUITE (v2)';
  RAISE NOTICE '=====================================================';

  ---------------------------------------------------------------------
  -- TEST 0: Static privilege, RLS and function-hardening checks (admin)
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 0] Static privilege and function checks ---';
  RESET ROLE;

  -- RLS enabled on every public table
  SELECT string_agg(c.relname, ', ') INTO v_txt
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;
  IF v_txt IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: RLS is not enabled on: %', v_txt;
  END IF;

  -- anon has no table privileges at all
  SELECT string_agg(c.relname, ', ') INTO v_txt
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v')
    AND (has_table_privilege('anon', c.oid, 'SELECT')
      OR has_table_privilege('anon', c.oid, 'INSERT')
      OR has_table_privilege('anon', c.oid, 'UPDATE')
      OR has_table_privilege('anon', c.oid, 'DELETE'));
  IF v_txt IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: anon has table privileges on: %', v_txt;
  END IF;

  -- No direct client writes where only functions may write
  IF has_table_privilege('authenticated', 'public.daily_logs', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: authenticated can INSERT directly into daily_logs (must use save_daily_log)';
  END IF;
  IF has_table_privilege('authenticated', 'public.group_members', 'INSERT')
     OR has_table_privilege('authenticated', 'public.group_members', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL: authenticated can INSERT or DELETE group_members directly';
  END IF;
  IF has_table_privilege('authenticated', 'public.challenge_groups', 'INSERT')
     OR has_table_privilege('authenticated', 'public.challenge_groups', 'DELETE')
     OR has_any_column_privilege('authenticated', 'public.challenge_groups', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated can write challenge_groups directly';
  END IF;
  IF has_table_privilege('authenticated', 'public.user_achievements', 'INSERT')
     OR has_table_privilege('authenticated', 'public.user_achievements', 'DELETE')
     OR has_any_column_privilege('authenticated', 'public.user_achievements', 'UPDATE') THEN
    RAISE EXCEPTION 'FAIL: authenticated can write user_achievements directly';
  END IF;

  -- group_members: protected columns must not be updatable by clients
  FOREACH v_txt IN ARRAY ARRAY['group_id','user_id','project_id','role','left_at','joined_at',
                               'final_days_logged','final_milestones_completed','final_rank','finalized_at']
  LOOP
    IF has_column_privilege('authenticated', 'public.group_members', v_txt, 'UPDATE') THEN
      RAISE EXCEPTION 'FAIL: authenticated can UPDATE group_members.%', v_txt;
    END IF;
  END LOOP;

  -- Privileged functions must not be callable by clients
  IF has_function_privilege('authenticated', 'public.delete_user_data(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.delete_user_data(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: delete_user_data is executable by authenticated or anon';
  END IF;

  -- Every SECURITY DEFINER function must pin search_path
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO v_txt
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prosecdef
    AND NOT EXISTS (SELECT 1 FROM unnest(COALESCE(p.proconfig, ARRAY[]::text[])) cfg
                    WHERE cfg LIKE 'search_path=%');
  IF v_txt IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: SECURITY DEFINER functions without a fixed search_path: %', v_txt;
  END IF;

  -- anon must not execute any SECURITY DEFINER function (trigger functions excluded)
  SELECT string_agg(p.oid::regprocedure::text, ', ') INTO v_txt
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prosecdef
    AND p.prorettype <> 'trigger'::regtype
    AND has_function_privilege('anon', p.oid, 'EXECUTE');
  IF v_txt IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: anon can execute SECURITY DEFINER functions: %', v_txt;
  END IF;

  -- Advisory checks (warnings, not failures)
  IF has_function_privilege('authenticated', 'public.sync_group_lifecycle(uuid)', 'EXECUTE') THEN
    RAISE WARNING 'ADVISORY: sync_group_lifecycle is callable by signed-in users; revoke it so only other functions call it';
  END IF;
  IF has_column_privilege('authenticated', 'public.challenge_groups', 'invite_token_hash', 'SELECT') THEN
    RAISE WARNING 'ADVISORY: members can read challenge_groups.invite_token_hash; consider revoking column SELECT';
  END IF;
  IF has_any_column_privilege('authenticated', 'public.daily_logs', 'UPDATE') THEN
    RAISE WARNING 'ADVISORY: clients can UPDATE daily_logs directly; behavior is tested in TEST 2, but save_daily_log-only is safer';
  END IF;

  RAISE NOTICE 'PASS [TEST 0]: RLS on, anon locked out, direct writes closed, functions hardened.';

  ---------------------------------------------------------------------
  -- SETUP (admin): three test users and profiles
  ---------------------------------------------------------------------
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at
  ) VALUES
    (v_a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'alice@test.local', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Alice Builder","timezone_name":"America/New_York"}'::jsonb, now(), now()),
    (v_b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bob@test.local', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Bob Challenger","timezone_name":"America/New_York"}'::jsonb, now(), now()),
    (v_c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'charlie@test.local', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{"display_name":"Charlie NonMember","timezone_name":"America/New_York"}'::jsonb, now(), now())
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.profiles (
    id, display_name, timezone_name, adult_attested_at,
    accepted_terms_version, accepted_terms_at,
    accepted_privacy_version, accepted_privacy_at
  ) VALUES
    (v_a, 'Alice Builder', 'America/New_York', now(), '1.0', now(), '1.0', now()),
    (v_b, 'Bob Challenger', 'America/New_York', now(), '1.0', now(), '1.0', now()),
    (v_c, 'Charlie NonMember', 'America/New_York', now(), '1.0', now(), '1.0', now())
  ON CONFLICT (id) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    timezone_name = EXCLUDED.timezone_name,
    adult_attested_at = EXCLUDED.adult_attested_at,
    accepted_terms_version = EXCLUDED.accepted_terms_version,
    accepted_terms_at = EXCLUDED.accepted_terms_at,
    accepted_privacy_version = EXCLUDED.accepted_privacy_version,
    accepted_privacy_at = EXCLUDED.accepted_privacy_at,
    updated_at = now();

  RAISE NOTICE '[SETUP] Created Alice (A), Bob (B) and Charlie (C).';

  ---------------------------------------------------------------------
  -- TEST 1: Cross-user tenant isolation
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 1] Cross-user tenant isolation ---';

  -- act as Alice
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_a, 'Alice React Native App', 'Building mobile client', 15, 'America/New_York', 'active', v_today)
  RETURNING id INTO v_proj_a;

  v_res := public.save_daily_log(v_proj_a, v_today, 'Setup auth flows and navigation scaffolding', 'None', 'Build UI', 120);
  v_log_a := (v_res->>'id')::UUID;

  INSERT INTO public.milestones (project_id, title, description, due_date)
  VALUES (v_proj_a, 'Auth Flow Complete', 'Sign up, sign in, verify email working', v_today + 3)
  RETURNING id INTO v_ms_a;

  SELECT COUNT(*) INTO v_n FROM public.projects WHERE id = v_proj_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Alice cannot see her own project'; END IF;
  SELECT COUNT(*) INTO v_n FROM public.daily_logs WHERE id = v_log_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Alice cannot see her own log'; END IF;
  SELECT COUNT(*) INTO v_n FROM public.milestones WHERE id = v_ms_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Alice cannot see her own milestone'; END IF;

  -- act as Bob
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_b, 'Bob Rust Backend', 'High performance API', 15, 'America/New_York', 'active', v_today)
  RETURNING id INTO v_proj_b;

  SELECT COUNT(*) INTO v_n FROM public.projects WHERE id = v_proj_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: Bob can read Alice''s project (RLS breach)'; END IF;
  SELECT COUNT(*) INTO v_n FROM public.daily_logs WHERE id = v_log_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: Bob can read Alice''s log (RLS breach)'; END IF;
  SELECT COUNT(*) INTO v_n FROM public.milestones WHERE id = v_ms_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: Bob can read Alice''s milestone (RLS breach)'; END IF;

  -- Bob tries to modify and delete Alice's data (errors are fine, state is checked below)
  BEGIN UPDATE public.projects SET name = 'Hacked Name' WHERE id = v_proj_a;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN DELETE FROM public.daily_logs WHERE id = v_log_a;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN DELETE FROM public.milestones WHERE id = v_ms_a;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN DELETE FROM public.projects WHERE id = v_proj_a;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;

  -- Bob tries to write a log into Alice's project through the function
  v_ok := FALSE;
  BEGIN
    PERFORM public.save_daily_log(v_proj_a, v_today, 'Bob writing into Alice project', NULL, NULL, NULL);
  EXCEPTION WHEN OTHERS THEN
    v_ok := (SQLERRM LIKE '%PROJECT_NOT_OWNED%' OR SQLSTATE = '42501');
    RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: save_daily_log accepted a project the caller does not own'; END IF;

  -- verify as admin that nothing of Alice's changed
  RESET ROLE;
  SELECT name INTO v_txt FROM public.projects WHERE id = v_proj_a;
  IF v_txt IS DISTINCT FROM 'Alice React Native App' THEN
    RAISE EXCEPTION 'FAIL: Alice''s project was changed or deleted by Bob (name now %)', v_txt;
  END IF;
  SELECT COUNT(*) INTO v_n FROM public.daily_logs WHERE project_id = v_proj_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Alice''s logs were altered by Bob (count %)', v_n; END IF;
  SELECT COUNT(*) INTO v_n FROM public.milestones WHERE id = v_ms_a;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Alice''s milestone was deleted by Bob'; END IF;

  RAISE NOTICE 'PASS [TEST 1]: Cross-user isolation holds for projects, logs and milestones.';

  ---------------------------------------------------------------------
  -- TEST 2: No forged, backfilled or tampered logs
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 2] Forged, backfilled and tampered logs ---';

  -- act as Alice
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  -- (a) direct insert with a forged created_at
  BEGIN
    INSERT INTO public.daily_logs (project_id, work_date, what_completed, created_at)
    VALUES (v_proj_a, v_today - 1, 'Forged timestamp attempt to backfill', '2021-01-01 00:00:00+00'::timestamptz);
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;

  -- (b) direct insert backfilling yesterday with a normal timestamp
  BEGIN
    INSERT INTO public.daily_logs (project_id, work_date, what_completed)
    VALUES (v_proj_a, v_today - 1, 'Plain direct backfill attempt');
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;

  -- (c) tamper with the dates of the existing log
  BEGIN
    UPDATE public.daily_logs
    SET work_date = work_date - 3, created_at = created_at - interval '3 days'
    WHERE id = v_log_a;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;

  -- (d) backfill through the function: must be rejected
  v_ok := FALSE;
  BEGIN
    PERFORM public.save_daily_log(v_proj_a, v_today - 1, 'Function backfill attempt for yesterday', NULL, NULL, NULL);
  EXCEPTION WHEN OTHERS THEN
    v_ok := TRUE;
    RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM;
  END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: save_daily_log accepted a backfilled date'; END IF;

  -- verify as admin
  RESET ROLE;
  SELECT COUNT(*) INTO v_n FROM public.daily_logs WHERE project_id = v_proj_a AND work_date <> v_today;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: a backfilled or forged log exists for Alice''s project (% rows)', v_n; END IF;
  SELECT COUNT(*) INTO v_n FROM public.daily_logs WHERE created_at < now() - interval '1 day' AND project_id = v_proj_a;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: a log with a forged created_at exists'; END IF;
  SELECT COUNT(*) INTO v_n FROM public.daily_logs WHERE id = v_log_a AND work_date = v_today;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: the original log''s date was tampered with'; END IF;

  RAISE NOTICE 'PASS [TEST 2]: No forged, backfilled or tampered logs can be created.';

  ---------------------------------------------------------------------
  -- TEST 3: Group creation and non-member protection
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 3] Group creation and guessed-ID protection ---';

  -- act as Alice
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_a, 'Alice Group Project', 'Building mobile client in group', 15, 'America/New_York', 'active', v_today + 2)
  RETURNING id INTO v_proj_a_group;

  v_res := public.create_challenge_group(
    'October Builders Sprint', '15 days of focused building',
    15, v_today + 2, 'America/New_York', v_proj_a_group);
  v_group_id := (v_res->>'group_id')::UUID;
  v_token := v_res->>'invite_token';
  IF v_token IS NULL OR length(v_token) < 32 THEN
    RAISE EXCEPTION 'FAIL: create_challenge_group did not return a strong invite token';
  END IF;

  SELECT COUNT(*) INTO v_n FROM public.group_members
  WHERE group_id = v_group_id AND user_id = v_a AND role = 'owner' AND left_at IS NULL;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: owner membership not created'; END IF;

  -- act as Charlie (non-member)
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_c::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  SELECT COUNT(*) INTO v_n FROM public.challenge_groups WHERE id = v_group_id;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: non-member can read challenge_groups by guessed ID'; END IF;
  SELECT COUNT(*) INTO v_n FROM public.group_members WHERE group_id = v_group_id;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: non-member can read the group roster'; END IF;

  v_ok := FALSE;
  BEGIN PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: get_group_leaderboard did not reject a non-member'; END IF;

  v_ok := FALSE;
  BEGIN PERFORM public.get_group_overview(v_group_id);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: get_group_overview did not reject a non-member'; END IF;

  -- direct self-insert into the group
  BEGIN
    INSERT INTO public.group_members (group_id, user_id, role) VALUES (v_group_id, v_c, 'member');
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;

  -- try to join someone else's project through the function
  BEGIN
    PERFORM public.join_challenge_group(v_token, v_proj_a);
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;

  RESET ROLE;
  SELECT COUNT(*) INTO v_n FROM public.group_members WHERE group_id = v_group_id AND user_id = v_c;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: Charlie got into the group without a valid join'; END IF;

  RAISE NOTICE 'PASS [TEST 3]: Non-members cannot read, join directly, or use another user''s project.';

  ---------------------------------------------------------------------
  -- TEST 4: Invite preview and join flow
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 4] Invite preview and join ---';

  -- act as Bob
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_item := public.preview_group_invite(v_token);
  IF (v_item->>'group_id')::UUID <> v_group_id THEN
    RAISE EXCEPTION 'FAIL: invite preview returned the wrong group';
  END IF;

  INSERT INTO public.projects (user_id, name, description, duration_days, timezone_name, status, start_date)
  VALUES (v_b, 'Bob Group Project', 'High performance API in group', 15, 'America/New_York', 'active', v_today + 2)
  RETURNING id INTO v_proj_b_group;

  PERFORM public.join_challenge_group(v_token, v_proj_b_group);

  SELECT COUNT(*) INTO v_n FROM public.group_members
  WHERE group_id = v_group_id AND user_id = v_b AND left_at IS NULL;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Bob did not join the group'; END IF;

  v_ok := FALSE;
  BEGIN PERFORM public.join_challenge_group(v_token, v_proj_b_group);
  EXCEPTION WHEN OTHERS THEN v_ok := TRUE; RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: Bob could join the same group twice'; END IF;

  RAISE NOTICE 'PASS [TEST 4]: Invite preview and join work; double join is rejected.';

  ---------------------------------------------------------------------
  -- TEST 5: list_my_groups and get_group_overview
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 5] list_my_groups and get_group_overview ---';

  -- act as Alice
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_json := public.list_my_groups();
  SELECT elem INTO v_item
  FROM jsonb_array_elements(v_json) elem
  WHERE (elem->>'group_id')::UUID = v_group_id;
  IF v_item IS NULL THEN RAISE EXCEPTION 'FAIL: list_my_groups did not return Alice''s group'; END IF;
  IF (v_item->>'member_count')::INTEGER <> 2 THEN
    RAISE EXCEPTION 'FAIL: list_my_groups member_count expected 2, got %', v_item->>'member_count';
  END IF;

  v_item := public.get_group_overview(v_group_id);
  IF (v_item->>'id')::UUID <> v_group_id THEN RAISE EXCEPTION 'FAIL: overview returned the wrong group'; END IF;
  IF v_item->>'my_role' <> 'owner' THEN RAISE EXCEPTION 'FAIL: Alice should be owner, got %', v_item->>'my_role'; END IF;
  IF v_item->>'owner_display_name' <> 'Alice Builder' THEN RAISE EXCEPTION 'FAIL: owner_display_name wrong'; END IF;
  IF (v_item->>'member_count')::INTEGER <> 2 THEN RAISE EXCEPTION 'FAIL: overview member_count expected 2'; END IF;

  -- act as Bob
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_item := public.get_group_overview(v_group_id);
  IF v_item->>'my_role' <> 'member' THEN RAISE EXCEPTION 'FAIL: Bob should be member, got %', v_item->>'my_role'; END IF;

  RAISE NOTICE 'PASS [TEST 5]: list_my_groups and get_group_overview return correct data.';

  ---------------------------------------------------------------------
  -- TEST 6: Members cannot rewrite membership, groups or achievements
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 6] Direct writes to membership, groups and achievements ---';
  -- still acting as Bob

  BEGIN UPDATE public.group_members SET role = 'owner' WHERE user_id = v_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN UPDATE public.group_members SET left_at = now() WHERE user_id = v_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN UPDATE public.group_members SET project_id = v_proj_a WHERE user_id = v_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN UPDATE public.group_members SET final_rank = 1, final_days_logged = 99 WHERE user_id = v_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN DELETE FROM public.group_members WHERE user_id = v_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN UPDATE public.challenge_groups SET name = 'Hijacked', owner_id = v_b WHERE id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  BEGIN INSERT INTO public.user_achievements (user_id, achievement_key) VALUES (v_b, 'first_group_completed');
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;

  -- the owner also must not edit the group table directly
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  BEGIN UPDATE public.challenge_groups SET max_members = 500, status = 'completed' WHERE id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;

  -- verify as admin that nothing changed
  RESET ROLE;
  SELECT COUNT(*) INTO v_n FROM public.group_members
  WHERE user_id = v_b AND group_id = v_group_id AND role = 'member' AND left_at IS NULL
    AND project_id = v_proj_b_group AND final_rank IS NULL AND final_days_logged IS NULL;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Bob''s membership row was changed or deleted by a direct write'; END IF;
  SELECT COUNT(*) INTO v_n FROM public.challenge_groups
  WHERE id = v_group_id AND owner_id = v_a AND name = 'October Builders Sprint'
    AND max_members <= 10 AND status = 'upcoming';
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: the group row was changed by a direct write'; END IF;
  SELECT COUNT(*) INTO v_n FROM public.user_achievements
  WHERE user_id = v_b AND achievement_key = 'first_group_completed';
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: Bob gave himself an achievement'; END IF;

  -- legitimate edit: Bob toggles milestone sharing (advisory if moved behind a function)
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  BEGIN UPDATE public.group_members SET share_milestones = true WHERE user_id = v_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   share_milestones direct update blocked (%): %', SQLSTATE, SQLERRM; END;
  RESET ROLE;
  SELECT share_milestones INTO v_bool FROM public.group_members WHERE user_id = v_b AND group_id = v_group_id;
  IF v_bool IS NOT TRUE THEN
    RAISE WARNING 'ADVISORY: members cannot toggle share_milestones directly; make sure a function provides this';
  END IF;

  RAISE NOTICE 'PASS [TEST 6]: Membership, group and achievement tables cannot be rewritten directly.';

  ---------------------------------------------------------------------
  -- TEST 7: Invite failure states and rotation
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 7] Invite failures and rotation ---';

  -- act as Charlie: invalid token
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_c::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN PERFORM public.preview_group_invite('bad_token_1234567890abcdef');
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%INVITE_INVALID%'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: invalid token was not rejected with INVITE_INVALID'; END IF;

  -- act as Bob: a non-owner cannot rotate
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN PERFORM public.rotate_group_invite(v_group_id);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%NOT_GROUP_OWNER%' OR SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: a non-owner was able to rotate the invite'; END IF;

  -- act as Alice: owner rotates
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_item := public.rotate_group_invite(v_group_id);
  v_token2 := v_item->>'invite_token';
  IF v_token2 IS NULL OR v_token2 = v_token THEN
    RAISE EXCEPTION 'FAIL: rotate_group_invite did not return a new token';
  END IF;

  -- act as Charlie: old token dead, new token alive
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_c::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN PERFORM public.preview_group_invite(v_token);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%INVITE_INVALID%'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: the old invite token still works after rotation'; END IF;

  v_item := public.preview_group_invite(v_token2);
  IF (v_item->>'group_id')::UUID <> v_group_id THEN RAISE EXCEPTION 'FAIL: the new token does not resolve to the group'; END IF;

  -- expired invite (admin forces expiry)
  RESET ROLE;
  UPDATE public.challenge_groups SET invite_expires_at = now() - interval '1 minute' WHERE id = v_group_id;

  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_c::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_ok := FALSE;
  BEGIN PERFORM public.preview_group_invite(v_token2);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%INVITE_EXPIRED%'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: an expired invite was not rejected with INVITE_EXPIRED'; END IF;

  v_ok := FALSE;
  BEGIN PERFORM public.join_challenge_group(v_token2, v_proj_b);
  EXCEPTION WHEN OTHERS THEN v_ok := TRUE; RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: joining with an expired invite did not raise an error'; END IF;

  RESET ROLE;
  SELECT COUNT(*) INTO v_n FROM public.group_members WHERE group_id = v_group_id AND user_id = v_c;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: Charlie joined using an expired invite'; END IF;
  UPDATE public.challenge_groups SET invite_expires_at = now() + interval '1 day' WHERE id = v_group_id;

  RAISE NOTICE 'PASS [TEST 7]: Invalid, rotated and expired invites fail safely; only the owner can rotate.';

  ---------------------------------------------------------------------
  -- TEST 8: Departed member loses access and cannot come back
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 8] Departed member revocation ---';

  -- act as Bob
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  PERFORM public.leave_group(v_group_id);

  SELECT COUNT(*) INTO v_n FROM public.challenge_groups WHERE id = v_group_id;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: departed Bob can still read the group'; END IF;

  v_ok := FALSE;
  BEGIN PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: departed Bob can still read the leaderboard'; END IF;

  -- Bob tries to re-activate himself directly, and through the invite
  BEGIN UPDATE public.group_members SET left_at = NULL, project_id = v_proj_b_group WHERE user_id = v_b AND group_id = v_group_id;
  EXCEPTION WHEN OTHERS THEN RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  v_ok := FALSE;
  BEGIN PERFORM public.join_challenge_group(v_token2, v_proj_b_group);
  EXCEPTION WHEN OTHERS THEN v_ok := TRUE; RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: a departed member was able to rejoin'; END IF;

  RESET ROLE;
  SELECT COUNT(*) INTO v_n FROM public.group_members
  WHERE group_id = v_group_id AND user_id = v_b AND left_at IS NOT NULL AND project_id IS NULL;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Bob''s departure was reversed or his project was not unlinked'; END IF;

  -- act as Alice: departed rows are hidden
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  SELECT COUNT(*) INTO v_n FROM public.group_members WHERE group_id = v_group_id AND user_id = v_b;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: Alice can still see departed Bob''s row'; END IF;

  RAISE NOTICE 'PASS [TEST 8]: Departed members lose access immediately and cannot rejoin.';

  ---------------------------------------------------------------------
  -- TEST 9: Ownerless group does not leak to outsiders
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 9] Ownerless group leaderboard ---';

  RESET ROLE;
  UPDATE public.challenge_groups SET owner_id = NULL WHERE id = v_group_id;

  -- Charlie (never a member) and Bob (departed) must both be rejected
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_c::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_c::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  v_ok := FALSE;
  BEGIN PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: a non-member can read an ownerless group''s leaderboard'; END IF;

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_b::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  v_ok := FALSE;
  BEGIN PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%NOT_GROUP_MEMBER%' OR SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: a departed member can read an ownerless group''s leaderboard'; END IF;

  -- Alice is still an active member and must still be able to read it
  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;
  v_json := public.get_group_leaderboard(v_group_id);
  IF jsonb_array_length(v_json) <> 1 THEN
    RAISE EXCEPTION 'FAIL: an active member could not read the ownerless group leaderboard';
  END IF;

  RESET ROLE;
  UPDATE public.challenge_groups SET owner_id = v_a WHERE id = v_group_id;

  RAISE NOTICE 'PASS [TEST 9]: Ownerless groups are readable only by active members.';

  ---------------------------------------------------------------------
  -- TEST 10: Finalization scores the window correctly and is idempotent
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 10] Finalization window and idempotency ---';
  RESET ROLE;

  -- move the group and Alice's linked project into a window that ended yesterday (15 days: end = start + 14)
  UPDATE public.challenge_groups
  SET start_date = v_today - 15, end_date = v_today - 1, status = 'active'
  WHERE id = v_group_id;

  ALTER TABLE public.projects DISABLE TRIGGER USER;
  UPDATE public.projects
  SET start_date = v_today - 15
  WHERE id = v_proj_a_group;
  ALTER TABLE public.projects ENABLE TRIGGER USER;

  -- fixtures: 3 logs inside the window, 1 log the day before the window starts.
  -- Alice's real log from TEST 1 is today, which is after the window.
  BEGIN
    INSERT INTO public.daily_logs (project_id, work_date, what_completed, created_at)
    SELECT v_proj_a_group, d, 'Fixture log for window test',
           (d::timestamp + time '12:00') AT TIME ZONE 'America/New_York'
    FROM unnest(ARRAY[v_today - 12, v_today - 11, v_today - 10, v_today - 16]) AS d;
  EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE '   fixture insert hit a trigger (%); retrying with triggers disabled', SQLERRM;
    SET LOCAL session_replication_role = replica;
    INSERT INTO public.daily_logs (project_id, work_date, what_completed, created_at)
    SELECT v_proj_a_group, d, 'Fixture log for window test',
           (d::timestamp + time '12:00') AT TIME ZONE 'America/New_York'
    FROM unnest(ARRAY[v_today - 12, v_today - 11, v_today - 10, v_today - 16]) AS d;
    SET LOCAL session_replication_role = DEFAULT;
  END;

  PERFORM public.sync_group_lifecycle(v_group_id);

  SELECT status::text INTO v_txt FROM public.challenge_groups WHERE id = v_group_id;
  IF v_txt <> 'completed' THEN RAISE EXCEPTION 'FAIL: group should be completed, status is %', v_txt; END IF;

  SELECT jsonb_build_object('days', final_days_logged, 'rank', final_rank,
                            'fin', finalized_at, 'proj', project_id)
  INTO v_before
  FROM public.group_members WHERE group_id = v_group_id AND user_id = v_a;

  IF (v_before->>'days')::INTEGER IS DISTINCT FROM 3 THEN
    RAISE EXCEPTION 'FAIL: expected 3 scored days (window boundary), got %', v_before->>'days';
  END IF;
  IF (v_before->>'rank')::INTEGER IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'FAIL: expected rank 1, got %', v_before->>'rank';
  END IF;

  -- departed members are not ranked
  SELECT COUNT(*) INTO v_n FROM public.group_members
  WHERE group_id = v_group_id AND user_id = v_b AND final_rank IS NOT NULL;
  IF v_n <> 0 THEN RAISE EXCEPTION 'FAIL: a departed member received a final rank'; END IF;

  -- run it again: nothing may change
  PERFORM public.sync_group_lifecycle(v_group_id);
  SELECT jsonb_build_object('days', final_days_logged, 'rank', final_rank,
                            'fin', finalized_at, 'proj', project_id)
  INTO v_after
  FROM public.group_members WHERE group_id = v_group_id AND user_id = v_a;

  IF v_before IS DISTINCT FROM v_after THEN
    RAISE EXCEPTION 'FAIL: second finalization changed the snapshot (% -> %)', v_before, v_after;
  END IF;

  RAISE NOTICE 'PASS [TEST 10]: Window boundaries respected (3 days), ranking correct, finalization idempotent.';
  RAISE NOTICE '   NOTE: this does not prove safety under two truly simultaneous sessions; test that separately.';

  ---------------------------------------------------------------------
  -- TEST 11: Leaderboard data minimization
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 11] Leaderboard data minimization ---';

  RESET ROLE;
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', v_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_a::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SET LOCAL ROLE authenticated;

  v_json := public.get_group_leaderboard(v_group_id);
  IF jsonb_array_length(v_json) <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected 1 ranked member, got %', jsonb_array_length(v_json);
  END IF;
  v_item := v_json->0;

  IF v_item ?| ARRAY['what_completed','blockers','next_step','minutes_spent','email',
                     'raw_user_meta_data','project_id','project_name','invite_token_hash'] THEN
    RAISE EXCEPTION 'FAIL: private fields exposed in the leaderboard payload: %', v_item;
  END IF;
  IF (v_item->>'days_logged')::INTEGER <> 3 THEN
    RAISE EXCEPTION 'FAIL: leaderboard days_logged expected 3, got %', v_item->>'days_logged';
  END IF;
  IF v_item->>'milestones_completed' IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: milestones_completed must be null when sharing is off';
  END IF;

  RAISE NOTICE 'PASS [TEST 11]: Leaderboard exposes only name, counts, rank and opted-in milestones.';

  ---------------------------------------------------------------------
  -- TEST 12: Privileged function and anon lockout
  ---------------------------------------------------------------------
  RAISE NOTICE '--- [TEST 12] delete_user_data and anon lockout ---';

  -- still acting as Alice
  v_ok := FALSE;
  BEGIN PERFORM public.delete_user_data(v_b);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLERRM LIKE '%FORBIDDEN_SERVICE_ROLE_ONLY%' OR SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: a signed-in user could call delete_user_data'; END IF;

  RESET ROLE;
  SELECT COUNT(*) INTO v_n FROM public.profiles WHERE id = v_b;
  IF v_n <> 1 THEN RAISE EXCEPTION 'FAIL: Bob''s profile was deleted by a non-service caller'; END IF;

  -- act as an unauthenticated visitor
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  PERFORM set_config('request.jwt.claim.role', 'anon', true);
  SET LOCAL ROLE anon;

  v_ok := FALSE;
  BEGIN PERFORM COUNT(*) FROM public.projects;
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: anon was able to read projects'; END IF;

  v_ok := FALSE;
  BEGIN PERFORM public.get_group_leaderboard(v_group_id);
  EXCEPTION WHEN OTHERS THEN v_ok := (SQLSTATE = '42501'); RAISE NOTICE '   blocked (%): %', SQLSTATE, SQLERRM; END;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: anon was able to call get_group_leaderboard'; END IF;

  RESET ROLE;

  RAISE NOTICE 'PASS [TEST 12]: delete_user_data is service-only and anon is locked out.';

  RAISE NOTICE '=====================================================';
  RAISE NOTICE 'ALL TESTS PASSED. Check the output for ADVISORY warnings.';
  RAISE NOTICE '=====================================================';
END $$;

-- Leave no test data behind
ROLLBACK;