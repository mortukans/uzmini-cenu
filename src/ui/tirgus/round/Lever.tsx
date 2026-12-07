/**
 * The slot-machine lever (E-02) — a real arcade pull. At rest the RED BALL is at
 * the TOP on a lilac stick going down into a deep-pink base on the cabinet's right
 * side. Motion = a rotateX swing toward the player, drawn in 2D (geometry()): θ=0
 * up, 180 down; ball centre y = pivotY − L·cosθ; the stick runs pivot→ball with NO
 * scaleY; the ball grows (1+0.18·sinθ) and draws in front of the base past 60°.
 *
 * Drag the ball down and release past 110° (or a downward fling) to commit; release
 * earlier springs back without submitting. A TAP winds up −8° then swings. At the
 * lock: heavy haptic, the base squashes, the cabinet shakes, the window flashes, the
 * bulbs flash, and the reels spin to the chosen digits — THEN (≈2 s later) onDone()
 * submits. The guess stays on the reels; the cabinet never fades to disabled. Value
 * 0 → a "no" wobble + error haptic, never locks. Reduce Motion: heavy haptic + submit.
 *
 * The finger-follow runs on the UI thread (a worklet); the commit sequence is
 * orchestrated on the JS thread (plain functions + setTimeout) driving the shared
 * values — simpler and crash-safe on device, where nested worklet animation
 * callbacks that spawn more animations + runOnJS calls are fragile.
 */
import { useCallback, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { haptic } from '../../haptics';
import { playSound } from '../sound';

const SPEED = 1.7; // the whole pull runs ~2 s (a tap ≈ 2.0 s; the designer's reference was ~1 s)
const LEVER = {
  L: 86, PIVOT_Y: 125, BALL: 38,
  COMMIT_DEG: 110, FLING: 800,
  T_DOWN_DRAG: 140, T_WIND: 80, T_DOWN_TAP: 260,
  SPRING: { damping: 9, stiffness: 140, mass: 1 },
  REEL_BASE: 420, REEL_STAGGER: 60, NAV_AFTER: 120, REELS: 6,
} as const;
const TOTAL_SPIN = LEVER.REEL_BASE + (LEVER.REELS - 1) * LEVER.REEL_STAGGER; // 720 (SpinReel's own base)
const SPIN_MS = TOTAL_SPIN * SPEED;
const NAV_MS = LEVER.NAV_AFTER * SPEED;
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
  disabled?: boolean;
  zero?: boolean;
  reduce?: boolean;
  shakeX: SharedValue<number>;
  spin: SharedValue<number>;
  flash: SharedValue<number>;
  bulbs: SharedValue<number>;
  /** JS side effect at the lock point (switch the reels into spin mode). */
  onLock: () => void;
  /** Submit the guess + navigate to Reveal — called ≈2 s after the lock. */
  onDone: () => void;
  label?: string;
  a11y?: string;
}

