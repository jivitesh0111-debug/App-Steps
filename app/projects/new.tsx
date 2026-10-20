import React, { useState } from 'react';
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
import { getProjectTodayDate } from '../../src/lib/date-utils';
import { getFriendlyErrorMessage } from '../../src/lib/rpc-errors';
import { Button, Input } from '../../src/components/ui';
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

  const timezoneName = profile?.timezone_name || 'UTC';
  const todayDate = getProjectTodayDate(timezoneName);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<ProjectCategory>('software');
  const [customCategory, setCustomCategory] = useState('');
  const [customCategoryError, setCustomCategoryError] = useState<string | null>(null);
  const [durationDays, setDurationDays] = useState<15 | 30>(15);
  const [startDate, setStartDate] = useState(todayDate);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleCustomCategoryChange = (text: string) => {
    setCustomCategory(text);
    const trimmed = text.trim();
    if (customCategoryError && trimmed.length >= 2 && trimmed.length <= 40) {
      setCustomCategoryError(null);
    }
  };

  const handleCreate = async () => {
    setErrorMessage(null);
    setCustomCategoryError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage('Project name is required.');
      return;
    }
    if (trimmedName.length > 80) {
      setErrorMessage('Project name must not exceed 80 characters.');
      return;
    }

    if (category === 'other') {
      const trimmedCustom = customCategory.trim();
      if (trimmedCustom.length < 2 || trimmedCustom.length > 40) {
        setCustomCategoryError('Please specify your category (2 to 40 characters).');
        return;
      }
    }

    const encodedDescription = formatProjectDescription(category, customCategory, description);
    if (encodedDescription && encodedDescription.length > 500) {
      setErrorMessage(
        'Total description (including category specification) must not exceed 500 characters.'
      );
      return;
    }

    // Validate start date format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      setErrorMessage('Start date must be in YYYY-MM-DD format.');
      return;
    }

    // Start date cannot be in the past
    if (startDate < todayDate) {
      setErrorMessage('Project start date cannot be in the past.');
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
              <Text style={styles.backButtonText}>← Back</Text>
            </TouchableOpacity>
            <Text style={styles.screenTitle}>New Project</Text>
            <View style={styles.headerSpacer} />
          </View>

          {/* Timezone Context Card */}
          <View style={styles.infoBanner}>
            <Text style={styles.infoBannerTitle}>Challenge Rules</Text>
            <Text style={styles.infoBannerText}>
              Project dates and daily logs are evaluated in your profile timezone:{' '}
              <Text style={styles.boldText}>{timezoneName}</Text>. Duration is locked to 15 or 30
              days once created.
            </Text>
          </View>

          {/* Error Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Project Name */}
          <Input
            label="Project Name *"
            placeholder="e.g. Build Mobile MVP"
            value={name}
            onChangeText={setName}
            maxLength={80}
            autoFocus
          />

          {/* Description */}
          <Input
            label="Description (optional)"
            placeholder="What are you building or learning?"
            value={description}
            onChangeText={setDescription}
            maxLength={500}
            multiline
            numberOfLines={3}
            style={styles.textArea}
          />
          <View style={styles.specificityTipBox}>
            <Text style={styles.specificityTipText}>
              💡 Tip: Be specific about your stack, goal, and workflow so your roadblock solutions and daily guidance are narrowly tailored instead of generic.
            </Text>
          </View>

          {/* Category Picker */}
          <View style={styles.fieldSection}>
            <Text style={styles.fieldLabel}>Category</Text>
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
                    <Text style={[styles.pillText, isSelected && styles.pillTextSelected]}>
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {category === 'other' ? (
              <View style={styles.customCategoryWrapper}>
                <Input
                  label="Specify your category *"
                  placeholder="e.g. Marathon Training, 3D Art, Book Writing"
                  value={customCategory}
                  onChangeText={handleCustomCategoryChange}
                  maxLength={40}
                  helperText={customCategoryError ? undefined : '2 to 40 characters'}
                  error={customCategoryError}
                  autoFocus
                />
                <View style={styles.specificityTipBox}>
                  <Text style={styles.specificityTipText}>
                    💡 Tip: Be specific about your stack, goal, and workflow so your roadblock solutions and daily guidance are narrowly tailored instead of generic.
                  </Text>
                </View>
              </View>
            ) : null}
          </View>

          {/* Duration Selector (15 or 30 days) */}
          <View style={styles.fieldSection}>
            <Text style={styles.fieldLabel}>Duration *</Text>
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
                >
                  15 Days
                </Text>
                <Text style={styles.durationSubtitle}>Short sprint challenge</Text>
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
                >
                  30 Days
                </Text>
                <Text style={styles.durationSubtitle}>Full month challenge</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Start Date */}
          <Input
            label="Start Date (YYYY-MM-DD)"
            value={startDate}
            onChangeText={setStartDate}
            placeholder="YYYY-MM-DD"
            helperText={`Today is ${todayDate} in ${timezoneName}`}
          />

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
    paddingBottom: theme.spacing.xxxl,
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
