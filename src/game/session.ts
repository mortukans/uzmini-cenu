/**
 * Session store: wraps the pure reducer in src/game/machine.ts with I/O
 * (get_rounds / get_daily / submit_guess / submit_daily, photo prefetch, timers,
 * local persistence). Used by `play/[sessionId]` for every mode.
 *
 * Social side (duel/room) drives it through `sessionActions`:
 *   sessionActions.startSession({ mode: 'duel', rounds, onGuess, timer: 30, waitForOthers: true, ... })
 *   sessionActions.injectRounds(rounds)             // append later rounds
 *   sessionActions.revealExternal(roundNo, results) // when private.close_round wrote results
 */
import { create } from 'zustand';
import { Image } from 'expo-image';
import type { CategoryFilter, GuessResult, Mode, Round, RoundResults } from '../api/types';
import { getDaily, getRounds, RpcError, submitDaily, submitGuess } from '../api/rpc';
import { useAuth } from '../auth/store';
import { isConfigured } from '../env';
import { score as localScore, gridCell, isHit } from './scoring';
import { track } from '../analytics';
import {
  DAILY_ROUNDS, LOADING_TIMEOUT_MS, SOLO_ROUNDS, STAGED_TIMEOUT_MS, currentRound, initialState, reduce, totalScore,
  type Action, type Outcome, type Phase, type SessionConfig, type SessionState,
} from './machine';
import { HINT_TOKEN_EVERY_HITS, MAX_HINT_TOKENS, hintsAllowed, type HintType } from './hints';
import {
  addStickers, addXp, bumpDailyStreak, getDailyLocalResult, getDailyProgress, getHintTokens, getStickers, getXp,
  recordSoloBest, setDailyLocalResult, setDailyProgress, setHintTokens, updateStickerStats,
  type StoredOutcome,
} from './storage';
import { rigaDay } from './time';
import { xpForRound, XP_BONUS, levelFromXp, titleForLevel } from './gameConfig';
import { earnedStickers, maxGreenRun, comebacksIn, type StickerEvalCtx } from './stickers';
import { pushRewards, type RewardEvent } from './rewards';
import { useHomeDaily } from './homeDaily';

const POOL_SIZE = 10;
const PREFETCH_AHEAD = 2;
const REFILL_BELOW = 4;

export interface StartSessionOptions {
  mode: Mode;
  category?: CategoryFilter;
  sessionId?: string;
  /** Pre-supplied rounds (duel/room snapshot with tokens; onboarding). */
  rounds?: Round[];
  /** Custom submit; return null to wait for `revealExternal`. Defaults to submit_guess. */
  onGuess?: (round: Round, guess: number, timeMs: number) => Promise<GuessResult | null>;
  /** Seconds per round (duel/room). */
  timer?: number;
  waitForOthers?: boolean;
  totalRounds?: number | null;
  contextId?: string;
  /** Onboarding: rounds are served from a bundle, scored locally. */
  localScoring?: boolean;
  /** Resume state (daily). */
  priorOutcomes?: Outcome[];
}

export interface DailyMeta { day: string; number: number; alreadyPlayed: boolean; shareText?: string }

interface SessionStore extends SessionState {
  /** Daily set metadata once loaded. */
  daily: DailyMeta | null;
  /** Result of submit_daily (or a local total for anonymous/offline). */
  dailySubmitted: { total: number; grid: string; shareText: string | null; synced: boolean } | null;
  /** Hint tokens held (earned in free play: one per HINT_TOKEN_EVERY_HITS hits). */
  hintTokens: number;
  /** Free play: the session that just ended set a new category record (+100 XP). */
  newRecord: boolean;
  offline: boolean;
  dispatch: (a: Action) => void;
}

let opts: StartSessionOptions | null = null;
let stagedTimer: ReturnType<typeof setTimeout> | null = null;
let deadlineTimer: ReturnType<typeof setTimeout> | null = null;
let loadingTimer: ReturnType<typeof setTimeout> | null = null;
let guessStartedAt = 0;
let loading = false;
let replacing = false;
let generation = 0;
/**
 * auth.uid() the current pool's tokens were issued to. Round tokens embed the
 * user id (submit_guess raises bad_token otherwise), so when the auth user
 * changes mid-session (Apple/Google link or restore, sign-out) the unplayed
 * rounds are re-fetched transparently — see onAuthUserChanged().
 */
let roundsUid: string | null = null;

const currentUid = (): string | null => useAuth.getState().session?.user.id ?? null;
/** Server-scored rounds fetched by this store (solo/daily); social (onGuess) and bundled (localScoring) pools are never re-issued here. */
const ownsTokens = () => Boolean(opts) && !opts?.localScoring && !opts?.onGuess;

