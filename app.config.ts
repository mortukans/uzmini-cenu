import type { ConfigContext, ExpoConfig } from 'expo/config';
// Version lives in a JSON file so both the Expo config loader (here) and the Metro
// bundler (Profile screen) can read the one value — a .ts import breaks the config
// loader, which can't resolve a sibling TypeScript module.
import versionJson from './src/version.json';

const BUNDLE_ID = 'lv.uzminicenu.app';
const APP_VERSION = versionJson.version;
// AdMob app id (public; it ships in Info.plist as GADApplicationIdentifier).
const ADMOB_IOS_APP_ID = process.env.ADMOB_IOS_APP_ID || 'ca-app-pub-8093231342012061~5071850811';
// Empty until the uzminicenu.lv domain is owned. No host ⇒ no associated domains /
// app-link intent filters are registered (web deep links stay off).
const LINK_HOST = (process.env.EXPO_PUBLIC_UNIVERSAL_LINK_HOST ?? '').trim();
const WEB_LINKS = LINK_HOST.length > 0;
// Reversed Google iOS client id. Empty → the Google Sign-In plugin is omitted (it throws on a missing scheme).
const GOOGLE_IOS_URL_SCHEME = (process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME ?? '').trim();

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Uzmini Cenu',
  slug: 'uzmini-cenu',
  scheme: 'uzminicenu',
  version: APP_VERSION,
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  // Localised iOS permission texts (InfoPlist.strings per language).
  locales: { lv: './locales/lv.json', ru: './locales/ru.json', en: './locales/en.json' },
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: false,
    usesAppleSignIn: true,
    ...(WEB_LINKS ? { associatedDomains: [`applinks:${LINK_HOST}`] } : {}),
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      UIBackgroundModes: ['remote-notification'],
      CFBundleAllowMixedLocalizations: true,
      CFBundleLocalizations: ['lv', 'ru', 'en'],
    },
    entitlements: { 'aps-environment': 'production' },
  },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: {
      backgroundColor: '#0F1115',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    ...(WEB_LINKS ? {
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [{ scheme: 'https', host: LINK_HOST, pathPrefix: '/r' }, { scheme: 'https', host: LINK_HOST, pathPrefix: '/d' }],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    } : {}),
  },
  web: { favicon: './assets/favicon.png', bundler: 'metro' },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-localization',
    // E-06: brand splash — yellow (light) / ink (dark) ground with the tag logo, no black
    // screen and no grey spinner. The native splash stays up until Home's first data
    // resolves (app/_layout.tsx hides it), so Home is already complete when it fades.
    ['expo-splash-screen', {
      backgroundColor: '#FFD534',
      image: './assets/splash-logo.png',
      imageWidth: 180,
      dark: { backgroundColor: '#14112B', image: './assets/splash-logo.png', imageWidth: 180 },
    }],
    ['expo-notifications', { color: '#F5B840' }],
    'expo-apple-authentication',
    // UI sounds only: no background audio (App Review 2.5.4 rejected 0.5.1 for the default
    // UIBackgroundModes=audio) and no microphone (the default usage text is unused).
    ['expo-audio', { enableBackgroundPlayback: false, microphonePermission: false }],
    // v0.4.8 C-3 feedback: one screenshot from the photo library (PHPicker). No camera / mic.
    ['expo-image-picker', {
      photosPermission: 'Lets you attach a screenshot to a problem report.',
      cameraPermission: false,
      microphonePermission: false,
    }],
    // Shake-to-report reads only the accelerometer, which needs no motion permission.
    ['expo-sensors', { motionPermission: false }],
    // v0.5.1 banner ads. No userTrackingUsageDescription on purpose: no ATT prompt, no IDFA,
    // so App Review does not treat the app as tracking. GDPR consent is Google's UMP form.
    ['react-native-google-mobile-ads', { iosAppId: ADMOB_IOS_APP_ID, androidAppId: 'ca-app-pub-3940256099942544~3347511713' }],
    // The Google plugin throws without a valid reversed client id → omit it when unset.
    ...(GOOGLE_IOS_URL_SCHEME.startsWith('com.googleusercontent.apps.')
      ? [['@react-native-google-signin/google-signin', { iosUrlScheme: GOOGLE_IOS_URL_SCHEME }] as [string, object]]
      : []),
    ...(process.env.EXPO_PUBLIC_SENTRY_DSN
      ? [['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT }] as [string, object]]
      : []),
  ],
  experiments: { typedRoutes: true },
  extra: { eas: { projectId: process.env.EAS_PROJECT_ID ?? 'c5390816-5979-4f90-81b8-d15b5e63f401' } },
  updates: { url: `https://u.expo.dev/${process.env.EAS_PROJECT_ID ?? 'c5390816-5979-4f90-81b8-d15b5e63f401'}` },
  runtimeVersion: { policy: 'appVersion' },
});
