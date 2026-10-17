/**
 * src/theme.ts
 * Centralized design tokens for colors, typography, spacing, and border radii.
 * Used across the application and wired for clean updates in future UI redesigns.
 */

export const colors = {
  // Backgrounds
  background: '#ffffff',
  surface: '#ffffff',
  surfaceSecondary: '#f8fafc',
  surfaceMuted: '#f1f5f9',

  // Primary brand
  primary: '#0284c7', // Sky 600
  primaryHover: '#0369a1', // Sky 700
  primaryLight: '#e0f2fe', // Sky 100
  primarySubtle: '#f0f9ff', // Sky 50

  // Secondary & Neutrals
  secondary: '#475569', // Slate 600
  text: '#0f172a', // Slate 900
  textSecondary: '#64748b', // Slate 500
  textMuted: '#94a3b8', // Slate 400
  textLight: '#ffffff',

  // Borders
  border: '#cbd5e1', // Slate 300
  borderSubtle: '#e2e8f0', // Slate 200

  // Feedback: Error
  error: '#ef4444', // Red 500
  errorText: '#b91c1c', // Red 700
  errorBg: '#fef2f2', // Red 50
  errorBorder: '#fecaca', // Red 200

  // Feedback: Success
  success: '#10b981', // Emerald 500
  successText: '#15803d', // Green 700
  successBg: '#f0fdf4', // Green 50
  successBorder: '#bbf7d0', // Green 200

  // Feedback: Info / Neutral
  infoText: '#334155', // Slate 700
  infoBg: '#f8fafc', // Slate 50
  infoBorder: '#e2e8f0', // Slate 200
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const borderRadius = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  round: 40,
  full: 9999,
} as const;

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

export const theme = {
  colors,
  spacing,
  borderRadius,
  fontSize,
  fontWeight,
} as const;

export type Theme = typeof theme;
export default theme;
