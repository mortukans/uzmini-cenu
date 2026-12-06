/**
 * Clothesline of 5 hanging price tags (home, screen 01) — one per daily round.
 * A sagging ink curve with nail dots; each tag swings on its own period and,
 * once its round is played, turns the score-band colour and shows ✓ / – / ✕.
 * Honours Reduce Motion (tags hang still).
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSequence, Easing } from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { useReduceMotion } from '../motion';

export type TagState = { band?: 'good' | 'ok' | 'bad' };

const MARK = { good: '✓', ok: '–', bad: '✕' } as const;
const PERIODS = [2600, 3000, 2200, 3200, 2400];
const PLAYED_FILL = { good: 'good', ok: 'ok', bad: 'bad' } as const;

function Tag({ state, period, idle, reduce }: { state: TagState; period: number; idle: number; reduce: boolean }) {
  const t = useT();
  const rot = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    rot.value = withRepeat(withSequence(
      withTiming(1, { duration: period / 2, easing: Easing.inOut(Easing.sin) }),
      withTiming(-1, { duration: period, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: period / 2, easing: Easing.inOut(Easing.sin) }),
    ), -1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce, period]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -24 }, { rotate: `${rot.value * 9}deg` }, { translateY: 24 }] }));

  const played = !!state.band;
  const fill = played ? t.score[PLAYED_FILL[state.band!]].fill : [t.paper, t.category.auto, t.accent.pink, t.category.houses, t.paper][idle % 5];
  const label = played ? MARK[state.band!] : '?';
  const labelColor = played ? t.accent.inkOnAccent : t.mute;

  return (
    <Animated.View style={[{ alignItems: 'center', width: 52 }, style]}>
      {/* string */}
      <View style={{ width: 2, height: 14, backgroundColor: t.line }} />
      <View style={{ width: 40, height: 46, backgroundColor: fill, borderWidth: 2.5, borderColor: t.line, borderRadius: 7, alignItems: 'center', justifyContent: 'center' }}>
        {/* punch hole */}
        <View style={{ position: 'absolute', top: 5, width: 7, height: 7, borderRadius: 4, backgroundColor: t.bg, borderWidth: 1.5, borderColor: t.line }} />
        <TText variant="title" color={labelColor} style={{ fontFamily: t.fonts.display, marginTop: 6 }}>{label}</TText>
      </View>
    </Animated.View>
  );
}

export function Clothesline({ tags }: { tags: TagState[] }) {
  const t = useT();
  const reduce = useReduceMotion();
  const w = 300;
  const sag = 16;
  // quadratic sag between the two nails
  const d = `M8 6 Q${w / 2} ${6 + sag * 2} ${w - 8} 6`;
  const five = Array.from({ length: 5 }, (_, i) => tags[i] ?? {});

  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: w, height: 22 }}>
        <Svg width={w} height={22}>
          <Path d={d} stroke={t.line} strokeWidth={2.5} fill="none" strokeLinecap="round" />
          <Circle cx={8} cy={6} r={4} fill={t.line} />
          <Circle cx={w - 8} cy={6} r={4} fill={t.line} />
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', width: w - 8, marginTop: -8 }}>
        {five.map((s, i) => (
          <Tag key={i} state={s} period={PERIODS[i]!} idle={i} reduce={reduce} />
        ))}
      </View>
    </View>
  );
}
