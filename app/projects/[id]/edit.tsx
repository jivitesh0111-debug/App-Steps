/**
 * app/projects/[id]/edit.tsx
 * Edit Project Screen for App Steps:
 * - Adheres strictly to App Steps Design Rules:
 *   - Themed canvas: colors.bg (#000000 Pure-Black Dark / #F5F5F0 Light).
 *   - 24dp horizontal padding, clean open section hierarchy.
 *   - Top header with >= 48x48dp back button (Feather arrow-left).
 *   - Read-only challenge window card (duration, dates, timezone locked).
 *   - AppInput fields with Code Blue focus border.
 *   - Selectable category pills in Lilac (#C5A5FF) when active.
 *   - Project status radio cards with Acid Lime (#C6F36B) active state.
 *   - Coral alert banner for permanent abandonment warning.
 *   - Primary CTA in Acid Lime ("Save Changes").
 *   - Themed ConfirmModal for permanent abandonment confirmation.
 *   - ZERO emojis anywhere.
 */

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
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Feather } from '@expo/vector-icons';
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
import { AppButton, AppInput, AppCard, ConfirmModal } from '../../../src/components/ui';
import { useTheme } from '../../../src/context/ThemeContext';
import { useErrorScroll } from '../../../src/hooks/useErrorScroll';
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
  const { colors, typography, isDark } = useTheme();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(errorMessage);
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

  const scrollToField = (key: string) => {
    scrollToError(key);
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
        scrollToError();
        setIsSaving(false);
        return;
      }

      if (status === 'abandoned') {
        router.replace(`/projects/${project.id}/abandoned`);
      } else if (status === 'completed') {
        router.replace({ pathname: '/projects/[id]/summary', params: { id: project.id, celebrate: '1' } });
      } else {
        router.replace(`/projects/${project.id}`);
      }
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err));
      scrollToError();
      setIsSaving(false);
    }
  };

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
    const isOffline = isOfflineOrNetworkError(errorMessage);
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <Text
            style={[styles.errorScreenText, { color: colors.coral, fontFamily: typography.fontFamilies.medium }]}
            maxFontSizeMultiplier={1.3}
          >
            {isOffline ? OFFLINE_ERROR_MESSAGE : errorMessage || 'Project could not be found.'}
          </Text>
          <View style={styles.retryWrap}>
            <AppButton
              title="Retry"
              variant="secondary"
              onPress={fetchProject}
            />
          </View>
          <Pressable
            style={styles.backLink}
            onPress={() => router.replace('/')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.backLinkText, { color: colors.blue, fontFamily: typography.fontFamilies.semiBold }]} maxFontSizeMultiplier={1.3}>
              Back to Dashboard
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (project.status === 'completed') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <View style={[styles.statusIconWrap, { backgroundColor: colors.limeSoft }]}>
            <Feather name="award" size={32} color={colors.lime} />
          </View>
          <Text style={[styles.statusScreenTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]} maxFontSizeMultiplier={1.3}>
            Challenge Completed
          </Text>
          <Text style={[styles.statusScreenDesc, { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular }]} maxFontSizeMultiplier={1.3}>
            This project has been completed and locked. Completed challenges cannot be edited.
          </Text>
          <View style={styles.statusActionWrap}>
            <AppButton
              title="View Summary"
              variant="primary"
              size="lg"
              onPress={() => router.replace(`/projects/${project.id}/summary`)}
            />
          </View>
          <Pressable
            style={styles.backLink}
            onPress={() => router.replace(`/projects/${project.id}`)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={[styles.backLinkText, { color: colors.blue, fontFamily: typography.fontFamilies.semiBold }]} maxFontSizeMultiplier={1.3}>
              Back to Project Details
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (project.status === 'abandoned') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <View style={styles.centerContainer}>
          <View style={[styles.statusIconWrap, { backgroundColor: colors.coralSoft }]}>
            <Feather name="x-circle" size={32} color={colors.coral} />
          </View>
          <Text style={[styles.statusScreenTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]} maxFontSizeMultiplier={1.3}>
            Challenge Abandoned
          </Text>
          <Text style={[styles.statusScreenDesc, { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular }]} maxFontSizeMultiplier={1.3}>
            This project was abandoned and is permanently locked. It cannot be edited.
          </Text>
          <View style={styles.statusActionWrap}>
            <AppButton
              title="Back to Dashboard"
              variant="secondary"
              size="lg"
              onPress={() => router.replace('/')}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const endDate = calculateProjectEndDate(project.start_date, project.duration_days);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header Bar */}
        <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
          <Pressable
            onPress={() => router.back()}
            style={styles.headerBackBtn}
            accessibilityRole="button"
            accessibilityLabel="Cancel editing"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="arrow-left" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text
            style={[styles.headerTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold }]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
          >
            Edit Project
          </Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Immutable attributes context */}
          <AppCard variant="tinted" style={styles.readOnlyCard}>
            <Text
              style={[
                styles.readOnlyTitle,
                { color: colors.textTertiary, fontFamily: typography.fontFamilies.bold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              CHALLENGE WINDOW (LOCKED)
            </Text>
            <Text
              style={[
                styles.readOnlyText,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.regular },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Duration: <Text style={{ fontFamily: typography.fontFamilies.bold }}>{project.duration_days} Days</Text> •{' '}
              {formatDisplayDate(project.start_date)} to {formatDisplayDate(endDate)} ({project.timezone_name})
            </Text>
            <Text
              style={[
                styles.readOnlySubtext,
                { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Start date, duration, and timezone cannot be changed after project creation.
            </Text>
          </AppCard>

          {/* Error Banner */}
          {errorMessage ? (
            <View
              onLayout={registerErrorY}
              style={[
                styles.errorBanner,
                { backgroundColor: colors.coralSoft, borderColor: colors.coral },
              ]}
            >
              <Feather name="alert-circle" size={16} color={colors.coral} style={{ marginRight: 8 }} />
              <Text
                style={[
                  styles.errorBannerText,
                  { color: colors.coral, fontFamily: typography.fontFamilies.medium },
                ]}
                maxFontSizeMultiplier={1.3}
              >
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {/* Project Name */}
          <View
            style={styles.fieldSection}
            onLayout={(e) => {
              const y = e.nativeEvent.layout.y;
              fieldPositions.current['name'] = y;
              registerErrorY('name', y);
            }}
          >
            <AppInput
              label="Project Name *"
              value={name}
              onChangeText={handleNameChange}
              maxLength={80}
              placeholder="Project Name"
              error={nameError}
              focusAccent="blue"
            />
          </View>

          {/* Description */}
          <View
            style={styles.fieldSection}
            onLayout={(e) => {
              const y = e.nativeEvent.layout.y;
              fieldPositions.current['description'] = y;
              registerErrorY('description', y);
            }}
          >
            <AppInput
              label="Description (optional)"
              value={description}
              onChangeText={handleDescriptionChange}
              maxLength={500}
              multiline
              numberOfLines={3}
              placeholder="What are you building or committing to?"
              error={descriptionError}
              focusAccent="blue"
            />
            <View
              style={[
                styles.specificityTipBox,
                { backgroundColor: colors.surfaceTint, borderColor: colors.border },
              ]}
            >
              <Feather name="info" size={14} color={colors.blue} style={{ marginRight: 6, marginTop: 2 }} />
              <Text
                style={[
                  styles.specificityTipText,
                  { color: colors.textSecondary, fontFamily: typography.fontFamilies.regular },
                ]}
                maxFontSizeMultiplier={1.3}
              >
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
            <Text
              style={[
                styles.fieldLabel,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Category
            </Text>

            <View style={styles.pillContainer}>
              {CATEGORIES.map((cat) => {
                const isSelected = category === cat.value;
                return (
                  <TouchableOpacity
                    key={cat.value}
                    style={[
                      styles.pill,
                      {
                        backgroundColor: isSelected ? colors.lilacSoft : colors.surfaceTint,
                        borderColor: isSelected ? colors.lilac : colors.border,
                      },
                    ]}
                    onPress={() => {
                      setCategory(cat.value);
                      if (cat.value !== 'other') {
                        setCustomCategoryError(null);
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={cat.label}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        {
                          color: isSelected
                            ? (isDark ? colors.lilac : '#6D28D9')
                            : colors.textSecondary,
                          fontFamily: isSelected
                            ? typography.fontFamilies.bold
                            : typography.fontFamilies.medium,
                        },
                      ]}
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
                  const y = (fieldPositions.current['category'] || 0) + e.nativeEvent.layout.y;
                  fieldPositions.current['customCategory'] = y;
                  registerErrorY('customCategory', y);
                }}
              >
                <AppInput
                  label="Specify your category *"
                  placeholder="e.g. Marathon Training"
                  value={customCategory}
                  onChangeText={handleCustomCategoryChange}
                  maxLength={40}
                  helperText={customCategoryError ? undefined : '2 to 40 characters'}
                  error={customCategoryError}
                  focusAccent="blue"
                  autoFocus
                />
              </View>
            ) : null}
          </View>

          {/* Status */}
          <View style={styles.fieldSection}>
            <Text
              style={[
                styles.fieldLabel,
                { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
              ]}
              maxFontSizeMultiplier={1.3}
            >
              Project Status
            </Text>
            <View style={styles.statusList}>
              {STATUSES.map((st) => {
                const isSelected = status === st.value;
                return (
                  <TouchableOpacity
                    key={st.value}
                    style={[
                      styles.statusOption,
                      {
                        backgroundColor: isSelected
                          ? (isDark ? '#1F2913' : '#F4FCE8')
                          : colors.surface,
                        borderColor: isSelected ? colors.lime : colors.border,
                      },
                    ]}
                    onPress={() => setStatus(st.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isSelected }}
                    activeOpacity={0.8}
                  >
                    <View style={styles.statusOptionHeader}>
                      <View
                        style={[
                          styles.radioCircle,
                          { borderColor: isSelected ? colors.lime : colors.border },
                        ]}
                      >
                        {isSelected ? (
                          <View
                            style={[
                              styles.radioInner,
                              { backgroundColor: colors.lime },
                            ]}
                          />
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.statusOptionLabel,
                          {
                            color: colors.textPrimary,
                            fontFamily: typography.fontFamilies.bold,
                          },
                        ]}
                        maxFontSizeMultiplier={1.3}
                      >
                        {st.label}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.statusOptionDesc,
                        {
                          color: colors.textSecondary,
                          fontFamily: typography.fontFamilies.regular,
                        },
                      ]}
                      maxFontSizeMultiplier={1.3}
                    >
                      {st.description}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Permanent Abandonment Warning Note when abandoned is selected */}
            {status === 'abandoned' ? (
              <View
                style={[
                  styles.abandonWarningBox,
                  { backgroundColor: colors.coralSoft, borderColor: colors.coral },
                ]}
              >
                <Feather name="alert-triangle" size={16} color={colors.coral} style={{ marginTop: 2, marginRight: 8 }} />
                <Text
                  style={[
                    styles.abandonWarningText,
                    { color: colors.coral, fontFamily: typography.fontFamilies.semiBold },
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  Warning: Abandoning a project is permanent. Once abandoned, this challenge is locked and cannot be reopened, resumed, or reused.
                </Text>
              </View>
            ) : null}
          </View>

          {/* Save Button */}
          <View style={styles.actionContainer}>
            <AppButton
              title="Save Changes"
              onPress={() => handleSave(false)}
              isLoading={isSaving}
              variant="primary"
              size="lg"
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
  },
  keyboardView: {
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
    paddingTop: 16,
    paddingBottom: 48,
    gap: 16,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  readOnlyCard: {
    padding: 16,
    borderRadius: 16,
    gap: 6,
  },
  readOnlyTitle: {
    fontSize: 11,
    letterSpacing: 0.6,
  },
  readOnlyText: {
    fontSize: 13,
    lineHeight: 18,
  },
  readOnlySubtext: {
    fontSize: 12,
    lineHeight: 16,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
  },
  errorBannerText: {
    fontSize: 13,
    lineHeight: 18,
    flex: 1,
  },
  errorScreenText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryWrap: {
    minWidth: 160,
    marginTop: 8,
  },
  fieldSection: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 13,
    lineHeight: 18,
  },
  pillContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  pillText: {
    fontSize: 13,
    lineHeight: 18,
  },
  customCategoryWrapper: {
    marginTop: 4,
  },
  specificityTipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
  },
  specificityTipText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  statusList: {
    gap: 10,
  },
  statusOption: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  statusOptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusOptionLabel: {
    fontSize: 14,
    lineHeight: 18,
  },
  statusOptionDesc: {
    fontSize: 12,
    lineHeight: 16,
    marginLeft: 30,
  },
  abandonWarningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginTop: 4,
  },
  abandonWarningText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  actionContainer: {
    marginTop: 12,
  },
  statusIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  statusScreenTitle: {
    fontSize: 22,
    lineHeight: 28,
    textAlign: 'center',
    marginBottom: 8,
  },
  statusScreenDesc: {
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 24,
    maxWidth: 300,
  },
  statusActionWrap: {
    minWidth: 200,
  },
  backLink: {
    marginTop: 16,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  backLinkText: {
    fontSize: 14,
    lineHeight: 20,
  },
});