export const useSession = create<SessionStore>((set, get) => ({
  ...initialState,
  daily: null,
  dailySubmitted: null,
  hintTokens: 0,
  newRecord: false,
  offline: false,
  dispatch: (a) => {
    const prev = get();
    const next = reduce(prev, a);
    if (next === prev) return;
    if (__DEV__ && next.phase !== prev.phase) {
      // docs/02 §1.1: every state change logs round_state in dev builds only.
      // eslint-disable-next-line no-console
      console.log('[round_state]', prev.phase, '→', next.phase, 'round', next.roundNo);
    }
    set(next);
    afterTransition(prev.phase, next).catch((e) => onSideEffectError(e, next.phase));
  },
}));

const dispatch = (a: Action) => useSession.getState().dispatch(a);

// ─── photo helpers ────────────────────────────────────────────────────────────

/** `…/xyz.800.jpg` → `…/xyz.t.jpg` for the thumbnail strip. */
export const thumbUrl = (url: string) => url.replace(/\.800\.jpg$/i, '.t.jpg');

async function prefetchRound(r: Round | undefined): Promise<boolean> {
  if (!r?.photo_urls?.length) return true;
  try { return Boolean(await Image.prefetch(r.photo_urls[0], 'memory-disk')); } catch { return false; }
}

/** A side effect threw. During LOADING/STAGED that would otherwise hang the screen. */
function onSideEffectError(e: unknown, phase: Phase) {
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.warn('[session] side effect failed in', phase, e);
  }
  const st = useSession.getState();
  if (st.phase === 'LOADING') dispatch({ type: 'LOAD_FAILED', error: e instanceof RpcError ? e.code : 'network' });
  else if (st.phase === 'STAGED') dispatch({ type: 'PHOTO_READY' });
}

// ─── transitions with side effects ───────────────────────────────────────────

async function afterTransition(prevPhase: Phase, s: SessionState) {
  const gen = generation;
  const cfg = s.config;
  if (!cfg) return;

  // Note: `prevPhase` is very often already LOADING here (initialState, the
  // reset in startSession, stage() with an empty queue), so the trigger must
  // not depend on a phase *change*. ensurePool() dedupes concurrent calls.
  if (s.phase === 'LOADING') {
    void ensurePool();
    armLoadingWatchdog(gen);
  } else if (loadingTimer) {
    clearTimeout(loadingTimer);
    loadingTimer = null;
  }

  if (s.phase === 'STAGED' && prevPhase !== 'STAGED') {
    if (stagedTimer) clearTimeout(stagedTimer);
    const r = currentRound(s);
    // 2 s timeout: show a placeholder and continue anyway. Armed FIRST so that
    // nothing below (analytics, prefetch, pool refill) can keep us in STAGED.
    stagedTimer = setTimeout(() => { if (gen === generation) dispatch({ type: 'PHOTO_READY' }); }, STAGED_TIMEOUT_MS);
    try { track('round_start', { mode: cfg.mode, category: r?.category, listing_id: r?.id, round_no: s.roundNo }); } catch { /* analytics never blocks play */ }
    prefetchRound(r).then(() => { if (gen === generation) dispatch({ type: 'PHOTO_READY' }); }, () => { /* handled by timeout */ });
    // Prefetch n+1, n+2 and refill the pool.
    for (const next of s.rounds.slice(1, 1 + PREFETCH_AHEAD)) void prefetchRound(next);
    void ensurePool();
  }

  if (s.phase === 'GUESSING' && prevPhase !== 'GUESSING') {
    if (stagedTimer) { clearTimeout(stagedTimer); stagedTimer = null; }
    guessStartedAt = Date.now();
    if (cfg.timerSec) {
      const at = s.deadlineAt ?? Date.now() + cfg.timerSec * 1000;
      if (!s.deadlineAt) dispatch({ type: 'SET_DEADLINE', at });
      if (deadlineTimer) clearTimeout(deadlineTimer);
      deadlineTimer = setTimeout(() => {
        if (gen === generation) dispatch({ type: 'DEADLINE', timeMs: Date.now() - guessStartedAt });
      }, Math.max(0, at - Date.now()));
    }
  }

  if (s.phase === 'SUBMITTING' && prevPhase !== 'SUBMITTING') {
    if (deadlineTimer) { clearTimeout(deadlineTimer); deadlineTimer = null; }
    void doSubmit(s, gen);
  }

  if (s.phase === 'REVEALED' && prevPhase === 'REVEALING') {
    const o = s.outcomes[s.outcomes.length - 1];
    if (o) void afterOutcome(cfg, s, o);
  }

  if (s.phase === 'SUMMARY' && prevPhase !== 'SUMMARY') {
    void onSummary(cfg, s);
  }
}

/**
 * LOADING must never sit on the skeleton forever (e.g. a pre-supplied pool ran
 * dry, a request that never settles): surface ERROR with Retry / Close instead.
 * A pool that arrives afterwards still recovers the session (ROUNDS_LOADED in
 * ERROR/prevPhase LOADING re-stages).
 */
