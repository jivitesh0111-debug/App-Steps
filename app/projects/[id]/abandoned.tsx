/**
 * app/projects/[id]/abandoned.tsx
 * Post-Abandonment Screen for App Steps:
 * - Calm, intentional, zero-emoji reflection screen.
 * - colors.bg with 24dp horizontal padding.
 * - Smooth entrance fade + 12dp upward slide.
 * - 56x56dp soft Coral squircle (borderRadius: 18) with Feather archive vector icon in Coral (#FF805D).
 * - Bold H1 ("Challenge Archived") + project title and category pill.
 * - Clean 2x2 summary grid (Days Logged, Completion, Sprint Window, Status) in colors.surface.
 * - Grounded closing takeaway note without colored vertical bars.
 * - Primary Acid Lime CTA: "Start a New Challenge" -> /projects/new.
 * - Secondary CTA: "Back to Projects" -> /projects.
 * - Zero emojis anywhere.
 */

import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Animated,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import {
  getProjectById,
  getProjectLogs,
  parseProjectDescription,
} from '../../../src/features/projects';
import {
  calculateDaysLogged,
  calculateProgressPercentage,
  formatDisplayDate,
  calculateProjectEndDate,
} from '../../../src/lib/date-utils';
import { getFriendlyErrorMessage } from '../../../src/lib/rpc-errors';
import { AppButton, AppBadge, AppCard } from '../../../src/components/ui';
import { useTheme } from '../../../src/context/ThemeContext';
import { Project, DailyLog } from '../../../src/types';

