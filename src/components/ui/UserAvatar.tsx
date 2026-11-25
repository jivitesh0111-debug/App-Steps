/**
 * src/components/ui/UserAvatar.tsx
 * Universal User Avatar component for App Steps:
 * - Renders <Image> when avatarUrl is a remote (http/https) or local (file://) URL,
 *   falling back gracefully to monogram on network error.
 * - Renders crisp vector geometric SVG when avatarUrl is a built-in preset ('preset:<id>').
 * - Renders soft Lilac monogram squircle when avatarUrl is null, empty, or unresolvable.
 * - ZERO emojis anywhere.
 */

import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Image,
  StyleProp,
  ViewStyle,
} from 'react-native';
import Svg, { Rect, Circle, Path, Polygon } from 'react-native-svg';
import {
  getPresetAvatarMeta,
  isAvatarImageUri,
  isPresetAvatarId,
} from '../../lib/avatars';
import { useTheme } from '../../context/ThemeContext';

export interface UserAvatarProps {
  avatarUrl?: string | null;
  displayName?: string | null;
  size?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}

// 1. Lime Orbit: Concentric orbital rings with central planetary node
export function LimeOrbitSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="24" fill="#0D1606" />
      <Circle
        cx="24"
        cy="24"
        r="16"
        stroke="#C6F36B"
        strokeWidth="1.6"
        strokeDasharray="3 3"
        opacity={0.45}
      />
      <Circle cx="24" cy="24" r="11" stroke="#C6F36B" strokeWidth="2" />
      <Circle cx="24" cy="24" r="5" fill="#C6F36B" />
      <Circle cx="35" cy="24" r="2.4" fill="#C6F36B" />
      <Circle cx="17" cy="13" r="1.8" fill="#C6F36B" opacity={0.7} />
    </Svg>
  );
}

// 2. Coral Spark: Minimal 4-point faceted geometric star / spark
export function CoralSparkSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="24" fill="#170A06" />
      <Circle cx="24" cy="24" r="17" stroke="#FF805D" strokeWidth="1.2" opacity={0.25} />
      <Path
        d="M24 8L27.5 20.5L40 24L27.5 27.5L24 40L20.5 27.5L8 24L20.5 20.5L24 8Z"
        fill="#FF805D"
      />
      <Circle cx="24" cy="24" r="3.2" fill="#170A06" />
    </Svg>
  );
}

// 3. Blue Prism: Clean isometric geometric prism crystal
export function BluePrismSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="24" fill="#07111D" />
      <Polygon points="24,9 37,17 24,24 11,17" fill="#82B8FF" fillOpacity={0.9} />
      <Polygon points="11,17 24,24 24,39 11,32" fill="#82B8FF" fillOpacity={0.45} />
      <Polygon points="24,24 37,17 37,32 24,39" fill="#82B8FF" fillOpacity={0.7} />
    </Svg>
  );
}

// 4. Lilac Wave: Concentric geometric waveforms
export function LilacWaveSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="24" fill="#13091B" />
      <Path
        d="M10 24C14 16 18 16 22 24C26 32 30 32 34 24C36 20 38 20 40 24"
        stroke="#C5A5FF"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <Path
        d="M12 17C16 11 19 11 23 17C27 23 30 23 34 17"
        stroke="#C5A5FF"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity={0.5}
      />
      <Path
        d="M12 31C16 25 19 25 23 31C27 37 30 37 34 31"
        stroke="#C5A5FF"
        strokeWidth="1.8"
        strokeLinecap="round"
        opacity={0.5}
      />
    </Svg>
  );
}

// 5. Lime Grid: Minimal geometric matrix crosshair
export function LimeGridSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="24" fill="#0D1606" />
      <Circle cx="24" cy="24" r="16" stroke="#C6F36B" strokeWidth="1" opacity={0.3} />
      <Path
        d="M24 10V38M10 24H38"
        stroke="#C6F36B"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity={0.6}
      />
      <Rect x="18" y="18" width="12" height="12" rx="3" stroke="#C6F36B" strokeWidth="2" />
      <Circle cx="24" cy="24" r="2.5" fill="#C6F36B" />
    </Svg>
  );
}

// 6. Coral Peak: Minimalist twin angular peaks
export function CoralPeakSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="24" fill="#170A06" />
      <Path
        d="M11 35L21 17L28 29L32 23L38 35H11Z"
        fill="#FF805D"
        fillOpacity={0.85}
      />
      <Circle cx="33" cy="15" r="3" fill="#FF805D" />
    </Svg>
  );
}

