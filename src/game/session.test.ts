/**
 * Regression tests for the session store (src/game/session.ts) around session
 * start-up: solo/streak must fetch their first pool, and LOADING/STAGED must
 * never hang (TestFlight build 20: only Daily worked, solo/streak sat on the
 * skeleton forever because the pool fetch was only triggered on a LOADING
 * phase *change* and the store was already LOADING), plus the pool plumbing:
 * get_rounds is called for the category, the pool is refilled when it runs low
 * and a pool that runs dry mid-session ends the session on the summary.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Round } from '../api/types';

(globalThis as { __DEV__?: boolean }).__DEV__ = false;

const rpc = vi.hoisted(() => ({
  getRounds: vi.fn(),
  getDaily: vi.fn(),
  submitGuess: vi.fn(),
  submitDaily: vi.fn(),
}));
const image = vi.hoisted(() => ({ prefetch: vi.fn() }));
const authState = vi.hoisted(() => ({ hasUsername: false }));

vi.mock('expo-image', () => ({ Image: image }));
vi.mock('../api/rpc', () => ({
  ...rpc,
  RpcError: class RpcError extends Error { constructor(public code: string, public hint?: string) { super(code); } },
}));
vi.mock('../auth/store', () => ({ useAuth: { getState: () => authState } }));
vi.mock('../env', () => ({ isConfigured: true, env: {} }));
vi.mock('../analytics', () => ({ track: vi.fn() }));
vi.mock('./storage', () => ({
  bumpDailyStreak: vi.fn(async () => 1), getDailyProgress: vi.fn(async () => null), getDailyLocalResult: vi.fn(async () => null), getHintTokens: vi.fn(async () => 0),
  recordSoloBest: vi.fn(async () => ({ previous: 0, isRecord: false })), setDailyLocalResult: vi.fn(async () => {}),
  setDailyProgress: vi.fn(async () => {}), setHintTokens: vi.fn(async () => {}),
  addXp: vi.fn(async () => 0), getXp: vi.fn(async () => 0),
  getStickers: vi.fn(async () => ({})), addStickers: vi.fn(async () => ({})),
  updateStickerStats: vi.fn(async () => ({ roundsPlayed: 0, flatsIn10: 0, carsIn10: 0, housesIn10: 0, comebacks: 0, duelWins: 0 })),
}));

import { RpcError } from '../api/rpc';
import { STAGED_TIMEOUT_MS } from './machine';
import { sessionActions, toStored, useSession } from './session';
import { addXp, bumpDailyStreak, getDailyLocalResult, getDailyProgress, recordSoloBest, setDailyLocalResult, setDailyProgress, setHintTokens } from './storage';

const round = (id: number): Round => ({
  id, category: 'flats', region: 'riga', location: 'Purvciems', attributes: { m2: 65, rooms: 3 },
  title_hint: null, photo_urls: [`https://i.ss.com/${id}.800.jpg`],
  source: 'ss.com', source_url: 'https://ss.com/x', token: `tok-${id}`,
});
const pool = (n: number, from = 1) => Array.from({ length: n }, (_, i) => round(from + i));

const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
/** STAGED or GUESSING: the pool arrived and the round is on screen. */
const expectPlaying = () => expect(['STAGED', 'GUESSING']).toContain(useSession.getState().phase);