function armLoadingWatchdog(gen: number) {
  if (loadingTimer) clearTimeout(loadingTimer);
  loadingTimer = setTimeout(() => {
    loadingTimer = null;
    if (gen !== generation || useSession.getState().phase !== 'LOADING') return;
    loading = false;
    replacing = false;
    dispatch({ type: 'LOAD_FAILED', error: 'timeout' });
  }, LOADING_TIMEOUT_MS);
}

async function ensurePool() {
  const s = useSession.getState();
  const cfg = s.config;
  if (!cfg || loading || replacing || opts?.localScoring || opts?.onGuess) return;
  if (cfg.mode !== 'solo') return;
  // A pre-supplied pool is not topped up proactively, but an exhausted queue is
  // recovered from the server rather than hanging in LOADING.
  if (opts?.rounds && s.phase !== 'LOADING') return;
  if (s.rounds.length >= REFILL_BELOW && s.phase !== 'LOADING') return;
  loading = true;
  const gen = generation;
  const uid = currentUid();
  try {
    const rounds = isConfigured ? await getRounds(cfg.category, null, POOL_SIZE) : [];
    if (gen !== generation) return;
    if (uid !== currentUid()) {
      // The auth user changed while the request was in flight: these tokens
      // belong to the previous user. Drop them and fetch again as the new one.
      loading = false;
      void replacePool('auth_change');
      return;
    }
    roundsUid = uid;
    dispatch({ type: 'ROUNDS_LOADED', rounds });
    useSession.setState({ offline: false });
  } catch (e) {
    if (gen !== generation) return;
    const code = e instanceof RpcError ? e.code : 'network';
    useSession.setState({ offline: code === 'network' });
    dispatch({ type: 'LOAD_FAILED', error: code });
  } finally {
    if (gen === generation) loading = false;
  }
}

/**
 * Re-issue every unplayed round (new tokens) while keeping score / roundNo.
 * Reasons: the auth user changed (tokens are bound to auth.uid()), or
 * submit_guess said bad_token / token_expired (the whole batch is stale).
 * Solo: a fresh get_rounds pool. Daily: get_daily again, and the rounds without an
 * outcome get their re-tokenised twins (after midnight: today's set from the start).
 */
async function replacePool(reason: 'auth_change' | 'bad_token' | 'token_expired'): Promise<void> {
  const s = useSession.getState();
  const cfg = s.config;
  if (!cfg || replacing || !ownsTokens() || s.phase === 'SUMMARY' || !isConfigured) return;
  if (cfg.mode !== 'solo' && cfg.mode !== 'daily') return;
  replacing = true;
  const gen = generation;
  const uid = currentUid();
  try {
    track('rounds_reissued', { mode: cfg.mode, reason, round_no: s.roundNo });
    if (cfg.mode === 'daily') {
      const set = await getDaily();
      if (gen !== generation) return;
      const meta: DailyMeta = { day: set.day, number: set.number, alreadyPlayed: set.already_played };
      const prevDay = useSession.getState().daily?.day;
      useSession.setState({ daily: meta });
      if (prevDay && prevDay !== set.day && !set.already_played) {
        // Midnight passed mid-set: yesterday's set is closed. Start today's from round 1
        // instead of mixing yesterday's rounds into today's result.
        roundsUid = uid;
        dispatch({ type: 'START', config: cfg, rounds: set.rounds });
        useSession.setState({ offline: false });
        return;
      }
      if (set.already_played && set.result) {
        // The (restored) account already played today: show its result.
        useSession.setState({ dailySubmitted: { total: set.result.total, grid: set.result.grid, shareText: null, synced: true } });
        dispatch({ type: 'END' });
        return;
      }
      roundsUid = uid;
      // The whole set: ROUNDS_REPLACED drops the rounds that already have an outcome. (A round
      // discarded for its stale token must come back, or the set could never reach 5 of 5.)
      dispatch({ type: 'ROUNDS_REPLACED', rounds: set.rounds });
    } else {
      // Re-issue the unplayed rounds with fresh tokens.
      const rounds = await getRounds(cfg.category, null, POOL_SIZE);
      if (gen !== generation) return;
      roundsUid = uid;
      dispatch({ type: 'ROUNDS_REPLACED', rounds });
    }
    useSession.setState({ offline: false });
  } catch (e) {
    if (gen !== generation) return;
    const code = e instanceof RpcError ? e.code : 'network';
    useSession.setState({ offline: code === 'network' });
    // Only fatal while nothing is on screen; otherwise the next submit surfaces it.
    dispatch({ type: 'LOAD_FAILED', error: code });
  } finally {
    if (gen === generation) replacing = false;
  }
}

/**
 * Called (via the useAuth subscription below) whenever auth.uid() changes:
 * Apple/Google link or restore, sign-out → fresh anonymous account. Never
 * resets the session or navigates; it re-issues stale tokens and re-reads
 * the per-user local state (hint tokens — src/game/storage keys are scoped by
 * uid) so the new account never sees the previous one's values.
 */
