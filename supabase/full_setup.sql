-- =====================================================================
-- APP STEPS — FULL DATABASE SETUP SCRIPT
-- Combined migrations 000001 through 000006 in sequential dependency order.
-- Can be run directly in the Supabase SQL Editor or via psql.
-- =====================================================================

-- =====================================================================
-- SECTION 1: 20261014000001_create_extensions_and_profiles.sql
-- =====================================================================

-- 20261014000001_create_extensions_and_profiles.sql
-- Enables required cryptographic extensions and creates the profiles table

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Table: profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  timezone_name TEXT NOT NULL DEFAULT 'UTC',
  adult_attested_at TIMESTAMPTZ NOT NULL,
  accepted_terms_version TEXT NOT NULL,
  accepted_terms_at TIMESTAMPTZ NOT NULL,
  accepted_privacy_version TEXT NOT NULL,
  accepted_privacy_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_display_name_length CHECK (length(trim(display_name)) BETWEEN 2 AND 32)
);

-- Trigger to maintain updated_at on profiles
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Trigger to automatically create a profile row when a new user signs up in auth.users
-- This ensures profile creation succeeds even when email verification is required
-- (where auth.signUp returns no active session, making client-side INSERT impossible under RLS).
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    display_name,
    timezone_name,
    adult_attested_at,
    accepted_terms_version,
    accepted_terms_at,
    accepted_privacy_version,
    accepted_privacy_at
  )
  VALUES (
    NEW.id,
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'display_name'), ''), 'Builder'),
    COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'timezone_name'), ''), 'UTC'),
    COALESCE((NEW.raw_user_meta_data->>'adult_attested_at')::TIMESTAMPTZ, now()),
    COALESCE(NEW.raw_user_meta_data->>'accepted_terms_version', '1.0'),
    COALESCE((NEW.raw_user_meta_data->>'accepted_terms_at')::TIMESTAMPTZ, now()),
    COALESCE(NEW.raw_user_meta_data->>'accepted_privacy_version', '1.0'),
    COALESCE((NEW.raw_user_meta_data->>'accepted_privacy_at')::TIMESTAMPTZ, now())
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- =====================================================================
-- SECTION 2: 20261014000002_create_projects_and_logs.sql
-- =====================================================================

-- 20261014000002_create_projects_and_logs.sql
-- Creates projects, daily_logs, and milestones tables with all integrity constraints

DO $$ BEGIN
  CREATE TYPE public.project_status AS ENUM ('active', 'paused', 'completed', 'abandoned');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.project_category AS ENUM ('software', 'open_source', 'learning', 'design', 'other');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Table: projects
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  category public.project_category NOT NULL DEFAULT 'software',
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  duration_days INTEGER NOT NULL,
  timezone_name TEXT NOT NULL,
  status public.project_status NOT NULL DEFAULT 'active',
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_project_name_length CHECK (length(trim(name)) BETWEEN 1 AND 80),
  CONSTRAINT chk_project_description_length CHECK (description IS NULL OR length(description) <= 500),
  CONSTRAINT chk_project_duration CHECK (duration_days IN (15, 30))
);

CREATE INDEX IF NOT EXISTS idx_projects_user_status ON public.projects(user_id, status, start_date);

-- Table: daily_logs
CREATE TABLE IF NOT EXISTS public.daily_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  work_date DATE NOT NULL,
  what_completed TEXT NOT NULL,
  blockers TEXT,
  next_step TEXT,
  minutes_spent INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_daily_logs_project_date UNIQUE(project_id, work_date),
  CONSTRAINT chk_what_completed_length CHECK (length(trim(what_completed)) >= 10 AND length(what_completed) <= 2000),
  CONSTRAINT chk_blockers_length CHECK (blockers IS NULL OR length(blockers) <= 1000),
  CONSTRAINT chk_next_step_length CHECK (next_step IS NULL OR length(next_step) <= 1000),
  CONSTRAINT chk_minutes_spent CHECK (minutes_spent IS NULL OR (minutes_spent >= 0 AND minutes_spent <= 1440))
);

CREATE INDEX IF NOT EXISTS idx_daily_logs_project_date ON public.daily_logs(project_id, work_date DESC);

-- Trigger to guard immutable fields on daily_logs (created_at, work_date, project_id)
CREATE OR REPLACE FUNCTION public.guard_daily_log_immutable_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.project_id != OLD.project_id THEN
    RAISE EXCEPTION 'CANNOT_CHANGE_LOG_PROJECT_ID' USING ERRCODE = '22000';
  END IF;
  IF NEW.work_date != OLD.work_date THEN
    RAISE EXCEPTION 'CANNOT_CHANGE_LOG_WORK_DATE' USING ERRCODE = '22000';
  END IF;
  IF NEW.created_at != OLD.created_at THEN
    RAISE EXCEPTION 'CANNOT_CHANGE_LOG_CREATED_AT' USING ERRCODE = '22000';
  END IF;
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_daily_logs_immutable_guard ON public.daily_logs;
CREATE TRIGGER trg_daily_logs_immutable_guard
  BEFORE UPDATE ON public.daily_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_daily_log_immutable_fields();

