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

export default function TermsScreen() {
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
          Terms of Service
        </Text>
        <View style={styles.headerRightSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {/* Intro Card */}
        <View style={styles.heroCard}>
          <View style={styles.badgeRow}>
            <View style={styles.dateBadge}>
              <Text style={styles.dateBadgeText} maxFontSizeMultiplier={1.3}>
                LAST UPDATED: [LAST UPDATED]
              </Text>
            </View>
            <View style={styles.alphaBadge}>
              <Text style={styles.alphaBadgeText} maxFontSizeMultiplier={1.3}>
                Alpha Release
              </Text>
            </View>
          </View>

          <Text style={styles.heroTitle} maxFontSizeMultiplier={1.3}>
            Terms of Service
          </Text>
          <Text style={styles.heroSubtitle} maxFontSizeMultiplier={1.3}>
            These plain-language terms describe the agreement between you and App Steps for using
            the personal challenge tracker during our alpha testing period.
          </Text>
        </View>

        {/* 1. Eligibility */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            1. Eligibility (18+ Only)
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            App Steps is strictly intended for individuals who are at least 18 years of age. By
            creating an account, confirming consent, or using the application, you affirm that you
            are 18 years of age or older and legally capable of agreeing to these terms.
          </Text>
        </View>

        {/* 2. Your Account */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            2. Your Account &amp; Security
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            You are responsible for maintaining the confidentiality of your account credentials
            (email, password, or connected third-party provider accounts) and for all actions taken
            under your account. If you suspect unauthorized access, please notify us immediately at{' '}
            <Text style={styles.highlightText}>[CONTACT EMAIL]</Text>.
          </Text>
        </View>

        {/* 3. Your Logs Stay Yours */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            3. Your Logs Stay Yours (Ownership)
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            You retain 100% ownership, copyright, and intellectual property rights over everything
            you record in App Steps. This includes your project names, descriptions, daily progress
            notes, blockers, next steps, time logs, and milestone goals.
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            App Steps claims no intellectual property rights, commercial licenses, or ownership
            over what you write, design, or build.
          </Text>
        </View>

        {/* 4. Acceptable Use */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            4. Acceptable Use
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            You agree to use App Steps solely for lawful personal project tracking. You agree not to:
          </Text>
          <Text style={styles.bulletItem} maxFontSizeMultiplier={1.3}>
            • Attempt to probe, tamper with, bypass, or circumvent database Row-Level Security rules.
          </Text>
          <Text style={styles.bulletItem} maxFontSizeMultiplier={1.3}>
            • Interfere with or disrupt the application, servers, or networks connected to App Steps.
          </Text>
          <Text style={styles.bulletItem} maxFontSizeMultiplier={1.3}>
            • Transmit malicious code, automated scraping bots, or unauthorized API requests.
          </Text>
        </View>

        {/* 5. No Warranty ("As Is") */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            5. No Warranty (&ldquo;As-Is&rdquo; Alpha Service)
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            App Steps is currently provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
            basis during this early alpha testing phase. While we employ rigorous database safeguards
            and encrypted cloud storage, we make no express or implied warranties regarding 100%
            uninterrupted service availability, fitness for a specific purpose, or total error-free
            operation.
          </Text>
        </View>

        {/* 6. Termination and Deletion */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            6. Termination &amp; Self-Service Deletion
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            You may stop using App Steps at any time. You can permanently erase your entire account,
            authentication identity, and all stored projects and logs at any moment via the in-app
            &ldquo;Delete Account &amp; All Data&rdquo; button inside Manage Account.
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            We reserve the right to suspend or terminate access to accounts that violate these
            acceptable use rules or attempt security attacks against the service.
          </Text>
        </View>

        {/* 7. Changes */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeading} maxFontSizeMultiplier={1.3}>
            7. Changes to These Terms
          </Text>
          <Text style={styles.bodyText} maxFontSizeMultiplier={1.3}>
            We may update these terms as new features are added. When terms change, we will update the
            &ldquo;Last Updated&rdquo; date at the top of this document. Continued use of App Steps
            following updates indicates your agreement to the updated terms.
          </Text>
        </View>

        {/* 8. Contact */}
        <View style={styles.footerActionCard}>
          <Text style={styles.footerCardTitle} maxFontSizeMultiplier={1.3}>
            8. Contact Us
          </Text>
          <Text style={styles.footerCardDesc} maxFontSizeMultiplier={1.3}>
            If you have questions, feedback, or concerns regarding these terms, please contact us
            at <Text style={styles.highlightText}>[CONTACT EMAIL]</Text>.
          </Text>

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
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
    flexWrap: 'wrap',
  },
  dateBadge: {
    backgroundColor: theme.colors.surfaceMuted,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  dateBadgeText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.textSecondary,
    letterSpacing: 0.5,
  },
  alphaBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.sm,
  },
  alphaBadgeText: {
    fontSize: theme.fontSize.xs,
    fontWeight: theme.fontWeight.bold,
    color: '#0369A1',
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
    gap: theme.spacing.sm,
  },
  sectionHeading: {
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.text,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    paddingBottom: theme.spacing.sm,
    marginBottom: theme.spacing.xs,
  },
  bodyText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 22,
  },
  bulletItem: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    lineHeight: 22,
    paddingLeft: theme.spacing.xs,
  },
  highlightText: {
    fontWeight: theme.fontWeight.bold,
    color: theme.colors.primary,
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
