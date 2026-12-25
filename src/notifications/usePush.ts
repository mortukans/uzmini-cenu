/**
 * usePushNotifications — called once from app/_layout.tsx.
 * - Real device only: ask permission, get Expo push token (projectId from
 *   Constants.expoConfig.extra.eas.projectId; skips gracefully if missing),
 *   register via RPC once a session exists (every account is anonymous).
 * - Foreground handler: banner + sound for invites, silent list entry for results.
 * - Response listener + cold-start response → route by data.type (linking.ts).
 * Depends on: src/auth/store, src/api/rpc.registerPushToken, ./linking.
 */
import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { registerPushToken } from '../api/rpc';
import { useAuth } from '../auth/store';
import { isConfigured } from '../env';
import { openPushPath, routeForPush } from './linking';

const LOUD_TYPES = new Set(['duel_invite', 'duel_accepted', 'room_invite', 'friend_request']);

Notifications.setNotificationHandler({
  handleNotification: async (n) => {
    const type = (n.request.content.data as { type?: string } | undefined)?.type ?? '';
    const loud = LOUD_TYPES.has(type);
    return { shouldShowBanner: loud, shouldShowList: true, shouldPlaySound: loud, shouldSetBadge: false };
  },
});

const projectId = (): string | undefined =>
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
  (Constants as unknown as { easConfig?: { projectId?: string } | null }).easConfig?.projectId;

/**
 * Register for push. Idempotent.
 * - `prompt: false` (default, used on launch): register ONLY if permission is
 *   already granted — never show the system dialog. The OS prompt on first launch
 *   over onboarding (D-05) was this function requesting on mount.
 * - `prompt: true` (used after the first daily, behind an in-app "Jā" card): may
 *   show the system dialog. You get one system prompt, so spend it then.
 * Returns the token or null.
 */
export async function registerPushIfPossible({ prompt = false }: { prompt?: boolean } = {}): Promise<string | null> {
  if (!Device.isDevice || Platform.OS === 'web' || !isConfigured) return null;
  const pid = projectId();
  if (!pid) {
    if (__DEV__) console.warn('[push] no EAS projectId in app config; skipping registration');
    return null;
  }
  try {
    const perm = await Notifications.getPermissionsAsync();
    let status = perm.status;
    if (status !== 'granted') {
      if (!prompt || !perm.canAskAgain) return null; // never prompt on launch
      status = (await Notifications.requestPermissionsAsync()).status;
    }
    if (status !== 'granted') return null;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: pid });
    await registerPushToken(token, Platform.OS === 'android' ? 'android' : 'ios');
    return token;
  } catch (e) {
    if (__DEV__) console.warn('[push] registration failed', e);
    return null;
  }
}

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

/** iOS notification permission right now. 'unavailable': web / simulator, nothing to ask for. */
export async function pushPermission(): Promise<PushPermission> {
  if (!Device.isDevice || Platform.OS === 'web') return 'unavailable';
  try {
    const p = await Notifications.getPermissionsAsync();
    return p.status === 'granted' ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
  } catch { return 'unavailable'; }
}

export function usePushNotifications() {
  const ready = useAuth((s) => s.ready);
  const uid = useAuth((s) => s.session?.user.id ?? null);
  const registeredFor = useRef<string | null>(null);
  const handledCold = useRef(false);

  // Register once per user id. Tried again on every return to the app until it worked:
  // notifications switched on in iOS Settings, or no connection the first time.
  useEffect(() => {
    if (!ready || !uid) return;
    const register = () => {
      if (registeredFor.current === uid) return;
      void registerPushIfPossible().then((token) => { if (token) registeredFor.current = uid; });
    };
    register();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') register(); });
    return () => sub.remove();
  }, [ready, uid]);

  // Route on tap: warm/background via listener, cold start via last response.
  useEffect(() => {
    if (!ready) return;
    const route = (resp: Notifications.NotificationResponse | null) => {
      const path = routeForPush(resp?.notification.request.content.data);
      if (path) openPushPath(path);
    };
    const sub = Notifications.addNotificationResponseReceivedListener(route);
    if (!handledCold.current) {
      handledCold.current = true;
      Notifications.getLastNotificationResponseAsync().then(route).catch(() => undefined);
    }
    return () => sub.remove();
  }, [ready]);
}
