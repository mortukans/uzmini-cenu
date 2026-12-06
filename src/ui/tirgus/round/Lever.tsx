/**
 * The slot-machine lever = the submit button. Disabled (45 %) while the value is
 * 0; once set it does a small "beckon" wiggle every ~2.4 s. Pulling it fires a
 * heavy haptic + clunk, plays lever-pull.json (native), and locks the guess.
 */
import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { haptic } from '../../haptics';
import { playSound } from '../sound';
import { useReduceMotion } from '../motion';

export function Lever({ disabled, onPull, label = 'VELC!' }: { disabled?: boolean; onPull: () => void; label?: string }) {
  const t = useT();
  const reduce = useReduceMotion();
  const rot = useSharedValue(0);

  useEffect(() => {
    if (disabled || reduce) { cancelAnimation(rot); rot.value = withTiming(0, { duration: 120 }); return; }
    // beckon wiggle: a small pull-down nudge every ~2.4 s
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

  const stickStyle = useAnimatedStyle(() => ({ transform: [{ translateY: rot.value }] }));

  const pull = () => {
    if (disabled) return;
    void haptic.heavy();
    void playSound('lever');
    // lock immediately; the lever-pull Lottie plays as decoration on the round screen
    onPull();
  };

  return (
    <Pressable onPress={pull} disabled={disabled} accessibilityRole="button" accessibilityLabel="Uzmini!" style={{ alignItems: 'center', opacity: disabled ? 0.45 : 1 }}>
      {/* base on the cabinet side */}
      <View style={{ width: 22, height: 26, borderRadius: 6, backgroundColor: t.accent.pinkDeep, borderWidth: t.border.default, borderColor: t.line }} />
      <Animated.View style={[{ alignItems: 'center', marginTop: -6 }, stickStyle]}>
        {/* stick */}
        <View style={{ width: 8, height: 44, backgroundColor: t.accent.leverStick, borderWidth: 2, borderColor: t.line, borderRadius: 4 }} />
        {/* ball */}
        <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: t.accent.lever, borderWidth: t.border.default, borderColor: t.line, marginTop: -8 }} />
      </Animated.View>
      <View style={{ marginTop: 6, backgroundColor: t.accent.yellow, borderWidth: 2, borderColor: t.line, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, transform: [{ rotate: '-4deg' }] }}>
        <TText variant="label" color={t.accent.inkOnAccent} style={{ fontFamily: t.fonts.display, fontSize: 11 }}>{label}</TText>
      </View>
    </Pressable>
  );
}
