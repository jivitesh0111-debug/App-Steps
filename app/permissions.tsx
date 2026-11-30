/**
 * app/permissions.tsx
 * Dedicated System Permissions Screen for App Steps:
 * - Clean editorial sectioned layout on colors.bg with 24dp horizontal padding.
 * - Explains all device permissions with live status badges.
 * - Runtime notification permission with smart action (Allow OS popup or Open Settings if permanently denied).
 * - AppState foreground listener to immediately refresh permission states.
 * - ZERO emojis.
 */

import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  Pressable,
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useTheme } from '../src/context/ThemeContext';
import { AppButton } from '../src/components/ui/AppButton';
import {
  getNotificationPermissionResponseAsync,
  requestOrOpenNotificationSettings,
  NotificationPermissionResponse,
} from '../src/lib/notifications';

export default function PermissionsScreen() {
  const router = useRouter();
  const { colors, typography, isDark } = useTheme();

  const [notifPermission, setNotifPermission] = useState<NotificationPermissionResponse>({
    status: 'undetermined',
    canAskAgain: true,
    granted: false,
  });
  const [isRequesting, setIsRequesting] = useState(false);

  useEffect(() => {
    let isSubscribed = true;

    getNotificationPermissionResponseAsync()
      .then((res) => {
        if (isSubscribed) {
          setNotifPermission(res);
        }
      })
      .catch(() => {});

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        getNotificationPermissionResponseAsync()
          .then((res) => {
            if (isSubscribed) {
              setNotifPermission(res);
            }
          })
          .catch(() => {});
      }
    });

    return () => {
      isSubscribed = false;
      subscription.remove();
    };
  }, []);

  const handleNotificationAction = async () => {
    if (isRequesting) return;
    setIsRequesting(true);
    try {
      await requestOrOpenNotificationSettings();
      const res = await getNotificationPermissionResponseAsync();
      setNotifPermission(res);
    } catch (err) {
      console.warn('[permissions] Error requesting permissions:', err);
    } finally {
      setIsRequesting(false);
    }
  };

  const isNotifGranted = notifPermission.status === 'granted';

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.bg }]} edges={['top', 'bottom', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Navigation Header */}
      <View style={styles.navHeader}>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.backButton,
            { backgroundColor: colors.surfaceTint, opacity: pressed ? 0.7 : 1 },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Feather name="arrow-left" size={20} color={colors.textPrimary} />
        </Pressable>
        <Text
          style={[
            styles.headerTitle,
            { color: colors.textPrimary, fontFamily: typography.fontFamilies.bold },
          ]}
        >
          Permissions
        </Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Intro Subtitle */}
        <View style={styles.introSection}>
          <Text style={[styles.introSubtitle, { color: colors.textSecondary }]}>
            App Steps only requests permissions required for your sprints and group alerts.
          </Text>
        </View>

        {/* Permissions Hairline List */}
        <View style={styles.listContainer}>
          {/* 1. Notifications (Runtime Permission) */}
          <View style={styles.permissionItem}>
            <View style={styles.itemTopRow}>
              <View style={styles.itemLeft}>
                <View style={[styles.iconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="bell" size={18} color={colors.textPrimary} />
                </View>
                <View style={styles.itemTextGroup}>
                  <Text
                    style={[
                      styles.itemTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Notifications
                  </Text>
                  <Text style={[styles.itemTypeLabel, { color: colors.textTertiary }]}>
                    Runtime Permission
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.badge,
                  {
                    backgroundColor: isNotifGranted ? colors.limeSoft : colors.coralSoft,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.badgeText,
                    {
                      color: isNotifGranted
                        ? isDark
                          ? colors.lime
                          : '#2D6B10'
                        : colors.coral,
                    },
                  ]}
                >
                  {isNotifGranted ? 'Allowed' : 'Not Allowed'}
                </Text>
              </View>
            </View>

            <Text style={[styles.itemDescription, { color: colors.textSecondary }]}>
              Daily streak reminders and live Challenge Group updates.
            </Text>

            {!isNotifGranted ? (
              <View style={styles.itemActionRow}>
                <AppButton
                  title={notifPermission.canAskAgain !== false ? 'Allow' : 'Open Settings'}
                  variant={notifPermission.canAskAgain !== false ? 'primary' : 'secondary'}
                  size="sm"
                  onPress={handleNotificationAction}
                  isLoading={isRequesting}
                  numberOfLines={1}
                  style={styles.actionButton}
                />
              </View>
            ) : null}
          </View>

          <View style={[styles.hairline, { backgroundColor: colors.border }]} />

          {/* 2. Photos & Avatar Picker (On-Demand System Picker) */}
          <View style={styles.permissionItem}>
            <View style={styles.itemTopRow}>
              <View style={styles.itemLeft}>
                <View style={[styles.iconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="image" size={18} color={colors.textPrimary} />
                </View>
                <View style={styles.itemTextGroup}>
                  <Text
                    style={[
                      styles.itemTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Photos & Avatar Picker
                  </Text>
                  <Text style={[styles.itemTypeLabel, { color: colors.textTertiary }]}>
                    On-Demand System Picker
                  </Text>
                </View>
              </View>

              <View style={[styles.badge, { backgroundColor: colors.surfaceTint, borderColor: colors.border, borderWidth: 1 }]}>
                <Text style={[styles.badgeText, { color: colors.textSecondary }]}>
                  On-Demand
                </Text>
              </View>
            </View>

            <Text style={[styles.itemDescription, { color: colors.textSecondary }]}>
              Select a single image from your gallery when setting a custom profile avatar.
            </Text>
          </View>

          <View style={[styles.hairline, { backgroundColor: colors.border }]} />

          {/* 3. Haptics & Vibration (System Granted) */}
          <View style={styles.permissionItem}>
            <View style={styles.itemTopRow}>
              <View style={styles.itemLeft}>
                <View style={[styles.iconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="smartphone" size={18} color={colors.textPrimary} />
                </View>
                <View style={styles.itemTextGroup}>
                  <Text
                    style={[
                      styles.itemTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Haptics & Vibration
                  </Text>
                  <Text style={[styles.itemTypeLabel, { color: colors.textTertiary }]}>
                    System Granted
                  </Text>
                </View>
              </View>

              <View style={[styles.badge, { backgroundColor: colors.surfaceTint, borderColor: colors.border, borderWidth: 1 }]}>
                <Text style={[styles.badgeText, { color: colors.textSecondary }]}>
                  Active
                </Text>
              </View>
            </View>

            <Text style={[styles.itemDescription, { color: colors.textSecondary }]}>
              Subtle tactile feedback for daily log completions, toggles, and celebrations.
            </Text>
          </View>

          <View style={[styles.hairline, { backgroundColor: colors.border }]} />

          {/* 4. Internet & Cloud Sync (System Granted) */}
          <View style={styles.permissionItem}>
            <View style={styles.itemTopRow}>
              <View style={styles.itemLeft}>
                <View style={[styles.iconSquircle, { backgroundColor: colors.surfaceTint }]}>
                  <Feather name="wifi" size={18} color={colors.textPrimary} />
                </View>
                <View style={styles.itemTextGroup}>
                  <Text
                    style={[
                      styles.itemTitle,
                      { color: colors.textPrimary, fontFamily: typography.fontFamilies.semiBold },
                    ]}
                  >
                    Internet & Cloud Sync
                  </Text>
                  <Text style={[styles.itemTypeLabel, { color: colors.textTertiary }]}>
                    System Granted
                  </Text>
                </View>
              </View>

              <View style={[styles.badge, { backgroundColor: colors.surfaceTint, borderColor: colors.border, borderWidth: 1 }]}>
                <Text style={[styles.badgeText, { color: colors.textSecondary }]}>
                  Active
                </Text>
              </View>
            </View>

            <Text style={[styles.itemDescription, { color: colors.textSecondary }]}>
              Syncs your sprints, daily logs, and Challenge Group leaderboards with Supabase.
            </Text>
          </View>
        </View>

        {/* Footer Guarantee */}
        <View style={[styles.footerGuarantee, { backgroundColor: colors.surfaceTint, borderColor: colors.border }]}>
          <Feather name="shield" size={16} color={colors.textTertiary} style={styles.footerIcon} />
          <Text style={[styles.footerNote, { color: colors.textTertiary }]}>
            App Steps never accesses your location, contacts, Bluetooth, or installed apps.
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  navHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    gap: 14,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 20,
    lineHeight: 26,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 40,
  },
  introSection: {
    marginBottom: 20,
  },
  introSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  listContainer: {
    marginBottom: 28,
  },
  permissionItem: {
    paddingVertical: 18,
    gap: 8,
  },
  itemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  itemLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconSquircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTextGroup: {
    flex: 1,
    gap: 2,
  },
  itemTitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  itemTypeLabel: {
    fontSize: 11,
    lineHeight: 15,
  },
  itemDescription: {
    fontSize: 13,
    lineHeight: 18,
    paddingLeft: 50,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  itemActionRow: {
    paddingLeft: 50,
    paddingTop: 6,
  },
  actionButton: {
    alignSelf: 'flex-start',
  },
  hairline: {
    height: 1,
    width: '100%',
  },
  footerGuarantee: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
    marginTop: 8,
  },
  footerIcon: {
    flexShrink: 0,
  },
  footerNote: {
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },
});