function onAuthUserChanged(uid: string | null) {
  if (!uid) return;
  void reloadUserState();
  if (!roundsUid || roundsUid === uid) return;
  if (!ownsTokens() || useSession.getState().phase === 'SUMMARY') return;
  void replacePool('auth_change');
}

/** Re-read the per-user values the store mirrors (after an auth user change). */
async function reloadUserState(): Promise<void> {
  const gen = generation;
  const hintTokens = await getHintTokens().catch(() => 0);
  if (gen !== generation) return;
  useSession.setState({ hintTokens });
}

let knownUid: string | null = null;
if (typeof useAuth.subscribe === 'function') {
  useAuth.subscribe((st) => {
    const uid = st.session?.user.id ?? null;
    if (uid === knownUid) return;
    knownUid = uid;
    onAuthUserChanged(uid);
  });
}

async function doSubmit(s: SessionState, gen: number) {
  const round = currentRound(s);
  const cfg = s.config!;
  if (!round) return;
  const guess = s.pendingGuess ?? 0;
  const timeMs = s.pendingTimeMs;

  // Timed modes: 0 = no guess. Still tell the server when we can (score 0).
  try {
    let result: GuessResult | null;
    if (opts?.localScoring) {
      const price = (round as Round & { price_eur?: number }).price_eur ?? 0;
      result = { price_eur: price, score: localScore(guess, price), guess_eur: guess, source_url: round.source_url };
    } else if (opts?.onGuess) {
      result = await opts.onGuess(round, guess, timeMs);
    } else if (guess < 1) {
      result = null;
    } else {
      result = await submitGuess(round.token, guess, timeMs);
    }
    if (gen !== generation) return;
    if (result) {
      dispatch({ type: 'SUBMIT_OK', price: result.price_eur, score: result.score, guess: result.guess_eur, sourceUrl: result.source_url });
    } else if (cfg.waitForOthers) {
      // Own guess accepted (or nothing to send); wait for close_round.
      useSession.setState({ phase: 'WAITING_OTHERS' });
    }
  } catch (e) {
    if (gen !== generation) return;
    const code = e instanceof RpcError ? e.code : 'network';
    if (code === 'token_expired' || code === 'bad_token') {
      // Discard the round and re-issue the rest (docs/02 §8). Through dispatch
      // so the STAGED → GUESSING side effects run (a raw setState left the
      // next round staged with a dead keypad forever).
      track('round_token_expired', { listing_id: round.id, code });
      dispatch({ type: 'DISCARD_ROUND' });
      void replacePool(code);
      return;
    }
    if (code === 'already_answered' || code === 'round_closed') {
      if (cfg.waitForOthers) { useSession.setState({ phase: 'WAITING_OTHERS' }); return; }
    }
    if (code === 'already_answered' && cfg.mode === 'daily') {
      // The server already has this guess (its answer got lost, or the round was played before
      // a reinstall). It accepts one per listing, so a retry can never succeed: move on, and
      // finish the set when this was the last one (submit_daily returns the full result).
      track('daily_round_already_answered', { listing_id: round.id, round_no: s.roundNo });
      dispatch({ type: 'DISCARD_ROUND', answered: true });
      return;
    }
    if (code === 'already_answered' && cfg.mode === 'solo') {
      // Same lost answer in free play: the token is used up, a retry can never succeed.
      // Another listing takes this round's place.
      dispatch({ type: 'DISCARD_ROUND' });
      return;
    }
    dispatch({ type: 'SUBMIT_FAILED', error: code });
    const st = useSession.getState();
    if (st.phase === 'SUBMITTING') {
      // Retry with backoff while still under MAX_SUBMIT_RETRIES.
      setTimeout(() => { if (gen === generation && useSession.getState().phase === 'SUBMITTING') void doSubmit(useSession.getState(), gen); }, 600 * st.submitRetries);
    }
  }
}

async function afterOutcome(cfg: SessionConfig, s: SessionState, o: Outcome) {
  track('round_submit', {
    mode: cfg.mode, guess: o.guess, price: o.price, score: o.score, err_pct: Math.round(o.err * 100),
    seconds_spent: Math.round(o.timeMs / 1000), hints: o.hints, round_no: o.roundNo,
  });
  if (o.err === 0 && o.guess > 0) track('perfect_guess', { listing_id: o.round.id });

  // Hint tokens are earned in free play only (v0.4.9; was streak mode): one per
  // HINT_TOKEN_EVERY_HITS hits (±15 %) within the session, capped at MAX_HINT_TOKENS.
  if (cfg.mode === 'solo' && !opts?.localScoring && isHit(o.guess, o.price)) {
    const hits = s.outcomes.filter((x) => isHit(x.guess, x.price)).length;
    if (hits > 0 && hits % HINT_TOKEN_EVERY_HITS === 0) {
      const tokens = Math.min(MAX_HINT_TOKENS, (await getHintTokens()) + 1);
      await setHintTokens(tokens);
      useSession.setState({ hintTokens: tokens });
      track('hint_token_earned', { hits, tokens });
    }
  }

  if (cfg.mode === 'daily') {
    const d = useSession.getState().daily;
    if (d) await setDailyProgress({ day: d.day, number: d.number, outcomes: s.outcomes.map(toStored) });
    // The last guess is in: put the result on the board now. A player who leaves the app on
    // the last reveal never reaches SUMMARY (submit_daily is idempotent, onSummary repeats it).
    if (s.rounds.length <= 1 && useAuth.getState().hasUsername && isConfigured) {
      submitDaily().catch(() => undefined);
    }
  }
}

