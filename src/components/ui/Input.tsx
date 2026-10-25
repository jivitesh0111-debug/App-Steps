import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TextInputProps,
  TouchableOpacity,
} from 'react-native';
import { theme } from '../../theme';

interface InputProps extends TextInputProps {
  label?: string;
  error?: string | null;
  helperText?: string;
  showPasswordToggle?: boolean;
}

export function Input({
  label,
  error,
  helperText,
  style,
  secureTextEntry,
  showPasswordToggle,
  ...props
}: InputProps) {
  const hasToggle = showPasswordToggle ?? Boolean(secureTextEntry);
  const [isSecure, setIsSecure] = useState(Boolean(secureTextEntry));

  return (
    <View style={styles.container}>
      {label ? (
        <Text style={styles.label} maxFontSizeMultiplier={1.3}>
          {label}
        </Text>
      ) : null}
      <View style={styles.inputWrapper}>
        <TextInput
          style={[
            styles.input,
            hasToggle && styles.inputWithToggle,
            !!error && styles.inputError,
            style,
          ]}
          placeholderTextColor={theme.colors.textMuted}
          autoCapitalize="none"
          secureTextEntry={hasToggle ? isSecure : secureTextEntry}
          maxFontSizeMultiplier={1.3}
          {...props}
        />
        {hasToggle ? (
          <TouchableOpacity
            style={styles.toggleButton}
            onPress={() => setIsSecure((prev) => !prev)}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={isSecure ? 'Show password' : 'Hide password'}
          >
            <Text style={styles.toggleText} maxFontSizeMultiplier={1.3}>
              {isSecure ? 'Show' : 'Hide'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? (
        <Text style={styles.errorText} maxFontSizeMultiplier={1.3}>
          {error}
        </Text>
      ) : helperText ? (
        <Text style={styles.helperText} maxFontSizeMultiplier={1.3}>
          {helperText}
        </Text>
      ) : null}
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
  inputWrapper: {
    position: 'relative',
    justifyContent: 'center',
    width: '100%',
  },
  input: {
    height: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing.md + 2,
    fontSize: theme.fontSize.lg,
    color: theme.colors.text,
    backgroundColor: theme.colors.surface,
  },
  inputWithToggle: {
    paddingRight: 64,
  },
  toggleButton: {
    position: 'absolute',
    right: theme.spacing.md,
    height: 48,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.xs + 2,
  },
  toggleText: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.primary,
  },
  inputError: {
    borderColor: theme.colors.error,
  },
  errorText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.error,
    marginTop: theme.spacing.xs,
  },
  helperText: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.xs,
  },
});
