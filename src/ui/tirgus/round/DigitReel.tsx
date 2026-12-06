/**
 * One digit reel of the Cenu automāts: a clipped drum showing the current digit
 * on the pay-line with its neighbours faded above/below, top+bottom shading and
 * faint chevrons so it reads as a spinning reel. Tap the top half → +1, bottom
 * half → −1 (wraps 9↔0). Drag vertically to spin with momentum. Each change
 * fires a selection haptic + a tick sound.
 */
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { TText } from '../TText';
import { useT } from '../ThemeProvider';
import { haptic } from '../../haptics';
import { playSound } from '../sound';

const H = 120; // reel height (clipping window)
const ROW = 40; // per-digit row height
// The reel window is a physical white drum in both themes (R-3), so its digits are
// always ink-on-white, never the theme's text colour (which flips to light in dark).
const REEL_INK = '#17132E';
const REEL_MUTE = '#9A93B5';
const REEL_SHADE = 'rgba(23,19,46,1)';

interface Props {
  digit: number;
  onNudge: (dir: 1 | -1) => void;
  dim?: boolean; // leading zero
  width?: number;
  disabled?: boolean;
  a11yUp?: string;
  a11yDown?: string;
}

function Shade({ top, color }: { top?: boolean; color: string }) {
  // a short solid-ish band fading toward the middle (no gradient dep): 3 stacked rows
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, height: 34, ...(top ? { top: 0 } : { bottom: 0 }) }}>
      {[0.28, 0.16, 0.07].map((o, i) => (
        <View key={i} style={{ height: 34 / 3, backgroundColor: color, opacity: top ? [0.28, 0.16, 0.07][i] : [0.07, 0.16, 0.28][i] }} />
      ))}
    </View>
  );
}

export function DigitReel({ digit, onNudge, dim, width = 40, disabled, a11yUp, a11yDown }: Props) {
  const t = useT();
  const drag = useSharedValue(0);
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
      while (drag.value <= -ROW) { drag.value += ROW; runOnJS(step)(1); }
      while (drag.value >= ROW) { drag.value -= ROW; runOnJS(step)(-1); }
    })
    .onFinalize(() => { drag.value = withSpring(0, t.motion.spring.reel); });

  const rollStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value * 0.4 }] }));

  return (
    <GestureDetector gesture={pan}>
      <View style={{ width, height: H, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        <Animated.View style={[{ alignItems: 'center' }, rollStyle]}>
          <TText variant="h2" color={REEL_MUTE} style={{ opacity: 0.4, height: ROW, lineHeight: ROW, textAlign: 'center' }}>{above}</TText>
          <TText variant="display" color={REEL_INK} style={{ fontSize: 34, lineHeight: ROW, height: ROW, textAlign: 'center', opacity: dim ? 0.22 : 1 }}>{digit}</TText>
          <TText variant="h2" color={REEL_MUTE} style={{ opacity: 0.4, height: ROW, lineHeight: ROW, textAlign: 'center' }}>{below}</TText>
        </Animated.View>
        {/* chevrons */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 3, width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderBottomWidth: 6, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: REEL_MUTE, opacity: 0.45 }} />
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 3, width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderTopWidth: 6, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: REEL_MUTE, opacity: 0.45 }} />
        <Shade top color={REEL_SHADE} />
        <Shade color={REEL_SHADE} />
        {/* tap zones */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: H / 2 }} onTouchEnd={() => step(1)} accessibilityRole="button" accessibilityLabel={a11yUp} />
        <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: H / 2 }} onTouchEnd={() => step(-1)} accessibilityRole="button" accessibilityLabel={a11yDown} />
      </View>
    </GestureDetector>
  );
}
