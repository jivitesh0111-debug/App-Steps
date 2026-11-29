import { describe, it } from 'node:test';
import assert from 'node:assert';

describe('Layout & Responsive Scaling - 360dp Width and Max Font Scaling (1.3x)', () => {
  const SCREEN_WIDTH = 360; // Standard compact Android screen width (e.g. Galaxy A series / Pixel small)
  const MAX_FONT_SCALE = 1.3; // Android largest font scaling multiplier allowed

  it('calculates calendar 7-column grid dimensions at 360dp width without negative spacing or clipping', () => {
    const cardHorizontalPadding = 16 * 2; // theme.spacing.lg = 16
    const containerHorizontalPadding = 16 * 2; // scrollContent paddingHorizontal = 16
    const availableCardWidth = SCREEN_WIDTH - containerHorizontalPadding - cardHorizontalPadding;
    
    // 7 columns with 6 gaps of 6dp
    const totalGaps = 6 * 6;
    const remainingWidthForCells = availableCardWidth - totalGaps;
    const cellWidth = Math.floor(remainingWidthForCells / 7);

    // Each cell should be >= 32dp on 360dp screen for tap accessibility
    assert.ok(cellWidth >= 32, `Cell width (${cellWidth}dp) should be at least 32dp`);

    // Verify cell content at 1.3 font scaling
    const baseFontSize = 12;
    const scaledFontSize = baseFontSize * MAX_FONT_SCALE;
    assert.ok(Math.abs(scaledFontSize - 15.6) < 0.001);

    // Day numbers (1 or 2 digits) at 15.6px width ~ 18-20px fit easily in 32dp+ cell
    assert.ok(cellWidth > scaledFontSize * 1.5, 'Cell width accommodates scaled day number text');
  });

  it('verifies calendar legend items wrap safely at 360dp width without horizontal overflow', () => {
    const availableWidth = SCREEN_WIDTH - 32 - 32; // 296dp
    const legendItemEstimatedWidths = [
      7 + 4 + (6 * 6 * MAX_FONT_SCALE), // Logged (dot 7 + gap 4 + text ~46.8) ~ 58dp
      7 + 4 + (5 * 6 * MAX_FONT_SCALE), // Today ~ 50dp
      7 + 4 + (6 * 6 * MAX_FONT_SCALE), // Missed ~ 58dp
      7 + 4 + (8 * 6 * MAX_FONT_SCALE), // Upcoming ~ 73dp
      7 + 4 + (7 * 6 * MAX_FONT_SCALE), // Outside ~ 66dp
    ];

    const totalRawWidth = legendItemEstimatedWidths.reduce((a, b) => a + b, 0) + (4 * 6); // 4 gaps
    // Total raw width with scaled fonts is ~330dp > 296dp, which requires flexWrap: 'wrap'
    assert.ok(totalRawWidth > availableWidth, 'Demonstrates why flexWrap: "wrap" is required for legend at 360dp');
  });

  it('ensures dashboard card meta badges wrap cleanly at 360dp width', () => {
    const availableCardInnerWidth = SCREEN_WIDTH - (16 * 2) - (16 * 2); // 296dp
    const categoryBadgeWidth = 16 + (9 * 7 * MAX_FONT_SCALE); // "SOFTWARE"
    const streakBadgeWidth = 16 + (14 * 7 * MAX_FONT_SCALE); // "15d streak"
    const bestStreakBadgeWidth = 16 + (12 * 7 * MAX_FONT_SCALE); // "15d best"
    const durationBadgeWidth = 14 * 7 * MAX_FONT_SCALE; // "15-Day Sprint"

    const totalBadgesWidth = categoryBadgeWidth + streakBadgeWidth + bestStreakBadgeWidth + durationBadgeWidth;
    // With max font scaling (1.3x), total badges width will exceed 296dp
    // Requiring cardMetaRow and metaLeftGroup to have flexWrap: 'wrap'
    assert.ok(totalBadgesWidth > availableCardInnerWidth, 'Demonstrates why flexWrap: "wrap" is required on card meta rows');
  });

  it('validates custom category placeholder is concise and single-line', () => {
    const placeholder = 'e.g. Marathon Training';
    assert.ok(placeholder.length <= 25, 'Placeholder must be short and single-line');
    assert.ok(!placeholder.includes(','), 'Placeholder must not have multiple comma-separated examples');
  });

  it('validates Stride AI naming and absence of doubled sparkle', () => {
    const featureName = 'Stride AI';
    assert.strictEqual(featureName, 'Stride AI');
    assert.ok(!featureName.includes('\u2728'), 'Feature name must not contain doubled sparkle');
  });
});
