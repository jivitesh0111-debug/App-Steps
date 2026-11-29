export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type ProjectStatus = 'active' | 'paused' | 'completed' | 'abandoned';
export type ProjectCategory = 'software' | 'open_source' | 'learning' | 'design' | 'other';
export type GroupStatus = 'waiting' | 'upcoming' | 'active' | 'completed' | 'closed';
export type MemberRole = 'owner' | 'member';
export type AchievementKey =
  | 'first_log'
  | 'first_log_created'
  | 'first_milestone'
  | 'seven_days_logged'
  | 'first_project_completed'
  | 'first_project'
  | 'first_group_completed'
  | 'group_join'
  | 'sprint_complete'
  | 'streak_3'
  | 'streak_5'
  | 'streak_7'
  | 'streak_15'
  | 'streak_30'
  | (string & {});

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          display_name: string;
          username: string | null;
          username_changed_at: string | null;
          avatar_url: string | null;
          timezone_name: string;
          adult_attested_at: string | null;
          accepted_terms_version: string | null;
          accepted_terms_at: string | null;
          accepted_privacy_version: string | null;
          accepted_privacy_at: string | null;
          group_notifications_enabled: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          display_name: string;
          username?: string | null;
          username_changed_at?: string | null;
          avatar_url?: string | null;
          timezone_name?: string;
          adult_attested_at?: string | null;
          accepted_terms_version?: string | null;
          accepted_terms_at?: string | null;
          accepted_privacy_version?: string | null;
          accepted_privacy_at?: string | null;
          group_notifications_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          display_name?: string;
          username?: string | null;
          username_changed_at?: string | null;
          avatar_url?: string | null;
          timezone_name?: string;
          adult_attested_at?: string | null;
          accepted_terms_version?: string | null;
          accepted_terms_at?: string | null;
          accepted_privacy_version?: string | null;
          accepted_privacy_at?: string | null;
          group_notifications_enabled?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_push_tokens: {
        Row: {
          id: string;
          user_id: string;
          expo_push_token: string;
          platform: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          expo_push_token: string;
          platform: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          expo_push_token?: string;
          platform?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          user_id: string;
          name: string;
          description: string | null;
          category: ProjectCategory;
          start_date: string;
          duration_days: number;
          timezone_name: string;
          status: ProjectStatus;
          completed_at: string | null;
          end_date?: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          name: string;
          description?: string | null;
          category?: ProjectCategory;
          start_date?: string;
          duration_days: number;
          timezone_name: string;
          status?: ProjectStatus;
          completed_at?: string | null;
          end_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          name?: string;
          description?: string | null;
          category?: ProjectCategory;
          start_date?: string;
          duration_days?: number;
          timezone_name?: string;
          status?: ProjectStatus;
          completed_at?: string | null;
          end_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      daily_logs: {
        Row: {
          id: string;
          project_id: string;
          work_date: string;
          what_completed: string;
          blockers: string | null;
          next_step: string | null;
          minutes_spent: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          work_date: string;
          what_completed: string;
          blockers?: string | null;
          next_step?: string | null;
          minutes_spent?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          work_date?: string;
          what_completed?: string;
          blockers?: string | null;
          next_step?: string | null;
          minutes_spent?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      milestones: {
        Row: {
          id: string;
          project_id: string;
          title: string;
          description: string | null;
          due_date: string | null;
          completed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          project_id: string;
          title: string;
          description?: string | null;
          due_date?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          project_id?: string;
          title?: string;
          description?: string | null;
          due_date?: string | null;
          completed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      challenge_groups: {
        Row: {
          id: string;
          owner_id: string | null;
          name: string;
          description: string | null;
          duration_days: number;
          start_date: string;
          end_date: string;
          timezone_name: string;
          status: GroupStatus;
          invite_token_hash: string | null;
          invite_expires_at: string;
          max_members: number;
          closed_at: string | null;
          finalized_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          owner_id?: string | null;
          name: string;
          description?: string | null;
          duration_days: number;
          start_date: string;
          end_date: string;
          timezone_name: string;
          status?: GroupStatus;
          invite_token_hash?: string | null;
          invite_expires_at: string;
          max_members?: number;
          closed_at?: string | null;
          finalized_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          owner_id?: string | null;
          name?: string;
          description?: string | null;
          duration_days?: number;
          start_date?: string;
          end_date?: string;
          timezone_name?: string;
          status?: GroupStatus;
          invite_token_hash?: string | null;
          invite_expires_at?: string;
          max_members?: number;
          closed_at?: string | null;
          finalized_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      group_members: {
        Row: {
          id: string;
          group_id: string;
          user_id: string;
          project_id: string | null;
          role: MemberRole;
          share_milestones: boolean;
          joined_at: string;
          left_at: string | null;
          final_days_logged: number | null;
          final_milestones_completed: number | null;
          final_rank: number | null;
          finalized_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          group_id: string;
          user_id: string;
          project_id?: string | null;
          role?: MemberRole;
          share_milestones?: boolean;
          joined_at?: string;
          left_at?: string | null;
          final_days_logged?: number | null;
          final_milestones_completed?: number | null;
          final_rank?: number | null;
          finalized_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          group_id?: string;
          user_id?: string;
          project_id?: string | null;
          role?: MemberRole;
          share_milestones?: boolean;
          joined_at?: string;
          left_at?: string | null;
          final_days_logged?: number | null;
          final_milestones_completed?: number | null;
          final_rank?: number | null;
          finalized_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      user_achievements: {
        Row: {
          id: string;
          user_id: string;
          achievement_key: AchievementKey;
          earned_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          achievement_key: AchievementKey;
          earned_at?: string;
        };
        Update: {
          id?: string;
          user_id?: string;
          achievement_key?: AchievementKey;
          earned_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      is_active_member_of: {
        Args: { p_group_id: string };
        Returns: boolean;
      };
      sync_group_lifecycle: {
        Args: { p_group_id: string };
        Returns: void;
      };
      create_challenge_group: {
        Args: {
          p_name: string;
          p_description: string | null;
          p_duration_days: number;
          p_start_date: string;
          p_timezone_name: string;
          p_project_id: string;
        };
        Returns: {
          group_id: string;
          invite_token: string;
          invite_expires_at: string;
        };
      };
      rotate_group_invite: {
        Args: { p_group_id: string };
        Returns: {
          invite_token: string;
          invite_expires_at: string;
        };
      };
      preview_group_invite: {
        Args: { p_token: string };
        Returns: {
          group_id: string;
          name: string;
          description: string | null;
          duration_days: number;
          start_date: string;
          end_date: string;
          timezone_name: string;
          current_members: number;
          max_members: number;
        };
      };
      join_challenge_group: {
        Args: {
          p_token: string;
          p_project_id: string;
        };
        Returns: {
          success: boolean;
          group_id: string;
        };
      };
      leave_group: {
        Args: { p_group_id: string };
        Returns: { success: boolean };
      };
      remove_group_member: {
        Args: {
          p_group_id: string;
          p_member_user_id: string;
        };
        Returns: { success: boolean };
      };
      transfer_group_owner: {
        Args: {
          p_group_id: string;
          p_new_owner_user_id: string;
        };
        Returns: { success: boolean };
      };
      close_group: {
        Args: { p_group_id: string };
        Returns: { success: boolean };
      };
      delete_closed_group: {
        Args: { p_group_id: string };
        Returns: { success: boolean; group_id: string };
      };
      get_group_leaderboard: {
        Args: { p_group_id: string };
        Returns: {
          user_id: string;
          display_name: string;
          username?: string | null;
          avatar_url?: string | null;
          role: MemberRole;
          days_logged: number;
          completion_pct?: number;
          current_streak?: number;
          rank: number;
          share_milestones: boolean;
          milestones_completed: number | null;
        }[];
      };
      save_daily_log: {
        Args: {
          p_project_id: string;
          p_work_date: string;
          p_what_completed: string;
          p_blockers?: string | null;
          p_next_step?: string | null;
          p_minutes_spent?: number | null;
        };
        Returns: {
          id: string;
          project_id: string;
          work_date: string;
          what_completed: string;
          blockers: string | null;
          next_step: string | null;
          minutes_spent: number | null;
          created_at: string;
          updated_at: string;
        };
      };
      list_my_groups: {
        Args: Record<string, never>;
        Returns: {
          group_id: string;
          name: string;
          description: string | null;
          duration_days: number;
          start_date: string;
          end_date: string;
          timezone_name: string;
          status: GroupStatus;
          max_members: number;
          member_count: number;
          my_role: MemberRole;
          my_project_id: string | null;
          my_share_milestones: boolean;
          joined_at: string;
          final_days_logged: number | null;
          final_rank: number | null;
        }[];
      };
      get_group_overview: {
        Args: { p_group_id: string };
        Returns: {
          id: string;
          name: string;
          description: string | null;
          duration_days: number;
          start_date: string;
          end_date: string;
          timezone_name: string;
          max_members: number;
          status: GroupStatus;
          member_count: number;
          owner_id: string | null;
          owner_display_name: string;
          my_role: MemberRole;
          my_project_id: string | null;
          my_share_milestones: boolean;
          joined_at: string;
          finalized_at: string | null;
          closed_at: string | null;
        };
      };
      delete_user_data: {
        Args: { p_user_id: string };
        Returns: void;
      };
      accept_terms: {
        Args: {
          p_terms_version?: string;
          p_privacy_version?: string;
        };
        Returns: boolean;
      };
      has_accepted_terms: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      set_milestone_completed: {
        Args: {
          p_milestone_id: string;
          p_completed: boolean;
        };
        Returns: Database['public']['Tables']['milestones']['Row'];
      };
      complete_project: {
        Args: {
          p_project_id: string;
        };
        Returns: {
          project_id: string;
          status: ProjectStatus;
          duration: number;
          duration_days: number;
          days_logged: number;
          milestones_completed: number;
          total_milestones: number;
          completed_at: string;
        };
      };
      update_display_name: {
        Args: { p_display_name: string };
        Returns: string;
      };
      update_user_profile_identity: {
        Args: {
          p_display_name: string;
          p_username: string | null;
          p_avatar_url?: string | null;
        };
        Returns: Database['public']['Tables']['profiles']['Row'];
      };
      check_username_available: {
        Args: { p_username: string };
        Returns: boolean;
      };
      start_challenge_group: {
        Args: { p_group_id: string };
        Returns: Json;
      };
    };
    Enums: {
      project_status: ProjectStatus;
      project_category: ProjectCategory;
      group_status: GroupStatus;
      member_role: MemberRole;
    };
  };
}
