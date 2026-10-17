-- 20261014000008_lock_direct_writes.sql
-- Locks down direct client table privileges and function execution:
-- 1. daily_logs: revokes direct INSERT and UPDATE from authenticated (all writes must use save_daily_log RPC).
-- 2. profiles: revokes INSERT and DELETE from authenticated; revokes table-level UPDATE and grants column-level UPDATE only on display_name and timezone_name.
-- 3. projects: revokes table-level UPDATE from authenticated and grants column-level UPDATE only on name, description, category, and status (timezone_name, start_date, duration_days are immutable).
-- 4. group_members: ensures column-level UPDATE exists only on share_milestones (no direct INSERT, DELETE, or other column updates).
-- 5. challenge_groups & user_achievements: ensures no direct client mutations (SELECT only).
-- 6. Functions: revokes EXECUTE on sync_group_lifecycle from authenticated; revokes EXECUTE on all public SECURITY DEFINER functions from anon and PUBLIC.
-- 7. ALTER DEFAULT PRIVILEGES: ensures future tables and functions in public schema do not grant direct write access to authenticated or execute to anon.

-- =====================================================================
-- 1. Table-Level Privilege Lockdown
-- =====================================================================

-- daily_logs: SELECT and DELETE only (writes strictly via save_daily_log)
REVOKE INSERT, UPDATE ON public.daily_logs FROM authenticated;
GRANT SELECT, DELETE ON public.daily_logs TO authenticated;

-- profiles: SELECT only for table-level; UPDATE restricted to display_name & timezone_name
REVOKE INSERT, DELETE, UPDATE ON public.profiles FROM authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (display_name, timezone_name) ON public.profiles TO authenticated;

-- projects: SELECT, INSERT, DELETE permitted; UPDATE restricted to mutable columns
REVOKE UPDATE ON public.projects FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.projects TO authenticated;
GRANT UPDATE (name, description, category, status) ON public.projects TO authenticated;

-- group_members: SELECT permitted; UPDATE restricted to share_milestones
REVOKE INSERT, UPDATE, DELETE ON public.group_members FROM authenticated;
GRANT SELECT ON public.group_members TO authenticated;
GRANT UPDATE (share_milestones) ON public.group_members TO authenticated;

-- challenge_groups: SELECT only
REVOKE INSERT, UPDATE, DELETE ON public.challenge_groups FROM authenticated;
GRANT SELECT ON public.challenge_groups TO authenticated;

-- user_achievements: SELECT only
REVOKE INSERT, UPDATE, DELETE ON public.user_achievements FROM authenticated;
GRANT SELECT ON public.user_achievements TO authenticated;

-- anon: strip all table access from anon completely
REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.projects FROM anon;
REVOKE ALL ON public.daily_logs FROM anon;
REVOKE ALL ON public.milestones FROM anon;
REVOKE ALL ON public.challenge_groups FROM anon;
REVOKE ALL ON public.group_members FROM anon;
REVOKE ALL ON public.user_achievements FROM anon;

-- =====================================================================
-- 2. Function Execution Hardening
-- =====================================================================

-- Revoke sync_group_lifecycle from authenticated (internal function called by RPCs)
REVOKE EXECUTE ON FUNCTION public.sync_group_lifecycle(UUID) FROM authenticated;

-- Revoke all function execution from anon and PUBLIC in schema public
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL PROCEDURES IN SCHEMA public FROM anon;
REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA public FROM anon;

DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT p.oid::regprocedure::text AS func_name
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
  ) LOOP
    EXECUTE 'REVOKE ALL ON FUNCTION ' || r.func_name || ' FROM anon';
    EXECUTE 'REVOKE ALL ON FUNCTION ' || r.func_name || ' FROM PUBLIC';
  END LOOP;
END $$;

-- Re-grant execute on client-intended RPCs to authenticated role only
GRANT EXECUTE ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_challenge_group(TEXT, TEXT, INTEGER, DATE, TEXT, UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rotate_group_invite(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.preview_group_invite(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_challenge_group(TEXT, UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.leave_group(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_group_member(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_group_owner(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_group(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_group_leaderboard(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_my_groups() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_group_overview(UUID) TO authenticated;

-- Ensure delete_user_data is strictly executable by service_role only
REVOKE ALL ON FUNCTION public.delete_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(UUID) TO service_role;

-- Ensure internal helpers are not directly callable by authenticated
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
