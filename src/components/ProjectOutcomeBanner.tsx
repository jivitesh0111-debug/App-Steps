import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Animated,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import Svg, { Path, Circle } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';
import { ProjectCategory, ProjectStatus } from '../types';
import { AppButton } from './ui/AppButton';

export interface ProjectOutcomeBannerProps {
  status: ProjectStatus;
  category: ProjectCategory;
  displayCategory: string;
  isExpired: boolean;
  onNewChallengePress?: () => void;
  summary?: {
    days_logged?: number;
    duration_days?: number;
    milestones_completed?: number;
    total_milestones?: number;
  } | null;
}

interface CelebrationConfig {
  featherIcon: keyof typeof Feather.glyphMap;
  badge: string;
  title: string;
  subtitle: string;
}

const CELEBRATION_CONFIGS: Record<ProjectCategory, CelebrationConfig> = {
  software: {
    featherIcon: 'code',
    badge: 'SHIPPED & DEPLOYED',
    title: 'Code Shipped to Production!',
    subtitle: 'You turned logic into reality through relentless daily commits.',
  },
  open_source: {
    featherIcon: 'git-pull-request',
    badge: 'PUBLIC IMPACT',
    title: 'Contribution Completed!',
    subtitle: 'You built in the open and added value to the broader software ecosystem.',
  },
  learning: {
    featherIcon: 'book-open',
    badge: 'KNOWLEDGE UNLOCKED',
    title: 'Concept Mastered!',
    subtitle: 'You embraced the struggle, leveled up your mind, and closed the knowledge gap.',
  },
  design: {
    featherIcon: 'layout',
    badge: 'MASTERPIECE CRAFTED',
    title: 'Visual Craft Refined!',
    subtitle: 'Every visual hierarchy, color palette, and interaction was shaped with care.',
  },
  other: {
    featherIcon: 'award',
    badge: 'CHALLENGE FINISHED',
    title: 'Challenge Crushed!',
    subtitle: 'You defined your own discipline, showed up daily, and saw it through to the end.',
  },
};

const EMPATHETIC_QUOTES: Record<ProjectCategory, string> = {
  software:
    'Every difficult sprint yields invaluable architecture insights. Your next release starts with the foundation built here.',
  open_source:
    'Open source is a long game. The momentum, research, and commits you started have paved the way for your next release.',
  learning:
    'Knowledge is never lost. The concepts you studied during this challenge will empower your next breakthrough.',
  design:
    'Design is an iterative journey. Every concept and layout brings you closer to your signature style.',
  other:
    'Showing up and building discipline is a victory in itself. Every attempt strengthens your consistency muscle.',
};

interface ParticleConfig {
  id: number;
  x: number;
  color: string;
  size: number;
  delay: number;
  duration: number;
  distance: number;
}

const STATIC_PARTICLES: ParticleConfig[] = [
  { id: 0, x: 10, color: '#C6F36B', size: 6, delay: 0, duration: 1800, distance: -65 },
  { id: 1, x: 22, color: '#82B8FF', size: 8, delay: 100, duration: 2000, distance: -75 },
  { id: 2, x: 35, color: '#C5A5FF', size: 5, delay: 200, duration: 1700, distance: -60 },
  { id: 3, x: 48, color: '#FF805D', size: 7, delay: 80, duration: 2200, distance: -80 },
  { id: 4, x: 60, color: '#C6F36B', size: 6, delay: 150, duration: 1900, distance: -70 },
  { id: 5, x: 72, color: '#82B8FF', size: 7, delay: 250, duration: 1800, distance: -65 },
  { id: 6, x: 85, color: '#C5A5FF', size: 8, delay: 120, duration: 2100, distance: -75 },
  { id: 7, x: 16, color: '#C6F36B', size: 5, delay: 300, duration: 1900, distance: -70 },
  { id: 8, x: 28, color: '#FF805D', size: 7, delay: 180, duration: 1750, distance: -60 },
  { id: 9, x: 42, color: '#82B8FF', size: 6, delay: 220, duration: 2050, distance: -75 },
  { id: 10, x: 55, color: '#C5A5FF', size: 5, delay: 70, duration: 1850, distance: -65 },
  { id: 11, x: 67, color: '#C6F36B', size: 7, delay: 270, duration: 2150, distance: -80 },
  { id: 12, x: 80, color: '#FF805D', size: 6, delay: 140, duration: 1800, distance: -65 },
  { id: 13, x: 92, color: '#82B8FF', size: 5, delay: 320, duration: 1950, distance: -70 },
];