// 7. Blue Core: Concentric geometric hex shield
export function BlueCoreSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="24" fill="#07111D" />
      <Polygon
        points="24,10 36,17 36,31 24,38 12,31 12,17"
        stroke="#82B8FF"
        strokeWidth="1.8"
        fill="#82B8FF"
        fillOpacity={0.15}
      />
      <Polygon
        points="24,16 31,20 31,28 24,32 17,28 17,20"
        fill="#82B8FF"
        fillOpacity={0.8}
      />
      <Circle cx="24" cy="24" r="2.8" fill="#07111D" />
    </Svg>
  );
}

// 8. Lilac Ring: Heavy orbital ring with focal satellite
export function LilacRingSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Rect width="48" height="48" rx="24" fill="#13091B" />
      <Circle cx="24" cy="24" r="14" stroke="#C5A5FF" strokeWidth="3.5" />
      <Circle cx="24" cy="10" r="4" fill="#C5A5FF" />
      <Circle cx="24" cy="24" r="4.5" fill="#C5A5FF" opacity={0.6} />
    </Svg>
  );
}

export function PresetAvatarSvg({
  id,
  size = 48,
}: {
  id: string;
  size?: number;
}) {
  switch (id) {
    case 'preset:lime_orbit':
      return <LimeOrbitSvg size={size} />;
    case 'preset:coral_spark':
      return <CoralSparkSvg size={size} />;
    case 'preset:blue_prism':
      return <BluePrismSvg size={size} />;
    case 'preset:lilac_wave':
      return <LilacWaveSvg size={size} />;
    case 'preset:lime_grid':
      return <LimeGridSvg size={size} />;
    case 'preset:coral_peak':
      return <CoralPeakSvg size={size} />;
    case 'preset:blue_core':
      return <BlueCoreSvg size={size} />;
    case 'preset:lilac_ring':
      return <LilacRingSvg size={size} />;
    default:
      return <LimeOrbitSvg size={size} />;
  }
}

export function UserAvatar({
  avatarUrl,
  displayName,
  size = 48,
  borderRadius,
  style,
  testID,
  accessibilityLabel,
}: UserAvatarProps) {
  const { colors, typography, isDark } = useTheme();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const imageFailed = Boolean(avatarUrl) && failedUrl === avatarUrl;

  // Determine effective radius: default to circle
  const effectiveRadius = borderRadius !== undefined ? borderRadius : size / 2;

  // 1. Check if avatarUrl is a known preset
  if (isPresetAvatarId(avatarUrl) && avatarUrl) {
    const meta = getPresetAvatarMeta(avatarUrl);
    return (
      <View
        testID={testID}
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel || `${displayName || 'User'} avatar`}
        style={[
          styles.container,
          {
            width: size,
            height: size,
            borderRadius: effectiveRadius,
            backgroundColor: meta?.backgroundColor || '#0D1606',
          },
          style,
        ]}
      >
        <PresetAvatarSvg id={avatarUrl} size={size} />
      </View>
    );
  }

  // 2. Check if avatarUrl is a remote or local image URI
  if (isAvatarImageUri(avatarUrl) && !imageFailed && avatarUrl) {
    return (
      <View
        testID={testID}
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel || `${displayName || 'User'} avatar`}
        style={[
          styles.container,
          {
            width: size,
            height: size,
            borderRadius: effectiveRadius,
            backgroundColor: colors.surfaceTint,
          },
          style,
        ]}
      >
        <Image
          source={{ uri: avatarUrl }}
          style={{
            width: size,
            height: size,
            borderRadius: effectiveRadius,
          }}
          resizeMode="cover"
          onError={() => setFailedUrl(avatarUrl)}
        />
      </View>
    );
  }

  // 3. Fallback: Soft Lilac Monogram Initial
  const initial = (
    displayName?.trim()?.charAt(0) || 'U'
  ).toUpperCase();

  const fontSize = Math.max(11, Math.round(size * 0.42));

  return (
    <View
      testID={testID}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel || `${displayName || 'User'} initial`}
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius: effectiveRadius,
          backgroundColor: colors.lilacSoft,
          borderColor: isDark ? 'rgba(197, 165, 255, 0.3)' : 'rgba(197, 165, 255, 0.4)',
          borderWidth: 1,
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.monogramText,
          {
            color: isDark ? colors.lilac : '#7C3AED',
            fontFamily: typography.fontFamilies.bold,
            fontSize,
          },
        ]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {initial}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  monogramText: {
    textAlign: 'center',
    includeFontPadding: false,
  },
});
