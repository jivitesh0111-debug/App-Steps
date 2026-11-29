/**
 * src/components/ui/SegmentedPillControl.tsx
 * iOS-Style Tactile Draggable & Animated Segmented Pill Control for App Steps:
 * - Single active pill indicator (borderRadius: 999, elevated colors.surface)
 *   that glides smoothly between segments using Animated.spring.
 * - PanResponder drag-to-slide gesture: tracks finger drag across segments in real time,
 *   clamped to track bounds, snapping to nearest segment on release.
 * - Subtle scale feedback (0.98) while pressed/dragging.
 * - Immediate tap-to-select support.
 * - Zero emojis, single-line labels (numberOfLines={1}), >= 48dp height.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Animated,
  PanResponder,
  PanResponderInstance,
  Pressable,
  LayoutChangeEvent,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { selectionTick } from '../../lib/haptics';

export interface SegmentOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  testID?: string;
}

export interface SegmentedPillControlProps<T extends string = string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

const TRACK_PADDING = 4;
const TRACK_HEIGHT = 48;

export function SegmentedPillControl<T extends string = string>({
  options,
  value,
  onChange,
  disabled = false,
  style,
  testID,
  accessibilityLabel,
}: SegmentedPillControlProps<T>) {
  const { colors, typography, isDark, reduceMotion, effectiveReduceMotion, hapticsEnabled } = useTheme();
  const isReduced = effectiveReduceMotion || reduceMotion;

  const [trackWidth, setTrackWidth] = useState(0);
  const [translateX] = useState(() => new Animated.Value(0));
  const [scale] = useState(() => new Animated.Value(1));

  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const currentTranslateXRef = useRef(0);
  const optionsRef = useRef(options);
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);
  const disabledRef = useRef(disabled);
  const reduceMotionRef = useRef(isReduced);
  const hapticsEnabledRef = useRef(hapticsEnabled);

  const selectedIndex = useMemo(() => {
    const idx = options.findIndex((opt) => opt.value === value);
    return idx >= 0 ? idx : 0;
  }, [options, value]);

  const segmentWidth = useMemo(() => {
    if (trackWidth <= 0 || options.length === 0) return 0;
    const availableWidth = trackWidth - TRACK_PADDING * 2;
    return availableWidth / options.length;
  }, [trackWidth, options.length]);

  const maxTranslateX = useMemo(() => {
    return Math.max(0, (options.length - 1) * segmentWidth);
  }, [options.length, segmentWidth]);

  const maxTranslateXRef = useRef(maxTranslateX);
  const segmentWidthRef = useRef(segmentWidth);
  const selectedIndexRef = useRef(selectedIndex);

  useEffect(() => {
    optionsRef.current = options;
    onChangeRef.current = onChange;
    valueRef.current = value;
    disabledRef.current = disabled;
    reduceMotionRef.current = isReduced;
    hapticsEnabledRef.current = hapticsEnabled;
    maxTranslateXRef.current = maxTranslateX;
    segmentWidthRef.current = segmentWidth;
    selectedIndexRef.current = selectedIndex;
  }, [options, onChange, value, disabled, isReduced, hapticsEnabled, maxTranslateX, segmentWidth, selectedIndex]);

  // Keep animated value in sync with selectedIndex when not dragging
  useEffect(() => {
    if (segmentWidth <= 0 || isDraggingRef.current) return;
    const targetX = selectedIndex * segmentWidth;
    currentTranslateXRef.current = targetX;

    if (isReduced) {
      translateX.setValue(targetX);
    } else {
      Animated.spring(translateX, {
        toValue: targetX,
        damping: 20,
        stiffness: 240,
        mass: 0.8,
        useNativeDriver: true,
      }).start();
    }
  }, [selectedIndex, segmentWidth, isReduced, translateX]);

  const [panResponder, setPanResponder] = useState<PanResponderInstance | null>(null);

  // Set up PanResponder for interactive dragging
  useEffect(() => {
    const pr = PanResponder.create({
      onStartShouldSetPanResponder: () => !disabledRef.current,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        return !disabledRef.current && Math.abs(gestureState.dx) > 3;
      },
      onPanResponderGrant: () => {
        isDraggingRef.current = true;
        dragStartXRef.current = currentTranslateXRef.current;

        if (!reduceMotionRef.current) {
          Animated.spring(scale, {
            toValue: 0.98,
            damping: 18,
            stiffness: 300,
            useNativeDriver: true,
          }).start();
        }
      },
      onPanResponderMove: (_, gestureState) => {
        const nextX = Math.max(0, Math.min(maxTranslateXRef.current, dragStartXRef.current + gestureState.dx));
        currentTranslateXRef.current = nextX;
        translateX.setValue(nextX);
      },
      onPanResponderRelease: () => {
        isDraggingRef.current = false;

        if (!reduceMotionRef.current) {
          Animated.spring(scale, {
            toValue: 1,
            damping: 18,
            stiffness: 300,
            useNativeDriver: true,
          }).start();
        }

        const sWidth = segmentWidthRef.current;
        if (sWidth > 0) {
          const nearestIndex = Math.max(
            0,
            Math.min(
              optionsRef.current.length - 1,
              Math.round(currentTranslateXRef.current / sWidth)
            )
          );
          const targetX = nearestIndex * sWidth;
          currentTranslateXRef.current = targetX;

          if (reduceMotionRef.current) {
            translateX.setValue(targetX);
          } else {
            Animated.spring(translateX, {
              toValue: targetX,
              damping: 20,
              stiffness: 240,
              mass: 0.8,
              useNativeDriver: true,
            }).start();
          }

          const targetOption = optionsRef.current[nearestIndex];
          if (targetOption && targetOption.value !== valueRef.current) {
            selectionTick(hapticsEnabledRef.current).catch(() => {});
            onChangeRef.current(targetOption.value);
          }
        }
      },
      onPanResponderTerminate: () => {
        isDraggingRef.current = false;
        scale.setValue(1);
        const targetX = selectedIndexRef.current * segmentWidthRef.current;
        currentTranslateXRef.current = targetX;
        translateX.setValue(targetX);
      },
    });

    setPanResponder(pr);
  }, [scale, translateX]);

  const handleTrackLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0 && width !== trackWidth) {
      setTrackWidth(width);
    }
  };

  const handleSegmentPress = (index: number) => {
    if (disabled || isDraggingRef.current) return;
    const targetOption = options[index];
    if (targetOption) {
      if (targetOption.value !== value) {
        selectionTick(hapticsEnabled).catch(() => {});
      }
      onChange(targetOption.value);
    }
  };

  return (
    <View
      testID={testID}
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.track,
        {
          backgroundColor: colors.surfaceTint,
          borderColor: colors.border,
        },
        disabled && styles.trackDisabled,
        style,
      ]}
      onLayout={handleTrackLayout}
      {...(panResponder?.panHandlers ?? {})}
    >
      {/* Sliding Active Pill Thumb */}
      {segmentWidth > 0 ? (
        <Animated.View
          style={[
            styles.activePill,
            {
              width: segmentWidth,
              backgroundColor: isDark ? '#242424' : '#FFFFFF',
              borderColor: isDark ? '#333333' : colors.border,
              transform: [{ translateX }, { scale }],
              shadowColor: '#000',
              shadowOpacity: isDark ? 0.35 : 0.08,
            },
          ]}
        />
      ) : null}

      {/* Segments Touch Targets & Text Labels */}
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            testID={opt.testID}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={opt.label}
            onPress={() => handleSegmentPress(idx)}
            style={styles.segmentBtn}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          >
            {opt.icon ? (
              <View style={styles.segmentIconWrap}>{opt.icon}</View>
            ) : null}
            <Text
              style={[
                styles.segmentLabel,
                {
                  color: isSelected ? colors.textPrimary : colors.textSecondary,
                  fontFamily: isSelected
                    ? typography.fontFamilies.bold
                    : typography.fontFamilies.medium,
                },
              ]}
              numberOfLines={1}
              maxFontSizeMultiplier={1.2}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: TRACK_HEIGHT,
    borderRadius: 999,
    padding: TRACK_PADDING,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  trackDisabled: {
    opacity: 0.5,
  },
  activePill: {
    position: 'absolute',
    top: TRACK_PADDING,
    bottom: TRACK_PADDING,
    left: TRACK_PADDING,
    borderRadius: 999,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 3,
    elevation: 2,
  },
  segmentBtn: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    zIndex: 2,
  },
  segmentIconWrap: {
    marginRight: 6,
  },
  segmentLabel: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
});
