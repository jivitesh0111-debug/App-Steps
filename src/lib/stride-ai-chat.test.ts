import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  STRIDE_AI_DESCRIPTION,
  STATIC_SAMPLE_CHAT,
  SAMPLE_PROMPT_CHIPS,
  getSessionPreferredMode,
  setSessionPreferredMode,
  resetSessionPreferredMode,
  isSnapToFullScreen,
  calculateSnapState,
  getSnapDimensions,
  clampFloatingPosition,
  clampWindowDimensions,
} from './stride-ai-chat.ts';

describe('Stride AI Preview Content & Static Structure', () => {
  it('contains the exact "What is Stride AI?" description text', () => {
    assert.strictEqual(STRIDE_AI_DESCRIPTION.title, 'What is Stride AI?');
    assert.strictEqual(
      STRIDE_AI_DESCRIPTION.body,
      'Stride AI will suggest next steps from your logs, help analyze blockers, and give quick tips. Not available yet. This is a preview with sample data.'
    );
  });

  it('provides a static sample chat about a blocker with visible Preview badge', () => {
    assert.strictEqual(STATIC_SAMPLE_CHAT.length, 2);
    const [userMsg, assistantMsg] = STATIC_SAMPLE_CHAT;

    assert.strictEqual(userMsg.sender, 'user');
    assert.ok(userMsg.text.includes('database schema migration'));

    assert.strictEqual(assistantMsg.sender, 'assistant');
    assert.strictEqual(assistantMsg.badge, 'Preview');
    assert.ok(assistantMsg.text.includes('15-minute focused slice'));
  });

  it('provides exactly 3 sample prompt chips with canned responses', () => {
    assert.strictEqual(SAMPLE_PROMPT_CHIPS.length, 3);
    const labels = SAMPLE_PROMPT_CHIPS.map((chip) => chip.label);
    assert.ok(labels.includes('Suggest next step'));
    assert.ok(labels.includes('Analyze blocker'));
    assert.ok(labels.includes('Quick tip'));

    for (const chip of SAMPLE_PROMPT_CHIPS) {
      assert.ok(chip.cannedReply.length > 20, `Chip ${chip.label} must have a detailed canned reply`);
    }
  });
});

describe('Stride AI Session Mode Preference', () => {
  beforeEach(() => {
    resetSessionPreferredMode();
  });

  it('defaults to null when no preference has been selected', () => {
    assert.strictEqual(getSessionPreferredMode(), null);
  });

  it('stores and retrieves chosen session mode', () => {
    setSessionPreferredMode('floating');
    assert.strictEqual(getSessionPreferredMode(), 'floating');

    setSessionPreferredMode('fullscreen');
    assert.strictEqual(getSessionPreferredMode(), 'fullscreen');
  });

  it('can reset preference back to null', () => {
    setSessionPreferredMode('floating');
    resetSessionPreferredMode();
    assert.strictEqual(getSessionPreferredMode(), null);
  });
});

describe('Stride AI Snap and Clamp Helpers', () => {
  const insets = { top: 24, bottom: 24, left: 12, right: 12 };
  const screenWidth = 360;
  const screenHeight = 640;

  it('evaluates snap-to-fullscreen at 70% of screen height', () => {
    const threshold = screenHeight * 0.70; // 448
    assert.strictEqual(threshold, 448);
    assert.strictEqual(isSnapToFullScreen(400, screenHeight), false);
    assert.strictEqual(isSnapToFullScreen(447, screenHeight), false);
    assert.strictEqual(isSnapToFullScreen(448, screenHeight), true);
    assert.strictEqual(isSnapToFullScreen(500, screenHeight), true);
  });

  it('calculates discrete snap state on release for Small, Normal, and Full', () => {
    // Under 120dp snaps to 'small'
    assert.strictEqual(calculateSnapState(80, screenHeight, 'normal'), 'small');
    assert.strictEqual(calculateSnapState(119, screenHeight, 'normal'), 'small');

    // Middle height snaps to 'normal'
    assert.strictEqual(calculateSnapState(250, screenHeight, 'normal'), 'normal');
    assert.strictEqual(calculateSnapState(400, screenHeight, 'normal'), 'normal');

    // Past 70% threshold (448dp) snaps to 'full'
    assert.strictEqual(calculateSnapState(448, screenHeight, 'normal'), 'full');
    assert.strictEqual(calculateSnapState(550, screenHeight, 'normal'), 'full');

    // Dragging upward from Full returns to Normal when below 65% height
    assert.strictEqual(calculateSnapState(400, screenHeight, 'full'), 'normal');
    assert.strictEqual(calculateSnapState(500, screenHeight, 'full'), 'full');
  });

  it('returns valid dimensions for Small (about 160x56dp), Normal (about 320x420dp), and Full', () => {
    const smallDims = getSnapDimensions('small', screenWidth, screenHeight, insets);
    assert.strictEqual(smallDims.height, 56);
    assert.ok(smallDims.width >= 140 && smallDims.width <= 180);

    const normalDims = getSnapDimensions('normal', screenWidth, screenHeight, insets);
    assert.ok(normalDims.width <= 320);
    assert.ok(normalDims.height <= 420);
    assert.ok(normalDims.height >= 260);

    const fullDims = getSnapDimensions('full', screenWidth, screenHeight, insets);
    assert.strictEqual(fullDims.width, screenWidth - (insets.left + insets.right + 8));
    assert.strictEqual(fullDims.height, screenHeight - (insets.top + insets.bottom + 8));
  });

  it('clamps floating coordinates inside safe area bounds', () => {
    const windowWidth = 200;
    const windowHeight = 300;

    // Out of bounds negative coordinates
    const clampedTopLeft = clampFloatingPosition(-100, -100, windowWidth, windowHeight, screenWidth, screenHeight, insets);
    assert.strictEqual(clampedTopLeft.x, insets.left + 4);
    assert.strictEqual(clampedTopLeft.y, insets.top + 4);

    // Out of bounds bottom right coordinates
    const clampedBottomRight = clampFloatingPosition(500, 800, windowWidth, windowHeight, screenWidth, screenHeight, insets);
    assert.strictEqual(clampedBottomRight.x, screenWidth - windowWidth - insets.right - 4);
    assert.strictEqual(clampedBottomRight.y, screenHeight - windowHeight - insets.bottom - 4);

    // Valid inside position remains unchanged
    const valid = clampFloatingPosition(50, 100, windowWidth, windowHeight, screenWidth, screenHeight, insets);
    assert.strictEqual(valid.x, 50);
    assert.strictEqual(valid.y, 100);
  });

  it('clamps in-flight resize dimensions within minimum and maximum limits', () => {
    const clampedSmall = clampWindowDimensions(50, 20, screenWidth, screenHeight, insets);
    assert.strictEqual(clampedSmall.height, 56);
    assert.strictEqual(clampedSmall.width, 160);

    const clampedLarge = clampWindowDimensions(1000, 1000, screenWidth, screenHeight, insets);
    assert.strictEqual(clampedLarge.width, screenWidth - (insets.left + insets.right + 8));
    assert.strictEqual(clampedLarge.height, screenHeight - (insets.top + insets.bottom + 8));
  });
});
