# Changelog

All notable changes to **App Steps** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0-alpha] - 2026-12-01

### Added
- **Core Sprint Tracker:**
  - 15-day and 30-day sprint creation with built-in and custom categories, target milestones (up to 10 per project), and visual sprint calendar grids.
  - Timezone-aware daily progress logging via secure `save_daily_log` RPC with completion, blocker, next-step, and time-spent tracking.
  - Project lifecycle transitions (active, paused, completed, abandoned) with detailed completion and post-abandonment summaries, offline cache hydration, and automatic error auto-scrolling.
- **Fair Challenge Groups:**
  - Group creation and joining via cryptographically hashed 256-bit invite tokens (`challenge_groups`, `group_members`).
  - Waiting Lobby workflow enforcing a minimum of 2 members before the owner can start a sprint.
  - Strict zero-head-start leaderboard scoring counting only qualifying daily logs and milestones within the `[start_date, end_date]` challenge window against an equal `duration_days` denominator.
  - Opt-in milestone count visibility (`share_milestones`) keeping individual project IDs and daily notes private.
- **Custom Avatar Cropper & Identity:**
  - Interactive circular avatar cropper powered by `react-native-gesture-handler` (1-finger pan + 2-finger pinch-to-zoom) and `expo-image-manipulator`.
  - 8 built-in flat-vector character avatars alongside Supabase Storage custom avatar uploads.
  - Post-verification `@username` claiming and live availability checks (`check_username_available`, `update_user_profile_identity`) with a 30-day username change cooldown.
- **Notifications & Privacy-First Permissions:**
  - Branded notification pre-prompt modal scoped per user account with Android 13+ (`canAskAgain`) detection and pre-created notification channels (`daily-reminders`, `group-alerts`).
  - Offline daily reminder scheduler with automatic same-day silencing after logging and configurable evening hours (`7 PM` - `10 PM`).
  - Remote Challenge Group push notifications dispatched via the `send-group-push` Edge Function.
  - Dedicated `Permissions` screen (`app/permissions.tsx`) with live foreground `AppState` status refresh and zero-surveillance commitments.
- **Theme, Motion & Haptics:**
  - Warm-White Light (`#FBFBF9`) and Pure-Black Dark (`#0B0B0C`) themes with `Plus Jakarta Sans` typography, 4-accent palette (`#C6F36B`, `#FF805D`, `#82B8FF`, `#C5A5FF`), centralized soft-haptics engine, Reduce Motion compliance, and completion confetti celebrations.
- **Security Hardening:**
  - Row-Level Security enabled across every `public` table, `security_invoker = true` enforced on `challenge_group_members`, strict ownership policies and column-level update grants, pinned `search_path = ''` on database functions and triggers, and strict JWT + active-membership validation in Edge Functions.
  - PKCE mobile OAuth flow, chunked `expo-secure-store` session persistence, mandatory Terms & Privacy consent gate, and 4-step self-service account deletion (`delete-account`).
