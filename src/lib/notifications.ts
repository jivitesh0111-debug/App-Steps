/**
 * src/lib/notifications.ts
 * Notifications & Permissions Engine for App Steps:
 * - Option A: Branded permission pre-prompt gating.
 * - Layer 1: Offline local scheduled reminders with smart daily auto-silencing.
 * - Layer 2: Remote push token registration for Challenge Group alerts.
 * - Fully safe for Node.js test runner and web without crashing on native modules.
 * - ZERO emojis.
 */

function getSupabaseClient(): any {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('./supabase');
    return mod.supabase;
  } catch {
    return null;
  }
}

export const NOTIF_PREPROMPT_SEEN_KEY = 'notif_preprompt_seen';

/**
 * Returns user-scoped storage key for Option A notification pre-prompt seen flag.
 * Falling back to global key when no userId is available.
 */
export function getNotifPrePromptKey(userId?: string | null): string {
  return userId ? `notif_preprompt_seen_${userId}` : NOTIF_PREPROMPT_SEEN_KEY;
}
export const DAILY_REMINDERS_ENABLED_KEY = 'notif_daily_reminders_enabled';
export const REMINDER_HOUR_KEY = 'notif_reminder_hour';

export const DEFAULT_REMINDER_HOUR = 20; // 8 PM
export const ALLOWED_REMINDER_HOURS = [19, 20, 21, 22] as const;
export type ReminderHour = (typeof ALLOWED_REMINDER_HOURS)[number];

export const NOTIFICATION_CHANNELS = {
  DAILY_REMINDERS: 'daily-reminders',
  GROUP_ALERTS: 'group-alerts',
} as const;

export type PermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface NotificationPermissionResponse {
  status: PermissionStatus;
  canAskAgain: boolean;
  granted: boolean;
}

export interface NotificationDriver {
  getPermissionsAsync: () => Promise<{ status: PermissionStatus; canAskAgain?: boolean; granted?: boolean }>;
  requestPermissionsAsync: () => Promise<{ status: PermissionStatus; canAskAgain?: boolean; granted?: boolean }>;
  getExpoPushTokenAsync: (options?: { projectId?: string }) => Promise<{ data: string }>;
  getAllScheduledNotificationsAsync: () => Promise<{ identifier: string; content?: any }[]>;
  cancelScheduledNotificationAsync: (identifier: string) => Promise<void>;
  cancelAllScheduledNotificationsAsync: () => Promise<void>;
  scheduleNotificationAsync: (request: any) => Promise<string>;
  setNotificationChannelAsync: (channelId: string, channel: any) => Promise<any>;
}

let customDriver: NotificationDriver | null = null;

export function setNotificationDriver(driver: NotificationDriver | null): void {
  customDriver = driver;
}

export function getNotificationDriver(): NotificationDriver | null {
  return customDriver;
}

let cachedExpoNotifications: any = undefined;

function getExpoNotifications(): any {
  if (customDriver) return null;
  if (cachedExpoNotifications !== undefined) return cachedExpoNotifications;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native');
    if (rn?.Platform?.OS === 'web') {
      cachedExpoNotifications = null;
      return null;
    }
  } catch {
    // Ignore in non-RN environments
  }

  try {
    // Dynamic require so Node.js test runner and web never fail at import time
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedExpoNotifications = require('expo-notifications');
    return cachedExpoNotifications;
  } catch {
    cachedExpoNotifications = null;
    return null;
  }
}

function getPlatformOS(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('react-native');
    return rn?.Platform?.OS || 'unknown';
  } catch {
    return 'unknown';
  }
}

function getEasProjectId(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require('expo-constants').default || require('expo-constants');
    return (
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId ??
      'ea6f1743-18fd-4d63-9ad0-c581f06596b7'
    );
  } catch {
    return 'ea6f1743-18fd-4d63-9ad0-c581f06596b7';
  }
}

function getIsPhysicalDevice(): boolean {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Device = require('expo-device');
    return Device?.isDevice ?? true;
  } catch {
    return true;
  }
}

/**
 * Creates Android notification channels ('daily-reminders' and 'group-alerts').
 * CRITICAL: Must be invoked BEFORE calling requestPermissionsAsync() so Android 13+ (API 33+)
 * reliably displays the native OS permission popup.
 */
