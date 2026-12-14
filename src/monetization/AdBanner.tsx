/**
 * Bottom banner on the round screen (v0.5.1, owner request 2026-12-15): anchored
 * adaptive banner in the free space under the lifeline buttons. Renders nothing
 * when ads are off, consent does not allow ads yet, or the ad fails to load —
 * the layout then looks exactly as before.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { env } from '../env';
import { track } from '../analytics';
import { adsNative, useAds } from './adsConsent';

export function AdBanner({ placement }: { placement: string }) {
  const canRequestAds = useAds((s) => s.canRequestAds);
  const [failed, setFailed] = useState(false);
  const m = adsNative();
  const unitId = __DEV__ ? m?.TestIds.ADAPTIVE_BANNER : env.ADMOB_BANNER_ID;
  if (!m || !canRequestAds || !unitId || failed) return null;
  const { BannerAd, BannerAdSize } = m;
  return (
    <View style={{ alignItems: 'center', paddingTop: 6 }}>
      <BannerAd
        unitId={unitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        onAdLoaded={() => track('ad_banner_loaded', { placement })}
        onAdFailedToLoad={() => setFailed(true)}
      />
    </View>
  );
}
