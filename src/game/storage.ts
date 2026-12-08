/**
 * Small typed wrapper over AsyncStorage for local game state: onboarding flag,
 * preferences, free-play records, hint tokens, daily progress / local results.
 *
 * Scoping (build 25 regression: a restored / re-created account still saw the
 * previous user's daily result, streak bests and hint tokens on this device):
 *  - DEVICE keys (`onboarded`, `prefs`) are global.
 *  - Every per-user key is prefixed with the current auth user id
 *    (`u:<uid>:uc.…`), read at call time from useAuth, so switching accounts
 *    (link / restore / sign-out / delete) never leaks state between users.
 *    Screens re-read on uid change (they subscribe to useAuth) — see
 *    app/(tabs)/index.tsx, app/(tabs)/profile.tsx and src/game/session.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { type Category, type CategoryFilter, type ListingAttributes } from '../api/types';
import { useAuth } from '../auth/store';
import type { HintType } from './hints';

/** Device-global keys. */
const DEVICE_KEYS = {
  onboarded: 'uc.onboarded',
  prefs: 'uc.prefs',
  pushAsked: 'uc.push.asked', // whether we've shown the in-app "enable notifications?" card
} as const;

/** Per-user keys: stored under `userKey(base)`. */
const USER_KEYS = {
  // Legacy (streak mode was removed in 0.5.0): no longer read or written, kept
  // listed so sign-out / delete still wipes them and link/restore still carries them.
  streakBest: 'uc.streak.best',
  streakCurrent: 'uc.streak.current',
  soloBest: 'uc.solo.best', // best 10-round free-play total per category (out of 10 000)
  hintTokens: 'uc.hint.tokens',
  rewardedHints: 'uc.hint.rewarded', // { day, count }
  dailyProgress: 'uc.daily.progress',
  dailyLocalResult: 'uc.daily.local', // anonymous result, keyed by day
  dailyStreak: 'uc.daily.streak', // { lastDay, days }
  xp: 'uc.xp', // lifetime XP (number) — drives the level ring
  stickers: 'uc.stickers', // { [id]: earnedAt(ISO) }
  stickerStats: 'uc.sticker.stats', // cumulative counters for album conditions
  interstitialLastShown: 'uc.ads.last',
} as const;

/** Scope used while no auth session exists (unconfigured env, bootstrap not done). */
export const NO_USER_SCOPE = 'nouser';

/** auth.uid() the per-user keys are scoped to right now. */
export const storageUid = (): string => useAuth.getState().session?.user.id ?? NO_USER_SCOPE;

/** `u:<uid>:<base>` — the AsyncStorage key of a per-user value. Exported for tests. */
export const userKey = (base: string, uid: string = storageUid()): string => `u:${uid}:${base}`;

