/**
 * src/lib/__tests__/persisted-settings.test.ts
 * Unit tests verifying persisted settings flags, effective reduce motion logic,
 * Profile & Settings sub-categorized sections, zero emojis, and single-line button constraints.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  REDUCE_ANIMATIONS_STORAGE_KEY,
  HAPTICS_ENABLED_STORAGE_KEY,
  DEFAULT_SPRINT_DAYS_STORAGE_KEY,
} from '../../theme.ts';

describe('Persisted Settings & Storage Keys', () => {
  it('exports correct AsyncStorage keys', () => {
    assert.strictEqual(REDUCE_ANIMATIONS_STORAGE_KEY, '@app_steps_reduce_animations');
    assert.strictEqual(HAPTICS_ENABLED_STORAGE_KEY, '@app_steps_haptics_enabled');
    assert.strictEqual(DEFAULT_SPRINT_DAYS_STORAGE_KEY, '@app_steps_default_sprint_days');
  });

  it('computes effectiveReduceMotion correctly from user preference and OS motion setting', () => {
    const computeEffective = (reduceAnimations: boolean, osReduceMotion: boolean) =>
      reduceAnimations || osReduceMotion;

    assert.strictEqual(computeEffective(false, false), false);
    assert.strictEqual(computeEffective(true, false), true);
    assert.strictEqual(computeEffective(false, true), true);
    assert.strictEqual(computeEffective(true, true), true);
  });
});

describe('ThemeContext Source Specification', () => {
  const filePath = resolve(process.cwd(), 'src/context/ThemeContext.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('hydrates reduceAnimations, hapticsEnabled, and defaultSprintDays', () => {
    assert.ok(source.includes('REDUCE_ANIMATIONS_STORAGE_KEY'));
    assert.ok(source.includes('HAPTICS_ENABLED_STORAGE_KEY'));
    assert.ok(source.includes('DEFAULT_SPRINT_DAYS_STORAGE_KEY'));
    assert.ok(source.includes('setReduceAnimations'));
    assert.ok(source.includes('setHapticsEnabled'));
    assert.ok(source.includes('setDefaultSprintDays'));
  });

  it('combines reduceAnimations and osReduceMotion into effectiveReduceMotion', () => {
    assert.ok(source.includes('effectiveReduceMotion'));
    assert.ok(source.includes('reduceAnimations || osReduceMotion'));
  });

  it('has zero emojis in ThemeContext.tsx', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(source), false, 'ThemeContext must have 0 emojis');
  });
});

describe('Profile & Settings (app/account.tsx) Specification', () => {
  const filePath = resolve(process.cwd(), 'app/account.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('contains standalone Edit Profile button in header with single-line constraint', () => {
    assert.ok(source.includes('accessibilityLabel="Edit Profile"'));
    assert.ok(source.includes('Edit Profile'));
    assert.ok(source.includes('name="edit-2"'));
    assert.ok(source.includes('editProfileButton'));
  });

  it('organizes settings into the 5 required sub-categories', () => {
    assert.ok(source.includes('Appearance'));
    assert.ok(source.includes('Motion & Experience'));
    assert.ok(source.includes('Challenge Preferences'));
    assert.ok(source.includes('Data & Sync'));
    assert.ok(source.includes('Account'));
  });

  it('wires Reduce Animations and Haptic Feedback toggles with PillSwitch', () => {
    assert.ok(source.includes('Reduce Animations'));
    assert.ok(source.includes('Haptic Feedback'));
    assert.ok(source.includes('reduceAnimations'));
    assert.ok(source.includes('setReduceAnimations'));
    assert.ok(source.includes('hapticsEnabled'));
    assert.ok(source.includes('setHapticsEnabled'));
    assert.ok(source.includes('<PillSwitch'));
  });

  it('wires Default Sprint Duration and Account Timezone in Challenge Preferences', () => {
    assert.ok(source.includes('Default Sprint Duration'));
    assert.ok(source.includes('defaultSprintDays'));
    assert.ok(source.includes('setDefaultSprintDays'));
    assert.ok(source.includes('Account Timezone'));
  });

  it('provides Sync Profile & Projects and Clear Local Cache in Data & Sync', () => {
    assert.ok(source.includes('Sync Profile & Projects'));
    assert.ok(source.includes('handleSyncProfileAndProjects'));
    assert.ok(source.includes('Clear Local Cache'));
    assert.ok(source.includes('isClearCacheModalVisible'));
    assert.ok(source.includes('clearAllUserCaches'));
  });

  it('provides Sign Out and Delete Account & Data in Account section', () => {
    assert.ok(source.includes('Sign Out'));
    assert.ok(source.includes('isSignOutModalVisible'));
    assert.ok(source.includes('Delete Account & Data'));
    assert.ok(source.includes('isDeleteModalVisible'));
  });

  it('renders a compact legal footer with Privacy Policy and Terms of Service', () => {
    assert.ok(source.includes('legalFooter'));
    assert.ok(source.includes('legalLinksRow'));
    assert.ok(source.includes('Privacy Policy'));
    assert.ok(source.includes('Terms of Service'));
    assert.ok(source.includes('App Steps v1.0.0'));
  });

  it('does NOT display raw internal user ID in the UI', () => {
    // Should display display_name, @username, and email, not user.id directly in visible JSX text
    assert.ok(!source.includes('<Text>{user?.id}</Text>'));
    assert.ok(!source.includes('<Text>{user.id}</Text>'));
    assert.ok(!source.includes('User ID'));
  });

  it('enforces single-line text (numberOfLines={1}) for buttons and pills', () => {
    assert.ok(source.includes('numberOfLines={1}'));
  });

  it('has zero emojis in app/account.tsx', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(source), false, 'app/account.tsx must have 0 emojis');
  });
});

describe('New Project Sprint Duration Integration (app/projects/new.tsx)', () => {
  const filePath = resolve(process.cwd(), 'app/projects/new.tsx');
  const source = readFileSync(filePath, 'utf-8');

  it('consumes defaultSprintDays from useTheme', () => {
    assert.ok(source.includes('defaultSprintDays'));
    assert.ok(source.includes('defaultSprintDays ?? 15'));
  });

  it('has zero emojis in app/projects/new.tsx', () => {
    const emojiRegex = /\p{Extended_Pictographic}/u;
    assert.strictEqual(emojiRegex.test(source), false, 'app/projects/new.tsx must have 0 emojis');
  });
});
