-- 20261014000019_user_identity_and_avatars.sql
    -- User Identity & Avatar System:
    -- 1. Profiles table extension: username (unique, case-insensitive, 3-20 chars), username_changed_at (30-day cooldown), and avatar_url.
    -- 2. Storage setup for 'avatars' bucket with RLS policies.
    -- 3. update_user_profile_identity RPC with server-enforced 30-day cooldown and validation.
    -- 4. Update get_group_leaderboard RPC to include username and avatar_url in member entries.

    -- =====================================================================
    -- 1. Alter public.profiles
    -- =====================================================================

    ALTER TABLE public.profiles
      ADD COLUMN IF NOT EXISTS username text,
      ADD COLUMN IF NOT EXISTS username_changed_at timestamptz,
      ADD COLUMN IF NOT EXISTS avatar_url text;

    -- Unique case-insensitive index on username
    CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
      ON public.profiles (lower(username))
      WHERE username IS NOT NULL;

    -- Constraint for username format: 3–20 characters, lowercase letters, numbers, or underscores
    ALTER TABLE public.profiles
      DROP CONSTRAINT IF EXISTS profiles_username_format_chk;

    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_username_format_chk
      CHECK (username IS NULL OR username ~ '^[a-z0-9_]{3,20}$');

    -- =====================================================================
    -- 2. Supabase Storage Setup for 'avatars' Bucket
    -- =====================================================================

    INSERT INTO storage.buckets (id, name, public)
    VALUES ('avatars', 'avatars', true)
    ON CONFLICT (id) DO NOTHING;
    
    -- RLS Policies on storage.objects for avatars
    DO $$
    BEGIN
      -- 1. Public / Authenticated read access
      DROP POLICY IF EXISTS "Avatars Public Read" ON storage.objects;
      CREATE POLICY "Avatars Public Read"
        ON storage.objects FOR SELECT
        USING (bucket_id = 'avatars');

      -- 2. User upload access (only into their own folder: userId/filename)
      DROP POLICY IF EXISTS "Avatars User Upload" ON storage.objects;
      CREATE POLICY "Avatars User Upload"
        ON storage.objects FOR INSERT
        WITH CHECK (
          bucket_id = 'avatars'
          AND auth.role() = 'authenticated'
          AND auth.uid()::text = (storage.foldername(name))[1]
        );

      -- 3. User update access
      DROP POLICY IF EXISTS "Avatars User Update" ON storage.objects;
      CREATE POLICY "Avatars User Update"
        ON storage.objects FOR UPDATE
        USING (
          bucket_id = 'avatars'
          AND auth.role() = 'authenticated'
          AND auth.uid()::text = (storage.foldername(name))[1]
        )
        WITH CHECK (
          bucket_id = 'avatars'
          AND auth.role() = 'authenticated'
          AND auth.uid()::text = (storage.foldername(name))[1]
        );

      -- 4. User delete access
      DROP POLICY IF EXISTS "Avatars User Delete" ON storage.objects;
      CREATE POLICY "Avatars User Delete"
        ON storage.objects FOR DELETE
        USING (
          bucket_id = 'avatars'
          AND auth.role() = 'authenticated'
          AND auth.uid()::text = (storage.foldername(name))[1]
        );
    EXCEPTION
      WHEN insufficient_privilege THEN
        RAISE NOTICE 'Skipped storage.objects policy';
    END $$;

    -- =====================================================================
    -- 3. Secure RPC: update_user_profile_identity
    -- =====================================================================

    CREATE OR REPLACE FUNCTION public.update_user_profile_identity(
      p_display_name text,
      p_username text,
      p_avatar_url text DEFAULT NULL
    )
    RETURNS public.profiles
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
    DECLARE
      v_user_id uuid;
      v_trimmed_display text;
      v_username text;
      v_old_username text;
      v_old_changed_at timestamptz;
      v_updated_profile public.profiles;
      v_should_update_username boolean := false;
    BEGIN
      v_user_id := auth.uid();
      IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'NOT_AUTHENTICATED' USING ERRCODE = '42501';
      END IF;

      -- Validate display name
      v_trimmed_display := trim(p_display_name);
      IF length(v_trimmed_display) < 2 OR length(v_trimmed_display) > 32 THEN
        RAISE EXCEPTION 'Display name must be between 2 and 32 characters' USING ERRCODE = '22000';
      END IF;

      -- Normalize username (strip leading '@', trim, lowercase, null if empty)
      v_username := nullif(lower(trim(regexp_replace(coalesce(p_username, ''), '^@+', ''))), '');

      -- Fetch existing profile identity fields
      SELECT username, username_changed_at
      INTO v_old_username, v_old_changed_at
      FROM public.profiles
      WHERE id = v_user_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Profile not found' USING ERRCODE = 'P0002';
      END IF;
    
      -- Validate and handle username change if provided
      IF v_username IS NOT NULL THEN
        -- Format validation: 3–20 characters, lowercase letters, numbers, or underscores
        IF NOT (v_username ~ '^[a-z0-9_]{3,20}$') THEN
          RAISE EXCEPTION 'Username must be 3–20 characters using lowercase letters, numbers, or underscores' USING ERRCODE = '22000';
        END IF;
    
        -- Check if username is actually changing
        IF v_username IS DISTINCT FROM lower(coalesce(v_old_username, '')) THEN
          -- Enforce 30-day cooldown if user has an existing username and a previous change timestamp
          IF v_old_username IS NOT NULL AND v_old_changed_at IS NOT NULL AND (now() - v_old_changed_at < interval '30 days') THEN
            RAISE EXCEPTION 'Username can only be changed once every 30 days. Next change available on %',
              to_char(v_old_changed_at + interval '30 days', 'Mon DD, YYYY')
              USING ERRCODE = '22000';
          END IF;
    
          -- Check uniqueness case-insensitively against other users
          IF EXISTS (
            SELECT 1 FROM public.profiles
            WHERE id <> v_user_id AND lower(username) = v_username
          ) THEN
            RAISE EXCEPTION 'This username is already taken' USING ERRCODE = '23505';
          END IF;
    
          v_should_update_username := true;
        END IF;
      END IF;
    
      -- Perform the profile update
      IF v_should_update_username THEN
        UPDATE public.profiles
        SET display_name = v_trimmed_display,
            username = v_username,
            username_changed_at = now(),
            avatar_url = coalesce(p_avatar_url, avatar_url),
            updated_at = now()
        WHERE id = v_user_id
        RETURNING * INTO v_updated_profile;
      ELSE
        UPDATE public.profiles
        SET display_name = v_trimmed_display,
            avatar_url = coalesce(p_avatar_url, avatar_url),
            updated_at = now()
        WHERE id = v_user_id
        RETURNING * INTO v_updated_profile;
      END IF;
    
      RETURN v_updated_profile;
    END;
    $$;
    
    REVOKE ALL ON FUNCTION public.update_user_profile_identity(text, text, text) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.update_user_profile_identity(text, text, text) TO authenticated;
    
    -- =====================================================================
    -- 4. Update get_group_leaderboard to include username and avatar_url
    -- =====================================================================
    
    CREATE OR REPLACE FUNCTION public.get_group_leaderboard(p_group_id UUID)
    RETURNS JSONB
    LANGUAGE plpgsql
    SECURITY DEFINER
    SET search_path = ''
    AS $$
    DECLARE
      v_user_id UUID;
      v_group RECORD;
      v_start_instant TIMESTAMPTZ;
      v_end_instant TIMESTAMPTZ;
      v_results JSONB;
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
    
      -- Authorization check BEFORE sync: caller must be active member or owner
      IF (v_group.owner_id IS NULL OR v_group.owner_id != v_user_id) AND NOT public.is_active_member_of(p_group_id) THEN
        RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
      END IF;
    
      -- Synchronize group lifecycle after authorization check
      PERFORM public.sync_group_lifecycle(p_group_id);
    
      -- Re-read group after sync
      SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
    
      v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
      v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);
    
      IF v_group.status IN ('completed', 'closed') THEN
        -- Return frozen final results: milestones counted in snapshot, hidden at read time if share_milestones is false.
        -- Include username and avatar_url from public.profiles
        SELECT jsonb_agg(
          jsonb_build_object(
            'user_id', gm.user_id,
            'display_name', prof.display_name,
            'username', prof.username,
            'avatar_url', prof.avatar_url,
            'role', gm.role,
            'days_logged', COALESCE(gm.final_days_logged, 0),
            'rank', gm.final_rank,
            'share_milestones', gm.share_milestones,
            'milestones_completed', CASE WHEN gm.share_milestones THEN gm.final_milestones_completed ELSE NULL END
          ) ORDER BY gm.final_rank ASC, prof.display_name ASC
        ) INTO v_results
        FROM public.group_members gm
        JOIN public.profiles prof ON prof.id = gm.user_id
        WHERE gm.group_id = p_group_id AND gm.left_at IS NULL;
    
        RETURN COALESCE(v_results, '[]'::jsonb);
      ELSE
        -- Real-time calculation during active challenge:
        -- Count completed milestones regardless of share setting;
        -- Include username and avatar_url from public.profiles
        WITH member_activity AS (
          SELECT 
            gm.user_id,
            prof.display_name,
            prof.username,
            prof.avatar_url,
            gm.role,
            gm.share_milestones,
            COUNT(DISTINCT dl.work_date) AS days_count,
            COUNT(DISTINCT m.id) FILTER (
              WHERE m.completed_at IS NOT NULL
                AND m.completed_at >= v_start_instant
                AND m.completed_at < v_end_instant
            ) AS milestone_count
          FROM public.group_members gm
          JOIN public.profiles prof ON prof.id = gm.user_id
          LEFT JOIN public.daily_logs dl ON dl.project_id = gm.project_id
            AND dl.work_date >= v_group.start_date
            AND dl.work_date <= v_group.end_date
            AND length(trim(dl.what_completed)) >= 10
          LEFT JOIN public.milestones m ON m.project_id = gm.project_id
          WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
          GROUP BY gm.user_id, prof.display_name, prof.username, prof.avatar_url, gm.role, gm.share_milestones
        ),
        ranked AS (
          SELECT 
            user_id,
            display_name,
            username,
            avatar_url,
            role,
            days_count,
            milestone_count,
            share_milestones,
            DENSE_RANK() OVER (ORDER BY days_count DESC) AS current_rank
          FROM member_activity
        )
        SELECT jsonb_agg(
          jsonb_build_object(
            'user_id', user_id,
            'display_name', display_name,
            'username', username,
            'avatar_url', avatar_url,
            'role', role,
            'days_logged', days_count,
            'rank', current_rank,
            'share_milestones', share_milestones,
            'milestones_completed', CASE WHEN share_milestones THEN milestone_count ELSE NULL END
          ) ORDER BY current_rank ASC, display_name ASC
        ) INTO v_results
        FROM ranked;

        RETURN COALESCE(v_results, '[]'::jsonb);
      END IF;
    END;
    $$;

    REVOKE ALL ON FUNCTION public.get_group_leaderboard(UUID) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.get_group_leaderboard(UUID) TO authenticated;