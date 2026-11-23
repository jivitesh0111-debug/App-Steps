/**
 * src/components/ui/ThemedRefreshControl.tsx
 * Dynamic 4-Accent Pull-to-Refresh Control for App Steps.
 * Cycles in order through the 4 approved accents:
 *   1. #C6F36B (Acid Lime)
 *   2. #FF805D (Coral)
 *   3. #82B8FF (Code Blue)
 *   4. #C5A5FF (Lilac)
 * Crisp progressBackgroundColor matching theme colors.surface.
 */

import React, { useState, useEffect, useRef } from 'react';
import { RefreshControl, RefreshControlProps } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import {
  REFRESH_ACCENT_COLORS,
  getGlobalRefreshCycle,
  advanceGlobalRefreshCycle,
  resetGlobalRefreshCycle,
  type RefreshAccent,
} from '../../lib/refresh-control';

export {
  REFRESH_ACCENT_COLORS,
  getGlobalRefreshCycle,
  advanceGlobalRefreshCycle,
  resetGlobalRefreshCycle,
  type RefreshAccent,
};

export interface ThemedRefreshControlProps
  extends Omit<RefreshControlProps, 'tintColor' | 'progressBackgroundColor'> {
  refreshing: boolean;
  onRefresh?: () => void | Promise<void>;
}

export function ThemedRefreshControl({
  refreshing,
  onRefresh,
  colors: customColors,
  ...rest
}: ThemedRefreshControlProps) {
  const { colors } = useTheme();
  const [cycleIndex, setCycleIndex] = useState(() => getGlobalRefreshCycle());
  const wasRefreshing = useRef(refreshing);

  useEffect(() => {
    // When a refresh completes (transitions true -> false), increment the cycle
    if (wasRefreshing.current && !refreshing) {
      const nextCycle = advanceGlobalRefreshCycle();
      setCycleIndex(nextCycle);
    }
    wasRefreshing.current = refreshing;
  }, [refreshing]);

  const activeAccent = REFRESH_ACCENT_COLORS[cycleIndex % REFRESH_ACCENT_COLORS.length];
  const spinnerColors = customColors || [
    activeAccent,
    REFRESH_ACCENT_COLORS[(cycleIndex + 1) % REFRESH_ACCENT_COLORS.length],
    REFRESH_ACCENT_COLORS[(cycleIndex + 2) % REFRESH_ACCENT_COLORS.length],
    REFRESH_ACCENT_COLORS[(cycleIndex + 3) % REFRESH_ACCENT_COLORS.length],
  ];

  return (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={onRefresh}
      tintColor={activeAccent}
      colors={spinnerColors}
      progressBackgroundColor={colors.surface}
      {...rest}
    />
  );
}
