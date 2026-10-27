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
                LAST UPDATED: [LAST UPDATED]
              </Text>
            </View>
            <View style={styles.activePill}>
              <Text style={styles.activePillText} maxFontSizeMultiplier={1.3}>
                Alpha Release
              </Text>
            </View>
          </View>

          <Text style={styles.heroTitle} maxFontSizeMultiplier={1.3}>
            Privacy Policy
          </Text>
          <Text style={styles.heroSubtitle} maxFontSizeMultiplier={1.3}>
            This policy describes what data App Steps collects, how it is stored in the cloud, and
            how third-party services are used. We believe your project notes and habits belong to you.
          </Text>
        </View>

        {/* 1. Core Principles */}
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
                We do not include advertising SDKs, behavioral ad networks, or cross-app tracking
                beacons. We do not sell, rent, or trade your personal information.
              </Text>
            </View>
          </View>

          <View style={styles.bulletItem}>
            <Text style={styles.bulletSymbol}>🔒</Text>
            <View style={styles.bulletTextGroup}>
              <Text style={styles.bulletTitle} maxFontSizeMultiplier={1.3}>
                Row-Level Database Protection
              </Text>
              <Text style={styles.bulletDesc} maxFontSizeMultiplier={1.3}>
                Database tables enforce PostgreSQL Row-Level Security (RLS) rules. Your
                authenticated user session can query and update only your own records.
              </Text>
            </View>
          </View>

          <View style={styles.bulletItem}>
            <Text style={styles.bulletSymbol}>⚡</Text>
            <View style={styles.bulletTextGroup}>
              <Text style={styles.bulletTitle} maxFontSizeMultiplier={1.3}>
                Self-Service Deletion
              </Text>
              <Text style={styles.bulletDesc} maxFontSizeMultiplier={1.3}>
                You can permanently erase your entire account, authentication record, and all
                stored cloud data anytime directly within the app.
              </Text>
            </View>
          </View>
        </View>

        {/* 2. What Data We Store */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            2. Data We Collect &amp; Cloud Storage
          </Text>

          <View style={styles.subCategoryBlock}>
            <Text style={styles.subCategoryTitle} maxFontSizeMultiplier={1.3}>
              Account Credentials &amp; Profile
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Email &amp; Password:</Text> Handled by Supabase Auth
              using salted password hashes.
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Display Name &amp; Timezone:</Text> Your profile name
              and preferred timezone (used to align daily challenge windows to your local calendar).
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Age &amp; Terms Records:</Text> Timestamps recording
              your affirmation of being 18+ and acceptance of our terms.
            </Text>
          </View>

          <View style={styles.subCategoryBlock}>
            <Text style={styles.subCategoryTitle} maxFontSizeMultiplier={1.3}>
              Cloud Storage of Projects &amp; Progress
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              Your project tracking data is stored in the cloud in our Supabase PostgreSQL database
              so your progress syncs reliably across your sessions:
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Projects:</Text> Title, category, duration (15 or 30
              days), start date, and status (active, paused, completed, abandoned).
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Daily Work Logs:</Text> The date worked, completion
              notes, optional blockers, next step, and time spent.
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Milestones:</Text> Milestone titles, target due dates,
              and completion status.
            </Text>
            <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
              • <Text style={styles.boldText}>Streaks &amp; Badges:</Text> Consecutive daily runs
              and earned milestone badges.
            </Text>
          </View>
        </View>

        {/* 3. Third-Party Service Providers */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            3. Third-Party Services
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            App Steps relies on the following third-party infrastructure providers:
          </Text>

          <View style={styles.providerRow}>
            <Text style={styles.providerName} maxFontSizeMultiplier={1.3}>
              Supabase
            </Text>
            <Text style={styles.providerDesc} maxFontSizeMultiplier={1.3}>
              Hosts our cloud PostgreSQL database, handles user authentication, and runs our
              backend functions and account deletion workflows.
            </Text>
          </View>

          <View style={styles.providerRow}>
            <Text style={styles.providerName} maxFontSizeMultiplier={1.3}>
              Brevo
            </Text>
            <Text style={styles.providerDesc} maxFontSizeMultiplier={1.3}>
              Sends transactional authentication emails, such as 6-digit confirmation codes and
              password recovery links. Brevo does not receive your project notes or daily progress
              logs.
            </Text>
          </View>

          <View style={styles.providerRow}>
            <Text style={styles.providerName} maxFontSizeMultiplier={1.3}>
              Google &amp; GitHub Sign-In
            </Text>
            <Text style={styles.providerDesc} maxFontSizeMultiplier={1.3}>
              Optional social authentication providers that allow you to sign in using your existing
              Google or GitHub account. We only receive your verified email and authentication token;
              we do not access your repositories, files, or contacts.
            </Text>
          </View>
        </View>

        {/* 4. Self-Service Deletion */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            4. Self-Service Account Deletion
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            You can permanently purge your data at any time from within the application:
          </Text>

          <View style={styles.deletionBox}>
            <Text style={styles.deletionBoxTitle} maxFontSizeMultiplier={1.3}>
              How Account Deletion Works:
            </Text>
            <Text style={styles.deletionBoxItem} maxFontSizeMultiplier={1.3}>
              1. Open Manage Account &gt; Delete Account &amp; All Data.
            </Text>
            <Text style={styles.deletionBoxItem} maxFontSizeMultiplier={1.3}>
              2. Confirm by typing DELETE.
            </Text>
            <Text style={styles.deletionBoxItem} maxFontSizeMultiplier={1.3}>
              3. Our server function immediately removes your user profile, projects, logs,
              milestones, streaks, and consent records from the database.
            </Text>
            <Text style={styles.deletionBoxItem} maxFontSizeMultiplier={1.3}>
              4. Your authentication identity is deleted from Supabase Auth, and local session tokens
              are cleared from your device.
            </Text>
          </View>

          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            Once completed, this deletion is immediate and cannot be recovered.
          </Text>
        </View>

        {/* Contact and Links */}
        <View style={styles.footerActionCard}>
          <Text style={styles.footerCardTitle} maxFontSizeMultiplier={1.3}>
            Questions or Feedback?
          </Text>
          <Text style={styles.footerCardDesc} maxFontSizeMultiplier={1.3}>
            For inquiries regarding our privacy practices or data handling, contact us at{' '}
            <Text style={styles.boldText}>[CONTACT EMAIL]</Text>.
          </Text>

          <View style={styles.footerButtonsCol}>
            {session ? (
              <TouchableOpacity
                style={styles.accountActionBtn}
                onPress={() => router.push('/account')}
                accessibilityRole="button"
                accessibilityLabel="Manage Account"
              >
                <Text style={styles.accountActionBtnText} maxFontSizeMultiplier={1.3}>
                  Manage Account &amp; Data →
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

            <TouchableOpacity
              style={styles.termsLinkBtn}
              onPress={() => router.push('/terms')}
              accessibilityRole="button"
              accessibilityLabel="View Terms of Service"
            >
              <Text style={styles.termsLinkBtnText} maxFontSizeMultiplier={1.3}>
                View Terms of Service →
              </Text>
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
  footerButtonsCol: {
    width: '100%',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginTop: theme.spacing.xs,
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
  termsLinkBtn: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
  },
  termsLinkBtnText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.primary,
    fontWeight: theme.fontWeight.semiBold,
  },
});
