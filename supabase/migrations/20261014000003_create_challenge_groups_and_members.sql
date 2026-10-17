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