describe('startSession (solo / streak)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    rpc.getRounds.mockReset();
    image.prefetch.mockReset().mockResolvedValue(true);
    sessionActions.reset();
  });
  afterEach(() => { sessionActions.reset(); vi.useRealTimers(); });

  it('fetches the first pool from a cold LOADING store and reaches GUESSING', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    await sessionActions.startSession({ mode: 'solo', category: 'flats', sessionId: 'solo:flats' });
    await flush();
    expect(rpc.getRounds).toHaveBeenCalledTimes(1);
    expect(rpc.getRounds).toHaveBeenCalledWith('flats', null, 10);
    await flush(); // prefetch resolved → PHOTO_READY
    expect(useSession.getState().phase).toBe('GUESSING');
    expect(useSession.getState().rounds[0]?.id).toBe(1);
  });

  it('solo:all passes category "all" and region null to get_rounds', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush();
    expect(rpc.getRounds).toHaveBeenCalledWith('all', null, 10);
    expectPlaying();
  });

  it('play again (SUMMARY → startSession) fetches a fresh pool too', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush();
    sessionActions.end();
    expect(useSession.getState().phase).toBe('SUMMARY');
    rpc.getRounds.mockResolvedValue(pool(10, 100));
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush();
    expect(rpc.getRounds).toHaveBeenCalledTimes(2);
    expectPlaying();
    expect(useSession.getState().rounds[0]?.id).toBe(100);
  });

  it('STAGED always times out into GUESSING even if prefetch never settles', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    image.prefetch.mockReturnValue(new Promise(() => {})); // never resolves (native hang)
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush();
    await flush();
    expect(useSession.getState().phase).toBe('STAGED'); // stuck until the timeout
    vi.advanceTimersByTime(STAGED_TIMEOUT_MS);
    expect(useSession.getState().phase).toBe('GUESSING');
  });

  it('a synchronously throwing Image.prefetch does not block STAGED → GUESSING', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    image.prefetch.mockImplementation(() => { throw new Error('native module missing'); });
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush();
    await flush();
    expect(useSession.getState().phase).toBe('GUESSING');
  });

  it('get_rounds failure → ERROR with retry, never a hang', async () => {
    rpc.getRounds.mockRejectedValueOnce(new RpcError('rate_limited'));
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush();
    const s = useSession.getState();
    expect(s.phase).toBe('ERROR');
    expect(s.error).toBe('rate_limited');
    expect(s.prevPhase).toBe('LOADING');

    rpc.getRounds.mockResolvedValueOnce(pool(10));
    sessionActions.retry();
    await flush();
    expect(rpc.getRounds).toHaveBeenCalledTimes(2);
    expectPlaying();
  });

  it('a non-RpcError failure (e.g. fetch TypeError) → ERROR "network" + offline', async () => {
    rpc.getRounds.mockRejectedValueOnce(new TypeError('Network request failed'));
    await sessionActions.startSession({ mode: 'solo', category: 'cars', sessionId: 'solo:cars' });
    await flush();
    expect(useSession.getState().phase).toBe('ERROR');
    expect(useSession.getState().error).toBe('network');
    expect(useSession.getState().offline).toBe(true);
  });

  it('an empty pool → ERROR "empty_pool"', async () => {
    rpc.getRounds.mockResolvedValueOnce([]);
    await sessionActions.startSession({ mode: 'solo', category: 'land', sessionId: 'solo:land' });
    await flush();
    expect(useSession.getState().phase).toBe('ERROR');
    expect(useSession.getState().error).toBe('empty_pool');
  });

  it('does not double-fetch the first pool', async () => {
    let resolve!: (r: Round[]) => void;
    rpc.getRounds.mockReturnValue(new Promise<Round[]>((r) => { resolve = r; }));
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush();
    expect(rpc.getRounds).toHaveBeenCalledTimes(1);
    resolve(pool(10));
    await flush();
    expectPlaying();
    expect(rpc.getRounds).toHaveBeenCalledTimes(1);
  });
});

