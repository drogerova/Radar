import { Tabs } from 'expo-router/js-tabs';
import React from 'react';

import { Icon, type IconName } from '@/components/Icon';
import { useAuth } from '@/lib/auth';
import { colors, fonts } from '@/lib/theme';

function icon(name: IconName) {
  const TabIcon = ({ color }: { color: unknown }) => <Icon name={name} color={color as string} size={24} />;
  TabIcon.displayName = `TabIcon(${name})`;
  return TabIcon;
}

export default function TabsLayout() {
  const { profile, session } = useAuth();
  // never mount data screens for an anonymous visitor (Stack.Protected redirects to /login)
  if (!session || !profile) return null;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.faint,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: fonts.bodyBold, fontSize: 11, marginBottom: 6 },
      }}>
      <Tabs.Screen name="index" options={{ title: 'Hrát', tabBarIcon: icon('play'), tabBarButtonTestID: 'tab-play' }} />
      <Tabs.Screen name="my" options={{ title: 'Moje zápasy', tabBarIcon: icon('calendar'), tabBarButtonTestID: 'tab-my' }} />
      <Tabs.Screen name="courts" options={{ title: 'Kurty', tabBarIcon: icon('pin'), tabBarButtonTestID: 'tab-courts' }} />
      <Tabs.Screen name="community" options={{ title: 'Komunita', tabBarIcon: icon('people'), tabBarButtonTestID: 'tab-community' }} />
      <Tabs.Screen name="profile" options={{
        title: 'Profil', tabBarIcon: icon('user'), tabBarButtonTestID: 'tab-profile',
        tabBarBadge: profile?.unread_notifications ? profile.unread_notifications : undefined,
      }} />
    </Tabs>
  );
}