export function toStored(o: Outcome): StoredOutcome {
  const photos = o.round.photo_urls ?? [];
  return {
    round_no: o.roundNo, listing_id: o.round.id, guess: o.guess, price: o.price, score: o.score, err: o.err,
    cell: o.cell, hints: o.hints, location: o.round.location, title_hint: o.round.title_hint,
    thumb: photos[0] ? thumbUrl(photos[0]) : null, source_url: o.sourceUrl,
    // For the daily result review (same header / photos / chips as free play).
    category: o.round.category, attributes: o.round.attributes ?? {}, photo_urls: photos,
  };
}

/**
 * Add the session's XP, surface any level-ups, bump the album counters and
 * unlock any newly-earned stickers — pushing all of it to the reward overlay.
 * Local-first (per-user storage), consistent with xp / records / hint tokens;
 * account sync of this progress is a later step.
 */
async function awardProgress(cfg: SessionConfig, s: SessionState, deltaXp: number, dailyRun: number) {
  const outcomes = s.outcomes;
  const cells = outcomes.map((o) => o.cell);
  const events: RewardEvent[] = [];

  // XP + level-ups
  const before = await getXp();
  const after = deltaXp > 0 ? await addXp(deltaXp) : before;
  const lvBefore = levelFromXp(before).level;
  const lvAfter = levelFromXp(after).level;
  for (let L = lvBefore + 1; L <= lvAfter; L++) events.push({ kind: 'level', level: L, title: titleForLevel(L) });

  // album counters
  const within10 = (cat: string) => outcomes.filter((o) => o.guess > 0 && o.err <= 0.10 && o.round.category === cat).length;
  const stats = await updateStickerStats({
    roundsPlayed: outcomes.length,
    flatsIn10: within10('flats'), carsIn10: within10('cars'), housesIn10: within10('houses'),
    comebacks: comebacksIn(cells),
  });

  const isDaily = cfg.mode === 'daily';
  const ctx: StickerEvalCtx = {
    stats, level: lvAfter, mode: isDaily ? 'daily' : 'solo',
    totalRounds: cfg.totalRounds ?? null, sessionTotal: totalScore(s), dailyRun,
    maxGreenRun: maxGreenRun(cells),
    hadBullseye: outcomes.some((o) => o.guess > 0 && o.err === 0),
    hadTopShelf: outcomes.some((o) => o.price > 500_000 && o.err <= 0.10),
    hadBargain: outcomes.some((o) => o.price > 0 && o.price < 500 && o.err <= 0.10),
    hintsThisSession: outcomes.reduce((a, o) => a + o.hints.length, 0),
    isDaily, finishHour: isDaily ? new Date().getHours() : null, friendsCount: 0,
  };
  const owned = await getStickers();
  const fresh = earnedStickers(ctx).filter((id) => !owned[id]);
  if (fresh.length) { await addStickers(fresh); for (const id of fresh) events.push({ kind: 'sticker', id }); }

  if (events.length) pushRewards(events);
}

/** Settles when no daily is being finished (submit_daily can take long on a weak connection). */
let finishingDaily: Promise<unknown> = Promise.resolve();

async function onSummary(cfg: SessionConfig, s: SessionState) {
  if (cfg.mode !== 'daily') return finishSession(cfg, s);
  const run = finishSession(cfg, s);
  finishingDaily = Promise.allSettled([finishingDaily, run]);
  await run;
}

