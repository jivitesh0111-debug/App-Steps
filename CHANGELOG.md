# Changelog

All notable changes to **App Steps** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0-alpha] - 2026-12-01

### Added
- **15 & 30-Day Personal Sprints:**
  - Focused sprint creation with built-in and custom categories, target milestones (up to 10 per sprint), and monthly visual sprint calendars.
  - Timezone-aware daily progress logging through the `save_daily_log` RPC covering shipped work, blockers, next steps, and minutes invested.
  - Project lifecycle transitions (active, paused, completed, abandoned) with detailed completion and post-abandonment summaries, achievement badges, completion confetti, offline cache hydration, and automatic error scrolling.
- **Fair Challenge Groups:**
  - Group creation and joining via hashed private invite codes (`challenge_groups`, `group_members`).
  - Waiting Lobby workflow requiring at least 2 joined members before the group owner starts the sprint.
  - Zero-head-start leaderboard scoring counting only qualifying daily logs and completed milestones inside the shared `[start_date, end_date]` window against an equal `duration_days` denominator.
  - Opt-in milestone count sharing (`share_milestones`) while keeping each member's project IDs and daily notes private.
- **Custom Profiles & Avatars:**
  - Interactive circular avatar cropper with 1-finger pan, 2-finger pinch-to-zoom, and cloud avatar upload.
  - 8 built-in flat-vector character avatars alongside Android's on-demand photo picker.
  - Post-verification `@username` claiming with live availability checks (`check_username_available`, `update_user_profile_identity`) and a 30-day change cooldown.
- **Smart Notifications & Permissions:**
  - User-scoped notification pre-prompt modal with Android 13+ (`canAskAgain`) permission detection and pre-created notification channels (`daily-reminders`, `group-alerts`).
  - Offline local daily check-in reminders with automatic same-day silencing after logging and configurable evening reminder hours (`7 PM` to `10 PM`).
  - Remote Challenge Group push alerts for member joins and sprint starts, plus per-account notification toggles.
  - Dedicated `Permissions` screen (`app/permissions.tsx`) displaying live system access states and foreground status refresh.
- **Themes, Launcher Icons & Tactile Polish:**
  - Warm-White Light (`#F5F5F0`) and Pure-Black Dark (`#000000`) themes with `Plus Jakarta Sans` typography, Acid Lime (`#C6F36B`), Coral (`#FF805D`), Lilac (`#C5A5FF`), and Code Blue (`#82B8FF`) accents, soft haptic feedback, and Reduce Motion support.
  - Custom Acid Lime and black broken-ring app launcher icons, Android adaptive foreground/monochrome safe-zone icons, splash screen icon, and web favicon.
- **Security Hardening:**
  - Row-Level Security enabled across every `public` table, `security_invoker = true` enforced on `challenge_group_members`, strict ownership policies and column-level update grants, pinned `search_path = ''` on database functions and triggers, and strict JWT plus active-membership validation in Edge Functions.
  - PKCE mobile OAuth flow, chunked `expo-secure-store` session persistence, mandatory Terms & Privacy consent gate, and permanent self-service account deletion (`delete-account`).
