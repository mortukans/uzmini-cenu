/**
 * A pressable sticker. On press it pushes into its own shadow: the face moves
 * (3,3) and the shadow shrinks to 1 pt over 80 ms, with a light haptic — the
 * signature Tirgus button feel (docs/redesign/00-START-HERE.md §4, 03 "Press").
 * Honours Reduce Motion (no travel) and the global haptics/sound switches.
 */
import { Pressable, StyleSheet, type StyleProp, type ViewStyle, type AccessibilityRole } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { type ReactNode } from 'react';
import { useT } from './ThemeProvider';
import { haptic } from '../haptics';
import { playSound } from './sound';
import { useReduceMotion } from './motion';

interface Props {
  children?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  fill?: string;
  outline?: string | null;
  shadow?: keyof ReturnType<typeof useT>['shadowOffset'];
  radius?: keyof ReturnType<typeof useT>['radius'];
  tilt?: number;
  pad?: number;
  disabled?: boolean;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: { disabled?: boolean; selected?: boolean };
  /** Haptic on press-down; default 'key' (light). Set null to silence. */
  press?: 'key' | 'step' | 'submit' | 'heavy' | null;
  style?: StyleProp<ViewStyle>;
}

export function StickerButton({
  children, onPress, onLongPress, fill, outline, shadow = 'md', radius = 'button', tilt = 0, pad,
  disabled, accessibilityRole = 'button', accessibilityLabel, accessibilityState, press = 'key', style,
}: Props) {
  const t = useT();
  const reduce = useReduceMotion();
  const off = t.shadowOffset[shadow];
  const r = t.radius[radius];
  const line = outline === undefined ? t.line : outline;
  const bg = fill ?? t.paper;
  const down = useSharedValue(0); // 0 = resting, 1 = pressed

  const travel = Math.max(0, off - 1);
  const face = useAnimatedStyle(() => ({
    transform: reduce ? [] : [{ translateX: down.value * travel }, { translateY: down.value * travel }],
  }));
  const shadowStyle = useAnimatedStyle(() => {
    const cur = off - down.value * travel; // shadow shrinks toward 1 pt
    return { left: cur, top: cur, right: -cur, bottom: -cur };
  });

  const set = (v: number) => { down.value = reduce ? v : withTiming(v, { duration: t.motion.durationMs.press }); };

  // The Pressable is the layout box (so flex / width / margin / alignSelf on
  // `style` actually size the button); the inner face keeps the appearance.
  const flat = (StyleSheet.flatten(style) ?? {}) as Record<string, unknown>;
  const outer: Record<string, unknown> = {}; const inner: Record<string, unknown> = {};
  for (const k of Object.keys(flat)) (LAYOUT.has(k) ? outer : inner)[k] = flat[k];

  return (
    <Pressable
      onPressIn={() => { if (disabled) return; set(1); if (press) void haptic[press](); void playSound('press'); }}
      onPressOut={() => set(0)}
      onPress={() => { if (!disabled) onPress?.(); }}
      onLongPress={onLongPress ? () => { if (!disabled) onLongPress(); } : undefined}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, ...accessibilityState }}
      style={[{ position: 'relative' }, tilt ? { transform: [{ rotate: `${tilt}deg` }] } : null, disabled ? { opacity: 0.45 } : null, outer as ViewStyle]}
    >
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', backgroundColor: line ?? 'transparent', borderRadius: r }, shadowStyle]} />
      <Animated.View
        style={[
          { backgroundColor: bg, borderRadius: r, flex: 1, alignSelf: 'stretch' },
          line ? { borderWidth: t.border.default, borderColor: line } : null,
          pad != null ? { padding: pad } : null,
          face,
          inner as ViewStyle,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

/**
 * Style keys that must live on the outer Pressable (the real flex item), so
 * `flex` / `alignSelf` / margins / absolute positioning size the button. Sizing
 * (width/height) and content layout (padding, align/justify) stay on the face,
 * which stretches to fill the Pressable's cross axis.
 */
const LAYOUT = new Set<string>([
  'flex', 'flexGrow', 'flexShrink', 'flexBasis', 'alignSelf',
  'width', 'height', 'minWidth', 'maxWidth', 'minHeight', 'maxHeight',
  'margin', 'marginTop', 'marginBottom', 'marginLeft', 'marginRight', 'marginHorizontal', 'marginVertical', 'marginStart', 'marginEnd',
  'position', 'top', 'left', 'right', 'bottom', 'zIndex',
]);
