import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Modal,
  Pressable,
} from 'react-native';
import { theme } from '../theme';
import {
  buildDatePickerMonthGrid,
  canNavigateMonth,
  formatDisplayDate,
  getProjectTodayDate,
  isDateInRange,
  parseDateParts,
} from '../lib/date-utils';

export interface DatePickerFieldProps {
  label: string;
  value: string; // YYYY-MM-DD
  onChange: (date: string) => void;
  minDate?: string; // YYYY-MM-DD
  maxDate?: string; // YYYY-MM-DD
  error?: string | null;
  required?: boolean;
  helperText?: string;
  placeholder?: string;
  timezone?: string;
  disabled?: boolean;
}

export function DatePickerField({
  label,
  value,
  onChange,
  minDate,
  maxDate,
  error,
  required,
  helperText,
  placeholder = 'Select date...',
  timezone = 'UTC',
  disabled = false,
}: DatePickerFieldProps) {
  const [modalVisible, setModalVisible] = useState(false);

  // Compute today's date in the given project/profile timezone
  const todayDate = useMemo(() => getProjectTodayDate(timezone), [timezone]);

  // Initial year and month calculation
  const getInitialYearMonth = () => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      try {
        const parts = parseDateParts(value);
        return { year: parts.year, month: parts.month };
      } catch {
        // fallback
      }
    }
    if (isDateInRange(todayDate, minDate, maxDate)) {
      const parts = parseDateParts(todayDate);
      return { year: parts.year, month: parts.month };
    }
    if (minDate && /^\d{4}-\d{2}-\d{2}$/.test(minDate)) {
      try {
        const parts = parseDateParts(minDate);
        return { year: parts.year, month: parts.month };
      } catch {
        // fallback
      }
    }
    const parts = parseDateParts(todayDate);
    return { year: parts.year, month: parts.month };
  };

  const [viewYear, setViewYear] = useState(() => getInitialYearMonth().year);
  const [viewMonth, setViewMonth] = useState(() => getInitialYearMonth().month);

  // Build the 7-column month grid using pure helper
  const monthView = useMemo(
    () =>
      buildDatePickerMonthGrid(
        viewYear,
        viewMonth,
        value,
        minDate,
        maxDate,
        todayDate
      ),
    [viewYear, viewMonth, value, minDate, maxDate, todayDate]
  );

  // Check month navigation boundaries
  const canPrev = useMemo(
    () => canNavigateMonth(viewYear, viewMonth, 'prev', minDate, maxDate),
    [viewYear, viewMonth, minDate, maxDate]
  );

  const canNext = useMemo(
    () => canNavigateMonth(viewYear, viewMonth, 'next', minDate, maxDate),
    [viewYear, viewMonth, minDate, maxDate]
  );

  // Check if today is allowed within [minDate, maxDate]
  const isTodayAllowed = useMemo(
    () => isDateInRange(todayDate, minDate, maxDate),
    [todayDate, minDate, maxDate]
  );

  const handlePrevMonth = () => {
    if (!canPrev) return;
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (!canNext) return;
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleOpen = () => {
    if (disabled) return;
    const ym = getInitialYearMonth();
    setViewYear(ym.year);
    setViewMonth(ym.month);
    setModalVisible(true);
  };

  const handleClose = () => {
    setModalVisible(false);
  };

  const handleSelectDay = (dateStr: string) => {
    onChange(dateStr);
    setModalVisible(false);
  };

  const handleSelectToday = () => {
    if (isTodayAllowed) {
      onChange(todayDate);
      setModalVisible(false);
    }
  };

  const displayDateText = value ? formatDisplayDate(value) : placeholder;

  return (
    <View style={styles.container}>
      {/* Field Label */}
      <Text style={styles.label} maxFontSizeMultiplier={1.3}>
        {label}
        {required ? ' *' : ''}
      </Text>

      {/* Read-Only Field Trigger (Keyboard never opens) */}
      <TouchableOpacity
        style={[
          styles.fieldTrigger,
          !!error && styles.fieldTriggerError,
          disabled && styles.fieldTriggerDisabled,
        ]}
        onPress={handleOpen}
        disabled={disabled}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDisplayDate(value) : 'No date selected'}`}
      >
        <Text
          style={[styles.fieldText, !value && styles.fieldPlaceholder]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {displayDateText}
        </Text>
        <Text style={styles.calendarIcon} maxFontSizeMultiplier={1.3}>
          📅
        </Text>
      </TouchableOpacity>

      {/* Error or Helper Message */}
      {error ? (
        <Text style={styles.errorText} maxFontSizeMultiplier={1.3}>
          {error}
        </Text>
      ) : helperText ? (
        <Text style={styles.helperText} maxFontSizeMultiplier={1.3}>
          {helperText}
        </Text>
      ) : null}

      {/* Modal Month Calendar */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={handleClose}
      >
        <Pressable style={styles.modalOverlay} onPress={handleClose}>
          <Pressable
            style={styles.modalCard}
            onPress={(e) => e.stopPropagation()}
          >
            {/* Calendar Header with Navigation */}
            <View style={styles.calendarHeader}>
              <TouchableOpacity
                onPress={handlePrevMonth}
                disabled={!canPrev}
                style={[styles.navBtn, !canPrev && styles.navBtnDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.navArrow} maxFontSizeMultiplier={1.3}>
                  ‹
                </Text>
              </TouchableOpacity>

              <Text
                style={styles.monthLabelText}
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
              >
                {monthView.monthLabel}
              </Text>

              <TouchableOpacity
                onPress={handleNextMonth}
                disabled={!canNext}
                style={[styles.navBtn, !canNext && styles.navBtnDisabled]}
                accessibilityRole="button"
                accessibilityLabel="Next month"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.navArrow} maxFontSizeMultiplier={1.3}>
                  ›
                </Text>
              </TouchableOpacity>
            </View>

            {/* 7-Column Days of Week Header */}
            <View style={styles.daysOfWeekRow}>
              {monthView.daysOfWeek.map((dayName, idx) => (
                <View key={idx} style={styles.dayOfWeekCol}>
                  <Text
                    style={styles.dayOfWeekText}
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.3}
                  >
                    {dayName.slice(0, 1)}
                  </Text>
                </View>
              ))}
            </View>

            {/* Month Weeks Grid */}
            <View style={styles.weeksContainer}>
              {monthView.weeks.map((week, weekIdx) => (
                <View key={weekIdx} style={styles.weekRow}>
                  {week.map((cell) => {
                    const isPadding = !cell.isCurrentMonth;
                    const isDisabled = cell.isDisabled || isPadding;
                    const isSelected = cell.isSelected && cell.isCurrentMonth;
                    const isToday =
                      cell.isToday && cell.isCurrentMonth && !isSelected;

                    return (
                      <TouchableOpacity
                        key={cell.date}
                        onPress={() => handleSelectDay(cell.date)}
                        disabled={isDisabled}
                        activeOpacity={isDisabled ? 1 : 0.7}
                        style={[
                          styles.dayCell,
                          isPadding && styles.cellPadding,
                          isDisabled && !isPadding && styles.cellDisabled,
                          isToday && styles.cellToday,
                          isSelected && styles.cellSelected,
                        ]}
                        accessibilityRole={isDisabled ? 'text' : 'button'}
                        accessibilityLabel={cell.accessibleLabel}
                        accessibilityState={
                          isSelected ? { selected: true } : undefined
                        }
                      >
                        <Text
                          numberOfLines={1}
                          maxFontSizeMultiplier={1.3}
                          style={[
                            styles.dayNumberText,
                            isPadding && styles.textPadding,
                            isDisabled && !isPadding && styles.textDisabled,
                            isToday && styles.textToday,
                            isSelected && styles.textSelected,
                          ]}
                        >
                          {cell.dayOfMonth}
                        </Text>
                        {isToday ? (
                          <View style={styles.todayIndicatorDot} />
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>

            {/* Modal Footer with "Today" Shortcut & Cancel */}
            <View style={styles.modalFooter}>
              {isTodayAllowed ? (
                <TouchableOpacity
                  style={styles.todayShortcutBtn}
                  onPress={handleSelectToday}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`Select Today (${formatDisplayDate(todayDate)})`}
                >
                  <Text
                    style={styles.todayShortcutText}
                    maxFontSizeMultiplier={1.3}
                  >
                    Today
                  </Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.todaySpacer} />
              )}

              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={handleClose}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Cancel date selection"
              >
                <Text style={styles.cancelBtnText} maxFontSizeMultiplier={1.3}>
                  Cancel
                </Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: theme.spacing.xs + 2,
    width: '100%',
  },
  label: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.infoText,
    marginBottom: theme.spacing.sm - 2,
  },
  fieldTrigger: {
    height: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing.md + 2,
    backgroundColor: theme.colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldTriggerError: {
    borderColor: theme.colors.error,
    borderWidth: 1.5,
  },
  fieldTriggerDisabled: {
    backgroundColor: theme.colors.surfaceMuted,
    opacity: 0.6,
  },
  fieldText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    fontWeight: theme.fontWeight.medium,
  },
  fieldPlaceholder: {
    color: theme.colors.textMuted,
    fontWeight: theme.fontWeight.regular,
  },
  calendarIcon: {
    fontSize: 16,
  },
  errorText: {
    color: theme.colors.error,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing.xs,
  },
  helperText: {
    color: theme.colors.textMuted,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing.xs,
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
    maxWidth: 360,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 8,
  },
  calendarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  monthLabelText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navBtnDisabled: {
    opacity: 0.3,
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  navArrow: {
    fontSize: 20,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    lineHeight: 22,
  },
  daysOfWeekRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  dayOfWeekCol: {
    flex: 1,
    alignItems: 'center',
  },
  dayOfWeekText: {
    fontSize: 11,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textMuted,
  },
  weeksContainer: {
    gap: 6,
    marginBottom: theme.spacing.lg,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 6,
  },
  dayCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    backgroundColor: theme.colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 2,
  },
  cellPadding: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    opacity: 0.2,
  },
  cellDisabled: {
    backgroundColor: theme.colors.surfaceMuted,
    borderColor: theme.colors.borderSubtle,
    opacity: 0.35,
  },
  cellToday: {
    borderColor: theme.colors.primary,
    borderWidth: 2,
    backgroundColor: theme.colors.primarySubtle,
  },
  cellSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  dayNumberText: {
    fontSize: 13,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.text,
  },
  textPadding: {
    color: theme.colors.textMuted,
  },
  textDisabled: {
    color: theme.colors.textMuted,
  },
  textToday: {
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.bold,
  },
  textSelected: {
    color: '#ffffff',
    fontWeight: theme.fontWeight.bold,
  },
  todayIndicatorDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.primary,
    marginTop: 2,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
    paddingTop: theme.spacing.md,
  },
  todayShortcutBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.primarySubtle,
    borderWidth: 1,
    borderColor: theme.colors.primaryLight,
  },
  todayShortcutText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
  },
  todaySpacer: {
    flex: 1,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cancelBtnText: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.textSecondary,
  },
});