async function finishSession(cfg: SessionConfig, s: SessionState) {
  const total = totalScore(s);
  // XP: every round earns, daily finishing adds a flat bonus. Lifetime XP drives
  // the home HUD level ring (the earning layer; summary/receipt show session XP).
  const earnedXp = s.outcomes.reduce((a, o) => a + xpForRound(o.score, o.combo ?? 1), 0);
  if (cfg.mode === 'solo') {
    track('session_complete', { mode: cfg.mode, category: cfg.category, total, rounds: s.outcomes.length, skips: s.skipsUsed, hints: s.outcomes.reduce((a, o) => a + o.hints.length, 0) });
    // v0.4.9: the stall / Profile "rekords" is the best free-play total per category
    // (out of 10 000); a new record earns +100 XP (replaces "new best streak").
    let bonus = 0;
    if (!opts?.localScoring && s.outcomes.length > 0) {
      const rec = await recordSoloBest(cfg.category, total);
      if (rec.isRecord) {
        bonus = XP_BONUS.newFreePlayRecord;
        useSession.setState({ newRecord: true });
        track('free_play_record', { category: cfg.category, total, previous: rec.previous });
      }
    }
    await awardProgress(cfg, s, earnedXp + bonus, 0);
  }
  if (cfg.mode === 'daily') {
    const d = useSession.getState().daily;
    const grid = s.outcomes.map((o) => o.cell).join('');
    const today = d?.day ?? rigaDay();
    const yesterday = new Date(`${today}T12:00:00Z`); yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    if (useSession.getState().dailySubmitted) {
      // Already played (loadDaily / replacePool ended the session with the
      // server's result): nothing was finished here, so there is nothing to
      // submit, and the stored result for today (with its outcomes) must not
      // be overwritten by this session's empty / partial outcome list.
      await bumpDailyStreak(today, yesterday.toISOString().slice(0, 10));
      return;
    }
    const local = { day: today, number: d?.number ?? 0, outcomes: s.outcomes.map(toStored) };
    // Stored FIRST, before the streak bump and the network submit: the play
    // screen opens /daily/result as soon as the phase is SUMMARY, and the local
    // record must not keep holding a previous day's result while submit_daily
    // is in flight (0.2.0: yesterday's total flashed on the result screen). It
    // also survives the app being killed mid-submit, marked unsynced.
    await setDailyLocalResult({ ...local, total, grid, synced: false });
    // Home plays its A → B card transition once, the next time it shows this day as done.
    useHomeDaily.getState().markFinished(today);
    const streakDays = await bumpDailyStreak(today, yesterday.toISOString().slice(0, 10));
    let submitted = { total, grid, shareText: null as string | null, synced: false };
    try {
      // submit_daily needs a chosen username (the board shows it); otherwise keep the local result
      if (useAuth.getState().hasUsername && isConfigured) {
        const r = await submitDaily();
        submitted = { total: r.total, grid: r.grid, shareText: r.share_text, synced: true };
      }
    } catch { /* keep local result, marked unsynced */ }
    if (submitted.synced) await setDailyLocalResult({ ...local, total: submitted.total, grid: submitted.grid, synced: true });
    await setDailyProgress(null);
    if (s.outcomes.length > 0) await awardProgress(cfg, s, earnedXp + XP_BONUS.dailyFinish, streakDays);
    useSession.setState({ dailySubmitted: submitted });
    track('daily_complete', { daily_no: d?.number, total: submitted.total, grid: submitted.grid, streak_days: streakDays });
  }
}

// ─── public actions ───────────────────────────────────────────────────────────

function cancelTimers() {
  if (stagedTimer) clearTimeout(stagedTimer);
  if (deadlineTimer) clearTimeout(deadlineTimer);
  if (loadingTimer) clearTimeout(loadingTimer);
  stagedTimer = deadlineTimer = loadingTimer = null;
}

async function startSession(o: StartSessionOptions) {
  generation += 1;
  const gen = generation;
  cancelTimers();
  loading = false;
  replacing = false;
  opts = o;
  // Pre-supplied server rounds (duel/room snapshots) were issued to the current user.
  roundsUid = o.rounds && !o.localScoring ? currentUid() : null;
  const category = o.category ?? 'all';
  const sessionId = o.sessionId ?? (o.mode === 'daily' ? 'daily' : [o.mode, category].join(':'));
  const totalRounds = o.totalRounds !== undefined ? o.totalRounds
    : o.mode === 'daily' ? DAILY_ROUNDS
    : o.mode === 'solo' ? SOLO_ROUNDS
    : o.rounds?.length ?? 5;
  const config: SessionConfig = {
    sessionId, mode: o.mode, category, totalRounds, timerSec: o.timer, waitForOthers: o.waitForOthers,
    allowSkip: o.mode === 'solo' && !o.localScoring, allowHints: hintsAllowed(o.mode) && !o.localScoring, contextId: o.contextId,
  };
  const hintTokens = await getHintTokens().catch(() => 0);
  if (generation !== gen) return; // superseded while awaiting storage
  useSession.setState({ ...initialState, daily: null, dailySubmitted: null, offline: false, hintTokens, newRecord: false });

  if (o.mode === 'daily') {
    dispatch({ type: 'START', config });
    await loadDaily(gen, config);
    return;
  }
  if (generation !== gen) return; // superseded while awaiting getHintTokens
  dispatch({ type: 'START', config, rounds: o.rounds, outcomes: o.priorOutcomes });
  // START without pre-supplied rounds leaves us in LOADING. The phase did not
  // *change* (the store was already LOADING after the reset above), so the
  // transition hook alone cannot be relied on: fetch the first pool here.
  if (useSession.getState().phase === 'LOADING') void ensurePool();
}

