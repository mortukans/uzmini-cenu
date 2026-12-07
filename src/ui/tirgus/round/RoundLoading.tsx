/**
 * On-theme loading screen for a round that is still fetching (E-03). Replaces the
 * old dark skeleton (which rendered dark-on-light and looked like a broken
 * "prescreen"): a category-tinted ground with a shimmering photo card and chip
 * placeholders, so the round looks like it is arriving rather than glitching.
 * Shown only in the rare case the data isn't ready before navigation.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { TirgusThemeProvider, useT } from '../index';
import { TText } from '../TText';
import { StickerCard } from '../StickerCard';
import type { CategoryFilter } from '../../../api/types';

const TINT: Record<string, string> = { cars: '#8FD3FF', flats: '#FF9EBB', houses: '#7FE3C0', all: '#FF9F1C' };

function Shimmer({ radius = 22 }: { radius?: number }) {
  const x = useSharedValue(-0.4);
  useEffect(() => { x.value = withRepeat(withTiming(1.1, { duration: 1100, easing: Easing.inOut(Easing.ease) }), -1, false); }, [x]);
  const sweep = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 360 }, { skewX: '-18deg' }] }));
  return (
    <View pointerEvents="none" style={{ ...StyleAbsolute, borderRadius: radius, overflow: 'hidden' }}>
      <Animated.View style={[{ position: 'absolute', top: -20, bottom: -20, width: 120, backgroundColor: 'rgba(255,255,255,0.35)' }, sweep]} />
    </View>
  );
}

function Inner({ category, counter, onClose }: { category: CategoryFilter; counter: string; onClose: () => void }) {
  const t = useT();
  const tint = t.mode === 'dark' ? t.bg : (TINT[category] ?? TINT.all);
  const block = t.mode === 'dark' ? t.paper : 'rgba(255,255,255,0.55)';
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: tint }} edges={['top', 'left', 'right', 'bottom']}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 8 }}>
        <StickerCard fill={t.paper} radius="pill" shadow="sm" outline={t.line} pad={0} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <TText variant="h3" color={t.ink}>✕</TText>
        </StickerCard>
        <TText variant="bodyBold" color={t.ink}>{counter}</TText>
        <View style={{ width: 44 }} />
      </View>
      <View style={{ paddingHorizontal: 16, gap: 14, marginTop: 6 }}>
        {/* photo card */}
        <StickerCard fill={t.line} shadow="md" radius="card" outline={t.line} pad={0} style={{ height: 224, overflow: 'hidden' }}>
          <View style={{ flex: 1, backgroundColor: block }}><Shimmer /></View>
        </StickerCard>
        {/* chip row */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[64, 88, 72].map((wd, i) => (
            <View key={i} style={{ height: 30, width: wd, borderRadius: 999, backgroundColor: block, overflow: 'hidden' }}><Shimmer radius={999} /></View>
          ))}
        </View>
        {/* cabinet silhouette */}
        <View style={{ height: 150, borderRadius: 28, backgroundColor: block, marginTop: 6, overflow: 'hidden' }}><Shimmer radius={28} /></View>
      </View>
    </SafeAreaView>
  );
}

export function RoundLoading(props: { category: CategoryFilter; counter: string; onClose: () => void }) {
  return (
    <TirgusThemeProvider>
      <Inner {...props} />
    </TirgusThemeProvider>
  );
}

const StyleAbsolute = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };
