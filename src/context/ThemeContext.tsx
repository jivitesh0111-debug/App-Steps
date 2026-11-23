/**
 * src/context/ThemeContext.tsx
 * Context provider and hook for App Steps theme management.
 * Supports 'light' | 'dark' | 'system' with AsyncStorage persistence and live OS scheme sync.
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

export interface ThemeContextValue {
  themeMode: ThemeMode;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  colors: ThemeColors;
  typography: typeof typography;
  spacing: typeof spacing;
  radii: typeof radii;
  reduceMotion: boolean;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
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
  setThemeMode: async () => {},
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
  const [reduceMotion, setReduceMotion] = useState(false);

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

  // Hydrate stored theme mode on mount
  useEffect(() => {
    let isMounted = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((stored) => {
        if (!isMounted || !stored) return;
        if (stored === 'light' || stored === 'dark' || stored === 'system') {
          setThemeModeState(stored);
        }
      })
      .catch((err) => {
        console.warn('Failed to hydrate theme mode from AsyncStorage', err);
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Monitor reduce motion accessibility settings
  useEffect(() => {
    let isMounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (isMounted) setReduceMotion(enabled);
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      (enabled: boolean) => {
        if (isMounted) setReduceMotion(enabled);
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
      reduceMotion,
      setThemeMode,
    }),
    [themeMode, resolvedTheme, isDark, colors, reduceMotion, setThemeMode]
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
