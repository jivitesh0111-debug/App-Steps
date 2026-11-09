-- =============================================================================
-- Migration: 20261014000015_fix_owner_rpc_grants.sql
-- Description: Fix internal lifecycle function execute grants and enable authenticated
--              milestone sharing updates on group_members.
-- =============================================================================

-- 1. Ensure internal lifecycle synchronization functions can execute when invoked
--    by SECURITY DEFINER functions owned by postgres or service_role.
GRANT EXECUTE ON FUNCTION public.sync_group_lifecycle(UUID) TO postgres, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_group_lifecycle(UUID, public.group_status) TO postgres, service_role;

-- 2. Grant column-level UPDATE permission on group_members to authenticated users
--    so callers can toggle their own share_milestones preference.
GRANT UPDATE (share_milestones, updated_at) ON public.group_members TO authenticated;

-- 3. Ensure authenticated users have an explicit UPDATE policy on group_members
--    restricted strictly to their own membership row.
DROP POLICY IF EXISTS group_members_update_own ON public.group_members;
CREATE POLICY group_members_update_own ON public.group_members
  FOR UPDATE
  TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
