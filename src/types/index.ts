export type ProjectStatus = 'active' | 'paused' | 'completed' | 'abandoned';
export type ProjectCategory = 'software' | 'open_source' | 'learning' | 'design' | 'other';
export type GroupStatus = 'upcoming' | 'active' | 'completed' | 'closed';
export type MemberRole = 'owner' | 'member';

export type AchievementKey =
  | 'first_log'
  | 'first_milestone'
  | 'seven_days_logged'
  | 'first_project_completed'
  | 'first_group_completed';