async function getJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
async function setJson(key: string, value: unknown): Promise<void> {
  try { await AsyncStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}
const getUser = <T>(base: string, fallback: T) => getJson<T>(userKey(base), fallback);
const setUser = (base: string, value: unknown) => setJson(userKey(base), value);

// ─── onboarding (device-global) ──────────────────────────────────────────────
export const isOnboarded = () => getJson<boolean>(DEVICE_KEYS.onboarded, false);
export const setOnboarded = (v = true) => setJson(DEVICE_KEYS.onboarded, v);

/** Whether the in-app notification ask was already shown (asked once, after the first daily). */
export const wasPushAsked = () => getJson<boolean>(DEVICE_KEYS.pushAsked, false);
export const setPushAsked = (v = true) => setJson(DEVICE_KEYS.pushAsked, v);

// ─── prefs (device-global) ───────────────────────────────────────────────────
export interface Prefs {
  category: CategoryFilter;
  haptics: boolean;
  lang?: 'lv' | 'ru' | 'en';
  theme: 'light' | 'dark' | 'system';
  /** v0.4.8 C-3: shaking the phone opens "Report a problem" (default on). */
  shakeToReport: boolean;
}
export const DEFAULT_PREFS: Prefs = { category: 'flats', haptics: true, theme: 'light', shakeToReport: true };
export async function getPrefs(): Promise<Prefs> {
  // Old stored prefs may carry region / filters fields: they are ignored.
  const stored = await getJson<Partial<Prefs>>(DEVICE_KEYS.prefs, {});
  return {
    ...DEFAULT_PREFS,
    category: stored.category ?? DEFAULT_PREFS.category,
    haptics: stored.haptics ?? DEFAULT_PREFS.haptics,
    theme: stored.theme ?? DEFAULT_PREFS.theme,
    shakeToReport: stored.shakeToReport ?? DEFAULT_PREFS.shakeToReport,
    ...(stored.lang ? { lang: stored.lang } : {}),
  };
}
/** Merge a patch into the stored prefs. */
export async function setPrefs(patch: Partial<Prefs>): Promise<void> {
  const cur = await getPrefs();
  await setJson(DEVICE_KEYS.prefs, { ...cur, ...patch });
}

// ─── free-play records (per user) ────────────────────────────────────────────
/** Best 10-round free-play total per category, out of 10 000 (v0.4.9: Home stalls + Profile). */
export type SoloBests = Partial<Record<CategoryFilter, number>>;
export const getSoloBests = () => getUser<SoloBests>(USER_KEYS.soloBest, {});
/**
 * Record a finished free-play session's total. Returns the previous best and
 * whether this is a new record (strictly higher, and above 0).
 */
export async function recordSoloBest(category: CategoryFilter, total: number): Promise<{ previous: number; isRecord: boolean }> {
  const bests = await getSoloBests();
  const previous = bests[category] ?? 0;
  const isRecord = total > 0 && total > previous;
  if (isRecord) await setUser(USER_KEYS.soloBest, { ...bests, [category]: total });
  return { previous, isRecord };
}

// ─── hints (per user) ────────────────────────────────────────────────────────
export const getHintTokens = () => getUser<number>(USER_KEYS.hintTokens, 0);
export const setHintTokens = (n: number) => setUser(USER_KEYS.hintTokens, Math.max(0, n));
export async function getRewardedHintsToday(day: string): Promise<number> {
  const v = await getUser<{ day: string; count: number }>(USER_KEYS.rewardedHints, { day, count: 0 });
  return v.day === day ? v.count : 0;
}
export async function bumpRewardedHintsToday(day: string): Promise<void> {
  const n = await getRewardedHintsToday(day);
  await setUser(USER_KEYS.rewardedHints, { day, count: n + 1 });
}

// ─── XP / level (per user) ───────────────────────────────────────────────────
export const getXp = () => getUser<number>(USER_KEYS.xp, 0);
export async function addXp(n: number): Promise<number> {
  const next = Math.max(0, (await getXp()) + Math.max(0, Math.round(n)));
  await setUser(USER_KEYS.xp, next);
  return next;
}

// ─── stickers / album (per user) ─────────────────────────────────────────────
export type StickerBook = Record<string, string>; // id → earnedAt ISO
export const getStickers = () => getUser<StickerBook>(USER_KEYS.stickers, {});
export async function addStickers(ids: string[]): Promise<StickerBook> {
  if (ids.length === 0) return getStickers();
  const book = await getStickers();
  const now = new Date().toISOString();
  for (const id of ids) if (!book[id]) book[id] = now;
  await setUser(USER_KEYS.stickers, book);
  return book;
}

export interface StickerStats {
  roundsPlayed: number;
  flatsIn10: number;
  carsIn10: number;
  housesIn10: number;
  comebacks: number;
  duelWins: number;
}
const ZERO_STATS: StickerStats = { roundsPlayed: 0, flatsIn10: 0, carsIn10: 0, housesIn10: 0, comebacks: 0, duelWins: 0 };
export const getStickerStats = () => getUser<StickerStats>(USER_KEYS.stickerStats, ZERO_STATS);
export async function updateStickerStats(delta: Partial<StickerStats>): Promise<StickerStats> {
  const cur = { ...ZERO_STATS, ...(await getStickerStats()) };
  for (const k of Object.keys(delta) as (keyof StickerStats)[]) cur[k] += delta[k] ?? 0;
  await setUser(USER_KEYS.stickerStats, cur);
  return cur;
}

// ─── daily (per user) ────────────────────────────────────────────────────────
export interface StoredOutcome {
  round_no: number;
  listing_id: number;
  guess: number;
  price: number;
  score: number;
  err: number;
  cell: string;
  hints: HintType[];
  location: string | null;
  title_hint: string | null;
  thumb: string | null;
  source_url: string;
  /**
   * Written since 0.2.1 so the daily result can show the same header, photos
   * and attribute chips as the free-play review. Optional: results stored by
   * older builds lack them and must still render.
   */
  category?: Category;
  attributes?: ListingAttributes;
  photo_urls?: string[];
}
export interface DailyProgress { day: string; number: number; outcomes: StoredOutcome[] }
export const getDailyProgress = () => getUser<DailyProgress | null>(USER_KEYS.dailyProgress, null);
export const setDailyProgress = (p: DailyProgress | null) => setUser(USER_KEYS.dailyProgress, p);

export interface DailyLocalResult {
  day: string;
  number: number;
  total: number;
  grid: string;
  outcomes: StoredOutcome[];
  synced: boolean;
}
export const getDailyLocalResult = () => getUser<DailyLocalResult | null>(USER_KEYS.dailyLocalResult, null);
export const setDailyLocalResult = (r: DailyLocalResult | null) => setUser(USER_KEYS.dailyLocalResult, r);

export interface DailyStreak { lastDay: string; days: number }
export const getDailyStreak = () => getUser<DailyStreak | null>(USER_KEYS.dailyStreak, null);
/** Call once per completed daily. Returns the new streak length. */
export async function bumpDailyStreak(day: string, previousDay: string): Promise<number> {
  const cur = await getDailyStreak();
  if (cur?.lastDay === day) return cur.days;
  const days = cur?.lastDay === previousDay ? cur.days + 1 : 1;
  await setUser(USER_KEYS.dailyStreak, { lastDay: day, days });
  return days;
}

// ─── ads (per user) ──────────────────────────────────────────────────────────
export const getInterstitialLastShown = () => getUser<number>(USER_KEYS.interstitialLastShown, 0);
export const setInterstitialLastShown = (ts: number) => setUser(USER_KEYS.interstitialLastShown, ts);

/** Every per-user key of `uid` (default: the current user). */
export const userKeysOf = (uid: string = storageUid()): string[] => Object.values(USER_KEYS).map((k) => userKey(k, uid));

/**
 * Carry the anonymous user's local state over to the signed-in user id after a
 * link/restore (D-03/D-12): the server merge moves server data, but per-user local
 * state (today's daily result + its round outcomes for the receipt, streaks, XP,
 * stickers) is keyed by uid and would otherwise vanish behind the new id. Never
 * clobbers a value already stored under the new id (a restore of an account that
 * has already played on this device).
 */
export async function migrateLocalUser(fromUid: string, toUid: string): Promise<void> {
  if (!fromUid || !toUid || fromUid === toUid) return;
  try {
    for (const base of Object.values(USER_KEYS)) {
      const toK = userKey(base, toUid);
      if ((await AsyncStorage.getItem(toK)) != null) continue;
      const val = await AsyncStorage.getItem(userKey(base, fromUid));
      if (val != null) await AsyncStorage.setItem(toK, val);
    }
  } catch { /* ignore */ }
}

/** Wipe the current user's local state (sign-out / delete account); the device flags stay untouched. */
export async function clearUser(uid: string = storageUid()): Promise<void> {
  try { await AsyncStorage.multiRemove(userKeysOf(uid)); } catch { /* ignore */ }
}

/** Full local wipe (delete account): the current user's state plus the device flags. */
export async function clearAll(): Promise<void> {
  try { await AsyncStorage.multiRemove([...Object.values(DEVICE_KEYS), ...userKeysOf()]); } catch { /* ignore */ }
}
