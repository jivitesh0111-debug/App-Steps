/**
 * src/theme.ts
 * Design tokens for App Steps UI Redesign (Pass 1).
 * Supports Light (Warm White), Pure-Black Dark (#000000), and System modes.
 * Adheres to App_Steps_Design_Rules_FINAL (1).pdf (Sections 1–12 & 14).
 */

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = '@app_steps_theme_mode';
export const REDUCE_ANIMATIONS_STORAGE_KEY = '@app_steps_reduce_animations';
export const HAPTICS_ENABLED_STORAGE_KEY = '@app_steps_haptics_enabled';
export const DEFAULT_SPRINT_DAYS_STORAGE_KEY = '@app_steps_default_sprint_days';

// Shared Accents (use sparingly ~10% of UI)
export const sharedAccents = {
  lime: '#C6F36B',
  limeText: '#242424', // >=4.5:1 contrast
  limeSoft: 'rgba(198, 243, 107, 0.16)',
  coral: '#FF805D',
  coralSoft: 'rgba(255, 128, 93, 0.16)',
  blue: '#82B8FF',
  blueSoft: 'rgba(130, 184, 255, 0.16)',
  lilac: '#C5A5FF',
  lilacSoft: 'rgba(197, 165, 255, 0.16)',
} as const;

// Light Theme (Warm White)
export const lightColors = {
  // Required spec tokens
  bg: '#F5F5F0',
  surface: '#FFFFFF',
  surfaceTint: '#EBEBE4',
  elevated: '#FFFFFF',
  textPrimary: '#242424',
  textSecondary: '#73736D',
  textTertiary: '#9E9E96',
  border: '#DFDFD7',
  darkSurface: '#30312D',
  disabledSurface: '#EAEAE2',

  // Shared accents
  ...sharedAccents,

  // Convenience & backward-compatible aliases
  background: '#F5F5F0',
  surfaceSecondary: '#EBEBE4',
  surfaceMuted: '#EAEAE2',
  text: '#242424',
  textMuted: '#9E9E96',
  textLight: '#FFFFFF',
  borderSubtle: '#DFDFD7',
  primary: '#0284c7',
  primaryHover: '#0369a1',
  primaryLight: '#e0f2fe',
  primarySubtle: '#f0f9ff',
  secondary: '#73736D',
  error: '#FF805D',
  errorText: '#FF805D',
  errorBg: 'rgba(255, 128, 93, 0.16)',
  errorBorder: '#FF805D',
  success: '#C6F36B',
  successText: '#242424',
  successBg: 'rgba(198, 243, 107, 0.16)',
  successBorder: '#C6F36B',
  infoText: '#242424',
  infoBg: 'rgba(130, 184, 255, 0.16)',
  infoBorder: '#82B8FF',
} as const;

// Dark Theme (Pure Black #000000)
export const darkColors = {
  // Required spec tokens
  bg: '#000000',
  surface: '#141414',
  surfaceTint: '#1C1C1C',
  elevated: '#222222',
  textPrimary: '#F5F5F0',
  textSecondary: '#B8B8B0',
  textTertiary: '#80807A',
  border: '#2C2C2C',
  darkSurface: '#222222',
  disabledSurface: '#3A3A3A',

  // Shared accents
  ...sharedAccents,

  // Convenience & backward-compatible aliases
  background: '#000000',
  surfaceSecondary: '#1C1C1C',
  surfaceMuted: '#222222',
  text: '#F5F5F0',
  textMuted: '#80807A',
  textLight: '#FFFFFF',
  borderSubtle: '#2C2C2C',
  primary: '#82B8FF',
  primaryHover: '#A4C8FF',
  primaryLight: '#1C1C1C',
  primarySubtle: '#141414',
  secondary: '#B8B8B0',
  error: '#FF805D',
  errorText: '#FF805D',
  errorBg: 'rgba(255, 128, 93, 0.16)',
  errorBorder: '#FF805D',
  success: '#C6F36B',
  successText: '#C6F36B',
  successBg: 'rgba(198, 243, 107, 0.16)',
  successBorder: '#C6F36B',
  infoText: '#82B8FF',
  infoBg: 'rgba(130, 184, 255, 0.16)',
  infoBorder: '#82B8FF',
} as const;

export type ThemeColors = {
  [K in keyof typeof lightColors]: string;
};

// Font families from @expo-google-fonts/plus-jakarta-sans
export const fontFamilies = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semiBold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extraBold: 'PlusJakartaSans_800ExtraBold',
} as const;

// Typography Scale
export const typography = {
  fontFamilies,
  h1: {
    fontFamily: fontFamilies.extraBold,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '800' as const,
  },
  h2: {
    fontFamily: fontFamilies.bold,
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700' as const,
  },
  h3: {
    fontFamily: fontFamilies.bold,
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700' as const,
  },
  h4: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '600' as const,
  },
  bodyL: {
    fontFamily: fontFamilies.regular,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400' as const,
  },
  body: {
    fontFamily: fontFamilies.regular,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400' as const,
  },
  bodyS: {
    fontFamily: fontFamilies.regular,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '400' as const,
  },
  caption: {
    fontFamily: fontFamilies.medium,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500' as const,
  },
  captionS: {
    fontFamily: fontFamilies.medium,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '500' as const,
  },
  button: {
    fontFamily: fontFamilies.semiBold,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600' as const,
  },
  overline: {
    fontFamily: fontFamilies.bold,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700' as const,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
} as const;

// Spacing scale: 4, 8, 12, 16, 24, 32, 40, 48 (screenPadding: 24)
export const spacing = {
  4: 4,
  8: 8,
  12: 12,
  16: 16,
  24: 24,
  32: 32,
  40: 40,
  48: 48,
  screenPadding: 24,
  // Named aliases for compatibility
  xxs: 4,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

// Mixed Radii scale: cardLarge: 24, card: 20, button: 16, input: 16, squircle: 18, pill: 999
export const radii = {
  cardLarge: 24,
  card: 20,
  button: 16,
  input: 16,
  squircle: 18,
  pill: 999,
} as const;

// Backward-compatible borderRadius object
export const borderRadius = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  card: radii.card,
  cardLarge: radii.cardLarge,
  button: radii.button,
  input: radii.input,
  squircle: radii.squircle,
  round: 40,
  pill: radii.pill,
  full: 9999,
} as const;

// Backward-compatible fontSize & fontWeight
export const fontSize = {
  xs: 12,
  sm: 13,
  md: 14,
  base: 15,
  lg: 16,
  xl: 18,
  xxl: 20,
  title: 26,
  hero: 32,
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semiBold: '600',
  bold: '700',
  extraBold: '800',
} as const;

// Pure theme resolution helper
export function resolveTheme(
  themeMode: ThemeMode,
  systemColorScheme?: 'light' | 'dark' | null
): ResolvedTheme {
  if (themeMode === 'light') return 'light';
  if (themeMode === 'dark') return 'dark';
  return systemColorScheme === 'dark' ? 'dark' : 'light';
}

export function getThemeColors(resolvedTheme: ResolvedTheme): ThemeColors {
  return resolvedTheme === 'dark' ? darkColors : lightColors;
}

// Default export / legacy theme export
export const colors = lightColors;

export const theme = {
  colors,
  spacing,
  borderRadius,
  radii,
  fontSize,
  fontWeight,
  typography,
} as const;

export type Theme = typeof theme;
export default theme;
