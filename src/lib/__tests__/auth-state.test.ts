import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  isProfileConsentComplete,
  needsProfileSetup,
  determineAuthRoute,
  resolveProfileAuthState,
} from '../consent-utils.ts';
import { isNetworkError } from '../offlineCache.ts';
import type { Profile } from '../../types';

describe('Auth & Consent Rule - isProfileConsentComplete', () => {
  const completeProfile: Profile = {
    id: '11111111-1111-1111-1111-111111111111',
    display_name: 'Test Builder',
    timezone_name: 'America/New_York',
    adult_attested_at: '2026-10-14T00:00:00Z',
    accepted_terms_at: '2026-10-14T00:00:00Z',
    accepted_privacy_at: '2026-10-14T00:00:00Z',
    created_at: '2026-10-14T00:00:00Z',
    updated_at: '2026-10-14T00:00:00Z',
  };

  it('returns true when adult_attested_at, accepted_terms_at, and accepted_privacy_at are all present', () => {
    assert.strictEqual(isProfileConsentComplete(completeProfile), true);
  });

  it('returns false when profile is null or undefined', () => {
    assert.strictEqual(isProfileConsentComplete(null), false);
  });

  it('returns false when adult_attested_at is missing', () => {
    const p = { ...completeProfile, adult_attested_at: null };
    assert.strictEqual(isProfileConsentComplete(p), false);
  });

  it('returns false when accepted_terms_at is missing', () => {
    const p = { ...completeProfile, accepted_terms_at: null };
    assert.strictEqual(isProfileConsentComplete(p), false);
  });

  it('returns false when accepted_privacy_at is missing', () => {
    const p = { ...completeProfile, accepted_privacy_at: null };
    assert.strictEqual(isProfileConsentComplete(p), false);
  });
});

describe('Auth & Consent Rule - Decision Tree (Offline vs Missing Consent)', () => {
  it('RULE 1: Server explicitly confirms missing profile/consent -> consentRequired = true, redirect to consent', () => {
    const unconsentedProfile: Profile = {
      id: '22222222-2222-2222-2222-222222222222',
      display_name: 'New User',
      timezone_name: 'UTC',
      adult_attested_at: null,
      accepted_terms_at: null,
      accepted_privacy_at: null,
      created_at: '2026-10-14T00:00:00Z',
      updated_at: '2026-10-14T00:00:00Z',
    };

    const res = resolveProfileAuthState({
      serverResponded: true,
      serverResponse: unconsentedProfile,
      isNetworkError: false,
      cachedProfile: null,
    });

    assert.strictEqual(res.consentRequired, true);
    assert.strictEqual(res.profileState, 'needs_consent');
    assert.strictEqual(res.isProfileOffline, false);
  });

  it('RULE 2: Server explicitly confirms valid consent -> consentRequired = false, ready for dashboard', () => {
    const consentedProfile: Profile = {
      id: '33333333-3333-3333-3333-333333333333',
      display_name: 'Existing User',
      timezone_name: 'UTC',
      adult_attested_at: '2026-10-14T00:00:00Z',
      accepted_terms_at: '2026-10-14T00:00:00Z',
      accepted_privacy_at: '2026-10-14T00:00:00Z',
      created_at: '2026-10-14T00:00:00Z',
      updated_at: '2026-10-14T00:00:00Z',
    };

    const res = resolveProfileAuthState({
      serverResponded: true,
      serverResponse: consentedProfile,
      isNetworkError: false,
      cachedProfile: null,
    });

    assert.strictEqual(res.consentRequired, false);
    assert.strictEqual(res.profileState, 'ready');
    assert.strictEqual(res.isProfileOffline, false);
  });

  it('RULE 3: Offline with cached profile -> keeps cached profile, consentRequired remains false, enters dashboard offline', () => {
    const cachedProfile: Profile = {
      id: '44444444-4444-4444-4444-444444444444',
      display_name: 'Cached User',
      timezone_name: 'UTC',
      adult_attested_at: '2026-10-14T00:00:00Z',
      accepted_terms_at: '2026-10-14T00:00:00Z',
      accepted_privacy_at: '2026-10-14T00:00:00Z',
      created_at: '2026-10-14T00:00:00Z',
      updated_at: '2026-10-14T00:00:00Z',
    };

    const err = new Error('Network request failed');
    const res = resolveProfileAuthState({
      serverResponded: false,
      serverResponse: null,
      isNetworkError: isNetworkError(err),
      cachedProfile,
    });

    assert.strictEqual(res.consentRequired, false, 'Must NOT trigger consent on network failure');
    assert.strictEqual(res.isProfileOffline, true);
    assert.strictEqual(res.profile?.display_name, 'Cached User');
    assert.strictEqual(res.profileState, 'ready');
  });

  it('RULE 4: 8-second fetch timeout (AbortError) with cached profile -> does not wipe profile or trigger consent redirect', () => {
    const cachedProfile: Profile = {
      id: '55555555-5555-5555-5555-555555555555',
      display_name: 'Timed Out User',
      timezone_name: 'UTC',
      adult_attested_at: '2026-10-14T00:00:00Z',
      accepted_terms_at: '2026-10-14T00:00:00Z',
      accepted_privacy_at: '2026-10-14T00:00:00Z',
      created_at: '2026-10-14T00:00:00Z',
      updated_at: '2026-10-14T00:00:00Z',
    };

    const timeoutErr = new Error('Network request timed out');
    timeoutErr.name = 'AbortError';

    const res = resolveProfileAuthState({
      serverResponded: false,
      serverResponse: null,
      isNetworkError: isNetworkError(timeoutErr),
      cachedProfile,
    });

    assert.strictEqual(res.consentRequired, false);
    assert.strictEqual(res.isProfileOffline, true);
    assert.strictEqual(res.profileState, 'ready');
  });

  it('RULE 5: Cold offline start (no cached profile + timeout) -> stays out of consent flow, marks offline_error', () => {
    const timeoutErr = new Error('Network request timed out');

    const res = resolveProfileAuthState({
      serverResponded: false,
      serverResponse: null,
      isNetworkError: isNetworkError(timeoutErr),
      cachedProfile: null,
    });

    assert.strictEqual(res.consentRequired, false, 'Must NOT redirect to consent on cold offline boot');
    assert.strictEqual(res.isProfileOffline, true);
    assert.strictEqual(res.profile, null);
    assert.strictEqual(res.profileState, 'offline_error');
  });
});

