/**
 * PostHog analytics (docs/11 §4). Autocapture is off; every event is explicit.
 * No-op when EXPO_PUBLIC_POSTHOG_KEY is empty so the dev client runs clean.
 */
import { useEffect } from 'react';
import Constants from 'expo-constants';
import { env } from '../env';
import { useAuth } from '../auth/store';
import { currentLang } from '../i18n';

type Props = Record<string, unknown>;

interface Client {
  capture(event: string, props?: Props): void;
  screen(name: string, props?: Props): void;
  identify(id: string, props?: Props): void;
  reset(): void;
}

let client: Client | null = null;
let commonProps: Props = {};
const queue: Array<[string, Props | undefined]> = [];
const appSessionId = Math.random().toString(36).slice(2, 10);

/** Called once from the root layout. */
export function useAnalyticsBootstrap() {
  const { session, isAnonymous, hasUsername } = useAuth();

  useEffect(() => {
    if (client || !env.POSTHOG_KEY) return;
    try {
      // Lazy require so the module is not evaluated when analytics is off.
      const { PostHog } = require('posthog-react-native') as { PostHog: new (k: string, o?: Props) => Client };
      client = new PostHog(env.POSTHOG_KEY, { host: env.POSTHOG_HOST, captureAppLifecycleEvents: false, disabled: false });
      for (const [e, p] of queue) client.capture(e, p);
      queue.length = 0;
    } catch {
      client = null;
    }
  }, []);

  useEffect(() => {
    commonProps = {
      lang: currentLang(),
      is_anon: isAnonymous,
      has_username: hasUsername,
      app_version: Constants.expoConfig?.version ?? 'dev',
      session_id: appSessionId,
    };
    if (client && session?.user?.id) client.identify(session.user.id, { is_anon: isAnonymous, has_username: hasUsername });
  }, [session?.user?.id, isAnonymous, hasUsername]);
}

// ─── local ring buffer (v0.4.8 C-3) ──────────────────────────────────────────
// The feedback sheet attaches the current screen and the last 20 events to a
// problem report. In memory only, never persisted; props are reduced to short
// scalar values and anything that could identify a person is dropped.
const RING_MAX = 20;
const ring: Array<{ e: string; t: string; p?: Record<string, string | number | boolean> }> = [];
let lastScreen: string | null = null;
const PERSONAL = /user|name|email|mail|token|text|url|phone|ip/i;

function scrub(props?: Props): Record<string, string | number | boolean> | undefined {
  if (!props) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(props)) {
    if (PERSONAL.test(k)) continue;
    if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
    else if (typeof v === 'string' && v.length <= 40) out[k] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The last ≤ 20 tracked events, oldest first (feedback attachment). */
export const recentEvents = () => ring.slice();
/** The last screen_view (feedback attachment). */
export const currentScreen = () => lastScreen;

/** Event names are snake_case per docs/11; properties are merged with the common set. */
export function track(event: string, props?: Props) {
  ring.push({ e: event, t: new Date().toISOString(), p: scrub(props) });
  if (ring.length > RING_MAX) ring.shift();
  const merged = { ...commonProps, ...props };
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.log('[track]', event, props ?? '');
  }
  if (!env.POSTHOG_KEY) return;
  if (client) client.capture(event, merged);
  else queue.push([event, merged]);
}

export function screenView(screen: string) {
  lastScreen = screen;
  track('screen_view', { screen });
}

export function analyticsReset() {
  client?.reset();
}
