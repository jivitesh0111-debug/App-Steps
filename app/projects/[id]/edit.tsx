import React, { useState, useEffect, useRef } from 'react';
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
  updateProject,
  formatProjectDescription,
  parseProjectDescription,
} from '../../../src/features/projects';
import { calculateProjectEndDate, formatDisplayDate } from '../../../src/lib/date-utils';
import {
  getFriendlyErrorMessage,
  isOfflineOrNetworkError,
  OFFLINE_ERROR_MESSAGE,
} from '../../../src/lib/rpc-errors';
import { Button, Input, ConfirmModal } from '../../../src/components/ui';
import { Feather } from '@expo/vector-icons';
import { theme } from '../../../src/theme';
import { Project, ProjectCategory, ProjectStatus } from '../../../src/types';

const CATEGORIES: { label: string; value: ProjectCategory }[] = [
  { label: 'Software / App', value: 'software' },
  { label: 'Open Source', value: 'open_source' },
  { label: 'Learning', value: 'learning' },
  { label: 'Design / Creative', value: 'design' },
  { label: 'Other', value: 'other' },
];

const STATUSES: { label: string; value: ProjectStatus; description: string }[] = [
  { label: 'Active', value: 'active', description: 'Current work can be logged.' },
  { label: 'Paused', value: 'paused', description: 'Challenge paused. Start/end dates remain fixed.' },
  { label: 'Completed', value: 'completed', description: 'Project finished. Historical records preserved.' },
  { label: 'Abandoned', value: 'abandoned', description: 'Stopped working on project.' },
];

