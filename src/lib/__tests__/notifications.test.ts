/**
 * src/lib/__tests__/notifications.test.ts
 * Unit tests verifying Notifications & Permissions engine:
 * - Smart daily reminder timestamp calculations (auto-silencing & next-day continuity).
 * - Option A permission pre-prompt gating.
 * - Local reminder scheduling and cancellation using pluggable driver.
 * - Remote push token registration logic.
 * - Zero emoji verification across all notification files and screens.
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  calculateNextReminderTimestamps,
  shouldShowNotificationPrePrompt,
  syncDailyReminderSchedule,
  registerForPushNotificationsAsync,
  setNotificationDriver,
  type NotificationDriver,
  DEFAULT_REMINDER_HOUR,
  NOTIFICATION_CHANNELS,
  getNotifPrePromptKey,
  NOTIF_PREPROMPT_SEEN_KEY,
} from '../notifications.ts';

const EMOJI_REGEX = /\p{Extended_Pictographic}/u;

describe('Notifications Engine - Next-Reminder Timestamp Logic', () => {
  it('schedules for tonight at hour:00 when unlogged and before reminder hour', () => {
    // 2:30 PM on Nov 29, 2026
    const now = new Date(2026, 10, 29, 14, 30, 0, 0);
    const result = calculateNextReminderTimestamps({
      hour: 20, // 8 PM
      loggedToday: false,
      now,
    });

    assert.strictEqual(result.isTonight, true);
    assert.strictEqual(result.primaryTarget.getFullYear(), 2026);
    assert.strictEqual(result.primaryTarget.getMonth(), 10);
    assert.strictEqual(result.primaryTarget.getDate(), 29);
    assert.strictEqual(result.primaryTarget.getHours(), 20);
    assert.strictEqual(result.primaryTarget.getMinutes(), 0);

    // Continuity is tomorrow at 8 PM
    assert.strictEqual(result.continuityTarget.getDate(), 30);
    assert.strictEqual(result.continuityTarget.getHours(), 20);
  });

  it('skips tonight and schedules for tomorrow at hour:00 when user has already logged today', () => {
    // 2:30 PM on Nov 29, 2026, but already logged
    const now = new Date(2026, 10, 29, 14, 30, 0, 0);
    const result = calculateNextReminderTimestamps({
      hour: 20,
      loggedToday: true,
      now,
    });

    assert.strictEqual(result.isTonight, false);
    assert.strictEqual(result.primaryTarget.getDate(), 30); // Tomorrow
    assert.strictEqual(result.primaryTarget.getHours(), 20);
    assert.strictEqual(result.continuityTarget.getDate(), 1); // Day after tomorrow (Dec 1)
  });

  it('skips tonight and schedules for tomorrow when current time is past reminder hour today', () => {
    // 9:15 PM on Nov 29, 2026 (past 8 PM)
    const now = new Date(2026, 10, 29, 21, 15, 0, 0);
    const result = calculateNextReminderTimestamps({
      hour: 20,
      loggedToday: false,
      now,
    });

    assert.strictEqual(result.isTonight, false);
    assert.strictEqual(result.primaryTarget.getDate(), 30); // Tomorrow
    assert.strictEqual(result.primaryTarget.getHours(), 20);
    assert.strictEqual(result.continuityTarget.getDate(), 1);
  });

  it('works with custom allowed hours (7 PM, 9 PM, 10 PM)', () => {
    const now = new Date(2026, 10, 29, 18, 0, 0, 0); // 6 PM

    const hour19 = calculateNextReminderTimestamps({ hour: 19, loggedToday: false, now });
    assert.strictEqual(hour19.isTonight, true);
    assert.strictEqual(hour19.primaryTarget.getHours(), 19);

    const hour21 = calculateNextReminderTimestamps({ hour: 21, loggedToday: false, now });
    assert.strictEqual(hour21.isTonight, true);
    assert.strictEqual(hour21.primaryTarget.getHours(), 21);

    const hour22 = calculateNextReminderTimestamps({ hour: 22, loggedToday: false, now });
    assert.strictEqual(hour22.isTonight, true);
    assert.strictEqual(hour22.primaryTarget.getHours(), 22);
  });
});

describe('Option A Pre-Prompt Gating - shouldShowNotificationPrePrompt', () => {
  it('returns true when signed in, preprompt not seen, and permission is undetermined', () => {
    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: null,
        permissionStatus: 'undetermined',
        isSignedIn: true,
      }),
      true
    );

    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: 'false',
        permissionStatus: 'undetermined',
        isSignedIn: true,
      }),
      true
    );
  });

  it('returns false when user is not signed in', () => {
    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: null,
        permissionStatus: 'undetermined',
        isSignedIn: false,
      }),
      false
    );
  });

  it('returns false when preprompt has already been seen', () => {
    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: 'true',
        permissionStatus: 'undetermined',
        isSignedIn: true,
      }),
      false
    );

    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: true,
        permissionStatus: 'undetermined',
        isSignedIn: true,
      }),
      false
    );
  });

  it('returns false when permission is already granted or denied', () => {
    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: null,
        permissionStatus: 'granted',
        isSignedIn: true,
      }),
      false
    );

    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: null,
        permissionStatus: 'denied',
        isSignedIn: true,
      }),
      false
    );
  });

  it('generates user-scoped storage key and isolates pre-prompt state between accounts', () => {
    assert.strictEqual(getNotifPrePromptKey('user-111'), 'notif_preprompt_seen_user-111');
    assert.strictEqual(getNotifPrePromptKey('user-222'), 'notif_preprompt_seen_user-222');
    assert.strictEqual(getNotifPrePromptKey(null), NOTIF_PREPROMPT_SEEN_KEY);
    assert.strictEqual(getNotifPrePromptKey(undefined), NOTIF_PREPROMPT_SEEN_KEY);

    // Mock storage where user 1 saw it, but user 2 is fresh
    const mockStorage: Record<string, string> = {
      [getNotifPrePromptKey('user-111')]: 'true',
    };

    const user1Seen = mockStorage[getNotifPrePromptKey('user-111')];
    const user2Seen = mockStorage[getNotifPrePromptKey('user-222')];

    // User 1 sees nothing
    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: user1Seen,
        permissionStatus: 'undetermined',
        isSignedIn: true,
      }),
      false
    );

    // User 2 sees the pre-prompt modal reliably
    assert.strictEqual(
      shouldShowNotificationPrePrompt({
        prepromptSeen: user2Seen,
        permissionStatus: 'undetermined',
        isSignedIn: true,
      }),
      true
    );
  });
});

describe('Notification Scheduling & Driver Execution', () => {
  let scheduledList: any[] = [];
  let cancelledIds: string[] = [];

  const mockDriver: NotificationDriver = {
    getPermissionsAsync: async () => ({ status: 'granted' }),
    requestPermissionsAsync: async () => ({ status: 'granted' }),
    getExpoPushTokenAsync: async () => ({ data: 'ExponentPushToken[mock-test-token-123]' }),
    getAllScheduledNotificationsAsync: async () => scheduledList,
    cancelScheduledNotificationAsync: async (id: string) => {
      cancelledIds.push(id);
      scheduledList = scheduledList.filter((s) => s.identifier !== id);
    },
    cancelAllScheduledNotificationsAsync: async () => {
      cancelledIds = scheduledList.map((s) => s.identifier);
      scheduledList = [];
    },
    scheduleNotificationAsync: async (req: any) => {
      const id = `sched_${Date.now()}_${Math.random()}`;
      scheduledList.push({ identifier: id, content: req.content, trigger: req.trigger });
      return id;
    },
    setNotificationChannelAsync: async () => ({}),
  };

  beforeEach(() => {
    scheduledList = [];
    cancelledIds = [];
    setNotificationDriver(mockDriver);
  });

  afterEach(() => {
    setNotificationDriver(null);
  });

  it('cancels existing App Steps reminders and stops when disabled', async () => {
    // Seed an existing reminder
    scheduledList.push({
      identifier: 'existing_app_steps_1',
      content: { data: { source: 'app_steps_reminder' } },
    });
    // Seed an unrelated reminder (should NOT be cancelled)
    scheduledList.push({
      identifier: 'other_notif_2',
      content: { data: { source: 'other_app' } },
    });

    const result = await syncDailyReminderSchedule({
      enabled: false,
      hour: DEFAULT_REMINDER_HOUR,
      hasActiveProjects: true,
      loggedToday: false,
    });

    assert.strictEqual(result.scheduled, false);
    assert.ok(cancelledIds.includes('existing_app_steps_1'));
    assert.ok(!cancelledIds.includes('other_notif_2'));
    assert.strictEqual(scheduledList.length, 1);
  });

  it('stops cleanly when hasActiveProjects is false', async () => {
    const result = await syncDailyReminderSchedule({
      enabled: true,
      hour: DEFAULT_REMINDER_HOUR,
      hasActiveProjects: false,
      loggedToday: false,
    });

    assert.strictEqual(result.scheduled, false);
    assert.strictEqual(scheduledList.length, 0);
  });

  it('schedules primary and continuity reminders when active and unlogged', async () => {
    const now = new Date(2026, 10, 29, 12, 0, 0, 0); // Noon

    const result = await syncDailyReminderSchedule({
      enabled: true,
      hour: 20,
      hasActiveProjects: true,
      loggedToday: false,
      now,
    });

    assert.strictEqual(result.scheduled, true);
    assert.strictEqual(scheduledList.length, 2);

    const primary = scheduledList[0];
    assert.strictEqual(primary.content.title, 'Daily progress reminder');
    assert.strictEqual(primary.content.channelId, NOTIFICATION_CHANNELS.DAILY_REMINDERS);
    assert.strictEqual(primary.content.data.source, 'app_steps_reminder');
  });

  it('schedules custom final-day push title when finalDayProjectTitle is provided and unlogged tonight', async () => {
    const now = new Date(2026, 10, 29, 12, 0, 0, 0);

    const result = await syncDailyReminderSchedule({
      enabled: true,
      hour: 20,
      hasActiveProjects: true,
      loggedToday: false,
      finalDayProjectTitle: 'Fitness Sprint',
      now,
    });

    assert.strictEqual(result.scheduled, true);
    const primary = scheduledList[0];
    assert.strictEqual(primary.content.title, 'Final day of Fitness Sprint');
    assert.strictEqual(primary.content.body, "Log today's progress to finish your sprint strong.");
  });

  it('registers for push notifications using mock driver', async () => {
    const res = await registerForPushNotificationsAsync('test-user-id');
    assert.strictEqual(res.status, 'granted');
    assert.strictEqual(res.token, 'ExponentPushToken[mock-test-token-123]');
  });
});

describe('Account Notifications Disabled Banner Layout Specification', () => {
  it('verifies vertical column stacking, full horizontal text room, and single-line button in account.tsx', () => {
    const accountPath = resolve(process.cwd(), 'app/account.tsx');
    const content = readFileSync(accountPath, 'utf8');

    // Vertical column layout with 16 padding and 12 gap
    assert.ok(content.includes("flexDirection: 'column'"));
    assert.ok(content.includes('padding: 16'));
    assert.ok(content.includes('gap: 12'));

    // Top row with bell-off Feather icon size 18 and coral color
    assert.ok(content.includes('name="bell-off"'));
    assert.ok(content.includes('size={18}'));
    assert.ok(content.includes('color={colors.coral}'));

    // Accurate clear copy
    assert.ok(
      content.includes(
        'Notifications are disabled in system settings. Enable them to receive daily reminders and group alerts.'
      )
    );

    // Self-aligned or full-width button with single-line constraint
    assert.ok(content.includes('title="Open Settings"'));
    assert.ok(content.includes('numberOfLines={1}'));

    // Clears user-scoped pre-prompt key on Clear Local Cache
    assert.ok(content.includes('getNotifPrePromptKey(user.id)'));
    assert.ok(content.includes('AsyncStorage.removeItem(getNotifPrePromptKey(user.id))'));
  });
});

describe('Zero Emoji Policy Audit', () => {
  const targetFiles = [
    'src/lib/notifications.ts',
    'src/components/ui/NotificationPromptModal.tsx',
    'src/context/ThemeContext.tsx',
    'app/index.tsx',
    'app/account.tsx',
    'app/groups/join.tsx',
    'app/groups/[id].tsx',
    'app/projects/[id]/log.tsx',
    'supabase/migrations/20261014000025_push_notifications.sql',
    'supabase/functions/send-group-push/index.ts',
  ];

  for (const relPath of targetFiles) {
    it(`verifies ${relPath} contains zero emojis`, () => {
      const fullPath = resolve(process.cwd(), relPath);
      const content = readFileSync(fullPath, 'utf8');
      assert.strictEqual(
        EMOJI_REGEX.test(content),
        false,
        `${relPath} must strictly contain ZERO emojis`
      );
    });
  }
});
