# App Steps

**App Steps** is a privacy-first personal challenge and habit tracker designed to help makers, engineers, and creators complete 15-day or 30-day focus challenges. Built around personal accountability and software craft, users record daily progress logs, navigate milestones, monitor momentum streaks, and retain full sovereignty over their data.

---

## Architecture & Technology Stack

- **Mobile Client:** Native mobile app built with React Native + Expo (SDK 57) + TypeScript in strict mode.
- **Routing & Navigation:** Expo Router file-based navigation with deep linking support (`appsteps://`).
- **Backend & Database:** Supabase PostgreSQL with strict Row-Level Security (RLS) policies on all tables and database constraints. Client code must never `select('*')` on `challenge_groups`; use `list_my_groups`, `get_group_overview`, and `get_group_leaderboard`.
- **RPC Layer:** Privileged operations (daily log submission with challenge window validation, milestone completion, project status transitions, and achievement awards) are executed through atomic PostgreSQL RPC functions.
- **Edge Functions:** Deno runtime Supabase Edge Function (`delete-account`) for atomic 4-step user identity and relational data erasure.
- **Session Security:** `expo-secure-store` with automatic token chunking to protect against the Android Keystore 2,048-byte single-entry size limit.
- **Transactional Email:** Brevo (Sendinblue) transactional SMTP for email verification and password recovery.
- **Privacy Standard:** Zero advertising SDKs, zero cross-app behavioral tracking beacons, zero selling or renting of user data.

---

## Directory Structure

```text
app-steps/
├── app/                          # Expo Router screens
│   ├── (auth)/                   # Authentication route group
│   │   ├── welcome.tsx           # Entry splash & mode selection
│   │   ├── sign-in.tsx           # Sign In screen with deletion confirmation
│   │   ├── sign-up.tsx           # Account registration with age attestation
│   │   ├── verify-email.tsx      # Email verification code confirmation
│   │   ├── forgot-password.tsx   # Password recovery flow
│   │   └── consent.tsx           # Terms & Privacy v1.0 consent gate
│   ├── projects/                 # Project lifecycle screens
│   │   ├── new.tsx               # Project creation flow
│   │   └── [id]/                 # Active project details, edit & daily logging
│   ├── account.tsx               # Account details & self-service data deletion
│   ├── privacy.tsx               # In-app Privacy Policy (Version 1.0)
│   ├── terms.tsx                 # Plain-language Terms of Service
│   ├── _layout.tsx               # Root navigation stack & auth/consent route guards
│   └── index.tsx                 # Dashboard screen with active challenges & quotes
├── src/
│   ├── components/               # UI components (Button, Input, Calendar, Stride AI)
│   ├── features/                 # Auth and project business logic
│   ├── lib/                      # Pure utilities (date-utils, account-service, quotes)
│   └── theme.ts                  # Centralized design tokens (colors, spacing, typography)
├── supabase/
│   ├── functions/                # Deno Edge Functions
│   │   └── delete-account/       # Service-role account & data deletion endpoint
│   ├── migrations/               # Ordered PostgreSQL schema migrations (000001 - 000014)
│   └── tests/                    # PostgreSQL RLS & integrity test suite
├── assets/                       # App icons, splash screens, and adaptive Android icons
├── app.json                      # Expo application manifest & Android package configuration
├── eas.json                      # EAS Build profiles for Android Alpha APK generation
├── package.json                  # Dependencies, test runner, and quality scripts
└── tsconfig.json                 # TypeScript strict compiler configuration
```

---

## Prerequisites

1. **Node.js:** `v22.13.0` or newer (LTS recommended)
2. **Package Manager:** `npm` (bundled with Node.js)
3. **Expo & EAS CLI:**
   ```bash
   npm install -g eas-cli
   ```
4. **Supabase CLI:** (Optional, for running migrations and deploying Edge Functions)
   ```bash
   npm install -g supabase
   ```
