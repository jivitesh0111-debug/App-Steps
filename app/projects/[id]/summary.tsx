/**
 * app/projects/[id]/summary.tsx
 * Sprint Completion Summary Screen for App Steps:
 * - Adheres strictly to App Steps Design Rules:
 *   - Themed canvas: colors.bg (#000000 Pure-Black Dark / #F5F5F0 Light).
 *   - 24dp horizontal padding, clean open celebratory layout.
 *   - 56x56dp soft Acid Lime/Coral geometric badge with Feather icon.
 *   - H1 completion title and clean metadata subtitle.
 *   - Clean 2x2 stats grid (Days Logged, Completion Rate, Longest Streak, Sprint Length)
 *     with Acid Lime (#C6F36B) and Coral (#FF805D) highlights.
 *   - Clean achievements section with zero emojis.
 *   - Primary CTA in Acid Lime ("Back to Projects").
 *   - Zero emojis anywhere — crisp Feather vector icons only.
 */

import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  ActivityIndicator,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../../src/features/auth';
import {
  getProjectById,
  getProjectLogs,
  parseProjectDescription,
} from '../../../src/features/projects';
import { listMilestones } from '../../../src/features/milestones';
import {
  calculateDaysLogged,
  calculateProgressPercentage,
  formatDisplayDate,
  calculateStreaks,
  getProjectTodayDate,
  calculateProjectEndDate,
} from '../../../src/lib/date-utils';
import { supabase } from '../../../src/lib/supabase';
import { getFriendlyErrorMessage } from '../../../src/lib/rpc-errors';
import { AppButton, AppCard, AppBadge, ThemedRefreshControl, ConfettiCelebration } from '../../../src/components/ui';
import { ProjectOutcomeBanner } from '../../../src/components/ProjectOutcomeBanner';
import { useTheme } from '../../../src/context/ThemeContext';
import { Project, DailyLog, Milestone, UserAchievement, AchievementKey } from '../../../src/types';

interface AchievementDefinition {
  key: AchievementKey;
  iconName: keyof typeof Feather.glyphMap;
  title: string;
  description: string;
}

const STATIC_ACHIEVEMENTS: AchievementDefinition[] = [
  {
    key: 'first_project_completed',
    iconName: 'award',
    title: 'First Project Completed',
    description: 'Finished and delivered your structured challenge.',
  },
  {
    key: 'first_log',
    iconName: 'file-text',
    title: 'First Meaningful Log',
    description: 'Submitted your first daily log with meaningful progress.',
  },
  {
    key: 'first_milestone',
    iconName: 'target',
    title: 'First Milestone',
    description: 'Completed your first key project checkpoint.',
  },
  {
    key: 'seven_days_logged',
    iconName: 'zap',
    title: 'Seven Days Logged',
    description: 'Built 7 distinct days of momentum.',
  },
];

export default function ProjectSummaryScreen() {
  const router = useRouter();
  const { id, celebrate } = useLocalSearchParams<{ id: string; celebrate?: string }>();
  const { user } = useAuth();
  const { colors, typography, isDark } = useTheme();

  const [project, setProject] = useState<Project | null>(null);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [userAchievements, setUserAchievements] = useState<UserAchievement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isConfettiActive, setIsConfettiActive] = useState(celebrate === '1');

  const fetchData = async () => {
    if (!id) return;
    setErrorMessage(null);

    try {
      const [projRes, logsRes, milesRes] = await Promise.all([
        getProjectById(id),
        getProjectLogs(id),
        listMilestones(id),
      ]);

      if (projRes.error || !projRes.project) {
        setErrorMessage(getFriendlyErrorMessage(projRes.error || 'Project not found.'));
        setIsLoading(false);
        setIsRefreshing(false);
        return;
      }

      setProject(projRes.project);
      setLogs(logsRes.logs ?? []);
      setMilestones(milesRes.milestones ?? []);

      // Fetch user achievements
      if (user?.id) {
        const { data: achData } = await supabase
          .from('user_achievements')
          .select('*')
          .eq('user_id', user.id);
        setUserAchievements((achData ?? []) as UserAchievement[]);
      }
    } catch (err) {
      setErrorMessage(getFriendlyErrorMessage(err));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!id) return;
      try {
        const [projRes, logsRes, milesRes] = await Promise.all([
          getProjectById(id),
          getProjectLogs(id),
          listMilestones(id),
        ]);
        if (ignore) return;

        if (projRes.error || !projRes.project) {
          setErrorMessage(getFriendlyErrorMessage(projRes.error || 'Project not found.'));
          setIsLoading(false);
          setIsRefreshing(false);
          return;
        }

        setProject(projRes.project);
        setLogs(logsRes.logs ?? []);
        setMilestones(milesRes.milestones ?? []);

        if (user?.id) {
          const { data: achData } = await supabase
            .from('user_achievements')
            .select('*')
            .eq('user_id', user.id);
          if (!ignore) {
            setUserAchievements((achData ?? []) as UserAchievement[]);
          }
        }
      } catch (err) {
        if (!ignore) {
          setErrorMessage(getFriendlyErrorMessage(err));
        }
      } finally {
        if (!ignore) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    }

    load();

    return () => {
      ignore = true;
    };
  }, [id, user?.id]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    await fetchData();
  };

  if (isLoading) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.textPrimary} />
          <Text style={[styles.loadingText, { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular }]}>
            Loading summary...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (errorMessage && !project) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <Feather name="wifi-off" size={36} color={colors.coral} style={{ marginBottom: 12 }} />
          <Text style={[styles.errorTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
            Connection Issue
          </Text>
          <Text style={[styles.errorText, { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular }]}>
            {errorMessage}
          </Text>
          <View style={styles.retryWrap}>
            <AppButton
              title="Retry"
              variant="secondary"
              onPress={fetchData}
            />
          </View>
          <Pressable
            style={styles.backLink}
            onPress={() => router.replace('/')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.backLinkText, { color: colors.blue, fontFamily: typography.fontFamilies.semiBold }]}>
              Back to Dashboard
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!project) return null;

  const todayDate = getProjectTodayDate(project.timezone_name);
  const daysLogged = calculateDaysLogged(logs, project.start_date, project.duration_days);
  const progressPct = calculateProgressPercentage(daysLogged, project.duration_days);
  const streaks = calculateStreaks(logs, project.start_date, project.duration_days, todayDate);
  const parsedDesc = parseProjectDescription(project.category, project.description);
  const endDate = calculateProjectEndDate(project.start_date, project.duration_days);

  const completedMilestones = milestones.filter((m) => !!m.completed_at);
  const totalMilestones = milestones.length;
  const isFullyComplete = daysLogged >= project.duration_days;

  const earnedKeys = new Set(userAchievements.map((a) => a.achievement_key));

  const isAchievementEarnedInThisProject = (
    achKey: string,
    earnedRecord?: { earned_at: string } | null
  ): boolean => {
    if (!earnedRecord || !earnedRecord.earned_at) return false;
    const earnedTime = new Date(earnedRecord.earned_at).getTime();
    const createdTime = new Date(project.created_at).getTime() - 60000;
    const completedTime = project.completed_at
      ? new Date(project.completed_at).getTime() + 60000
      : null;

    if (earnedTime < createdTime || (completedTime !== null && earnedTime > completedTime)) {
      return false;
    }

    switch (achKey) {
      case 'first_project_completed':
        return project.status === 'completed' && daysLogged >= 1;
      case 'first_daily_log':
        return daysLogged >= 1;
      case 'first_milestone':
        return completedMilestones.length > 0;
      case 'streak_3_days':
        return streaks.bestStreak >= 3;
      case 'streak_7_days':
        return streaks.bestStreak >= 7;
      case 'streak_14_days':
        return streaks.bestStreak >= 14;
      case 'streak_30_days':
        return streaks.bestStreak >= 30;
      default:
        return true;
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Full-Screen 4-Accent Confetti Celebration */}
      <ConfettiCelebration
        active={isConfettiActive}
        onComplete={() => setIsConfettiActive(false)}
      />

      {/* Header Bar */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.replace(`/projects/${project.id}`)}
          style={styles.headerBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Back to project"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text
          style={[styles.headerTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
        >
          Sprint Summary
        </Text>
        <Pressable
          onPress={() => router.replace('/')}
          style={styles.headerRightBtn}
          accessibilityRole="button"
          accessibilityLabel="Dashboard"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={[styles.headerRightText, { color: colors.blue, fontFamily: typography.fontFamilies.bold }]}>
            Dashboard
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <ThemedRefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
          />
        }
      >
        {/* Celebratory Hero Section */}
        <View style={styles.celebrationHero}>
          <View
            style={[
              styles.celebrationBadge,
              {
                backgroundColor: isFullyComplete ? colors.limeSoft : colors.coralSoft,
                borderColor: isFullyComplete ? colors.lime : colors.coral,
              },
            ]}
          >
            <Feather
              name={isFullyComplete ? 'award' : 'check-circle'}
              size={28}
              color={isFullyComplete ? (isDark ? colors.lime : '#3E6B00') : colors.coral}
            />
          </View>
          <Text
            style={[
              styles.celebrationH1,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            {isFullyComplete ? 'Sprint Completed!' : 'Sprint Concluded'}
          </Text>
          <Text
            style={[
              styles.celebrationSub,
              { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            {project.name} • {project.duration_days}-Day {parsedDesc.displayCategory} Sprint
          </Text>

          {isFullyComplete ? (
            <Pressable
              onPress={() => setIsConfettiActive(true)}
              style={[
                styles.replayPill,
                { backgroundColor: colors.surfaceTint, borderColor: colors.border },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Replay Celebration"
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Feather name="refresh-cw" size={12} color={colors.textTertiary} />
              <Text
                style={[
                  styles.replayPillText,
                  { color: colors.textSecondary, fontFamily: typography.fontFamilies.medium },
                ]}
              >
                Replay Celebration
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Outcome Banner / Reflection */}
        {daysLogged >= 1 ? (
          <ProjectOutcomeBanner
            status={project.status}
            category={project.category}
            displayCategory={parsedDesc.displayCategory}
            isExpired={false}
            summary={{
              days_logged: daysLogged,
              duration_days: project.duration_days,
              milestones_completed: completedMilestones.length,
              total_milestones: totalMilestones,
            }}
          />
        ) : (
          <AppCard variant="tinted" style={styles.neutralFinishedCard}>
            <View style={styles.neutralFinishedHeader}>
              <AppBadge label="CHALLENGE FINISHED" variant="neutral" size="sm" />
            </View>
            <Text style={[styles.neutralFinishedTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
              Project Concluded
            </Text>
            <Text style={[styles.neutralFinishedSubtitle, { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular }]}>
              This challenge has been concluded with no daily logs recorded. Every fresh start is an opportunity to build consistency.
            </Text>
          </AppCard>
        )}

        {/* Clean 2x2 Stats Grid with Acid Lime & Coral Highlights */}
        <View style={styles.statsSection}>
          <Text
            style={[
              styles.sectionTitle,
              { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
            ]}
            maxFontSizeMultiplier={1.3}
          >
            Sprint Performance
          </Text>

          <View style={styles.statsGrid2x2}>
            {/* Cell 1: Days Logged (Acid Lime Highlight) */}
            <View style={[styles.statCell, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statCellLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                DAYS LOGGED
              </Text>
              <Text
                style={[
                  styles.statCellValue,
                  { color: isDark ? colors.lime : '#3E6B00', fontFamily: typography.fontFamilies.extraBold },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                {daysLogged} / {project.duration_days}
              </Text>
              <Text style={[styles.statCellSub, { color: colors.textSecondary }]}>
                {daysLogged === project.duration_days ? 'Full sprint completed' : `${project.duration_days - daysLogged} days missed`}
              </Text>
            </View>

            {/* Cell 2: Completion Rate */}
            <View style={[styles.statCell, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statCellLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                COMPLETION RATE
              </Text>
              <Text
                style={[
                  styles.statCellValue,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.extraBold },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                {progressPct}%
              </Text>
              <Text style={[styles.statCellSub, { color: colors.textSecondary }]}>
                Consistency score
              </Text>
            </View>

            {/* Cell 3: Longest Streak (Coral Highlight) */}
            <View style={[styles.statCell, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statCellLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                LONGEST STREAK
              </Text>
              <Text
                style={[
                  styles.statCellValue,
                  { color: colors.coral, fontFamily: typography.fontFamilies.extraBold },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                {streaks.bestStreak} {streaks.bestStreak === 1 ? 'Day' : 'Days'}
              </Text>
              <Text style={[styles.statCellSub, { color: colors.textSecondary }]}>
                Consecutive momentum
              </Text>
            </View>

            {/* Cell 4: Sprint Length */}
            <View style={[styles.statCell, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.statCellLabel, { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold }]}>
                SPRINT LENGTH
              </Text>
              <Text
                style={[
                  styles.statCellValue,
                  { color: colors.textPrimary, fontFamily: typography.fontFamilies.extraBold },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                {project.duration_days} Days
              </Text>
              <Text style={[styles.statCellSub, { color: colors.textSecondary }]}>
                {formatDisplayDate(project.start_date)} – {formatDisplayDate(endDate)}
              </Text>
            </View>
          </View>
        </View>

        {/* Milestones Checkpoint Box if milestones exist */}
        {totalMilestones > 0 ? (
          <View style={[styles.milestonesCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.milestonesHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
                Checkpoints Reached
              </Text>
              <AppBadge
                label={`${completedMilestones.length}/${totalMilestones}`}
                variant={completedMilestones.length === totalMilestones ? 'lime' : 'neutral'}
                size="sm"
              />
            </View>
            <Text style={[styles.milestonesSub, { color: colors.textSecondary }]}>
              {completedMilestones.length} of {totalMilestones} project milestones completed during this sprint.
            </Text>
          </View>
        ) : null}

        {/* Achievements Section */}
        <View style={styles.achievementsSection}>
          <View style={styles.achievementsHeader}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}>
              Achievements Unlocked
            </Text>
            <AppBadge
              label={`${userAchievements.length} Unlocked`}
              variant="lilac"
              size="sm"
            />
          </View>

          <View style={styles.achievementsList}>
            {STATIC_ACHIEVEMENTS.map((ach) => {
              const isEarned = earnedKeys.has(ach.key);
              const earnedRecord = userAchievements.find((a) => a.achievement_key === ach.key);
              const isThisProject = isAchievementEarnedInThisProject(ach.key, earnedRecord);

              return (
                <View
                  key={ach.key}
                  style={[
                    styles.achievementItem,
                    {
                      backgroundColor: colors.surface,
                      borderColor: isEarned ? colors.border : colors.border,
                      opacity: isEarned ? 1 : 0.65,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.achievementIconBox,
                      {
                        backgroundColor: isEarned ? colors.limeSoft : colors.surfaceTint,
                      },
                    ]}
                  >
                    <Feather
                      name={ach.iconName}
                      size={20}
                      color={isEarned ? (isDark ? colors.lime : '#3E6B00') : colors.textTertiary}
                    />
                  </View>

                  <View style={styles.achievementTextWrap}>
                    <View style={styles.achievementTitleRow}>
                      <Text
                        style={[
                          styles.achievementTitle,
                          {
                            color: colors.textPrimary,
                            fontFamily: typography.fontFamilies.bold,
                          },
                        ]}
                      >
                        {ach.title}
                      </Text>
                      <View style={styles.badgeTagsGroup}>
                        {isThisProject ? (
                          <AppBadge label="This sprint" variant="blue" size="sm" />
                        ) : null}
                        {isEarned ? (
                          <AppBadge label="Earned" variant="lime" size="sm" />
                        ) : (
                          <AppBadge label="Locked" variant="neutral" size="sm" />
                        )}
                      </View>
                    </View>

                    <Text style={[styles.achievementDesc, { color: colors.textSecondary }]}>
                      {ach.description}
                    </Text>

                    {isEarned && earnedRecord?.earned_at ? (
                      <Text style={[styles.achievementDate, { color: colors.textTertiary }]}>
                        Unlocked on {formatDisplayDate(earnedRecord.earned_at.slice(0, 10))}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* Action Buttons: Primary Acid Lime "Back to Projects" */}
        <View style={styles.actionsContainer}>
          <AppButton
            title="Back to Projects"
            variant="primary"
            size="lg"
            onPress={() => router.replace('/projects')}
          />
          <AppButton
            title="View Project Details"
            variant="secondary"
            size="md"
            onPress={() => router.replace(`/projects/${project.id}`)}
          />
        </View>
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
  headerRightBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  headerRightText: {
    fontSize: 14,
    lineHeight: 20,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 48,
    gap: 20,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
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
  retryWrap: {
    minWidth: 140,
    marginBottom: 8,
  },
  backLink: {
    padding: 8,
  },
  backLinkText: {
    fontSize: 14,
    lineHeight: 20,
  },
  celebrationHero: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  celebrationBadge: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    marginBottom: 14,
  },
  celebrationH1: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
    textAlign: 'center',
    marginBottom: 6,
  },
  celebrationSub: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  neutralFinishedCard: {
    padding: 18,
    borderRadius: 18,
    gap: 8,
  },
  neutralFinishedHeader: {
    alignSelf: 'flex-start',
  },
  neutralFinishedTitle: {
    fontSize: 17,
    lineHeight: 22,
  },
  neutralFinishedSubtitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  statsSection: {
    gap: 12,
  },
  sectionTitle: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  statsGrid2x2: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  statCell: {
    width: '48%',
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 4,
  },
  statCellLabel: {
    fontSize: 10,
    letterSpacing: 0.6,
  },
  statCellValue: {
    fontSize: 22,
    lineHeight: 28,
  },
  statCellSub: {
    fontSize: 11,
    lineHeight: 15,
  },
  milestonesCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 6,
  },
  milestonesHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  milestonesSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  achievementsSection: {
    gap: 12,
  },
  achievementsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  achievementsList: {
    gap: 10,
  },
  achievementItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  achievementIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  achievementTextWrap: {
    flex: 1,
    gap: 3,
  },
  achievementTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  achievementTitle: {
    fontSize: 14,
    lineHeight: 19,
    flex: 1,
  },
  badgeTagsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  achievementDesc: {
    fontSize: 12,
    lineHeight: 17,
  },
  achievementDate: {
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  actionsContainer: {
    gap: 12,
    marginTop: 8,
  },
  replayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  replayPillText: {
    fontSize: 12,
    lineHeight: 16,
  },
});