describe('free play rewards (v0.4.9: tokens + records replace streak mode)', () => {
  const play = async (guess: number, price: number, score = 800) => {
    rpc.submitGuess.mockResolvedValueOnce({ price_eur: price, score, guess_eur: guess, source_url: 'https://ss.com/x' });
    sessionActions.submit(guess);
    await flush();
    sessionActions.revealDone();
    await flush(); await flush();
  };
  const next = async () => { sessionActions.next(); await flush(); await flush(); };

  beforeEach(() => {
    vi.useFakeTimers();
    rpc.getRounds.mockReset().mockResolvedValue(pool(10));
    rpc.submitGuess.mockReset();
    image.prefetch.mockReset().mockResolvedValue(true);
    vi.mocked(setHintTokens).mockClear();
    vi.mocked(recordSoloBest).mockClear();
    vi.mocked(addXp).mockClear();
    sessionActions.reset();
  });
  afterEach(() => { sessionActions.reset(); vi.useRealTimers(); });

  it('earns a hint token on every 5th hit (±15 %) in a session; misses do not count', async () => {
    await sessionActions.startSession({ mode: 'solo', category: 'flats', sessionId: 'solo:flats' });
    await flush(); await flush();
    for (let i = 0; i < 4; i++) { await play(100000, 100000); await next(); }
    await play(50000, 100000, 18); // 50 % off: a miss
    await next();
    expect(setHintTokens).not.toHaveBeenCalled();
    await play(110000, 100000, 449); // 10 % off: the 5th hit
    expect(setHintTokens).toHaveBeenCalledWith(1);
    expect(useSession.getState().hintTokens).toBe(1);
  });

  it('a finished session records the category best; a new record adds +100 XP', async () => {
    vi.mocked(recordSoloBest).mockResolvedValueOnce({ previous: 500, isRecord: true });
    await sessionActions.startSession({ mode: 'solo', category: 'cars', sessionId: 'solo:cars' });
    await flush(); await flush();
    await play(100000, 100000, 800);
    sessionActions.end();
    await flush(); await flush(); await flush();
    expect(recordSoloBest).toHaveBeenCalledWith('cars', 800);
    expect(useSession.getState().newRecord).toBe(true);
    expect(addXp).toHaveBeenCalledWith(53 + 100); // round XP (800 / 15) + the record bonus
  });

  it('no new record → no bonus', async () => {
    await sessionActions.startSession({ mode: 'solo', category: 'cars', sessionId: 'solo:cars' });
    await flush(); await flush();
    await play(100000, 100000, 800);
    sessionActions.end();
    await flush(); await flush(); await flush();
    expect(useSession.getState().newRecord).toBe(false);
    expect(addXp).toHaveBeenCalledWith(53);
  });
});

describe('pool refill (get_rounds)', () => {
  const guessOnce = async (price = 50000) => {
    rpc.submitGuess.mockResolvedValueOnce({ price_eur: price, score: 800, guess_eur: price, source_url: 'https://ss.com/x' });
    sessionActions.submit(price);
    await flush();
    expect(useSession.getState().phase).toBe('REVEALING');
    sessionActions.revealDone();
    expect(useSession.getState().phase).toBe('REVEALED');
  };

  beforeEach(() => {
    vi.useFakeTimers();
    rpc.getRounds.mockReset();
    rpc.submitGuess.mockReset();
    image.prefetch.mockReset().mockResolvedValue(true);
    sessionActions.reset();
  });
  afterEach(() => { sessionActions.reset(); vi.useRealTimers(); });

  it('always calls get_rounds with the category and region null (no filters, no exclude)', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    await sessionActions.startSession({ mode: 'solo', category: 'cars', sessionId: 'solo:cars' });
    await flush();
    expect(rpc.getRounds).toHaveBeenLastCalledWith('cars', null, 10);
    expect(useSession.getState().config?.category).toBe('cars');
  });

  it('refills the pool when it runs low, deduping ids already served', async () => {
    // First pool: 4 rounds (= REFILL_BELOW, so no top-up until one is played).
    rpc.getRounds.mockResolvedValueOnce(pool(4)).mockResolvedValueOnce(pool(10, 100)).mockResolvedValue(pool(10, 200));
    await sessionActions.startSession({ mode: 'solo', category: 'cars', sessionId: 'solo:cars', totalRounds: 50 });
    await flush(); await flush();
    expect(useSession.getState().phase).toBe('GUESSING');
    expect(rpc.getRounds).toHaveBeenCalledTimes(1);

    // One round played → 3 left < REFILL_BELOW → second fetch tops up.
    await guessOnce();
    sessionActions.next();
    await flush(); await flush();
    expect(rpc.getRounds).toHaveBeenCalledTimes(2);
    expect(rpc.getRounds.mock.calls[1]).toEqual(['cars', null, 10]);
    expect(useSession.getState().rounds.map((r) => r.id)).toEqual([2, 3, 4, 100, 101, 102, 103, 104, 105, 106, 107, 108, 109]);
  });

  it('a pool that runs dry mid-session ends on SUMMARY (never a hang or an error)', async () => {
    // Only 2 listings: the first pool has 2 rounds, every refill is empty.
    rpc.getRounds.mockResolvedValueOnce(pool(2)).mockResolvedValue([]);
    await sessionActions.startSession({ mode: 'solo', category: 'cars', sessionId: 'solo:cars' });
    await flush(); await flush();
    expect(useSession.getState().phase).toBe('GUESSING');

    await guessOnce();
    sessionActions.next();
    await flush(); await flush();
    expect(useSession.getState().phase).toBe('GUESSING');
    expect(useSession.getState().rounds[0]?.id).toBe(2);

    await guessOnce();
    sessionActions.next(); // queue exhausted → LOADING → empty refill → SUMMARY
    await flush(); await flush();
    const st = useSession.getState();
    expect(st.phase).toBe('SUMMARY');
    expect(st.outcomes).toHaveLength(2);
    expect(st.error).toBeNull();
  });

  it('an empty first pool is ERROR empty_pool', async () => {
    rpc.getRounds.mockResolvedValue([]);
    await sessionActions.startSession({ mode: 'solo', category: 'cars', sessionId: 'solo:cars' });
    await flush();
    expect(useSession.getState().phase).toBe('ERROR');
    expect(useSession.getState().error).toBe('empty_pool');
  });
});

