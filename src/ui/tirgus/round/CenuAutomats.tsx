/**
 * Cenu automāts — the slot-machine guess input. A pink cabinet with a marquee
 * and a clipped window of digit reels (one per place), 2 pt dividers between
 * reels and a solid ink divider + gap at the thousands break, a € inside the
 * window after the last reel, a pay-line pointer, and the lever to the right.
 * Sized so nothing clips at 375 / 390 pt. See 00-START-HERE §5.1 + F-02.
 *
 * E-02: pulling the lever runs the whole arcade sequence here — the cabinet
 * shakes (shakeX), the window flashes (flash), the bulbs flash (bulbs) and the
 * reels spin to the chosen digits (spin) — and only THEN submits. The reels keep
 * showing the guess the whole time; the cabinet never fades to the disabled look.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { StickerCard } from '../StickerCard';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { useReduceMotion } from '../motion';
import { formatEur } from '../../../game/format';
import { currentLang } from '../../../i18n';
import { DigitReel } from './DigitReel';
import { SpinReel } from './SpinReel';
import { Lever } from './Lever';
import { reelCountFor, toDigits, nudgeDigit, thousandsGapAfter } from './reels';
import type { CategoryFilter } from '../../../api/types';

interface Props {
  value: number;
  onChange: (v: number) => void;
  category: CategoryFilter;
  onSubmit: () => void;
  disabled?: boolean;
}

function Bulbs({ n, color, bulbs, phase }: { n: number; color: string; bulbs: SharedValue<number>; phase: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {Array.from({ length: n }).map((_, i) => <Bulb key={i} color={color} bulbs={bulbs} on={(i + phase) % 2 === 0} />)}
    </View>
  );
}

function Bulb({ color, bulbs, on }: { color: string; bulbs: SharedValue<number>; on: boolean }) {
  // Idle: a static dim/lit pattern. During the lock the bulbs alternate (bulbs 0↔1).
  const style = useAnimatedStyle(() => ({ opacity: bulbs.value > 0 ? (on ? 1 : 0.25) : on ? 1 : 0.5 }));
  return <Animated.View style={[{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }, style]} />;
}

const PLACES = ['hundredThousands', 'tenThousands', 'thousands', 'hundreds', 'tens', 'units'];

export function CenuAutomats({ value, onChange, category, onSubmit, disabled }: Props) {
  const t = useT();
  const { t: tr } = useTranslation();
  const reduce = useReduceMotion();
  const lang = currentLang();
  const count = reelCountFor(category); // always 6 now (D-1: 999 999 € cap, no per-category count)
  const reelW = 38;
  const digits = toDigits(value, count);
  const gapAfter = thousandsGapAfter(count);
  let leading = true;
  const dims = digits.map((d) => { if (d !== 0) leading = false; return leading; });
  const windowInner = count * reelW + (count - 1) * 2 + 6 + 26; // reels + dividers + thousands gap + €
  const cabinetW = windowInner + 24;

  // E-02 lock sequence shared values (owned here so the cabinet + reels animate with the arm).
  const shakeX = useSharedValue(0);
  const spin = useSharedValue(0);
  const flash = useSharedValue(0);
  const bulbs = useSharedValue(0);
  const [spinning, setSpinning] = useState(false); // reels in spin mode (set at the lock)

  const cabinetStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shakeX.value }] }));
  const flashStyle = useAnimatedStyle(() => ({ opacity: flash.value }));

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      <Animated.View style={cabinetStyle}>
        <StickerCard fill={t.accent.pink} shadow="hero" radius="hero" outline={t.line} pad={10} style={{ width: cabinetW }}>
          {/* marquee */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: t.line, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 8 }}>
            <Bulbs n={4} color={t.accent.yellow} bulbs={bulbs} phase={0} />
            <TText variant="label" color={t.accent.yellow} style={{ fontFamily: t.fonts.display, fontSize: 13, letterSpacing: 1 }}>{tr('round.machine.title')}</TText>
            <Bulbs n={4} color={t.accent.yellow} bulbs={bulbs} phase={1} />
          </View>
          {/* reel window (clipped) */}
          <View style={{ position: 'relative' }}>
            {/* pay-line pointer, vertically centred on the window */}
            <View style={{ position: 'absolute', left: -5, top: 51, zIndex: 3, width: 0, height: 0, borderTopWidth: 9, borderBottomWidth: 9, borderLeftWidth: 11, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: t.accent.pinkDeep }} />
            <View
              accessibilityLabel={tr('round.reels.a11y', { price: formatEur(value, lang) })}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 3, borderColor: t.line, borderRadius: 14, overflow: 'hidden', paddingHorizontal: 4, height: 126 }}
            >
              {digits.map((d, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center' }}>
                  {spinning ? (
                    <SpinReel index={i} digit={d} width={reelW} dim={dims[i]} reelCount={count} spin={spin} />
                  ) : (
                    <DigitReel
                      digit={d} width={reelW} dim={dims[i]} disabled={disabled}
                      a11yUp={tr('round.reel.increase.a11y', { place: tr(`round.reel.place.${i >= PLACES.length ? 5 : PLACES.length - count + i}`, { defaultValue: '' }) })}
                      onNudge={(dir) => onChange(nudgeDigit(value, i, dir, category))}
                    />
                  )}
                  {/* divider: solid ink + gap at the thousands break, faint between reels */}
                  {i < count - 1 ? (
                    i === gapAfter
                      ? <View style={{ width: 6, height: 70, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 2, height: 70, backgroundColor: t.line }} /></View>
                      : <View style={{ width: 2, height: 60, backgroundColor: t.line, opacity: 0.18 }} />
                  ) : null}
                </View>
              ))}
              <TText variant="display" color="#17132E" style={{ fontSize: 18, marginLeft: 3 }}>€</TText>
              {/* white flash at the lock */}
              <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#FFFFFF' }, flashStyle]} />
            </View>
          </View>
        </StickerCard>
      </Animated.View>
      <View style={{ marginLeft: 2 }}>
        <Lever
          disabled={disabled}
          zero={value <= 0}
          reduce={reduce}
          shakeX={shakeX}
          spin={spin}
          flash={flash}
          bulbs={bulbs}
          onLock={() => setSpinning(true)}
          onDone={onSubmit}
          label={tr('round.lever.label')}
          a11y={tr('round.lever.a11y')}
        />
      </View>
    </View>
  );
}
