-- 20261014000017_update_display_name_rpc.sql
-- Creates secure SECURITY DEFINER RPC for updating the caller's display name.

CREATE OR REPLACE FUNCTION public.update_display_name(p_display_name text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_trimmed text;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  v_trimmed := trim(p_display_name);
  IF length(v_trimmed) < 2 OR length(v_trimmed) > 32 THEN
    RAISE EXCEPTION 'INVALID_DISPLAY_NAME' USING ERRCODE = '22000';
  END IF;

  UPDATE public.profiles
  SET display_name = v_trimmed,
      updated_at = now()
  WHERE id = v_user_id;

  RETURN v_trimmed;
END;
$$;

REVOKE ALL ON FUNCTION public.update_display_name(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_display_name(text) TO authenticated;