export default function ProjectAbandonedScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, typography, isDark, reduceMotion } = useTheme();

  const [project, setProject] = useState<Project | null>(null);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Smooth entrance fade + 12dp upward slide
  const [fadeAnim] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  const [slideAnim] = useState(() => new Animated.Value(reduceMotion ? 0 : 12));

  useEffect(() => {
    let ignore = false;

    async function loadData() {
      if (!id) return;
      try {
        const [projRes, logsRes] = await Promise.all([
          getProjectById(id),
          getProjectLogs(id),
        ]);

        if (ignore) return;

        if (projRes.error || !projRes.project) {
          setErrorMessage(getFriendlyErrorMessage(projRes.error || 'Project not found.'));
        } else {
          setProject(projRes.project);
          setLogs(logsRes.logs ?? []);
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(getFriendlyErrorMessage(err));
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
        }
      }
    }

    loadData();

    return () => {
      ignore = true;
    };
  }, [id]);

  useEffect(() => {
    if (!isLoading && !reduceMotion) {
      Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 260,
          useNativeDriver: true,
        }),
        Animated.timing(slideAnim, {
          toValue: 0,
          duration: 260,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isLoading, reduceMotion, fadeAnim, slideAnim]);

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.textPrimary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!project) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <Feather name="alert-circle" size={36} color={colors.coral} style={{ marginBottom: 12 }} />
          <Text style={[styles.errorTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            Unable to Load Challenge
          </Text>
          <Text style={[styles.errorText, { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular }]}>
            {errorMessage || 'Project details could not be retrieved.'}
          </Text>
          <AppButton
            title="Back to Projects"
            variant="secondary"
            onPress={() => router.replace('/projects')}
          />
        </View>
      </SafeAreaView>
    );
  }

  const daysLogged = calculateDaysLogged(logs, project.start_date, project.duration_days);
  const progressPct = calculateProgressPercentage(daysLogged, project.duration_days);
  const parsedDesc = parseProjectDescription(project.category, project.description);
  const endDate = calculateProjectEndDate(project.start_date, project.duration_days);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header Bar */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.replace('/projects')}
          style={styles.headerBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to projects"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text
          style={[styles.headerTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          Archived Summary
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Animated.View
          style={[
            styles.animatedContainer,
            {
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          {/* 56x56dp Soft Coral Squircle + Custom Vector Emblem */}
          <View style={styles.heroSection}>
            <View style={[styles.coralSquircle, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}>
              <Feather name="archive" size={28} color={colors.coral} />
            </View>

            <Text
              style={[
                styles.h1Title,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Challenge Archived
            </Text>

            <Text
              style={[
                styles.projectName,
                { color: colors.textSecondary, fontFamily: typography.fontFamilies.semiBold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              {project.name}
            </Text>

            <View style={styles.pillRow}>
              <AppBadge
                label={`${parsedDesc.displayCategory.toUpperCase()} · ${project.duration_days}-DAY`}
                variant="neutral"
                size="sm"
              />
              <AppBadge
                label="PERMANENTLY CLOSED"
                variant="coral"
                size="sm"
              />
            </View>
          </View>

          {/* Clean 2x2 Summary Grid */}
          <View style={[styles.summaryCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text
              style={[
                styles.summaryCardTitle,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Preserved Challenge Record
            </Text>

            <View style={styles.statsGrid2x2}>
              {/* Cell 1: Days Logged */}
              <View style={[styles.statCell, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
                <Text style={[styles.statLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                  DAYS LOGGED
                </Text>
                <Text
                  style={[
                    styles.statValue,
                    { color: colors.textPrimary, fontFamily: typography.fontFamilies.extraBold },
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  {daysLogged} of {project.duration_days}
                </Text>
                <Text style={[styles.statSub, { color: colors.textSecondary }]}>
                  Recorded steps
                </Text>
              </View>

              {/* Cell 2: Completion Rate */}
              <View style={[styles.statCell, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
                <Text style={[styles.statLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                  COMPLETION
                </Text>
                <Text
                  style={[
                    styles.statValue,
                    { color: colors.coral, fontFamily: typography.fontFamilies.extraBold },
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  {progressPct}%
                </Text>
                <Text style={[styles.statSub, { color: colors.textSecondary }]}>
                  Window completed
                </Text>
              </View>

              {/* Cell 3: Sprint Window */}
              <View style={[styles.statCell, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
                <Text style={[styles.statLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                  SPRINT WINDOW
                </Text>
                <Text
                  style={[
                    styles.statValue,
                    { color: colors.textPrimary, fontFamily: typography.fontFamilies.extraBold },
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  {project.duration_days} Days
                </Text>
                <Text style={[styles.statSub, { color: colors.textSecondary }]}>
                  {formatDisplayDate(project.start_date)} – {formatDisplayDate(endDate)}
                </Text>
              </View>

              {/* Cell 4: Status */}
              <View style={[styles.statCell, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
                <Text style={[styles.statLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                  STATUS
                </Text>
                <Text
                  style={[
                    styles.statValue,
                    { color: colors.coral, fontFamily: typography.fontFamilies.extraBold },
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  Archived
                </Text>
                <Text style={[styles.statSub, { color: colors.textSecondary }]}>
                  Read-only history
                </Text>
              </View>
            </View>
          </View>

          {/* Grounded Closing Takeaway Note (No colored vertical bars) */}
          <AppCard variant="tinted" style={styles.takeawayCard}>
            <View style={styles.takeawayHeaderRow}>
              <Feather name="info" size={16} color={colors.coral} style={{ marginRight: 8 }} />
              <Text
                style={[
                  styles.takeawayTitle,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
                ]}
              >
                Reflection & Preservation
              </Text>
            </View>
            <Text
              style={[
                styles.takeawayText,
                { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Every attempt clarifies what works. Your logged progress remains preserved in read-only history. You can start a fresh challenge at any time with a clean slate.
            </Text>
          </AppCard>

          {/* Clean Actions */}
          <View style={styles.actionsContainer}>
            <AppButton
              title="Start a New Challenge"
              variant="primary"
              size="lg"
              leftIcon={<Feather name="plus-circle" size={16} color="#242424" />}
              onPress={() => router.replace('/projects/new')}
            />
            <AppButton
              title="Back to Projects"
              variant="secondary"
              size="md"
              onPress={() => router.replace('/projects')}
            />
          </View>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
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
  headerBackBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    lineHeight: 22,
    textAlign: 'center',
  },
  headerSpacer: {
    width: 48,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 48,
  },
  animatedContainer: {
    gap: 20,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  errorTitle: {
    fontSize: 18,
    lineHeight: 24,
    marginBottom: 6,
  },
  errorText: {
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 16,
  },
  heroSection: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  coralSquircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    marginBottom: 14,
  },
  h1Title: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
    textAlign: 'center',
    marginBottom: 6,
  },
  projectName: {
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 12,
  },
  pillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  summaryCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  summaryCardTitle: {
    fontSize: 17,
    lineHeight: 22,
    letterSpacing: -0.3,
  },
  statsGrid2x2: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  statCell: {
    width: '48%',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 4,
  },
  statLabel: {
    fontSize: 10,
    letterSpacing: 0.6,
  },
  statValue: {
    fontSize: 20,
    lineHeight: 26,
  },
  statSub: {
    fontSize: 11,
    lineHeight: 15,
  },
  takeawayCard: {
    padding: 16,
    borderRadius: 16,
    gap: 8,
  },
  takeawayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  takeawayTitle: {
    fontSize: 14,
    lineHeight: 19,
  },
  takeawayText: {
    fontSize: 13,
    lineHeight: 19,
  },
  actionsContainer: {
    gap: 12,
    marginTop: 6,
  },
});
