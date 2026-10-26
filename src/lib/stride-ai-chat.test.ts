import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getInitialGreeting,
  generateAiResponse,
  clampFloatingPosition,
  shouldSnapToFullScreen,
  clampWindowDimensions,
  QUICK_PROMPTS,
} from './stride-ai-chat.ts';

describe('Stride AI Chat - Context Awareness & Deterministic Responses', () => {
  it('generates context-aware initial greeting for a specific project', () => {
    const greeting = getInitialGreeting('Mobile Fitness App', 'software');
    assert.strictEqual(greeting.sender, 'ai');
    assert.strictEqual(greeting.badge, 'Preview');
    assert.ok(greeting.text.includes('Mobile Fitness App'), 'Must mention project title');
    assert.ok(greeting.text.includes('software'), 'Must mention project category');
  });

  it('generates general copilot greeting for dashboard when no project is provided', () => {
    const greeting = getInitialGreeting();
    assert.strictEqual(greeting.sender, 'ai');
    assert.strictEqual(greeting.badge, 'Preview');
    assert.ok(greeting.text.includes('daily momentum copilot'), 'Must greet as general copilot');
  });

  it('provides tailored response for "Break project into milestones" quick prompt', () => {
    const res = generateAiResponse('Break project into milestones', 'Portfolio Site', 'design');
    assert.strictEqual(res.sender, 'ai');
    assert.strictEqual(res.badge, 'Preview');
    assert.ok(res.text.includes('Portfolio Site'));
    assert.ok(res.text.includes('Foundation') && res.text.includes('Core Feature'));
  });

  it('provides tailored response for "Unblock my next step" quick prompt', () => {
    const res = generateAiResponse('Unblock my next step', 'CLI Tool', 'open_source');
    assert.strictEqual(res.sender, 'ai');
    assert.strictEqual(res.badge, 'Preview');
    assert.ok(res.text.includes('15-Minute Unblocking Protocol'));
  });

  it('provides tailored response for "Give me a 15-min task" quick prompt', () => {
    const res = generateAiResponse('Give me a 15-min task', 'Rust Parser', 'learning');
    assert.strictEqual(res.sender, 'ai');
    assert.strictEqual(res.badge, 'Preview');
    assert.ok(res.text.includes('15-minute bite-sized action'));
    assert.ok(res.text.includes('Rust Parser'));
  });

  it('provides tailored response for "Review my streak" quick prompt', () => {
    const res = generateAiResponse('Review my streak');
    assert.strictEqual(res.sender, 'ai');
    assert.strictEqual(res.badge, 'Preview');
    assert.ok(res.text.includes('Streak Health Check & Rules'));
    assert.ok(res.text.includes('10 trimmed characters'));
  });

  it('provides fallback response for custom questions badged Preview', () => {
    const res = generateAiResponse('How should I structure my database indices?', 'SaaS App', 'software');
    assert.strictEqual(res.sender, 'ai');
    assert.strictEqual(res.badge, 'Preview');
    assert.ok(res.text.includes('SaaS App'));
    assert.ok(res.text.includes('software'));
  });

  it('verifies all 4 quick prompts are defined', () => {
    assert.strictEqual(QUICK_PROMPTS.length, 4);
    assert.ok(QUICK_PROMPTS.includes('Break project into milestones'));
    assert.ok(QUICK_PROMPTS.includes('Unblock my next step'));
    assert.ok(QUICK_PROMPTS.includes('Give me a 15-min task'));
    assert.ok(QUICK_PROMPTS.includes('Review my streak'));
  });
});

describe('Stride AI Floating Window - Position Clamping & Pull-Down Snap', () => {
  const insets = { top: 20, bottom: 20, left: 10, right: 10 };
  const screenWidth = 360;
  const screenHeight = 640;
  const windowWidth = 300;
  const windowHeight = 400;

  it('clamps position within safe screen boundaries when dragged out of bounds', () => {
    // Attempt drag past top-left
    const clampedTopLeft = clampFloatingPosition(-50, -50, windowWidth, windowHeight, screenWidth, screenHeight, insets);
    assert.strictEqual(clampedTopLeft.x, insets.left + 4);
    assert.strictEqual(clampedTopLeft.y, insets.top + 4);

    // Attempt drag past bottom-right
    const clampedBottomRight = clampFloatingPosition(500, 800, windowWidth, windowHeight, screenWidth, screenHeight, insets);
    const expectedMaxX = screenWidth - windowWidth - insets.right - 4;
    const expectedMaxY = screenHeight - windowHeight - insets.bottom - 4;
    assert.strictEqual(clampedBottomRight.x, expectedMaxX);
    assert.strictEqual(clampedBottomRight.y, expectedMaxY);
  });

  it('preserves valid in-bounds floating window position', () => {
    const valid = clampFloatingPosition(30, 100, windowWidth, windowHeight, screenWidth, screenHeight, insets);
    assert.strictEqual(valid.x, 30);
    assert.strictEqual(valid.y, 100);
  });

  it('evaluates snap-to-fullscreen threshold at 78% of viewport height', () => {
    const thresholdHeight = 640 * 0.78;
    assert.ok(Math.abs(thresholdHeight - 499.2) < 0.0001);
    assert.strictEqual(shouldSnapToFullScreen(450, 640), false);
    assert.strictEqual(shouldSnapToFullScreen(499, 640), false);
    assert.strictEqual(shouldSnapToFullScreen(500, 640), true);
    assert.strictEqual(shouldSnapToFullScreen(600, 640), true);
  });

  it('clamps window dimensions between mini-window and max height', () => {
    const dims = clampWindowDimensions(100, 100, screenWidth, screenHeight);
    assert.strictEqual(dims.width, 240, 'Width clamped to minimum 240');
    assert.strictEqual(dims.height, 220, 'Height clamped to minimum 220');

    const oversized = clampWindowDimensions(500, 600, screenWidth, screenHeight);
    assert.strictEqual(oversized.width, screenWidth - 16);
    assert.strictEqual(oversized.height, Math.round(screenHeight * 0.75));
  });
});