export async function setupAndroidNotificationChannelsAsync(): Promise<void> {
  if (customDriver) {
    try {
      await customDriver.setNotificationChannelAsync(NOTIFICATION_CHANNELS.DAILY_REMINDERS, {
        name: 'Daily Reminders',
        importance: 4,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#C6F36B',
      });

      await customDriver.setNotificationChannelAsync(NOTIFICATION_CHANNELS.GROUP_ALERTS, {
        name: 'Challenge Groups',
        importance: 4,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#C6F36B',
      });
    } catch {
      // Mock driver channel creation error ignored
    }
    return;
  }

  if (getPlatformOS() !== 'android') return;
  const notif = getExpoNotifications();
  if (!notif) return;

  try {
    const importanceHigh = notif.AndroidImportance?.HIGH ?? 4;

    await notif.setNotificationChannelAsync(NOTIFICATION_CHANNELS.DAILY_REMINDERS, {
      name: 'Daily Reminders',
      importance: importanceHigh,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#C6F36B',
    });

    await notif.setNotificationChannelAsync(NOTIFICATION_CHANNELS.GROUP_ALERTS, {
      name: 'Challenge Groups',
      importance: importanceHigh,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#C6F36B',
    });
  } catch {
    // Channel creation failed or not supported in current environment
  }
}

/**
 * Configure global foreground notification handler and Android notification channels.
 * Runs on app initialization.
 */
export async function setupNotificationsOnLaunch(): Promise<void> {
  const notif = getExpoNotifications();
  if (notif) {
    try {
      notif.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
        }),
      });
    } catch {
      // Graceful fallback
    }
  }

  await setupAndroidNotificationChannelsAsync();
}

/**
 * Checks current OS notification permission response including canAskAgain flag.
 * Essential for Android 13+ where initial status is 'denied' with canAskAgain: true.
 */
export async function getNotificationPermissionResponseAsync(): Promise<NotificationPermissionResponse> {
  if (customDriver) {
    const res = await customDriver.getPermissionsAsync();
    return {
      status: res.status,
      canAskAgain: res.canAskAgain !== false,
      granted: res.status === 'granted' || (res as any).granted === true,
    };
  }

  const notif = getExpoNotifications();
  if (!notif) return { status: 'undetermined', canAskAgain: true, granted: false };

  try {
    const res = await notif.getPermissionsAsync();
    return {
      status: (res.status as PermissionStatus) || 'undetermined',
      canAskAgain: res.canAskAgain !== false,
      granted: res.status === 'granted' || res.granted === true,
    };
  } catch {
    return { status: 'undetermined', canAskAgain: true, granted: false };
  }
}

/**
 * Checks current OS notification permission status.
 */
export async function getNotificationPermissionStatusAsync(): Promise<PermissionStatus> {
  const res = await getNotificationPermissionResponseAsync();
  return res.status;
}

/**
 * Requests native OS notification permission after ensuring channels are ready.
 */
export async function requestNotificationPermissionAsync(): Promise<NotificationPermissionResponse> {
  await setupAndroidNotificationChannelsAsync();

  if (customDriver) {
    const res = await customDriver.requestPermissionsAsync();
    return {
      status: res.status,
      canAskAgain: res.canAskAgain !== false,
      granted: res.status === 'granted' || (res as any).granted === true,
    };
  }

  const notif = getExpoNotifications();
  if (!notif) return { status: 'undetermined', canAskAgain: true, granted: false };

  try {
    const res = await notif.requestPermissionsAsync();
    return {
      status: (res.status as PermissionStatus) || 'undetermined',
      canAskAgain: res.canAskAgain !== false,
      granted: res.status === 'granted' || res.granted === true,
    };
  } catch {
    return { status: 'undetermined', canAskAgain: true, granted: false };
  }
}

/**
 * Helper to request notification permission or redirect to device settings:
 * - If canAskAgain !== false, calls requestNotificationPermissionAsync() directly to trigger native OS popup.
 * - ONLY calls Linking.openSettings() if status === 'denied' AND canAskAgain === false.
 */
export async function requestOrOpenNotificationSettings(
  options?: { openSettingsFn?: () => Promise<void> | void }
): Promise<{
  action: 'requested' | 'opened_settings';
  status: PermissionStatus;
  canAskAgain: boolean;
}> {
  const current = await getNotificationPermissionResponseAsync();

  if (current.status === 'denied' && current.canAskAgain === false) {
    if (options?.openSettingsFn) {
      await options.openSettingsFn();
    } else {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { Linking } = require('react-native');
        if (Linking?.openSettings) {
          await Linking.openSettings();
        }
      } catch {
        // Fallback
      }
    }
    return {
      action: 'opened_settings',
      status: current.status,
      canAskAgain: false,
    };
  }

  const requested = await requestNotificationPermissionAsync();
  return {
    action: 'requested',
    status: requested.status,
    canAskAgain: requested.canAskAgain,
  };
}