-- Trigger to guard against forged created_at on daily_logs insert
CREATE OR REPLACE FUNCTION public.guard_daily_log_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- If created_at is explicitly specified and differs from current server timestamp by more than 5 seconds, reject the forged timestamp
  IF NEW.created_at IS NOT NULL AND abs(extract(epoch from (NEW.created_at - now()))) > 5 THEN
    RAISE EXCEPTION 'FORGED_CREATED_AT_DENIED' USING ERRCODE = '22000';
  END IF;
  NEW.created_at := now();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_daily_logs_guard_insert ON public.daily_logs;
CREATE TRIGGER trg_daily_logs_guard_insert
  BEFORE INSERT ON public.daily_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_daily_log_insert();

-- Table: milestones
CREATE TABLE IF NOT EXISTS public.milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  due_date DATE,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_milestone_title_length CHECK (length(trim(title)) BETWEEN 1 AND 100),
  CONSTRAINT chk_milestone_description_length CHECK (description IS NULL OR length(description) <= 500)
);

CREATE INDEX IF NOT EXISTS idx_milestones_project_due ON public.milestones(project_id, due_date);

-- Triggers for updated_at
DROP TRIGGER IF EXISTS trg_projects_updated_at ON public.projects;
CREATE TRIGGER trg_projects_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_milestones_updated_at ON public.milestones;
CREATE TRIGGER trg_milestones_updated_at
  BEFORE UPDATE ON public.milestones
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- =====================================================================
-- SECTION 3: 20261014000003_create_challenge_groups_and_members.sql
-- =====================================================================

-- 20261014000003_create_challenge_groups_and_members.sql
-- Creates challenge_groups and group_members tables with all integrity constraints

DO $$ BEGIN
  CREATE TYPE public.group_status AS ENUM ('upcoming', 'active', 'completed', 'closed');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.member_role AS ENUM ('owner', 'member');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Table: challenge_groups
CREATE TABLE IF NOT EXISTS public.challenge_groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  duration_days INTEGER NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  timezone_name TEXT NOT NULL,
  status public.group_status NOT NULL DEFAULT 'upcoming',
  invite_token_hash TEXT,
  invite_expires_at TIMESTAMPTZ NOT NULL,
  max_members INTEGER NOT NULL DEFAULT 10,
  closed_at TIMESTAMPTZ,
  finalized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_group_name_length CHECK (length(trim(name)) BETWEEN 3 AND 60),
  CONSTRAINT chk_group_description_length CHECK (description IS NULL OR length(description) <= 300),
  CONSTRAINT chk_group_duration CHECK (duration_days IN (15, 30)),
  CONSTRAINT chk_group_end_date CHECK (end_date = start_date + (duration_days - 1)),
  CONSTRAINT chk_group_capacity CHECK (max_members BETWEEN 2 AND 10)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_challenge_groups_invite_hash 
  ON public.challenge_groups(invite_token_hash) 
  WHERE invite_token_hash IS NOT NULL;

-- Table: group_members
CREATE TABLE IF NOT EXISTS public.group_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.challenge_groups(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  role public.member_role NOT NULL DEFAULT 'member',
  share_milestones BOOLEAN NOT NULL DEFAULT false,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at TIMESTAMPTZ,
  final_days_logged INTEGER,
  final_milestones_completed INTEGER,
  final_rank INTEGER,
  finalized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_group_user UNIQUE(group_id, user_id)
);

-- Partial index preventing one project from being linked in multiple active groups simultaneously
CREATE UNIQUE INDEX IF NOT EXISTS idx_group_members_active_project 
  ON public.group_members(project_id) 
  WHERE left_at IS NULL AND project_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_group_members_group_active 
  ON public.group_members(group_id) 
  WHERE left_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_group_members_user_active 
  ON public.group_members(user_id) 
  WHERE left_at IS NULL;

-- Triggers for updated_at
DROP TRIGGER IF EXISTS trg_challenge_groups_updated_at ON public.challenge_groups;
CREATE TRIGGER trg_challenge_groups_updated_at
  BEFORE UPDATE ON public.challenge_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

DROP TRIGGER IF EXISTS trg_group_members_updated_at ON public.group_members;
CREATE TRIGGER trg_group_members_updated_at
  BEFORE UPDATE ON public.group_members
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Trigger to guard group_members fields from unauthorized direct client modification
CREATE OR REPLACE FUNCTION public.guard_group_members_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- If invoked directly by an authenticated user (not running as trusted postgres / service_role)
  IF (current_user = 'authenticated' OR (session_user != 'postgres' AND current_user != 'postgres' AND COALESCE(auth.role(), '') = 'authenticated')) THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_ROLE' USING ERRCODE = '42501';
    END IF;
    IF NEW.left_at IS DISTINCT FROM OLD.left_at THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_LEFT_AT' USING ERRCODE = '42501';
    END IF;
    IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
      RAISE EXCEPTION 'CANNOT_DIRECTLY_UPDATE_PROJECT_ID' USING ERRCODE = '42501';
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

