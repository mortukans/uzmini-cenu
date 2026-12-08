/**
 * Scoring (docs/02-game-design.md §2). Mirrors public.score() in Postgres;
 * the server is authoritative, this is for previews, offline packs and tests.
 */
export const SCORE_K = 8;
export const MAX_ROUND_SCORE = 1000;

export function relativeError(guess: number, price: number): number {
  if (price <= 0) return 1;
  return Math.abs(guess - price) / price;
}

export function score(guess: number, price: number, k = SCORE_K): number {
  if (!Number.isFinite(guess) || guess <= 0 || price <= 0) return 0;
  return Math.round(MAX_ROUND_SCORE * Math.exp(-k * relativeError(guess, price)));
}

export type GridCell = '🟩' | '🟨' | '🟥';

/** Green within 10 %, yellow within 25 %, red otherwise. Mirrors public.grid_cell(). */
export function gridCell(guess: number, price: number): GridCell {
  const e = relativeError(guess, price);
  if (e <= 0.10) return '🟩';
  if (e <= 0.25) return '🟨';
  return '🟥';
}

/**
 * A "hit": within 15 %. Was the streak-mode survival margin; since streak mode
 * was removed (0.5.0) it only drives free-play hint-token earning (one token
 * per HINT_TOKEN_EVERY_HITS hits in a session).
 */
export const HIT_TOLERANCE = 0.15;
export const isHit = (guess: number, price: number) => guess > 0 && relativeError(guess, price) <= HIT_TOLERANCE;

/**
 * Reveal verdict (v0.4.8 C-1), explicit thresholds:
 *   1000 points (guess = price) → jackpot · ≤ 2 % → perfect · ≤ 10 % → good · ≤ 25 % → ok · else bad.
 * Jackpot is keyed on the score, not the error: a hint penalty on an exact
 * guess scores < 1000 and is "perfect", not a jackpot.
 */
export type Verdict = 'jackpot' | 'perfect' | 'good' | 'ok' | 'bad';
export function verdictFor(points: number, err: number): Verdict {
  if (points >= MAX_ROUND_SCORE) return 'jackpot';
  if (err <= 0.02) return 'perfect';
  if (err <= 0.10) return 'good';
  if (err <= 0.25) return 'ok';
  return 'bad';
}
/** Colour band of a verdict's score disc (jackpot has its own gold). */
export const verdictBand = (v: Verdict): 'good' | 'ok' | 'bad' => (v === 'ok' ? 'ok' : v === 'bad' ? 'bad' : 'good');

export function shareText(number: number, total: number, grid: string, locale: 'lv' | 'ru' | 'en' = 'lv'): string {
  const title = locale === 'en' ? 'Guess the Price' : 'Uzmini Cenu';
  const totalStr = total.toLocaleString(locale === 'en' ? 'en-US' : 'lv-LV').replace(/ /g, ' ');
  return `${title} #${number}  ${totalStr} / 5 000\n${grid}`;
}
