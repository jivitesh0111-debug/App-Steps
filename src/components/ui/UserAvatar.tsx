/**
 * src/components/ui/UserAvatar.tsx
 * Universal User Avatar component for App Steps:
 * - Renders <Image> when avatarUrl is a remote (http/https) or local (file://) URL,
 *   falling back gracefully to monogram on network error.
 * - Renders crisp flat-vector character illustration when avatarUrl is a built-in preset ('preset:<id>').
 * - 8 original high-craft character bust portraits (64x64 scalable viewBox):
 *     1. Pink Blob Builder (preset:lime_orbit)
 *     2. Blue Cap Coder (preset:coral_spark)
 *     3. Mint Visor Hacker (preset:blue_prism)
 *     4. Gold Shades Maker (preset:lilac_wave)
 *     5. Lilac Antenna Bot (preset:lime_grid)
 *     6. Coral Beanie Sprinter (preset:coral_peak)
 *     7. Cyan Hoodie Night-Owl (preset:blue_core)
 *     8. Lime Bunny Strategist (preset:lilac_ring)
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

// 1. Pink Blob Builder: Coral-pink rounded character, yellow backdrop, cobalt-blue jacket, side-swept tuft
export function PinkBlobBuilderSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect width="64" height="64" fill="#FFD166" />
      {/* Cobalt-blue jacket */}
      <Path
        d="M12 64 C12 50 20 46 32 46 C44 46 52 50 52 64 Z"
        fill="#1E40AF"
      />
      <Path
        d="M32 46 V58"
        stroke="#93C5FD"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Head / Blob */}
      <Path
        d="M32 17 C42 17 48 24 48 34 C48 44 42 47 32 47 C22 47 16 44 16 34 C16 24 22 17 32 17 Z"
        fill="#FF6584"
      />
      {/* Side-swept tuft */}
      <Path
        d="M26 18 C30 11 40 12 44 18 C41 18 36 21 34 25 C31 22 28 20 26 18 Z"
        fill="#E11D48"
      />
      {/* Cheeks */}
      <Circle cx="21" cy="36" r="2.5" fill="#FB7185" opacity={0.7} />
      <Circle cx="43" cy="36" r="2.5" fill="#FB7185" opacity={0.7} />
      {/* Expressive eyes */}
      <Circle cx="26" cy="32" r="2.8" fill="#1F2937" />
      <Circle cx="27" cy="31" r="0.9" fill="#FFFFFF" />
      <Circle cx="38" cy="32" r="2.8" fill="#1F2937" />
      <Circle cx="39" cy="31" r="0.9" fill="#FFFFFF" />
      {/* Smile */}
      <Path
        d="M29 37 Q32 40 35 37"
        stroke="#1F2937"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// 2. Blue Cap Coder: Electric-blue character, soft lilac backdrop, backward coral cap, studio headphones
export function BlueCapCoderSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect width="64" height="64" fill="#C5A5FF" />
      {/* Torso */}
      <Path
        d="M12 64 C12 51 21 47 32 47 C43 47 52 51 52 64 Z"
        fill="#0F172A"
      />
      {/* Head */}
      <Path
        d="M32 20 C41 20 46 25 46 34 C46 43 40 47 32 47 C24 47 18 43 18 34 C18 25 23 20 32 20 Z"
        fill="#3B82F6"
      />
      {/* Backward coral cap */}
      <Path
        d="M20 25 C20 16 44 16 44 25 Z"
        fill="#FF805D"
      />
      <Path
        d="M38 23 Q49 22 51 26 Q46 28 38 26 Z"
        fill="#E11D48"
      />
      <Rect x="20" y="24" width="24" height="3" fill="#E11D48" />
      {/* Studio headphones */}
      <Path
        d="M14 26 C14 13 50 13 50 26"
        stroke="#1E293B"
        strokeWidth="3"
      />
      <Rect x="12" y="27" width="5" height="12" rx="2.5" fill="#0F172A" />
      <Rect x="13.5" y="29" width="2" height="8" rx="1" fill="#C6F36B" />
      <Rect x="47" y="27" width="5" height="12" rx="2.5" fill="#0F172A" />
      <Rect x="48.5" y="29" width="2" height="8" rx="1" fill="#C6F36B" />
      {/* Focused eyes */}
      <Circle cx="26" cy="34" r="2.6" fill="#0F172A" />
      <Circle cx="27" cy="33" r="0.8" fill="#FFFFFF" />
      <Circle cx="38" cy="34" r="2.6" fill="#0F172A" />
      <Circle cx="39" cy="33" r="0.8" fill="#FFFFFF" />
      {/* Confident smile */}
      <Path
        d="M29 39 Q32 41 35 39"
        stroke="#0F172A"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// 3. Mint Visor Hacker: Mint-green character, deep navy backdrop, lime visor, crisp white glasses
