-- 20261014000005_enable_rls_and_policies.sql
-- Enables Row-Level Security on all tables, enforces least-privilege table grants,
-- creates the recursion-free membership check helper, and applies strict tenant isolation policies.

-- 1. Helper function for recursion-free active group membership checking
CREATE OR REPLACE FUNCTION public.is_active_member_of(p_group_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1 
    FROM public.group_members
    WHERE group_id = p_group_id
      AND user_id = v_caller_id
      AND left_at IS NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_active_member_of(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_active_member_of(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_active_member_of(UUID) TO authenticated;

-- 2. Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;

-- 3. Least-privilege table grants
-- Revoke all table privileges from unauthenticated (anon) role
REVOKE ALL ON public.profiles FROM anon;
REVOKE ALL ON public.projects FROM anon;
REVOKE ALL ON public.daily_logs FROM anon;
REVOKE ALL ON public.milestones FROM anon;
REVOKE ALL ON public.challenge_groups FROM anon;
REVOKE ALL ON public.group_members FROM anon;
REVOKE ALL ON public.user_achievements FROM anon;

-- Grant authenticated CRUD where permitted
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.projects TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.daily_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.milestones TO authenticated;

-- For groups, members, and achievements: mutations are strictly channeled through secure RPCs
GRANT SELECT ON public.challenge_groups TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.challenge_groups FROM authenticated;

GRANT SELECT ON public.group_members TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.group_members FROM authenticated;
GRANT UPDATE (share_milestones) ON public.group_members TO authenticated;

GRANT SELECT ON public.user_achievements TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.user_achievements FROM authenticated;

-- 4. Policies: profiles
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_insert ON public.profiles;
CREATE POLICY profiles_insert ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = (SELECT auth.uid()));

DROP POLICY IF EXISTS profiles_update ON public.profiles;
CREATE POLICY profiles_update ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));

-- 5. Policies: projects
DROP POLICY IF EXISTS projects_select ON public.projects;
CREATE POLICY projects_select ON public.projects
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS projects_insert ON public.projects;
CREATE POLICY projects_insert ON public.projects
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS projects_update ON public.projects;
CREATE POLICY projects_update ON public.projects
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS projects_delete ON public.projects;
CREATE POLICY projects_delete ON public.projects
  FOR DELETE TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND NOT EXISTS (
      SELECT 1 FROM public.group_members gm
      WHERE gm.project_id = projects.id
        AND gm.left_at IS NULL
    )
  );

-- 6. Policies: daily_logs
DROP POLICY IF EXISTS daily_logs_select ON public.daily_logs;
CREATE POLICY daily_logs_select ON public.daily_logs
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS daily_logs_insert ON public.daily_logs;
CREATE POLICY daily_logs_insert ON public.daily_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS daily_logs_update ON public.daily_logs;
CREATE POLICY daily_logs_update ON public.daily_logs
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS daily_logs_delete ON public.daily_logs;
CREATE POLICY daily_logs_delete ON public.daily_logs
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = daily_logs.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

-- 7. Policies: milestones
DROP POLICY IF EXISTS milestones_select ON public.milestones;
CREATE POLICY milestones_select ON public.milestones
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS milestones_insert ON public.milestones;
CREATE POLICY milestones_insert ON public.milestones
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS milestones_update ON public.milestones;
CREATE POLICY milestones_update ON public.milestones
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS milestones_delete ON public.milestones;
CREATE POLICY milestones_delete ON public.milestones
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.projects p
      WHERE p.id = milestones.project_id
        AND p.user_id = (SELECT auth.uid())
    )
  );

-- 8. Policies: challenge_groups
DROP POLICY IF EXISTS challenge_groups_select ON public.challenge_groups;
CREATE POLICY challenge_groups_select ON public.challenge_groups
  FOR SELECT TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR public.is_active_member_of(id)
  );

-- 9. Policies: group_members
-- Allows users to read their own membership row, or active members to view other active members
DROP POLICY IF EXISTS group_members_select ON public.group_members;
CREATE POLICY group_members_select ON public.group_members
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (
      public.is_active_member_of(group_id)
      AND left_at IS NULL
    )
  );

-- Members can only update their own membership row (e.g. to toggle share_milestones)
DROP POLICY IF EXISTS group_members_update ON public.group_members;
CREATE POLICY group_members_update ON public.group_members
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- 10. Policies: user_achievements
DROP POLICY IF EXISTS user_achievements_select ON public.user_achievements;
CREATE POLICY user_achievements_select ON public.user_achievements
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
