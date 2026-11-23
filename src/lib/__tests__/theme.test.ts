/**
 * src/lib/__tests__/theme.test.ts
 * Unit tests for Theme resolution, token specifications, and 3-mode switching (light, dark, system).
 */

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveTheme,
  getThemeColors,
  lightColors,
  darkColors,
  sharedAccents,
  typography,
  spacing,
  radii,
  fontFamilies,
  THEME_STORAGE_KEY,
} from '../../theme.ts';

describe('Theme System - Resolution & Mode Switching', () => {
  it('resolves explicit "light" mode regardless of system color scheme', () => {
    assert.strictEqual(resolveTheme('light', 'dark'), 'light');
    assert.strictEqual(resolveTheme('light', 'light'), 'light');
    assert.strictEqual(resolveTheme('light', null), 'light');
    assert.strictEqual(resolveTheme('light', undefined), 'light');
  });

  it('resolves explicit "dark" mode (pure black) regardless of system color scheme', () => {
    assert.strictEqual(resolveTheme('dark', 'light'), 'dark');
    assert.strictEqual(resolveTheme('dark', 'dark'), 'dark');
    assert.strictEqual(resolveTheme('dark', null), 'dark');
    assert.strictEqual(resolveTheme('dark', undefined), 'dark');
  });

  it('resolves "system" mode dynamically following OS scheme', () => {
    assert.strictEqual(resolveTheme('system', 'dark'), 'dark');
    assert.strictEqual(resolveTheme('system', 'light'), 'light');
  });

  it('falls back to "light" in "system" mode when OS scheme is null or unannounced', () => {
    assert.strictEqual(resolveTheme('system', null), 'light');
    assert.strictEqual(resolveTheme('system', undefined), 'light');
  });

  it('persists theme preference under the exact @app_steps_theme_mode key', () => {
    assert.strictEqual(THEME_STORAGE_KEY, '@app_steps_theme_mode');
  });
});

describe('Theme System - Light Theme Tokens (Warm White)', () => {
  const colors = getThemeColors('light');

  it('matches exact approved light background and surfaces', () => {
    assert.strictEqual(colors.bg, '#F5F5F0', 'Light app background must be #F5F5F0');
    assert.strictEqual(colors.surface, '#FFFFFF', 'Light elevated surface must be #FFFFFF');
    assert.strictEqual(colors.surfaceTint, '#EBEBE4', 'Light card tint must be #EBEBE4');
    assert.strictEqual(colors.darkSurface, '#30312D', 'High-contrast dark pill must be #30312D');
  });

  it('matches exact approved light ink text and muted borders', () => {
    assert.strictEqual(colors.textPrimary, '#242424', 'Ink primary text must be #242424');
    assert.strictEqual(colors.textSecondary, '#73736D', 'Muted secondary text must be #73736D');
    assert.strictEqual(colors.border, '#DFDFD7', 'Neutral 1dp border must be #DFDFD7');
  });
});

describe('Theme System - Dark Theme Tokens (Pure Black #000000)', () => {
  const colors = getThemeColors('dark');

  it('matches exact approved pure black canvas and elevated surfaces', () => {
    assert.strictEqual(colors.bg, '#000000', 'Dark app background must be pure black #000000');
    assert.strictEqual(colors.surface, '#141414', 'Dark card surface must be #141414');
    assert.strictEqual(colors.surfaceTint, '#1C1C1C', 'Dark subtle card tint must be #1C1C1C');
    assert.strictEqual(colors.elevated, '#222222', 'Dark sheets/dialogs elevated surface must be #222222');
  });

  it('matches exact approved dark text contrast hierarchy and borders', () => {
    assert.strictEqual(colors.textPrimary, '#F5F5F0', 'Dark primary text must be #F5F5F0');
    assert.strictEqual(colors.textSecondary, '#B8B8B0', 'Dark secondary text must be #B8B8B0');
    assert.strictEqual(colors.textTertiary, '#80807A', 'Dark tertiary text must be #80807A');
    assert.strictEqual(colors.border, '#2C2C2C', 'Dark 1dp border must be #2C2C2C');
    assert.strictEqual(colors.disabledSurface, '#3A3A3A', 'Dark disabled surface must be #3A3A3A');
  });
});