describe('photosUnavailable (dead photos: CDN serves a 1×1 GIF)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    rpc.getRounds.mockReset();
    rpc.getDaily.mockReset();
    image.prefetch.mockReset().mockResolvedValue(true);
    sessionActions.reset();
  });
  afterEach(() => { sessionActions.reset(); vi.useRealTimers(); });

  it('solo: discards the round without consuming a skip, scoring, or advancing roundNo', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    await sessionActions.startSession({ mode: 'solo', category: 'flats', sessionId: 'solo:flats' });
    await flush(); await flush();
    expect(useSession.getState().phase).toBe('GUESSING');
    expect(useSession.getState().rounds[0]?.id).toBe(1);

    sessionActions.photosUnavailable();
    await flush(); await flush();
    const s = useSession.getState();
    expect(s.rounds[0]?.id).toBe(2);
    expect(s.skipsUsed).toBe(0);
    expect(s.roundNo).toBe(1);
    expect(s.outcomes).toHaveLength(0);
    expect(s.phase).toBe('GUESSING'); // the next round staged and its prefetch resolved
  });

  it('free play: refills the pool once dropped rounds leave it low', async () => {
    rpc.getRounds.mockResolvedValueOnce(pool(4)).mockResolvedValue(pool(10, 100));
    await sessionActions.startSession({ mode: 'solo', category: 'cars', sessionId: 'solo:cars' });
    await flush(); await flush();

    sessionActions.photosUnavailable();
    await flush(); await flush();
    const s = useSession.getState();
    expect(s.rounds[0]?.id).toBe(2);
    expect(s.skipsUsed).toBe(0);
    expect(rpc.getRounds).toHaveBeenCalledTimes(2); // 3 left < REFILL_BELOW → topped up
    expect(s.rounds.some((r) => r.id === 100)).toBe(true);
  });

  it('daily (fixed set): the round stays; the carousel shows the placeholder instead', async () => {
    rpc.getDaily.mockResolvedValue({ day: '2026-10-01', number: 37, rounds: pool(5), already_played: false, result: null });
    await sessionActions.startSession({ mode: 'daily', sessionId: 'daily' });
    await flush(); await flush();
    expectPlaying();
    expect(useSession.getState().rounds[0]?.id).toBe(1);

    sessionActions.photosUnavailable();
    await flush();
    const s = useSession.getState();
    expect(s.rounds[0]?.id).toBe(1);
    expect(s.rounds).toHaveLength(5);
    expectPlaying();
  });

  it('practice (bundled pool): never discards the last round into an unfillable LOADING', async () => {
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'onboarding', rounds: pool(2), localScoring: true, totalRounds: 2 });
    await flush(); await flush();
    sessionActions.photosUnavailable(); // 2 left → drop one
    await flush(); await flush();
    expect(useSession.getState().rounds.map((r) => r.id)).toEqual([2]);
    sessionActions.photosUnavailable(); // last one: keep it with the placeholder
    await flush();
    expect(useSession.getState().rounds.map((r) => r.id)).toEqual([2]);
    expectPlaying();
    expect(rpc.getRounds).not.toHaveBeenCalled();
  });

  it('is a no-op outside STAGED/GUESSING (e.g. while a guess is being submitted)', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    rpc.submitGuess.mockReturnValue(new Promise(() => {}));
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush(); await flush();
    sessionActions.submit(50000);
    expect(useSession.getState().phase).toBe('SUBMITTING');
    sessionActions.photosUnavailable();
    expect(useSession.getState().phase).toBe('SUBMITTING');
    expect(useSession.getState().rounds[0]?.id).toBe(1);
  });
});

