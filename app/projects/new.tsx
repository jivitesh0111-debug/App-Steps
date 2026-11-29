/**
 * app/projects/new.tsx
 * Create Project Screen for App Steps:
 * - Adheres to App Steps Design Rules (Sections 1, 4, 11, 14, 15):
 *   - Matching colors.bg header with >= 48x48dp back arrow (no white flash).
 *   - 24dp horizontal screen padding.
 *   - Read-only profile timezone context card (variant="tinted").
 *   - AppInput for project title & goal/description.
 *   - Selectable category pills (highlighted in Lilac when active).
 *   - Sprint window selector pills (15 Days / 30 Days highlighted in Acid Lime when active).
 *   - DatePickerField for challenge start date.
 *   - Acid Lime "Start Challenge" primary AppButton.
 *   - Zero emojis anywhere. PRD data fidelity only.
 */

import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Pressable,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../src/features/auth';
import { createProject, formatProjectDescription } from '../../src/features/projects';
import { getProjectTodayDate, addDays, formatDisplayDate } from '../../src/lib/date-utils';
import { getFriendlyErrorMessage } from '../../src/lib/rpc-errors';
import { AppButton, AppInput, AppCard } from '../../src/components/ui';
import { DatePickerField } from '../../src/components';
import { useTheme } from '../../src/context/ThemeContext';
import { useErrorScroll } from '../../src/hooks/useErrorScroll';
import { ProjectCategory } from '../../src/types';

const CATEGORIES: { label: string; value: ProjectCategory }[] = [
  { label: 'Software / App', value: 'software' },
  { label: 'Open Source', value: 'open_source' },
  { label: 'Learning', value: 'learning' },
  { label: 'Design / Creative', value: 'design' },
  { label: 'Other', value: 'other' },
];

