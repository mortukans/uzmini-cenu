/**
 * Lottie wrapper that honours Reduce Motion and keeps web buildable.
 * - web: renders an empty box (lottie-react-native has no web support; it's stubbed in metro).
 * - Reduce Motion: one-shots hold their last frame, loops hold frame 0 — no movement.
 */
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useReduceMotion } from './motion';

interface Props {
  source: unknown;
  autoPlay?: boolean;
  loop?: boolean;
  style?: StyleProp<ViewStyle>;
  /** colorFilters for dark-mode recolours (lottie-react-native). */
  colorFilters?: { keypath: string; color: string }[];
}

export function Lottie({ source, autoPlay = true, loop = false, style, colorFilters }: Props) {
  const reduce = useReduceMotion();
  if (Platform.OS === 'web') return <View style={style} />;
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const LottieView = require('lottie-react-native').default;
  return (
    <LottieView
      source={source}
      autoPlay={autoPlay && !reduce}
      loop={loop && !reduce}
      // Reduce Motion: pin to the last frame (one-shot) or the first (loop).
      progress={reduce ? (loop ? 0 : 1) : undefined}
      colorFilters={colorFilters}
      style={style}
    />
  );
}
