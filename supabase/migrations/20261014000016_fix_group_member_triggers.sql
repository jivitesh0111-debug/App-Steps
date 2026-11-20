-- =============================================================================
-- Migration: 20261014000016_fix_group_member_triggers.sql
-- Description: Allow postgres / SECURITY DEFINER RPCs to update group_members fields
--              (project_id, left_at, role, stats) while keeping direct client updates
--              blocked (users can only directly update their own share_milestones).
-- =============================================================================

CREATE OR REPLACE FUNCTION public.guard_group_members_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  -- Allow trusted system roles and SECURITY DEFINER execution contexts to bypass guards
  IF current_user IN ('postgres', 'service_role', 'supabase_admin') THEN
    NEW.updated_at = now();
    RETURN NEW;
  END IF;

  -- For direct client updates from authenticated users:
  -- Restrict updates strictly to share_milestones on the caller's own active row.
  IF (current_user = 'authenticated' OR COALESCE(auth.role(), '') = 'authenticated') THEN
    IF OLD.user_id IS DISTINCT FROM (SELECT auth.uid()) OR OLD.left_at IS NOT NULL THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_INACTIVE_OR_OTHER_MEMBER' USING ERRCODE = '42501';
    END IF;

    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_ROLE' USING ERRCODE = '42501';
    END IF;
    IF NEW.left_at IS DISTINCT FROM OLD.left_at THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_LEFT_AT' USING ERRCODE = '42501';
    END IF;
    IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_PROJECT_ID' USING ERRCODE = '42501';
    END IF;
    IF NEW.joined_at IS DISTINCT FROM OLD.joined_at THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_JOINED_AT' USING ERRCODE = '42501';
    END IF;
    IF NEW.final_rank IS DISTINCT FROM OLD.final_rank THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_FINAL_RANK' USING ERRCODE = '42501';
    END IF;
    IF NEW.final_days_logged IS DISTINCT FROM OLD.final_days_logged THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_FINAL_DAYS_LOGGED' USING ERRCODE = '42501';
    END IF;
    IF NEW.final_milestones_completed IS DISTINCT FROM OLD.final_milestones_completed THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_FINAL_MILESTONES' USING ERRCODE = '42501';
    END IF;
    IF NEW.finalized_at IS DISTINCT FROM OLD.finalized_at THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_FINALIZED_AT' USING ERRCODE = '42501';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.group_id IS DISTINCT FROM OLD.group_id THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_IMMUTABLE_KEYS' USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_group_members_guard_update ON public.group_members;
CREATE TRIGGER trg_group_members_guard_update
  BEFORE UPDATE ON public.group_members
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_group_members_update();
