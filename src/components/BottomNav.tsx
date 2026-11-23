/**
 * src/components/BottomNav.tsx
 * 4-Tab Bottom Navigation adhering to App Steps Design Rules:
 * - 64dp bar height + bottom safe area inset.
 * - Background matches colors.bg (#F5F5F0 Light / #000000 Pure-Black Dark).
 * - 1dp subtle top border: colors.border (#E5E5DE Light / #303030 Dark).
 * - Systematic mixed icon style: outline icon + muted label when inactive;
 *   filled icon + bold primary label when active.
 * - NO colored pill or highlight box behind active tab icon.
 * - Every tab touch target >= 48x48dp.
 * - Tabs: Home ('/'), Projects ('/projects'), Groups ('/groups'), Profile ('/account').
 * - Zero emojis.
 */

import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

export type BottomNavTab = 'home' | 'projects' | 'groups' | 'profile';

export interface BottomNavProps {
  activeTab: BottomNavTab;
}

interface TabConfig {
  id: BottomNavTab;
  label: string;
  route: string;
  activeIcon: keyof typeof Ionicons.glyphMap;
  inactiveIcon: keyof typeof Ionicons.glyphMap;
}

const TABS: TabConfig[] = [
  {
    id: 'home',
    label: 'Home',
    route: '/',
    activeIcon: 'home',
    inactiveIcon: 'home-outline',
  },
  {
    id: 'projects',
    label: 'Projects',
    route: '/projects',
    activeIcon: 'folder',
    inactiveIcon: 'folder-outline',
  },
  {
    id: 'groups',
    label: 'Groups',
    route: '/groups',
    activeIcon: 'people',
    inactiveIcon: 'people-outline',
  },
  {
    id: 'profile',
    label: 'Profile',
    route: '/account',
    activeIcon: 'person',
    inactiveIcon: 'person-outline',
  },
];

export function BottomNav({ activeTab }: BottomNavProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, typography, isDark } = useTheme();

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.bg,
          borderTopColor: colors.border,
          paddingBottom: insets.bottom,
        },
      ]}
      accessibilityRole="tablist"
    >
      <View style={styles.bar}>
        {TABS.map((tab) => {
          const isActive = tab.id === activeTab;
          const iconName = isActive ? tab.activeIcon : tab.inactiveIcon;
          const itemColor = isActive
            ? colors.textPrimary
            : (isDark ? '#80807A' : colors.textSecondary);

          return (
            <Pressable
              key={tab.id}
              onPress={() => {
                if (!isActive) {
                  router.replace(tab.route as any);
                }
              }}
              accessibilityRole="tab"
              accessibilityLabel={`${tab.label} tab`}
              accessibilityState={{ selected: isActive }}
              style={styles.tabItem}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            >
              <Ionicons
                name={iconName}
                size={22}
                color={itemColor}
              />
              <Text
                style={[
                  styles.label,
                  {
                    color: itemColor,
                    fontFamily: isActive
                      ? typography.fontFamilies.semiBold
                      : typography.fontFamilies.medium,
                  },
                ]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderTopWidth: 1,
  },
  bar: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
  },
  tabItem: {
    flex: 1,
    height: 64,
    minHeight: 48,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  label: {
    fontSize: 11,
    lineHeight: 14,
  },
});
