import { describe, expect, it } from 'vitest';
import { xpForRound, levelFromXp, titleForLevel, xpForLevelStep, comboMultiplier } from './gameConfig';

describe('gameConfig', () => {
  it('xpForRound: max(5, round(pts/15)) × combo', () => {
    expect(xpForRound(0)).toBe(5);
    expect(xpForRound(675)).toBe(45);
    expect(xpForRound(675, 2)).toBe(90);
    expect(xpForRound(1000, 3)).toBe(201);
    expect(xpForRound(186)).toBe(12);
  });
  it('level step grows by 250 per level', () => {
    expect(xpForLevelStep(1)).toBe(500);
    expect(xpForLevelStep(7)).toBe(2000);
  });
  it('levelFromXp walks the cumulative thresholds', () => {
    expect(levelFromXp(0)).toMatchObject({ level: 1, intoLevel: 0, levelSpan: 500 });
    expect(levelFromXp(420)).toMatchObject({ level: 1, intoLevel: 420 });
    expect(levelFromXp(500)).toMatchObject({ level: 2, intoLevel: 0 });
    // 500 (L1) + 750 (L2) = 1250 → level 3
    expect(levelFromXp(1250).level).toBe(3);
  });
  it('titles band by level', () => {
    expect(titleForLevel(1)).toBe('spectator');
    expect(titleForLevel(5)).toBe('haggler');
    expect(titleForLevel(10)).toBe('marketWolf');
    expect(titleForLevel(20)).toBe('oracle');
  });
  it('combo = 1 + greens before, capped at 3', () => {
    expect(comboMultiplier(0)).toBe(1);
    expect(comboMultiplier(1)).toBe(2);
    expect(comboMultiplier(5)).toBe(3);
  });
});
