import React, { useState, useEffect } from 'react';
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
import { useRouter } from 'expo-router';
import { useAuth } from '../src/features/auth';
import { listUserProjects } from '../src/features/projects';
import { supabase } from '../src/lib/supabase';
import {
  getProjectTodayDate,
  getChallengeDayInfo,
  calculateDaysLogged,
  calculateProgressPercentage,
  formatDisplayDate,
} from '../src/lib/date-utils';
import { getFriendlyErrorMessage } from '../src/lib/rpc-errors';
import { Button } from '../src/components/ui';
import { theme } from '../src/theme';
import { Project, DailyLog } from '../src/types';

export interface ProjectWithStats extends Project {
  daysLogged: number;
  progressPct: number;
  dayInfo: ReturnType<typeof getChallengeDayInfo>;
  latestNextStep: string | null;
  isLoggedToday: boolean;
}

async function fetchDashboardProjects(): Promise<{
  projects: ProjectWithStats[];
  error: string | null;
}> {
  try {
    const { projects, error: projErr } = await listUserProjects();
    if (projErr) {
      return { projects: [], error: getFriendlyErrorMessage(projErr) };
    }

    const { data: logsData, error: logsErr } = await supabase
      .from('daily_logs')
      .select('*')
      .order('work_date', { ascending: false });

    const allLogs = (logsData ?? []) as DailyLog[];

    const enriched: ProjectWithStats[] = projects.map((proj) => {
      const projLogs = allLogs.filter((l) => l.project_id === proj.id);
      const todayDate = getProjectTodayDate(proj.timezone_name);
      const daysLogged = calculateDaysLogged(projLogs, proj.start_date, proj.duration_days);
      const progressPct = calculateProgressPercentage(daysLogged, proj.duration_days);
      const dayInfo = getChallengeDayInfo(proj.start_date, todayDate, proj.duration_days);

      const latestWithNextStep = projLogs.find(
        (l) => l.next_step && l.next_step.trim().length > 0
      );
      const latestNextStep = latestWithNextStep?.next_step?.trim() || null;
      const isLoggedToday = projLogs.some((l) => l.work_date === todayDate);

      return {
        ...proj,
        daysLogged,
        progressPct,
        dayInfo,
        latestNextStep,
        isLoggedToday,
      };
    });

    const errorMsg = logsErr ? getFriendlyErrorMessage(logsErr) : null;
    return { projects: enriched, error: errorMsg };
  } catch (err: unknown) {
    return { projects: [], error: getFriendlyErrorMessage(err) };
  }
}

