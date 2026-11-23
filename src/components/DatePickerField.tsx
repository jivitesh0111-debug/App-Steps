import React, { useState, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Modal,
  Pressable,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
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
  const { colors, typography, radii, isDark } = useTheme();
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
      <Text
        style={[
          styles.label,
          {
            color: colors.textPrimary,
            fontFamily: typography.fontFamilies.semiBold,
          },
        ]}
        maxFontSizeMultiplier={1.3}
      >
        {label}
        {required ? ' *' : ''}
      </Text>

      {/* Read-Only Field Trigger (Keyboard never opens) */}
      <TouchableOpacity
        style={[
          styles.fieldTrigger,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.coral : colors.border,
            borderRadius: radii.input || 16,
          },
          disabled && { backgroundColor: colors.disabledSurface, opacity: 0.6 },
        ]}
        onPress={handleOpen}
        disabled={disabled}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? formatDisplayDate(value) : 'No date selected'}`}
      >
        <Text
          style={[
            styles.fieldText,
            {
              color: value ? colors.textPrimary : colors.textTertiary,
              fontFamily: typography.fontFamilies.medium,
            },
          ]}
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {displayDateText}
        </Text>
        <Feather name="calendar" size={18} color={colors.coral} />
      </TouchableOpacity>

      {/* Error or Helper Message */}
      {error ? (
        <Text
          style={[
            styles.errorText,
            {
              color: colors.coral,
              fontFamily: typography.fontFamilies.medium,
            },
          ]}
          maxFontSizeMultiplier={1.3}
        >
          {error}
        </Text>
      ) : helperText ? (
        <Text
          style={[
            styles.helperText,
            {
              color: colors.textSecondary,
              fontFamily: typography.fontFamilies.regular,
            },
          ]}
          maxFontSizeMultiplier={1.3}
        >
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
        <Pressable
          style={[
            styles.modalOverlay,
            {
              backgroundColor: isDark ? 'rgba(0, 0, 0, 0.75)' : 'rgba(15, 23, 42, 0.6)',
            },
          ]}
          onPress={handleClose}
        >
          <Pressable
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            {/* Calendar Header with Navigation */}
            <View style={styles.calendarHeader}>
              <TouchableOpacity
                onPress={handlePrevMonth}
                disabled={!canPrev}
                style={[
                  styles.navBtn,
                  {
                    backgroundColor: colors.surfaceTint,
                    borderColor: colors.border,
                  },
                  !canPrev && styles.navBtnDisabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text
                  style={[styles.navArrow, { color: colors.textPrimary }]}
                  maxFontSizeMultiplier={1.3}
                >
                  ‹
                </Text>
              </TouchableOpacity>

              <Text
                style={[
                  styles.monthLabelText,
                  {
                    color: colors.textPrimary,
                    fontFamily: typography.fontFamilies.bold,
                  },
                ]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.3}
              >
                {monthView.monthLabel}
              </Text>

              <TouchableOpacity
                onPress={handleNextMonth}
                disabled={!canNext}
                style={[
                  styles.navBtn,
                  {
                    backgroundColor: colors.surfaceTint,
                    borderColor: colors.border,
                  },
                  !canNext && styles.navBtnDisabled,
                ]}
                accessibilityRole="button"
                accessibilityLabel="Next month"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text
                  style={[styles.navArrow, { color: colors.textPrimary }]}
                  maxFontSizeMultiplier={1.3}
                >
                  ›
                </Text>
              </TouchableOpacity>
            </View>

            {/* 7-Column Days of Week Header */}
            <View style={styles.daysOfWeekRow}>
              {monthView.daysOfWeek.map((dayName, idx) => (
                <View key={idx} style={styles.dayOfWeekCol}>
                  <Text
                    style={[
                      styles.dayOfWeekText,
                      { color: colors.textTertiary },
                    ]}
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
                          {
                            backgroundColor: colors.surface,
                            borderColor: colors.border,
                          },
                          isPadding && styles.cellPadding,
                          isDisabled &&
                            !isPadding && [
                              styles.cellDisabled,
                              { backgroundColor: colors.surfaceTint, borderColor: colors.border },
                            ],
                          isToday && {
                            borderColor: colors.blue,
                            borderWidth: 2,
                            backgroundColor: colors.blueSoft,
                          },
                          isSelected && {
                            backgroundColor: colors.lime,
                            borderColor: colors.lime,
                          },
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
                            { color: colors.textPrimary },
                            isPadding && { color: colors.textTertiary },
                            isDisabled && !isPadding && { color: colors.textTertiary },
                            isToday && {
                              color: isDark ? colors.blue : '#1D4ED8',
                              fontWeight: '700',
                            },
                            isSelected && {
                              color: '#242424',
                              fontWeight: '700',
                            },
                          ]}
                        >
                          {cell.dayOfMonth}
                        </Text>
                        {isToday ? (
                          <View
                            style={[
                              styles.todayIndicatorDot,
                              { backgroundColor: colors.blue },
                            ]}
                          />
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
            </View>

            {/* Modal Footer with "Today" Shortcut & Cancel */}
            <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
              {isTodayAllowed ? (
                <TouchableOpacity
                  style={[
                    styles.todayShortcutBtn,
                    {
                      backgroundColor: colors.blueSoft,
                      borderColor: colors.blue,
                    },
                  ]}
                  onPress={handleSelectToday}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`Select Today (${formatDisplayDate(todayDate)})`}
                >
                  <Text
                    style={[
                      styles.todayShortcutText,
                      { color: isDark ? colors.blue : '#1D4ED8' },
                    ]}
                    maxFontSizeMultiplier={1.3}
                  >
                    Today
                  </Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.todaySpacer} />
              )}

              <TouchableOpacity
                style={[
                  styles.cancelBtn,
                  {
                    backgroundColor: colors.surfaceTint,
                    borderColor: colors.border,
                  },
                ]}
                onPress={handleClose}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Cancel date selection"
              >
                <Text
                  style={[styles.cancelBtnText, { color: colors.textSecondary }]}
                  maxFontSizeMultiplier={1.3}
                >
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
    marginVertical: 4,
    width: '100%',
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 6,
  },
  fieldTrigger: {
    minHeight: 56,
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fieldText: {
    fontSize: 15,
    lineHeight: 20,
  },
  errorText: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  helperText: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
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
    marginBottom: 16,
  },
  monthLabelText: {
    fontSize: 16,
    lineHeight: 22,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navBtnDisabled: {
    opacity: 0.3,
  },
  navArrow: {
    fontSize: 20,
    fontWeight: '700',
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
    fontWeight: '700',
  },
  weeksContainer: {
    gap: 6,
    marginBottom: 16,
  },
  weekRow: {
    flexDirection: 'row',
    gap: 6,
  },
  dayCell: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 2,
  },
  cellPadding: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    opacity: 0.15,
  },
  cellDisabled: {
    opacity: 0.35,
  },
  dayNumberText: {
    fontSize: 13,
    fontWeight: '600',
  },
  todayIndicatorDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 2,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: 14,
  },
  todayShortcutBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  todayShortcutText: {
    fontSize: 13,
    fontWeight: '700',
  },
  todaySpacer: {
    flex: 1,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
