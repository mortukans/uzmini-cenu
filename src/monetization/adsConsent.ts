/**
 * AdMob bootstrap (v0.5.1): Google UMP consent first (EEA/UK GDPR form, configured in
 * AdMob → Privacy & messaging), then the SDK. Banner ads render only once
 * `canRequestAds` is true. No App Tracking Transparency prompt and no
 * NSUserTrackingUsageDescription: the app never asks for the IDFA, so it does not
 * "track" in Apple's sense. Never blocks the game; every failure just means no ad.
 */
import { Platform } from 'react-native';
import { create } from 'zustand';
import { env } from '../env';

type Native = typeof import('react-native-google-mobile-ads');
let native: Native | null = null;
/** Lazily loaded so web (metro stub) and Jest never touch the native module. */
export function adsNative(): Native | null {
  if (Platform.OS === 'web' || !env.ADS_ENABLED) return null;
  if (!native) {
    try { native = require('react-native-google-mobile-ads') as Native; } catch { native = null; }
  }
  return native?.BannerAd ? native : null;
}

interface AdsState {
  canRequestAds: boolean;
  /** EEA users must be able to change their consent later (Profile → "Reklāmu privātums"). */
  privacyOptionsRequired: boolean;
}
export const useAds = create<AdsState>(() => ({ canRequestAds: false, privacyOptionsRequired: false }));

const stateFrom = (m: Native, info: { canRequestAds: boolean; privacyOptionsRequirementStatus: string }): AdsState => ({
  canRequestAds: info.canRequestAds,
  privacyOptionsRequired: info.privacyOptionsRequirementStatus === m.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
});

let started = false;
/** Called once from the root layout. Safe to call when ads are off (no-op). */
export async function initAds(): Promise<void> {
  if (started) return;
  started = true;
  const m = adsNative();
  if (!m) return;
  try {
    useAds.setState(stateFrom(m, await m.AdsConsent.gatherConsent()));
  } catch {
    // Consent service unreachable: the SDK may still allow ads from a previous session.
    try {
      // (and the Profile row to withdraw consent must stay reachable).
      useAds.setState(stateFrom(m, await m.AdsConsent.getConsentInfo()));
    } catch { /* no ads */ }
  }
  if (!useAds.getState().canRequestAds) return;
  try { await m.default().initialize(); } catch { useAds.setState({ canRequestAds: false }); }
}

/** Re-open Google's consent form (Profile row; only shown when the SDK says it is required). */
export async function showAdPrivacyOptions(): Promise<void> {
  const m = adsNative();
  if (!m) return;
  try {
    const info = await m.AdsConsent.showPrivacyOptionsForm();
    useAds.setState({ canRequestAds: info.canRequestAds });
    if (info.canRequestAds) await m.default().initialize();
  } catch { /* form unavailable */ }
}