-- =====================================================================
-- SECTION 4: 20261014000004_create_user_achievements.sql
-- =====================================================================

-- 20261014000004_create_user_achievements.sql
-- Creates user_achievements table with static allowlist check and uniqueness

CREATE TABLE IF NOT EXISTS public.user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_key TEXT NOT NULL,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_achievement UNIQUE(user_id, achievement_key),
  CONSTRAINT chk_achievement_key CHECK (achievement_key IN (
    'first_log',
    'first_milestone',
    'seven_days_logged',
    'first_project_completed',
    'first_group_completed'
  ))
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user ON public.user_achievements(user_id);

-- =====================================================================
-- SECTION 5: 20261014000005_enable_rls_and_policies.sql
-- =====================================================================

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

-- =====================================================================
-- SECTION 6: 20261014000006_create_secure_functions_and_rpcs.sql
-- =====================================================================

-- 20261014000006_create_secure_functions_and_rpcs.sql
-- Implements secure PostgreSQL RPC functions with hardened empty search_path,
-- explicit authorization guards, atomic validation, and privacy-preserving group summaries.

-- 1. Helper: sync_group_lifecycle
CREATE OR REPLACE FUNCTION public.sync_group_lifecycle(p_group_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_group RECORD;
  v_start_instant TIMESTAMPTZ;
  v_end_instant TIMESTAMPTZ;
  v_now TIMESTAMPTZ := now();
BEGIN
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF v_group.status = 'closed' OR v_group.status = 'completed' THEN
    RETURN;
  END IF;

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  -- Transition: upcoming -> active
  IF v_group.status = 'upcoming' AND v_now >= v_start_instant AND v_now < v_end_instant THEN
    UPDATE public.challenge_groups
    SET status = 'active',
        updated_at = v_now
    WHERE id = p_group_id;
    v_group.status := 'active';
  END IF;

  -- Transition: active -> completed
  IF (v_group.status = 'active' OR v_group.status = 'upcoming') AND v_now >= v_end_instant THEN
    -- Snapshot final results for active members
    WITH member_scores AS (
      SELECT 
        gm.id AS member_id,
        COUNT(DISTINCT (dl.created_at AT TIME ZONE v_group.timezone_name)::DATE) AS days_count,
        COUNT(DISTINCT m.id) FILTER (WHERE gm.share_milestones = true AND m.completed_at >= v_start_instant AND m.completed_at < v_end_instant) AS milestone_count
      FROM public.group_members gm
      LEFT JOIN public.projects p ON p.id = gm.project_id
      LEFT JOIN public.daily_logs dl ON dl.project_id = p.id 
        AND length(trim(dl.what_completed)) >= 10
        AND dl.created_at >= v_start_instant 
        AND dl.created_at < v_end_instant
      LEFT JOIN public.milestones m ON m.project_id = p.id
      WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
      GROUP BY gm.id
    ),
    ranked_scores AS (
      SELECT 
        member_id,
        days_count,
        milestone_count,
        DENSE_RANK() OVER (ORDER BY days_count DESC) as calc_rank
      FROM member_scores
    )
    UPDATE public.group_members gm
    SET final_days_logged = rs.days_count,
        final_milestones_completed = rs.milestone_count,
        final_rank = rs.calc_rank,
        finalized_at = v_now,
        project_id = NULL, -- Unlink project so it can be deleted or reused
        updated_at = v_now
    FROM ranked_scores rs
    WHERE gm.id = rs.member_id;

    -- Award 'first_group_completed' achievement to qualifying members
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    SELECT gm.user_id, 'first_group_completed', v_now
    FROM public.group_members gm
    WHERE gm.group_id = p_group_id 
      AND gm.left_at IS NULL 
      AND COALESCE(gm.final_days_logged, 0) >= 1
    ON CONFLICT (user_id, achievement_key) DO NOTHING;

    -- Update group status to completed
    UPDATE public.challenge_groups
    SET status = 'completed',
        finalized_at = v_now,
        updated_at = v_now
    WHERE id = p_group_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_group_lifecycle(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sync_group_lifecycle(UUID) TO authenticated;

-- 2. create_challenge_group
CREATE OR REPLACE FUNCTION public.create_challenge_group(
  p_name TEXT,
  p_description TEXT,
  p_duration_days INTEGER,
  p_start_date DATE,
  p_timezone_name TEXT,
  p_project_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group_id UUID;
  v_project RECORD;
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_end_date DATE;
  v_start_instant TIMESTAMPTZ;
  v_invite_expires_at TIMESTAMPTZ;
  v_now_in_tz DATE;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Validate inputs
  IF length(trim(p_name)) < 3 OR length(trim(p_name)) > 60 THEN
    RAISE EXCEPTION 'INVALID_GROUP_NAME_LENGTH';
  END IF;

  IF p_duration_days NOT IN (15, 30) THEN
    RAISE EXCEPTION 'INVALID_DURATION_DAYS';
  END IF;

  -- Start date must be at least tomorrow in the specified timezone
  BEGIN
    v_now_in_tz := (now() AT TIME ZONE p_timezone_name)::DATE;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'INVALID_TIMEZONE_NAME';
  END;

  IF p_start_date <= v_now_in_tz THEN
    RAISE EXCEPTION 'START_DATE_MUST_BE_IN_FUTURE';
  END IF;

  -- Verify project ownership, status, and duration
  SELECT * INTO v_project 
  FROM public.projects 
  WHERE id = p_project_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND_OR_NOT_OWNED';
  END IF;

  IF v_project.status != 'active' THEN
    RAISE EXCEPTION 'PROJECT_MUST_BE_ACTIVE';
  END IF;

  IF v_project.duration_days != p_duration_days THEN
    RAISE EXCEPTION 'PROJECT_DURATION_MISMATCH';
  END IF;

  -- Ensure project is not already linked to an active challenge group
  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE project_id = p_project_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'PROJECT_ALREADY_LINKED_TO_ACTIVE_GROUP';
  END IF;

  -- Generate 256-bit cryptographically unpredictable token
  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');

  v_end_date := p_start_date + (p_duration_days - 1);
  v_start_instant := (p_start_date::timestamp AT TIME ZONE p_timezone_name);
  v_invite_expires_at := LEAST(now() + INTERVAL '7 days', v_start_instant);

  -- Insert challenge group
  INSERT INTO public.challenge_groups (
    owner_id, name, description, duration_days, start_date, end_date,
    timezone_name, status, invite_token_hash, invite_expires_at, max_members
  ) VALUES (
    v_user_id, trim(p_name), p_description, p_duration_days, p_start_date, v_end_date,
    p_timezone_name, 'upcoming', v_token_hash, v_invite_expires_at, 10
  ) RETURNING id INTO v_group_id;

  -- Insert owner membership
  INSERT INTO public.group_members (
    group_id, user_id, project_id, role, share_milestones, joined_at
  ) VALUES (
    v_group_id, v_user_id, p_project_id, 'owner', false, now()
  );

  RETURN jsonb_build_object(
    'group_id', v_group_id,
    'invite_token', v_raw_token,
    'invite_expires_at', v_invite_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_challenge_group(TEXT, TEXT, INTEGER, DATE, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_challenge_group(TEXT, TEXT, INTEGER, DATE, TEXT, UUID) TO authenticated;

-- 3. rotate_group_invite
CREATE OR REPLACE FUNCTION public.rotate_group_invite(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
  v_raw_token TEXT;
  v_token_hash TEXT;
  v_start_instant TIMESTAMPTZ;
  v_invite_expires_at TIMESTAMPTZ;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_group.status != 'upcoming' THEN
    RAISE EXCEPTION 'CANNOT_ROTATE_INVITE_NON_UPCOMING';
  END IF;

  v_raw_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_raw_token, 'sha256'), 'hex');
  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_invite_expires_at := LEAST(now() + INTERVAL '7 days', v_start_instant);

  UPDATE public.challenge_groups
  SET invite_token_hash = v_token_hash,
      invite_expires_at = v_invite_expires_at,
      updated_at = now()
  WHERE id = p_group_id;

  RETURN jsonb_build_object(
    'invite_token', v_raw_token,
    'invite_expires_at', v_invite_expires_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rotate_group_invite(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rotate_group_invite(UUID) TO authenticated;

-- 4. preview_group_invite
CREATE OR REPLACE FUNCTION public.preview_group_invite(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_token_hash TEXT;
  v_group RECORD;
  v_member_count INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE invite_token_hash = v_token_hash;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;

  IF v_group.status != 'upcoming' THEN
    RAISE EXCEPTION 'GROUP_ALREADY_STARTED';
  END IF;

  IF now() >= v_group.invite_expires_at THEN
    RAISE EXCEPTION 'INVITE_EXPIRED';
  END IF;

  SELECT COUNT(*) INTO v_member_count 
  FROM public.group_members 
  WHERE group_id = v_group.id AND left_at IS NULL;

  IF v_member_count >= v_group.max_members THEN
    RAISE EXCEPTION 'GROUP_FULL';
  END IF;

  RETURN jsonb_build_object(
    'group_id', v_group.id,
    'name', v_group.name,
    'description', v_group.description,
    'duration_days', v_group.duration_days,
    'start_date', v_group.start_date,
    'end_date', v_group.end_date,
    'timezone_name', v_group.timezone_name,
    'current_members', v_member_count,
    'max_members', v_group.max_members
  );
END;
$$;

REVOKE ALL ON FUNCTION public.preview_group_invite(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_group_invite(TEXT) TO authenticated;

-- 5. join_challenge_group
CREATE OR REPLACE FUNCTION public.join_challenge_group(
  p_token TEXT,
  p_project_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_token_hash TEXT;
  v_group RECORD;
  v_project RECORD;
  v_member_count INTEGER;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  -- Lock group row FOR UPDATE to prevent concurrency race conditions
  SELECT * INTO v_group 
  FROM public.challenge_groups 
  WHERE invite_token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'INVITE_INVALID';
  END IF;

  IF v_group.status != 'upcoming' THEN
    RAISE EXCEPTION 'GROUP_ALREADY_STARTED';
  END IF;

  IF now() >= v_group.invite_expires_at THEN
    RAISE EXCEPTION 'INVITE_EXPIRED';
  END IF;

  -- Check if user is already an active member
  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE group_id = v_group.id AND user_id = v_user_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'ALREADY_A_MEMBER';
  END IF;

  -- Rejoining previously left groups is explicitly disallowed in MVP
  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE group_id = v_group.id AND user_id = v_user_id AND left_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'MEMBER_PREVIOUSLY_LEFT';
  END IF;

  -- Check capacity
  SELECT COUNT(*) INTO v_member_count 
  FROM public.group_members 
  WHERE group_id = v_group.id AND left_at IS NULL;

  IF v_member_count >= v_group.max_members THEN
    RAISE EXCEPTION 'GROUP_FULL';
  END IF;

  -- Validate linked project
  SELECT * INTO v_project 
  FROM public.projects 
  WHERE id = p_project_id AND user_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_FOUND_OR_NOT_OWNED';
  END IF;

  IF v_project.status != 'active' THEN
    RAISE EXCEPTION 'PROJECT_MUST_BE_ACTIVE';
  END IF;

  IF v_project.duration_days != v_group.duration_days THEN
    RAISE EXCEPTION 'PROJECT_DURATION_MISMATCH';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE project_id = p_project_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'PROJECT_ALREADY_LINKED_TO_ACTIVE_GROUP';
  END IF;

  -- Atomically insert membership
  INSERT INTO public.group_members (
    group_id, user_id, project_id, role, share_milestones, joined_at
  ) VALUES (
    v_group.id, v_user_id, p_project_id, 'member', false, now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'group_id', v_group.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_challenge_group(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_challenge_group(TEXT, UUID) TO authenticated;

-- 6. leave_group
CREATE OR REPLACE FUNCTION public.leave_group(p_group_id UUID)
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

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id = v_user_id THEN
    RAISE EXCEPTION 'OWNER_CANNOT_LEAVE_MUST_TRANSFER_OR_CLOSE';
  END IF;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'CANNOT_LEAVE_COMPLETED_OR_CLOSED_GROUP';
  END IF;

  UPDATE public.group_members
  SET left_at = now(),
      project_id = NULL,
      updated_at = now()
  WHERE group_id = p_group_id AND user_id = v_user_id AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_ACTIVE_MEMBER';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.leave_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_group(UUID) TO authenticated;

-- 7. remove_group_member
CREATE OR REPLACE FUNCTION public.remove_group_member(
  p_group_id UUID,
  p_member_user_id UUID
) RETURNS JSONB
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

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF p_member_user_id = v_user_id THEN
    RAISE EXCEPTION 'CANNOT_REMOVE_SELF_AS_OWNER';
  END IF;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'CANNOT_REMOVE_MEMBERS_FROM_COMPLETED_OR_CLOSED_GROUP';
  END IF;

  UPDATE public.group_members
  SET left_at = now(),
      project_id = NULL,
      updated_at = now()
  WHERE group_id = p_group_id AND user_id = p_member_user_id AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TARGET_NOT_ACTIVE_MEMBER';
  END IF;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.remove_group_member(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_group_member(UUID, UUID) TO authenticated;

-- 8. transfer_group_owner
CREATE OR REPLACE FUNCTION public.transfer_group_owner(
  p_group_id UUID,
  p_new_owner_user_id UUID
) RETURNS JSONB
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

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'CANNOT_TRANSFER_OWNERSHIP_NON_UPCOMING_OR_ACTIVE';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.group_members 
    WHERE group_id = p_group_id AND user_id = p_new_owner_user_id AND left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'RECIPIENT_NOT_ACTIVE_MEMBER';
  END IF;

  -- Atomically swap owner and roles
  UPDATE public.challenge_groups
  SET owner_id = p_new_owner_user_id,
      updated_at = now()
  WHERE id = p_group_id;

  UPDATE public.group_members
  SET role = 'member',
      updated_at = now()
  WHERE group_id = p_group_id AND user_id = v_user_id;

  UPDATE public.group_members
  SET role = 'owner',
      updated_at = now()
  WHERE group_id = p_group_id AND user_id = p_new_owner_user_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.transfer_group_owner(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transfer_group_owner(UUID, UUID) TO authenticated;

-- 9. close_group
CREATE OR REPLACE FUNCTION public.close_group(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id UUID;
  v_group RECORD;
  v_now TIMESTAMPTZ := now();
  v_start_instant TIMESTAMPTZ;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  IF v_group.owner_id IS NULL OR v_group.owner_id != v_user_id THEN
    RAISE EXCEPTION 'NOT_GROUP_OWNER' USING ERRCODE = '42501';
  END IF;

  IF v_group.status NOT IN ('upcoming', 'active') THEN
    RAISE EXCEPTION 'GROUP_ALREADY_COMPLETED_OR_CLOSED';
  END IF;

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);

  -- Snapshot results up to closed_at
  WITH member_scores AS (
    SELECT 
      gm.id AS member_id,
      COUNT(DISTINCT (dl.created_at AT TIME ZONE v_group.timezone_name)::DATE) AS days_count,
      COUNT(DISTINCT m.id) FILTER (WHERE gm.share_milestones = true AND m.completed_at >= v_start_instant AND m.completed_at <= v_now) AS milestone_count
    FROM public.group_members gm
    LEFT JOIN public.projects p ON p.id = gm.project_id
    LEFT JOIN public.daily_logs dl ON dl.project_id = p.id 
      AND length(trim(dl.what_completed)) >= 10
      AND dl.created_at >= v_start_instant 
      AND dl.created_at <= v_now
    LEFT JOIN public.milestones m ON m.project_id = p.id
    WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
    GROUP BY gm.id
  ),
  ranked_scores AS (
    SELECT 
      member_id,
      days_count,
      milestone_count,
      DENSE_RANK() OVER (ORDER BY days_count DESC) as calc_rank
    FROM member_scores
  )
  UPDATE public.group_members gm
  SET final_days_logged = rs.days_count,
      final_milestones_completed = rs.milestone_count,
      final_rank = rs.calc_rank,
      finalized_at = v_now,
      project_id = NULL,
      updated_at = v_now
  FROM ranked_scores rs
  WHERE gm.id = rs.member_id;

  UPDATE public.challenge_groups
  SET status = 'closed',
      closed_at = v_now,
      invite_token_hash = NULL,
      updated_at = v_now
  WHERE id = p_group_id;

  RETURN jsonb_build_object('success', true);
END;
$$;

REVOKE ALL ON FUNCTION public.close_group(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_group(UUID) TO authenticated;

-- 10. get_group_leaderboard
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

  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;

  -- Caller must be active member or owner (handles ownerless groups safely without NULL bypass)
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_user_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- Synchronize lifecycle before returning standings
  PERFORM public.sync_group_lifecycle(p_group_id);
  SELECT * INTO v_group FROM public.challenge_groups WHERE id = p_group_id;

  v_start_instant := (v_group.start_date::timestamp AT TIME ZONE v_group.timezone_name);
  v_end_instant := ((v_group.end_date + 1)::timestamp AT TIME ZONE v_group.timezone_name);

  IF v_group.status IN ('completed', 'closed') THEN
    -- Return frozen final results
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_id', gm.user_id,
        'display_name', prof.display_name,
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
    -- Real-time calculation during active challenge
    WITH member_activity AS (
      SELECT 
        gm.user_id,
        prof.display_name,
        gm.role,
        gm.share_milestones,
        COUNT(DISTINCT (dl.created_at AT TIME ZONE v_group.timezone_name)::DATE) AS days_count,
        COUNT(DISTINCT m.id) FILTER (WHERE gm.share_milestones = true AND m.completed_at >= v_start_instant AND m.completed_at < v_end_instant) AS milestone_count
      FROM public.group_members gm
      JOIN public.profiles prof ON prof.id = gm.user_id
      LEFT JOIN public.projects p ON p.id = gm.project_id
      LEFT JOIN public.daily_logs dl ON dl.project_id = p.id 
        AND length(trim(dl.what_completed)) >= 10
        AND dl.created_at >= v_start_instant 
        AND dl.created_at < v_end_instant
      LEFT JOIN public.milestones m ON m.project_id = p.id
      WHERE gm.group_id = p_group_id AND gm.left_at IS NULL
      GROUP BY gm.user_id, prof.display_name, gm.role, gm.share_milestones
    ),
    ranked_members AS (
      SELECT 
        user_id,
        display_name,
        role,
        share_milestones,
        days_count,
        milestone_count,
        DENSE_RANK() OVER (ORDER BY days_count DESC) AS calc_rank
      FROM member_activity
    )
    SELECT jsonb_agg(
      jsonb_build_object(
        'user_id', rm.user_id,
        'display_name', rm.display_name,
        'role', rm.role,
        'days_logged', rm.days_count,
        'rank', rm.calc_rank,
        'share_milestones', rm.share_milestones,
        'milestones_completed', CASE WHEN rm.share_milestones THEN rm.milestone_count ELSE NULL END
      ) ORDER BY rm.calc_rank ASC, rm.display_name ASC
    ) INTO v_results
    FROM ranked_members rm;

    RETURN COALESCE(v_results, '[]'::jsonb);
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.get_group_leaderboard(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_group_leaderboard(UUID) TO authenticated;

-- 11. save_daily_log
-- Validates caller authentication, project ownership, project status, field constraints,
-- and local calendar date according to the project's timezone (MVP prohibits backfilling).
-- Upserts the daily log entry and idempotently awards milestone achievements (first_log, seven_days_logged).
-- Requires SECURITY DEFINER because user_achievements table mutations are restricted from the authenticated role.
CREATE OR REPLACE FUNCTION public.save_daily_log(
  p_project_id UUID,
  p_work_date DATE,
  p_what_completed TEXT,
  p_blockers TEXT DEFAULT NULL,
  p_next_step TEXT DEFAULT NULL,
  p_minutes_spent INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_project RECORD;
  v_project_today DATE;
  v_log RECORD;
  v_logged_days_count INTEGER;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  IF p_project_id IS NULL THEN
    RAISE EXCEPTION 'PROJECT_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  -- 1. Validate project ownership and active status
  SELECT * INTO v_project
  FROM public.projects
  WHERE id = p_project_id AND user_id = v_caller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PROJECT_NOT_OWNED' USING ERRCODE = '42501';
  END IF;

  IF v_project.status != 'active' THEN
    RAISE EXCEPTION 'PROJECT_NOT_ACTIVE' USING ERRCODE = '22000';
  END IF;

  -- 2. Date validation: must match current calendar date in project timezone (no backfill in MVP)
  v_project_today := (now() AT TIME ZONE v_project.timezone_name)::DATE;
  IF p_work_date IS NULL OR p_work_date != v_project_today THEN
    RAISE EXCEPTION 'LOG_DATE_INVALID' USING ERRCODE = '22000';
  END IF;

  -- 3. Field constraints validation
  IF length(trim(COALESCE(p_what_completed, ''))) < 10 OR length(p_what_completed) > 2000 THEN
    RAISE EXCEPTION 'INVALID_COMPLETION_SUMMARY' USING ERRCODE = '22000';
  END IF;

  IF p_blockers IS NOT NULL AND length(p_blockers) > 1000 THEN
    RAISE EXCEPTION 'INVALID_BLOCKERS_LENGTH' USING ERRCODE = '22000';
  END IF;

  IF p_next_step IS NOT NULL AND length(p_next_step) > 1000 THEN
    RAISE EXCEPTION 'INVALID_NEXT_STEP_LENGTH' USING ERRCODE = '22000';
  END IF;

  IF p_minutes_spent IS NOT NULL AND (p_minutes_spent < 0 OR p_minutes_spent > 1440) THEN
    RAISE EXCEPTION 'INVALID_MINUTES_SPENT' USING ERRCODE = '22000';
  END IF;

  -- 4. Upsert daily log (preserves created_at, project_id, work_date on conflict)
  INSERT INTO public.daily_logs (
    project_id,
    work_date,
    what_completed,
    blockers,
    next_step,
    minutes_spent,
    created_at,
    updated_at
  )
  VALUES (
    p_project_id,
    p_work_date,
    trim(p_what_completed),
    NULLIF(trim(p_blockers), ''),
    NULLIF(trim(p_next_step), ''),
    p_minutes_spent,
    now(),
    now()
  )
  ON CONFLICT (project_id, work_date) DO UPDATE
  SET what_completed = EXCLUDED.what_completed,
      blockers = EXCLUDED.blockers,
      next_step = EXCLUDED.next_step,
      minutes_spent = EXCLUDED.minutes_spent,
      updated_at = now()
  RETURNING * INTO v_log;

  -- 5. Idempotent achievement awards
  -- Award first_log
  INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
  VALUES (v_caller_id, 'first_log', now())
  ON CONFLICT (user_id, achievement_key) DO NOTHING;

  -- Award seven_days_logged if qualifying day count reaches 7
  SELECT COUNT(DISTINCT dl.work_date) INTO v_logged_days_count
  FROM public.daily_logs dl
  JOIN public.projects p ON p.id = dl.project_id
  WHERE p.user_id = v_caller_id
    AND length(trim(dl.what_completed)) >= 10;

  IF v_logged_days_count >= 7 THEN
    INSERT INTO public.user_achievements (user_id, achievement_key, earned_at)
    VALUES (v_caller_id, 'seven_days_logged', now())
    ON CONFLICT (user_id, achievement_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'id', v_log.id,
    'project_id', v_log.project_id,
    'work_date', v_log.work_date,
    'what_completed', v_log.what_completed,
    'blockers', v_log.blockers,
    'next_step', v_log.next_step,
    'minutes_spent', v_log.minutes_spent,
    'created_at', v_log.created_at,
    'updated_at', v_log.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_daily_log(UUID, DATE, TEXT, TEXT, TEXT, INTEGER) TO authenticated;

-- 12. list_my_groups
-- Returns safe metadata for all active/relevant groups in which the authenticated caller is an active member.
-- Synchronizes lifecycle state before returning so statuses reflect current server time.
-- Uses SECURITY DEFINER to aggregate active member counts and compute current lifecycle status without broad table grants.
CREATE OR REPLACE FUNCTION public.list_my_groups()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_results JSONB;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  -- Synchronize lifecycle for all groups caller belongs to
  PERFORM public.sync_group_lifecycle(gm.group_id)
  FROM public.group_members gm
  WHERE gm.user_id = v_caller_id AND gm.left_at IS NULL;

  SELECT jsonb_agg(
    jsonb_build_object(
      'group_id', cg.id,
      'name', cg.name,
      'description', cg.description,
      'duration_days', cg.duration_days,
      'start_date', cg.start_date,
      'end_date', cg.end_date,
      'timezone_name', cg.timezone_name,
      'status', cg.status,
      'max_members', cg.max_members,
      'member_count', (
        SELECT COUNT(*) 
        FROM public.group_members m_cnt 
        WHERE m_cnt.group_id = cg.id AND m_cnt.left_at IS NULL
      ),
      'my_role', gm.role,
      'my_project_id', gm.project_id,
      'my_share_milestones', gm.share_milestones,
      'joined_at', gm.joined_at,
      'final_days_logged', gm.final_days_logged,
      'final_rank', gm.final_rank
    ) ORDER BY cg.start_date DESC, cg.created_at DESC
  ) INTO v_results
  FROM public.group_members gm
  JOIN public.challenge_groups cg ON cg.id = gm.group_id
  WHERE gm.user_id = v_caller_id
    AND gm.left_at IS NULL;

  RETURN COALESCE(v_results, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_groups() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_groups() TO authenticated;

-- 13. get_group_overview
-- Verifies caller is an active member of the specified group and returns safe group metadata and owner display name.
-- If the caller is not an active member, raises NOT_GROUP_MEMBER (never leaks group existence to non-members).
-- Uses SECURITY DEFINER to retrieve the group owner's display name without exposing broad profiles table access.
CREATE OR REPLACE FUNCTION public.get_group_overview(p_group_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_id UUID;
  v_group RECORD;
  v_member RECORD;
  v_member_count INTEGER;
  v_owner_display_name TEXT;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED' USING ERRCODE = '42501';
  END IF;

  IF p_group_id IS NULL THEN
    RAISE EXCEPTION 'GROUP_ID_REQUIRED' USING ERRCODE = '22004';
  END IF;

  -- 1. Fetch group record
  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- 2. Authorization: caller must be active member or owner (handles ownerless groups safely without NULL bypass)
  IF (v_group.owner_id IS NULL OR v_group.owner_id != v_caller_id) AND NOT public.is_active_member_of(p_group_id) THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- 3. Verify caller membership row for details
  SELECT role, project_id, share_milestones, joined_at
  INTO v_member
  FROM public.group_members
  WHERE group_id = p_group_id
    AND user_id = v_caller_id
    AND left_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_GROUP_MEMBER' USING ERRCODE = '42501';
  END IF;

  -- 4. Synchronize lifecycle state
  PERFORM public.sync_group_lifecycle(p_group_id);

  -- Re-fetch group after lifecycle sync in case status changed
  SELECT * INTO v_group
  FROM public.challenge_groups
  WHERE id = p_group_id;

  -- 5. Count active members
  SELECT COUNT(*) INTO v_member_count
  FROM public.group_members
  WHERE group_id = p_group_id AND left_at IS NULL;

  -- 6. Fetch owner display name
  IF v_group.owner_id IS NOT NULL THEN
    SELECT display_name INTO v_owner_display_name
    FROM public.profiles
    WHERE id = v_group.owner_id;
  END IF;

  RETURN jsonb_build_object(
    'id', v_group.id,
    'name', v_group.name,
    'description', v_group.description,
    'duration_days', v_group.duration_days,
    'start_date', v_group.start_date,
    'end_date', v_group.end_date,
    'timezone_name', v_group.timezone_name,
    'max_members', v_group.max_members,
    'status', v_group.status,
    'member_count', v_member_count,
    'owner_id', v_group.owner_id,
    'owner_display_name', COALESCE(v_owner_display_name, 'Unknown'),
    'my_role', v_member.role,
    'my_project_id', v_member.project_id,
    'my_share_milestones', v_member.share_milestones,
    'joined_at', v_member.joined_at,
    'finalized_at', v_group.finalized_at,
    'closed_at', v_group.closed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_group_overview(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_group_overview(UUID) TO authenticated;

-- 14. delete_user_data
CREATE OR REPLACE FUNCTION public.delete_user_data(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Strict Administrative Role Guard
  IF (COALESCE(auth.role(), '') != 'service_role' AND session_user != 'postgres') THEN
    RAISE EXCEPTION 'FORBIDDEN_SERVICE_ROLE_ONLY' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'INVALID_ARGUMENT_NULL_USER_ID' USING ERRCODE = '22004';
  END IF;

  -- 1. Close owned upcoming/active groups & revoke invite tokens (Adheres to 14-day rule)
  UPDATE public.challenge_groups
  SET status = 'closed',
      closed_at = now(),
      owner_id = NULL,
      invite_token_hash = NULL,
      updated_at = now()
  WHERE owner_id = p_user_id
    AND status IN ('upcoming', 'active');

  -- 2. Clear project links across all memberships
  UPDATE public.group_members
  SET project_id = NULL,
      updated_at = now()
  WHERE user_id = p_user_id;

  -- 3. Delete profile record (cascades to projects, logs, milestones, memberships, achievements)
  DELETE FROM public.profiles
  WHERE id = p_user_id;

END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_data(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_data(UUID) TO service_role;