async function loadDaily(gen: number, config: SessionConfig) {
  const uid = currentUid();
  try {
    const set = await getDaily();
    if (gen !== generation) return;
    roundsUid = uid;
    const meta: DailyMeta = { day: set.day, number: set.number, alreadyPlayed: set.already_played };
    useSession.setState({ daily: meta });
    const progress = await getDailyProgress();
    if (gen !== generation) return;
    // All rounds guessed but the app was left before the summary: finish it now (streak, XP,
    // local result), even when the board already has the row.
    const unfinished = progress?.day === set.day && progress.outcomes.length >= DAILY_ROUNDS;
    if (set.already_played && set.result && !unfinished) {
      useSession.setState({ dailySubmitted: { total: set.result.total, grid: set.result.grid, shareText: null, synced: true } });
      dispatch({ type: 'END' });
      return;
    }
    // Resume: drop rounds already completed today.
    const prior: Outcome[] = progress?.day === set.day
      ? progress.outcomes.map((so) => ({
        roundNo: so.round_no, guess: so.guess, price: so.price, score: so.score, rawScore: so.score, err: so.err,
        cell: so.cell as Outcome['cell'], hints: so.hints, timeMs: 0, sourceUrl: so.source_url,
        round: set.rounds.find((r) => r.id === so.listing_id) ?? {
          ...set.rounds[0], id: so.listing_id, location: so.location, title_hint: so.title_hint,
          ...(so.category ? { category: so.category, attributes: so.attributes ?? {} } : {}),
          ...(so.photo_urls ? { photo_urls: so.photo_urls } : {}),
        },
      }))
      : [];
    const doneIds = new Set(prior.map((p) => p.round.id));
    const remaining = set.rounds.filter((r) => !doneIds.has(r.id));
    if (remaining.length === 0 && prior.length > 0) {
      dispatch({ type: 'START', config, rounds: [], outcomes: prior });
      dispatch({ type: 'END' });
      return;
    }
    dispatch({ type: 'START', config, rounds: remaining, outcomes: prior });
    track('daily_start', { daily_no: set.number, resume: prior.length > 0 });
  } catch (e) {
    if (gen !== generation) return;
    const code = e instanceof RpcError ? e.code : 'network';
    useSession.setState({ offline: code === 'network' });
    dispatch({ type: 'LOAD_FAILED', error: code });
  }
}

/**
 * Home, on focus: complete what a daily finished today still owes.
 *  - all rounds guessed but the summary never ran (app killed on the last reveal) → run it;
 *  - the result was stored locally but submit_daily failed (offline) → send it again.
 * Returns true when something changed.
 */
function settleDaily(): Promise<boolean> {
  const run = settling.then(settleOnce);
  settling = run.catch(() => undefined);
  return run;
}
/** One at a time: two at once would both see the unfinished set and finish it twice. */
let settling: Promise<unknown> = Promise.resolve();

async function settleOnce(): Promise<boolean> {
  if (!isConfigured) return false;
  // Let a running onSummary end first, also when free play has replaced the session meanwhile:
  // the stored progress is cleared only at its end, and running it twice would pay the XP twice.
  await finishingDaily;
  const today = rigaDay();
  const progress = await getDailyProgress();
  if (progress?.day === today && progress.outcomes.length >= DAILY_ROUNDS) {
    await startSession({ mode: 'daily' });
    return true;
  }
  const local = await getDailyLocalResult();
  if (local?.day !== today || local.synced || !useAuth.getState().hasUsername) return false;
  try {
    const r = await submitDaily();
    await setDailyLocalResult({ ...local, total: r.total, grid: r.grid, synced: true });
    return true;
  } catch { return false; }
}

