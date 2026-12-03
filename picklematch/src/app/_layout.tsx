import { Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { SpaceGrotesk_500Medium, SpaceGrotesk_700Bold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LogoMark } from '@/components/Logo';
import { AuthProvider, useAuth } from '@/lib/auth';
import { colors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate() {
  const { ready, session, profile } = useAuth();
  if (!ready) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg }}><LogoMark size={72} /></View>;
  }
  const signedIn = !!session && !!profile;
  // Stack.Protected hides (and redirects away from) screens whose guard is false,
  // so nothing behind the login is ever rendered for an anonymous user.
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Protected guard={signedIn && !!profile?.onboarded}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="match/new" options={{ presentation: 'modal' }} />
        <Stack.Screen name="match/result/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="match/invite/[id]" options={{ presentation: 'modal' }} />
        <Stack.Screen name="match/[id]" />
        <Stack.Screen name="m/[code]" />
        <Stack.Screen name="player/[id]" />
        <Stack.Screen name="venue/[id]" />
        <Stack.Screen name="club/[id]" />
        <Stack.Screen name="club/new" />
        <Stack.Screen name="event/[id]" />
        <Stack.Screen name="event/new" />
        <Stack.Screen name="notifications" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded] = useFonts({ Manrope_500Medium, Manrope_700Bold, Manrope_800ExtraBold, SpaceGrotesk_500Medium, SpaceGrotesk_700Bold });
  useEffect(() => { if (loaded) SplashScreen.hideAsync().catch(() => {}); }, [loaded]);
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style="dark" />
        <Gate />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
