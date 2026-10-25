import React, { useEffect, useState, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  getProjectById,
  pauseProject,
  resumeProject,
  getProjectLogs,
  parseProjectDescription,
  completeProject,
} from '../../../src/features/projects';
import { listMilestones } from '../../../src/features/milestones';
import {
  getProjectTodayDate,
  calculateProjectEndDate,
  getChallengeDayInfo,
  calculateDaysLogged,
  calculateProgressPercentage,
  formatDisplayDate,
  calculateStreaks,
} from '../../../src/lib/date-utils';
import { getFriendlyErrorMessage, isOfflineOrNetworkError, OFFLINE_ERROR_MESSAGE } from '../../../src/lib/rpc-errors';
import { Button } from '../../../src/components/ui';
import {
  ProjectOutcomeBanner,
  StrideAiSidePill,
  ChallengeCalendarGrid,
  ProjectMilestonesSection,
} from '../../../src/components';
import { getSuggestionsForCategory } from '../../../src/lib/project-suggestions';
import { theme } from '../../../src/theme';
import { Project, DailyLog, Milestone } from '../../../src/types';

export default function ProjectDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [project, setProject] = useState<Project | null>(null);
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [milestones, setMilestones] = useState<Milestone[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [completeLoading, setCompleteLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [suggestionIndex, setSuggestionIndex] = useState(0);

  const refreshMilestones = useCallback(async () => {
    if (!id) return;
    const res = await listMilestones(id);
    if (!res.error) {
      setMilestones(res.milestones);
    }
  }, [id]);

  const fetchData = async () => {
    if (!id) return;

    try {
      const [projRes, logsRes, milesRes] = await Promise.all([
        getProjectById(id),
        getProjectLogs(id),
        listMilestones(id),
      ]);

      setErrorMessage(null);
      if (projRes.error || !projRes.project) {
        setErrorMessage(getFriendlyErrorMessage(projRes.error || 'Project not found.'));
      } else {
        setProject(projRes.project);
      }

      if (logsRes.error) {
        if (!projRes.error) {
          setErrorMessage(getFriendlyErrorMessage(logsRes.error));
        }
      } else {
        setLogs(logsRes.logs);
      }

      if (milesRes.milestones) {
        setMilestones(milesRes.milestones);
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

        setErrorMessage(null);
        if (projRes.error || !projRes.project) {
          setErrorMessage(getFriendlyErrorMessage(projRes.error || 'Project not found.'));
        } else {
          setProject(projRes.project);
        }

        if (logsRes.error) {
          if (!projRes.error) {
            setErrorMessage(getFriendlyErrorMessage(logsRes.error));
          }
        } else {
          setLogs(logsRes.logs);
        }

        if (milesRes.milestones) {
          setMilestones(milesRes.milestones);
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
  }, [id]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    await fetchData();
  };

  const handleTogglePause = async () => {
    if (!project) return;
    setActionLoading(true);
    setErrorMessage(null);

    const isPausing = project.status === 'active';
    const res = isPausing ? await pauseProject(project.id) : await resumeProject(project.id);

    if (res.error || !res.project) {
      setErrorMessage(getFriendlyErrorMessage(res.error));
    } else {
      setProject(res.project);
    }
    setActionLoading(false);
  };

  const handleFinishProject = () => {
    if (!project) return;
    if (project.status === 'completed' || project.status === 'abandoned') return;

    Alert.alert(
      'Finish Project',
      'Are you sure you want to finish this project? Once completed, this challenge becomes read-only and your completion summary will be generated.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Finish Project',
          style: 'default',
          onPress: async () => {
            setCompleteLoading(true);
            setErrorMessage(null);
            const { summary, error } = await completeProject(project.id);
            if (error || !summary) {
              setErrorMessage(getFriendlyErrorMessage(error));
              setCompleteLoading(false);
            } else {
              setCompleteLoading(false);
              router.push(`/projects/${project.id}/summary`);
            }
          },
        },
      ]
    );
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={theme.colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!project) {
    const isOffline = isOfflineOrNetworkError(errorMessage);
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          {isOffline ? <Text style={styles.offlineIcon}>📡</Text> : null}
          <Text style={styles.errorText}>
            {isOffline ? OFFLINE_ERROR_MESSAGE : errorMessage || 'Project could not be found.'}
          </Text>
          <Button
            title="Retry"
            onPress={fetchData}
            style={styles.retryButton}
          />
          <TouchableOpacity
            onPress={() => router.replace('/')}
            style={styles.backLink}
            accessibilityRole="button"
            accessibilityLabel="Back to Dashboard"
          >
            <Text style={styles.backLinkText}>← Back to Dashboard</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const todayDate = getProjectTodayDate(project.timezone_name);
  const endDate = calculateProjectEndDate(project.start_date, project.duration_days);
  const dayInfo = getChallengeDayInfo(project.start_date, todayDate, project.duration_days);
  const daysLogged = calculateDaysLogged(logs, project.start_date, project.duration_days);
  const progressPct = calculateProgressPercentage(daysLogged, project.duration_days);
  const todayLog = logs.find((l) => l.work_date === todayDate);
  const parsedDesc = parseProjectDescription(project.category, project.description);
  const suggestions = getSuggestionsForCategory(project.category, parsedDesc.customCategory);
  const currentSuggestion = suggestions.length > 0 ? suggestions[suggestionIndex % suggestions.length] : null;

  const streakInfo = calculateStreaks(
    logs,
    project.start_date,
    project.duration_days,
    todayDate
  );

  const completedMilestonesCount = milestones.filter((m) => !!m.completed_at).length;

  const outcomeSummary =
    project.status === 'completed'
      ? {
          days_logged: daysLogged,
          duration_days: project.duration_days,
          milestones_completed: completedMilestonesCount,
          total_milestones: milestones.length,
          completed_at: project.completed_at || undefined,
        }
      : null;

  const handleNextTip = () => {
    if (suggestions.length === 0) return;
    setSuggestionIndex((prev) => (prev + 1) % suggestions.length);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return theme.colors.success;
      case 'paused':
        return theme.colors.secondary;
      case 'completed':
        return theme.colors.primary;
      case 'abandoned':
        return theme.colors.error;
      default:
        return theme.colors.textMuted;
    }
  };

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'active':
        return theme.colors.successBg;
      case 'paused':
        return theme.colors.surfaceMuted;
      case 'completed':
        return theme.colors.primarySubtle;
      case 'abandoned':
        return theme.colors.errorBg;
      default:
        return theme.colors.surfaceMuted;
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
        {/* Navigation Header */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => router.replace('/')}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Back to Dashboard"
          >
            <Text style={styles.backButtonText}>← Dashboard</Text>
          </TouchableOpacity>

          {project.status !== 'completed' && project.status !== 'abandoned' ? (
            <TouchableOpacity
              onPress={() => router.push(`/projects/${project.id}/edit`)}
              style={styles.editHeaderButton}
              accessibilityRole="button"
              accessibilityLabel="Edit Project"
            >
              <Text style={styles.editHeaderText}>Edit</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Error Banner */}
        {errorMessage ? (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorMessage}</Text>
          </View>
        ) : null}

        {/* Celebration vs. Empathetic Outcome Banner */}
        <ProjectOutcomeBanner
          status={project.status}
          category={project.category}
          displayCategory={parsedDesc.displayCategory}
          isExpired={dayInfo.isCompleted && project.status !== 'completed'}
          onNewChallengePress={() => router.push('/projects/new')}
          summary={outcomeSummary}
        />

        {/* Prominent Status Callout for Paused and Abandoned */}
        {project.status === 'paused' ? (
          <View style={styles.pausedCalloutCard}>
            <Text style={styles.calloutEmoji}>⏸️</Text>
            <View style={styles.calloutTextWrap}>
              <Text style={styles.calloutTitle}>Project Paused</Text>
              <Text style={styles.calloutSubtitle}>
                Take a breath and resume when ready.
              </Text>
            </View>
          </View>
        ) : null}

        {project.status === 'abandoned' ? (
          <View style={styles.abandonedCalloutCard}>
            <Text style={styles.calloutEmoji}>🛑</Text>
            <View style={styles.calloutTextWrap}>
              <Text style={styles.calloutTitle}>Challenge Abandoned</Text>
              <Text style={styles.calloutSubtitle}>
                Every attempt builds experience.
              </Text>
            </View>
          </View>
        ) : null}

        {/* Project Header Card */}
        <View style={styles.card}>
          <View style={styles.metaRow}>
            <View
              style={[
                styles.statusBadge,
                { backgroundColor: getStatusBg(project.status) },
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  { color: getStatusColor(project.status) },
                ]}
              >
                {project.status.toUpperCase()}
              </Text>
            </View>

            <View style={styles.categoryBadge}>
              <Text style={styles.categoryText}>
                {parsedDesc.displayCategory.toUpperCase()}
              </Text>
            </View>
          </View>

          <Text style={styles.projectName}>{project.name}</Text>
          {parsedDesc.cleanDescription ? (
            <Text style={styles.projectDesc}>{parsedDesc.cleanDescription}</Text>
          ) : null}

          {/* Dates & Timezone Info - Stacked vertically, text wrapped */}
          <View style={styles.dateInfoBox}>
            <View style={styles.dateMetaSection}>
              <Text style={styles.dateMetaLabel} maxFontSizeMultiplier={1.3}>
                Dates
              </Text>
              <Text style={styles.dateMetaValue} maxFontSizeMultiplier={1.3}>
                {formatDisplayDate(project.start_date)} – {formatDisplayDate(endDate)}
              </Text>
            </View>
            <View style={styles.dateMetaSection}>
              <Text style={styles.dateMetaLabel} maxFontSizeMultiplier={1.3}>
                Timezone
              </Text>
              <Text style={styles.dateMetaValue} maxFontSizeMultiplier={1.3}>
                {project.timezone_name}
              </Text>
            </View>
          </View>
        </View>

        {/* Streak Momentum Card */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Streak Momentum</Text>
          <View style={styles.streaksContainer}>
            <View style={styles.streakCol}>
              <View style={styles.streakIconWrap}>
                <Text style={styles.streakEmoji}>📅</Text>
              </View>
              <View style={styles.streakTextWrap}>
                <Text style={styles.streakLabel}>Total Days</Text>
                <Text style={styles.streakValue}>
                  {daysLogged}
                </Text>
              </View>
            </View>

            {streakInfo.currentStreak >= 2 ? (
              <>
                <View style={styles.streakDivider} />
                <View style={styles.streakCol}>
                  <View style={styles.streakIconWrap}>
                    <Text style={styles.streakEmoji}>🔥</Text>
                  </View>
                  <View style={styles.streakTextWrap}>
                    <Text style={styles.streakLabel}>Current Streak</Text>
                    <Text style={styles.streakValue}>
                      {streakInfo.currentStreak} days
                    </Text>
                  </View>
                </View>
              </>
            ) : null}

            {streakInfo.bestStreak >= 2 ? (
              <>
                <View style={styles.streakDivider} />
                <View style={styles.streakCol}>
                  <View style={styles.streakIconWrap}>
                    <Text style={styles.streakEmoji}>🏆</Text>
                  </View>
                  <View style={styles.streakTextWrap}>
                    <Text style={styles.streakLabel}>Best Streak</Text>
                    <Text style={styles.streakValue}>
                      {streakInfo.bestStreak} days
                    </Text>
                  </View>
                </View>
              </>
            ) : null}
          </View>
        </View>

        {/* Progress & Challenge Status */}
        <View style={styles.card}>
          <View style={styles.progressHeaderRow}>
            <Text style={styles.sectionTitle}>Challenge Progress</Text>
            <Text style={styles.progressScore}>
              {daysLogged} of {project.duration_days} days
            </Text>
          </View>

          {/* Progress Bar */}
          <View style={styles.progressBarTrack}>
            <View style={[styles.progressBarFill, { width: `${progressPct}%` }]} />
          </View>

          <View style={styles.progressFooterRow}>
            <Text style={styles.progressSubtext}>
              {dayInfo.isUpcoming
                ? `Starts in ${Math.abs(dayInfo.dayNumber)} days`
                : dayInfo.isCompleted
                ? 'Challenge window ended'
                : `Day ${dayInfo.dayNumber} of ${project.duration_days}`}
            </Text>
            <Text style={styles.percentageText}>{progressPct}%</Text>
          </View>
        </View>

        {/* Challenge Calendar Grid */}
        <ChallengeCalendarGrid
          logs={logs}
          startDate={project.start_date}
          durationDays={project.duration_days}
          todayDate={todayDate}
        />

        {/* Daily Log Action Card */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Today&apos;s Log ({todayDate})</Text>

          {project.status === 'completed' ? (
            <View style={styles.completedNoticeBox}>
              <Text style={styles.completedNoticeEmoji}>🏆</Text>
              <View style={styles.completedNoticeTextWrap}>
                <Text style={styles.completedNoticeTitle}>Challenge Completed</Text>
                <Text style={styles.completedNoticeText}>
                  This challenge is completed. View your final summary and achievements below.
                </Text>
              </View>
              <Button
                title="View Summary"
                variant="primary"
                onPress={() => router.push(`/projects/${project.id}/summary`)}
                style={styles.summaryBtnSmall}
              />
            </View>
          ) : todayDate < project.start_date ? (
            <View style={styles.upcomingNoticeBox}>
              <Text style={styles.upcomingNoticeText}>
                Starts on {formatDisplayDate(project.start_date)}
              </Text>
              <Text style={styles.upcomingNoticeSubtext}>
                Daily logging will open on the project start date.
              </Text>
            </View>
          ) : todayDate > endDate && project.status === 'active' ? (
            <View style={styles.endedNoticeBox}>
              <Text style={styles.endedNoticeText}>
                Challenge ended. Finish your project to see your summary.
              </Text>
              <Button
                title="Finish Project"
                variant="primary"
                onPress={handleFinishProject}
                isLoading={completeLoading}
                style={styles.logButton}
              />
            </View>
          ) : todayLog ? (
            <View style={styles.todayLoggedBox}>
              <View style={styles.todayLoggedHeader}>
                <Text style={styles.todayCheckIcon}>✓</Text>
                <Text style={styles.todayLoggedTitle}>Logged for today</Text>
              </View>
              <Text style={styles.todayLoggedSummary} numberOfLines={2}>
                &ldquo;{todayLog.what_completed}&rdquo;
              </Text>
              <Button
                title="Edit Today's Log"
                variant="outline"
                onPress={() => router.push(`/projects/${project.id}/log`)}
                style={styles.logButton}
              />
            </View>
          ) : project.status === 'paused' ? (
            <View style={styles.pausedNoticeBox}>
              <Text style={styles.pausedNoticeText}>
                Project is paused. Resume the project to record your daily log.
              </Text>
            </View>
          ) : project.status !== 'active' ? (
            <View style={styles.pausedNoticeBox}>
              <Text style={styles.pausedNoticeText}>
                This project is {project.status}. New daily logs are not accepted.
              </Text>
            </View>
          ) : (
            <View>
              <Text style={styles.logPromptText}>
                You haven&apos;t logged your progress for today yet. Record your daily step to keep momentum!
              </Text>
              <Button
                title="Log Today's Progress"
                variant="primary"
                onPress={() => router.push(`/projects/${project.id}/log`)}
                style={styles.logButton}
              />
            </View>
          )}
        </View>

        {/* Project Milestones Section */}
        <ProjectMilestonesSection
          projectId={project.id}
          projectStatus={project.status}
          milestones={milestones}
          startDate={project.start_date}
          endDate={endDate}
          timezone={project.timezone_name}
          onMilestonesChange={refreshMilestones}
        />

        {/* Project Lifecycle Controls */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Project Controls</Text>
          {project.status === 'abandoned' ? (
            <View style={styles.lockedControlBox}>
              <Text style={styles.lockedControlText}>
                🔒 This project is permanently abandoned and cannot be resumed or reopened.
              </Text>
            </View>
          ) : project.status === 'completed' ? (
            <View style={styles.completedControlBox}>
              <View style={styles.completedNoticeRow}>
                <Text style={styles.completedNoticeEmoji}>🏆</Text>
                <Text style={styles.completedControlText}>
                  This challenge is completed! Your final progress and achievements are recorded.
                </Text>
              </View>
              <Button
                title="View Summary"
                variant="primary"
                onPress={() => router.push(`/projects/${project.id}/summary`)}
                style={styles.viewSummaryBtn}
              />
            </View>
          ) : (
            <View style={styles.lifecycleControlsWrapper}>
              <View style={styles.controlsRow}>
                {project.status === 'active' ? (
                  <Button
                    title="Pause Project"
                    variant="secondary"
                    onPress={() => {
                      Alert.alert(
                        'Pause Project',
                        'Pausing stops active log prompts, but your start and end dates remain fixed. You can resume at any time.',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          { text: 'Pause', onPress: handleTogglePause },
                        ]
                      );
                    }}
                    isLoading={actionLoading}
                    style={styles.controlBtn}
                  />
                ) : (
                  <Button
                    title="Resume Project"
                    variant="secondary"
                    onPress={handleTogglePause}
                    isLoading={actionLoading}
                    style={styles.controlBtn}
                  />
                )}
              </View>

              <Button
                title="Finish Project"
                variant="primary"
                onPress={handleFinishProject}
                isLoading={completeLoading}
                style={styles.finishProjectBtn}
              />
            </View>
          )}
        </View>

        {/* Common Roadblocks & Solutions Card */}
        {currentSuggestion ? (
          <View style={styles.card}>
            <View style={styles.roadblocksHeaderRow}>
              <View style={styles.roadblocksTitleWrap}>
                <Text style={styles.roadblocksIcon}>💡</Text>
                <Text style={styles.sectionTitle}>Common Roadblocks & Solutions</Text>
              </View>
              <View style={styles.roadblockBadge}>
                <Text style={styles.roadblockBadgeText}>
                  {suggestionIndex + 1} of {suggestions.length}
                </Text>
              </View>
            </View>

            <View style={styles.roadblockContentBox}>
              <View style={styles.roadblockProblemSection}>
                <Text style={styles.roadblockSectionLabel}>COMMON ROADBLOCK</Text>
                <Text style={styles.roadblockProblemText}>{currentSuggestion.problem}</Text>
              </View>

              <View style={styles.roadblockSolutionSection}>
                <Text style={styles.roadblockSectionLabel}>ACTIONABLE SOLUTION</Text>
                <Text style={styles.roadblockSolutionText}>{currentSuggestion.solution}</Text>
              </View>

              {currentSuggestion.actionableStep ? (
                <View style={styles.roadblockActionSection}>
                  <Text style={styles.roadblockActionLabel}>Actionable 10-Min Step:</Text>
                  <Text style={styles.roadblockActionText}>
                    {currentSuggestion.actionableStep}
                  </Text>
                </View>
              ) : null}
            </View>

            <TouchableOpacity
              style={styles.nextTipBtn}
              onPress={handleNextTip}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Next Roadblock Tip"
            >
              <Text style={styles.nextTipBtnText}>Next Tip →</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Past Logs History */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Log History ({logs.length})</Text>

          {logs.length === 0 ? (
            <Text style={styles.emptyLogsText}>No logs submitted yet.</Text>
          ) : (
            logs.map((log) => (
              <View key={log.id} style={styles.logItem}>
                <View style={styles.logItemHeader}>
                  <Text style={styles.logItemDate}>{formatDisplayDate(log.work_date)}</Text>
                  {log.minutes_spent ? (
                    <Text style={styles.logItemMinutes}>{log.minutes_spent} min</Text>
                  ) : null}
                </View>

                <Text style={styles.logItemCompleted}>{log.what_completed}</Text>

                {log.blockers ? (
                  <View style={styles.logSubSection}>
                    <Text style={styles.logSubLabel}>Blocker:</Text>
                    <Text style={styles.logSubValue}>{log.blockers}</Text>
                  </View>
                ) : null}

                {log.next_step ? (
                  <View style={styles.logSubSection}>
                    <Text style={styles.logSubLabel}>Next Step:</Text>
                    <Text style={styles.logSubValue}>{log.next_step}</Text>
                  </View>
                ) : null}
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Floating Stride AI Pill for active and paused projects */}
      {project.status === 'active' || project.status === 'paused' ? (
        <StrideAiSidePill category={parsedDesc.displayCategory} projectName={project.name} />
      ) : null}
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
  scrollContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.sm,
    paddingBottom: 110,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  backButton: {
    paddingVertical: theme.spacing.xs,
  },
  backButtonText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  editHeaderButton: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
  },
  editHeaderText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  errorBanner: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  errorBannerText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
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
  metaRow: {
    flexDirection: 'row',
    gap: theme.spacing.xs + 2,
    marginBottom: theme.spacing.sm,
  },
  statusBadge: {
    paddingVertical: 2,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.full,
  },
  statusText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
  },
  categoryBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingVertical: 2,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.full,
  },
  categoryText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.textSecondary,
  },
  projectName: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  projectDesc: {
    fontSize: theme.fontSize.md,
    color: theme.colors.textSecondary,
    lineHeight: 20,
    marginBottom: theme.spacing.md,
  },
  dateInfoBox: {
    flexDirection: 'column',
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingTop: theme.spacing.sm + 2,
    marginTop: theme.spacing.xs,
    gap: theme.spacing.sm,
  },
  dateMetaSection: {
    width: '100%',
  },
  dateMetaLabel: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    marginBottom: 2,
    fontWeight: theme.fontWeight.semiBold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  dateMetaValue: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.text,
    flexWrap: 'wrap',
    lineHeight: 20,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  progressHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  progressScore: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  progressBarTrack: {
    height: 8,
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.full,
    overflow: 'hidden',
    marginVertical: theme.spacing.xs,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.full,
  },
  progressFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: theme.spacing.xs + 2,
  },
  progressSubtext: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
  },
  percentageText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  todayLoggedBox: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
  },
  todayLoggedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
  },
  todayCheckIcon: {
    color: theme.colors.successText,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    marginRight: theme.spacing.xs,
  },
  todayLoggedTitle: {
    color: theme.colors.successText,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
  },
  todayLoggedSummary: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.infoText,
    fontStyle: 'italic',
    marginBottom: theme.spacing.sm,
  },
  pausedNoticeBox: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
  },
  pausedNoticeText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
  },
  logPromptText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.sm,
  },
  logButton: {
    marginTop: theme.spacing.xs,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  controlBtn: {
    flex: 1,
  },
  emptyLogsText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textMuted,
    fontStyle: 'italic',
  },
  logItem: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingVertical: theme.spacing.md,
  },
  logItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.xs,
  },
  logItemDate: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  logItemMinutes: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  logItemCompleted: {
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
    lineHeight: 20,
    marginBottom: theme.spacing.xs,
  },
  logSubSection: {
    marginTop: theme.spacing.xs,
    backgroundColor: theme.colors.surfaceMuted,
    padding: theme.spacing.xs + 2,
    borderRadius: theme.borderRadius.sm,
  },
  logSubLabel: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  logSubValue: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.infoText,
    marginTop: 1,
  },
  errorText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.errorText,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
  },
  retryButton: {
    minWidth: 160,
  },
  pausedCalloutCard: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  abandonedCalloutCard: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  calloutEmoji: {
    fontSize: 26,
  },
  calloutTextWrap: {
    flex: 1,
  },
  calloutTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  calloutSubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  roadblocksHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  roadblocksTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.xs + 2,
    flex: 1,
  },
  roadblocksIcon: {
    fontSize: theme.fontSize.lg,
  },
  roadblockBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
  },
  roadblockBadgeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.semiBold,
  },
  roadblockContentBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  roadblockProblemSection: {
    marginBottom: theme.spacing.sm,
  },
  roadblockSectionLabel: {
    fontSize: 10,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    letterSpacing: 0.6,
    marginBottom: 2,
  },
  roadblockProblemText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    lineHeight: 18,
  },
  roadblockSolutionSection: {
    marginBottom: theme.spacing.xs,
  },
  roadblockSolutionText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  roadblockActionSection: {
    marginTop: theme.spacing.xs,
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
  },
  roadblockActionLabel: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    marginBottom: 2,
  },
  roadblockActionText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.text,
    lineHeight: 16,
  },
  nextTipBtn: {
    alignSelf: 'flex-end',
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.sm,
  },
  nextTipBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  lockedControlBox: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
  },
  lockedControlText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
    lineHeight: 18,
  },
  completedNoticeText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textMuted,
    fontStyle: 'italic',
  },
  streaksContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  streakCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  streakIconWrap: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  streakEmoji: {
    fontSize: 20,
  },
  streakTextWrap: {
    flex: 1,
  },
  streakLabel: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  streakValue: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
    marginTop: 1,
  },
  streakDivider: {
    width: 1,
    height: 36,
    backgroundColor: theme.colors.borderSubtle,
    marginHorizontal: theme.spacing.sm,
  },
  lifecycleControlsWrapper: {
    gap: theme.spacing.md,
  },
  finishProjectBtn: {
    marginTop: theme.spacing.xs,
  },
  completedNoticeBox: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  completedNoticeEmoji: {
    fontSize: 22,
  },
  completedNoticeTextWrap: {
    flex: 1,
  },
  completedNoticeTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.successText,
    marginBottom: 2,
  },
  summaryBtnSmall: {
    marginTop: 0,
    minWidth: 120,
  },
  upcomingNoticeBox: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  upcomingNoticeText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  upcomingNoticeSubtext: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginTop: 4,
  },
  endedNoticeBox: {
    backgroundColor: theme.colors.primarySubtle,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.primaryLight,
  },
  endedNoticeText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.primaryHover,
    marginBottom: theme.spacing.sm,
  },
  completedControlBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  completedNoticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  completedControlText: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  viewSummaryBtn: {
    marginTop: theme.spacing.xs,
  },
  offlineIcon: {
    fontSize: 36,
    marginBottom: theme.spacing.md,
  },
  backLink: {
    marginTop: theme.spacing.md,
    paddingVertical: theme.spacing.xs,
  },
  backLinkText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
});
