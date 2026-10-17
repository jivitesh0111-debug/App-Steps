-- 20261014000008_lock_direct_writes.sql
-- Direct client write lockdown and privilege hardening:
-- 1. REVOKE ALL on every public table from authenticated and anon.
-- 2. Minimal table-level grants:
--    - SELECT on profiles, challenge_groups, group_members, and user_achievements
--    - SELECT and DELETE on daily_logs (writes strictly via save_daily_log)
--    - SELECT, INSERT, and DELETE on projects
--    - Full CRUD (SELECT, INSERT, UPDATE, DELETE) on milestones
-- 3. Column-level UPDATE grants:
--    - profiles: (display_name, timezone_name)
--    - projects: (name, description, category, status)
--    - group_members: (share_milestones)
-- 4. Function hardening & signature-proof GRANT EXECUTE loop:
--    - Revoke EXECUTE on all public routines from anon and PUBLIC
--    - Loop through pg_proc for client RPCs and is_active_member_of and GRANT EXECUTE to authenticated
--    - Keep delete_user_data restricted to service_role
--    - Revoke direct EXECUTE on sync_group_lifecycle
-- 5. ALTER DEFAULT PRIVILEGES for public schema and postgres role

-- =====================================================================
-- 1. Table-Level Privilege Lockdown & Minimal Grants
-- =====================================================================

-- REVOKE ALL on every public table from authenticated and anon
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated, anon;

-- Explicit table-level revokes across all public tables
REVOKE ALL ON public.profiles,
              public.projects,
              public.daily_logs,
              public.milestones,
              public.challenge_groups,
              public.group_members,
              public.user_achievements
FROM authenticated, anon;

-- Minimal SELECT grants
GRANT SELECT ON public.profiles,
                public.challenge_groups,
                public.group_members,
                public.user_achievements
TO authenticated;

-- daily_logs: SELECT and DELETE only (all writes via save_daily_log)
GRANT SELECT, DELETE ON public.daily_logs TO authenticated;

-- projects: SELECT, INSERT, and DELETE (updates restricted to mutable columns)
GRANT SELECT, INSERT, DELETE ON public.projects TO authenticated;

-- milestones: full CRUD
GRANT SELECT, INSERT, UPDATE, DELETE ON public.milestones TO authenticated;

-- Column-level UPDATE grants only:
GRANT UPDATE (display_name, timezone_name) ON public.profiles TO authenticated;
GRANT UPDATE (name, description, category, status) ON public.projects TO authenticated;
GRANT UPDATE (share_milestones) ON public.group_members TO authenticated;

-- =====================================================================
-- 2. Function Execution Hardening & Signature-Proof GRANT Loop
-- =====================================================================

DO $$
DECLARE
  r RECORD;
  v_rpc_names TEXT[] := ARRAY[
    'save_daily_log',
    'create_challenge_group',
    'rotate_group_invite',
    'preview_group_invite',
    'join_challenge_group',
    'leave_group',
    'remove_group_member',
    'transfer_group_owner',
    'close_group',
    'get_group_leaderboard',
    'list_my_groups',
    'get_group_overview',
    'is_active_member_of'
  ];
BEGIN
  -- Revoke all public function, procedure, and routine execution from anon and PUBLIC
  FOR r IN (
    SELECT p.oid::regprocedure::text AS func_sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
  ) LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || r.func_sig || ' FROM anon, PUBLIC';
  END LOOP;

  -- Signature-proof GRANT EXECUTE loop for client RPCs and is_active_member_of
  FOR r IN (
    SELECT p.oid::regprocedure::text AS func_sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = ANY(v_rpc_names)
  ) LOOP
    EXECUTE 'GRANT EXECUTE ON FUNCTION ' || r.func_sig || ' TO authenticated';
  END LOOP;
END $$;

-- Ensure delete_user_data is strictly executable by service_role only
REVOKE ALL ON FUNCTION public.delete_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(UUID) TO service_role;

-- Ensure internal lifecycle sync is not directly callable by authenticated
REVOKE EXECUTE ON FUNCTION public.sync_group_lifecycle(UUID) FROM PUBLIC, anon, authenticated;

-- =====================================================================
-- 3. Default Privileges Hardening (Future Tables & Functions)
-- =====================================================================

-- For current role
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE ON TABLES FROM authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC;

-- Explicitly for postgres role
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE INSERT, UPDATE, DELETE ON TABLES FROM authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON ROUTINES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC;
