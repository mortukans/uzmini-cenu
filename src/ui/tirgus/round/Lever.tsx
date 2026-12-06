/**
 * The slot-machine lever = the submit button. At rest the RED BALL is at the TOP,
 * on a lilac stick that goes DOWN into a deep-pink base fixed to the cabinet's
 * right side; the yellow "VELC!" tag sits under the base.
 *
 * D-02: you can DRAG the ball down to pull (the arm follows the finger); release
 * past ~60 % of the travel (or just TAP) plays the pull — a heavy haptic + clunk
 * at the "lock" point, then the arm springs back with an overshoot and the guess
 * is submitted. Release before 60 % springs back without submitting. At value 0
 * the lever does a short "no" wobble + error haptic and never locks. Reduce Motion
 * skips the swing and submits straight away. Further touches are ignored until the
 * screen navigates (no double submits). The provided `lever-pull-1s.json` can be
 * swapped in on device once its progress-drive is verified on hardware.
 */
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { haptic } from '../../haptics';
import { playSound } from '../sound';
import { useReduceMotion } from '../motion';

const ARM_TRAVEL = 26; // px the arm drops at a full pull
const DRAG_LOCK = 72; // finger px (down) to reach the lock
const RELEASE_AT = 0.6; // fraction of the travel to count as a pull

export function Lever({ disabled, onPull, label = 'VELC!', a11y }: { disabled?: boolean; onPull: () => void; label?: string; a11y?: string }) {
  const t = useT();
  const reduce = useReduceMotion();
  const pull = useSharedValue(0); // 0 = rest (up), 1 = fully pulled (down)
  const wob = useSharedValue(0); // "no" wobble (deg)
  const busy = useSharedValue(0); // 1 while an animation/submit is running — ignore input

  // JS-thread side effects, reached from the worklets via runOnJS.
  const lockFx = () => { void haptic.heavy(); void playSound('lever'); onPull(); };
  const reject = () => { void haptic.error(); };
  const dragStart = () => { void haptic.key(); };

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .onBegin(() => { 'worklet'; if (!busy.value) runOnJS(dragStart)(); })
    .onChange((e) => { 'worklet'; if (!busy.value) pull.value = Math.max(0, Math.min(1, e.translationY / DRAG_LOCK)); })
    .onEnd((e) => {
      'worklet';
      if (busy.value) return;
      const pulled = pull.value >= RELEASE_AT || e.velocityY > 600;
      if (!pulled) { pull.value = withTiming(0, { duration: 240, easing: Easing.elastic(1) }); return; }
      if (reduce) { pull.value = 0; runOnJS(lockFx)(); return; }
      busy.value = 1;
      pull.value = withSequence(
        withTiming(1, { duration: 90 }, (done) => { if (done) runOnJS(lockFx)(); }),
        withTiming(0, { duration: 500, easing: Easing.elastic(1.1) }, (done) => { if (done) busy.value = 0; }),
      );
    });

  const tap = Gesture.Tap().enabled(!disabled).maxDistance(16).onEnd(() => {
    'worklet';
    if (busy.value) return;
    if (reduce) { runOnJS(lockFx)(); return; }
    busy.value = 1;
    pull.value = withSequence(
      withTiming(1, { duration: 150, easing: Easing.in(Easing.quad) }, (done) => { if (done) runOnJS(lockFx)(); }),
      withTiming(0, { duration: 500, easing: Easing.elastic(1.1) }, (done) => { if (done) busy.value = 0; }),
    );
  });

  const nope = Gesture.Tap().enabled(!!disabled).onEnd(() => {
    'worklet';
    wob.value = withSequence(withTiming(6, { duration: 70 }), withTiming(-6, { duration: 120 }), withTiming(0, { duration: 140 }));
    runOnJS(reject)();
  });

  const gesture = Gesture.Race(pan, tap, nope);

  const armStyle = useAnimatedStyle(() => ({ transform: [{ translateY: pull.value * ARM_TRAVEL }, { rotate: `${wob.value}deg` }] }));

  return (
    <GestureDetector gesture={gesture}>
      <View accessibilityRole="button" accessibilityLabel={a11y ?? label} accessibilityState={{ disabled }} style={{ alignItems: 'center', opacity: disabled ? 0.45 : 1 }}>
        {/* arm: ball on top of the stick */}
        <Animated.View style={[{ alignItems: 'center', zIndex: 2 }, armStyle]}>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.accent.lever, borderWidth: 3, borderColor: t.line, alignItems: 'flex-start', justifyContent: 'flex-start' }}>
            <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.75)', marginTop: 6, marginLeft: 7 }} />
          </View>
          <View style={{ width: 9, height: 40, backgroundColor: t.accent.leverStick, borderWidth: 2.5, borderColor: t.line, borderTopWidth: 0, marginTop: -4 }} />
        </Animated.View>
        {/* base fixed to the cabinet side */}
        <View style={{ width: 34, height: 30, backgroundColor: t.accent.pinkDeep, borderWidth: 3, borderLeftWidth: 0, borderColor: t.line, borderTopRightRadius: 10, borderBottomRightRadius: 10, marginTop: -8 }} />
        {/* VELC! tag */}
        <View style={{ marginTop: 6, backgroundColor: t.accent.yellow, borderWidth: 2, borderColor: t.line, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, transform: [{ rotate: '-4deg' }] }}>
          <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display, fontSize: 11 }}>{label}</TText>
        </View>
      </View>
    </GestureDetector>
  );
}
