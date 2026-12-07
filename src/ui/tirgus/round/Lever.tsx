/**
 * The slot-machine lever (E-02) — a real arcade pull, replacing the old scaleY
 * "shrinking stick" + fade-to-disabled. At rest the RED BALL is at the TOP on a
 * lilac stick going down into a deep-pink base on the cabinet's right side.
 *
 * Motion = a rotateX swing toward the player, drawn in 2D (geometry()): θ=0 up,
 * 180 down. The ball follows the finger exactly (θ = acos((pivot−ballY)/L)); the
 * stick runs pivot→ball with NO scaleY; the ball grows (scale 1+0.18·sinθ) and
 * draws in front of the base past 60°. Drag down and release past 110° (or a
 * downward fling) commits; release earlier springs back without submitting; a TAP
 * winds up −8° then swings. At the lock: heavy haptic, the base squashes, the
 * cabinet shakes, the window flashes, the bulbs flash, and the reels spin to the
 * chosen digits — THEN (≈0.84 s later) onDone() submits. The guess stays on the
 * reels the whole time. Value 0 → a "no" wobble + error haptic, never locks.
 * Reduce Motion: heavy haptic, then submit immediately.
 *
 * The lock side effects live on shared values owned by CenuAutomats (shakeX / spin
 * / flash / bulbs) so the cabinet and reels animate together with the arm.
 */
import { useCallback } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { haptic } from '../../haptics';
import { playSound } from '../sound';

const LEVER = {
  L: 86, PIVOT_Y: 125, BALL: 38,
  COMMIT_DEG: 110, FLING: 800,
  T_DOWN_DRAG: 140, T_WIND: 80, T_DOWN_TAP: 260,
  SPRING: { damping: 9, stiffness: 140, mass: 1 },
  REEL_BASE: 420, REEL_STAGGER: 60, NAV_AFTER: 120, REELS: 6,
} as const;
const TOTAL_SPIN = LEVER.REEL_BASE + (LEVER.REELS - 1) * LEVER.REEL_STAGGER; // 720 ms
const easeIn = Easing.in(Easing.cubic);
const easeOut = Easing.out(Easing.cubic);

function geometry(thetaDeg: number) {
  'worklet';
  const r = (thetaDeg * Math.PI) / 180;
  const cy = LEVER.PIVOT_Y - LEVER.L * Math.cos(r);
  const clamped = Math.max(0, Math.min(Math.PI, r));
  const scale = 1 + 0.18 * Math.sin(clamped);
  return { cy, scale, front: thetaDeg > 60 };
}

interface Props {
  /** The round is not accepting input (submitting / revealing). The arm is inert. */
  disabled?: boolean;
  /** Current guess is 0 → refuse (wobble), never lock. */
  zero?: boolean;
  reduce?: boolean;
  shakeX: SharedValue<number>;
  spin: SharedValue<number>;
  flash: SharedValue<number>;
  bulbs: SharedValue<number>;
  /** JS side effect at the lock point (e.g. switch the reels into spin mode). */
  onLock: () => void;
  /** Submit the guess + navigate to Reveal — called ≈0.84 s after the lock. */
  onDone: () => void;
  label?: string;
  a11y?: string;
}

