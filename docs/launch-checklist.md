# Production Launch Security Checklist

Before deploying App Steps to production and releasing mobile builds (iOS App Store and Google Play Store), complete every item on this checklist.

---

## 1. Remove `exp://**` from Supabase Redirect URLs
- **Action**: In the Supabase Dashboard, navigate to **Authentication -> URL Configuration -> Redirect URLs**. Delete `exp://**` and any other Expo Go / development wildcards.
- **Rationale**: `exp://**` is intended solely for local development with Expo Go. Leaving wildcard protocols in production allows unauthorized third-party apps or rogue Expo experiences on the same device or network to intercept OAuth authorization tokens and recovery redirects.

---

## 2. Use Exact Deep Link Redirect URL (`appsteps://auth/callback`) Instead of Wildcards
- **Action**:
  - In **Authentication -> URL Configuration -> Redirect URLs**, register only the exact canonical URI:
    ```
    appsteps://auth/callback
    ```
  - Ensure no wildcard entries (such as `appsteps://**` or `appsteps://*`) exist.
- **Rationale**: Wildcard redirect URIs expose OAuth flows to open-redirector vulnerabilities. Setting the exact callback URL ensures that auth tokens and authorization codes can only ever be delivered to the registered application route.

---

## 3. Set a Real Production Site URL
- **Action**:
  - In **Authentication -> URL Configuration**, set the **Site URL** to the production web domain (e.g., `https://appsteps.app` or `https://app.appsteps.io`), not `localhost`, `127.0.0.1`, or an Expo IP.
- **Rationale**: Supabase Auth uses the Site URL as the default fallback target for email confirmations, magic links, and password resets when no explicit redirect is supplied. A legitimate HTTPS domain ensures all web-based auth landing pages are secure and brand-consistent.

---

## 4. Confirm PKCE Flow for Mobile OAuth
- **Action**: Verify that mobile OAuth strictly uses the PKCE (Proof Key for Code Exchange) Authorization Code flow with `exchangeCodeForSession`.
- **Implementation Status**: Confirmed.
  - Mobile client initiates OAuth via `supabase.auth.signInWithOAuth({ provider, options: { redirectTo, skipBrowserRedirect: true } })`.
  - Supabase client generates a cryptographically random code verifier stored locally.
  - The identity provider redirects back to `appsteps://auth/callback?code=...`.
  - The client exchanges the authorization code using `supabase.auth.exchangeCodeForSession(params.code)`.
- **Rationale**: Mobile apps cannot securely keep client secrets. PKCE prevents interception and authorization code injection attacks by requiring proof of the original verifier during token exchange.

---

## 5. Use a Separate Production Supabase Project
- **Action**:
  - Provision a dedicated Supabase project for production, completely separate from the development / test environment (`oqaizlactjqvihnrnwzf`).
  - Run all production database migrations (`000001` through `000009`) in sequence.
  - Verify that Row Level Security (RLS) is enabled and verified on all public tables by running `supabase/tests/rls_verification.sql` and `supabase/tests/rls_consent_tests.sql`.
  - Populate production `.env` / EAS Secrets with the production project URL and publishable key:
    ```
    EXPO_PUBLIC_SUPABASE_URL=https://<prod-project-ref>.supabase.co
    EXPO_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_...
    ```
- **Rationale**: Isolates live user data from test data and developer experimentation, prevents accidental production table drops or credential exposure during testing, and ensures clean environment boundaries.
