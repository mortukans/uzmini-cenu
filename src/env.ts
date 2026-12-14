import { z } from 'zod';

/**
 * Public runtime config. EXPO_PUBLIC_* vars are inlined at build time.
 * Copy .env.example to .env and fill in your Supabase project values.
 */
const schema = z.object({
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(20),
  POSTHOG_KEY: z.string().optional(),
  POSTHOG_HOST: z.string().url().default('https://eu.i.posthog.com'),
  SENTRY_DSN: z.string().optional(),
  /** Public AdMob ids (they ship inside the app). Defaults are the real Uzmini Cenu ids. */
  ADMOB_BANNER_ID: z.string().optional(),
  ADMOB_INTERSTITIAL_ID: z.string().optional(),
  ADMOB_REWARDED_ID: z.string().optional(),
  ADS_ENABLED: z.coerce.boolean().default(false),
  // Empty until the uzminicenu.lv domain is actually owned. Empty ⇒ web links are
  // disabled everywhere (no https links in share text, no associated domains).
  UNIVERSAL_LINK_HOST: z.string().default(''),
  /** Google Sign-In (optional; the Google button is hidden when WEB_CLIENT_ID is missing). */
  GOOGLE_WEB_CLIENT_ID: z.string().optional(),
  GOOGLE_IOS_CLIENT_ID: z.string().optional(),
  /** Reversed iOS client id (com.googleusercontent.apps.xxx); consumed by app.config.ts. */
  GOOGLE_IOS_URL_SCHEME: z.string().optional(),
});

// Filled in from AdMob (Apps → Uzmini Cenu → Ad units → round_bottom_banner).
const ADMOB_BANNER_DEFAULT = 'ca-app-pub-8093231342012061/2641962742';

const parsed = schema.safeParse({
  SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co',
  SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-anon-key-placeholder',
  POSTHOG_KEY: process.env.EXPO_PUBLIC_POSTHOG_KEY || undefined,
  POSTHOG_HOST: process.env.EXPO_PUBLIC_POSTHOG_HOST || undefined,
  SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN || undefined,
  ADMOB_BANNER_ID: process.env.EXPO_PUBLIC_ADMOB_BANNER_ID || ADMOB_BANNER_DEFAULT,
  ADMOB_INTERSTITIAL_ID: process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ID || undefined,
  ADMOB_REWARDED_ID: process.env.EXPO_PUBLIC_ADMOB_REWARDED_ID || undefined,
  ADS_ENABLED: process.env.EXPO_PUBLIC_ADS_ENABLED === 'true',
  UNIVERSAL_LINK_HOST: process.env.EXPO_PUBLIC_UNIVERSAL_LINK_HOST || undefined,
  GOOGLE_WEB_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined,
  GOOGLE_IOS_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined,
  GOOGLE_IOS_URL_SCHEME: process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME || undefined,
});

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid EXPO_PUBLIC_* configuration', parsed.error.flatten().fieldErrors);
  throw new Error('Invalid environment configuration');
}

export const env = parsed.data;
export const isConfigured = !env.SUPABASE_URL.includes('placeholder');