export default function DashboardScreen() {
  const router = useRouter();
  const { user, profile, signOut } = useAuth();

  const [projectsWithStats, setProjectsWithStats] = useState<ProjectWithStats[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;

    async function load() {
      const { projects, error } = await fetchDashboardProjects();
      if (ignore) return;

      if (error) {
        setErrorMessage(error);
      } else {
        setErrorMessage(null);
      }
      setProjectsWithStats(projects);
      setIsLoading(false);
    }

    load();

    return () => {
      ignore = true;
    };
  }, []);

  const onRefresh = async () => {
    setIsRefreshing(true);
    const { projects, error } = await fetchDashboardProjects();
    if (error) {
      setErrorMessage(error);
    } else {
      setErrorMessage(null);
    }
    setProjectsWithStats(projects);
    setIsRefreshing(false);
  };

  const displayName =
    profile?.display_name || user?.user_metadata?.display_name || 'Builder';
  const profileTimezone = profile?.timezone_name || 'UTC';

  const activeProjects = projectsWithStats.filter((p) => p.status === 'active');
  const otherProjects = projectsWithStats.filter((p) => p.status !== 'active');

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={onRefresh}
            colors={[theme.colors.primary]}
          />
        }
      >
        {/* Top App Header */}
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.greetingText}>Welcome back,</Text>
            <Text style={styles.displayName}>{displayName}</Text>
          </View>
          <TouchableOpacity
            style={styles.signOutHeaderBtn}
            onPress={signOut}
            accessibilityRole="button"
            accessibilityLabel="Sign Out"
          >
            <Text style={styles.signOutHeaderText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        {/* Timezone / Status Pill */}
        <View style={styles.subHeaderRow}>
          <View style={styles.tzBadge}>
            <Text style={styles.tzBadgeText}>Timezone: {profileTimezone}</Text>
          </View>
        </View>

        {/* Error Banner */}
        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
            <TouchableOpacity onPress={onRefresh} style={styles.retryLink}>
              <Text style={styles.retryLinkText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Create Project Action Row */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionHeading}>Active Challenges</Text>
          <TouchableOpacity
            style={styles.createProjectBtn}
            onPress={() => router.push('/projects/new')}
            accessibilityRole="button"
            accessibilityLabel="Create New Project"
          >
            <Text style={styles.createProjectBtnText}>+ New Project</Text>
          </TouchableOpacity>
        </View>

        {/* Active Projects List */}
        {activeProjects.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No active challenges yet</Text>
            <Text style={styles.emptyDesc}>
              Pick a 15-day or 30-day challenge, log a step every day, and build consistent momentum.
            </Text>
            <Button
              title="Create Your First Project"
              variant="primary"
              onPress={() => router.push('/projects/new')}
              style={styles.emptyActionBtn}
            />
          </View>
        ) : (
          activeProjects.map((project) => (
            <View key={project.id} style={styles.projectCard}>
              <TouchableOpacity
                onPress={() => router.push(`/projects/${project.id}`)}
                activeOpacity={0.8}
              >
                {/* Meta Row */}
                <View style={styles.cardMetaRow}>
                  <View style={styles.categoryBadge}>
                    <Text style={styles.categoryText}>
                      {project.category.replace('_', ' ').toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.durationBadge}>
                    {project.duration_days}-Day Sprint
                  </Text>
                </View>

                {/* Project Title & Description */}
                <Text style={styles.cardTitle}>{project.name}</Text>
                {project.description ? (
                  <Text style={styles.cardDesc} numberOfLines={2}>
                    {project.description}
                  </Text>
                ) : null}

                {/* "X of N days logged" + Progress Bar */}
                <View style={styles.progressRow}>
                  <Text style={styles.progressDaysText}>
                    {project.daysLogged} of {project.duration_days} days logged
                  </Text>
                  <Text style={styles.progressPctText}>{project.progressPct}%</Text>
                </View>

                <View style={styles.progressBarTrack}>
                  <View
                    style={[
                      styles.progressBarFill,
                      { width: `${project.progressPct}%` },
                    ]}
                  />
                </View>

                <View style={styles.cardFooterInfo}>
                  <Text style={styles.challengeDayText}>
                    {project.dayInfo.isUpcoming
                      ? `Starts ${formatDisplayDate(project.start_date)}`
                      : project.dayInfo.isCompleted
                      ? 'Challenge window ended'
                      : `Day ${project.dayInfo.dayNumber} of ${project.duration_days}`}
                  </Text>
                </View>

                {/* Latest Next Step */}
                {project.latestNextStep ? (
                  <View style={styles.nextStepBox}>
                    <Text style={styles.nextStepLabel}>Latest Next Step:</Text>
                    <Text style={styles.nextStepValue} numberOfLines={2}>
                      &ldquo;{project.latestNextStep}&rdquo;
                    </Text>
                  </View>
                ) : null}
              </TouchableOpacity>

              {/* Quick Log Action */}
              <View style={styles.cardActionsRow}>
                {project.isLoggedToday ? (
                  <View style={styles.loggedTodayContainer}>
                    <Text style={styles.loggedTodayBadge}>✓ Logged today</Text>
                    <Button
                      title="View / Edit"
                      variant="outline"
                      onPress={() => router.push(`/projects/${project.id}`)}
                      style={styles.cardActionBtn}
                    />
                  </View>
                ) : (
                  <Button
                    title="Log Today's Progress"
                    variant="primary"
                    onPress={() => router.push(`/projects/${project.id}/log`)}
                    style={styles.cardActionBtnFull}
                  />
                )}
              </View>
            </View>
          ))
        )}

        {/* Other Projects Section (Paused, Completed, Abandoned) */}
        {otherProjects.length > 0 ? (
          <View style={styles.otherProjectsSection}>
            <Text style={styles.subHeading}>Other Projects ({otherProjects.length})</Text>
            {otherProjects.map((project) => (
              <TouchableOpacity
                key={project.id}
                style={styles.otherProjectCard}
                onPress={() => router.push(`/projects/${project.id}`)}
                activeOpacity={0.7}
              >
                <View style={styles.otherHeaderRow}>
                  <Text style={styles.otherProjectTitle}>{project.name}</Text>
                  <View
                    style={[
                      styles.otherStatusBadge,
                      project.status === 'paused'
                        ? styles.pausedBadge
                        : project.status === 'completed'
                        ? styles.completedBadge
                        : styles.abandonedBadge,
                    ]}
                  >
                    <Text style={styles.otherStatusText}>{project.status.toUpperCase()}</Text>
                  </View>
                </View>

                <Text style={styles.otherProgressText}>
                  {project.daysLogged} of {project.duration_days} days logged ({project.progressPct}%)
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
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
  },
  scrollContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xxxl,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
  },
  greetingText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  displayName: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
  },
  signOutHeaderBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
  },
  signOutHeaderText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.medium,
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  tzBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  tzBadgeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  errorBanner: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  errorBannerText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.sm,
    flex: 1,
  },
  retryLink: {
    marginLeft: theme.spacing.sm,
    padding: theme.spacing.xs,
  },
  retryLinkText: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
    fontSize: theme.fontSize.sm,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  sectionHeading: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  createProjectBtn: {
    backgroundColor: theme.colors.primaryLight,
    paddingVertical: theme.spacing.xs + 2,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.borderRadius.full,
  },
  createProjectBtnText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
  },
  emptyCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.xl,
    alignItems: 'center',
    marginVertical: theme.spacing.md,
  },
  emptyTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  emptyDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: theme.spacing.lg,
  },
  emptyActionBtn: {
    width: '100%',
  },
  projectCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.xs + 2,
  },
  categoryBadge: {
    backgroundColor: theme.colors.primarySubtle,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  categoryText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
  },
  durationBadge: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.medium,
  },
  cardTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 4,
  },
  cardDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 18,
    marginBottom: theme.spacing.sm,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: theme.spacing.xs,
    marginBottom: 4,
  },
  progressDaysText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  progressPctText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.full,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.full,
  },
  cardFooterInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.sm,
  },
  challengeDayText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
  nextStepBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    marginVertical: theme.spacing.xs,
  },
  nextStepLabel: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
    marginBottom: 2,
  },
  nextStepValue: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.infoText,
    fontStyle: 'italic',
  },
  cardActionsRow: {
    marginTop: theme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingTop: theme.spacing.sm,
  },
  loggedTodayContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  loggedTodayBadge: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.successText,
  },
  cardActionBtn: {
    height: 38,
    paddingHorizontal: theme.spacing.md,
    marginVertical: 0,
  },
  cardActionBtnFull: {
    height: 42,
    marginVertical: 0,
  },
  otherProjectsSection: {
    marginTop: theme.spacing.lg,
  },
  subHeading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  otherProjectCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  otherHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  otherProjectTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    flex: 1,
  },
  otherStatusBadge: {
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  pausedBadge: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  completedBadge: {
    backgroundColor: theme.colors.primarySubtle,
  },
  abandonedBadge: {
    backgroundColor: theme.colors.errorBg,
  },
  otherStatusText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  otherProgressText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
});