export function MintVisorHackerSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect width="64" height="64" fill="#1E293B" />
      {/* High-collar stealth jacket */}
      <Path
        d="M12 64 C12 50 20 46 32 46 C44 46 52 50 52 64 Z"
        fill="#090D16"
      />
      <Path
        d="M26 46 L32 51 L38 46"
        stroke="#C6F36B"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Head */}
      <Path
        d="M32 18 C42 18 47 24 47 34 C47 44 42 47 32 47 C22 47 17 44 17 34 C17 24 22 18 32 18 Z"
        fill="#6EE7B7"
      />
      {/* Acid Lime Sun Visor */}
      <Polygon points="13,24 51,24 48,29 16,29" fill="#C6F36B" />
      <Path
        d="M13 25 C13 20 51 20 51 25"
        stroke="#A3E635"
        strokeWidth="2"
      />
      {/* Crisp White Cyber Glasses */}
      <Rect
        x="19"
        y="31"
        width="11"
        height="8"
        rx="2"
        fill="#090D16"
        stroke="#FFFFFF"
        strokeWidth="1.8"
      />
      <Rect
        x="34"
        y="31"
        width="11"
        height="8"
        rx="2"
        fill="#090D16"
        stroke="#FFFFFF"
        strokeWidth="1.8"
      />
      <Path d="M30 35 H34" stroke="#FFFFFF" strokeWidth="1.8" />
      {/* Cyan glance glow */}
      <Circle cx="25.5" cy="35" r="1.6" fill="#38BDF8" />
      <Circle cx="40.5" cy="35" r="1.6" fill="#38BDF8" />
      {/* Smirk */}
      <Path
        d="M30 42 H34"
        stroke="#065F46"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// 4. Gold Shades Maker: Sunny gold character, sky-blue backdrop, dark sunglasses, clean collar
export function GoldShadesMakerSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect width="64" height="64" fill="#82B8FF" />
      {/* Cobalt jacket & white shirt collar */}
      <Path
        d="M12 64 C12 50 21 46 32 46 C43 46 52 50 52 64 Z"
        fill="#1E3A8A"
      />
      <Polygon points="26,46 32,56 38,46" fill="#FFFFFF" />
      <Polygon points="31,52 32,60 33,52" fill="#F97316" />
      {/* Head */}
      <Path
        d="M32 17 C42 17 47 23 47 33 C47 43 41 47 32 47 C23 47 17 43 17 33 C17 23 22 17 32 17 Z"
        fill="#FBBF24"
      />
      {/* Dark sleek hair */}
      <Path
        d="M20 22 C23 15 39 14 44 20 C40 18 29 18 20 22 Z"
        fill="#78350F"
      />
      {/* Dark angular sunglasses */}
      <Polygon points="18,27 30,27 28,36 20,36" fill="#111827" />
      <Polygon points="34,27 46,27 44,36 36,36" fill="#111827" />
      <Path d="M30 29 H34" stroke="#111827" strokeWidth="2.5" />
      {/* White specular reflection on left lens */}
      <Polygon points="21,29 26,29 23,34 20,34" fill="#FFFFFF" opacity={0.35} />
      {/* Smirk */}
      <Path
        d="M29 41 Q33 43 36 40"
        stroke="#92400E"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// 5. Lilac Antenna Bot: Lavender robot, acid-lime backdrop, dual antennas, wide curious eyes
export function LilacAntennaBotSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect width="64" height="64" fill="#C6F36B" />
      {/* Indigo robot body */}
      <Path
        d="M14 64 C14 52 22 48 32 48 C42 48 50 52 50 64 Z"
        fill="#312E81"
      />
      <Circle cx="32" cy="56" r="3" fill="#F43F5E" />
      <Circle cx="32" cy="56" r="1.2" fill="#FFFFFF" />
      {/* Antennas */}
      <Path d="M24 20 V12" stroke="#4C1D95" strokeWidth="2" strokeLinecap="round" />
      <Circle cx="24" cy="11" r="3" fill="#FBBF24" />
      <Path d="M40 20 V12" stroke="#4C1D95" strokeWidth="2" strokeLinecap="round" />
      <Circle cx="40" cy="11" r="3" fill="#FBBF24" />
      {/* Robot Head */}
      <Rect x="16" y="20" width="32" height="26" rx="8" fill="#A78BFA" />
      <Rect x="19" y="23" width="26" height="20" rx="5" fill="#1E1B4B" />
      {/* Wide curious eyes */}
      <Circle cx="26" cy="31" r="4.5" fill="#38BDF8" />
      <Circle cx="26.5" cy="30.5" r="2.2" fill="#FFFFFF" />
      <Circle cx="38" cy="31" r="4.5" fill="#38BDF8" />
      <Circle cx="38.5" cy="30.5" r="2.2" fill="#FFFFFF" />
      {/* Sound grill mouth */}
      <Path
        d="M27 38 H37"
        stroke="#34D399"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="2 2"
      />
    </Svg>
  );
}

