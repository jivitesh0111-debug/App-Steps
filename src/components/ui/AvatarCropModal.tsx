/**
 * src/components/ui/AvatarCropModal.tsx
 * Instagram/Discord-style circular avatar cropper modal:
 * - Full-screen themed surface (colors.bg) with 56dp header bar (Cancel / Adjust Photo / Done)
 * - 280x280dp interactive viewport supporting 1-finger pan + 2-finger pinch zoom + -/+ zoom controls (1.0x - 3.0x)
 * - Circular SVG mask & Acid Lime (#C6F36B) guide ring
 * - Exports 512x512 JPEG + base64 via expo-image-manipulator
 * - ZERO emojis
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  PanResponder,
  PanResponderInstance,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Feather } from '@expo/vector-icons';
import Svg, { Circle, Path } from 'react-native-svg';
import * as ImageManipulator from 'expo-image-manipulator';
import { useTheme } from '../../context/ThemeContext';
import {
  AVATAR_CROP_MAX_ZOOM,
  AVATAR_CROP_MIN_ZOOM,
  AVATAR_CROP_VIEWPORT_SIZE,
  clampAvatarCropOffset,
  computeAvatarCoverScale,
  computeAvatarCropRect,
} from '../../lib/avatars';

export interface AvatarCropResult {
  uri: string;
  base64: string;
}

export interface AvatarCropModalProps {
  visible: boolean;
  imageUri: string | null;
  initialWidth?: number | null;
  initialHeight?: number | null;
  onCancel: () => void;
  onComplete: (cropped: AvatarCropResult) => void;
}

const VIEWPORT = AVATAR_CROP_VIEWPORT_SIZE;
const ZOOM_STEP = 0.25;

function getTouchDistance(
  touches: readonly { pageX: number; pageY: number }[]
): number {
  if (touches.length < 2) return 0;
  const dx = touches[1].pageX - touches[0].pageX;
  const dy = touches[1].pageY - touches[0].pageY;
  return Math.hypot(dx, dy);
}

interface AvatarCropContentProps {
  imageUri: string;
  initialWidth?: number | null;
  initialHeight?: number | null;
  onCancel: () => void;
  onComplete: (cropped: AvatarCropResult) => void;
}

function AvatarCropContent({
  imageUri,
  initialWidth,
  initialHeight,
  onCancel,
  onComplete,
}: AvatarCropContentProps) {
  const { colors, typography, isDark } = useTheme();

  const [imgSize, setImgSize] = useState<{ width: number; height: number } | null>(
    initialWidth && initialHeight && initialWidth > 0 && initialHeight > 0
      ? { width: initialWidth, height: initialHeight }
      : null
  );
  const [zoom, setZoom] = useState<number>(AVATAR_CROP_MIN_ZOOM);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isExporting, setIsExporting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [panResponder, setPanResponder] = useState<PanResponderInstance | null>(null);

  const gestureStateRef = useRef({
    zoom: AVATAR_CROP_MIN_ZOOM,
    offsetX: 0,
    offsetY: 0,
    imgWidth: initialWidth || 0,
    imgHeight: initialHeight || 0,
  });

  const panAnchorRef = useRef({
    startOffsetX: 0,
    startOffsetY: 0,
    isPinching: false,
    initialPinchDist: 0,
    startZoom: AVATAR_CROP_MIN_ZOOM,
  });

  useEffect(() => {
    gestureStateRef.current = {
      zoom,
      offsetX: offset.x,
      offsetY: offset.y,
      imgWidth: imgSize?.width || 0,
      imgHeight: imgSize?.height || 0,
    };
  }, [zoom, offset, imgSize]);

  // Resolve natural pixel dimensions asynchronously
  useEffect(() => {
    let cancelled = false;

    Image.getSize(
      imageUri,
      (width, height) => {
        if (!cancelled && width > 0 && height > 0) {
          setImgSize({ width, height });
        }
      },
      () => {
        if (!cancelled && !(initialWidth && initialHeight)) {
          setErrorMessage('Could not load selected image dimensions.');
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [imageUri, initialWidth, initialHeight]);

  // Configure PanResponder inside effect (matching SegmentedPillControl pattern)
  useEffect(() => {
    const pr = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const touches = evt.nativeEvent.touches;
        const current = gestureStateRef.current;

        panAnchorRef.current = {
          startOffsetX: current.offsetX,
          startOffsetY: current.offsetY,
          isPinching: touches.length >= 2,
          initialPinchDist: touches.length >= 2 ? getTouchDistance(touches) : 0,
          startZoom: current.zoom,
        };
      },
      onPanResponderMove: (evt, gs) => {
        const { imgWidth, imgHeight } = gestureStateRef.current;
        if (imgWidth <= 0 || imgHeight <= 0) return;

        const touches = evt.nativeEvent.touches;

        if (touches.length >= 2) {
          const dist = getTouchDistance(touches);
          if (!panAnchorRef.current.isPinching) {
            panAnchorRef.current.isPinching = true;
            panAnchorRef.current.initialPinchDist = dist;
            panAnchorRef.current.startZoom = gestureStateRef.current.zoom;
            panAnchorRef.current.startOffsetX = gestureStateRef.current.offsetX;
            panAnchorRef.current.startOffsetY = gestureStateRef.current.offsetY;
            return;
          }

          if (panAnchorRef.current.initialPinchDist > 0) {
            const ratio = dist / panAnchorRef.current.initialPinchDist;
            const nextZoom = Math.min(
              AVATAR_CROP_MAX_ZOOM,
              Math.max(AVATAR_CROP_MIN_ZOOM, panAnchorRef.current.startZoom * ratio)
            );
            const clamped = clampAvatarCropOffset({
              imageWidth: imgWidth,
              imageHeight: imgHeight,
              zoom: nextZoom,
              offsetX: gestureStateRef.current.offsetX,
              offsetY: gestureStateRef.current.offsetY,
              viewportSize: VIEWPORT,
            });

            gestureStateRef.current.zoom = nextZoom;
            gestureStateRef.current.offsetX = clamped.offsetX;
            gestureStateRef.current.offsetY = clamped.offsetY;
            setZoom(nextZoom);
            setOffset({ x: clamped.offsetX, y: clamped.offsetY });
          }
          return;
        }

        // 1-finger pan
        if (panAnchorRef.current.isPinching) {
          panAnchorRef.current.isPinching = false;
          panAnchorRef.current.startOffsetX = gestureStateRef.current.offsetX - gs.dx;
          panAnchorRef.current.startOffsetY = gestureStateRef.current.offsetY - gs.dy;
        }

        const rawX = panAnchorRef.current.startOffsetX + gs.dx;
        const rawY = panAnchorRef.current.startOffsetY + gs.dy;
        const clamped = clampAvatarCropOffset({
          imageWidth: imgWidth,
          imageHeight: imgHeight,
          zoom: gestureStateRef.current.zoom,
          offsetX: rawX,
          offsetY: rawY,
          viewportSize: VIEWPORT,
        });

        gestureStateRef.current.offsetX = clamped.offsetX;
        gestureStateRef.current.offsetY = clamped.offsetY;
        setOffset({ x: clamped.offsetX, y: clamped.offsetY });
      },
      onPanResponderRelease: () => {
        panAnchorRef.current.isPinching = false;
      },
      onPanResponderTerminate: () => {
        panAnchorRef.current.isPinching = false;
      },
    });

    const id = requestAnimationFrame(() => {
      setPanResponder(pr);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const handleZoomStep = (delta: number) => {
    if (!imgSize || isExporting) return;
    const nextZoom = Math.min(
      AVATAR_CROP_MAX_ZOOM,
      Math.max(AVATAR_CROP_MIN_ZOOM, Number((zoom + delta).toFixed(2)))
    );
    const clamped = clampAvatarCropOffset({
      imageWidth: imgSize.width,
      imageHeight: imgSize.height,
      zoom: nextZoom,
      offsetX: offset.x,
      offsetY: offset.y,
      viewportSize: VIEWPORT,
    });
    setZoom(nextZoom);
    setOffset({ x: clamped.offsetX, y: clamped.offsetY });
  };

  const handleDone = async () => {
    if (!imgSize || isExporting) return;

    setIsExporting(true);
    setErrorMessage(null);

    try {
      const crop = computeAvatarCropRect({
        imageWidth: imgSize.width,
        imageHeight: imgSize.height,
        zoom,
        offsetX: offset.x,
        offsetY: offset.y,
        viewportSize: VIEWPORT,
      });

      const result = await ImageManipulator.manipulateAsync(
        imageUri,
        [{ crop }, { resize: { width: 512, height: 512 } }],
        {
          compress: 0.85,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        }
      );

      if (!result.base64) {
        throw new Error('Could not generate cropped image data.');
      }

      onComplete({ uri: result.uri, base64: result.base64 });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to crop image. Please try again.';
      setErrorMessage(msg);
    } finally {
      setIsExporting(false);
    }
  };

  const baseScale = imgSize
    ? computeAvatarCoverScale(imgSize.width, imgSize.height, VIEWPORT)
    : 1;
  const effectiveScale = baseScale * zoom;
  const displayW = imgSize ? imgSize.width * effectiveScale : VIEWPORT;
  const displayH = imgSize ? imgSize.height * effectiveScale : VIEWPORT;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.bg }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Top Header Bar (56dp) */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={onCancel}
          disabled={isExporting}
          style={({ pressed }) => [
            styles.headerTouchTarget,
            { opacity: isExporting ? 0.5 : pressed ? 0.7 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Cancel photo adjustment"
        >
          <Text style={[typography.button, { color: colors.textSecondary }]} numberOfLines={1}>
            Cancel
          </Text>
        </Pressable>

        <Text
          style={[typography.h3, styles.headerTitle, { color: colors.textPrimary }]}
          numberOfLines={1}
        >
          Adjust Photo
        </Text>

        <Pressable
          onPress={handleDone}
          disabled={isExporting || !imgSize}
          style={({ pressed }) => [
            styles.headerTouchTarget,
            styles.doneTouchAlign,
            { opacity: isExporting || !imgSize ? 0.6 : pressed ? 0.85 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Confirm cropped photo"
        >
          <View style={[styles.donePill, { backgroundColor: '#C6F36B' }]}>
            {isExporting ? (
              <ActivityIndicator size="small" color="#242424" />
            ) : (
              <Text
                style={[
                  typography.button,
                  { color: '#242424', fontFamily: typography.fontFamilies.bold },
                ]}
                numberOfLines={1}
              >
                Done
              </Text>
            )}
          </View>
        </Pressable>
      </View>

      {/* Crop Canvas */}
      <View style={styles.bodyContainer}>
        <Text style={[typography.body, styles.instructionsText, { color: colors.textSecondary }]}>
          Drag to reposition and pinch or use controls to zoom
        </Text>

        <View
          style={[
            styles.viewportBox,
            {
              backgroundColor: isDark ? '#0D0D0D' : '#E5E5DE',
              borderColor: colors.border,
            },
          ]}
          {...(panResponder?.panHandlers ?? {})}
        >
          {imgSize ? (
            <Image
              source={{ uri: imageUri }}
              style={{
                width: displayW,
                height: displayH,
                transform: [{ translateX: offset.x }, { translateY: offset.y }],
              }}
              resizeMode="cover"
            />
          ) : (
            <ActivityIndicator size="large" color={colors.lime} />
          )}

          {/* Circular Cutout Overlay & Acid Lime Guide Ring */}
          <View style={styles.overlayLayer} pointerEvents="none">
            <Svg width={VIEWPORT} height={VIEWPORT}>
              <Path
                d={`M0 0 H${VIEWPORT} V${VIEWPORT} H0 Z M${VIEWPORT / 2} 1 A${
                  VIEWPORT / 2 - 1
                } ${VIEWPORT / 2 - 1} 0 1 0 ${VIEWPORT / 2} ${
                  VIEWPORT - 1
                } A${VIEWPORT / 2 - 1} ${VIEWPORT / 2 - 1} 0 1 0 ${
                  VIEWPORT / 2
                } 1 Z`}
                fill="rgba(0, 0, 0, 0.55)"
                fillRule="evenodd"
              />
              <Circle
                cx={VIEWPORT / 2}
                cy={VIEWPORT / 2}
                r={VIEWPORT / 2 - 1}
                stroke="#C6F36B"
                strokeWidth={2}
                fill="none"
              />
            </Svg>
          </View>
        </View>

        {/* Zoom Controls (- / +) */}
        <View style={styles.zoomControlsRow}>
          <Pressable
            onPress={() => handleZoomStep(-ZOOM_STEP)}
            disabled={isExporting || !imgSize || zoom <= AVATAR_CROP_MIN_ZOOM}
            style={({ pressed }) => [
              styles.zoomButton,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity:
                  isExporting || !imgSize || zoom <= AVATAR_CROP_MIN_ZOOM
                    ? 0.45
                    : pressed
                    ? 0.75
                    : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
          >
            <Feather name="minus" size={18} color={colors.textPrimary} />
          </Pressable>

          <View
            style={[
              styles.zoomReadoutPill,
              { backgroundColor: colors.surfaceTint, borderColor: colors.border },
            ]}
          >
            <Text
              style={[
                typography.caption,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.semiBold,
                },
              ]}
              numberOfLines={1}
            >
              {zoom.toFixed(1)}x
            </Text>
          </View>

          <Pressable
            onPress={() => handleZoomStep(ZOOM_STEP)}
            disabled={isExporting || !imgSize || zoom >= AVATAR_CROP_MAX_ZOOM}
            style={({ pressed }) => [
              styles.zoomButton,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity:
                  isExporting || !imgSize || zoom >= AVATAR_CROP_MAX_ZOOM
                    ? 0.45
                    : pressed
                    ? 0.75
                    : 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
          >
            <Feather name="plus" size={18} color={colors.textPrimary} />
          </Pressable>
        </View>

        {errorMessage ? (
          <View
            style={[
              styles.errorBanner,
              { backgroundColor: colors.coralSoft, borderColor: colors.coral },
            ]}
          >
            <Feather name="alert-circle" size={15} color={colors.coral} />
            <Text style={[typography.caption, { color: colors.coral, flex: 1 }]}>
              {errorMessage}
            </Text>
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

export function AvatarCropModal({
  visible,
  imageUri,
  initialWidth,
  initialHeight,
  onCancel,
  onComplete,
}: AvatarCropModalProps) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onCancel}
    >
      {visible && imageUri ? (
        <AvatarCropContent
          key={imageUri}
          imageUri={imageUri}
          initialWidth={initialWidth}
          initialHeight={initialHeight}
          onCancel={onCancel}
          onComplete={onComplete}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  headerTouchTarget: {
    minHeight: 48,
    minWidth: 72,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  doneTouchAlign: {
    alignItems: 'flex-end',
  },
  headerTitle: {
    textAlign: 'center',
  },
  donePill: {
    height: 36,
    minWidth: 68,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 24,
  },
  instructionsText: {
    textAlign: 'center',
  },
  viewportBox: {
    width: VIEWPORT,
    height: VIEWPORT,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
  },
  overlayLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  zoomButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomReadoutPill: {
    minWidth: 64,
    height: 36,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    maxWidth: VIEWPORT,
  },
});
