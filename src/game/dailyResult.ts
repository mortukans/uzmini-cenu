/**
 * What the daily result screen (app/daily/result.tsx) shows. Pure, no I/O.
 *
 * Rule: everything on the screen belongs to ONE daily. TestFlight 0.2.0 showed
 * a previous day's total and listings for ~250 ms right after finishing
 * today's set, because the local record (AsyncStorage) still held the older
 * result while today's was being submitted and written, and the screen
 * rendered it without checking which daily it belonged to.
 *
 * Sources, in order of preference:
 *  1. the in-memory session, when it is a finished daily (it has the whole
 *     rounds, so the review rows look like free play);
 *  2. the server's result for today (`get_daily`), with the local record's
 *     outcomes when that record is for the same day;
 *  3. the local record alone, only when its day matches the daily shown.
 * Nothing matching → `null`: the screen renders a neutral loading state,
 * never another day's numbers.
 */
import type { DailyResultRow, Mode } from '../api/types';
import type { ReviewItem } from '../ui/components/ListingReviewSheet';
import type { Outcome, Phase } from './machine';
import { reviewItemForOutcome, reviewItemForStored, type ReviewT } from './review';
import type { DailyLocalResult, StoredOutcome } from './storage';

/** A server receipt row (get_daily, E-04) → the StoredOutcome the receipt renders. */
export const rowToStored = (r: DailyResultRow): StoredOutcome => ({
  round_no: r.round_no,
  listing_id: r.listing_id,
  guess: r.guess,
  price: r.price,
  score: r.score,
  err: r.err,
  cell: r.cell,
  hints: [],
  location: r.location ?? null,
  title_hint: r.title_hint ?? null,
  thumb: r.photo_urls?.[0] ?? null,
  source_url: r.source_url,
  category: r.category ?? undefined,
  attributes: r.attributes,
  photo_urls: r.photo_urls,
});

/** The slice of the session store the result screen reads. */
export interface DailySessionSnapshot {
  mode: Mode | null;
  phase: Phase;
  daily: { day: string; number: number } | null;
  outcomes: Outcome[];
  submitted: { total: number; grid: string; shareText: string | null; synced: boolean } | null;
}

/** Today's set as `get_daily` reports it (cached query), if known. */
export interface DailyToday {
  day: string;
  number: number;
  result: { total: number; grid: string; rows?: DailyResultRow[] } | null;
}

export interface DailyResultView {
  source: 'session' | 'server' | 'local';
  day: string;
  number: number;
  total: number;
  grid: string;
  synced: boolean;
  /** submit_daily is still in flight: total/grid are the session's own, the rank is not known yet. */
  pending: boolean;
  /** Server share text (submit_daily); null → build it locally. */
  shareText: string | null;
  /** Whole outcomes of the in-memory session (preferred for the review rows). */
  outcomes: Outcome[];
  /** Stored outcomes of the SAME day, used when `outcomes` is empty. */
  stored: StoredOutcome[];
}

export interface DailyResultInput {
  /** null when the store holds no daily (or the caller knows it belongs to another user). */
  session: DailySessionSnapshot | null;
  local: DailyLocalResult | null;
  today: DailyToday | null;
  /** Europe/Riga day by the device clock: only used while neither a session nor `today` is known. */
  clockDay: string;
}

const localFor = (local: DailyLocalResult | null, day: string): DailyLocalResult | null => (local && local.day === day ? local : null);

function fromSession(session: DailySessionSnapshot | null, local: DailyLocalResult | null): DailyResultView | null {
  if (!session || session.mode !== 'daily' || session.phase !== 'SUMMARY' || !session.daily) return null;
  const { daily, outcomes, submitted } = session;
  if (!submitted && outcomes.length === 0) return null;
  return {
    source: 'session',
    day: daily.day,
    number: daily.number,
    total: submitted?.total ?? outcomes.reduce((a, o) => a + o.score, 0),
    grid: submitted?.grid ?? outcomes.map((o) => o.cell).join(''),
    synced: submitted?.synced ?? false,
    pending: !submitted,
    shareText: submitted?.shareText ?? null,
    outcomes,
    // "Already played" sessions carry the server total but no rounds: the rows come from the same day's local record.
    stored: outcomes.length ? [] : localFor(local, daily.day)?.outcomes ?? [],
  };
}

function fromLocal(local: DailyLocalResult, number: number): DailyResultView {
  return {
    source: 'local', day: local.day, number: local.number || number, total: local.total, grid: local.grid,
    synced: local.synced, pending: false, shareText: null, outcomes: [], stored: local.outcomes,
  };
}

function fromToday(today: DailyToday, local: DailyLocalResult | null): DailyResultView | null {
  const mine = localFor(local, today.day);
  if (today.result) {
    // Prefer the same-day local outcomes (full fidelity); otherwise use the server
    // rows (E-04) so the receipt is not empty after a reinstall + sign-in, nor short
    // when a round was answered in another session (already_answered).
    const rows = (today.result.rows ?? []).map(rowToStored);
    const stored = mine && mine.outcomes.length >= rows.length ? mine.outcomes : rows;
    return {
      source: 'server', day: today.day, number: today.number, total: today.result.total, grid: today.result.grid,
      synced: true, pending: false, shareText: null, outcomes: [], stored,
    };
  }
  return mine ? fromLocal(mine, today.number) : null;
}

export function pickDailyResult({ session, local, today, clockDay }: DailyResultInput): DailyResultView | null {
  const s = fromSession(session, local);
  const t = today ? fromToday(today, local) : null;
  // Both known: the later day wins (a finished session kept in memory since
  // yesterday must not hide today's result, a stale `get_daily` cache must not
  // hide the set that was just played); the same day → the session.
  if (s && t) return s.day >= t.day ? s : t;
  if (s || t) return s ?? t;
  // `today` is known and has no result for this user: an older local record is not it.
  if (today) return null;
  const mine = localFor(local, clockDay);
  return mine ? fromLocal(mine, 0) : null;
}

/** Review items for a picked result: whole session rounds when available, else the stored ones. */
export function dailyReviewItems(view: DailyResultView | null, t: ReviewT): ReviewItem[] {
  if (!view) return [];
  return view.outcomes.length
    ? view.outcomes.map((o) => reviewItemForOutcome(o, t))
    : view.stored.map((o) => reviewItemForStored(o, t));
}