describe('Auth & Profile Setup - needsProfileSetup & determineAuthRoute', () => {
  const profileWithNullUsername: Profile = {
    id: '66666666-6666-6666-6666-666666666666',
    display_name: 'Builder-1234',
    username: null,
    timezone_name: 'UTC',
    adult_attested_at: '2026-10-14T00:00:00Z',
    accepted_terms_at: '2026-10-14T00:00:00Z',
    accepted_privacy_at: '2026-10-14T00:00:00Z',
    created_at: '2026-10-14T00:00:00Z',
    updated_at: '2026-10-14T00:00:00Z',
  };

  it('needsProfileSetup returns true when profile has username null or empty string', () => {
    assert.strictEqual(needsProfileSetup(profileWithNullUsername), true);
    assert.strictEqual(needsProfileSetup({ ...profileWithNullUsername, username: '' }), true);
    assert.strictEqual(needsProfileSetup({ ...profileWithNullUsername, username: '   ' }), true);
  });

  it('needsProfileSetup returns false when profile has a valid claimed username', () => {
    assert.strictEqual(needsProfileSetup({ ...profileWithNullUsername, username: 'alex_builds' }), false);
  });

  it('needsProfileSetup returns false when profile is null (loading / unhydrated)', () => {
    assert.strictEqual(needsProfileSetup(null), false);
  });

  it('routes unverified sign-up flow to verify-email first', () => {
    const route = determineAuthRoute({
      session: { user: { id: 'test-user' } },
      user: { id: 'test-user', email: 'test@example.com' },
      isEmailVerified: false,
      consentRequired: false,
      profile: profileWithNullUsername,
    });
    assert.strictEqual(route, '/(auth)/verify-email', 'Unverified sign-up must route to verification first');
  });

  it('routes verified users with username: null to setup-profile via needsProfileSetup', () => {
    const route = determineAuthRoute({
      session: { user: { id: 'test-user' } },
      user: { id: 'test-user', email: 'test@example.com' },
      isEmailVerified: true,
      consentRequired: false,
      profile: profileWithNullUsername,
    });
    assert.strictEqual(route, '/(auth)/setup-profile', 'Verified users with username: null must route to setup-profile');
  });

  it('routes verified users with claimed username to / (dashboard)', () => {
    const route = determineAuthRoute({
      session: { user: { id: 'test-user' } },
      user: { id: 'test-user', email: 'test@example.com' },
      isEmailVerified: true,
      consentRequired: false,
      profile: { ...profileWithNullUsername, username: 'alex_builds' },
    });
    assert.strictEqual(route, '/', 'Users with complete profile must enter dashboard');
  });

  it('routes unauthenticated users to welcome', () => {
    const route = determineAuthRoute({
      session: null,
      user: null,
      isEmailVerified: false,
      consentRequired: false,
      profile: null,
    });
    assert.strictEqual(route, '/(auth)/welcome');
  });
});