function FloatingParticle({
  config,
  active,
}: {
  config: ParticleConfig;
  active: boolean;
}) {
  const [yAnim] = useState(() => new Animated.Value(0));
  const [opacityAnim] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (!active) return;

    yAnim.setValue(0);
    opacityAnim.setValue(1);

    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(config.delay),
        Animated.parallel([
          Animated.timing(yAnim, {
            toValue: config.distance,
            duration: config.duration,
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.delay(config.duration * 0.4),
            Animated.timing(opacityAnim, {
              toValue: 0,
              duration: config.duration * 0.6,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ])
    );

    loop.start();

    return () => {
      loop.stop();
    };
  }, [active, config, opacityAnim, yAnim]);

  return (
    <Animated.View
      style={[
        styles.particle,
        {
          left: `${config.x}%`,
          width: config.size,
          height: config.size,
          borderRadius: config.size / 2,
          backgroundColor: config.color,
          transform: [{ translateY: yAnim }],
          opacity: opacityAnim,
        },
      ]}
    />
  );
}

function HourglassArcIllustration({ color = '#FF805D' }: { color?: string }) {
  return (
    <Svg width={32} height={32} viewBox="0 0 32 32" fill="none">
      <Path d="M7 6h18M7 26h18" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
      <Path
        d="M9 7.5L14.5 14.5c.8 1 1 1 1 1.5s-.2.5-1 1.5L9 24.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M23 7.5L17.5 14.5c-.8 1-1 1-1 1.5s.2.5 1 1.5L23 24.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d="M12 11h8" stroke={color} strokeWidth={1.5} strokeLinecap="round" strokeDasharray="2 3" opacity={0.65} />
      <Circle cx="16" cy="16" r="1.5" fill={color} />
      <Path d="M12 23c1.5-1.5 6.5-1.5 8 0" fill={color} opacity={0.85} />
    </Svg>
  );
}

function CheckmarkShieldIllustration({
  shieldColor = '#C6F36B',
  accentColor = '#FF805D',
}: {
  shieldColor?: string;
  accentColor?: string;
}) {
  return (
    <Svg width={32} height={32} viewBox="0 0 32 32" fill="none">
      <Path
        d="M16 4.5L7.5 8.5v7.5c0 5.5 3.8 10.5 8.5 11.8 4.7-1.3 8.5-6.3 8.5-11.8V8.5L16 4.5z"
        stroke={shieldColor}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M11.5 16l3.2 3.2 6.5-6.8"
        stroke={shieldColor}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx="24.5" cy="7" r="2.2" fill={accentColor} />
    </Svg>
  );
}

export function ProjectOutcomeBanner({
  status,
  category,
  displayCategory,
  isExpired,
  onNewChallengePress,
  summary,
}: ProjectOutcomeBannerProps) {
  const { colors, typography } = useTheme();

  const isCompleted = status === 'completed';
  const isFailedOrExpired = status === 'abandoned' || isExpired;

  if (isCompleted) {
    const config = CELEBRATION_CONFIGS[category] || CELEBRATION_CONFIGS.other;
    const title = config.title;

    return (
      <View
        style={[
          styles.cardContainer,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {/* Subtle decorative particles layer */}
        <View style={styles.particlesContainer} pointerEvents="none">
          {STATIC_PARTICLES.map((p) => (
            <FloatingParticle key={p.id} config={p} active={isCompleted} />
          ))}
        </View>

        <View style={styles.cardContent}>
          {/* Header Row */}
          <View style={styles.completedHeaderRow}>
            <View style={[styles.completedIconSquircle, { backgroundColor: colors.limeSoft }]}>
              <CheckmarkShieldIllustration shieldColor={colors.lime} accentColor={colors.coral} />
            </View>

            <View style={styles.completedHeaderTextGroup}>
              <View style={[styles.badgePill, { backgroundColor: colors.limeSoft }]}>
                <Text
                  style={[
                    styles.badgePillText,
                    {
                      color: colors.lime,
                      fontFamily: typography.fontFamilies.bold,
                    },
                  ]}
                >
                  {config.badge}
                </Text>
              </View>

              <Text
                style={[
                  styles.completedTitle,
                  {
                    color: colors.textPrimary,
                    fontFamily: typography.fontFamilies.bold,
                  },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                {title}
              </Text>
            </View>
          </View>

          <Text
            style={[
              styles.completedSubtitle,
              {
                color: colors.textSecondary,
                fontFamily: typography.fontFamilies.regular,
              },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            {config.subtitle}
          </Text>

          {/* Completion Summary Stats */}
          {summary && summary.duration_days ? (
            <View
              style={[
                styles.statsSummaryBox,
                {
                  backgroundColor: colors.surfaceTint,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.statChip}>
                <Feather name="calendar" size={15} color={colors.blue} />
                <View style={styles.statChipContent}>
                  <Text
                    style={[
                      styles.statChipLabel,
                      {
                        color: colors.textTertiary,
                        fontFamily: typography.fontFamilies.bold,
                      },
                    ]}
                  >
                    DAYS LOGGED
                  </Text>
                  <Text
                    style={[
                      styles.statChipValue,
                      {
                        color: colors.textPrimary,
                        fontFamily: typography.fontFamilies.semiBold,
                      },
                    ]}
                  >
                    {summary.days_logged ?? 0} of {summary.duration_days} days (
                    {Math.min(
                      100,
                      Math.round(((summary.days_logged ?? 0) / summary.duration_days) * 100)
                    )}
                    %)
                  </Text>
                </View>
              </View>

              {summary.total_milestones !== undefined && summary.total_milestones > 0 ? (
                <View style={styles.statChip}>
                  <Feather name="check-circle" size={15} color={colors.lime} />
                  <View style={styles.statChipContent}>
                    <Text
                      style={[
                        styles.statChipLabel,
                        {
                          color: colors.textTertiary,
                          fontFamily: typography.fontFamilies.bold,
                        },
                      ]}
                    >
                      MILESTONES
                    </Text>
                    <Text
                      style={[
                        styles.statChipValue,
                        {
                          color: colors.textPrimary,
                          fontFamily: typography.fontFamilies.semiBold,
                        },
                      ]}
                    >
                      {summary.milestones_completed ?? 0} of {summary.total_milestones} completed
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {onNewChallengePress ? (
            <AppButton
              title="Start Your Next Challenge"
              variant="primary"
              size="md"
              onPress={onNewChallengePress}
              leftIcon={<Feather name="plus-circle" size={16} color="#242424" />}
              style={styles.ctaButton}
            />
          ) : null}
        </View>
      </View>
    );
  }

  if (isFailedOrExpired) {
    const quote = EMPATHETIC_QUOTES[category] || EMPATHETIC_QUOTES.other;

    return (
      <View
        style={[
          styles.cardContainer,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        <View style={styles.cardContent}>
          {/* Header Row: 52x52dp soft Coral squircle + custom geometric hourglass SVG */}
          <View style={styles.expiredHeaderRow}>
            <View style={[styles.expiredIconSquircle, { backgroundColor: colors.coralSoft }]}>
              <HourglassArcIllustration color={colors.coral} />
            </View>

            <View style={styles.expiredHeaderTextWrap}>
              <Text
                style={[
                  styles.expiredTitle,
                  {
                    color: colors.textPrimary,
                    fontFamily: typography.fontFamilies.bold,
                  },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Challenge Window Concluded
              </Text>
              <Text
                style={[
                  styles.expiredSub,
                  {
                    color: colors.textSecondary,
                    fontFamily: typography.fontFamilies.regular,
                  },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                Time expired for this challenge window.
              </Text>
            </View>
          </View>

          {/* Quote / Reflection Block with 3dp Coral left accent bar */}
          <View
            style={[
              styles.quoteBox,
              {
                backgroundColor: colors.surfaceTint,
                borderLeftColor: colors.coral,
              },
            ]}
          >
            <Text
              style={[
                styles.quoteText,
                {
                  color: colors.textSecondary,
                  fontFamily: typography.fontFamilies.regular,
                },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              &ldquo;{quote}&rdquo;
            </Text>
          </View>

          {/* Primary Acid Lime CTA Button */}
          {onNewChallengePress ? (
            <AppButton
              title="Start Your Next Challenge"
              variant="primary"
              size="md"
              onPress={onNewChallengePress}
              leftIcon={<Feather name="plus-circle" size={16} color="#242424" />}
              style={styles.ctaButton}
            />
          ) : null}
        </View>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  cardContainer: {
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  particlesContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  particle: {
    position: 'absolute',
    bottom: 10,
  },
  cardContent: {
    zIndex: 1,
    gap: 12,
  },

  // Completed State Styles
  completedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  completedIconSquircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completedHeaderTextGroup: {
    flex: 1,
    gap: 4,
  },
  badgePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  badgePillText: {
    fontSize: 10,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  completedTitle: {
    fontSize: 17,
    lineHeight: 23,
  },
  completedSubtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  statsSummaryBox: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    gap: 10,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statChipContent: {
    flex: 1,
  },
  statChipLabel: {
    fontSize: 9,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  statChipValue: {
    fontSize: 12,
    marginTop: 1,
  },

  // Expired / Concluded State Styles
  expiredHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  expiredIconSquircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expiredHeaderTextWrap: {
    flex: 1,
  },
  expiredTitle: {
    fontSize: 16,
    lineHeight: 22,
  },
  expiredSub: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  quoteBox: {
    borderLeftWidth: 3,
    padding: 14,
    borderRadius: 12,
  },
  quoteText: {
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 19,
  },
  ctaButton: {
    marginTop: 4,
  },
});