/**
 * Registers for remote push notifications:
 * - Requests permission if needed.
 * - Safely retrieves Expo push token (ignoring restricted token errors in Expo Go on Android).
 * - Upserts token into public.user_push_tokens in Supabase.
 */
export async function registerForPushNotificationsAsync(userId: string): Promise<{
  status: PermissionStatus;
  token: string | null;
}> {
  await setupAndroidNotificationChannelsAsync();

  if (customDriver) {
    const perm = await customDriver.requestPermissionsAsync();
    if (perm.status !== 'granted') {
      return { status: perm.status, token: null };
    }
    const tokenRes = await customDriver.getExpoPushTokenAsync({ projectId: getEasProjectId() });
    return { status: 'granted', token: tokenRes.data };
  }

  const notif = getExpoNotifications();
  if (!notif) {
    return { status: 'undetermined', token: null };
  }

  try {
    const existing = await notif.getPermissionsAsync();
    let finalStatus = existing.status;

    if (existing.status !== 'granted') {
      const res = await notif.requestPermissionsAsync();
      finalStatus = res.status;
    }

    if (finalStatus !== 'granted') {
      return { status: finalStatus as PermissionStatus, token: null };
    }

    // Only physical devices can register for remote push
    if (!getIsPhysicalDevice()) {
      return { status: 'granted', token: null };
    }

    let token: string | null = null;
    const projectId = getEasProjectId();

    try {
      const tokenData = await notif.getExpoPushTokenAsync({ projectId });
      token = tokenData?.data || null;
    } catch (tokenErr) {
      // In Expo Go on Android or when remote service is unavailable, do not crash
      console.warn('[notifications] Remote push token unavailable in current environment:', tokenErr);
    }

    if (token && userId) {
      const platform = getPlatformOS();
      try {
        const client = getSupabaseClient();
        if (client) {
          await client.from('user_push_tokens').upsert(
            {
              user_id: userId,
              expo_push_token: token,
              platform,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'user_id,expo_push_token' }
          );
        }
      } catch (upsertErr) {
        console.warn('[notifications] Failed to upsert push token to Supabase:', upsertErr);
      }
    }

    return { status: 'granted', token };
  } catch (err) {
    console.warn('[notifications] Error in registerForPushNotificationsAsync:', err);
    return { status: 'undetermined', token: null };
  }
}

/**
 * Pure calculation helper: returns next daily reminder timestamps.
 * If loggedToday === true OR hour:00 has already passed today -> schedule for tomorrow at hour:00.
 * Otherwise -> schedule for today at hour:00.
 */
export function calculateNextReminderTimestamps(params: {
  hour: number;
  loggedToday: boolean;
  now?: Date;
}): {
  primaryTarget: Date;
  continuityTarget: Date;
  isTonight: boolean;
} {
  const { hour, loggedToday, now = new Date() } = params;

  const todayTarget = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    0,
    0,
    0
  );

  const isPastTonight = now.getTime() >= todayTarget.getTime();
  const shouldSkipTonight = loggedToday || isPastTonight;

  let primaryTarget: Date;
  let continuityTarget: Date;

  if (shouldSkipTonight) {
    primaryTarget = new Date(todayTarget.getTime() + 24 * 60 * 60 * 1000);
    continuityTarget = new Date(primaryTarget.getTime() + 24 * 60 * 60 * 1000);
  } else {
    primaryTarget = todayTarget;
    continuityTarget = new Date(todayTarget.getTime() + 24 * 60 * 60 * 1000);
  }

  return {
    primaryTarget,
    continuityTarget,
    isTonight: !shouldSkipTonight,
  };
}

/**
 * Evaluates whether Option A branded pre-prompt modal should be shown on Home dashboard.
 * On Android 13+ (API 33+), getPermissionsAsync() returns { status: 'denied', canAskAgain: true }
 * before the app has ever requested permission.
 * Gated to show when: !hasSeenPrePrompt AND (status === 'undetermined' OR (status === 'denied' && canAskAgain === true)).
 */
export function shouldShowNotificationPrePrompt(params: {
  prepromptSeen: boolean | string | null;
  permissionStatus?: string | null;
  canAskAgain?: boolean;
  isSignedIn: boolean;
}): boolean {
  const { prepromptSeen, permissionStatus, canAskAgain, isSignedIn } = params;
  if (!isSignedIn) return false;
  if (prepromptSeen === true || prepromptSeen === 'true') return false;

  const isPromptable =
    permissionStatus === 'undetermined' ||
    (permissionStatus === 'denied' && canAskAgain === true);

  return isPromptable;
}