export default function EditProjectScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const fieldPositions = useRef<Record<string, number>>({});

  const [project, setProject] = useState<Project | null>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [category, setCategory] = useState<ProjectCategory>('software');
  const [customCategory, setCustomCategory] = useState('');
  const [customCategoryError, setCustomCategoryError] = useState<string | null>(null);
  const [status, setStatus] = useState<ProjectStatus>('active');

  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isAbandonModalVisible, setIsAbandonModalVisible] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scrollToField = (key: string) => {
    const y = fieldPositions.current[key];
    if (typeof y === 'number' && scrollViewRef.current) {
      scrollViewRef.current.scrollTo({ y: Math.max(0, y - 16), animated: true });
    }
  };

  const handleNameChange = (text: string) => {
    setName(text);
    if (nameError && text.trim().length > 0 && text.trim().length <= 80) {
      setNameError(null);
    }
  };

  const handleDescriptionChange = (text: string) => {
    setDescription(text);
    if (descriptionError) {
      const encoded = formatProjectDescription(category, customCategory, text);
      if (!encoded || encoded.length <= 500) {
        setDescriptionError(null);
      }
    }
  };

  const handleCustomCategoryChange = (text: string) => {
    setCustomCategory(text);
    const trimmed = text.trim();
    if (customCategoryError && trimmed.length >= 2 && trimmed.length <= 40) {
      setCustomCategoryError(null);
    }
  };

  const fetchProject = async () => {
    if (!id) return;
    setIsLoading(true);
    try {
      const { project: data, error } = await getProjectById(id);

      if (error || !data) {
        setErrorMessage(getFriendlyErrorMessage(error || 'Project not found.'));
      } else {
        const parsed = parseProjectDescription(data.category, data.description);
        setProject(data);
        setName(data.name);
        setDescription(parsed.cleanDescription);
        setCategory(data.category);
        setCustomCategory(parsed.customCategory || '');
        setStatus(data.status);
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
        const { project: data, error } = await getProjectById(id);
        if (ignore) return;

        if (error || !data) {
          setErrorMessage(getFriendlyErrorMessage(error || 'Project not found.'));
        } else {
          const parsed = parseProjectDescription(data.category, data.description);
          setProject(data);
          setName(data.name);
          setDescription(parsed.cleanDescription);
          setCategory(data.category);
          setCustomCategory(parsed.customCategory || '');
          setStatus(data.status);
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

  const handleSave = async (confirmedAbandon = false) => {
    if (!project) return;
    setErrorMessage(null);
    setNameError(null);
    setCustomCategoryError(null);
    setDescriptionError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      const err = 'Project name is required.';
      setNameError(err);
      scrollToField('name');
      return;
    }
    if (trimmedName.length > 80) {
      const err = 'Project name must not exceed 80 characters.';
      setNameError(err);
      scrollToField('name');
      return;
    }

    if (category === 'other') {
      const trimmedCustom = customCategory.trim();
      if (trimmedCustom.length < 2 || trimmedCustom.length > 40) {
        const err = 'Please specify your category (2 to 40 characters).';
        setCustomCategoryError(err);
        scrollToField('customCategory');
        return;
      }
    }

    const encodedDescription = formatProjectDescription(category, customCategory, description);
    if (encodedDescription && encodedDescription.length > 500) {
      const err = 'Total description (including category specification) must not exceed 500 characters.';
      setDescriptionError(err);
      scrollToField('description');
      return;
    }

    if (status === 'abandoned' && project.status !== 'abandoned' && !confirmedAbandon) {
      setIsAbandonModalVisible(true);
      return;
    }

    setIsSaving(true);
    try {
      const { project: updated, error } = await updateProject(project.id, {
        name: trimmedName,
        description: encodedDescription,
        category,
        status,
      });

      if (error || !updated) {
        setErrorMessage(getFriendlyErrorMessage(error));
        setIsSaving(false);
        return;
      }

      router.replace(`/projects/${project.id}`);
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err));
      setIsSaving(false);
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
          <Text style={styles.errorBannerText} maxFontSizeMultiplier={1.3}>
            {isOffline ? OFFLINE_ERROR_MESSAGE : errorMessage || 'Project could not be found.'}
          </Text>
          <Button
            title="Retry"
            onPress={fetchProject}
            style={styles.retryBtn}
          />
          <TouchableOpacity
            style={styles.backLink}
            onPress={() => router.replace('/')}
          >
            <Text style={styles.backLinkText} maxFontSizeMultiplier={1.3}>← Back to Dashboard</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (project.status === 'completed') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Feather name="award" size={40} color={theme.colors.primary} style={{ marginBottom: 12 }} />
          <Text style={styles.statusScreenTitle} maxFontSizeMultiplier={1.3}>Challenge Completed</Text>
          <Text style={styles.statusScreenDesc} maxFontSizeMultiplier={1.3}>
            This project has been completed and locked. Completed challenges cannot be edited.
          </Text>
          <Button
            title="View Summary"
            variant="primary"
            onPress={() => router.replace(`/projects/${project.id}/summary`)}
            style={styles.statusActionBtn}
          />
          <TouchableOpacity
            style={styles.backLink}
            onPress={() => router.replace(`/projects/${project.id}`)}
          >
            <Text style={styles.backLinkText} maxFontSizeMultiplier={1.3}>Back to Project Details</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (project.status === 'abandoned') {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerContainer}>
          <Feather name="x-circle" size={40} color={theme.colors.error} style={{ marginBottom: 12 }} />
          <Text style={styles.statusScreenTitle} maxFontSizeMultiplier={1.3}>Challenge Abandoned</Text>
          <Text style={styles.statusScreenDesc} maxFontSizeMultiplier={1.3}>
            This project was abandoned and is permanently locked. It cannot be edited.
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

  const endDate = calculateProjectEndDate(project.start_date, project.duration_days);

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={() => router.back()}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Cancel editing"
            >
              <Text style={styles.backButtonText} maxFontSizeMultiplier={1.3}>← Cancel</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle} maxFontSizeMultiplier={1.3}>Edit Project</Text>
            <View style={styles.headerSpacer} />
          </View>

          {/* Immutable attributes context */}
          <View style={styles.readOnlyCard}>
            <Text style={styles.readOnlyTitle} maxFontSizeMultiplier={1.3}>Challenge Window (Locked)</Text>
            <Text style={styles.readOnlyText} maxFontSizeMultiplier={1.3}>
              Duration: <Text style={styles.boldText}>{project.duration_days} Days</Text> •{' '}
              {formatDisplayDate(project.start_date)} to {formatDisplayDate(endDate)} ({project.timezone_name})
            </Text>
            <Text style={styles.readOnlySubtext} maxFontSizeMultiplier={1.3}>
              Start date, duration, and timezone cannot be changed after project creation.
            </Text>
          </View>

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText} maxFontSizeMultiplier={1.3}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Project Name */}
          <View
            onLayout={(e) => {
              fieldPositions.current['name'] = e.nativeEvent.layout.y;
            }}
          >
            <Input
              label="Project Name *"
              value={name}
              onChangeText={handleNameChange}
              maxLength={80}
              placeholder="Project Name"
              error={nameError}
            />
          </View>

          {/* Description */}
          <View
            onLayout={(e) => {
              fieldPositions.current['description'] = e.nativeEvent.layout.y;
            }}
          >
            <Input
              label="Description (optional)"
              value={description}
              onChangeText={handleDescriptionChange}
              maxLength={500}
              multiline
              numberOfLines={3}
              style={styles.textArea}
              placeholder="Description"
              error={descriptionError}
            />
            <View style={styles.specificityTipBox}>
              <Feather name="info" size={14} color={theme.colors.textSecondary} style={{ marginRight: 6, marginTop: 2 }} />
              <Text style={styles.specificityTipText} maxFontSizeMultiplier={1.3}>
                Tip: Be specific about your stack, goal, and workflow so your roadblock solutions and daily guidance are narrowly tailored instead of generic.
              </Text>
            </View>
          </View>

          {/* Category */}
          <View
            style={styles.fieldSection}
            onLayout={(e) => {
              fieldPositions.current['category'] = e.nativeEvent.layout.y;
            }}
          >
            <Text style={styles.fieldLabel} maxFontSizeMultiplier={1.3}>Category</Text>
            <View style={styles.pillContainer}>
              {CATEGORIES.map((cat) => {
                const isSelected = category === cat.value;
                return (
                  <TouchableOpacity
                    key={cat.value}
                    style={[styles.pill, isSelected && styles.pillSelected]}
                    onPress={() => {
                      setCategory(cat.value);
                      if (cat.value !== 'other') {
                        setCustomCategoryError(null);
                      }
                    }}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[styles.pillText, isSelected && styles.pillTextSelected]}
                      maxFontSizeMultiplier={1.3}
                    >
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {category === 'other' ? (
              <View
                style={styles.customCategoryWrapper}
                onLayout={(e) => {
                  fieldPositions.current['customCategory'] =
                    (fieldPositions.current['category'] || 0) + e.nativeEvent.layout.y;
                }}
              >
                <Input
                  label="Specify your category *"
                  placeholder="e.g. Marathon Training"
                  value={customCategory}
                  onChangeText={handleCustomCategoryChange}
                  maxLength={40}
                  helperText={customCategoryError ? undefined : '2 to 40 characters'}
                  error={customCategoryError}
                  autoFocus
                />
                <View style={styles.specificityTipBox}>
                  <Feather name="info" size={14} color={theme.colors.textSecondary} style={{ marginRight: 6, marginTop: 2 }} />
                  <Text style={styles.specificityTipText} maxFontSizeMultiplier={1.3}>
                    Tip: Be specific about your stack, goal, and workflow so your roadblock solutions and daily guidance are narrowly tailored instead of generic.
                  </Text>
                </View>
              </View>
            ) : null}
          </View>

          {/* Status */}
          <View style={styles.fieldSection}>
            <Text style={styles.fieldLabel} maxFontSizeMultiplier={1.3}>Project Status</Text>
            <View style={styles.statusList}>
              {STATUSES.map((st) => {
                const isSelected = status === st.value;
                return (
                  <TouchableOpacity
                    key={st.value}
                    style={[
                      styles.statusOption,
                      isSelected && styles.statusOptionSelected,
                    ]}
                    onPress={() => setStatus(st.value)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.statusOptionHeader}>
                      <View style={[styles.radioCircle, isSelected && styles.radioCircleSelected]}>
                        {isSelected ? <View style={styles.radioInner} /> : null}
                      </View>
                      <Text
                        style={[
                          styles.statusOptionLabel,
                          isSelected && styles.statusOptionLabelSelected,
                        ]}
                        maxFontSizeMultiplier={1.3}
                      >
                        {st.label}
                      </Text>
                    </View>
                    <Text style={styles.statusOptionDesc} maxFontSizeMultiplier={1.3}>{st.description}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Permanent Abandonment Warning Note when abandoned is selected */}
            {status === 'abandoned' ? (
              <View style={styles.abandonWarningBox}>
                <Feather name="alert-triangle" size={16} color={theme.colors.error} style={{ marginTop: 2 }} />
                <Text style={styles.abandonWarningText} maxFontSizeMultiplier={1.3}>
                  Warning: Abandoning a project is permanent. Once abandoned, this challenge is locked and cannot be reopened, resumed, or reused.
                </Text>
              </View>
            ) : null}
          </View>

          {/* Save Button */}
          <View style={styles.actionContainer}>
            <Button
              title="Save Changes"
              onPress={() => handleSave(false)}
              isLoading={isSaving}
              variant="primary"
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Abandon Project Themed Confirmation Modal */}
      <ConfirmModal
        visible={isAbandonModalVisible}
        title="Abandon Project Permanently?"
        description="Once you abandon this project, you cannot reopen or reuse it. Are you sure?"
        confirmText="Abandon Project"
        confirmVariant="destructive"
        isLoading={isSaving}
        onCancel={() => setIsAbandonModalVisible(false)}
        onConfirm={async () => {
          setIsAbandonModalVisible(false);
          await handleSave(true);
        }}
      />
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
    paddingBottom: theme.spacing.xxxl + 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.lg,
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
  readOnlyCard: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  readOnlyTitle: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  readOnlyText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    lineHeight: 18,
  },
  readOnlySubtext: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
    marginTop: 4,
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
    marginBottom: theme.spacing.lg,
  },
  errorBannerText: {
    color: theme.colors.errorText,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
    paddingTop: theme.spacing.sm,
  },
  fieldSection: {
    marginVertical: theme.spacing.sm,
  },
  fieldLabel: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.infoText,
    marginBottom: theme.spacing.sm,
  },
  pillContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs + 2,
  },
  pill: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.full,
    paddingVertical: theme.spacing.xs + 2,
    paddingHorizontal: theme.spacing.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  pillSelected: {
    backgroundColor: theme.colors.primaryLight,
    borderColor: theme.colors.primary,
  },
  pillText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  pillTextSelected: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  customCategoryWrapper: {
    marginTop: theme.spacing.sm,
  },
  statusList: {
    gap: theme.spacing.sm,
  },
  statusOption: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  statusOptionSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySubtle,
  },
  statusOptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  radioCircle: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: theme.spacing.sm,
  },
  radioCircleSelected: {
    borderColor: theme.colors.primary,
  },
  radioInner: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.primary,
  },
  statusOptionLabel: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  statusOptionLabelSelected: {
    color: theme.colors.primary,
  },
  statusOptionDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginLeft: 26,
  },
  actionContainer: {
    marginTop: theme.spacing.xl,
  },
  backBtn: {
    minWidth: 160,
    marginTop: theme.spacing.md,
  },
  specificityTipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    marginTop: 2,
    marginBottom: theme.spacing.sm,
  },
  specificityTipText: {
    flex: 1,
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 17,
  },
  abandonWarningBox: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    backgroundColor: '#FEF2F2',
    borderColor: '#F87171',
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    marginTop: theme.spacing.sm,
  },
  abandonWarningText: {
    flex: 1,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semiBold,
    color: '#991B1B',
    lineHeight: 18,
  },
  lockedAbandonNotice: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.border,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm + 2,
    marginBottom: theme.spacing.sm,
  },
  lockedAbandonText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
    lineHeight: 18,
  },
  statusOptionDisabled: {
    opacity: 0.4,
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