export default function CreateProjectScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const { colors, typography, isDark, defaultSprintDays } = useTheme();

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const { scrollViewRef, registerErrorY, scrollToError } = useErrorScroll(errorMessage);
  const fieldPositions = useRef<Record<string, number>>({});

  const timezoneName = profile?.timezone_name || 'UTC';
  const todayDate = getProjectTodayDate(timezoneName);
  const maxStartDate = addDays(todayDate, 365);

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [category, setCategory] = useState<ProjectCategory>('software');
  const [customCategory, setCustomCategory] = useState('');
  const [customCategoryError, setCustomCategoryError] = useState<string | null>(null);
  const [userSelectedDuration, setUserSelectedDuration] = useState<15 | 30 | null>(null);
  const durationDays: 15 | 30 = userSelectedDuration ?? defaultSprintDays ?? 15;
  const setDurationDays = (days: 15 | 30) => setUserSelectedDuration(days);
  const [startDate, setStartDate] = useState(todayDate);
  const [startDateError, setStartDateError] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);

  const scrollToField = (key: string) => {
    scrollToError(key);
  };

  const handleNameChange = (text: string) => {
    setName(text);
    if (nameError) {
      if (text.trim().length > 0 && text.trim().length <= 80) {
        setNameError(null);
      }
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

  const handleStartDateChange = (text: string) => {
    setStartDate(text);
    if (startDateError) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(text) && text >= todayDate && text <= maxStartDate) {
        setStartDateError(null);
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

  const handleCreate = async () => {
    setErrorMessage(null);
    setNameError(null);
    setCustomCategoryError(null);
    setDescriptionError(null);
    setStartDateError(null);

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
      const err = 'Total description must not exceed 500 characters.';
      setDescriptionError(err);
      scrollToField('description');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      const err = 'Start date must be in YYYY-MM-DD format.';
      setStartDateError(err);
      scrollToField('startDate');
      return;
    }

    if (startDate < todayDate) {
      const err = 'Project start date cannot be in the past.';
      setStartDateError(err);
      scrollToField('startDate');
      return;
    }

    if (startDate > maxStartDate) {
      const err = 'Project start date cannot be more than 365 days in the future.';
      setStartDateError(err);
      scrollToField('startDate');
      return;
    }

    if (!user) {
      setErrorMessage('You must be signed in to create a project.');
      return;
    }

    setIsLoading(true);
    try {
      const { project, error } = await createProject({
        userId: user.id,
        name: trimmedName,
        description: encodedDescription,
        category,
        startDate,
        durationDays,
        timezoneName,
      });

      if (error || !project) {
        setErrorMessage(getFriendlyErrorMessage(error));
        scrollToError();
        setIsLoading(false);
        return;
      }

      router.replace(`/projects/${project.id}`);
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err));
      scrollToError();
      setIsLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header with >= 48x48dp back arrow */}
      <View style={[styles.headerBar, { borderBottomColor: colors.border }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.headerBackBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={24} color={colors.textPrimary} />
        </Pressable>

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
          New Challenge Project
        </Text>

        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Read-only Profile Timezone & Sprint Rules Card */}
          <AppCard variant="tinted" style={styles.infoCard}>
            <View style={styles.infoCardContent}>
              <Feather name="globe" size={16} color={isDark ? colors.blue : '#1D4ED8'} />
              <View style={styles.infoTextWrap}>
                <Text style={[styles.infoTitle, { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold }]}>
                  Challenge Window Rules
                </Text>
                <Text style={[styles.infoDesc, { color: colors.textSecondary }]}>
                  Project dates and daily logs are evaluated in your profile timezone:{' '}
                  <Text style={{ fontWeight: '700', color: colors.textPrimary }}>{timezoneName}</Text>.
                  Duration locks to 15 or 30 days once started.
                </Text>
              </View>
            </View>
          </AppCard>

          {/* Error Banner */}
          {errorMessage ? (
            <View
              onLayout={registerErrorY}
              style={[styles.errorBanner, { backgroundColor: colors.coralSoft, borderColor: colors.coral }]}
            >
              <Feather name="alert-circle" size={16} color={colors.coral} />
              <Text style={[typography.bodyS, { color: colors.coral, flex: 1 }]}>
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {/* Project Title AppInput */}
          <View
            onLayout={(e) => {
              const y = e.nativeEvent.layout.y;
              fieldPositions.current['name'] = y;
              registerErrorY('name', y);
            }}
          >
            <AppInput
              label="Project Title *"
              placeholder="e.g. Build Mobile MVP"
              value={name}
              onChangeText={handleNameChange}
              maxLength={80}
              error={nameError}
              focusAccent="blue"
              autoFocus
            />
          </View>

          {/* Goal & Description AppInput */}
          <View
            onLayout={(e) => {
              const y = e.nativeEvent.layout.y;
              fieldPositions.current['description'] = y;
              registerErrorY('description', y);
            }}
          >
            <AppInput
              label="Goal & Description (optional)"
              placeholder="What are you building or learning?"
              value={description}
              onChangeText={handleDescriptionChange}
              maxLength={500}
              multiline
              numberOfLines={3}
              inputStyle={styles.textArea}
              error={descriptionError}
              focusAccent="blue"
              helperText="Be specific about your goal and workflow so your roadmap is focused."
            />
          </View>

          {/* Selectable Category Pills (Highlighted in Lilac when active) */}
          <View
            style={styles.fieldSection}
            onLayout={(e) => {
              fieldPositions.current['category'] = e.nativeEvent.layout.y;
            }}
          >
            <Text
              style={[
                styles.fieldLabel,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.semiBold,
                },
              ]}
            >
              Category *
            </Text>
            <View style={styles.pillContainer}>
              {CATEGORIES.map((cat) => {
                const isSelected = category === cat.value;
                return (
                  <Pressable
                    key={cat.value}
                    style={[
                      styles.categoryPill,
                      {
                        backgroundColor: isSelected ? colors.lilacSoft : colors.surface,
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
                    accessibilityLabel={`Category: ${cat.label}`}
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text
                      style={[
                        styles.categoryPillText,
                        {
                          color: isSelected
                            ? isDark
                              ? colors.lilac
                              : '#5B21B6'
                            : colors.textSecondary,
                          fontFamily: isSelected
                            ? typography.fontFamilies.semiBold
                            : typography.fontFamilies.medium,
                        },
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </Pressable>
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

          {/* Sprint Window Selector Pills (15 or 30 days, highlighted in Acid Lime when active) */}
          <View style={styles.fieldSection}>
            <Text
              style={[
                styles.fieldLabel,
                {
                  color: colors.textPrimary,
                  fontFamily: typography.fontFamilies.semiBold,
                },
              ]}
            >
              Sprint Window *
            </Text>
            <View style={styles.durationRow}>
              <Pressable
                style={[
                  styles.durationCard,
                  {
                    backgroundColor: durationDays === 15 ? colors.limeSoft : colors.surface,
                    borderColor: durationDays === 15 ? colors.lime : colors.border,
                  },
                ]}
                onPress={() => setDurationDays(15)}
                accessibilityRole="button"
                accessibilityLabel="15 Days sprint"
                accessibilityState={{ selected: durationDays === 15 }}
              >
                <Text
                  style={[
                    styles.durationTitle,
                    {
                      color: colors.textPrimary,
                      fontFamily: typography.fontFamilies.bold,
                    },
                  ]}
                >
                  15 Days
                </Text>
                <Text style={[styles.durationSubtitle, { color: colors.textSecondary }]}>
                  Short focused sprint
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.durationCard,
                  {
                    backgroundColor: durationDays === 30 ? colors.limeSoft : colors.surface,
                    borderColor: durationDays === 30 ? colors.lime : colors.border,
                  },
                ]}
                onPress={() => setDurationDays(30)}
                accessibilityRole="button"
                accessibilityLabel="30 Days sprint"
                accessibilityState={{ selected: durationDays === 30 }}
              >
                <Text
                  style={[
                    styles.durationTitle,
                    {
                      color: colors.textPrimary,
                      fontFamily: typography.fontFamilies.bold,
                    },
                  ]}
                >
                  30 Days
                </Text>
                <Text style={[styles.durationSubtitle, { color: colors.textSecondary }]}>
                  Full month momentum
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Start Date */}
          <View
            onLayout={(e) => {
              const y = e.nativeEvent.layout.y;
              fieldPositions.current['startDate'] = y;
              registerErrorY('startDate', y);
            }}
          >
            <DatePickerField
              label="Start Date"
              required
              value={startDate}
              onChange={handleStartDateChange}
              minDate={todayDate}
              maxDate={maxStartDate}
              timezone={timezoneName}
              error={startDateError}
              helperText={
                startDateError
                  ? undefined
                  : `Starts between today (${formatDisplayDate(todayDate)}) and ${formatDisplayDate(maxStartDate)}`
              }
            />
          </View>

          {/* Primary Action Button: Acid Lime "Start Challenge" */}
          <View style={styles.actionContainer}>
            <AppButton
              title="Start Challenge"
              variant="primary"
              size="lg"
              onPress={handleCreate}
              isLoading={isLoading}
              style={styles.startBtn}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    height: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBackBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -12,
  },
  headerTitle: {
    fontSize: 18,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  headerSpacer: {
    width: 48,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 40,
    gap: 18,
  },
  infoCard: {
    borderRadius: 16,
    padding: 14,
  },
  infoCardContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  infoTextWrap: {
    flex: 1,
    gap: 2,
  },
  infoTitle: {
    fontSize: 13,
    lineHeight: 18,
  },
  infoDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: 'top',
    paddingTop: 12,
  },
  fieldSection: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 14,
    lineHeight: 20,
  },
  pillContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  categoryPillText: {
    fontSize: 13,
    lineHeight: 18,
  },
  customCategoryWrapper: {
    marginTop: 8,
  },
  durationRow: {
    flexDirection: 'row',
    gap: 12,
  },
  durationCard: {
    flex: 1,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    gap: 4,
  },
  durationTitle: {
    fontSize: 18,
    lineHeight: 24,
  },
  durationSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  actionContainer: {
    marginTop: 8,
  },
  startBtn: {
    width: '100%',
    height: 52,
    borderRadius: 16,
  },
});