export const sessionActions = {
  startSession,
  settleDaily,
  /**
   * E-03: start a session and resolve once its first round is ready to play (phase
   * GUESSING with the photo prefetched), or after `capMs` at most. Lets a caller
   * navigate into a complete round instead of flashing a loading skeleton. On the
   * cap it resolves anyway and the round screen shows its on-theme loading state.
   */
  async prepareAndWait(o: StartSessionOptions, capMs = 1500): Promise<void> {
    await startSession(o);
    const ready = (st: SessionState) => st.rounds.length > 0 && st.phase === 'GUESSING';
    if (ready(useSession.getState())) return;
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => { if (done) return; done = true; unsub(); clearTimeout(cap); resolve(); };
      const cap = setTimeout(finish, capMs);
      const unsub = useSession.subscribe((st) => { if (ready(st)) finish(); });
    });
  },
  /** Called by the round screen when the player taps "Uzmini!". */
  submit(guess: number) {
    dispatch({ type: 'SUBMIT', guess, timeMs: Date.now() - guessStartedAt });
  },
  next() { dispatch({ type: 'NEXT' }); },
  skip() {
    const s = useSession.getState();
    track('round_skip', { listing_id: currentRound(s)?.id });
    dispatch({ type: 'SKIP' });
  },
  revealDone() { dispatch({ type: 'REVEAL_DONE' }); },
  /**
   * The carousel found every photo of the current round dead (SS removed the
   * ad's photos; i.ss.com serves a 1×1 GIF). Solo/practice: drop the round
   * like a bad token — no skip consumed, no score — and the STAGED side
   * effects refill the pool. Fixed sets (daily/duel/room) keep the round: the
   * carousel shows the placeholder card instead.
   */
  photosUnavailable() {
    const s = useSession.getState();
    const cfg = s.config;
    if (!cfg) return;
    const r = currentRound(s);
    track('round_photos_unavailable', { listing_id: r?.id, mode: cfg.mode });
    if (cfg.mode !== 'solo') return;
    if (s.phase !== 'STAGED' && s.phase !== 'GUESSING') return;
    // A bundled / pre-supplied pool (practice) cannot be refilled: keep the
    // last round with its placeholder rather than falling into LOADING → timeout.
    if (s.rounds.length <= 1 && !ownsTokens()) return;
    dispatch({ type: 'DISCARD_ROUND' });
  },
  retry() {
    const s = useSession.getState();
    if (s.prevPhase === 'LOADING') { dispatch({ type: 'RETRY' }); if (s.config?.mode === 'daily') void loadDaily(generation, s.config); else void ensurePool(); return; }
    dispatch({ type: 'RETRY' });
  },
  /**
   * "Retry" from the round screen for *any* stuck state, not just ERROR:
   * LOADING without a request in flight, STAGED that never got PHOTO_READY,
   * a reveal without an outcome. Never leaves the screen blank.
   */
  recover() {
    const s = useSession.getState();
    switch (s.phase) {
      case 'ERROR': sessionActions.retry(); return;
      case 'LOADING': if (s.config?.mode === 'daily' && s.config) void loadDaily(generation, s.config); else void ensurePool(); return;
      case 'STAGED': dispatch({ type: 'PHOTO_READY' }); return;
      case 'REVEALING': case 'REVEALED': if (!s.lastOutcome) dispatch({ type: 'DISCARD_ROUND' }); return;
      default: return;
    }
  },
  end() { dispatch({ type: 'END' }); },
  reset() { generation += 1; cancelTimers(); opts = null; loading = false; replacing = false; roundsUid = null; useSession.setState({ ...initialState, daily: null, dailySubmitted: null, newRecord: false }); },
  /** Test/diagnostic hook: which auth user the current pool's tokens belong to. */
  poolOwner: () => roundsUid,
  useHint(hint: HintType) {
    dispatch({ type: 'USE_HINT', hint });
    track('round_hint_use', { type: hint });
  },
  async spendHintToken(): Promise<boolean> {
    const n = await getHintTokens();
    if (n <= 0) return false;
    await setHintTokens(n - 1);
    useSession.setState({ hintTokens: n - 1 });
    return true;
  },

  // ── social integration ────────────────────────────────────────────────────
  /** Append rounds (duel/room snapshots, later batches). */
  injectRounds(rounds: Round[]) { dispatch({ type: 'ROUNDS_LOADED', rounds }); },
  /**
   * Reveal a round with results written by `private.close_round`.
   * `results` is `RoundResults[roundNo]` (user_id → {guess, score, price}) or a
   * flat `{ price, score?, others? }` object.
   */
  revealExternal(roundNo: number, results: RoundResults[string] | { price: number; score?: number; others?: Outcome['others'] }, myUserId?: string) {
    const s = useSession.getState();
    if (s.roundNo !== roundNo) return;
    if ('price' in results && typeof results.price === 'number' && !('guess' in results)) {
      const r = results as { price: number; score?: number; others?: Outcome['others'] };
      dispatch({ type: 'EXTERNAL_REVEAL', price: r.price, score: r.score, others: r.others });
      return;
    }
    const rows = results as RoundResults[string];
    const mine = myUserId ? rows[myUserId] : undefined;
    const price = mine?.price ?? Object.values(rows).find((v) => v.price != null)?.price;
    if (price == null) return;
    const others: Outcome['others'] = {};
    for (const [uid, v] of Object.entries(rows)) if (uid !== myUserId) others[uid] = { guess: v.guess, score: v.score };
    dispatch({ type: 'EXTERNAL_REVEAL', price, score: mine?.score ?? localScore(s.pendingGuess ?? 0, price), others });
  },
  /** Server-side deadline for the current round (duel/room `round_deadline`). */
  setDeadline(iso: string | null) { dispatch({ type: 'SET_DEADLINE', at: iso ? new Date(iso).getTime() : null }); },
  /** Directly set phase (social side may need WAITING_OTHERS → e.g. reconnect). */
  forcePhase(phase: Phase) { useSession.setState({ phase }); },
};

// ─── selectors ────────────────────────────────────────────────────────────────
export const selectCurrentRound = (s: SessionStore) => s.rounds[0];
export const selectTotal = (s: SessionStore) => totalScore(s);
export const selectGrid = (s: SessionStore) => s.outcomes.map((o) => o.cell).join('');
export { gridCell };
