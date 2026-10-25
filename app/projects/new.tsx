import React, { useState, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/features/auth';
import { createProject, formatProjectDescription } from '../../src/features/projects';
import { getProjectTodayDate, addDays, formatDisplayDate } from '../../src/lib/date-utils';
import { getFriendlyErrorMessage } from '../../src/lib/rpc-errors';
import { Button, Input } from '../../src/components/ui';
import { DatePickerField } from '../../src/components';
import { theme } from '../../src/theme';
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
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);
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
  const [durationDays, setDurationDays] = useState<15 | 30>(15);
  const [startDate, setStartDate] = useState(todayDate);
  const [startDateError, setStartDateError] = useState<string | null>(null);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const scrollToField = (key: string) => {
    const y = fieldPositions.current[key];
    if (typeof y === 'number' && scrollViewRef.current) {
      scrollViewRef.current.scrollTo({ y: Math.max(0, y - 16), animated: true });
    }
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
      const err = 'Total description (including category specification) must not exceed 500 characters.';
      setDescriptionError(err);
      scrollToField('description');
      return;
    }

    // Validate start date format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      const err = 'Start date must be in YYYY-MM-DD format.';
      setStartDateError(err);
      scrollToField('startDate');
      return;
    }

    // Start date cannot be in the past
    if (startDate < todayDate) {
      const err = 'Project start date cannot be in the past.';
      setStartDateError(err);
      scrollToField('startDate');
      return;
    }

    // Start date cannot exceed 365 days in the future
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
        setIsLoading(false);
        return;
      }

      router.replace(`/projects/${project.id}`);
    } catch (err: unknown) {
      setErrorMessage(getFriendlyErrorMessage(err));
      setIsLoading(false);
    }
  };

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
              accessibilityLabel="Go back"
            >
              <Text style={styles.backButtonText} maxFontSizeMultiplier={1.3}>← Back</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle} maxFontSizeMultiplier={1.3}>New Project</Text>
            <View style={styles.headerSpacer} />
          </View>

          {/* Timezone Context Card */}
          <View style={styles.infoBanner}>
            <Text style={styles.infoBannerTitle} maxFontSizeMultiplier={1.3}>Challenge Rules</Text>
            <Text style={styles.infoBannerText} maxFontSizeMultiplier={1.3}>
              Project dates and daily logs are evaluated in your profile timezone:{' '}
              <Text style={styles.boldText}>{timezoneName}</Text>. Duration is locked to 15 or 30
              days once created.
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
              placeholder="e.g. Build Mobile MVP"
              value={name}
              onChangeText={handleNameChange}
              maxLength={80}
              error={nameError}
              autoFocus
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
              placeholder="What are you building or learning?"
              value={description}
              onChangeText={handleDescriptionChange}
              maxLength={500}
              multiline
              numberOfLines={3}
              style={styles.textArea}
              error={descriptionError}
            />
            <View style={styles.specificityTipBox}>
              <Text style={styles.specificityTipText} maxFontSizeMultiplier={1.3}>
                💡 Tip: Be specific about your stack, goal, and workflow so your roadblock solutions and daily guidance are narrowly tailored instead of generic.
              </Text>
            </View>
          </View>

          {/* Category Picker */}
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
                  <Text style={styles.specificityTipText} maxFontSizeMultiplier={1.3}>
                    💡 Tip: Be specific about your stack, goal, and workflow so your roadblock solutions and daily guidance are narrowly tailored instead of generic.
                  </Text>
                </View>
              </View>
            ) : null}
          </View>

          {/* Duration Selector (15 or 30 days) */}
          <View style={styles.fieldSection}>
            <Text style={styles.fieldLabel} maxFontSizeMultiplier={1.3}>Duration *</Text>
            <View style={styles.durationRow}>
              <TouchableOpacity
                style={[styles.durationCard, durationDays === 15 && styles.durationCardSelected]}
                onPress={() => setDurationDays(15)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.durationTitle,
                    durationDays === 15 && styles.durationTitleSelected,
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  15 Days
                </Text>
                <Text style={styles.durationSubtitle} maxFontSizeMultiplier={1.3}>Short sprint challenge</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.durationCard, durationDays === 30 && styles.durationCardSelected]}
                onPress={() => setDurationDays(30)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.durationTitle,
                    durationDays === 30 && styles.durationTitleSelected,
                  ]}
                  maxFontSizeMultiplier={1.3}
                >
                  30 Days
                </Text>
                <Text style={styles.durationSubtitle} maxFontSizeMultiplier={1.3}>Full month challenge</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Start Date */}
          <View
            onLayout={(e) => {
              fieldPositions.current['startDate'] = e.nativeEvent.layout.y;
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

          {/* Action Button */}
          <View style={styles.actionContainer}>
            <Button
              title="Create Project"
              onPress={handleCreate}
              isLoading={isLoading}
              variant="primary"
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
    backgroundColor: theme.colors.background,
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
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  screenTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  headerSpacer: {
    width: 50,
  },
  infoBanner: {
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primaryLight,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  infoBannerTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
    marginBottom: theme.spacing.xs,
  },
  infoBannerText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.infoText,
    lineHeight: 18,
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
  durationRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
  },
  durationCard: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    backgroundColor: theme.colors.surface,
  },
  durationCardSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySubtle,
  },
  durationTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  durationTitleSelected: {
    color: theme.colors.primary,
  },
  durationSubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
  actionContainer: {
    marginTop: theme.spacing.xl,
  },
  specificityTipBox: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    marginTop: 2,
    marginBottom: theme.spacing.sm,
  },
  specificityTipText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 17,
  },
});