export interface SyncReminderParams {
  enabled: boolean;
  hour: number;
  hasActiveProjects: boolean;
  loggedToday: boolean;
  finalDayProjectTitle?: string | null;
  now?: Date;
}

/**
 * Syncs the local smart daily reminder schedule:
 * 1. Cancels any previously scheduled App Steps reminders.
 * 2. If !enabled or !hasActiveProjects, stops cleanly.
 * 3. Schedules primary reminder + next-day continuity reminder at hour:00.
 * 4. Customizes title if finalDayProjectTitle is provided and !loggedToday.
 */
export async function syncDailyReminderSchedule(params: SyncReminderParams): Promise<{
  scheduled: boolean;
  primaryDate: Date | null;
  continuityDate: Date | null;
}> {
  const {
    enabled,
    hour,
    hasActiveProjects,
    loggedToday,
    finalDayProjectTitle,
    now = new Date(),
  } = params;

  // 1. Cancel previously scheduled App Steps reminders
  if (customDriver) {
    const existing = await customDriver.getAllScheduledNotificationsAsync();
    for (const item of existing) {
      if (item.content?.data?.source === 'app_steps_reminder') {
        await customDriver.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  } else {
    const notif = getExpoNotifications();
    if (notif) {
      try {
        const scheduledList = await notif.getAllScheduledNotificationsAsync();
        for (const item of scheduledList) {
          if (item.content?.data?.source === 'app_steps_reminder') {
            await notif.cancelScheduledNotificationAsync(item.identifier);
          }
        }
      } catch {
        // Continue cleanly
      }
    }
  }

  // 2. If reminders disabled or no active projects, stop cleanly
  if (!enabled || !hasActiveProjects) {
    return { scheduled: false, primaryDate: null, continuityDate: null };
  }

  // 3. Compute target timestamps
  const { primaryTarget, continuityTarget, isTonight } = calculateNextReminderTimestamps({
    hour,
    loggedToday,
    now,
  });

  // Construct message content
  let primaryTitle = 'Daily progress reminder';
  let primaryBody = "Take a few minutes to log today's progress and stay on track.";

  if (isTonight && finalDayProjectTitle && !loggedToday) {
    primaryTitle = `Final day of ${finalDayProjectTitle}`;
    primaryBody = 'Log today\'s progress to finish your sprint strong.';
  }

  const standardTitle = 'Daily progress reminder';
  const standardBody = "Take a few minutes to log today's progress and stay on track.";

  // Schedule Primary Reminder
  const schedulePayload = (date: Date, title: string, body: string) => ({
    content: {
      title,
      body,
      sound: 'default',
      data: {
        source: 'app_steps_reminder',
        scheduledFor: date.toISOString(),
      },
      channelId: NOTIFICATION_CHANNELS.DAILY_REMINDERS,
    },
    trigger: date,
  });

  if (customDriver) {
    await customDriver.scheduleNotificationAsync(schedulePayload(primaryTarget, primaryTitle, primaryBody));
    await customDriver.scheduleNotificationAsync(schedulePayload(continuityTarget, standardTitle, standardBody));
  } else {
    const notif = getExpoNotifications();
    if (notif) {
      try {
        await notif.scheduleNotificationAsync(schedulePayload(primaryTarget, primaryTitle, primaryBody));
        await notif.scheduleNotificationAsync(schedulePayload(continuityTarget, standardTitle, standardBody));
      } catch (scheduleErr) {
        console.warn('[notifications] Failed to schedule notification:', scheduleErr);
      }
    }
  }

  return {
    scheduled: true,
    primaryDate: primaryTarget,
    continuityDate: continuityTarget,
  };
}

/**
 * Fire-and-forget remote Challenge Group push notification dispatcher.
 * Never throws, safely logging errors if backend or network is down.
 */
export async function sendGroupPushNotification(params: {
  groupId: string;
  eventType: 'member_joined' | 'group_started' | 'group_completed';
}): Promise<void> {
  try {
    const client = getSupabaseClient();
    if (client) {
      await client.functions.invoke('send-group-push', {
        body: {
          group_id: params.groupId,
          event_type: params.eventType,
        },
      });
    }
  } catch (err) {
    console.warn('[notifications] sendGroupPushNotification non-blocking error:', err);
  }
}
