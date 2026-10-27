import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '../src/features/auth';
import { theme } from '../src/theme';

export default function PrivacyPolicyScreen() {
  const router = useRouter();
  const { session } = useAuth();

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else if (session) {
      router.replace('/');
    } else {
      router.replace('/(auth)/welcome');
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.headerBar}>
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          <Text style={styles.backButtonText} maxFontSizeMultiplier={1.3}>
            ← Back
          </Text>
        </TouchableOpacity>
        <Text style={styles.headerBarTitle} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          Privacy Policy
        </Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Policy Intro Card */}
        <View style={styles.heroCard}>
          <View style={styles.versionRow}>
            <View style={styles.versionBadge}>
              <Text style={styles.versionBadgeText} maxFontSizeMultiplier={1.3}>
                VERSION 1.0 • OCTOBER 2026
              </Text>
            </View>
            <View style={styles.activePill}>
              <Text style={styles.activePillText} maxFontSizeMultiplier={1.3}>
                Active
              </Text>
            </View>
          </View>

          <Text style={styles.heroTitle} maxFontSizeMultiplier={1.3}>
            Privacy & Data Stewardship
          </Text>
          <Text style={styles.heroSubtitle} maxFontSizeMultiplier={1.3}>
            App Steps is built around personal accountability and software craft. We believe your
            focus, project notes, and habit data belong exclusively to you.
          </Text>
        </View>

        {/* Core Principles */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            1. Core Principles
          </Text>
          <View style={styles.bulletItem}>
            <Text style={styles.bulletSymbol}>🛡️</Text>
            <View style={styles.bulletTextGroup}>
              <Text style={styles.bulletTitle} maxFontSizeMultiplier={1.3}>
                Zero Third-Party Ad Tracking
              </Text>
              <Text style={styles.bulletDesc} maxFontSizeMultiplier={1.3}>
                We do not use advertising SDKs, behavioral tracking beacons, or cross-app analytics
                trackers. We never sell, rent, or broker your personal information.
              </Text>
            </View>
          </View>

          <View style={styles.bulletItem}>
            <Text style={styles.bulletSymbol}>🔒</Text>
            <View style={styles.bulletTextGroup}>
              <Text style={styles.bulletTitle} maxFontSizeMultiplier={1.3}>
                Row-Level Security (RLS)
              </Text>
              <Text style={styles.bulletDesc} maxFontSizeMultiplier={1.3}>
                Every database table is guarded by strict PostgreSQL Row-Level Security rules. Only
                your authenticated session can query or modify your personal projects, daily logs,
                and milestone progress.
              </Text>
            </View>
          </View>

          <View style={styles.bulletItem}>
            <Text style={styles.bulletSymbol}>⚡</Text>
            <View style={styles.bulletTextGroup}>
              <Text style={styles.bulletTitle} maxFontSizeMultiplier={1.3}>
                Instant Self-Service Deletion
              </Text>
              <Text style={styles.bulletDesc} maxFontSizeMultiplier={1.3}>
                You retain complete sovereignty over your data. You can permanently erase your entire
                account and all associated logs anytime with one confirmation in the app.
              </Text>
            </View>
          </View>
        </View>

        {/* What Data We Store */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            2. Information We Collect & Store
          </Text>

          <View style={styles.subCategoryBlock}>
            <Text style={styles.subCategoryTitle} maxFontSizeMultiplier={1.3}>
              Account & Legal Attestation
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Email & Password:</Text> Stored securely in Supabase
              Auth using cryptographic salted hashes.
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Profile & Timezone:</Text> Your display name and
              primary timezone (used to anchor daily streak calculations to your local calendar).
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Consent Records:</Text> Timestamps recording your
              affirmation of 18+ age eligibility and agreement to Terms & Privacy v1.0.
            </Text>
          </View>

          <View style={styles.subCategoryBlock}>
            <Text style={styles.subCategoryTitle} maxFontSizeMultiplier={1.3}>
              Projects & Progress Tracking
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Challenge Projects:</Text> Project title, category,
              15-day or 30-day duration, start date, and status (active, paused, completed, abandoned).
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Daily Work Logs:</Text> The calendar date of work,
              summary of what you finished, optional blockers encountered, next action step, and
              time spent.
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Milestones:</Text> Milestone titles, target due dates,
              and completion timestamps.
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Streaks & Achievements:</Text> Consecutive daily runs
              and milestone badge awards.
            </Text>
          </View>
        </View>

        {/* Infrastructure & Third-Party Service Providers */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            3. Infrastructure & Service Providers
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            We operate exclusively with vetted infrastructure partners who adhere to rigorous
            privacy standards:
          </Text>

          <View style={styles.providerRow}>
            <Text style={styles.providerName} maxFontSizeMultiplier={1.3}>
              Supabase Inc. (Backend & Database)
            </Text>
            <Text style={styles.providerDesc} maxFontSizeMultiplier={1.3}>
              Hosts our PostgreSQL database, authentication system, and edge functions with TLS 1.3
              encryption in transit and AES-256 encryption at rest.
            </Text>
          </View>

          <View style={styles.providerRow}>
            <Text style={styles.providerName} maxFontSizeMultiplier={1.3}>
              Brevo / Sendinblue (Transactional SMTP)
            </Text>
            <Text style={styles.providerDesc} maxFontSizeMultiplier={1.3}>
              Used solely to transmit essential transactional authentication emails (email
              verification codes and password reset tokens). Brevo is never provided your challenge
              notes, project descriptions, or progress logs.
            </Text>
          </View>
        </View>

        {/* Data Retention & Self-Service Deletion */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            4. Self-Service Deletion & Retention
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            You hold the right to purge your information at any time. When you trigger account
            deletion from the Account Management screen:
          </Text>

          <View style={styles.deletionBox}>
            <Text style={styles.deletionBoxTitle} maxFontSizeMultiplier={1.3}>
              Atomic Purge Process:
            </Text>
            <Text style={styles.deletionBoxItem} maxFontSizeMultiplier={1.3}>
              1. Our verified edge function securely runs the privileged deletion workflow.
            </Text>
            <Text style={styles.deletionBoxItem} maxFontSizeMultiplier={1.3}>
              2. All profile rows, projects, daily logs, milestones, streaks, badges, and consent
              records are permanently wiped from the database.
            </Text>
            <Text style={styles.deletionBoxItem} maxFontSizeMultiplier={1.3}>
              3. Your authentication user identity is deleted from Supabase Auth.
            </Text>
            <Text style={styles.deletionBoxItem} maxFontSizeMultiplier={1.3}>
              4. Local device session keys are erased from secure storage.
            </Text>
          </View>

          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            Once confirmed by typing &ldquo;DELETE&rdquo;, this operation is irreversible.
          </Text>
        </View>

        {/* Contact and Account Link */}
        <View style={styles.footerActionCard}>
          <Text style={styles.footerCardTitle} maxFontSizeMultiplier={1.3}>
            Questions or Privacy Requests?
          </Text>
          <Text style={styles.footerCardDesc} maxFontSizeMultiplier={1.3}>
            For inquiries regarding our privacy standards or data stewardship, please consult the
            official repository documentation or manage your account directly.
          </Text>

          {session ? (
            <TouchableOpacity
              style={styles.accountActionBtn}
              onPress={() => router.push('/account')}
              accessibilityRole="button"
              accessibilityLabel="Manage Account"
            >
              <Text style={styles.accountActionBtnText} maxFontSizeMultiplier={1.3}>
                Manage Account & Data →
              </Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.accountActionBtn}
              onPress={handleBack}
              accessibilityRole="button"
              accessibilityLabel="Return to App"
            >
              <Text style={styles.accountActionBtnText} maxFontSizeMultiplier={1.3}>
                Return to App
              </Text>
            </TouchableOpacity>
          )}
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
  headerBar: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  backButton: {
    paddingVertical: theme.spacing.xs,
    paddingRight: theme.spacing.md,
  },
  backButtonText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
  headerBarTitle: {
    fontSize: theme.fontSize.md,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  headerRightSpacer: {
    width: 48,
  },
  scrollContent: {
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.xxxl + 8,
    gap: theme.spacing.lg,
  },
  heroCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.xl,
  },
  versionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
    flexWrap: 'wrap',
  },
  versionBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  versionBadgeText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
    letterSpacing: 0.5,
  },
  activePill: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  activePillText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: '#03543F',
  },
  heroTitle: {
    fontSize: theme.fontSize.xxl,
    fontWeight: theme.fontWeight.extraBold,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  heroSubtitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    lineHeight: 22,
  },
  sectionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.xl,
    gap: theme.spacing.md,
  },
  sectionHeading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingBottom: theme.spacing.sm,
  },
  bulletItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: theme.spacing.md,
    marginTop: theme.spacing.xs,
  },
  bulletSymbol: {
    fontSize: 20,
    lineHeight: 24,
  },
  bulletTextGroup: {
    flex: 1,
  },
  bulletTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 2,
  },
  bulletDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  subCategoryBlock: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    gap: theme.spacing.xs,
  },
  subCategoryTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    marginBottom: 4,
  },
  bodyText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  boldText: {
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
  },
  providerRow: {
    backgroundColor: theme.colors.surfaceMuted,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    gap: 4,
  },
  providerName: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semiBold,
    color: theme.colors.text,
  },
  providerDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 20,
  },
  deletionBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    gap: 6,
    marginVertical: theme.spacing.xs,
  },
  deletionBoxTitle: {
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.bold,
    color: '#991B1B',
  },
  deletionBoxItem: {
    fontSize: theme.fontSize.xs + 1,
    color: '#7F1D1D',
    lineHeight: 18,
  },
  footerActionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing.xl,
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  footerCardTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    textAlign: 'center',
  },
  footerCardDesc: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: theme.spacing.xs,
  },
  accountActionBtn: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
  },
  accountActionBtnText: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.bold,
    color: '#FFFFFF',
  },
});
