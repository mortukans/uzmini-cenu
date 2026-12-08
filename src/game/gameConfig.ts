/**
 * Game-layer config: XP, levels, titles (docs/redesign/02-GAME-SYSTEMS.md).
 * Pure and tunable — all the numbers live here. None of this changes scoring;
 * it only adds a reward layer on top. The earning/persistence of XP is wired in
 * the game-layer milestone; these formulas are used already by the summary and
 * receipt screens to show the XP earned in a session.
 */

/** XP for one round. Base = max(5, round(points/15)), times the combo multiplier. */
export function xpForRound(points: number, comboMultiplier = 1): number {
  return Math.max(5, Math.round(points / 15)) * Math.max(1, comboMultiplier);
}

/** Bonuses (docs 02). v0.4.9: "new best streak" became "new free-play record" (any category, once per record). */
export const XP_BONUS = { dailyFinish: 50, duelWin: 200, newFreePlayRecord: 100 } as const;

/** XP needed to go from level n to n+1 = 500 + 250·(n−1). */
export const xpForLevelStep = (n: number): number => 500 + 250 * (n - 1);

/** Level (1-based) from lifetime XP, plus how far into the level the player is. */
export function levelFromXp(xp: number): { level: number; intoLevel: number; levelSpan: number } {
  let level = 1;
  let remaining = Math.max(0, Math.floor(xp));
  for (;;) {
    const step = xpForLevelStep(level);
    if (remaining < step) return { level, intoLevel: remaining, levelSpan: step };
    remaining -= step;
    level += 1;
  }
}

export type LevelTitleKey = 'spectator' | 'haggler' | 'marketWolf' | 'oracle';

/** Title band for a level (i18n key suffix; LV: Skatītājs / Kaulētājs / Tirgus vilks / Cenu orākuls). */
export function titleForLevel(level: number): LevelTitleKey {
  if (level >= 20) return 'oracle';
  if (level >= 10) return 'marketWolf';
  if (level >= 5) return 'haggler';
  return 'spectator';
}

/** Combo multiplier for a round: 1 + consecutive greens before it, capped at 3. */
export const comboMultiplier = (greensBefore: number): number => Math.min(3, 1 + Math.max(0, greensBefore));