describe('daily: local result (what /daily/result reads)', () => {
  const DAY = '2026-12-05';
  const GRID = '🟩🟩🟩🟩🟩';
  const writes = () => vi.mocked(setDailyLocalResult).mock.calls.map((c) => c[0]);

  /** Play the whole 5-round set; the last `next()` moves the session to SUMMARY. */
  const playDaily = async () => {
    rpc.getDaily.mockResolvedValue({ day: DAY, number: 339, rounds: pool(5), already_played: false, result: null });
    await sessionActions.startSession({ mode: 'daily', sessionId: 'daily' });
    await flush(); await flush();
    for (let i = 0; i < 5; i++) {
      expect(useSession.getState().phase).toBe('GUESSING');
      rpc.submitGuess.mockResolvedValueOnce({ price_eur: 50000, score: 800, guess_eur: 50000, source_url: 'https://ss.com/x' });
      sessionActions.submit(50000);
      await flush();
      sessionActions.revealDone();
      await flush();
      sessionActions.next();
      await flush(); await flush();
    }
    expect(useSession.getState().phase).toBe('SUMMARY');
  };

  beforeEach(() => {
    vi.useFakeTimers();
    rpc.getDaily.mockReset();
    rpc.submitGuess.mockReset();
    rpc.submitDaily.mockReset();
    image.prefetch.mockReset().mockResolvedValue(true);
    vi.mocked(setDailyLocalResult).mockClear();
    vi.mocked(setDailyProgress).mockClear();
    vi.mocked(bumpDailyStreak).mockClear();
    authState.hasUsername = false;
    sessionActions.reset();
  });
  afterEach(() => { authState.hasUsername = false; sessionActions.reset(); vi.useRealTimers(); });

  it('toStored keeps what the review needs: category, attributes and every photo (plus the thumb)', () => {
    const r = { ...round(7), category: 'cars' as const, location: 'Rīga', attributes: { make: 'BMW', model: '320' }, photo_urls: ['https://i.ss.com/a.800.jpg', 'https://i.ss.com/b.800.jpg'] };
    const stored = toStored({ round: r, roundNo: 2, guess: 9000, price: 10000, score: 850, rawScore: 850, err: 0.1, cell: '🟩', hints: [], timeMs: 0, sourceUrl: 'https://ss.com/7' });
    expect(stored).toMatchObject({
      round_no: 2, listing_id: 7, guess: 9000, price: 10000, score: 850, cell: '🟩', location: 'Rīga', source_url: 'https://ss.com/7',
      category: 'cars', attributes: { make: 'BMW', model: '320' }, photo_urls: r.photo_urls, thumb: 'https://i.ss.com/a.t.jpg',
    });
  });

  it("stores today's result before submit_daily resolves, then the synced one", async () => {
    authState.hasUsername = true;
    let resolveSubmit!: (r: { total: number; grid: string; share_text: string }) => void;
    rpc.submitDaily.mockReturnValue(new Promise((r) => { resolveSubmit = r; }));
    await playDaily();
    await flush();

    // submit_daily is still in flight: the local record already belongs to today.
    // (Sent twice on purpose: right after the last guess, and again by the summary; the RPC is idempotent.)
    expect(rpc.submitDaily).toHaveBeenCalledTimes(2);
    expect(useSession.getState().dailySubmitted).toBeNull();
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ day: DAY, number: 339, total: 4000, grid: GRID, synced: false });
    expect(writes()[0]?.outcomes).toHaveLength(5);
    expect(writes()[0]?.outcomes[0]).toMatchObject({ listing_id: 1, category: 'flats', attributes: { m2: 65, rooms: 3 }, photo_urls: ['https://i.ss.com/1.800.jpg'] });

    resolveSubmit({ total: 4000, grid: GRID, share_text: 'Uzmini Cenu #339' });
    await flush();
    expect(writes()).toHaveLength(2);
    expect(writes()[1]).toMatchObject({ day: DAY, number: 339, total: 4000, synced: true });
    expect(useSession.getState().dailySubmitted).toEqual({ total: 4000, grid: GRID, shareText: 'Uzmini Cenu #339', synced: true });
    expect(setDailyProgress).toHaveBeenLastCalledWith(null);
  });

  it('without a username nothing is submitted: one unsynced local record', async () => {
    await playDaily();
    await flush();
    expect(rpc.submitDaily).not.toHaveBeenCalled();
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ day: DAY, total: 4000, synced: false });
    expect(useSession.getState().dailySubmitted).toEqual({ total: 4000, grid: GRID, shareText: null, synced: false });
  });

  it('a failed submit keeps the unsynced local record', async () => {
    authState.hasUsername = true;
    rpc.submitDaily.mockRejectedValue(new TypeError('Network request failed'));
    await playDaily();
    await flush();
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ day: DAY, synced: false });
    expect(useSession.getState().dailySubmitted).toMatchObject({ total: 4000, synced: false });
  });

  it('already played: shows the server result and never overwrites the stored one with an empty outcome list', async () => {
    authState.hasUsername = true;
    rpc.getDaily.mockResolvedValue({ day: DAY, number: 339, rounds: pool(5), already_played: true, result: { day: DAY, user_id: 'u', total: 2357, grid: GRID } });
    await sessionActions.startSession({ mode: 'daily', sessionId: 'daily' });
    await flush(); await flush();
    const s = useSession.getState();
    expect(s.phase).toBe('SUMMARY');
    expect(s.dailySubmitted).toEqual({ total: 2357, grid: GRID, shareText: null, synced: true });
    expect(setDailyLocalResult).not.toHaveBeenCalled();
    expect(rpc.submitDaily).not.toHaveBeenCalled();
  });

  // ── 0.5.2 bug hunt (2026-12-25) ──────────────────────────────────────────
  const guess = async (score = 800) => {
    rpc.submitGuess.mockResolvedValueOnce({ price_eur: 50000, score, guess_eur: 50000, source_url: 'https://ss.com/x' });
    sessionActions.submit(50000);
    await flush();
    sessionActions.revealDone();
    await flush();
  };
  const next = async () => { sessionActions.next(); await flush(); await flush(); };
  const start = async (n = 5) => {
    rpc.getDaily.mockResolvedValue({ day: DAY, number: 339, rounds: pool(n), already_played: false, result: null });
    await sessionActions.startSession({ mode: 'daily', sessionId: 'daily' });
    await flush(); await flush();
  };
  const stored = (n: number) => Array.from({ length: n }, (_, i) => ({
    round_no: i + 1, listing_id: i + 1, guess: 50000, price: 50000, score: 800, err: 0, cell: '🟩', hints: [],
    location: null, title_hint: null, thumb: null, source_url: '',
  }));

  it('the board gets the result with the last guess, even when the app is left on the last reveal', async () => {
    authState.hasUsername = true;
    rpc.submitDaily.mockResolvedValue({ total: 4000, grid: GRID, share_text: '' });
    await start();
    for (let i = 0; i < 4; i++) { await guess(); await next(); }
    expect(rpc.submitDaily).not.toHaveBeenCalled();
    await guess(); // no next(): still on the reveal
    expect(useSession.getState().phase).toBe('REVEALED');
    expect(rpc.submitDaily).toHaveBeenCalledTimes(1);
  });

  it('a guess the server already has does not lock the daily: on to the next round', async () => {
    await start();
    rpc.submitGuess.mockRejectedValueOnce(new RpcError('already_answered'));
    sessionActions.submit(50000);
    await flush(); await flush();
    expect(useSession.getState().phase).toBe('GUESSING');
    expect(useSession.getState().rounds[0].id).toBe(2);
    expect(useSession.getState().roundNo).toBe(2);
    // ... and the set still ends: 4 outcomes here, the full result from the server.
    authState.hasUsername = true;
    rpc.submitDaily.mockResolvedValue({ total: 3900, grid: GRID, share_text: '' });
    for (let i = 0; i < 4; i++) { await guess(); await next(); }
    expect(useSession.getState().phase).toBe('SUMMARY');
    expect(useSession.getState().dailySubmitted).toMatchObject({ total: 3900, synced: true });
  });

  it('a repeated guess shows the guess the server scored, not the new one', async () => {
    await start();
    rpc.submitGuess.mockResolvedValueOnce({ price_eur: 50000, score: 449, guess_eur: 45000, source_url: '' });
    sessionActions.submit(50000);
    await flush();
    sessionActions.revealDone();
    expect(useSession.getState().outcomes[0]).toMatchObject({ guess: 45000, score: 449, err: 0.1 });
  });

  it('free play: a guess whose answer was lost does not block the session', async () => {
    rpc.getRounds.mockResolvedValue(pool(10));
    await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
    await flush(); await flush();
    rpc.submitGuess.mockRejectedValueOnce(new TypeError('Network request failed')).mockRejectedValueOnce(new RpcError('already_answered'));
    sessionActions.submit(50000);
    await flush();
    await vi.advanceTimersByTimeAsync(700);
    await flush(); await flush();
    expect(useSession.getState()).toMatchObject({ phase: 'GUESSING', roundNo: 1 });
    expect(useSession.getState().rounds[0].id).toBe(2);
  });

  it('already_answered on the last round finishes the set with the server total', async () => {
    authState.hasUsername = true;
    rpc.submitDaily.mockResolvedValue({ total: 3900, grid: GRID, share_text: '' });
    await start();
    for (let i = 0; i < 4; i++) { await guess(); await next(); }
    rpc.submitGuess.mockRejectedValueOnce(new RpcError('already_answered'));
    sessionActions.submit(50000);
    await flush(); await flush(); await flush();
    expect(useSession.getState().phase).toBe('SUMMARY');
    expect(useSession.getState().dailySubmitted).toMatchObject({ total: 3900, synced: true });
  });

  it("midnight mid-set: today's set starts from round 1, yesterday's rounds are not mixed in", async () => {
    await start();
    await guess(); await next(); await guess(); await next();
    expect(useSession.getState().roundNo).toBe(3);
    rpc.getDaily.mockResolvedValue({ day: '2026-12-06', number: 340, rounds: pool(5, 100), already_played: false, result: null });
    rpc.submitGuess.mockRejectedValueOnce(new RpcError('token_expired'));
    sessionActions.submit(50000);
    await flush(); await flush(); await flush();
    const s = useSession.getState();
    expect(s.daily).toMatchObject({ day: '2026-12-06', number: 340 });
    expect(s.outcomes).toHaveLength(0);
    expect(s.roundNo).toBe(1);
    expect(s.rounds.map((r) => r.id)).toEqual([100, 101, 102, 103, 104]);
    expect(s.phase).toBe('GUESSING');
  });

  it('a stale token on the same day: the discarded round comes back, the set still has 5', async () => {
    await start();
    await guess(); await next();
    rpc.submitGuess.mockRejectedValueOnce(new RpcError('bad_token'));
    sessionActions.submit(50000);
    await flush(); await flush(); await flush();
    expect(useSession.getState().outcomes).toHaveLength(1);
    expect(useSession.getState().rounds.map((r) => r.id)).toEqual([2, 3, 4, 5]);
  });

  describe('settleDaily (Home, on focus)', () => {
    beforeEach(() => {
      vi.setSystemTime(new Date(`${DAY}T16:00:00Z`));
      vi.mocked(getDailyProgress).mockResolvedValue(null);
      vi.mocked(getDailyLocalResult).mockResolvedValue(null);
      authState.hasUsername = true;
    });
    afterEach(() => { vi.mocked(getDailyProgress).mockResolvedValue(null); vi.mocked(getDailyLocalResult).mockResolvedValue(null); });

    it('all 5 guessed, summary never ran, board already has it: finishes locally (streak, result)', async () => {
      rpc.getDaily.mockResolvedValue({ day: DAY, number: 339, rounds: pool(5), already_played: true, result: { day: DAY, user_id: 'u', total: 4000, grid: GRID } });
      rpc.submitDaily.mockResolvedValue({ total: 4000, grid: GRID, share_text: '' });
      vi.mocked(getDailyProgress).mockResolvedValue({ day: DAY, number: 339, outcomes: stored(5) });
      expect(await sessionActions.settleDaily()).toBe(true);
      await flush(); await flush();
      expect(bumpDailyStreak).toHaveBeenCalledWith(DAY, '2026-12-04');
      expect(writes().at(-1)).toMatchObject({ day: DAY, total: 4000, synced: true });
      expect(setDailyProgress).toHaveBeenLastCalledWith(null);
    });

    it('a result that never reached the server is sent again', async () => {
      vi.mocked(getDailyLocalResult).mockResolvedValue({ day: DAY, number: 339, total: 4000, grid: GRID, outcomes: stored(5), synced: false });
      rpc.submitDaily.mockResolvedValue({ total: 4000, grid: GRID, share_text: '' });
      expect(await sessionActions.settleDaily()).toBe(true);
      expect(writes()).toEqual([expect.objectContaining({ day: DAY, synced: true })]);
    });

    it('submit_daily still in flight while free play has started: Home does not finish the set (and pay the XP) twice', async () => {
      let progress: Awaited<ReturnType<typeof getDailyProgress>> = null;
      vi.mocked(getDailyProgress).mockImplementation(async () => progress);
      vi.mocked(setDailyProgress).mockImplementation(async (p) => { progress = p; });
      vi.mocked(addXp).mockClear();
      const answers: Array<(r: unknown) => void> = [];
      rpc.submitDaily.mockImplementation(() => new Promise((r) => { answers.push(r); }));
      await start();
      for (let i = 0; i < 5; i++) { await guess(); await next(); }
      rpc.getRounds.mockResolvedValue(pool(10, 50));
      await sessionActions.startSession({ mode: 'solo', category: 'all', sessionId: 'solo:all' });
      await flush();
      sessionActions.reset(); // left free play, back on Home
      const settled = Promise.all([sessionActions.settleDaily(), sessionActions.settleDaily()]);
      await flush(); await flush();
      const answer = { total: 4000, grid: GRID, share_text: '' };
      for (let i = 0; i < 5; i++) { answers.splice(0).forEach((a) => a(answer)); await flush(); await flush(); }
      await settled;
      expect(vi.mocked(addXp)).toHaveBeenCalledTimes(1);
      vi.mocked(setDailyProgress).mockImplementation(async () => {});
    });

    it('nothing to do: synced, half played, or an older day', async () => {
      vi.mocked(getDailyProgress).mockResolvedValue({ day: DAY, number: 339, outcomes: stored(3) });
      vi.mocked(getDailyLocalResult).mockResolvedValue({ day: '2026-12-04', number: 338, total: 1, grid: GRID, outcomes: stored(5), synced: false });
      expect(await sessionActions.settleDaily()).toBe(false);
      expect(rpc.submitDaily).not.toHaveBeenCalled();
      expect(rpc.getDaily).not.toHaveBeenCalled();
    });
  });
});
