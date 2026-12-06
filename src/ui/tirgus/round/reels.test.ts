import { describe, expect, it } from 'vitest';
import { toDigits, fromDigits, setDigit, nudgeDigit, reelCountFor, thousandsGapAfter } from './reels';

describe('reel maths', () => {
  it('reel count follows category max digits (cars 6, houses/flats/all 7)', () => {
    expect(reelCountFor('cars')).toBe(6);
    expect(reelCountFor('houses')).toBe(7);
    expect(reelCountFor('flats')).toBe(7);
    expect(reelCountFor('all')).toBe(7);
  });
  it('toDigits / fromDigits round-trip, most-significant first, padded', () => {
    expect(toDigits(23190, 6)).toEqual([0, 2, 3, 1, 9, 0]);
    expect(fromDigits([0, 2, 3, 1, 9, 0])).toBe(23190);
    expect(toDigits(0, 6)).toEqual([0, 0, 0, 0, 0, 0]);
  });
  it('setDigit edits one place and clamps to the category max', () => {
    expect(setDigit(0, 5, 7, 'cars')).toBe(7);          // units reel → 7
    expect(setDigit(0, 0, 9, 'cars')).toBe(900000);      // top reel of 6 → 9·10^5
    // cars max is 999 999; a 7-digit value cannot occur with 6 reels
    expect(setDigit(999999, 0, 9, 'cars')).toBe(999999);
  });
  it('nudgeDigit wraps 9↔0 at its place without carry', () => {
    expect(nudgeDigit(9, 5, 1, 'cars')).toBe(0);         // units 9 → 0, no carry
    expect(nudgeDigit(0, 5, -1, 'cars')).toBe(9);        // units 0 → 9
    expect(nudgeDigit(190, 3, 1, 'cars')).toBe(290); // index 3 of 6 = hundreds place
  });
  it('thousands gap sits after the right reel', () => {
    expect(thousandsGapAfter(6)).toBe(2); // 3 reels after the gap: hundreds/tens/units
    expect(thousandsGapAfter(7)).toBe(3);
  });
});
