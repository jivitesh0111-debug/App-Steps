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
