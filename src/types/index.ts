import { Database } from './database.types';

export * from './database.types';

export type Profile = Database['public']['Tables']['profiles']['Row'];
export type ProfileInsert = Database['public']['Tables']['profiles']['Insert'];
export type ProfileUpdate = Database['public']['Tables']['profiles']['Update'];

export type Project = Database['public']['Tables']['projects']['Row'];
export type ProjectInsert = Database['public']['Tables']['projects']['Insert'];
export type ProjectUpdate = Database['public']['Tables']['projects']['Update'];

export type DailyLog = Database['public']['Tables']['daily_logs']['Row'];
export type DailyLogInsert = Database['public']['Tables']['daily_logs']['Insert'];
export type DailyLogUpdate = Database['public']['Tables']['daily_logs']['Update'];

export type Milestone = Database['public']['Tables']['milestones']['Row'];
export type MilestoneInsert = Database['public']['Tables']['milestones']['Insert'];
export type MilestoneUpdate = Database['public']['Tables']['milestones']['Update'];

export type ChallengeGroup = Database['public']['Tables']['challenge_groups']['Row'];
export type ChallengeGroupInsert = Database['public']['Tables']['challenge_groups']['Insert'];

export type GroupMember = Database['public']['Tables']['group_members']['Row'];
export type GroupMemberInsert = Database['public']['Tables']['group_members']['Insert'];

export type UserAchievement = Database['public']['Tables']['user_achievements']['Row'];

export interface LeaderboardEntry {
  user_id: string;
  display_name: string;
  username?: string | null;
  avatar_url?: string | null;
  role: 'owner' | 'member';
  days_logged: number;
  completion_pct?: number;
  current_streak?: number;
  rank: number;
  share_milestones: boolean;
  milestones_completed: number | null;
}

export type GroupOverview = Database['public']['Functions']['get_group_overview']['Returns'];
export type GroupListItem = Database['public']['Functions']['list_my_groups']['Returns'][number];
export type GroupInvitePreview = Database['public']['Functions']['preview_group_invite']['Returns'];

export interface CreateChallengeGroupParams {
  name: string;
  description?: string | null;
  durationDays: 15 | 30;
  startDate: string;
  timezoneName: string;
  projectId: string;
}

export type ProjectCompletionSummary = Database['public']['Functions']['complete_project']['Returns'];

