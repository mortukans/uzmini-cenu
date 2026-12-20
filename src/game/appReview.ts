/**
 * Rate-the-app prompt (Apple's own in-app sheet via expo-store-review).
 * Asked after a finished daily, only once the player has finished dailies on
 * 3 different days, and at most once every 120 days (iOS also caps it at 3/year).
 * Never on the very first daily (that screen shows the notifications card).
 */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { track } from '../analytics';

const KEY = 'uc.review';
const MIN_DAYS = 3;
const GAP_MS = 120 * 86_400_000;

interface ReviewState { days: string[]; lastAsked: string | null }

async function read(): Promise<ReviewState> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as Partial<ReviewState>) : {};
    return { days: Array.isArray(v.days) ? v.days.slice(-10) : [], lastAsked: v.lastAsked ?? null };
  } catch { return { days: [], lastAsked: null }; }
}

/** Pure rule, exported for tests. */
export function shouldAskForReview(s: ReviewState, now: number): boolean {
  if (new Set(s.days).size < MIN_DAYS) return false;
  return !s.lastAsked || now - Date.parse(s.lastAsked) >= GAP_MS;
}

/** Call when a daily result is shown for `day` (YYYY-MM-DD). */
export async function maybeAskForReview(day: string): Promise<void> {
  if (Platform.OS === 'web') return;
  const s = await read();
  if (!s.days.includes(day)) s.days = [...s.days, day].slice(-10);
  const ask = shouldAskForReview(s, Date.now());
  if (ask) s.lastAsked = new Date().toISOString();
  await AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => undefined);
  if (!ask) return;
  try {
    const StoreReview = await import('expo-store-review');
    if (await StoreReview.isAvailableAsync()) {
      track('review_prompt_shown');
      await StoreReview.requestReview();
    }
  } catch { /* no native module (old build) */ }
}

/** App Store "write a review" page, for the Profile row. */
export const APP_STORE_REVIEW_URL = 'https://apps.apple.com/app/id6816056345?action=write-review';
