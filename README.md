# App Steps

A minimalist 15- and 30-day sprint accountability tracker with Challenge Groups for builders, engineers, and creators.

---

## Download (Android APK)

Download the latest standalone `.apk` directly from the [Releases](../../releases/latest) page and install it on your Android device (enable *Install unknown apps* if prompted).

---

## Core Features

- **15- and 30-Day Sprints:** Structured focus challenges with custom categories, project target dates, milestone tracking, and post-sprint completion summaries.
- **Daily Progress Logs:** Timezone-aware daily check-ins to record what you shipped, current blockers, next steps, and minutes invested.
- **Fair Zero-Head-Start Challenge Groups:** Invite-based group sprints (minimum 2 members to start) with strictly windowed leaderboard scoring (`start_date` to `end_date`), equal duration percentages, and opt-in milestone count sharing.
- **Custom Circular Avatars & Vector Characters:** Multi-touch pan and pinch-to-zoom circular avatar cropper with cloud upload support, 8 built-in flat-vector character presets, and unique `@username` claiming after email verification.
- **Offline Local Reminders & Group Push Notifications:** Smart daily local reminders that automatically silence once you log for the day, paired with remote Challenge Group alerts and a dedicated system Permissions screen.
- **Warm-White Light & Pure-Black Dark Themes:** High-contrast editorial layout with `Plus Jakarta Sans` typography, a 4-accent palette (`#C6F36B`, `#FF805D`, `#82B8FF`, `#C5A5FF`), subtle haptics, and Reduce Motion support.

---

## Tech Stack

- **Mobile Framework:** React Native (`0.88.0`), Expo SDK 58, Expo Router
- **Language:** TypeScript (strict mode)
- **Backend & Database:** Supabase (Auth with PKCE & OTP, PostgreSQL with Row-Level Security & atomic RPCs, Storage, Deno Edge Functions)
- **Local Persistence & Native APIs:** `expo-secure-store` (chunked token storage), `AsyncStorage`, `expo-notifications`, `expo-image-picker`, `expo-image-manipulator`, `react-native-gesture-handler`, `expo-haptics`

---

## Local Setup

### 1. Install Dependencies

```bash
git clone https://github.com/<your-username>/app-steps.git
cd app-steps
npm install
```

### 2. Configure Environment Variables

Copy the example environment file and add your Supabase project URL and public anon key:

```bash
cp .env.example .env
```

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-publishable-key
```

> **Note:** Never place `service_role` keys, database passwords, or server secrets inside `.env` or client source files. Only `EXPO_PUBLIC_` variables are bundled into the app.

### 3. Start the Development Server

```bash
npx expo start
```

Open the app in **Expo Go** on Android/iOS or run on a local emulator/development build.

### Quality Checks

```bash
npm run typecheck
npm run lint
npm test
```

### Database & Edge Functions (Optional Self-Hosting)

If hosting your own Supabase instance, apply the ordered migrations in `supabase/migrations/` (`000001` through `000027`) and deploy the Edge Functions in `supabase/functions/` (`delete-account` and `send-group-push`).

---

## Acknowledgments

App Steps was built using AI-assisted development workflows, including **Antigravity's free plan**, alongside React Native, Expo, and Supabase.

---

## License

MIT License. See [LICENSE](LICENSE) for details.