export function Lever({ disabled, zero, reduce, shakeX, spin, flash, bulbs, onLock, onDone, label = 'VELC!', a11y }: Props) {
  const t = useT();
  const theta = useSharedValue(0); // 0 = up, 180 = down
  const squash = useSharedValue(1);
  const busy = useSharedValue(false); // UI-thread input guard (drag)
  const crossed = useSharedValue(false); // commit-line tick guard
  const busyRef = useRef(false); // JS-thread re-entry guard
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => { timers.current.forEach(clearTimeout); timers.current = []; }, []);

  const hLight = useCallback(() => { void haptic.key(); }, []);

  // ── JS-thread lock sequence (safe to spawn animations + play sound here) ──
  const lock = useCallback(() => {
    void haptic.heavy();
    void playSound('lever');
    onLock(); // reels → spin mode
    squash.value = withSequence(
      withTiming(0.82, { duration: 90, easing: easeOut }),
      withSpring(1, { damping: 6, stiffness: 320 }),
    );
    shakeX.value = withSequence(
      withTiming(2, { duration: 30 }), withTiming(-2, { duration: 30 }),
      withTiming(1.5, { duration: 30 }), withTiming(-1.5, { duration: 30 }),
      withTiming(0, { duration: 30 }),
    );
    flash.value = withSequence(withTiming(0.55, { duration: 0 }), withTiming(0, { duration: 220 }));
    bulbs.value = 0;
    bulbs.value = withRepeat(withSequence(withTiming(1, { duration: 80 }), withTiming(0, { duration: 80 })), 9, false);
    spin.value = 0;
    spin.value = withTiming(1, { duration: SPIN_MS, easing: Easing.linear });
    theta.value = withDelay(60, withSpring(0, LEVER.SPRING)); // arm springs back
  }, [onLock, shakeX, flash, bulbs, spin, squash, theta]);

  const commit = useCallback((fromTap: boolean) => {
    if (busyRef.current) return;
    if (reduce) { void haptic.heavy(); onDone(); return; }
    busyRef.current = true;
    busy.value = true;
    let swingMs: number;
    if (fromTap) {
      swingMs = (LEVER.T_WIND + LEVER.T_DOWN_TAP) * SPEED;
      theta.value = withSequence(
        withTiming(-8, { duration: LEVER.T_WIND * SPEED, easing: easeOut }),
        withTiming(180, { duration: LEVER.T_DOWN_TAP * SPEED, easing: easeIn }),
      );
    } else {
      const remaining = Math.max(0.35, (180 - theta.value) / 70);
      swingMs = LEVER.T_DOWN_DRAG * remaining * SPEED;
      theta.value = withTiming(180, { duration: swingMs, easing: easeIn });
    }
    timers.current.push(setTimeout(lock, swingMs));
    timers.current.push(setTimeout(onDone, swingMs + SPIN_MS + NAV_MS));
  }, [reduce, onDone, lock, busy, theta]);

  const doRefuse = useCallback(() => {
    if (busyRef.current) return;
    void haptic.error();
    theta.value = withSequence(
      withTiming(18, { duration: 90, easing: easeOut }),
      withSpring(0, { damping: 7, stiffness: 260 }),
    );
    shakeX.value = withSequence(
      withTiming(2, { duration: 30 }), withTiming(-2, { duration: 30 }), withTiming(0, { duration: 30 }),
    );
  }, [theta, shakeX]);

  // ── gestures: finger-follow on the UI thread; commit/refuse hop to JS ──
  const pan = Gesture.Pan()
    .enabled(!disabled)
    .minDistance(6)
    .onStart(() => { 'worklet'; if (!busy.value) crossed.value = false; })
    .onUpdate((e) => {
      'worklet';
      if (busy.value || zero) return;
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
      if (zero) { runOnJS(doRefuse)(); return; }
      if (theta.value > LEVER.COMMIT_DEG || e.velocityY > LEVER.FLING) runOnJS(commit)(false);
      else theta.value = withSpring(0, { ...LEVER.SPRING, velocity: -e.velocityY / 3 });
    });

  const tap = Gesture.Tap()
    .enabled(!disabled)
    .maxDistance(16)
    .onEnd((_e, ok) => {
      'worklet';
      if (!ok || busy.value) return;
      if (zero) { runOnJS(doRefuse)(); return; }
      runOnJS(commit)(true);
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
        <Animated.View style={[{
          position: 'absolute', left: 2, top: 110, width: 34, height: 30,
          backgroundColor: t.accent.pinkDeep, borderColor: t.line, borderWidth: 3, borderLeftWidth: 0,
          borderTopRightRadius: 10, borderBottomRightRadius: 10, transformOrigin: 'left center',
        }, baseStyle]} />
        <Animated.View style={[{
          position: 'absolute', left: 19.5, width: 9, borderRadius: 5,
          backgroundColor: t.accent.leverStick, borderColor: t.line, borderWidth: 2.5,
        }, stickStyle]} />
        <Animated.View style={[{
          position: 'absolute', left: 5, width: LEVER.BALL, height: LEVER.BALL, borderRadius: LEVER.BALL / 2,
          backgroundColor: t.accent.lever, borderColor: t.line, borderWidth: 3,
        }, ballStyle]}>
          <View style={{ position: 'absolute', left: 7, top: 6, width: 10, height: 7, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.7)' }} />
        </Animated.View>
        {/* VELC! tag under the base — wrapper is wider than the 48 box so the label
            never wraps to two lines (it is not clipped by the box). */}
        <View style={{ position: 'absolute', left: -12, top: 150, width: 72, alignItems: 'center', transform: [{ rotate: '-8deg' }] }} pointerEvents="none">
          <View style={{ backgroundColor: t.accent.yellow, borderWidth: 2, borderColor: t.line, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <TText variant="label" numberOfLines={1} color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display, fontSize: 11 }}>{label}</TText>
          </View>
        </View>
      </View>
    </GestureDetector>
  );
}
