/**
 * Global reward overlay (mounted once in app/_layout). Shows queued reward
 * events one at a time: a level-up moment (confetti + the level disc popping in,
 * tap to dismiss) and sticker-unlock toasts that slide down from the top.
 * Honours Reduce Motion (no travel/confetti; still shows + auto-dismisses).
 */
import { useEffect } from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withSpring } from 'react-native-reanimated';
import { TirgusThemeProvider, useT } from '../ThemeProvider';
import { TText } from '../TText';
import { StickerCard } from '../StickerCard';
import { Lottie } from '../Lottie';
import { StickerBadge } from './StickerBadge';
import { useReduceMotion } from '../motion';
import { useRewards } from '../../../game/rewards';
import { stickerById } from '../../../game/stickers';

const CONFETTI = require('../../../../assets/lottie/confetti-stickers.json');
const TITLE_LV: Record<string, string> = { spectator: 'Skatītājs', haggler: 'Kaulētājs', marketWolf: 'Tirgus vilks', oracle: 'Cenu orākuls' };

function Inner() {
  const t = useT();
  const { t: tr } = useTranslation();
  const reduce = useReduceMotion();
  const event = useRewards((s) => s.queue[0]);
  const shift = useRewards((s) => s.shift);

  const pop = useSharedValue(reduce ? 1 : 0);
  const slide = useSharedValue(reduce ? 0 : -120);

  const dismiss = () => {
    pop.value = reduce ? 0 : withTiming(0, { duration: 140 });
    slide.value = reduce ? -120 : withTiming(-120, { duration: 160 });
    setTimeout(shift, reduce ? 0 : 160);
  };

  useEffect(() => {
    if (!event) return;
    if (event.kind === 'level') {
      pop.value = reduce ? 1 : withSpring(1, { damping: 10, stiffness: 140 });
    } else {
      slide.value = reduce ? 0 : withSpring(0, { damping: 14, stiffness: 160 });
    }
    const ms = event.kind === 'level' ? 2600 : 2400;
    const id = setTimeout(() => dismiss(), ms);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event]);

  const popStyle = useAnimatedStyle(() => ({ opacity: pop.value, transform: [{ scale: 0.6 + pop.value * 0.4 }] }));
  const slideStyle = useAnimatedStyle(() => ({ transform: [{ translateY: slide.value }] }));

  if (!event) return null;

  if (event.kind === 'level') {
    return (
      <Pressable style={StyleSheet.absoluteFill} onPress={dismiss}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: t.scrim, alignItems: 'center', justifyContent: 'center' }]}>
          {!reduce ? <Lottie source={CONFETTI} autoPlay loop={false} style={{ position: 'absolute', width: 360, height: 360 }} /> : null}
          <Animated.View style={[{ alignItems: 'center', gap: 12 }, popStyle]}>
            <StickerCard fill={t.accent.pink} shadow="arcade" radius="pill" outline={t.line} pad={0} style={{ width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center' }}>
              <TText variant="display" color={t.accent.inkOnAccent} style={{ fontSize: 52 }}>{event.level}</TText>
            </StickerCard>
            <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={0} style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
              <TText variant="h3" color={t.ink} style={{ textAlign: 'center' }}>{tr('rewards.level_up', { defaultValue: 'Jauns līmenis!' })}</TText>
              <TText variant="body" color={t.mute} style={{ textAlign: 'center' }}>{TITLE_LV[event.title] ?? ''}</TText>
            </StickerCard>
          </Animated.View>
        </View>
      </Pressable>
    );
  }

  const def = stickerById(event.id);
  return (
    <SafeAreaView style={{ position: 'absolute', top: 0, left: 0, right: 0 }} edges={['top']} pointerEvents="box-none">
      <Animated.View style={[{ paddingHorizontal: 16, paddingTop: 6 }, slideStyle]}>
        <Pressable onPress={dismiss}>
          <StickerCard fill={t.paper} shadow="md" radius="card" outline={t.line} pad={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <StickerBadge id={event.id} size={48} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <TText variant="label" color={t.mute}>{tr('rewards.new_sticker', { defaultValue: 'Jauna uzlīme' })}</TText>
              <TText variant="bodyBold" color={t.ink} numberOfLines={1}>{def.name}</TText>
            </View>
          </StickerCard>
        </Pressable>
      </Animated.View>
    </SafeAreaView>
  );
}

export function RewardOverlay() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <TirgusThemeProvider>
        <Inner />
      </TirgusThemeProvider>
    </View>
  );
}
