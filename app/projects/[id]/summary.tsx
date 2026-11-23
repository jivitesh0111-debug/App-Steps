import React, { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
} from '../../../src/lib/date-utils';
import { supabase } from '../../../src/lib/supabase';
import { getFriendlyErrorMessage } from '../../../src/lib/rpc-errors';
import { Button } from '../../../src/components/ui';
import { ProjectOutcomeBanner } from '../../../src/components/ProjectOutcomeBanner';
import { theme } from '../../../src/theme';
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
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();

  const [project, setProject] = useState<Project | null>(null);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [userAchievements, setUserAchievements] = useState<UserAchievement[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
          <Text style={styles.loadingText}>Loading summary...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (errorMessage && !project) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Feather name="wifi-off" size={36} color={theme.colors.textSecondary} style={{ marginBottom: 12 }} />
          <Text style={styles.errorTitle}>Connection Issue</Text>
          <Text style={styles.errorText}>{errorMessage}</Text>
          <Button
            title="Retry"
            onPress={fetchData}
            style={styles.retryBtn}
          />
          <TouchableOpacity
            style={styles.backLink}
            onPress={() => router.replace('/')}
          >
            <Text style={styles.backLinkText}>← Back to Dashboard</Text>
          </TouchableOpacity>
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

  const completedMilestones = milestones.filter((m) => !!m.completed_at);
  const totalMilestones = milestones.length;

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
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.primary]}
          />
        }
      >
        {/* Navigation Bar */}
        <View style={styles.navRow}>
          <TouchableOpacity
            onPress={() => router.replace(`/projects/${project.id}`)}
            style={styles.navBackBtn}
            accessibilityRole="button"
            accessibilityLabel="Back to project"
          >
            <Text style={styles.navBackText}>← Project</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.replace('/')}
            style={styles.navDashboardBtn}
            accessibilityRole="button"
            accessibilityLabel="Dashboard"
          >
            <Text style={styles.navDashboardText}>Dashboard</Text>
          </TouchableOpacity>
        </View>

        {/* Celebration Banner when days logged >= 1, or neutral message for empty project */}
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
          <View style={styles.neutralFinishedCard}>
            <View style={styles.neutralFinishedHeader}>
              <View style={styles.neutralFinishedPill}>
                <Text style={styles.neutralFinishedPillText}>CHALLENGE FINISHED</Text>
              </View>
            </View>
            <View style={styles.neutralFinishedTitleRow}>
              <Feather name="flag" size={20} color={theme.colors.textSecondary} style={{ marginRight: 8 }} />
              <Text style={styles.neutralFinishedTitle}>Project finished</Text>
            </View>
            <Text style={styles.neutralFinishedSubtitle}>
              This challenge has been concluded with no daily logs recorded. Every fresh start is an opportunity to build consistency.
            </Text>
          </View>
        )}

        {/* Project Header Info */}
        <View style={styles.card}>
          <View style={styles.headerMetaRow}>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>
                {parsedDesc.displayCategory.toUpperCase()}
              </Text>
            </View>
            <View style={styles.statusBadge}>
              <Text style={styles.statusBadgeText}>
                {project.status.toUpperCase()}
              </Text>
            </View>
          </View>

          <Text style={styles.projectName}>{project.name}</Text>
          {parsedDesc.cleanDescription ? (
            <Text style={styles.projectDesc}>{parsedDesc.cleanDescription}</Text>
          ) : null}
          <Text style={styles.dateMeta}>
            {formatDisplayDate(project.start_date)} – {project.duration_days} days ({project.timezone_name})
          </Text>
        </View>

        {/* Key Metrics Grid */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Challenge Summary</Text>

          <View style={styles.metricsGrid}>
            {/* Duration */}
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>DURATION</Text>
              <Text style={styles.metricValue}>{project.duration_days} Days</Text>
              <Text style={styles.metricSub}>Full Sprint</Text>
            </View>

            {/* Days Logged */}
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>DAYS LOGGED</Text>
              <Text style={styles.metricValue}>
                {daysLogged} / {project.duration_days}
              </Text>
              <Text style={styles.metricSub}>{progressPct}% Consistency</Text>
            </View>

            {/* Milestones Completed */}
            <View style={styles.metricBox}>
              <Text style={styles.metricLabel}>MILESTONES</Text>
              <Text style={styles.metricValue}>
                {completedMilestones.length} / {totalMilestones}
              </Text>
              <Text style={styles.metricSub}>Checkpoints Reached</Text>
            </View>

            {/* Best Streak */}
            {streaks.bestStreak >= 2 ? (
              <View style={styles.metricBox}>
                <Text style={styles.metricLabel}>BEST STREAK</Text>
                <Text style={styles.metricValue}>{streaks.bestStreak} Days</Text>
                <Text style={styles.metricSub}>Max Run</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Achievements Section */}
        <View style={styles.card}>
          <View style={styles.achievementsHeader}>
            <Text style={styles.sectionTitle}>Your achievements (all projects)</Text>
            <Text style={styles.achievementsScore}>
              {userAchievements.length} Unlocked
            </Text>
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
                    isEarned && styles.achievementItemEarned,
                  ]}
                >
                  <View style={styles.achievementEmojiBox}>
                    <Feather
                      name={ach.iconName}
                      size={20}
                      color={isEarned ? theme.colors.primary : theme.colors.textMuted}
                    />
                  </View>

                  <View style={styles.achievementTextWrap}>
                    <View style={styles.achievementTitleRow}>
                      <Text
                        style={[
                          styles.achievementTitle,
                          !isEarned && styles.achievementTitleLocked,
                        ]}
                      >
                        {ach.title}
                      </Text>
                      <View style={styles.badgeTagsGroup}>
                        {isThisProject ? (
                          <View style={styles.thisProjectBadge}>
                            <Text style={styles.thisProjectBadgeText}>This project</Text>
                          </View>
                        ) : null}
                        {isEarned ? (
                          <View style={styles.earnedBadge}>
                            <Text style={styles.earnedBadgeText}>✓ Earned</Text>
                          </View>
                        ) : (
                          <View style={styles.lockedBadge}>
                            <Text style={styles.lockedBadgeText}>Locked</Text>
                          </View>
                        )}
                      </View>
                    </View>

                    <Text style={styles.achievementDesc}>{ach.description}</Text>

                    {isEarned && earnedRecord?.earned_at ? (
                      <Text style={styles.achievementDate}>
                        Unlocked on {formatDisplayDate(earnedRecord.earned_at.slice(0, 10))}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.actionsContainer}>
          <Button
            title="View Project Details"
            variant="outline"
            onPress={() => router.replace(`/projects/${project.id}`)}
            style={styles.actionBtn}
          />
          <Button
            title="Return to Dashboard"
            variant="primary"
            onPress={() => router.replace('/')}
            style={styles.actionBtn}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
  },
  loadingText: {
    marginTop: theme.spacing.md,
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  offlineIcon: {
    fontSize: 40,
    marginBottom: theme.spacing.sm,
  },
  errorTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 4,
  },
  errorText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.lg,
    lineHeight: 20,
  },
  retryBtn: {
    minWidth: 140,
    marginBottom: theme.spacing.md,
  },
  backLink: {
    padding: theme.spacing.sm,
  },
  backLinkText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semiBold,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: theme.spacing.xxxl,
  },
  navRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  navBackBtn: {
    paddingVertical: theme.spacing.xs,
  },
  navBackText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  navDashboardBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
  },
  navDashboardText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },
  headerMetaRow: {
    flexDirection: 'row',
    gap: theme.spacing.xs + 2,
    marginBottom: theme.spacing.xs,
  },
  categoryBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  categoryBadgeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.semiBold,
  },
  statusBadge: {
    backgroundColor: theme.colors.successBg,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  statusBadgeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.successText,
    fontWeight: theme.fontWeight.bold,
  },
  projectName: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginVertical: 4,
  },
  projectDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
    marginBottom: theme.spacing.xs,
  },
  dateMeta: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  metricBox: {
    width: '48%',
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  metricValue: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
  },
  metricSub: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  achievementsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
  },
  achievementsScore: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  achievementsList: {
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
  },
  achievementItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    gap: theme.spacing.md,
    opacity: 0.6,
  },
  achievementItemEarned: {
    backgroundColor: '#fffdf5',
    borderColor: '#fef08a',
    opacity: 1,
  },
  achievementEmojiBox: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.full,
    backgroundColor: '#ffffff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  achievementEmoji: {
    fontSize: 20,
  },
  achievementTextWrap: {
    flex: 1,
  },
  achievementTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  achievementTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  achievementTitleLocked: {
    color: theme.colors.textSecondary,
  },
  earnedBadge: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.sm,
  },
  earnedBadgeText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.successText,
  },
  lockedBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.sm,
  },
  lockedBadgeText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.textMuted,
  },
  achievementDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 16,
  },
  achievementDate: {
    fontSize: 10,
    color: theme.colors.textMuted,
    marginTop: 2,
  },
  badgeTagsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  thisProjectBadge: {
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primaryLight,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 1,
    borderRadius: theme.borderRadius.sm,
  },
  thisProjectBadgeText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  neutralFinishedCard: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
  },
  neutralFinishedHeader: {
    marginBottom: theme.spacing.xs,
  },
  neutralFinishedPill: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  neutralFinishedPillText: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    letterSpacing: 0.8,
  },
  neutralFinishedTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs + 2,
    marginBottom: theme.spacing.xs,
  },
  neutralFinishedEmoji: {
    fontSize: 24,
  },
  neutralFinishedTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  neutralFinishedSubtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  actionsContainer: {
    gap: theme.spacing.sm,
    marginTop: theme.spacing.sm,
  },
  actionBtn: {
    width: '100%',
  },
});
