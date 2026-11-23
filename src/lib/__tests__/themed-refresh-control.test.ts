/**
 * src/lib/__tests__/themed-refresh-control.test.ts
 * Unit tests for ThemedRefreshControl accent sequence and cycling behavior.
 */

import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  REFRESH_ACCENT_COLORS,
  resetGlobalRefreshCycle,
  getGlobalRefreshCycle,
  advanceGlobalRefreshCycle,
} from '../refresh-control.ts';

describe('ThemedRefreshControl - 4-Accent Palette', () => {
  it('defines exactly 4 approved accent colors in required order', () => {
    assert.strictEqual(REFRESH_ACCENT_COLORS.length, 4);
    assert.strictEqual(REFRESH_ACCENT_COLORS[0], '#C6F36B', '1st accent must be Acid Lime #C6F36B');
    assert.strictEqual(REFRESH_ACCENT_COLORS[1], '#FF805D', '2nd accent must be Coral #FF805D');
    assert.strictEqual(REFRESH_ACCENT_COLORS[2], '#82B8FF', '3rd accent must be Code Blue #82B8FF');
    assert.strictEqual(REFRESH_ACCENT_COLORS[3], '#C5A5FF', '4th accent must be Lilac #C5A5FF');
  });

  describe('ThemedRefreshControl - Cyclical Color Progression', () => {
    beforeEach(() => {
      resetGlobalRefreshCycle();
    });

    it('initializes cycle index at 0 (Acid Lime)', () => {
      assert.strictEqual(getGlobalRefreshCycle(), 0);
      assert.strictEqual(REFRESH_ACCENT_COLORS[getGlobalRefreshCycle()], '#C6F36B');
    });

    it('advances sequentially through Acid Lime -> Coral -> Code Blue -> Lilac -> Acid Lime', () => {
      // 0 -> 1 (Coral)
      assert.strictEqual(advanceGlobalRefreshCycle(), 1);
      assert.strictEqual(REFRESH_ACCENT_COLORS[getGlobalRefreshCycle()], '#FF805D');

      // 1 -> 2 (Code Blue)
      assert.strictEqual(advanceGlobalRefreshCycle(), 2);
      assert.strictEqual(REFRESH_ACCENT_COLORS[getGlobalRefreshCycle()], '#82B8FF');

      // 2 -> 3 (Lilac)
      assert.strictEqual(advanceGlobalRefreshCycle(), 3);
      assert.strictEqual(REFRESH_ACCENT_COLORS[getGlobalRefreshCycle()], '#C5A5FF');

      // 3 -> 0 (Acid Lime wrap)
      assert.strictEqual(advanceGlobalRefreshCycle(), 0);
      assert.strictEqual(REFRESH_ACCENT_COLORS[getGlobalRefreshCycle()], '#C6F36B');
    });

    it('allows explicit reset back to cycle 0', () => {
      advanceGlobalRefreshCycle();
      advanceGlobalRefreshCycle();
      assert.strictEqual(getGlobalRefreshCycle(), 2);

      resetGlobalRefreshCycle();
      assert.strictEqual(getGlobalRefreshCycle(), 0);
    });
  });
});
