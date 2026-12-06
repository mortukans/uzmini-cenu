/**
 * One digit reel of the Cenu automāts: a drum showing the current digit on the
 * pay-line with its neighbours faded above/below. Tap the top half → +1, the
 * bottom half → −1 (the digit wraps 9↔0). Drag vertically to spin with momentum,
 * snapping to a digit. Each change fires a selection haptic + a tick sound.
 */
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { haptic } from '../../haptics';
import { playSound } from '../sound';

const H = 126; // reel window height (matches the cabinet spec)
const ROW = 42; // per-digit row height

interface Props {
  digit: number;
  onNudge: (dir: 1 | -1) => void;
  dim?: boolean; // leading zero
  width?: number;
  disabled?: boolean;
}

export function DigitReel({ digit, onNudge, dim, width = 44, disabled }: Props) {
  const t = useT();
  const drag = useSharedValue(0); // accumulated drag within the current digit
  const above = (digit + 9) % 10;
  const below = (digit + 1) % 10;

  const step = (dir: 1 | -1) => {
    if (disabled) return;
    onNudge(dir);
    void haptic.step();
    void playSound('tick');
  };

  const pan = Gesture.Pan()
    .enabled(!disabled)
    .onChange((e) => {
      drag.value += e.changeY;
      // every ROW px of travel = one digit; up = +1, down = −1
      while (drag.value <= -ROW) { drag.value += ROW; runOnJS(step)(1); }
      while (drag.value >= ROW) { drag.value -= ROW; runOnJS(step)(-1); }
    })
    .onFinalize(() => { drag.value = withSpring(0, t.motion.spring.reel); });

  const rollStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value * 0.4 }] }));
  const digitColor = t.ink;

  return (
    <GestureDetector gesture={pan}>
      <View style={{ width, height: H, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <Animated.View style={[{ alignItems: 'center' }, rollStyle]}>
          <TText variant="h2" color={t.mute} style={{ opacity: 0.35, height: ROW, textAlign: 'center' }}>{above}</TText>
          <TText variant="display" color={digitColor} style={{ fontSize: 34, lineHeight: 40, height: ROW, textAlign: 'center', opacity: dim ? 0.25 : 1 }}>{digit}</TText>
          <TText variant="h2" color={t.mute} style={{ opacity: 0.35, height: ROW, textAlign: 'center' }}>{below}</TText>
        </Animated.View>
        {/* tap zones: top half +1, bottom half −1 */}
        <Animated.View
          style={{ position: 'absolute', top: 0, left: 0, right: 0, height: H / 2 }}
          onTouchEnd={() => step(1)}
        />
        <Animated.View
          style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: H / 2 }}
          onTouchEnd={() => step(-1)}
        />
      </View>
    </GestureDetector>
  );
}
