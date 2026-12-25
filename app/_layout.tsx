import 'react-native-gesture-handler';
import '../src/i18n';
import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { AppState, Platform, View } from 'react-native';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { useAuth } from '../src/auth/store';
import { usePushNotifications } from '../src/notifications/usePush';
import { useAnalyticsBootstrap } from '../src/analytics';
import { RewardOverlay } from '../src/ui/tirgus/rewards/RewardOverlay';
import { FeedbackSheet } from '../src/ui/tirgus/feedback/FeedbackSheet';
import { useShakePref, useShakeToReport } from '../src/feedback/useShakeToReport';
import { useThemeSetting } from '../src/ui/tirgus/themeStore';
import { neutrals } from '../src/ui/tirgus/theme';
import { getDaily } from '../src/api/rpc';
import { getPrefs } from '../src/game/storage';
import { isConfigured } from '../src/env';
import { initAds } from '../src/monetization/adsConsent';

const bg = neutrals.light.bg;

// E-06: keep the native brand splash (yellow / ink + logo) up instead of flashing a
// black screen then a grey spinner. We hide it only once fonts + auth are ready AND
// Home's first data (today's daily) has resolved, or after 2.5 s at most — so Home is
// already painted when the splash fades. No ActivityIndicator screen in between.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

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
  const uid = useAuth((s) => s.session?.user.id ?? null);
  const [fontsLoaded] = useFonts(TIRGUS_FONTS);
  const loadTheme = useThemeSetting((s) => s.load);
  useEffect(() => { void bootstrap(); void loadTheme(); }, [bootstrap, loadTheme]);
  // v0.5.1 banner ads: Google consent form (EEA) after the splash, then the SDK.
  useEffect(() => { if (ready && fontsLoaded) void initAds(); }, [ready, fontsLoaded]);
  // v0.4.8 C-3: shake-to-report follows the Profile setting (default on).
  useEffect(() => { void getPrefs().then((p) => useShakePref.getState().set(p.shakeToReport)); }, []);
  // Back in the foreground → refetch what is stale. Without this Home kept showing yesterday's
  // finished daily when the app had stayed in memory overnight (react-query only knows the web's focus).
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
    return () => sub.remove();
  }, []);
  usePushNotifications();
  useAnalyticsBootstrap();
  useShakeToReport();

  // Hide the native splash once everything Home needs for its first paint is ready
  // (fonts, auth, today's daily — same ['daily', uid] query Home reads), capped at 2.5 s.
  useEffect(() => {
    if (!ready || !fontsLoaded) return;
    let hidden = false;
    const hide = () => { if (hidden) return; hidden = true; void SplashScreen.hideAsync().catch(() => undefined); };
    const warm = isConfigured
      ? queryClient.prefetchQuery({ queryKey: ['daily', uid], queryFn: getDaily }).catch(() => undefined)
      : Promise.resolve();
    void warm.then(hide);
    const cap = setTimeout(hide, 2500);
    return () => clearTimeout(cap);
  }, [ready, fontsLoaded, uid]);

  // While not ready, keep the native splash on screen (return a bare ground-coloured
  // view, never a spinner — the splash is still covering it).
  if (!ready || !fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: bg }} />;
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
          <Stack.Screen name="album" options={{ presentation: 'modal' }} />
          <Stack.Screen name="sign-in" options={{ presentation: 'modal' }} />
          <Stack.Screen name="duel/[duelId]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="room/[code]" options={{ gestureEnabled: false }} />
          <Stack.Screen name="r/[code]" />
          <Stack.Screen name="d/[number]" />
        </Stack>
        <RewardOverlay />
        {/* Report a problem / Suggest an idea — opened from Profile or by shaking the phone */}
        <FeedbackSheet />
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
