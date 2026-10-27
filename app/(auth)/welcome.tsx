import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Button } from '../../src/components/ui';
import { theme } from '../../src/theme';

export default function WelcomeScreen() {
  const router = useRouter();

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>Android Beta · 18+ Only</Text>
          </View>
          <Text style={styles.title}>App Steps</Text>
          <Text style={styles.subtitle}>
            Finish your personal projects through structured 15-day or 30-day challenges.
          </Text>
        </View>

        <View style={styles.featureList}>
          <View style={styles.featureItem}>
            <Text style={styles.featureIcon}>🎯</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>Clear Timeframes</Text>
              <Text style={styles.featureDesc}>
                Focus on one realistic 15 or 30-day goal without project management overhead.
              </Text>
            </View>
          </View>

          <View style={styles.featureItem}>
            <Text style={styles.featureIcon}>🔥</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>Daily Consistency & Streaks</Text>
              <Text style={styles.featureDesc}>
                Log one qualifying daily step to build momentum, stay consistent, and earn milestone badges.
              </Text>
            </View>
          </View>

          <View style={styles.featureItem}>
            <Text style={styles.featureIcon}>🔒</Text>
            <View style={styles.featureTextContainer}>
              <Text style={styles.featureTitle}>Private by Default</Text>
              <Text style={styles.featureDesc}>
                Your daily notes, blockers, and project details are private to you alone.
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.actions}>
          <Button
            title="Create Account"
            variant="primary"
            onPress={() => router.push('/(auth)/sign-up')}
          />
          <Button
            title="Sign In"
            variant="outline"
            onPress={() => router.push('/(auth)/sign-in')}
          />
          <View style={styles.disclaimerLinksRow}>
            <TouchableOpacity onPress={() => router.push('/terms')}>
              <Text style={styles.disclaimerLink}>Terms of Service</Text>
            </TouchableOpacity>
            <Text style={styles.disclaimerDot}>•</Text>
            <TouchableOpacity onPress={() => router.push('/privacy')}>
              <Text style={styles.disclaimerLink}>Privacy Policy</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
    paddingHorizontal: theme.spacing.xxl,
    paddingVertical: theme.spacing.xxxl,
    justifyContent: 'space-between',
  },
  header: {
    alignItems: 'center',
    marginTop: theme.spacing.xl,
    marginBottom: theme.spacing.xxxl - 4,
  },
  badge: {
    backgroundColor: theme.colors.primaryLight,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm - 2,
    borderRadius: theme.borderRadius.xl + 4,
    marginBottom: theme.spacing.lg,
  },
  badgeText: {
    color: theme.colors.primaryHover,
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.semiBold,
  },
  title: {
    fontSize: theme.fontSize.hero + 2,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm + 2,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: theme.fontSize.lg,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 24,
    paddingHorizontal: theme.spacing.sm,
  },
  featureList: {
    marginVertical: theme.spacing.md,
  },
  featureItem: {
    flexDirection: 'row',
    marginBottom: theme.spacing.xl,
    alignItems: 'flex-start',
  },
  featureIcon: {
    fontSize: 24,
    marginRight: theme.spacing.md + 2,
    marginTop: 2,
  },
  featureTextContainer: {
    flex: 1,
  },
  featureTitle: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  featureDesc: {
    fontSize: theme.fontSize.md,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  actions: {
    marginTop: theme.spacing.xxl,
  },
  disclaimerLinksRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: theme.spacing.md + 2,
    gap: theme.spacing.sm,
  },
  disclaimerLink: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.medium,
  },
  disclaimerDot: {
    fontSize: theme.fontSize.xs,
    color: theme.colors.textMuted,
  },
});
