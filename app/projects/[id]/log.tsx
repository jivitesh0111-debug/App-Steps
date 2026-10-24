import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import {
  getProjectById,
  saveDailyLog,
  getTodayLog,
  getProjectLogs,
  parseProjectDescription,
} from '../../../src/features/projects';
import { getSuggestionsForCategory } from '../../../src/lib/project-suggestions';
import {
  getProjectTodayDate,
  formatDisplayDate,
  calculateProjectEndDate,
} from '../../../src/lib/date-utils';
import {
  getFriendlyErrorMessage,
  isOfflineOrNetworkError,
  OFFLINE_ERROR_MESSAGE,
} from '../../../src/lib/rpc-errors';
import { Button, Input } from '../../../src/components/ui';
import { theme } from '../../../src/theme';
import { Project, DailyLog } from '../../../src/types';

export default function DailyLogScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [project, setProject] = useState<Project | null>(null);
  const [existingLog, setExistingLog] = useState<DailyLog | null>(null);
  const [historyLogs, setHistoryLogs] = useState<DailyLog[]>([]);

  const [whatCompleted, setWhatCompleted] = useState('');
  const [blockers, setBlockers] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [minutesSpent, setMinutesSpent] = useState('');
  const [tipIndex, setTipIndex] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const fetchData = async () => {
    if (!id) return;
    setIsLoading(true);

    try {
      const { project: proj, error: projErr } = await getProjectById(id);

      if (projErr || !proj) {
        setErrorMessage(getFriendlyErrorMessage(projErr || 'Project not found.'));
        setIsLoading(false);
        return;
      }

      setProject(proj);
      const today = getProjectTodayDate(proj.timezone_name);

      const [todayRes, historyRes] = await Promise.all([
        getTodayLog(proj.id, today),
        getProjectLogs(proj.id),
      ]);

      setErrorMessage(null);
      if (todayRes.log) {
        setExistingLog(todayRes.log);
        setWhatCompleted(todayRes.log.what_completed);
        setBlockers(todayRes.log.blockers || '');
        setNextStep(todayRes.log.next_step || '');
        setMinutesSpent(
          todayRes.log.minutes_spent !== null && todayRes.log.minutes_spent !== undefined
            ? String(todayRes.log.minutes_spent)
            : ''
        );
      }

      if (historyRes.logs) {
        setHistoryLogs(historyRes.logs);
      }
    } catch (err) {
      setErrorMessage(getFriendlyErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let ignore = false;

    async function load() {
      if (!id) return;
      try {
        const { project: proj, error: projErr } = await getProjectById(id);
        if (ignore) return;

        if (projErr || !proj) {
          setErrorMessage(getFriendlyErrorMessage(projErr || 'Project not found.'));
          setIsLoading(false);
          return;
        }

        setProject(proj);
        const today = getProjectTodayDate(proj.timezone_name);

        const [todayRes, historyRes] = await Promise.all([
          getTodayLog(proj.id, today),
          getProjectLogs(proj.id),
        ]);
        if (ignore) return;

        setErrorMessage(null);
        if (todayRes.log) {
          setExistingLog(todayRes.log);
          setWhatCompleted(todayRes.log.what_completed);
          setBlockers(todayRes.log.blockers || '');
          setNextStep(todayRes.log.next_step || '');
          setMinutesSpent(
            todayRes.log.minutes_spent !== null && todayRes.log.minutes_spent !== undefined
              ? String(todayRes.log.minutes_spent)
              : ''
          );
        }

        if (historyRes.logs) {
          setHistoryLogs(historyRes.logs);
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

    load();

    return () => {
      ignore = true;
    };
  }, [id]);

  const handleSubmit = async () => {
    if (!project) return;
    setErrorMessage(null);
    setSuccessMessage(null);

    const trimmedCompleted = whatCompleted.trim();
    if (trimmedCompleted.length < 10) {
      setErrorMessage('Please describe what you completed (at least 10 characters).');
      return;
    }
    if (trimmedCompleted.length > 2000) {
      setErrorMessage('Completion summary must not exceed 2,000 characters.');
      return;
    }

    if (blockers.length > 1000) {
      setErrorMessage('Blockers must not exceed 1,000 characters.');
      return;
    }

    if (nextStep.length > 1000) {
      setErrorMessage('Next step must not exceed 1,000 characters.');
      return;
    }

    let parsedMinutes: number | null = null;
    if (minutesSpent.trim()) {
      const num = parseInt(minutesSpent.trim(), 10);
      if (isNaN(num) || num < 0 || num > 1440) {
        setErrorMessage('Minutes spent must be a number between 0 and 1,440 (24 hours).');
        return;
      }
      parsedMinutes = num;
    }

    const todayDate = getProjectTodayDate(project.timezone_name);

    setIsSubmitting(true);
    try {
      const { log, error } = await saveDailyLog({
        projectId: project.id,
        workDate: todayDate,
        whatCompleted: trimmedCompleted,
        blockers: blockers.trim() || null,
        nextStep: nextStep.trim() || null,
        minutesSpent: parsedMinutes,
      });

      if (error || !log) {
        setErrorMessage(getFriendlyErrorMessage(error));
        setIsSubmitting(false);
        return;
      }

      setSuccessMessage('Daily log saved successfully!');
      setExistingLog(log);

      // Refresh log history list
      const { logs } = await getProjectLogs(project.id);
      if (logs) {
        setHistoryLogs(logs);
      }

      // Briefly pause to show success, then navigate back
      setTimeout(() => {
        router.replace(`/projects/${project.id}`);
      }, 700);
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err));
      setIsSubmitting(false);
    }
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
          <Text style={styles.errorBannerText}>
            {isOffline ? OFFLINE_ERROR_MESSAGE : errorMessage || 'Project could not be found.'}
          </Text>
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

  const todayDate = getProjectTodayDate(project.timezone_name);
  const endDate = calculateProjectEndDate(project.start_date, project.duration_days);

  if (project.status === 'completed') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Text style={styles.statusEmoji}>🏆</Text>
          <Text style={styles.statusScreenTitle}>Challenge Completed</Text>
          <Text style={styles.statusScreenDesc}>
            This project has been completed! Daily logs can no longer be recorded or edited.
          </Text>
          <Button
            title="View Challenge Summary"
            variant="primary"
            onPress={() => router.replace(`/projects/${project.id}/summary`)}
            style={styles.statusActionBtn}
          />
          <TouchableOpacity
            style={styles.backLink}
            onPress={() => router.replace(`/projects/${project.id}`)}
          >
            <Text style={styles.backLinkText}>← Back to Project Details</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (project.status === 'abandoned') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Text style={styles.statusEmoji}>🛑</Text>
          <Text style={styles.statusScreenTitle}>Challenge Abandoned</Text>
          <Text style={styles.statusScreenDesc}>
            This project has been abandoned. Daily logs are no longer accepted.
          </Text>
          <Button
            title="Back to Dashboard"
            onPress={() => router.replace('/')}
            style={styles.statusActionBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (todayDate < project.start_date) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Text style={styles.statusEmoji}>📅</Text>
          <Text style={styles.statusScreenTitle}>
            Starts on {formatDisplayDate(project.start_date)}
          </Text>
          <Text style={styles.statusScreenDesc}>
            This challenge hasn&apos;t started yet. Daily logging will open on the project start date.
          </Text>
          <Button
            title="Back to Project Details"
            onPress={() => router.replace(`/projects/${project.id}`)}
            style={styles.statusActionBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (todayDate > endDate && project.status === 'active') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Text style={styles.statusEmoji}>🏁</Text>
          <Text style={styles.statusScreenTitle}>Challenge Window Ended</Text>
          <Text style={styles.statusScreenDesc}>
            Challenge ended. Finish your project to see your summary.
          </Text>
          <Button
            title="Finish Project"
            variant="primary"
            onPress={() => router.replace(`/projects/${project.id}`)}
            style={styles.statusActionBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (project.status === 'paused') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Text style={styles.statusEmoji}>⏸️</Text>
          <Text style={styles.statusScreenTitle}>Project Paused</Text>
          <Text style={styles.statusScreenDesc}>
            Project is paused. Resume the project from the project details screen to record your daily log.
          </Text>
          <Button
            title="Back to Project Details"
            onPress={() => router.replace(`/projects/${project.id}`)}
            style={styles.statusActionBtn}
          />
        </View>
      </SafeAreaView>
    );
  }

  const trimmedLength = whatCompleted.trim().length;
  const parsedDesc = parseProjectDescription(project.category, project.description);
  const suggestions = getSuggestionsForCategory(project.category, parsedDesc.customCategory);
  const quickTip = suggestions.length > 0 ? suggestions[tipIndex % suggestions.length] : null;

  const handleCycleTip = () => {
    if (suggestions.length === 0) return;
    setTipIndex((prev) => (prev + 1) % suggestions.length);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Text style={styles.backButtonText}>← Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle}>Daily Log</Text>
            <View style={styles.headerSpacer} />
          </View>

          {/* Project & Date Context */}
          <View style={styles.contextBanner}>
            <Text style={styles.contextProjectName}>{project.name}</Text>
            <Text style={styles.contextDateText}>
              Logging for today: <Text style={styles.boldText}>{formatDisplayDate(todayDate)}</Text>{' '}
              ({project.timezone_name})
            </Text>
          </View>

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Success Banner */}
          {successMessage ? (
            <View style={styles.successBanner}>
              <Text style={styles.successBannerText}>{successMessage}</Text>
            </View>
          ) : null}

          {/* What Completed (Required) */}
          <View style={styles.inputGroup}>
            <Input
              label="What did you complete today? *"
              placeholder="Describe your progress (at least 10 characters)..."
              value={whatCompleted}
              onChangeText={setWhatCompleted}
              maxLength={2000}
              multiline
              numberOfLines={4}
              style={styles.textArea}
              autoFocus={!existingLog}
            />
            <Text
              style={[
                styles.charCounter,
                trimmedLength < 10 && whatCompleted.length > 0 && styles.charCounterWarning,
              ]}
            >
              {trimmedLength}/2000 (minimum 10 characters)
            </Text>
          </View>

          {/* Blockers (Optional) */}
          <Input
            label="What blocked you? (optional)"
            placeholder="Any obstacles or blockers encountered today?"
            value={blockers}
            onChangeText={setBlockers}
            maxLength={1000}
            multiline
            numberOfLines={2}
            style={styles.textAreaSmall}
          />

          {/* Quick Unblocking Tip */}
          {quickTip ? (
            <View style={styles.blockerTipBox}>
              <View style={styles.blockerTipHeader}>
                <View style={styles.blockerTipTitleRow}>
                  <Text style={styles.blockerTipIcon}>💡</Text>
                  <Text style={styles.blockerTipCategory}>
                    {parsedDesc.displayCategory} Quick Unblocking Tip:
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleCycleTip}
                  style={styles.cycleTipBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Next unblocking tip"
                >
                  <Text style={styles.cycleTipText}>Next ↻</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.blockerTipText}>{quickTip.solution}</Text>
              {quickTip.actionableStep ? (
                <Text style={styles.blockerTipActionText}>
                  Action: {quickTip.actionableStep}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Next Step (Optional) */}
          <Input
            label="What is your next step? (optional)"
            placeholder="What will you work on next?"
            value={nextStep}
            onChangeText={setNextStep}
            maxLength={1000}
            multiline
            numberOfLines={2}
            style={styles.textAreaSmall}
          />

          {/* Minutes Spent (Optional) */}
          <Input
            label="Minutes spent (optional)"
            placeholder="e.g. 60"
            value={minutesSpent}
            onChangeText={setMinutesSpent}
            keyboardType="number-pad"
            maxLength={4}
            helperText="Personal metric only; never used for ranking."
          />

          {/* Action Button */}
          <View style={styles.actionContainer}>
            <Button
              title={existingLog ? 'Update Daily Log' : 'Save Daily Log'}
              onPress={handleSubmit}
              isLoading={isSubmitting}
              variant="primary"
            />
          </View>

          {/* Past Log History Section (Read-Only) */}
          <View style={styles.historySection}>
            <Text style={styles.historySectionTitle}>
              Log History ({historyLogs.length})
            </Text>

            {historyLogs.length === 0 ? (
              <Text style={styles.emptyHistoryText}>No past logs for this project yet.</Text>
            ) : (
              historyLogs.map((log) => (
                <View key={log.id} style={styles.historyCard}>
                  <View style={styles.historyHeader}>
                    <Text style={styles.historyDate}>{formatDisplayDate(log.work_date)}</Text>
                    {log.minutes_spent ? (
                      <Text style={styles.historyMinutes}>{log.minutes_spent} min</Text>
                    ) : null}
                  </View>

                  <Text style={styles.historyCompleted}>{log.what_completed}</Text>

                  {log.blockers ? (
                    <View style={styles.historySub}>
                      <Text style={styles.historySubLabel}>Blocker:</Text>
                      <Text style={styles.historySubValue}>{log.blockers}</Text>
                    </View>
                  ) : null}

                  {log.next_step ? (
                    <View style={styles.historySub}>
                      <Text style={styles.historySubLabel}>Next Step:</Text>
                      <Text style={styles.historySubValue}>{log.next_step}</Text>
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing.xl,
    paddingTop: theme.spacing.md,
    paddingBottom: theme.spacing.xxxl,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  backButton: {
    paddingVertical: theme.spacing.xs,
    paddingRight: theme.spacing.sm,
  },
  backButtonText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.semiBold,
  },
  screenTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  headerSpacer: {
    width: 60,
  },
  contextBanner: {
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  contextProjectName: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 2,
  },
  contextDateText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.infoText,
  },
  boldText: {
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
  successBanner: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  successBannerText: {
    color: theme.colors.successText,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
  },
  inputGroup: {
    marginBottom: theme.spacing.xs,
  },
  textArea: {
    height: 100,
    textAlignVertical: 'top',
    paddingTop: theme.spacing.sm,
  },
  textAreaSmall: {
    height: 64,
    textAlignVertical: 'top',
    paddingTop: theme.spacing.sm,
  },
  charCounter: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    textAlign: 'right',
    marginTop: 2,
  },
  charCounterWarning: {
    color: theme.colors.error,
  },
  actionContainer: {
    marginTop: theme.spacing.lg,
    marginBottom: theme.spacing.xxl,
  },
  historySection: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingTop: theme.spacing.lg,
  },
  historySectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  emptyHistoryText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textMuted,
    fontStyle: 'italic',
  },
  historyCard: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.xs,
  },
  historyDate: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  historyMinutes: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  historyCompleted: {
    fontSize: theme.fontSize.md,
    color: theme.colors.text,
    lineHeight: 20,
    marginBottom: theme.spacing.xs,
  },
  historySub: {
    marginTop: theme.spacing.xs,
    backgroundColor: theme.colors.surfaceMuted,
    padding: theme.spacing.xs + 2,
    borderRadius: theme.borderRadius.sm,
  },
  historySubLabel: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  historySubValue: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.infoText,
    marginTop: 1,
  },
  backBtn: {
    minWidth: 160,
    marginTop: theme.spacing.md,
  },
  blockerTipBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm + 2,
    marginTop: -theme.spacing.xs,
    marginBottom: theme.spacing.md,
  },
  blockerTipHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  blockerTipTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  blockerTipIcon: {
    fontSize: theme.fontSize.sm,
  },
  blockerTipCategory: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  cycleTipBtn: {
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  cycleTipText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.medium,
  },
  blockerTipText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 18,
  },
  blockerTipActionText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.text,
    fontWeight: theme.fontWeight.medium,
    marginTop: 4,
    lineHeight: 16,
  },
  statusEmoji: {
    fontSize: 40,
    marginBottom: theme.spacing.md,
  },
  statusScreenTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    textAlign: 'center',
    marginBottom: theme.spacing.xs,
  },
  statusScreenDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
    lineHeight: 20,
    maxWidth: 320,
  },
  statusActionBtn: {
    minWidth: 200,
  },
  retryBtn: {
    minWidth: 160,
    marginTop: theme.spacing.md,
  },
  backLink: {
    marginTop: theme.spacing.lg,
    paddingVertical: theme.spacing.xs,
  },
  backLinkText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
});
