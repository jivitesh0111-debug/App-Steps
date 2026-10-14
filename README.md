# App Steps

App Steps helps adults finish personal software, open-source, and creative projects through a structured 15-day or 30-day challenge. Users record daily progress, track milestones, and participate in private, invitation-only Challenge Groups where members compare consistency without exposing private daily-log text.

---

## Architecture & Technology Stack

- **Mobile Client:** Android-first native mobile app with React Native + Expo (SDK 57) + TypeScript
- **Navigation:** Expo Router (file-based routing with deep link support: `appsteps://`)
- **Backend:** Supabase Auth + PostgreSQL
- **Security:** PostgreSQL Row-Level Security (RLS) on all exposed tables; atomic operations and safe aggregations via PostgreSQL functions
- **Session Persistence:** `expo-secure-store` with automatic chunking protection against Android Keystore 2048-byte limits

---

## Directory Structure

```text
app-steps/
├── app/                  # Expo Router file-based screens and routes
│   ├── _layout.tsx       # Root layout
│   └── index.tsx         # Initial index route
├── src/
│   ├── components/       # Reusable UI components
│   ├── features/         # Domain feature state and logic
│   ├── lib/              # Client libraries (Supabase, SecureStore, date helpers)
│   │   ├── secure-storage.ts  # SecureStore adapter with Android chunking guard
│   │   └── supabase.ts        # Typed Supabase client initialization
│   └── types/            # Domain and database TypeScript definitions
├── supabase/
│   └── migrations/       # Ordered PostgreSQL schema migrations
├── docs/                 # Architecture, security, and schema documentation
├── assets/               # App icons, splash screens, adaptive icons
├── .env.example          # Template for required environment variables
├── eslint.config.js      # ESLint configuration
├── tsconfig.json         # Strict TypeScript configuration
└── package.json          # Project dependencies and scripts
```

---

## Prerequisites

1. **Node.js:** `v22.13.0` or newer (LTS recommended)
2. **Package Manager:** `npm` (included with Node.js)
3. **Git:** `v2.40+`
4. **Mobile Testing:**
   - Physical Android device with [Expo Go](https://play.google.com/store/apps/details?id=host.exp.exponent) installed, or
   - EAS Build for generating standalone preview APKs

---

## Local Setup

### 1. Clone & Install Dependencies

```bash
git clone <repository-url>
cd app-steps
npm install
```

### 2. Configure Environment Variables

Copy the example environment configuration:

```bash
cp .env.example .env
```

Open `.env` and fill in your Supabase project credentials:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-publishable-key
```

> **Security Notice:** Only public variables prefixed with `EXPO_PUBLIC_` are bundled into the client application. **Never** put Supabase `service_role` secrets, database passwords, or server credentials in `.env` or client source code.

### 3. Start the Development Server

```bash
npm start
```

Press `a` in the terminal to open on a connected Android device or scan the QR code using Expo Go.

---

## Verification & Quality Checks

Run TypeScript compiler check (strict mode):
```bash
npm run typecheck
```

Run ESLint:
```bash
npm run lint
```

---

## Security Model

- **Row-Level Security (RLS):** Enforced on every table. Users can only directly read and modify their own projects, daily logs, and milestones.
- **Privacy by Default:** Daily log completion summaries, blockers, next steps, time spent, and private descriptions are **never** returned to group members.
- **Group Accountability:** Challenge Group leaderboards query safe aggregate statistics only (distinct qualifying active days in the group challenge window).
- **Bearer Invites:** Group invitations use cryptographically random 256-bit tokens, stored only as SHA-256 hashes at rest.

---

## License

MIT License - see [LICENSE](LICENSE) for details.
