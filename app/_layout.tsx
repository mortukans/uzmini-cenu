import 'react-native-gesture-handler';
import '../src/i18n';
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { View, ActivityIndicator } from 'react-native';
import { useFonts } from 'expo-font';
import { useAuth } from '../src/auth/store';
import { usePushNotifications } from '../src/notifications/usePush';
import { useAnalyticsBootstrap } from '../src/analytics';
import { RewardOverlay } from '../src/ui/tirgus/rewards/RewardOverlay';
import { useThemeSetting } from '../src/ui/tirgus/themeStore';
import { neutrals } from '../src/ui/tirgus/theme';

const bg = neutrals.light.bg;

// Tirgus redesign fonts. Keys match src/ui/tirgus/theme.ts `fonts`.
// Loaded at runtime so the family names are exactly these strings.
const TIRGUS_FONTS = {
  Unbounded_900Black: require('../assets/fonts/Unbounded_900Black.ttf'),
  Onest_400Regular: require('../assets/fonts/Onest_400Regular.ttf'),
  Onest_500Medium: require('../assets/fonts/Onest_500Medium.ttf'),
  Onest_700Bold: require('../assets/fonts/Onest_700Bold.ttf'),
  JetBrainsMono_500Medium: require('../assets/fonts/JetBrainsMono_500Medium.ttf'),
  JetBrainsMono_700Bold: require('../assets/fonts/JetBrainsMono_700Bold.ttf'),
};

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
});

export default function RootLayout() {
  const { ready, bootstrap } = useAuth();
  const [fontsLoaded] = useFonts(TIRGUS_FONTS);
  const loadTheme = useThemeSetting((s) => s.load);
  useEffect(() => { void bootstrap(); void loadTheme(); }, [bootstrap, loadTheme]);
  usePushNotifications();
  useAnalyticsBootstrap();

  if (!ready || !fontsLoaded) {
    return (
      <View style={{ flex: 1, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={neutrals.light.ink} />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: bg }}>
      <QueryClientProvider client={queryClient}>
        <StatusBar style="dark" />
        {/* Native push (slide), not a cross-fade — a fade shows two opaque screens at
            once on device (D-06). Modal screens below set their own slide-up. */}
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: bg }, animation: 'slide_from_right' }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="onboarding" options={{ presentation: 'fullScreenModal' }} />
          {/* Round screens: no iOS swipe-back (a horizontal swipe on the photos popped the screen mid-round). Leaving is only via ✕. */}
          <Stack.Screen name="play/[sessionId]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="daily/info" options={{ presentation: 'modal' }} />
          <Stack.Screen name="daily/result" options={{ presentation: 'modal' }} />
          <Stack.Screen name="leaderboard" options={{ presentation: 'modal' }} />
          <Stack.Screen name="album" options={{ presentation: 'modal' }} />
          <Stack.Screen name="sign-in" options={{ presentation: 'modal' }} />
          <Stack.Screen name="duel/[duelId]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="room/[code]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="r/[code]" />
          <Stack.Screen name="d/[number]" />
        </Stack>
        <RewardOverlay />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
