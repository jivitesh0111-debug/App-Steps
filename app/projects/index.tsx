/**
 * app/projects/index.tsx
 * Projects Tab screen for App Steps:
 * - Adheres to App Steps Design Rules (Sections 1, 4, 11, 15):
 *   - Horizontal header row: "Projects" (28/34 Bold) + 48x48dp Acid Lime squircle "+" button.
 *   - Filter pills: All, Active, Completed.
 *   - Project list cards featuring:
 *     - Compact 40x40dp Code Blue soft-tinted squircle icon (Feather folder).
 *     - Soft Code Blue category pill (SOFTWARE / APP, LEARNING, etc.).
 *     - Acid Lime "Active" status badge.
 *     - Soft Coral urgency / days-left countdown pill.
 *     - 6dp Acid Lime progress bar.
 *   - Pinned 4-Tab BottomNav (activeTab="projects").
 *   - Zero emojis, 3-mode theme via useTheme().
 */

import React, { useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useFocusEffect } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { listUserProjects, parseProjectDescription } from '../../src/features/projects';
import { supabase } from '../../src/lib/supabase';
import {
  calculateDaysLogged,
  calculateProgressPercentage,
  getProjectTodayDate,
  getChallengeDayInfo,
  formatDisplayDate,
} from '../../src/lib/date-utils';
import { useTheme } from '../../src/context/ThemeContext';
import {
  AppButton,
  AppCard,
  AppBadge,
  ThemedRefreshControl,
  FadeSlideIn,
  SmoothProgressBar,
} from '../../src/components/ui';
import { BottomNav, SkeletonCard } from '../../src/components';
import { Project, DailyLog } from '../../src/types';

interface ProjectListItem extends Project {
  daysLogged: number;
  progressPct: number;
  displayCategory: string;
  cleanDescription: string;
  dayInfo: ReturnType<typeof getChallengeDayInfo>;
}

type ProjectFilter = 'all' | 'active' | 'completed';

