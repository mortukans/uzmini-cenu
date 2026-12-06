/**
 * Lottie wrapper that honours Reduce Motion and keeps web buildable.
 * - web: renders an empty box (lottie-react-native has no web support; it's stubbed in metro).
 * - Reduce Motion: one-shots hold their last frame, loops hold frame 0 — no movement.
 */
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { type ReactNode } from 'react';
import { useReduceMotion } from './motion';

interface Props {
  source: unknown;
  autoPlay?: boolean;
  loop?: boolean;
  style?: StyleProp<ViewStyle>;
  /** colorFilters for dark-mode recolours (lottie-react-native). */
  colorFilters?: { keypath: string; color: string }[];
  /** Still shown when Lottie can't run (web) or Reduce Motion is on, so the slot is never empty (F-08). */
  fallback?: ReactNode;
}

export function Lottie({ source, autoPlay = true, loop = false, style, colorFilters, fallback }: Props) {
  const reduce = useReduceMotion();
  // Web has no Lottie, and Reduce Motion holds still — in both, show the static art.
  if ((Platform.OS === 'web' || reduce) && fallback) {
    return <View style={[{ alignItems: 'center', justifyContent: 'center' }, style]}>{fallback}</View>;
  }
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
