# App Steps

A minimalist mobile accountability app built around fixed 15- and 30-day sprints and fair, zero-head-start challenge groups.

---

## Download (Android APK)

You can install the latest Android alpha build directly from the [Releases](../../releases/latest) page:

1. Open the [Releases](../../releases/latest) page on your Android device and download `app-steps-v1.0.0-alpha.apk`.
2. Open the downloaded `.apk` file from your notifications or Files app, and allow **Install unknown apps** if Android prompts you.
3. Complete installation and open **App Steps** to create your account or sign in.

---

## Why App Steps

Most habit trackers give you an infinite checklist that never ends. Once a streak stretches into months, missing a single day feels like failing from scratch, which turns consistency into streak anxiety.

App Steps replaces endless streaks with **fixed 15- and 30-day sprints**. Every project has a defined start date, a clear finish line, and a dedicated completion summary when you reach the end.

When you join a **Challenge Group**, everyone starts on equal footing. Previous logs created before a group starts never carry over into the group leaderboard. Every member begins at zero on launch day and is scored strictly inside the shared sprint window.

---

## Everything Inside the App

- **15 & 30-Day Personal Sprints:** Create focused sprints, log daily progress with one tap, track active streaks, and celebrate finished sprints with confetti and achievements.
- **Fair Challenge Groups:** Create or join groups via private invite codes, link a matching sprint, track live group leaderboards, and start from a waiting lobby (minimum 2 members) so everyone begins at zero on launch day.
- **Custom Profiles & Avatars:** Claim a unique `@username` after email verification, upload and crop custom circular photos via Android's on-demand photo picker, or choose from 8 built-in vector character avatars.
- **Smart Notifications & Privacy:** Offline local daily check-in reminders (automatically silenced once you log today), real-time group push alerts, per-account notification toggles, and a dedicated **Permissions** screen showing exact device access.
- **Design & Themes:** Warm-White Light (`#F5F5F0`) and Pure-Black Dark (`#000000`) modes paired with Acid Lime (`#C6F36B`), Coral (`#FF805D`), Lilac (`#C5A5FF`), and Code Blue (`#82B8FF`) accents, Reduce Motion support, and subtle haptics.
- **Security & Account Control:** Row-level database security isolating every user's private logs, secure on-device session storage, and full permanent account and data deletion (`DELETE` confirmation workflow).

---

## Tech Stack

- **Mobile Framework:** React Native (`0.88.1`), Expo SDK 58, Expo Router
- **Language:** TypeScript (strict mode)
- **Backend & Database:** Supabase (Auth with PKCE and email OTP, PostgreSQL with Row-Level Security and atomic RPCs, Storage, Deno Edge Functions)

---

## Local Development Setup

### 1. Clone and Install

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

Only `EXPO_PUBLIC_` variables are bundled into the client app. Never add `service_role` keys or database passwords to `.env`.

### 3. Start the App

```bash
npx expo start
```

Scan the QR code with Expo Go on Android/iOS or run on an emulator/development build.

### Quality Checks

```bash
npm run typecheck
npm run lint
npm test
```

### Self-Hosted Backend (Optional)

If you are connecting your own Supabase project, apply the ordered SQL migrations in `supabase/migrations/` (`000001` through `000027`) and deploy the Edge Functions in `supabase/functions/` (`delete-account` and `send-group-push`).

---

## License

MIT License. See [LICENSE](LICENSE) for details.

---

## Acknowledgments

App Steps was built with AI-assisted development tools alongside React Native, Expo, and Supabase.