// 6. Coral Beanie Sprinter: Warm coral character, mint backdrop, knit beanie, subtle smile
export function CoralBeanieSprinterSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect width="64" height="64" fill="#6EE7B7" />
      {/* Track jacket with white racing stripes */}
      <Path
        d="M12 64 C12 50 21 46 32 46 C43 46 52 50 52 64 Z"
        fill="#0F172A"
      />
      <Path d="M24 47 L22 64" stroke="#FFFFFF" strokeWidth="2" />
      <Path d="M40 47 L42 64" stroke="#FFFFFF" strokeWidth="2" />
      {/* Head */}
      <Path
        d="M32 20 C42 20 46 25 46 34 C46 44 41 47 32 47 C23 47 18 44 18 34 C18 25 22 20 32 20 Z"
        fill="#FF805D"
      />
      {/* Knit Beanie */}
      <Path
        d="M20 24 C20 13 44 13 44 24 Z"
        fill="#312E81"
      />
      <Circle cx="32" cy="12" r="3.5" fill="#F43F5E" />
      <Rect x="17" y="21" width="30" height="6" rx="3" fill="#4338CA" />
      <Path
        d="M22 21 V27 M27 21 V27 M32 21 V27 M37 21 V27 M42 21 V27"
        stroke="#312E81"
        strokeWidth="1"
      />
      {/* Determined brows & eyes */}
      <Path d="M23 30 L29 31" stroke="#9A3412" strokeWidth="1.5" strokeLinecap="round" />
      <Circle cx="26" cy="34" r="2.5" fill="#1E293B" />
      <Circle cx="27" cy="33.2" r="0.8" fill="#FFFFFF" />
      <Path d="M41 30 L35 31" stroke="#9A3412" strokeWidth="1.5" strokeLinecap="round" />
      <Circle cx="38" cy="34" r="2.5" fill="#1E293B" />
      <Circle cx="39" cy="33.2" r="0.8" fill="#FFFFFF" />
      {/* Smile */}
      <Path
        d="M28 39 Q32 42 36 39"
        stroke="#9A3412"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// 7. Cyan Hoodie Night-Owl: Cyan-blue character, deep indigo backdrop, pulled-up hoodie, bright eyes
export function CyanHoodieNightOwlSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect width="64" height="64" fill="#312E81" />
      {/* Outer pulled-up hoodie */}
      <Path
        d="M32 13 C18 13 14 25 14 38 C14 51 20 64 32 64 C44 64 50 51 50 38 C50 25 46 13 32 13 Z"
        fill="#0F172A"
      />
      {/* Inner hood shadow */}
      <Path
        d="M32 17 C20 17 18 27 18 38 C18 47 23 52 32 52 C41 52 46 47 46 38 C46 27 44 17 32 17 Z"
        fill="#1E1B4B"
      />
      {/* Cyan Face */}
      <Path
        d="M32 21 C24 21 21 27 21 34 C21 42 25 45 32 45 C39 45 43 42 43 34 C43 27 40 21 32 21 Z"
        fill="#38BDF8"
      />
      {/* White drawstrings */}
      <Path d="M26 50 V58 M38 50 V58" stroke="#E2E8F0" strokeWidth="1.8" strokeLinecap="round" />
      <Circle cx="26" cy="59" r="1.2" fill="#E2E8F0" />
      <Circle cx="38" cy="59" r="1.2" fill="#E2E8F0" />
      {/* Bright wide nocturnal eyes */}
      <Circle cx="27" cy="33" r="3.2" fill="#0F172A" />
      <Circle cx="26.5" cy="32.5" r="1.4" fill="#6EE7B7" />
      <Circle cx="28" cy="32" r="0.7" fill="#FFFFFF" />
      <Circle cx="37" cy="33" r="3.2" fill="#0F172A" />
      <Circle cx="36.5" cy="32.5" r="1.4" fill="#6EE7B7" />
      <Circle cx="38" cy="32" r="0.7" fill="#FFFFFF" />
      {/* Small cute beak/mouth */}
      <Polygon points="32,36 30,38 34,38" fill="#F59E0B" />
    </Svg>
  );
}

