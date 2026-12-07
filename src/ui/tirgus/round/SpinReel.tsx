/**
 * One spinning reel for the lever pull (E-02). During the commit sequence the
 * editable DigitReel is swapped for this: a strip that travels ~3 turns down with
 * an ease-out-back landing and stops on the SAME digit the player chose (the guess
 * never changes). Reel `index` lands REEL_BASE + index·REEL_STAGGER ms after the
 * lock, each with a selection haptic. Driven by the shared `spin` value (0→1).
 */
import { useCallback } from 'react';
import { View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { TText } from '../TText';
import { haptic } from '../../haptics';

const CELL = 40;
const H = 126;
const TOP = 3; // puts the chosen digit on the pay-line (centre of the window)
const REEL_BASE = 420;
const REEL_STAGGER = 60;
// 4 × [9,0,1,…,9,0]: repeating so a 3-turn spin lands on the same visual digit.
const STRIP: number[] = Array.from({ length: 48 }, (_, i) => ((i % 12) + 9) % 10);
const REEL_INK = '#17132E';

interface Props {
  index: number;
  digit: number;
  width: number;
  dim?: boolean;
  reelCount: number;
  spin: SharedValue<number>;
}

export function SpinReel({ index, digit, width, dim, reelCount, spin }: Props) {
  const total = REEL_BASE + (reelCount - 1) * REEL_STAGGER;
  const mine = (REEL_BASE + index * REEL_STAGGER) / total; // fraction of `spin` when this reel lands
  const back = Easing.back(1.25);
  const landed = useSharedValue(false);
  const tick = useCallback(() => { void haptic.step(); }, []);

  const style = useAnimatedStyle(() => {
    const p = Math.min(1, spin.value / mine);
    const rest = -digit * CELL;
    const spinning = spin.value > 0 && p < 1;
    if (spin.value === 0) landed.value = false;
    if (p >= 1 && spin.value > 0 && !landed.value) { landed.value = true; runOnJS(tick)(); }
    const y = spinning ? rest - 36 * CELL * back(p) : rest;
    return { transform: [{ translateY: y }], opacity: spinning ? 1 : dim ? 0.22 : 1 };
  });

  return (
    <View style={{ width, height: H, overflow: 'hidden' }}>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: TOP }, style]}>
        {STRIP.map((n, i) => (
          <TText key={i} variant="display" color={REEL_INK} style={{ fontSize: 34, height: CELL, lineHeight: CELL, textAlign: 'center' }}>{n}</TText>
        ))}
      </Animated.View>
    </View>
  );
}
