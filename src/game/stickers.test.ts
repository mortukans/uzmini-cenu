import { describe, it, expect } from 'vitest';
import { earnedStickers, maxGreenRun, comebacksIn, STICKERS, type StickerEvalCtx } from './stickers';

const base: StickerEvalCtx = {
  stats: { roundsPlayed: 1, flatsIn10: 0, carsIn10: 0, housesIn10: 0, comebacks: 0, duelWins: 0 },
  level: 1, mode: 'solo', totalRounds: 10, sessionTotal: 0, dailyRun: 0, streak: 0, maxGreenRun: 0,
  hadBullseye: false, hadMillionaire: false, hadBargain: false, hintsThisSession: 0,
  isDaily: false, finishHour: null, friendsCount: 0,
};

describe('sticker album', () => {
  it('has 24 unique stickers', () => {
    expect(STICKERS).toHaveLength(24);
    expect(new Set(STICKERS.map((s) => s.id)).size).toBe(24);
  });

  it('maxGreenRun / comebacksIn', () => {
    expect(maxGreenRun(['🟩', '🟩', '🟥', '🟩'])).toBe(2);
    expect(maxGreenRun(['🟥', '🟨'])).toBe(0);
    expect(comebacksIn(['🟥', '🟩', '🟥', '🟩'])).toBe(2);
    expect(comebacksIn(['🟩', '🟩'])).toBe(0);
  });

  it('awards first after a round, bullseye on exact, combo5 on five greens', () => {
    expect(earnedStickers(base)).toContain('first');
    expect(earnedStickers({ ...base, hadBullseye: true })).toContain('bullseye');
    expect(earnedStickers({ ...base, maxGreenRun: 5 })).toContain('combo5');
    expect(earnedStickers({ ...base, maxGreenRun: 4 })).not.toContain('combo5');
  });

  it('daily-only stickers never fire in free play', () => {
    const daily = { ...base, isDaily: true, mode: 'daily' as const, dailyRun: 7, sessionTotal: 5000, finishHour: 0 };
    const got = earnedStickers(daily);
    expect(got).toEqual(expect.arrayContaining(['week', 'strongDay', 'perfectDay', 'nightOwl', 'earlyBird']));
    // same facts but not daily → none of them
    const free = earnedStickers({ ...daily, isDaily: false, mode: 'solo' });
    expect(free).not.toEqual(expect.arrayContaining(['week', 'strongDay', 'perfectDay', 'nightOwl', 'earlyBird']));
  });

  it('level, category and price-threshold stickers', () => {
    expect(earnedStickers({ ...base, level: 10 })).toContain('level10');
    expect(earnedStickers({ ...base, level: 20 })).toEqual(expect.arrayContaining(['level10', 'oracle']));
    expect(earnedStickers({ ...base, stats: { ...base.stats, flatsIn10: 10 } })).toContain('flatsPro');
    expect(earnedStickers({ ...base, hadMillionaire: true })).toContain('millionaire');
    expect(earnedStickers({ ...base, hadBargain: true })).toContain('bargain');
  });

  it('noHints needs a clean free-play 10 at 6000+', () => {
    expect(earnedStickers({ ...base, sessionTotal: 6000 })).toContain('noHints');
    expect(earnedStickers({ ...base, sessionTotal: 6000, hintsThisSession: 1 })).not.toContain('noHints');
    expect(earnedStickers({ ...base, sessionTotal: 5999 })).not.toContain('noHints');
  });
});
