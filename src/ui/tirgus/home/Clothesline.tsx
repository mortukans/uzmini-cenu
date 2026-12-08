/**
 * Clothesline of 5 hanging price tags (home, screen 01) — one per daily round.
 * A sagging ink curve with nail dots; each tag swings on its own period and,
 * once its round is played, turns the score-band colour and shows ✓ / – / ✕.
 * Honours Reduce Motion (tags hang still).
 *
 * v0.4.9 state B: each played tag can carry its round's points underneath
 * (JetBrains Mono Bold 11), and on the one-time A → B transition tag i flips
 * around Y at FLIP_AT(i) — "?" side → result side, light haptic at the swap —
 * with its points label rising in at POINTS_AT(i).
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';
import Animated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSequence, withDelay, Easing } from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { useReduceMotion } from '../motion';
import { haptic } from '../../haptics';

export type TagState = { band?: 'good' | 'ok' | 'bad'; points?: number | null };

const MARK = { good: '✓', ok: '–', bad: '✕' } as const;
const PERIODS = [2600, 3000, 2200, 3200, 2400];
const PLAYED_FILL = { good: 'good', ok: 'ok', bad: 'bad' } as const;
/** Transition timeline (ms from its start), per v0.4.9 §1 storyboard. */
export const FLIP_AT = (i: number) => 200 + 120 * i;
export const POINTS_AT = (i: number) => 500 + 120 * i;
const FLIP_HALF = 250;

function Tag({ state, period, idle, reduce, flip }: { state: TagState; period: number; idle: number; reduce: boolean; flip: boolean }) {
  const t = useT();
  const rot = useSharedValue(0);
  const flipY = useSharedValue(0);
  const pts = useSharedValue(flip && !reduce ? 0 : 1);
  // During the flip the tag shows its "?" side until the half-turn. Derived in render
  // (not set in an effect) so a tag that is already on screen never flashes its result.
  const [flipDone, setFlipDone] = useState(false);
  const revealed = !flip || reduce || flipDone;

  useEffect(() => {
    if (reduce) return;
    rot.value = withRepeat(withSequence(
      withTiming(1, { duration: period / 2, easing: Easing.inOut(Easing.sin) }),
      withTiming(-1, { duration: period, easing: Easing.inOut(Easing.sin) }),
      withTiming(0, { duration: period / 2, easing: Easing.inOut(Easing.sin) }),
    ), -1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce, period]);

  useEffect(() => {
    if (!flip || reduce) { pts.value = 1; return; }
    pts.value = 0;
    const at = FLIP_AT(idle);
    flipY.value = withDelay(at, withSequence(
      withTiming(90, { duration: FLIP_HALF, easing: Easing.in(Easing.quad) }),
      withTiming(0, { duration: FLIP_HALF, easing: Easing.out(Easing.quad) }),
    ));
    pts.value = withDelay(POINTS_AT(idle), withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) }));
    const id = setTimeout(() => { setFlipDone(true); void haptic.key(); }, at + FLIP_HALF);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flip, reduce]);

  const swing = useAnimatedStyle(() => ({ transform: [{ translateY: -24 }, { rotate: `${rot.value * 9}deg` }, { translateY: 24 }] }));
  const flipStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 600 }, { rotateY: `${flipY.value}deg` }] }));
  const ptsStyle = useAnimatedStyle(() => ({ opacity: pts.value, transform: [{ translateY: (1 - pts.value) * 8 }] }));

  const played = !!state.band && revealed;
  // idle tags are fixed white / sky / pink / mint / white (not theme.paper, which goes dark)
  const fill = played ? t.score[PLAYED_FILL[state.band!]].fill : ['#FFFFFF', t.category.auto, t.accent.pink, t.category.houses, '#FFFFFF'][idle % 5];
  const label = played ? MARK[state.band!] : '?';
  const labelColor = played ? t.accent.inkOnAccent : t.ink;
  const showPts = state.points != null;

  return (
    <View style={{ alignItems: 'center', width: 52 }}>
      <Animated.View style={[{ alignItems: 'center' }, swing]}>
        {/* string */}
        <View style={{ width: 2, height: 14, backgroundColor: t.line }} />
        {/* pentagon price tag (pointed top), per icons/mystery-tag.svg */}
        <Animated.View style={[{ width: 40, height: 56, alignItems: 'center', justifyContent: 'center' }, flipStyle]}>
          <Svg width={40} height={56} viewBox="0 0 46 64" style={{ position: 'absolute' }}>
            <Path d="M23 2 L42 17 V56 a6 6 0 0 1-6 6 H10 a6 6 0 0 1-6-6 V17 Z" fill={fill} stroke={t.line} strokeWidth={2.5} strokeLinejoin="round" />
            <Circle cx={23} cy={15} r={3.5} fill={t.bg} stroke={t.line} strokeWidth={2} />
          </Svg>
          <TText variant="title" color={labelColor} style={{ fontFamily: t.fonts.display, marginTop: 10 }}>{label}</TText>
        </Animated.View>
      </Animated.View>
      {showPts ? (
        <Animated.View style={ptsStyle}>
          <TText color={t.ink} style={{ fontFamily: t.fonts.mono700, fontSize: 11, marginTop: 2 }}>{state.points}</TText>
        </Animated.View>
      ) : null}
    </View>
  );
}

export function Clothesline({ tags, flip = false }: { tags: TagState[]; flip?: boolean }) {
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
          <Tag key={i} state={s} period={PERIODS[i]!} idle={i} reduce={reduce} flip={flip} />
        ))}
      </View>
    </View>
  );
}
