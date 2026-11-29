/**
 * src/context/ThemeContext.tsx
 * Context provider and hook for App Steps theme and application preferences.
 * Supports:
 * - Theme Mode: 'light' | 'dark' | 'system' with AsyncStorage persistence and live OS scheme sync.
 * - Reduce Animations toggle (persisted) combined with OS reduce-motion into effectiveReduceMotion.
 * - Haptic Feedback toggle (persisted).
 * - Default Sprint Duration (15 | 30 Days, persisted).
 */

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  ReactNode,
} from 'react';
import { useColorScheme, Appearance, AccessibilityInfo } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ThemeMode,
  ResolvedTheme,
  ThemeColors,
  lightColors,
  typography,
  spacing,
  radii,
  resolveTheme,
  getThemeColors,
  THEME_STORAGE_KEY,
} from '../theme';

export const REDUCE_ANIMATIONS_STORAGE_KEY = '@app_steps_reduce_animations';
export const HAPTICS_ENABLED_STORAGE_KEY = '@app_steps_haptics_enabled';
export const DEFAULT_SPRINT_DAYS_STORAGE_KEY = '@app_steps_default_sprint_days';
export const DAILY_REMINDERS_STORAGE_KEY = '@app_steps_daily_reminders_enabled';
export const REMINDER_HOUR_STORAGE_KEY = '@app_steps_reminder_hour';

export type ReminderHour = 19 | 20 | 21 | 22;

export interface ThemeContextValue {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  colors: ThemeColors;
  typography: typeof typography;
  spacing: typeof spacing;
  radii: typeof radii;
  reduceMotion: boolean;
  reduceAnimations: boolean;
  osReduceMotion: boolean;
  effectiveReduceMotion: boolean;
  hapticsEnabled: boolean;
  defaultSprintDays: 15 | 30;
  dailyRemindersEnabled: boolean;
  reminderHour: ReminderHour;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setReduceAnimations: (enabled: boolean) => Promise<void>;
  setHapticsEnabled: (enabled: boolean) => Promise<void>;
  setDefaultSprintDays: (days: 15 | 30) => Promise<void>;
  setDailyRemindersEnabled: (enabled: boolean) => Promise<void>;
  setReminderHour: (hour: ReminderHour) => Promise<void>;
}

const defaultContextValue: ThemeContextValue = {
  themeMode: 'system',
  resolvedTheme: 'light',
  isDark: false,
  colors: lightColors,
  typography,
  spacing,
  radii,
  reduceMotion: false,
  reduceAnimations: false,
  osReduceMotion: false,
  effectiveReduceMotion: false,
  hapticsEnabled: true,
  defaultSprintDays: 15,
  dailyRemindersEnabled: true,
  reminderHour: 20,
  setThemeMode: async () => {},
  setReduceAnimations: async () => {},
  setHapticsEnabled: async () => {},
  setDefaultSprintDays: async () => {},
  setDailyRemindersEnabled: async () => {},
  setReminderHour: async () => {},
};

export const ThemeContext = createContext<ThemeContextValue>(defaultContextValue);

export interface ThemeProviderProps {
  children: ReactNode;
  initialMode?: ThemeMode;
}

