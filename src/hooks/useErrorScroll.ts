import { useRef, useCallback, useEffect } from 'react';
import {
  ScrollView,
  Keyboard,
  Vibration,
  type LayoutChangeEvent,
} from 'react-native';
import { useTheme } from '../context/ThemeContext';
import {
  calculateClampedErrorScrollY,
  shouldAnimateErrorScroll,
} from '../lib/error-scroll';

export {
  calculateClampedErrorScrollY,
  shouldAnimateErrorScroll,
};

export interface UseErrorScrollOptions {
  /**
   * Optional default Y position when scrolling to a general error banner without a measured target.
   * Defaults to 0.
   */
  defaultY?: number;
  /**
   * Vertical padding above the target so the error banner or field is comfortably in view.
   * Defaults to 16.
   */
  offsetPadding?: number;
}

type RegisterErrorYFn = {
  (y: number): void;
  (fieldKey: string, y: number): void;
  (event: LayoutChangeEvent): void;
  (fieldKey: string): (event: LayoutChangeEvent) => void;
};

export type ScrollViewInstance = React.ElementRef<typeof ScrollView>;

export interface UseErrorScrollReturn {
  scrollViewRef: React.RefObject<ScrollViewInstance | null>;
  registerErrorY: RegisterErrorYFn;
  scrollToError: (target?: string | number | null) => void;
}

/**
 * Reusable hook providing smooth auto-scrolling to error banners or invalid input fields.
 * - Dismisses keyboard cleanly so keyboard collapse never fights the scroll animation.
 * - Waits one animation frame (requestAnimationFrame) so mounted error banners have measured layout.
 * - Calls scrollViewRef.current?.scrollTo({ y: Math.max(0, targetY - 16), animated: !effectiveReduceMotion }).
 * - Triggers error haptics when enabled in theme settings.
 * - Automatically scrolls when the passed `error` string transitions from falsy to a message.
 */
export function useErrorScroll(
  error?: string | null,
  options?: UseErrorScrollOptions
): UseErrorScrollReturn {
  const { effectiveReduceMotion, hapticsEnabled } = useTheme();
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const defaultY = options?.defaultY ?? 0;
  const padding = options?.offsetPadding ?? 16;
  const errorYRef = useRef<number>(defaultY);
  const fieldYMap = useRef<Record<string, number>>({});
  const previousErrorRef = useRef<string | null | undefined>(error);

  const registerErrorY: RegisterErrorYFn = useCallback(
    (...args: unknown[]): any => {
      // Case 1: registerErrorY(event: LayoutChangeEvent)
      if (args.length === 1 && typeof args[0] === 'object' && args[0] !== null && 'nativeEvent' in (args[0] as object)) {
        const event = args[0] as LayoutChangeEvent;
        errorYRef.current = event.nativeEvent.layout.y;
        return;
      }

      // Case 2: registerErrorY(y: number)
      if (args.length === 1 && typeof args[0] === 'number') {
        errorYRef.current = args[0];
        return;
      }

      // Case 3: registerErrorY(fieldKey: string) -> returns (event: LayoutChangeEvent) => void
      if (args.length === 1 && typeof args[0] === 'string') {
        const fieldKey = args[0];
        return (event: LayoutChangeEvent) => {
          fieldYMap.current[fieldKey] = event.nativeEvent.layout.y;
        };
      }

      // Case 4: registerErrorY(fieldKey: string, y: number)
      if (args.length === 2 && typeof args[0] === 'string' && typeof args[1] === 'number') {
        fieldYMap.current[args[0]] = args[1];
        return;
      }
    },
    []
  );

  const scrollToError = useCallback(
    (target?: string | number | null) => {
      Keyboard.dismiss();

      if (hapticsEnabled) {
        try {
          // Dynamic require so testing environments without expo-haptics do not throw
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const Haptics = require('expo-haptics');
          if (Haptics?.notificationAsync) {
            Haptics.notificationAsync(
              Haptics.NotificationFeedbackType?.Error ?? 'error'
            ).catch(() => {});
          }
        } catch {
          try {
            Vibration.vibrate(40);
          } catch {
            // No-op in environments without vibration support
          }
        }
      }

      requestAnimationFrame(() => {
        let rawY: number = errorYRef.current;
        if (typeof target === 'number') {
          rawY = target;
        } else if (typeof target === 'string' && typeof fieldYMap.current[target] === 'number') {
          rawY = fieldYMap.current[target];
        }

        const clampedY = calculateClampedErrorScrollY(rawY, padding);
        scrollViewRef.current?.scrollTo({
          y: clampedY,
          animated: shouldAnimateErrorScroll(effectiveReduceMotion),
        });
      });
    },
    [effectiveReduceMotion, hapticsEnabled, padding]
  );

  useEffect(() => {
    if (error && error !== previousErrorRef.current) {
      scrollToError();
    }
    previousErrorRef.current = error;
  }, [error, scrollToError]);

  return {
    scrollViewRef,
    registerErrorY,
    scrollToError,
  };
}
