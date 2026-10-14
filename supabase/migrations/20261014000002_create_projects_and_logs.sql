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