export function Lever({ disabled, zero, reduce, shakeX, spin, flash, bulbs, onLock, onDone, label = 'VELC!', a11y }: Props) {
  const t = useT();
  const theta = useSharedValue(0); // 0 = up, 180 = down
  const squash = useSharedValue(1); // base squash
  const busy = useSharedValue(false); // ignore input while the pull plays
  const crossed = useSharedValue(false); // commit-line tick guard
  const nav = useSharedValue(0);

  const hHeavy = useCallback(() => { void haptic.heavy(); void playSound('lever'); }, []);
  const hLight = useCallback(() => { void haptic.key(); }, []);
  const hError = useCallback(() => { void haptic.error(); }, []);

  const afterLock = () => {
    'worklet';
    runOnJS(hHeavy)();
    runOnJS(onLock)(); // JS: reels → spin mode
    // base squash + settle
    squash.value = withSequence(
      withTiming(0.82, { duration: 90, easing: easeOut }),
      withSpring(1, { damping: 6, stiffness: 320 }),
    );
    // cabinet shake ±2 px (5 × 30 ms)
    shakeX.value = withSequence(
      withTiming(2, { duration: 30 }), withTiming(-2, { duration: 30 }),
      withTiming(1.5, { duration: 30 }), withTiming(-1.5, { duration: 30 }),
      withTiming(0, { duration: 30 }),
    );
    // white flash on the window (0.55 → 0, 180 ms)
    flash.value = withSequence(withTiming(0.55, { duration: 0 }), withTiming(0, { duration: 180 }));
    // bulbs alternate for ~700 ms
    bulbs.value = 0;
    bulbs.value = withSequence(
      withTiming(1, { duration: 70 }), withTiming(0, { duration: 70 }),
      withTiming(1, { duration: 70 }), withTiming(0, { duration: 70 }),
      withTiming(1, { duration: 70 }), withTiming(0, { duration: 70 }),
      withTiming(1, { duration: 70 }), withTiming(0, { duration: 70 }),
      withTiming(1, { duration: 70 }), withTiming(0, { duration: 70 }),
    );
    // reels spin to the chosen digits (0 → 1 over the stagger window)
    spin.value = 0;
    spin.value = withTiming(1, { duration: TOTAL_SPIN, easing: Easing.linear });
    // lever springs back after 60 ms (busy stays true: the screen is leaving)
    theta.value = withDelay(60, withSpring(0, LEVER.SPRING));
    // submit ≈ NAV_AFTER after the last reel lands
    nav.value = 0;
    nav.value = withDelay(TOTAL_SPIN + LEVER.NAV_AFTER, withTiming(1, { duration: 0 }, (ok) => {
      if (ok) runOnJS(onDone)();
    }));
  };

  const swingDown = (fromTap: boolean) => {
    'worklet';
    busy.value = true;
    if (reduce) { runOnJS(hHeavy)(); runOnJS(onDone)(); return; }
    if (fromTap) {
      theta.value = withSequence(
        withTiming(-8, { duration: LEVER.T_WIND, easing: easeOut }),
        withTiming(180, { duration: LEVER.T_DOWN_TAP, easing: easeIn }, (ok) => { if (ok) afterLock(); }),
      );
    } else {
      const remaining = Math.max(0.35, (180 - theta.value) / 70);
      theta.value = withTiming(180, { duration: LEVER.T_DOWN_DRAG * remaining, easing: easeIn }, (ok) => { if (ok) afterLock(); });
    }
  };

  const refuse = () => {
    'worklet';
    runOnJS(hError)();
    theta.value = withSequence(
      withTiming(18, { duration: 90, easing: easeOut }),
      withSpring(0, { damping: 7, stiffness: 260 }),
    );
    shakeX.value = withSequence(
      withTiming(2, { duration: 30 }), withTiming(-2, { duration: 30 }), withTiming(0, { duration: 30 }),
    );
  };

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(6)
    .onStart(() => { 'worklet'; if (!busy.value) crossed.value = false; })
    .onUpdate((e) => {
      'worklet';
      if (busy.value || zero) return;
      // ball follows the finger: ballY = pivot − L·cosθ ⇒ θ = acos((pivot − ballY)/L)
      const ballY = LEVER.PIVOT_Y - LEVER.L + Math.max(0, e.translationY);
      const c = Math.max(-1, Math.min(1, (LEVER.PIVOT_Y - ballY) / LEVER.L));
      const tt = (Math.acos(c) * 180) / Math.PI;
      if (!crossed.value && tt >= LEVER.COMMIT_DEG) { crossed.value = true; runOnJS(hLight)(); }
      else if (crossed.value && tt < LEVER.COMMIT_DEG) { crossed.value = false; }
      theta.value = tt;
    })
    .onEnd((e) => {
      'worklet';
      if (busy.value) return;
      if (zero) { refuse(); return; }
      if (theta.value > LEVER.COMMIT_DEG || e.velocityY > LEVER.FLING) swingDown(false);
      else theta.value = withSpring(0, { ...LEVER.SPRING, velocity: -e.velocityY / 3 });
    });

  const tap = Gesture.Tap()
    .enabled(!disabled)
    .maxDistance(16)
    .onEnd((_e, ok) => {
      'worklet';
      if (!ok || busy.value) return;
      if (zero) { refuse(); return; }
      swingDown(true);
    });

  const gesture = Gesture.Race(pan, tap);

  const ballStyle = useAnimatedStyle(() => {
    const g = geometry(theta.value);
    return { top: g.cy - LEVER.BALL / 2, transform: [{ scale: g.scale }], zIndex: g.front ? 3 : 2 };
  });
  const stickStyle = useAnimatedStyle(() => {
    const g = geometry(theta.value);
    return {
      top: Math.min(g.cy, LEVER.PIVOT_Y),
      height: Math.max(6, Math.abs(LEVER.PIVOT_Y - g.cy)),
      zIndex: g.front ? 2 : 1,
    };
  });
  const baseStyle = useAnimatedStyle(() => ({
    zIndex: geometry(theta.value).front ? 1 : 2,
    transform: [{ scaleY: squash.value }, { scaleX: 1 + (1 - squash.value) * 0.33 }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessibilityRole="button"
        accessibilityLabel={a11y ?? label}
        accessibilityState={{ disabled: Boolean(disabled) }}
        hitSlop={{ top: 12, bottom: 12, left: 14, right: 16 }}
        style={{ width: 48, height: 200, opacity: disabled ? 0.55 : 1 }}
      >
        {/* base fixed to the cabinet side */}
        <Animated.View style={[{
          position: 'absolute', left: 2, top: 110, width: 34, height: 30,
          backgroundColor: t.accent.pinkDeep, borderColor: t.line, borderWidth: 3, borderLeftWidth: 0,
          borderTopRightRadius: 10, borderBottomRightRadius: 10, transformOrigin: 'left center',
        }, baseStyle]} />
        {/* stick (pivot → ball; height animates, no scaleY) */}
        <Animated.View style={[{
          position: 'absolute', left: 19.5, width: 9, borderRadius: 5,
          backgroundColor: t.accent.leverStick, borderColor: t.line, borderWidth: 2.5,
        }, stickStyle]} />
        {/* ball */}
        <Animated.View style={[{
          position: 'absolute', left: 5, width: LEVER.BALL, height: LEVER.BALL, borderRadius: LEVER.BALL / 2,
          backgroundColor: t.accent.lever, borderColor: t.line, borderWidth: 3,
        }, ballStyle]}>
          <View style={{ position: 'absolute', left: 7, top: 6, width: 10, height: 7, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.7)' }} />
        </Animated.View>
        {/* VELC! tag under the base */}
        <View style={{ position: 'absolute', left: -2, top: 150, backgroundColor: t.accent.yellow, borderWidth: 2, borderColor: t.line, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 2, transform: [{ rotate: '-8deg' }] }} pointerEvents="none">
          <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display, fontSize: 11 }}>{label}</TText>
        </View>
      </View>
    </GestureDetector>
  );
}
