/**
 * Feedback (v0.4.8 C-3 "Ziņot par problēmu / Ieteikt ideju"): the pure parts —
 * area chips per tab, text rules, the device-info line — plus the global
 * sheet store (Profile rows and shake-to-report both open the same sheet).
 * Native lookups live in ./device.ts so this file stays testable.
 */
import { create } from 'zustand';
import type { FeedbackKind } from '../api/types';

/** Area chips (single choice, optional). v0.4.9: the "Sērija" chip became "Rezultāti". */
export const AREAS: Record<FeedbackKind, readonly string[]> = {
  bug: ['round', 'reveal', 'daily', 'results', 'friends', 'profile', 'other'],
  idea: ['game', 'categories', 'social', 'design', 'other'],
} as const;

export const MIN_TEXT = 10;
export const MAX_TEXT = 1000;

/** null = OK to send; 'tooShort' = under MIN_TEXT characters after trimming. */
export const textProblem = (text: string): 'tooShort' | null => (text.trim().length < MIN_TEXT ? 'tooShort' : null);

export interface DeviceInfo {
  version: string;
  build: string | null;
  os: string; // 'iOS' | 'Android' | 'web'
  osVersion: string | null;
  model: string | null;
  lang: string;
}

/** Exactly what is sent, shown under the switch: `v0.5.0 (44) · iOS 26.1 · iPhone 16 Pro · LV`. */
export function deviceLine(d: DeviceInfo): string {
  const parts = [`v${d.version}${d.build ? ` (${d.build})` : ''}`, [d.os, d.osVersion].filter(Boolean).join(' ')];
  if (d.model) parts.push(d.model);
  parts.push(d.lang.toUpperCase());
  return parts.join(' · ');
}

/**
 * Shake detector (pure; used by useShakeToReport): two spikes of total
 * acceleration above SPIKE_G within WINDOW_MS make a shake (one bump or a
 * dropped phone is not), then a COOLDOWN_MS pause. Feed accelerometer samples
 * in g; returns true when a shake completes.
 */
const SPIKE_G = 2.2;
const WINDOW_MS = 700;
const COOLDOWN_MS = 3000;
export function shakeDetector(now: () => number = Date.now) {
  let firstSpikeAt = 0;
  let coolUntil = 0;
  return (x: number, y: number, z: number): boolean => {
    const t = now();
    if (t < coolUntil) return false;
    if (Math.sqrt(x * x + y * y + z * z) < SPIKE_G) return false;
    if (firstSpikeAt && t - firstSpikeAt <= WINDOW_MS && t - firstSpikeAt > 60) {
      firstSpikeAt = 0;
      coolUntil = t + COOLDOWN_MS;
      return true;
    }
    if (!firstSpikeAt || t - firstSpikeAt > WINDOW_MS) firstSpikeAt = t;
    return false;
  };
}

/** Storage object name for a screenshot: `<uid>/<ms>.jpg` (the submit_feedback RPC checks the uid prefix). */
export const screenshotPath = (uid: string, now = Date.now()) => `${uid}/${now}.jpg`;

interface FeedbackSheetState {
  visible: boolean;
  kind: FeedbackKind;
  /** A screenshot attached on open (shake-to-report captures the current screen). */
  screenshotUri: string | null;
  show: (kind: FeedbackKind, screenshotUri?: string | null) => void;
  hide: () => void;
}

export const useFeedbackSheet = create<FeedbackSheetState>((set) => ({
  visible: false,
  kind: 'bug',
  screenshotUri: null,
  show: (kind, screenshotUri = null) => set({ visible: true, kind, screenshotUri }),
  hide: () => set({ visible: false, screenshotUri: null }),
}));

export const openFeedback = (kind: FeedbackKind, screenshotUri?: string | null) => useFeedbackSheet.getState().show(kind, screenshotUri);
