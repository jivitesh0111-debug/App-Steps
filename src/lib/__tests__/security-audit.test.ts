/**
 * src/lib/__tests__/security-audit.test.ts
 * Automated pre-release security audit verification tests:
 * 1. Verifies .gitignore blocks .env, .env.*, *.jks, *.keystore, and *.p8.
 * 2. Verifies app/ and non-test src/ files only use EXPO_PUBLIC_SUPABASE_URL /
 *    EXPO_PUBLIC_SUPABASE_ANON_KEY and contain zero service_role or leaked secrets.
 * 3. Verifies 20261014000027_security_hardening_audit.sql enforces RLS, least privilege,
 *    security_invoker view protection, pinned search_path, and ZERO ALTER TABLE storage statements.
 * 4. Verifies send-group-push Edge Function enforces JWT authentication (401) and
 *    active group_id membership authorization (403).
 * 5. Enforces strict ZERO-emoji policy across security-audited files.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

function walkFiles(dirPath: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dirPath)) return results;

  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile() && /\.(ts|tsx|js|jsx|json|sql)$/i.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Security Audit - .gitignore & Client Secret Isolation', () => {
  it('verifies .gitignore blocks .env, .env.*, *.jks, *.keystore, and *.p8', () => {
    const gitignore = fs.readFileSync(path.resolve(process.cwd(), '.gitignore'), 'utf8');
    const lines = gitignore.split(/\r?\n/).map((l) => l.trim());

    for (const requiredPattern of ['.env', '.env.*', '*.jks', '*.keystore', '*.p8']) {
      assert.ok(
        lines.includes(requiredPattern),
        `.gitignore must contain pattern "${requiredPattern}"`
      );
    }
  });

  it('verifies client code (app/ and non-test src/) never contains service_role or private keys', () => {
    const root = process.cwd();
    const clientFiles = [
      ...walkFiles(path.join(root, 'app')),
      ...walkFiles(path.join(root, 'src')).filter(
        (p) => !p.includes('__tests__') && !p.endsWith('.test.ts') && !p.endsWith('.test.tsx')
      ),
    ];

    assert.ok(clientFiles.length > 0, 'Expected client source files');

    const forbiddenPatterns = [
      /service_role/i,
      /sb_secret_/i,
      /SUPABASE_SERVICE_ROLE_KEY/,
      /BEGIN\s+(?:RSA\s+|EC\s+|OPENSSH\s+)?PRIVATE\s+KEY/,
      /eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/,
      /sb_publishable_[A-Za-z0-9_-]{10,}/,
    ];

    for (const file of clientFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const rx of forbiddenPatterns) {
        assert.strictEqual(
          rx.test(content),
          false,
          `Forbidden secret pattern ${rx} matched in ${path.relative(root, file)}`
        );
      }
    }
  });

  it('verifies src/lib/supabase.ts strictly reads EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY', () => {
    const supabaseClientSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/supabase.ts'),
      'utf8'
    );

    assert.ok(supabaseClientSrc.includes('process.env.EXPO_PUBLIC_SUPABASE_URL'));
    assert.ok(supabaseClientSrc.includes('process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY'));
    assert.strictEqual(/https:\/\/[a-z0-9]+\.supabase\.co/i.test(supabaseClientSrc), false);
  });
});

describe('Security Audit - Database Hardening Migration (000027)', () => {
  const migrationPath = path.resolve(
    process.cwd(),
    'supabase/migrations/20261014000027_security_hardening_audit.sql'
  );
  const sql = fs.readFileSync(migrationPath, 'utf8');

  it('contains ZERO ALTER TABLE storage statements and ZERO emojis', () => {
    assert.strictEqual(
      /ALTER\s+TABLE\s+storage/i.test(sql),
      false,
      'Hardening migration must never run ALTER TABLE storage'
    );
    assert.strictEqual(EMOJI_REGEX.test(sql), false, 'Hardening migration must contain ZERO emojis');
  });

  it('enables RLS on every public table and locks challenge_group_members view with security_invoker', () => {
    for (const table of [
      'profiles',
      'projects',
      'daily_logs',
      'milestones',
      'challenge_groups',
      'group_members',
      'user_achievements',
      'user_push_tokens',
    ]) {
      assert.ok(
        sql.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`),
        `Missing ENABLE ROW LEVEL SECURITY on ${table}`
      );
    }

    assert.ok(sql.includes('security_invoker = true'));
    assert.ok(sql.includes('security_barrier = true'));
    assert.ok(sql.includes('REVOKE ALL ON public.challenge_group_members FROM PUBLIC, anon;'));
  });

  it('enforces ownership policies and column update privileges', () => {
    assert.ok(sql.includes('GRANT UPDATE (display_name, timezone_name, group_notifications_enabled) ON public.profiles TO authenticated;'));
    assert.ok(sql.includes('DROP POLICY IF EXISTS profiles_update ON public.profiles;'));
    assert.ok(sql.includes('DROP POLICY IF EXISTS projects_insert ON public.projects;'));
    assert.ok(sql.includes('DROP POLICY IF EXISTS projects_update ON public.projects;'));
    assert.ok(sql.includes('DROP POLICY IF EXISTS projects_delete ON public.projects;'));
    assert.ok(sql.includes('DROP POLICY IF EXISTS user_achievements_insert ON public.user_achievements;'));
    assert.ok(sql.includes('DROP POLICY IF EXISTS "Users can insert own push tokens" ON public.user_push_tokens;'));
    assert.ok(sql.includes('DROP POLICY IF EXISTS group_members_update_own ON public.group_members;'));
  });

  it('pins search_path and validates auth.uid() / avatar_url in SECURITY DEFINER RPCs', () => {
    assert.ok(sql.includes("ALTER FUNCTION public.handle_updated_at() SET search_path = '';"));
    assert.ok(sql.includes("ALTER FUNCTION public.guard_daily_log_immutable_fields() SET search_path = '';"));
    assert.ok(sql.includes("ALTER FUNCTION public.guard_daily_log_insert() SET search_path = '';"));
    assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.check_username_available(text) FROM PUBLIC, anon;'));
    assert.ok(sql.includes('INVALID_AVATAR_URL'));
    assert.ok(sql.includes('REVOKE ALL ON FUNCTION public.delete_user_data(UUID) FROM PUBLIC, anon, authenticated;'));
    assert.ok(sql.includes('GRANT EXECUTE ON FUNCTION public.delete_user_data(UUID) TO service_role;'));
  });
});

describe('Security Audit - Edge Functions JWT & Group Membership Verification', () => {
  it('verifies send-group-push validates JWT (401) and active group membership (403) with zero emojis', () => {
    const pushFnPath = path.resolve(process.cwd(), 'supabase/functions/send-group-push/index.ts');
    const src = fs.readFileSync(pushFnPath, 'utf8');

    assert.ok(src.includes('auth.getUser(token)'));
    assert.ok(src.includes('UNAUTHORIZED_MISSING_TOKEN'));
    assert.ok(src.includes('UNAUTHORIZED_INVALID_TOKEN'));
    assert.ok(src.includes('status: 401'));
    assert.ok(src.includes('FORBIDDEN_NOT_A_GROUP_MEMBER'));
    assert.ok(src.includes('status: 403'));
    assert.ok(src.includes(".eq('group_id', group_id)"));
    assert.ok(src.includes(".eq('user_id', user.id)"));
    assert.ok(src.includes(".is('left_at', null)"));
    assert.ok(src.includes('UUID_REGEX'));
    assert.ok(src.includes('EXPO_TOKEN_REGEX'));
    assert.strictEqual(EMOJI_REGEX.test(src), false, 'send-group-push/index.ts must contain ZERO emojis');
  });

  it('verifies delete-account validates JWT (401) cleanly with zero emojis', () => {
    const delFnPath = path.resolve(process.cwd(), 'supabase/functions/delete-account/index.ts');
    const src = fs.readFileSync(delFnPath, 'utf8');

    assert.ok(src.includes('auth.getUser(token)'));
    assert.ok(src.includes('UNAUTHORIZED_MISSING_TOKEN'));
    assert.ok(src.includes('UNAUTHORIZED_INVALID_TOKEN'));
    assert.ok(src.includes('status: 401'));
    assert.strictEqual(EMOJI_REGEX.test(src), false, 'delete-account/index.ts must contain ZERO emojis');
  });
});