export default function ProjectsScreen() {
  const router = useRouter();
  const { colors, typography, isDark } = useTheme();

  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [filter, setFilter] = useState<ProjectFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const loadProjects = useCallback(async () => {
    try {
      const { projects: userProjects, error: projErr } = await listUserProjects();
      if (projErr || !userProjects) {
        setIsLoading(false);
        return;
      }

      const { data: logsData } = await supabase
        .from('daily_logs')
        .select('*')
        .order('work_date', { ascending: false });

      const allLogs = (logsData ?? []) as DailyLog[];

      const enriched: ProjectListItem[] = userProjects.map((proj) => {
        const projLogs = allLogs.filter((l) => l.project_id === proj.id);
        let todayDate: string;
        try {
          todayDate = new Intl.DateTimeFormat('en-CA', {
            timeZone: proj.timezone_name,
          }).format(new Date());
        } catch {
          todayDate = getProjectTodayDate(proj.timezone_name);
        }

        const daysLogged = calculateDaysLogged(projLogs, proj.start_date, proj.duration_days);
        const progressPct = calculateProgressPercentage(daysLogged, proj.duration_days);
        const dayInfo = getChallengeDayInfo(proj.start_date, todayDate, proj.duration_days);
        const parsed = parseProjectDescription(proj.category, proj.description);

        return {
          ...proj,
          daysLogged,
          progressPct,
          displayCategory: parsed.displayCategory,
          cleanDescription: parsed.cleanDescription,
          dayInfo,
        };
      });

      setProjects(enriched);
    } catch {
      // Keep existing state
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadProjects();
    }, [loadProjects])
  );

  const onRefresh = () => {
    setIsRefreshing(true);
    loadProjects();
  };

  const activeProjects = projects.filter((p) => p.status === 'active');
  const completedProjects = projects.filter((p) => p.status === 'completed');
  const otherProjects = projects.filter(
    (p) => p.status === 'paused' || p.status === 'abandoned'
  );

  const showActive = filter === 'all' || filter === 'active';
  const showCompleted = filter === 'all' || filter === 'completed';
  const showOther = filter === 'all';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header: Clean horizontal header row with compact 48x48dp Acid Lime + button */}
      <View style={styles.headerBar}>
        <Text
          style={[
            styles.headerTitle,
            {
              color: colors.textPrimary,
              fontFamily: typography.fontFamilies.bold,
            },
          ]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          Projects
        </Text>
        <Pressable
          onPress={() => router.push('/projects/new')}
          style={styles.headerAddBtn}
          accessibilityRole="button"
          accessibilityLabel="New Project"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="plus" size={24} color="#242424" />
        </Pressable>
      </View>

      {/* Filter Pills: All, Active, Completed */}
      <View style={styles.filterPillsRow}>
        {(['all', 'active', 'completed'] as const).map((tab) => {
          const isSelected = filter === tab;
          const label = tab === 'all' ? 'All' : tab === 'active' ? 'Active' : 'Completed';
          return (
            <Pressable
              key={tab}
              onPress={() => setFilter(tab)}
              style={[
                styles.filterPill,
                {
                  backgroundColor: isSelected ? colors.lime : colors.surface,
                  borderColor: isSelected ? colors.lime : colors.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`Filter: ${label}`}
              accessibilityState={{ selected: isSelected }}
            >
              <Text
                style={[
                  styles.filterPillText,
                  {
                    color: isSelected ? '#242424' : colors.textSecondary,
                    fontFamily: isSelected
                      ? typography.fontFamilies.semiBold
                      : typography.fontFamilies.medium,
                  },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <ThemedRefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
          />
        }
      >
        {isLoading && projects.length === 0 ? (
          <SkeletonCard count={2} />
        ) : projects.length === 0 ? (
          <AppCard style={styles.emptyCard}>
            <View
              style={[
                styles.emptyIconSquircle,
                {
                  backgroundColor: isDark ? '#152538' : '#E2EEFF',
                },
              ]}
            >
              <Feather name="folder" size={26} color={isDark ? '#82B8FF' : '#1E40AF'} />
            </View>
            <Text
              style={[
                styles.emptyTitle,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.bold,
                },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              No projects yet
            </Text>
            <Text
              style={[
                styles.emptySubtitle,
                {
                  color: colors.textSecondary,
                  fontFamily: typography.fontFamilies.regular,
                },
              ]}
              maxFontSizeMultiplier={1.2}
            >
              Start a 15-day or 30-day challenge project to track your daily progress and build momentum.
            </Text>
            <AppButton
              title="+ Start a Challenge Project"
              variant="primary"
              onPress={() => router.push('/projects/new')}
              style={styles.emptyCtaBtn}
            />
          </AppCard>
        ) : (
          <>
            {/* Active Challenges Section */}
            {showActive && (
              activeProjects.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <Text
                    style={[
                      styles.sectionHeading,
                      {
                        color: colors.textPrimary,
                        fontFamily: typography.fontFamilies.bold,
                      },
                    ]}
                    maxFontSizeMultiplier={1.2}
                  >
                    Active Challenges ({activeProjects.length})
                  </Text>

                  {activeProjects.map((project, index) => {
                    const daysRemaining = project.dayInfo.isCompleted
                      ? 0
                      : project.dayInfo.isUpcoming
                      ? project.duration_days
                      : Math.max(0, project.duration_days - project.dayInfo.dayNumber);

                    return (
                      <FadeSlideIn key={project.id} index={index}>
                        <AppCard
                          style={styles.projectCard}
                          onPress={() => router.push(`/projects/${project.id}`)}
                        >
                          <View style={styles.cardHeaderWithIcon}>
                            {/* 40x40dp Neutral surface squircle icon */}
                            <View
                              style={[
                                styles.projectIconSquircle,
                                {
                                  backgroundColor: colors.surfaceTint,
                                  borderWidth: 1,
                                  borderColor: colors.border,
                                },
                              ]}
                            >
                              <Feather name="folder" size={20} color={colors.textPrimary} />
                            </View>

                            <View style={styles.cardHeaderContent}>
                              <View style={styles.cardTopRow}>
                                <View
                                  style={[
                                    styles.categoryPill,
                                    {
                                      backgroundColor: colors.surfaceTint,
                                      borderWidth: 1,
                                      borderColor: colors.border,
                                    },
                                  ]}
                                >
                                  <Text style={[styles.categoryPillText, { color: colors.textSecondary }]}>
                                    {project.displayCategory.toUpperCase()} · {project.duration_days}-DAY
                                  </Text>
                                </View>
                                <AppBadge
                                  label="Active"
                                  variant="lime"
                                  size="sm"
                                  style={{ backgroundColor: colors.lime }}
                                  textStyle={{ color: colors.limeText, fontWeight: '700' }}
                                />
                              </View>

                              <Text
                                style={[
                                  styles.projectTitle,
                                  {
                                    color: colors.textPrimary,
                                    fontFamily: typography.fontFamilies.bold,
                                  },
                                ]}
                                numberOfLines={2}
                                maxFontSizeMultiplier={1.2}
                              >
                                {project.name}
                              </Text>
                            </View>
                          </View>

                          {project.cleanDescription ? (
                            <Text
                              style={[
                                styles.projectDesc,
                                { color: colors.textSecondary },
                              ]}
                              numberOfLines={2}
                            >
                              {project.cleanDescription}
                            </Text>
                          ) : null}

                          {/* Progress */}
                          <View style={styles.progressRow}>
                            <Text
                              style={[
                                styles.progressDays,
                                { color: colors.textSecondary },
                              ]}
                            >
                              {project.daysLogged} of {project.duration_days} days logged
                            </Text>
                            <View style={styles.progressRightGroup}>
                              {/* Soft Coral countdown pill */}
                              <View style={[styles.coralUrgencyPill, { backgroundColor: colors.coralSoft }]}>
                                <Feather name="clock" size={11} color={isDark ? colors.coral : '#C2410C'} />
                                <Text style={[styles.coralUrgencyText, { color: isDark ? colors.coral : '#C2410C' }]}>
                                  {project.dayInfo.isCompleted ? 'Ended' : `${daysRemaining}d left`}
                                </Text>
                              </View>
                              <Text
                                style={[
                                  styles.progressPct,
                                  {
                                    color: colors.textPrimary,
                                    fontFamily: typography.fontFamilies.bold,
                                  },
                                ]}
                              >
                                {project.progressPct}%
                              </Text>
                            </View>
                          </View>

                          <SmoothProgressBar
                            progressPct={project.progressPct}
                            height={6}
                            borderRadius={3}
                            style={styles.progressTrack}
                          />

                          <View style={styles.cardFooter}>
                            <Text style={[typography.caption, { color: colors.textSecondary }]}>
                              {project.dayInfo.isUpcoming
                                ? `Starts ${formatDisplayDate(project.start_date)}`
                                : project.dayInfo.isCompleted
                                ? 'Challenge window ended'
                                : `Day ${project.dayInfo.dayNumber} of ${project.duration_days}`}
                            </Text>
                            <Feather name="chevron-right" size={16} color={colors.textTertiary} />
                          </View>
                        </AppCard>
                      </FadeSlideIn>
                    );
                  })}
                </View>
              ) : filter === 'active' ? (
                <AppCard style={styles.emptyFilteredCard}>
                  <Text style={[styles.emptyFilteredText, { color: colors.textSecondary }]}>
                    No active challenges found.
                  </Text>
                  <AppButton
                    title="+ Start a Challenge Project"
                    variant="primary"
                    size="sm"
                    onPress={() => router.push('/projects/new')}
                    style={styles.emptyFilterBtn}
                  />
                </AppCard>
              ) : null
            )}

            {/* Completed Challenges Section */}
            {showCompleted && (
              completedProjects.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <Text
                    style={[
                      styles.sectionHeading,
                      {
                        color: colors.textPrimary,
                        fontFamily: typography.fontFamilies.bold,
                      },
                    ]}
                    maxFontSizeMultiplier={1.2}
                  >
                    Completed Challenges ({completedProjects.length})
                  </Text>

                  {completedProjects.map((project, index) => (
                    <FadeSlideIn key={project.id} index={index}>
                      <AppCard
                        style={styles.projectCard}
                        onPress={() => router.push(`/projects/${project.id}/summary`)}
                      >
                        <View style={styles.cardHeaderWithIcon}>
                          <View
                            style={[
                              styles.projectIconSquircle,
                              {
                                backgroundColor: colors.surfaceTint,
                                borderWidth: 1,
                                borderColor: colors.border,
                              },
                            ]}
                          >
                            <Feather name="folder" size={20} color={colors.textPrimary} />
                          </View>
                          <View style={styles.cardHeaderContent}>
                            <View style={styles.cardTopRow}>
                              <View
                                style={[
                                  styles.categoryPill,
                                  {
                                    backgroundColor: colors.surfaceTint,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                  },
                                ]}
                              >
                                <Text style={[styles.categoryPillText, { color: colors.textSecondary }]}>
                                  {project.displayCategory.toUpperCase()} · {project.duration_days}-DAY
                                </Text>
                              </View>
                              <AppBadge
                                label="Completed"
                                variant="neutral"
                                size="sm"
                              />
                            </View>

                            <Text
                              style={[
                                styles.projectTitle,
                                {
                                  color: colors.textPrimary,
                                  fontFamily: typography.fontFamilies.bold,
                                },
                              ]}
                              numberOfLines={2}
                              maxFontSizeMultiplier={1.2}
                            >
                              {project.name}
                            </Text>
                          </View>
                        </View>

                        <View style={styles.completedMetaRow}>
                          <Text style={[typography.bodyS, { color: colors.textSecondary }]}>
                            Finished: {project.daysLogged} of {project.duration_days} days logged
                          </Text>
                          <Feather name="chevron-right" size={16} color={colors.textTertiary} />
                        </View>
                      </AppCard>
                    </FadeSlideIn>
                  ))}
                </View>
              ) : filter === 'completed' ? (
                <AppCard style={styles.emptyFilteredCard}>
                  <Text style={[styles.emptyFilteredText, { color: colors.textSecondary }]}>
                    No completed challenges yet. Keep showing up every day!
                  </Text>
                </AppCard>
              ) : null
            )}

            {/* Other Projects Section (Paused/Abandoned) */}
            {showOther && otherProjects.length > 0 && (
              <View style={styles.sectionBlock}>
                <Text
                  style={[
                    styles.sectionHeading,
                    {
                      color: colors.textPrimary,
                      fontFamily: typography.fontFamilies.bold,
                    },
                  ]}
                  maxFontSizeMultiplier={1.2}
                >
                  Other Challenges ({otherProjects.length})
                </Text>

                {otherProjects.map((project, index) => (
                  <FadeSlideIn key={project.id} index={index}>
                    <AppCard
                      style={styles.projectCard}
                      onPress={() => router.push(`/projects/${project.id}`)}
                    >
                      <View style={styles.cardTopRow}>
                        <View
                          style={[
                            styles.categoryPill,
                            {
                              backgroundColor: colors.surfaceTint,
                              borderWidth: 1,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          <Text style={[styles.categoryPillText, { color: colors.textSecondary }]}>
                            {project.displayCategory.toUpperCase()}
                          </Text>
                        </View>
                        <AppBadge
                          label={project.status.toUpperCase()}
                          variant="neutral"
                          size="sm"
                        />
                      </View>
                      <Text
                        style={[
                          styles.projectTitle,
                          {
                            color: colors.textPrimary,
                            fontFamily: typography.fontFamilies.bold,
                          },
                        ]}
                        numberOfLines={1}
                      >
                        {project.name}
                      </Text>
                    </AppCard>
                  </FadeSlideIn>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {/* Pinned 4-Tab BottomNav */}
      <BottomNav activeTab="projects" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 14,
    paddingBottom: 6,
  },
  headerTitle: {
    fontSize: 28,
    lineHeight: 34,
    letterSpacing: -0.5,
  },
  headerAddBtn: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: '#C6F36B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 10,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterPillText: {
    fontSize: 13,
    lineHeight: 18,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 20,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeading: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  projectCard: {
    borderRadius: 18,
    padding: 16,
    gap: 10,
  },
  cardHeaderWithIcon: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  projectIconSquircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  cardHeaderContent: {
    flex: 1,
    gap: 4,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  categoryPill: {
    alignSelf: 'flex-start',
    flexShrink: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  categoryPillText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  projectTitle: {
    fontSize: 17,
    lineHeight: 23,
    letterSpacing: -0.3,
  },
  projectDesc: {
    fontSize: 13,
    lineHeight: 18,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  progressDays: {
    fontSize: 12,
    lineHeight: 16,
  },
  progressRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  coralUrgencyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  coralUrgencyText: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
  },
  progressPct: {
    fontSize: 12,
    lineHeight: 16,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: 6,
    borderRadius: 3,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  completedMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  emptyCard: {
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginTop: 12,
    gap: 10,
  },
  emptyIconSquircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 20,
    lineHeight: 26,
    textAlign: 'center',
  },
  emptySubtitle: {
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 300,
  },
  emptyCtaBtn: {
    marginTop: 8,
    width: '100%',
    height: 48,
    borderRadius: 14,
  },
  emptyFilteredCard: {
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  emptyFilteredText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  emptyFilterBtn: {
    height: 40,
    borderRadius: 12,
  },
});
