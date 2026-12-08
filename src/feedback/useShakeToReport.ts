/**
 * Shake-to-report (v0.4.8 C-3, "nice to have"): shaking the phone on any screen
 * opens the feedback sheet on the Problem tab with a screenshot of that screen
 * already attached. Toggle: Profile → Iestatījumi → "Krati, lai ziņotu"
 * (default on). Mounted once in app/_layout. Detection: ./feedback shakeDetector.
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { track } from '../analytics';
import { captureCurrentScreen } from './device';
import { openFeedback, shakeDetector, useFeedbackSheet } from './feedback';

/** Live mirror of prefs.shakeToReport (Profile writes both). */
export const useShakePref = create<{ enabled: boolean; set: (v: boolean) => void }>((set) => ({
  enabled: true,
  set: (enabled) => set({ enabled }),
}));

export function useShakeToReport() {
  const enabled = useShakePref((s) => s.enabled);
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    let sub: { remove: () => void } | null = null;
    let cancelled = false;
    void (async () => {
      try {
        const { Accelerometer } = await import('expo-sensors');
        if (cancelled || !(await Accelerometer.isAvailableAsync())) return;
        Accelerometer.setUpdateInterval(50);
        const detect = shakeDetector();
        sub = Accelerometer.addListener(({ x, y, z }) => {
          if (!detect(x, y, z) || useFeedbackSheet.getState().visible) return;
          track('feedback_shake');
          void captureCurrentScreen().then((uri) => openFeedback('bug', uri));
        });
      } catch { /* sensors unavailable: the setting just does nothing */ }
    })();
    return () => { cancelled = true; sub?.remove(); };
  }, [enabled]);
}
