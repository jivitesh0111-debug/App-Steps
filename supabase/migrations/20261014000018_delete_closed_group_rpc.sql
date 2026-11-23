-- =============================================================================
-- Migration: 20261014000018_delete_closed_group_rpc.sql
-- Description: Creates secure RPC delete_closed_group allowing group owner to
--              permanently delete closed challenge groups and cascade delete member rows.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.delete_closed_group(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Verify caller is the group owner
  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  -- Only closed groups can be deleted (reject upcoming, active, etc.)
  IF v_group.status != 'closed' THEN
    RAISE EXCEPTION 'CANNOT_DELETE_NON_CLOSED_GROUP' USING ERRCODE = 'P0001';
  END IF;

  -- Delete member rows first
  DELETE FROM public.group_members WHERE group_id = p_group_id;

  -- Delete the challenge group record
  DELETE FROM public.challenge_groups WHERE id = p_group_id;

  RETURN jsonb_build_object('success', true, 'group_id', p_group_id);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_closed_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_closed_group(UUID) TO authenticated;
