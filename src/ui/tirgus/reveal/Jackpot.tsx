/**
 * Reveal score disc + the JACKPOT moment pieces (v0.4.8 C-1).
 *
 * ScoreDisc fixes the "1000 wraps to 100 / 0" bug for every verdict: the number
 * is always one line (Unbounded 900, 30pt for ≤ 3 digits, 24pt for 4, −0.04em,
 * adjustsFontSizeToFit as a backstop). On a jackpot the disc is gold with an
 * inner #FFB800 ring, a tilted crown, "MAKS." under the number, and it
 * coin-flips in (scale 0.2 → 1.25 while rotateY 0 → 1080°, then 1.25 → 0.94 → 1;
 * 1100 ms from t = 500). Reduce Motion: the disc just fades in.
 *
 * Sunburst: 16 white wedges at 55 % behind the card, centred on the disc,
 * 660pt across; fades/scales in (0.3 → 1, 600 ms) at t = 500, then turns 360°
 * every 14 s while Reveal is open. Reduce Motion: shown, never rotates.
 */
import { useEffect } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { discFontSize } from './disc';

export const JACKPOT = { gold: '#FFD534', ring: '#FFB800', pink: '#FF3D7F', ink: '#17132E' } as const;
/** Timeline (ms from Reveal mount). */
export const JT = { start: 500, flip: 1100, land: 1050, stamp: 1000, pulse: 1600, sticker: 1700 } as const;

export const DISC = 104;
export { discFontSize } from './disc';

export function Crown({ size = 34 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 0.72} viewBox="0 0 50 36">
      <Path d="M4 32 L2 8 L15 19 L25 3 L35 19 L48 8 L46 32 Z" fill={JACKPOT.gold} stroke={JACKPOT.ink} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M4 32 H46" stroke={JACKPOT.ink} strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}

interface DiscProps {
  /** The number shown now (counts up). */
  value: number;
  /** The round's final score: fixes the font size so it doesn't jump while counting. */
  finalScore: number;
  fill: string;
  jackpot: boolean;
  reduce: boolean;
  label: string;
}

export function ScoreDisc({ value, finalScore, fill, jackpot, reduce, label }: DiscProps) {
  const t = useT();
  const size = discFontSize(finalScore);
  const scale = useSharedValue(jackpot && !reduce ? 0.2 : 1);
  const spin = useSharedValue(0);
  const fade = useSharedValue(jackpot ? 0 : 1);

  useEffect(() => {
    if (!jackpot) return;
    if (reduce) { fade.value = withDelay(JT.start, withTiming(1, { duration: 300 })); return; }
    fade.value = withDelay(JT.start, withTiming(1, { duration: 120 }));
    spin.value = withDelay(JT.start, withTiming(1080, { duration: 700, easing: Easing.out(Easing.cubic) }));
    scale.value = withDelay(JT.start, withSequence(
      withTiming(1.25, { duration: 700, easing: Easing.out(Easing.cubic) }),
      withTiming(0.94, { duration: 200, easing: Easing.inOut(Easing.quad) }),
      withTiming(1, { duration: 200, easing: Easing.out(Easing.quad) }),
    ));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jackpot, reduce]);

  const style = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ perspective: 800 }, { rotateY: `${spin.value}deg` }, { scale: scale.value }],
  }));

  return (
    <Animated.View style={[{ width: DISC, height: DISC }, style]}>
      {/* hard shadow */}
      <View style={{ position: 'absolute', left: 3, top: 3, width: DISC, height: DISC, borderRadius: DISC / 2, backgroundColor: t.line }} />
      <View style={{ width: DISC, height: DISC, borderRadius: DISC / 2, backgroundColor: fill, borderWidth: 2.5, borderColor: t.line, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}>
        {jackpot ? <View pointerEvents="none" style={{ position: 'absolute', left: 6, top: 6, right: 6, bottom: 6, borderRadius: DISC / 2, borderWidth: 3, borderColor: JACKPOT.ring }} /> : null}
        <TText
          variant="display"
          color={t.accent.inkOnAccent}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
          style={{ fontSize: size, letterSpacing: -0.04 * size, textAlign: 'center' }}
        >
          {value}
        </TText>
        <TText color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.text700, fontSize: 11 }}>{label}</TText>
      </View>
      {jackpot ? (
        // sits on the disc's top-left rim (design 16), tilted −24°
        <View pointerEvents="none" style={{ position: 'absolute', left: -4, top: -10, transform: [{ rotate: '-24deg' }] }}>
          <Crown />
        </View>
      ) : null}
    </Animated.View>
  );
}

/** 16 wedges, every other slice of a 32-way split, as one path. */
function raysPath(r: number): string {
  const c = r;
  let d = '';
  for (let i = 0; i < 16; i++) {
    const a1 = ((i * 22.5 - 5.625) * Math.PI) / 180;
    const a2 = ((i * 22.5 + 5.625) * Math.PI) / 180;
    d += `M${c} ${c} L${(c + r * Math.cos(a1)).toFixed(1)} ${(c + r * Math.sin(a1)).toFixed(1)} L${(c + r * Math.cos(a2)).toFixed(1)} ${(c + r * Math.sin(a2)).toFixed(1)} Z `;
  }
  return d;
}

export function Sunburst({ cx, cy, size = 660, reduce }: { cx: number; cy: number; size?: number; reduce: boolean }) {
  const appear = useSharedValue(0);
  const rot = useSharedValue(0);
  useEffect(() => {
    appear.value = withDelay(JT.start, withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) }));
    if (!reduce) rot.value = withDelay(JT.start, withRepeat(withTiming(360, { duration: 14000, easing: Easing.linear }), -1, false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);
  const style = useAnimatedStyle(() => ({
    opacity: appear.value,
    transform: [{ scale: 0.3 + 0.7 * appear.value }, { rotate: `${rot.value}deg` }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: cx - size / 2, top: cy - size / 2, width: size, height: size }, style]}>
      <Svg width={size} height={size}>
        <Path d={raysPath(size / 2)} fill="#FFFFFF" fillOpacity={0.55} />
      </Svg>
    </Animated.View>
  );
}

/** The card's outline pulses a white 8pt ring 3 times (500 ms each) from t = 1600. */
export function PulseRing({ radius, reduce }: { radius: number; reduce: boolean }) {
  const o = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    o.value = withDelay(JT.pulse, withRepeat(withSequence(withTiming(1, { duration: 250 }), withTiming(0, { duration: 250 })), 3, false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -9, top: -9, right: -9, bottom: -9, borderRadius: radius + 9, borderWidth: 8, borderColor: '#FFFFFF' }, style]} />
  );
}