// 8. Lime Bunny Strategist: Yellow-gold character, soft coral backdrop, tall bunny ears, focus glasses
export function LimeBunnyStrategistSvg({ size = 48 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Rect width="64" height="64" fill="#FCA5A5" />
      {/* Tall geometric bunny ears */}
      <Path
        d="M20 25 C17 16 19 6 23 6 C27 6 28 16 26 25 Z"
        fill="#FBBF24"
      />
      <Path
        d="M21 22 C19 15 20 9 23 9 C25 9 26 15 25 22 Z"
        fill="#F472B6"
      />
      <Path
        d="M44 25 C47 16 45 6 41 6 C37 6 36 16 38 25 Z"
        fill="#FBBF24"
      />
      <Path
        d="M43 22 C45 15 44 9 41 9 C39 9 38 15 39 22 Z"
        fill="#F472B6"
      />
      {/* Emerald strategist turtleneck */}
      <Path
        d="M12 64 C12 50 21 46 32 46 C43 46 52 50 52 64 Z"
        fill="#065F46"
      />
      <Rect x="25" y="45" width="14" height="5" rx="2" fill="#047857" />
      {/* Head */}
      <Path
        d="M32 20 C42 20 46 25 46 34 C46 44 41 47 32 47 C23 47 18 44 18 34 C18 25 22 20 32 20 Z"
        fill="#FBBF24"
      />
      {/* Circular focus glasses */}
      <Circle
        cx="26"
        cy="33"
        r="5"
        stroke="#1E293B"
        strokeWidth="1.8"
        fill="rgba(255,255,255,0.25)"
      />
      <Circle
        cx="38"
        cy="33"
        r="5"
        stroke="#1E293B"
        strokeWidth="1.8"
        fill="rgba(255,255,255,0.25)"
      />
      <Path d="M31 33 H33" stroke="#1E293B" strokeWidth="1.8" />
      {/* Focus eyes */}
      <Circle cx="26" cy="33" r="2.2" fill="#1E293B" />
      <Circle cx="27" cy="32" r="0.7" fill="#FFFFFF" />
      <Circle cx="38" cy="33" r="2.2" fill="#1E293B" />
      <Circle cx="39" cy="32" r="0.7" fill="#FFFFFF" />
      {/* Button nose & smile */}
      <Circle cx="32" cy="38" r="1.5" fill="#EF4444" />
      <Path
        d="M30 40 Q32 41.5 34 40"
        stroke="#78350F"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </Svg>
  );
}

// Backward-compatible named exports matching original suite
export function LimeOrbitSvg(props: { size?: number }) {
  return <PinkBlobBuilderSvg {...props} />;
}
export function CoralSparkSvg(props: { size?: number }) {
  return <BlueCapCoderSvg {...props} />;
}
export function BluePrismSvg(props: { size?: number }) {
  return <MintVisorHackerSvg {...props} />;
}
export function LilacWaveSvg(props: { size?: number }) {
  return <GoldShadesMakerSvg {...props} />;
}
export function LimeGridSvg(props: { size?: number }) {
  return <LilacAntennaBotSvg {...props} />;
}
export function CoralPeakSvg(props: { size?: number }) {
  return <CoralBeanieSprinterSvg {...props} />;
}
export function BlueCoreSvg(props: { size?: number }) {
  return <CyanHoodieNightOwlSvg {...props} />;
}
export function LilacRingSvg(props: { size?: number }) {
  return <LimeBunnyStrategistSvg {...props} />;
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
    case 'preset:pink_blob_builder':
      return <PinkBlobBuilderSvg size={size} />;
    case 'preset:coral_spark':
    case 'preset:blue_cap_coder':
      return <BlueCapCoderSvg size={size} />;
    case 'preset:blue_prism':
    case 'preset:mint_visor_hacker':
      return <MintVisorHackerSvg size={size} />;
    case 'preset:lilac_wave':
    case 'preset:gold_shades_maker':
      return <GoldShadesMakerSvg size={size} />;
    case 'preset:lime_grid':
    case 'preset:lilac_antenna_bot':
      return <LilacAntennaBotSvg size={size} />;
    case 'preset:coral_peak':
    case 'preset:coral_beanie_sprinter':
      return <CoralBeanieSprinterSvg size={size} />;
    case 'preset:blue_core':
    case 'preset:cyan_hoodie_night_owl':
      return <CyanHoodieNightOwlSvg size={size} />;
    case 'preset:lilac_ring':
    case 'preset:lime_bunny_strategist':
      return <LimeBunnyStrategistSvg size={size} />;
    default:
      return <PinkBlobBuilderSvg size={size} />;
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
            backgroundColor: meta?.backgroundColor || '#FFD166',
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