5. **Testing Environment:**
   - Physical Android device with [Expo Go](https://play.google.com/store/apps/details?id=host.exp.exponent) installed, or
   - Android device configured to install standalone Alpha `.apk` builds.

---

## Local Setup & Configuration

### 1. Clone & Install Dependencies

```bash
git clone <repository-url>
cd app-steps
npm install
```

### 2. Configure Environment Variables

Copy the template configuration file:

```bash
cp .env.example .env
```

Open `.env` and set your Supabase publishable credentials:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-publishable-key
```

> **Security Guardrail:** Only environment variables prefixed with `EXPO_PUBLIC_` are bundled into the client mobile bundle. **Never** put Supabase `service_role` keys, database passwords, or server secrets in `.env` or client source code.

---

## Database Migrations & RLS Tests

All database tables, Row-Level Security rules, database triggers, and RPC functions are managed via versioned PostgreSQL migrations in `supabase/migrations/`.

### 1. Applying Migrations in Order

Apply migrations using the Supabase CLI or by executing them sequentially in the Supabase SQL Editor:

1. `20261014000001_create_extensions_and_profiles.sql` - Core extensions, profiles table, and user creation triggers.
2. `20261014000002_create_projects_and_logs.sql` - Projects, daily logs, milestones, and integrity checks.
3. `20261014000003_create_challenge_groups_and_members.sql` - Group invites, memberships, and privacy boundaries.
4. `20261014000004_create_user_achievements.sql` - Badges, achievement definitions, and user achievement records.
5. `20261014000005_enable_rls_and_policies.sql` - Row-Level Security (RLS) activation on all public tables.
6. `20261014000006_create_secure_functions_and_rpcs.sql` - Secure RPC functions (`save_daily_log`, `set_milestone_completed`, `delete_user_data`).
7. `20261014000007_fix_capacity_and_security_blockers.sql` - Service-role guards and capacity fixes.
8. `20261014000008_lock_direct_writes.sql` - Direct write locks on completion fields.
9. `20261014000009_consent_gate.sql` - Mandatory Terms & Privacy v1.0 consent verification gate on RPCs.
10. `20261014000010_project_integrity.sql` - `guard_project_integrity` trigger preventing forged completions and validating windows.
11. `20261014000011_milestone_due_date.sql` - Required milestone target due dates within challenge windows.
12. `20261014000012_achievement_rules.sql` - Project completion rules and idempotent badge awards.

If using Supabase CLI:
```bash
supabase db push
```

### 2. Running Database Integrity & RLS Verification Suite

To verify database security, execute the comprehensive test suite in `supabase/tests/rls_project_tests.sql` as the `postgres` role (e.g., inside the Supabase SQL Editor or via `psql`):

```bash
psql "$SUPABASE_DB_URL" -f supabase/tests/rls_project_tests.sql
```

The suite runs inside a single database transaction and automatically rolls back (`ROLLBACK;`) at the conclusion. It verifies:
- Anti-tampering guards denying forged `completed_at` timestamps on projects and milestones.
- Challenge window boundary enforcement in `save_daily_log`.
- Cross-user tenant isolation under active RLS.
- Idempotent milestone achievement awards.
- Mandatory consent enforcement on all mutating operations.

---

## Deploying Edge Functions

The `delete-account` Edge Function provides a secure, administrative 4-step workflow that purges relational data and deletes the Supabase Auth user record.

### Deploying `delete-account`

```bash
supabase functions deploy delete-account
```

Ensure the following environment secrets are set in your Supabase project dashboard (Settings -> Edge Functions):
- `SUPABASE_URL`: Your Supabase project URL.
- `SUPABASE_ANON_KEY`: Your Supabase anon public key.
- `SUPABASE_SERVICE_ROLE_KEY`: Your trusted administrative service role key (used strictly inside the Edge Function).

---

## Running Quality Checks

Run all verification suites prior to building or releasing:

```bash
# 1. Run unit test suite (79 tests across 18 test suites)
npm test

# 2. Strict TypeScript type check
npm run typecheck

# 3. Expo ESLint rules & React Compiler audit
npm run lint
```

---

## Development & Phone Tunnel

To preview and test the application on a physical mobile device over an encrypted network tunnel:

```bash
npx expo start --tunnel
```

Scan the generated QR code using the **Expo Go** application on your Android device (or press `a` in the terminal to launch on a connected Android emulator).

---

## Building Android Alpha APK (EAS)

The project is pre-configured with `eas.json` and `app.json` for generating standalone Android `.apk` files without requiring Google Play Store distribution.

### 1. `app.json` Manifest Audit
- `android.package`: `com.appsteps.tracker`
- `scheme`: `appsteps`
- Clean Android permissions: strictly `["INTERNET"]` (no unnecessary camera, location, or contacts access).

### 2. Configure EAS Secrets
Ensure your Supabase public credentials are registered in EAS:

```bash
eas secret:create --scope project --name EXPO_PUBLIC_SUPABASE_URL --value "https://your-project-ref.supabase.co"
eas secret:create --scope project --name EXPO_PUBLIC_SUPABASE_ANON_KEY --value "your-supabase-anon-publishable-key"
```

### 3. Build the Standalone APK

Run the EAS build command using the `preview` or `alpha` profile:

```bash
# Cloud EAS build
eas build --platform android --profile preview

# Or build locally using local Android SDK and Docker
eas build --platform android --profile preview --local
```

Once the build finishes, download the generated `.apk` file directly to your Android device to install and test the Alpha build.

---

## Privacy & Self-Service Account Deletion

- **In-App Privacy Policy (`app/privacy.tsx`):** Outlines the data collected (email, challenge projects, daily logs, milestones, streaks), infrastructure providers (Supabase, Brevo), and strict anti-tracking guarantees.
- **Account Management & Deletion (`app/account.tsx`):** Users can review account information, inspect privacy commitments, sign out, or permanently delete their account.
- **Permanent Purge Confirmation:** Deleting an account requires typing `DELETE` in all caps. Upon confirmation, the `delete-account` Edge Function wipes all database records and authentication identities, and local storage tokens are purged immediately.

---

## License

MIT License. See [LICENSE](LICENSE) for details.
