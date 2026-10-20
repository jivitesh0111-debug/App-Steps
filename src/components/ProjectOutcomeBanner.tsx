import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Animated,
  TouchableOpacity,
} from 'react-native';
import { theme } from '../theme';
import { ProjectCategory, ProjectStatus } from '../types';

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
  icon: string;
  badge: string;
  title: string;
  subtitle: string;
  accentColor: string;
  accentBg: string;
}

const CELEBRATION_CONFIGS: Record<ProjectCategory, CelebrationConfig> = {
  software: {
    icon: '🚀',
    badge: 'SHIPPED & DEPLOYED',
    title: 'Code Shipped to Production!',
    subtitle: 'You turned logic into reality through relentless daily commits.',
    accentColor: '#0284c7',
    accentBg: '#f0f9ff',
  },
  open_source: {
    icon: '🌟',
    badge: 'PUBLIC IMPACT',
    title: 'Contribution Completed!',
    subtitle: 'You built in the open and added value to the broader software ecosystem.',
    accentColor: '#10b981',
    accentBg: '#f0fdf4',
  },
  learning: {
    icon: '🎓',
    badge: 'KNOWLEDGE UNLOCKED',
    title: 'Concept Mastered!',
    subtitle: 'You embraced the struggle, leveled up your mind, and closed the knowledge gap.',
    accentColor: '#8b5cf6',
    accentBg: '#f5f3ff',
  },
  design: {
    icon: '🎨',
    badge: 'MASTERPIECE CRAFTED',
    title: 'Visual Craft Refined!',
    subtitle: 'Every visual hierarchy, color palette, and interaction was shaped with care.',
    accentColor: '#ec4899',
    accentBg: '#fdf2f8',
  },
  other: {
    icon: '🏆',
    badge: 'CHALLENGE FINISHED',
    title: 'Challenge Crushed!',
    subtitle: 'You defined your own discipline, showed up daily, and saw it through to the end.',
    accentColor: '#f59e0b',
    accentBg: '#fffbeb',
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
  shape: string;
  color: string;
  size: number;
  delay: number;
  duration: number;
  distance: number;
}

const STATIC_PARTICLES: ParticleConfig[] = [
  { id: 0, x: 10, shape: '✨', color: '#f59e0b', size: 14, delay: 0, duration: 1800, distance: -75 },
  { id: 1, x: 22, shape: '🎉', color: '#0284c7', size: 16, delay: 100, duration: 2000, distance: -85 },
  { id: 2, x: 35, shape: '⭐', color: '#10b981', size: 12, delay: 200, duration: 1700, distance: -70 },
  { id: 3, x: 48, shape: '🚀', color: '#8b5cf6', size: 15, delay: 80, duration: 2200, distance: -90 },
  { id: 4, x: 60, shape: '🎊', color: '#ec4899', size: 14, delay: 150, duration: 1900, distance: -80 },
  { id: 5, x: 72, shape: '🌟', color: '#f59e0b', size: 13, delay: 250, duration: 1800, distance: -75 },
  { id: 6, x: 85, shape: '💥', color: '#0284c7', size: 16, delay: 120, duration: 2100, distance: -85 },
  { id: 7, x: 16, shape: '🌟', color: '#10b981', size: 12, delay: 300, duration: 1900, distance: -80 },
  { id: 8, x: 28, shape: '✨', color: '#8b5cf6', size: 14, delay: 180, duration: 1750, distance: -70 },
  { id: 9, x: 42, shape: '🎉', color: '#f59e0b', size: 15, delay: 220, duration: 2050, distance: -85 },
  { id: 10, x: 55, shape: '⭐', color: '#ec4899', size: 13, delay: 70, duration: 1850, distance: -75 },
  { id: 11, x: 67, shape: '🚀', color: '#0284c7', size: 15, delay: 270, duration: 2150, distance: -90 },
  { id: 12, x: 80, shape: '🎊', color: '#10b981', size: 14, delay: 140, duration: 1800, distance: -75 },
  { id: 13, x: 92, shape: '✨', color: '#8b5cf6', size: 12, delay: 320, duration: 1950, distance: -80 },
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
    <Animated.Text
      style={[
        styles.particle,
        {
          left: `${config.x}%`,
          fontSize: config.size,
          color: config.color,
          transform: [{ translateY: yAnim }],
          opacity: opacityAnim,
        },
      ]}
    >
      {config.shape}
    </Animated.Text>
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
  const isCompleted = status === 'completed';
  const isFailedOrExpired = !isCompleted && isExpired;

  if (isCompleted) {
    const config = CELEBRATION_CONFIGS[category] || CELEBRATION_CONFIGS.other;
    const title =
      category === 'other' && displayCategory && displayCategory !== 'Other'
        ? `${displayCategory} Completed!`
        : config.title;

    return (
      <View style={[styles.celebrationCard, { backgroundColor: config.accentBg }]}>
        {/* Confetti floating particles layer */}
        <View style={styles.particlesContainer} pointerEvents="none">
          {STATIC_PARTICLES.map((p) => (
            <FloatingParticle key={p.id} config={p} active={isCompleted} />
          ))}
        </View>

        <View style={styles.celebrationContent}>
          <View style={[styles.badgePill, { backgroundColor: config.accentColor }]}>
            <Text style={styles.badgePillText}>{config.badge}</Text>
          </View>

          <View style={styles.titleRow}>
            <Text style={styles.celebrationEmoji}>{config.icon}</Text>
            <Text style={[styles.celebrationTitle, { color: config.accentColor }]}>
              {title}
            </Text>
          </View>

          <Text style={styles.celebrationSubtitle}>{config.subtitle}</Text>

          {/* Completion Summary Stats */}
          {summary && summary.duration_days ? (
            <View style={styles.statsSummaryBox}>
              <View style={styles.statChip}>
                <Text style={styles.statChipEmoji}>📅</Text>
                <View>
                  <Text style={styles.statChipLabel}>DAYS LOGGED</Text>
                  <Text style={styles.statChipValue}>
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
                  <Text style={styles.statChipEmoji}>🎯</Text>
                  <View>
                    <Text style={styles.statChipLabel}>MILESTONES</Text>
                    <Text style={styles.statChipValue}>
                      {summary.milestones_completed ?? 0} of {summary.total_milestones} completed
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  if (isFailedOrExpired) {
    const quote = EMPATHETIC_QUOTES[category] || EMPATHETIC_QUOTES.other;

    return (
      <View style={styles.expiredCard}>
        <View style={styles.expiredHeaderRow}>
          <Text style={styles.expiredIcon}>⏳</Text>
          <View style={styles.expiredHeaderTextWrap}>
            <Text style={styles.expiredTitle}>Challenge Window Concluded</Text>
            <Text style={styles.expiredSub}>Time expired for this challenge window.</Text>
          </View>
        </View>

        <View style={styles.quoteBox}>
          <Text style={styles.quoteText}>&ldquo;{quote}&rdquo;</Text>
        </View>

        {onNewChallengePress ? (
          <TouchableOpacity
            style={styles.newChallengeBtn}
            onPress={onNewChallengePress}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Start Your Next Challenge"
          >
            <Text style={styles.newChallengeBtnText}>Start Your Next Challenge →</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  celebrationCard: {
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    borderWidth: 1.5,
    borderColor: '#e2e8f0',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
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
  celebrationContent: {
    zIndex: 1,
  },
  badgePill: {
    alignSelf: 'flex-start',
    paddingHorizontal: theme.spacing.sm + 2,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
    marginBottom: theme.spacing.xs,
  },
  badgePillText: {
    color: '#ffffff',
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.extraBold,
    letterSpacing: 0.5,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
    gap: theme.spacing.xs + 2,
  },
  celebrationEmoji: {
    fontSize: 26,
  },
  celebrationTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.extraBold,
    flex: 1,
  },
  celebrationSubtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    lineHeight: 20,
    opacity: 0.85,
  },
  statsSummaryBox: {
    marginTop: theme.spacing.md,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.sm + 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: theme.spacing.xs + 2,
  },
  statChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  statChipEmoji: {
    fontSize: 18,
  },
  statChipLabel: {
    fontSize: 9,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.textMuted,
    letterSpacing: 0.5,
  },
  statChipValue: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  expiredCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
  },
  expiredHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  expiredIcon: {
    fontSize: 24,
  },
  expiredHeaderTextWrap: {
    flex: 1,
  },
  expiredTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  expiredSub: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    marginTop: 2,
  },
  quoteBox: {
    backgroundColor: theme.colors.surfaceMuted,
    borderLeftWidth: 3,
    borderLeftColor: theme.colors.secondary,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    marginVertical: theme.spacing.xs,
  },
  quoteText: {
    fontSize: theme.fontSize.sm,
    fontStyle: 'italic',
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  newChallengeBtn: {
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.lg,
    paddingVertical: theme.spacing.sm + 2,
    paddingHorizontal: theme.spacing.md,
    alignItems: 'center',
    marginTop: theme.spacing.sm,
  },
  newChallengeBtnText: {
    color: '#ffffff',
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
  },
});