export function ThemeProvider({ children, initialMode }: ThemeProviderProps) {
  const hookColorScheme = useColorScheme();
  const [appearanceScheme, setAppearanceScheme] = useState<'light' | 'dark' | null | undefined>(
    () => Appearance.getColorScheme()
  );
  const [themeMode, setThemeModeState] = useState<ThemeMode>(initialMode ?? 'system');
  const [reduceAnimations, setReduceAnimationsState] = useState<boolean>(false);
  const [osReduceMotion, setOsReduceMotion] = useState<boolean>(false);
  const [hapticsEnabled, setHapticsEnabledState] = useState<boolean>(true);
  const [defaultSprintDays, setDefaultSprintDaysState] = useState<15 | 30>(15);
  const [dailyRemindersEnabled, setDailyRemindersEnabledState] = useState<boolean>(true);
  const [reminderHour, setReminderHourState] = useState<ReminderHour>(20);

  // Synchronize system color scheme with native Appearance events
  useEffect(() => {
    const subscription = Appearance.addChangeListener(({ colorScheme }) => {
      setAppearanceScheme(colorScheme);
    });
    return () => {
      subscription.remove();
    };
  }, []);

  const systemColorScheme = hookColorScheme ?? appearanceScheme;

  // Hydrate stored theme mode, animations, haptics, and default sprint duration on mount
  useEffect(() => {
    let isMounted = true;
    Promise.all([
      AsyncStorage.getItem(THEME_STORAGE_KEY),
      AsyncStorage.getItem(REDUCE_ANIMATIONS_STORAGE_KEY),
      AsyncStorage.getItem(HAPTICS_ENABLED_STORAGE_KEY),
      AsyncStorage.getItem(DEFAULT_SPRINT_DAYS_STORAGE_KEY),
      AsyncStorage.getItem(DAILY_REMINDERS_STORAGE_KEY),
      AsyncStorage.getItem(REMINDER_HOUR_STORAGE_KEY),
    ])
      .then(([storedTheme, storedAnimations, storedHaptics, storedSprintDays, storedDailyReminders, storedReminderHour]) => {
        if (!isMounted) return;
        if (storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system') {
          setThemeModeState(storedTheme);
        }
        if (storedAnimations !== null) {
          setReduceAnimationsState(storedAnimations === 'true');
        }
        if (storedHaptics !== null) {
          setHapticsEnabledState(storedHaptics === 'true');
        }
        if (storedSprintDays === '15' || storedSprintDays === '30') {
          setDefaultSprintDaysState(Number(storedSprintDays) as 15 | 30);
        }
        if (storedDailyReminders !== null) {
          setDailyRemindersEnabledState(storedDailyReminders === 'true');
        }
        if (storedReminderHour !== null) {
          const parsedHour = Number(storedReminderHour);
          if (parsedHour === 19 || parsedHour === 20 || parsedHour === 21 || parsedHour === 22) {
            setReminderHourState(parsedHour as ReminderHour);
          }
        }
      })
      .catch((err) => {
        console.warn('Failed to hydrate settings from AsyncStorage', err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Monitor OS reduce motion accessibility settings
  useEffect(() => {
    let isMounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (isMounted) setOsReduceMotion(enabled);
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled: boolean) => {
        if (isMounted) setOsReduceMotion(enabled);
      }
    );

    return () => {
      isMounted = false;
      subscription?.remove();
    };
  }, []);

  const setThemeMode = useCallback(async (newMode: ThemeMode) => {
    setThemeModeState(newMode);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, newMode);
    } catch (err) {
      console.warn('Failed to save theme mode to AsyncStorage', err);
    }
  }, []);

  const setReduceAnimations = useCallback(async (enabled: boolean) => {
    setReduceAnimationsState(enabled);
    try {
      await AsyncStorage.setItem(REDUCE_ANIMATIONS_STORAGE_KEY, String(enabled));
    } catch (err) {
      console.warn('Failed to save reduceAnimations to AsyncStorage', err);
    }
  }, []);

  const setHapticsEnabled = useCallback(async (enabled: boolean) => {
    setHapticsEnabledState(enabled);
    try {
      await AsyncStorage.setItem(HAPTICS_ENABLED_STORAGE_KEY, String(enabled));
    } catch (err) {
      console.warn('Failed to save hapticsEnabled to AsyncStorage', err);
    }
  }, []);

  const setDefaultSprintDays = useCallback(async (days: 15 | 30) => {
    setDefaultSprintDaysState(days);
    try {
      await AsyncStorage.setItem(DEFAULT_SPRINT_DAYS_STORAGE_KEY, String(days));
    } catch (err) {
      console.warn('Failed to save defaultSprintDays to AsyncStorage', err);
    }
  }, []);

  const setDailyRemindersEnabled = useCallback(async (enabled: boolean) => {
    setDailyRemindersEnabledState(enabled);
    try {
      await AsyncStorage.setItem(DAILY_REMINDERS_STORAGE_KEY, String(enabled));
    } catch (err) {
      console.warn('Failed to save dailyRemindersEnabled to AsyncStorage', err);
    }
  }, []);

  const setReminderHour = useCallback(async (hour: ReminderHour) => {
    setReminderHourState(hour);
    try {
      await AsyncStorage.setItem(REMINDER_HOUR_STORAGE_KEY, String(hour));
    } catch (err) {
      console.warn('Failed to save reminderHour to AsyncStorage', err);
    }
  }, []);

  const effectiveReduceMotion = useMemo(
    () => reduceAnimations || osReduceMotion,
    [reduceAnimations, osReduceMotion]
  );

  const resolvedTheme: ResolvedTheme = useMemo(
    () => resolveTheme(themeMode, systemColorScheme),
    [themeMode, systemColorScheme]
  );

  const isDark = resolvedTheme === 'dark';
  const colors = useMemo(() => getThemeColors(resolvedTheme), [resolvedTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode,
      resolvedTheme,
      isDark,
      colors,
      typography,
      spacing,
      radii,
      reduceMotion: effectiveReduceMotion,
      reduceAnimations,
      osReduceMotion,
      effectiveReduceMotion,
      hapticsEnabled,
      defaultSprintDays,
      dailyRemindersEnabled,
      reminderHour,
      setThemeMode,
      setReduceAnimations,
      setHapticsEnabled,
      setDefaultSprintDays,
      setDailyRemindersEnabled,
      setReminderHour,
    }),
    [
      themeMode,
      resolvedTheme,
      isDark,
      colors,
      effectiveReduceMotion,
      reduceAnimations,
      osReduceMotion,
      hapticsEnabled,
      defaultSprintDays,
      dailyRemindersEnabled,
      reminderHour,
      setThemeMode,
      setReduceAnimations,
      setHapticsEnabled,
      setDefaultSprintDays,
      setDailyRemindersEnabled,
      setReminderHour,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const context = useContext(ThemeContext);
  if (!context) {
    return defaultContextValue;
  }
  return context;
}