describe('Theme System - Shared Accents (~10% usage rule)', () => {
  it('defines approved shared accent tokens with high-contrast text and soft tints', () => {
    assert.strictEqual(sharedAccents.lime, '#C6F36B');
    assert.strictEqual(sharedAccents.limeText, '#242424');
    assert.strictEqual(sharedAccents.limeSoft, 'rgba(198, 243, 107, 0.16)');

    assert.strictEqual(sharedAccents.coral, '#FF805D');
    assert.strictEqual(sharedAccents.coralSoft, 'rgba(255, 128, 93, 0.16)');

    assert.strictEqual(sharedAccents.blue, '#82B8FF');
    assert.strictEqual(sharedAccents.blueSoft, 'rgba(130, 184, 255, 0.16)');

    assert.strictEqual(sharedAccents.lilac, '#C5A5FF');
    assert.strictEqual(sharedAccents.lilacSoft, 'rgba(197, 165, 255, 0.16)');
  });

  it('attaches shared accents consistently to both light and dark theme objects', () => {
    assert.strictEqual(lightColors.lime, sharedAccents.lime);
    assert.strictEqual(darkColors.lime, sharedAccents.lime);
    assert.strictEqual(lightColors.coral, sharedAccents.coral);
    assert.strictEqual(darkColors.coral, sharedAccents.coral);
    assert.strictEqual(lightColors.blue, sharedAccents.blue);
    assert.strictEqual(darkColors.blue, sharedAccents.blue);
    assert.strictEqual(lightColors.lilac, sharedAccents.lilac);
    assert.strictEqual(darkColors.lilac, sharedAccents.lilac);
  });
});

describe('Theme System - Typography Scale & Font Families', () => {
  it('maps Plus Jakarta Sans font families for regular, medium, semiBold, bold, extraBold', () => {
    assert.strictEqual(fontFamilies.regular, 'PlusJakartaSans_400Regular');
    assert.strictEqual(fontFamilies.medium, 'PlusJakartaSans_500Medium');
    assert.strictEqual(fontFamilies.semiBold, 'PlusJakartaSans_600SemiBold');
    assert.strictEqual(fontFamilies.bold, 'PlusJakartaSans_700Bold');
    assert.strictEqual(fontFamilies.extraBold, 'PlusJakartaSans_800ExtraBold');
  });

  it('defines exact font sizes and line heights for headings', () => {
    assert.strictEqual(typography.h1.fontSize, 32);
    assert.strictEqual(typography.h1.lineHeight, 40);
    assert.strictEqual(typography.h2.fontSize, 24);
    assert.strictEqual(typography.h2.lineHeight, 32);
    assert.strictEqual(typography.h3.fontSize, 20);
    assert.strictEqual(typography.h3.lineHeight, 28);
    assert.strictEqual(typography.h4.fontSize, 18);
    assert.strictEqual(typography.h4.lineHeight, 24);
  });

  it('defines exact font sizes and line heights for body, captions, button, and overline', () => {
    assert.strictEqual(typography.bodyL.fontSize, 16);
    assert.strictEqual(typography.bodyL.lineHeight, 24);
    assert.strictEqual(typography.body.fontSize, 14);
    assert.strictEqual(typography.body.lineHeight, 20);
    assert.strictEqual(typography.bodyS.fontSize, 12);
    assert.strictEqual(typography.bodyS.lineHeight, 18);
    assert.strictEqual(typography.caption.fontSize, 12);
    assert.strictEqual(typography.caption.lineHeight, 16);
    assert.strictEqual(typography.captionS.fontSize, 10);
    assert.strictEqual(typography.captionS.lineHeight, 14);
    assert.strictEqual(typography.button.fontSize, 14);
    assert.strictEqual(typography.button.lineHeight, 20);
    assert.strictEqual(typography.overline.fontSize, 10);
    assert.strictEqual(typography.overline.lineHeight, 14);
  });
});

describe('Theme System - Spacing & Mixed Radii Scale', () => {
  it('defines approved spacing scale values including screenPadding: 24', () => {
    assert.strictEqual(spacing[4], 4);
    assert.strictEqual(spacing[8], 8);
    assert.strictEqual(spacing[12], 12);
    assert.strictEqual(spacing[16], 16);
    assert.strictEqual(spacing[24], 24);
    assert.strictEqual(spacing[32], 32);
    assert.strictEqual(spacing[40], 40);
    assert.strictEqual(spacing[48], 48);
    assert.strictEqual(spacing.screenPadding, 24);
  });

  it('defines exact mixed radii scale tokens', () => {
    assert.strictEqual(radii.cardLarge, 24);
    assert.strictEqual(radii.card, 20);
    assert.strictEqual(radii.button, 16);
    assert.strictEqual(radii.input, 16);
    assert.strictEqual(radii.squircle, 18);
    assert.strictEqual(radii.pill, 999);
  });
});
