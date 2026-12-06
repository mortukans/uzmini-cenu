/**
 * The slot-machine lever = the submit button. At rest the RED BALL is at the
 * TOP, on a lilac stick that goes DOWN into a deep-pink base fixed to the
 * cabinet's right side; the yellow "VELC!" tag sits under the base. Disabled
 * (45 %) while the value is 0; otherwise it does a small "beckon" nudge. Pulling
 * fires a heavy haptic + clunk and locks the guess.
 */
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { haptic } from '../../haptics';
import { playSound } from '../sound';
import { useReduceMotion } from '../motion';

export function Lever({ disabled, onPull, label = 'VELC!', a11y }: { disabled?: boolean; onPull: () => void; label?: string; a11y?: string }) {
  const t = useT();
  const reduce = useReduceMotion();
  const rot = useSharedValue(0);

  useEffect(() => {
    if (disabled || reduce) { cancelAnimation(rot); rot.value = withTiming(0, { duration: 120 }); return; }
    // beckon nudge: pull the arm down a touch every ~2.4 s, then spring back up
    rot.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 2000 }),
        withTiming(6, { duration: 140, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 260, easing: Easing.elastic(1.2) }),
      ),
      -1,
    );
    return () => cancelAnimation(rot);
  }, [disabled, reduce, rot]);

  // The arm (ball + stick) pivots at the base, so the whole arm shifts down slightly.
  const armStyle = useAnimatedStyle(() => ({ transform: [{ translateY: rot.value }] }));

  const pull = () => {
    if (disabled) return;
    void haptic.heavy();
    void playSound('lever');
    onPull();
  };

  return (
    <Pressable onPress={pull} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y ?? label} style={{ alignItems: 'center', opacity: disabled ? 0.45 : 1 }}>
      {/* arm: ball on top of the stick */}
      <Animated.View style={[{ alignItems: 'center', zIndex: 2 }, armStyle]}>
        {/* ball */}
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.accent.lever, borderWidth: 3, borderColor: t.line, alignItems: 'flex-start', justifyContent: 'flex-start' }}>
          {/* glossy highlight */}
          <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.75)', marginTop: 6, marginLeft: 7 }} />
        </View>
        {/* stick (goes down into the base) */}
        <View style={{ width: 9, height: 40, backgroundColor: t.accent.leverStick, borderWidth: 2.5, borderColor: t.line, borderTopWidth: 0, marginTop: -4 }} />
      </Animated.View>
      {/* base fixed to the cabinet side (no left border, rounded on the right) */}
      <View style={{ width: 34, height: 30, backgroundColor: t.accent.pinkDeep, borderWidth: 3, borderLeftWidth: 0, borderColor: t.line, borderTopRightRadius: 10, borderBottomRightRadius: 10, marginTop: -8 }} />
      {/* VELC! tag */}
      <View style={{ marginTop: 6, backgroundColor: t.accent.yellow, borderWidth: 2, borderColor: t.line, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, transform: [{ rotate: '-4deg' }] }}>
        <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display, fontSize: 11 }}>{label}</TText>
      </View>
    </Pressable>
  );
}
