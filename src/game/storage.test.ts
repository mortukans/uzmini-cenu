/**
 * src/game/storage: per-user scoping of the local game state (build 25: a
 * restored / re-created account saw the previous user's daily result, streak
 * bests and hint tokens on the same device).
 *  - per-user keys are derived from the current auth user id
 *  - a uid switch reads the new user's values (defaults for a fresh account),
 *    and switching back finds the first user's values untouched
 *  - `onboarded` / prefs stay device-global
 *  - clearAll wipes the current user's keys + device flags, nobody else's
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mem = vi.hoisted(() => new Map<string, string>());
const auth = vi.hoisted(() => {
  const state: { session: { user: { id: string } } | null } = { session: null };
  return { useAuth: { getState: () => state }, signInAs: (id: string | null) => { state.session = id ? { user: { id } } : null; } };
});

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (k: string) => mem.get(k) ?? null),
    setItem: vi.fn(async (k: string, v: string) => { mem.set(k, v); }),
    multiRemove: vi.fn(async (keys: string[]) => { for (const k of keys) mem.delete(k); }),
  },
}));
vi.mock('../auth/store', () => ({ useAuth: auth.useAuth }));

import {
  NO_USER_SCOPE, bumpDailyStreak, clearAll, clearUser, getDailyLocalResult, getDailyProgress, getDailyStreak, getHintTokens,
  getInterstitialLastShown, getPrefs, getSoloBests, isOnboarded, recordSoloBest, setDailyLocalResult,
  setDailyProgress, setHintTokens, setInterstitialLastShown, setOnboarded, setPrefs, storageUid, userKey, userKeysOf,
} from './storage';

const result = (day: string, total: number) => ({ day, number: 40, total, grid: '🟩🟩🟨🟥🟩', outcomes: [], synced: false });

beforeEach(() => { mem.clear(); auth.signInAs(null); });

describe('per-user key derivation', () => {
  it('prefixes every per-user key with the current auth user id', () => {
    auth.signInAs('anon-1');
    expect(storageUid()).toBe('anon-1');
    expect(userKey('uc.hint.tokens')).toBe('u:anon-1:uc.hint.tokens');
    expect(userKey('uc.daily.local', 'apple-user')).toBe('u:apple-user:uc.daily.local');
    for (const k of userKeysOf()) expect(k.startsWith('u:anon-1:uc.')).toBe(true);
    expect(userKeysOf()).toEqual(expect.arrayContaining([
      'u:anon-1:uc.daily.progress', 'u:anon-1:uc.daily.local', 'u:anon-1:uc.daily.streak', 'u:anon-1:uc.solo.best',
      // legacy streak-mode keys stay listed so sign-out / delete still wipes them
      'u:anon-1:uc.streak.best', 'u:anon-1:uc.streak.current', 'u:anon-1:uc.hint.tokens', 'u:anon-1:uc.ads.last',
    ]));
  });

  it('falls back to a fixed scope while no session exists', () => {
    expect(storageUid()).toBe(NO_USER_SCOPE);
    expect(userKey('uc.hint.tokens')).toBe(`u:${NO_USER_SCOPE}:uc.hint.tokens`);
  });

  it('writes land under the uid-prefixed key', async () => {
    auth.signInAs('anon-1');
    await setHintTokens(2);
    await setDailyLocalResult(result('2026-09-27', 3210));
    expect(mem.get('u:anon-1:uc.hint.tokens')).toBe('2');
    expect(JSON.parse(mem.get('u:anon-1:uc.daily.local')!)).toMatchObject({ total: 3210 });
    expect([...mem.keys()].some((k) => k === 'uc.hint.tokens' || k === 'uc.daily.local')).toBe(false);
  });
});

describe('switching the auth user', () => {
  it('daily result / progress / streak, free-play records and hint tokens are the new user\'s, not the previous one\'s', async () => {
    auth.signInAs('anon-1');
    await setDailyLocalResult(result('2026-09-27', 0));
    await setDailyProgress({ day: '2026-09-27', number: 40, outcomes: [] });
    await bumpDailyStreak('2026-09-27', '2026-09-26');
    await recordSoloBest('flats', 7420);
    await setHintTokens(2);
    await setInterstitialLastShown(1234);

    // restore a different account (or delete + fresh anonymous account)
    auth.signInAs('apple-user');
    expect(await getDailyLocalResult()).toBeNull();
    expect(await getDailyProgress()).toBeNull();
    expect(await getDailyStreak()).toBeNull();
    expect(await getSoloBests()).toEqual({});
    expect(await getHintTokens()).toBe(0);
    expect(await getInterstitialLastShown()).toBe(0);

    // the new user's own writes do not touch the first user's values
    await setHintTokens(5);
    await recordSoloBest('flats', 1000);
    auth.signInAs('anon-1');
    expect((await getDailyLocalResult())?.total).toBe(0);
    expect((await getDailyStreak())?.days).toBe(1);
    expect(await getSoloBests()).toEqual({ flats: 7420 });
    expect(await getHintTokens()).toBe(2);
    auth.signInAs('apple-user');
    expect(await getHintTokens()).toBe(5);
    expect(await getSoloBests()).toEqual({ flats: 1000 });
  });

  it('recordSoloBest keeps the best total per category and reports a new record', async () => {
    auth.signInAs('anon-1');
    expect(await recordSoloBest('cars', 0)).toEqual({ previous: 0, isRecord: false }); // 0 is never a record
    expect(await recordSoloBest('cars', 6180)).toEqual({ previous: 0, isRecord: true });
    expect(await recordSoloBest('cars', 5000)).toEqual({ previous: 6180, isRecord: false });
    expect(await recordSoloBest('cars', 6180)).toEqual({ previous: 6180, isRecord: false }); // a tie is not a record
    expect(await recordSoloBest('cars', 7420)).toEqual({ previous: 6180, isRecord: true });
    expect(await recordSoloBest('houses', 100)).toEqual({ previous: 0, isRecord: true });
    expect(await getSoloBests()).toEqual({ cars: 7420, houses: 100 });
  });

  it('shakeToReport defaults on and persists in prefs', async () => {
    expect((await getPrefs()).shakeToReport).toBe(true);
    await setPrefs({ shakeToReport: false });
    expect((await getPrefs()).shakeToReport).toBe(false);
  });

  it('`onboarded` and prefs stay device-global', async () => {
    auth.signInAs('anon-1');
    await setOnboarded(true);
    await setPrefs({ category: 'cars', lang: 'ru' });
    auth.signInAs('apple-user');
    expect(await isOnboarded()).toBe(true);
    expect(await getPrefs()).toMatchObject({ category: 'cars', lang: 'ru' });
    expect(mem.has('uc.onboarded')).toBe(true);
    expect(mem.has('uc.prefs')).toBe(true);
  });
});

describe('prefs (category / haptics / lang, device-global)', () => {
  it('defaults category to flats and ignores legacy region / filters fields', async () => {
    expect(await getPrefs()).toEqual({ category: 'flats', haptics: true, theme: 'light', shakeToReport: true });
    mem.set('uc.prefs', JSON.stringify({ category: 'cars', region: 'latvia', filters: { period: '7d', sort: 'newest' } })); // pre-0.3.0 build
    expect(await getPrefs()).toEqual({ category: 'cars', haptics: true, theme: 'light', shakeToReport: true });
    expect(await getPrefs()).not.toHaveProperty('region');
    expect(await getPrefs()).not.toHaveProperty('filters');
  });

  it('setPrefs merges category / haptics / lang', async () => {
    await setPrefs({ category: 'cars' });
    expect((await getPrefs()).category).toBe('cars');
    await setPrefs({ haptics: false, lang: 'ru' });
    expect(await getPrefs()).toMatchObject({ category: 'cars', haptics: false, lang: 'ru' });
  });
});

describe('clearing', () => {
  it('clearUser removes only that user\'s keys', async () => {
    auth.signInAs('anon-1'); await setHintTokens(2); await setOnboarded(true);
    auth.signInAs('apple-user'); await setHintTokens(5);
    await clearUser();
    expect(await getHintTokens()).toBe(0);
    expect(await isOnboarded()).toBe(true);
    auth.signInAs('anon-1');
    expect(await getHintTokens()).toBe(2);
  });

  it('clearAll (delete account) wipes the current user\'s keys and the device flags, not other users', async () => {
    auth.signInAs('other-user'); await setHintTokens(9);
    auth.signInAs('anon-1'); await setHintTokens(2); await setDailyLocalResult(result('2026-09-27', 100)); await setOnboarded(true);
    await clearAll();
    expect(await getHintTokens()).toBe(0);
    expect(await getDailyLocalResult()).toBeNull();
    expect(await isOnboarded()).toBe(false);
    auth.signInAs('other-user');
    expect(await getHintTokens()).toBe(9);
  });
});
