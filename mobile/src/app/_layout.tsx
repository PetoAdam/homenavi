import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ToastProvider } from '@/components/ui/Toast';
import { useReducedMotion } from '@/components/ui/primitives';
import { accountScreenOptions } from '@/lib/accountNavigation';
import { HomeDataProvider } from '@/state/HomeDataProvider';
import { SessionProvider, useSession } from '@/state/SessionProvider';
import { colors } from '@/theme/tokens';

void SplashScreen.preventAutoHideAsync().catch(() => {});
void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});

function SessionScopedData({ children }: { children: React.ReactNode }) {
  const { profile, user } = useSession();
  return <HomeDataProvider key={`${profile?.id || 'none'}:${user?.id || 'anonymous'}`}>{children}</HomeDataProvider>;
}

function RootNavigator() {
  const { status } = useSession();
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (status !== 'booting') void SplashScreen.hideAsync().catch(() => {});
  }, [status]);
  if (status === 'booting') return null;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background }, ...accountScreenOptions(reducedMotion) }}>
      <Stack.Protected guard={status === 'ready' || status === 'offline-ready'}>
        <Stack.Screen name="(tabs)" options={{ animation: reducedMotion ? 'none' : 'fade', gestureEnabled: false }} />
        <Stack.Screen name="device/[id]" options={{ fullScreenGestureEnabled: false }} />
        <Stack.Screen name="profile" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="people" />
      </Stack.Protected>
      <Stack.Protected guard={status !== 'ready' && status !== 'offline-ready'}>
        <Stack.Screen name="(auth)" options={{ animation: reducedMotion ? 'none' : 'fade', gestureEnabled: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>
          <SessionScopedData>
            <ToastProvider>
              <StatusBar style="light" />
              <RootNavigator />
            </ToastProvider>
          </SessionScopedData>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
