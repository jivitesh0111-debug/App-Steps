import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Modal,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { theme } from '../theme';
import { Milestone, ProjectStatus } from '../types';
import { formatDisplayDate } from '../lib/date-utils';
import { getFriendlyErrorMessage } from '../lib/rpc-errors';
import { DatePickerField } from './DatePickerField';
import {
  createMilestone,
  updateMilestone,
  deleteMilestone,
  setMilestoneCompleted,
} from '../features/milestones';

export interface ProjectMilestonesSectionProps {
  projectId: string;
  projectStatus: ProjectStatus;
  milestones: Milestone[];
  startDate?: string;
  endDate?: string;
  timezone?: string;
  onMilestonesChange: () => void | Promise<void>;
}

export function ProjectMilestonesSection({
  projectId,
  projectStatus,
  milestones,
  startDate,
  endDate,
  timezone,
  onMilestonesChange,
}: ProjectMilestonesSectionProps) {
  const [modalVisible, setModalVisible] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<Milestone | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueDateError, setDueDateError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const isTerminal = projectStatus === 'abandoned' || projectStatus === 'completed';
  const completedCount = milestones.filter((m) => !!m.completed_at).length;
  const totalCount = milestones.length;
  const remainingCount = totalCount - completedCount;
  const isAtLimit = totalCount >= 10;
  const progressPct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const handleOpenAdd = () => {
    if (isTerminal) return;
    if (isAtLimit) {
      Alert.alert(
        'Milestone Limit',
        'You have reached the maximum limit of 10 milestones for this project.'
      );
      return;
    }
    setEditingMilestone(null);
    setTitle('');
    setDescription('');
    setDueDate('');
    setDueDateError(null);
    setModalError(null);
    setModalVisible(true);
  };

  const handleOpenEdit = (m: Milestone) => {
    if (isTerminal) return;
    setEditingMilestone(m);
    setTitle(m.title);
    setDescription(m.description || '');
    setDueDate(m.due_date || '');
    setDueDateError(null);
    setModalError(null);
    setModalVisible(true);
  };

  const handleCloseModal = () => {
    if (isSubmitting) return;
    setModalVisible(false);
    setEditingMilestone(null);
    setDueDateError(null);
    setModalError(null);
  };

  const handleSave = async () => {
    setDueDateError(null);
    setModalError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle || trimmedTitle.length > 100) {
      setModalError('Milestone title must be between 1 and 100 characters.');
      return;
    }

    const trimmedDesc = description.trim();
    if (trimmedDesc.length > 500) {
      setModalError('Milestone description must not exceed 500 characters.');
      return;
    }

    const trimmedDueDate = dueDate.trim();
    if (!trimmedDueDate) {
      setDueDateError('Target due date is required.');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDueDate)) {
      setDueDateError('Due date must be in YYYY-MM-DD format (e.g. 2026-10-25).');
      return;
    }

    if (startDate && endDate && (trimmedDueDate < startDate || trimmedDueDate > endDate)) {
      setDueDateError(
        `Due date must be within project challenge window (${startDate} to ${endDate}).`
      );
      return;
    }

    setIsSubmitting(true);
    setDueDateError(null);
    setModalError(null);

    try {
      if (editingMilestone) {
        const { error } = await updateMilestone(editingMilestone.id, {
          title: trimmedTitle,
          description: trimmedDesc || null,
          dueDate: trimmedDueDate,
        });

        if (error) {
          setModalError(getFriendlyErrorMessage(error));
          setIsSubmitting(false);
          return;
        }
      } else {
        const { error } = await createMilestone({
          projectId,
          title: trimmedTitle,
          description: trimmedDesc || null,
          dueDate: trimmedDueDate,
        });

        if (error) {
          setModalError(getFriendlyErrorMessage(error));
          setIsSubmitting(false);
          return;
        }
      }

      setIsSubmitting(false);
      setModalVisible(false);
      await onMilestonesChange();
    } catch (err) {
      setModalError(getFriendlyErrorMessage(err));
      setIsSubmitting(false);
    }
  };

  const handleDelete = (m: Milestone) => {
    if (isTerminal) return;

    Alert.alert(
      'Delete Milestone',
      `Are you sure you want to delete "${m.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const { error } = await deleteMilestone(m.id);
            if (error) {
              Alert.alert('Error', getFriendlyErrorMessage(error));
            } else {
              await onMilestonesChange();
            }
          },
        },
      ]
    );
  };

  const handleToggleCompleted = async (m: Milestone) => {
    if (isTerminal || togglingId === m.id) return;

    const newCompleted = !m.completed_at;
    setTogglingId(m.id);

    try {
      const { error } = await setMilestoneCompleted(m.id, newCompleted);
      if (error) {
        Alert.alert('Error', getFriendlyErrorMessage(error));
      } else {
        await onMilestonesChange();
      }
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <View style={styles.container}>
      {/* Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Text style={styles.sectionTitle}>Project Milestones</Text>
          <Text style={styles.progressSubtitle}>
            {totalCount > 0
              ? `${completedCount} completed • ${remainingCount} remaining (${totalCount} total)`
              : 'Break challenge goals into 10 checkpoints'}
          </Text>
        </View>

        {!isTerminal && (
          <TouchableOpacity
            style={[styles.addBtn, isAtLimit && styles.addBtnDisabled]}
            onPress={handleOpenAdd}
            accessibilityRole="button"
            accessibilityLabel={
              isAtLimit ? 'Milestone limit reached (10 max)' : 'Add Milestone'
            }
          >
            <Text
              style={[styles.addBtnText, isAtLimit && styles.addBtnTextDisabled]}
            >
              + Add
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Progress Track */}
      {totalCount > 0 && (
        <View style={styles.progressBarTrack}>
          <View style={[styles.progressBarFill, { width: `${progressPct}%` }]} />
        </View>
      )}

      {/* Limit Notice if at 10 */}
      {isAtLimit && !isTerminal && (
        <View style={styles.limitNoticeBox}>
          <Text style={styles.limitNoticeText}>
            You have reached the maximum limit of 10 milestones for this project.
          </Text>
        </View>
      )}

      {/* Terminal Notice */}
      {isTerminal && (
        <View style={styles.terminalNoticeBox}>
          <Text style={styles.terminalNoticeText}>
            🔒 Milestones are locked because this challenge is {projectStatus}.
          </Text>
        </View>
      )}

      {/* Milestones List */}
      {totalCount === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyEmoji}>🎯</Text>
          <Text style={styles.emptyTitle}>No milestones added yet</Text>
          <Text style={styles.emptySubtitle}>
            Divide your 15 or 30-day challenge into concrete checkpoints (e.g.
            &ldquo;Complete DB schema&rdquo;, &ldquo;Draft first 3 screens&rdquo;).
          </Text>
          {!isTerminal && (
            <TouchableOpacity
              style={styles.emptyAddBtn}
              onPress={handleOpenAdd}
              activeOpacity={0.8}
            >
              <Text style={styles.emptyAddBtnText}>+ Add First Milestone</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={styles.listContainer}>
          {milestones.map((m) => {
            const isCompleted = !!m.completed_at;
            const isToggling = togglingId === m.id;

            return (
              <View
                key={m.id}
                style={[
                  styles.milestoneCard,
                  isCompleted && styles.milestoneCardCompleted,
                ]}
              >
                {/* Checkbox */}
                <TouchableOpacity
                  style={[
                    styles.checkbox,
                    isCompleted && styles.checkboxCompleted,
                    isTerminal && styles.checkboxDisabled,
                  ]}
                  onPress={() => handleToggleCompleted(m)}
                  disabled={isTerminal || isToggling}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: isCompleted }}
                  accessibilityLabel={`Milestone ${m.title}: ${
                    isCompleted ? 'Completed' : 'Pending'
                  }`}
                >
                  {isToggling ? (
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                  ) : isCompleted ? (
                    <Text style={styles.checkmarkIcon}>✓</Text>
                  ) : null}
                </TouchableOpacity>

                {/* Milestone Details */}
                <View style={styles.milestoneDetails}>
                  <Text
                    style={[
                      styles.milestoneTitle,
                      isCompleted && styles.milestoneTitleCompleted,
                    ]}
                  >
                    {m.title}
                  </Text>

                  {m.description ? (
                    <Text
                      style={[
                        styles.milestoneDesc,
                        isCompleted && styles.milestoneDescCompleted,
                      ]}
                      numberOfLines={2}
                    >
                      {m.description}
                    </Text>
                  ) : null}

                  {/* Meta Badges */}
                  <View style={styles.metaBadgesRow}>
                    {m.due_date && (
                      <View style={styles.dueDateBadge}>
                        <Text style={styles.dueDateText}>
                          Due {formatDisplayDate(m.due_date)}
                        </Text>
                      </View>
                    )}
                    {isCompleted && m.completed_at && (
                      <View style={styles.completedDateBadge}>
                        <Text style={styles.completedDateText}>
                          ✓ Done {formatDisplayDate(m.completed_at.slice(0, 10))}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>

                {/* Edit & Delete Action Buttons (only if not terminal) */}
                {!isTerminal && (
                  <View style={styles.actionButtonsCol}>
                    <TouchableOpacity
                      onPress={() => handleOpenEdit(m)}
                      style={styles.actionBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit milestone ${m.title}`}
                    >
                      <Text style={styles.editBtnText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => handleDelete(m)}
                      style={styles.actionBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete milestone ${m.title}`}
                    >
                      <Text style={styles.deleteBtnText}>✕</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      {/* Add / Edit Milestone Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={handleCloseModal}
      >
        <Pressable style={styles.modalOverlay} onPress={handleCloseModal}>
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <ScrollView contentContainerStyle={styles.modalScrollContent}>
              {/* Modal Header */}
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {editingMilestone ? 'Edit Milestone' : 'Add Milestone'}
                </Text>
                <TouchableOpacity
                  onPress={handleCloseModal}
                  style={styles.modalCloseBtn}
                  disabled={isSubmitting}
                >
                  <Text style={styles.modalCloseBtnText}>✕</Text>
                </TouchableOpacity>
              </View>

              {/* Error Banner */}
              {modalError ? (
                <View style={styles.modalErrorBanner}>
                  <Text style={styles.modalErrorText}>{modalError}</Text>
                </View>
              ) : null}

              {/* Title Field */}
              <View style={styles.inputGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.inputLabel}>Title *</Text>
                  <Text style={styles.charCount}>{title.length}/100</Text>
                </View>
                <TextInput
                  style={styles.textInput}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Build authentication & session gate"
                  placeholderTextColor={theme.colors.textMuted}
                  maxLength={100}
                  editable={!isSubmitting}
                />
              </View>

              {/* Description Field */}
              <View style={styles.inputGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.inputLabel}>Description (optional)</Text>
                  <Text style={styles.charCount}>{description.length}/500</Text>
                </View>
                <TextInput
                  style={[styles.textInput, styles.textArea]}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Additional context, deliverables, or checklist..."
                  placeholderTextColor={theme.colors.textMuted}
                  multiline
                  numberOfLines={3}
                  maxLength={500}
                  editable={!isSubmitting}
                />
              </View>

              {/* Due Date Field */}
              <DatePickerField
                label="Target Due Date"
                required
                value={dueDate}
                onChange={(date) => {
                  setDueDate(date);
                  setDueDateError(null);
                  setModalError(null);
                }}
                minDate={startDate}
                maxDate={endDate}
                timezone={timezone}
                error={dueDateError}
                disabled={isSubmitting}
                helperText={
                  startDate && endDate
                    ? `Within challenge window (${formatDisplayDate(startDate)} – ${formatDisplayDate(endDate)})`
                    : undefined
                }
              />

              {/* Modal Buttons */}
              <View style={styles.modalButtonsRow}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={handleCloseModal}
                  disabled={isSubmitting}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.saveBtn, isSubmitting && styles.saveBtnDisabled]}
                  onPress={handleSave}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.saveBtnText}>
                      {editingMilestone ? 'Save Changes' : 'Create Milestone'}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  titleWrap: {
    flex: 1,
    marginRight: theme.spacing.sm,
  },
  sectionTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  progressSubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  addBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.xs + 2,
    borderRadius: theme.borderRadius.full,
  },
  addBtnDisabled: {
    backgroundColor: theme.colors.surfaceMuted,
  },
  addBtnText: {
    color: '#ffffff',
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
  },
  addBtnTextDisabled: {
    color: theme.colors.textMuted,
  },
  progressBarTrack: {
    height: 6,
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.full,
    overflow: 'hidden',
    marginBottom: theme.spacing.md,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.full,
  },
  limitNoticeBox: {
    backgroundColor: theme.colors.surfaceMuted,
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.sm,
  },
  limitNoticeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
  },
  terminalNoticeBox: {
    backgroundColor: theme.colors.surfaceMuted,
    padding: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.sm,
  },
  terminalNoticeText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: theme.spacing.lg,
    paddingHorizontal: theme.spacing.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    borderStyle: 'dashed',
  },
  emptyEmoji: {
    fontSize: 32,
    marginBottom: theme.spacing.xs,
  },
  emptyTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: theme.spacing.md,
  },
  emptyAddBtn: {
    backgroundColor: theme.colors.primarySubtle,
    borderColor: theme.colors.primary,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.full,
  },
  emptyAddBtnText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
  },
  listContainer: {
    gap: theme.spacing.sm,
  },
  milestoneCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: theme.colors.surfaceSecondary,
    borderColor: theme.colors.borderSubtle,
    borderWidth: 1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  milestoneCardCompleted: {
    backgroundColor: '#f8fafc',
    opacity: 0.85,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: theme.colors.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 2,
    backgroundColor: '#ffffff',
  },
  checkboxCompleted: {
    backgroundColor: theme.colors.success,
    borderColor: theme.colors.success,
  },
  checkboxDisabled: {
    opacity: 0.6,
  },
  checkmarkIcon: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: theme.fontWeight.extraBold,
  },
  milestoneDetails: {
    flex: 1,
  },
  milestoneTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 2,
  },
  milestoneTitleCompleted: {
    textDecorationLine: 'line-through',
    color: theme.colors.textSecondary,
  },
  milestoneDesc: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    lineHeight: 16,
    marginBottom: 4,
  },
  milestoneDescCompleted: {
    textDecorationLine: 'line-through',
    color: theme.colors.textMuted,
  },
  metaBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: theme.spacing.xs,
    marginTop: 2,
  },
  dueDateBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  dueDateText: {
    fontSize: 11,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.medium,
  },
  completedDateBadge: {
    backgroundColor: theme.colors.successBg,
    borderColor: theme.colors.successBorder,
    borderWidth: 1,
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.sm,
  },
  completedDateText: {
    fontSize: 11,
    color: theme.colors.successText,
    fontWeight: theme.fontWeight.semiBold,
  },
  actionButtonsCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actionBtn: {
    paddingHorizontal: theme.spacing.xs + 2,
    paddingVertical: 4,
  },
  editBtnText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  deleteBtnText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.errorText,
    fontWeight: theme.fontWeight.bold,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  modalCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    width: '100%',
    maxHeight: '85%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
  },
  modalScrollContent: {
    paddingBottom: theme.spacing.sm,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
    paddingBottom: theme.spacing.sm,
  },
  modalTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  modalCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseBtnText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.bold,
  },
  modalErrorBanner: {
    backgroundColor: theme.colors.errorBg,
    borderColor: theme.colors.errorBorder,
    borderWidth: 1,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    marginBottom: theme.spacing.md,
  },
  modalErrorText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.errorText,
    fontWeight: theme.fontWeight.medium,
  },
  inputGroup: {
    marginBottom: theme.spacing.md,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  inputLabel: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
  },
  charCount: {
    fontSize: 11,
    color: theme.colors.textMuted,
  },
  textInput: {
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm + 2,
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
  },
  textArea: {
    minHeight: 70,
    textAlignVertical: 'top',
  },
  modalButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.sm,
  },
  cancelBtn: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm + 2,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  cancelBtnText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    fontWeight: theme.fontWeight.semiBold,
  },
  saveBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.sm + 2,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    minWidth: 120,
  },
  saveBtnDisabled: {
    opacity: 0.6,
  },
  saveBtnText: {
    fontSize: theme.fontSize.sm,
    color: '#ffffff',
    fontWeight: theme.fontWeight.bold,
  },
});
