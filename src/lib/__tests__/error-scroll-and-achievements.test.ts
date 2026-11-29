import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  calculateClampedErrorScrollY,
  shouldAnimateErrorScroll,
} from '../error-scroll.ts';

describe('useErrorScroll - Clamping & Motion Preference Helpers', () => {
  it('clamps scroll offset with standard 16dp padding above the target', () => {
    // Normal scroll down to target at Y = 200 -> scrolls to 184
    assert.strictEqual(calculateClampedErrorScrollY(200, 16), 184);
    // Target close to top at Y = 10 -> clamped to 0 (never negative)
    assert.strictEqual(calculateClampedErrorScrollY(10, 16), 0);
    // Target at 0 -> 0
    assert.strictEqual(calculateClampedErrorScrollY(0, 16), 0);
  });

  it('handles negative or invalid coordinates without NaN or errors', () => {
    assert.strictEqual(calculateClampedErrorScrollY(-50, 16), 0);
    assert.strictEqual(calculateClampedErrorScrollY(Number.NaN, 16), 0);
    assert.strictEqual(calculateClampedErrorScrollY(Number.POSITIVE_INFINITY, 16), 0);
  });

  it('respects custom offset padding when provided', () => {
    assert.strictEqual(calculateClampedErrorScrollY(100, 24), 76);
    assert.strictEqual(calculateClampedErrorScrollY(20, 24), 0);
  });

  it('determines animation flag strictly based on effectiveReduceMotion', () => {
    // When reduce motion is disabled, scroll MUST be animated
    assert.strictEqual(shouldAnimateErrorScroll(false), true);
    // When reduce motion is enabled, scroll MUST NOT be animated
    assert.strictEqual(shouldAnimateErrorScroll(true), false);
  });
});

describe('User Achievements Migration - Constraint & Idempotency Rules', () => {
  const migrationPath = resolve(
    process.cwd(),
    'supabase/migrations/20261014000024_fix_user_achievements_constraint.sql'
  );

  it('migration file exists on disk', () => {
    assert.strictEqual(existsSync(migrationPath), true);
  });

  it('drops outdated chk_achievement_key and recreates it with all valid keys and snake_case pattern', () => {
    const sql = readFileSync(migrationPath, 'utf8');

    assert.ok(sql.includes('ALTER TABLE public.user_achievements DROP CONSTRAINT IF EXISTS chk_achievement_key;'));
    assert.ok(sql.includes('ALTER TABLE public.user_achievements'));
    assert.ok(sql.includes('ADD CONSTRAINT chk_achievement_key'));

    const expectedKeys = [
      'first_log',
      'first_log_created',
      'first_milestone',
      'seven_days_logged',
      'first_project_completed',
      'first_project',
      'first_group_completed',
      'group_join',
      'sprint_complete',
      'streak_3',
      'streak_5',
      'streak_7',
      'streak_15',
      'streak_30',
    ];

    for (const key of expectedKeys) {
      assert.ok(sql.includes(`'${key}'`), `Migration must include achievement key: ${key}`);
    }

    assert.ok(sql.includes("achievement_key ~ '^[a-z0-9_]{2,64}$'"));
  });

  it('awards first_log and first_log_created safely and idempotently on daily log save', () => {
    const sql = readFileSync(migrationPath, 'utf8');

    assert.ok(sql.includes('CREATE OR REPLACE FUNCTION public.save_daily_log'));
    assert.ok(sql.includes("'first_log'"));
    assert.ok(sql.includes("'first_log_created'"));
    assert.ok(sql.includes("'seven_days_logged'"));
    assert.ok(sql.includes('ON CONFLICT (user_id, achievement_key) DO NOTHING;'));
  });

  it('contains zero ALTER TABLE storage statements', () => {
    const sql = readFileSync(migrationPath, 'utf8');
    assert.strictEqual(sql.toLowerCase().includes('alter table storage'), false);
  });
});

describe('Global Auto-Scroll Wiring Across Form Screens', () => {
  const emojiRegex = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/u;

  const screensToVerify = [
    'src/hooks/useErrorScroll.ts',
    'app/projects/[id]/log.tsx',
    'app/projects/new.tsx',
    'app/projects/[id]/edit.tsx',
    'app/groups/create.tsx',
    'app/groups/join.tsx',
    'app/groups/[id].tsx',
    'app/account.tsx',
    'app/(auth)/sign-in.tsx',
    'app/(auth)/sign-up.tsx',
    'app/(auth)/forgot-password.tsx',
    'app/(auth)/consent.tsx',
    'app/(auth)/setup-profile.tsx',
  ];

  for (const relPath of screensToVerify) {
    it(`wires useErrorScroll cleanly with zero emojis in ${relPath}`, () => {
      const fullPath = resolve(process.cwd(), relPath);
      assert.strictEqual(existsSync(fullPath), true, `File must exist: ${relPath}`);
      const content = readFileSync(fullPath, 'utf8');

      if (relPath !== 'src/hooks/useErrorScroll.ts') {
        assert.ok(content.includes('useErrorScroll'), `${relPath} must import and use useErrorScroll`);
        assert.ok(content.includes('scrollViewRef'), `${relPath} must attach scrollViewRef`);
      }

      assert.strictEqual(emojiRegex.test(content), false, `${relPath} must contain 0 emojis`);
    });
  }
});
