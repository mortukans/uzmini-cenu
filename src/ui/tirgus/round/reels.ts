/**
 * Reel maths for the Cenu automāts. The guess is an integer EUR value; each reel
 * is one decimal digit. A reel change is modular at its place (the design says a
 * reel "wraps 9↔0", not carry), then the whole value is clamped to the category
 * max. Reel count follows the category's max digits (cars 6, flats/houses/all 7)
 * — that is also the "7th reel for Houses" behaviour, with no special case.
 */
import type { CategoryFilter } from '../../../api/types';
import { clampValue, maxDigitsFor } from '../../../game/keypad';

export const reelCountFor = (category: CategoryFilter): number => maxDigitsFor(category);

/** Value → an array of digits, most-significant first, padded to `count`. */
export function toDigits(value: number, count: number): number[] {
  const out = new Array(count).fill(0);
  let v = Math.max(0, Math.floor(value));
  for (let i = count - 1; i >= 0 && v > 0; i--) {
    out[i] = v % 10;
    v = Math.floor(v / 10);
  }
  return out;
}

/** Digits (ms-first) → integer value. */
export const fromDigits = (digits: number[]): number => digits.reduce((acc, d) => acc * 10 + (d % 10), 0);

/** Set the reel at `index` (0 = most significant) to `digit`, clamp to the category. */
export function setDigit(value: number, index: number, digit: number, category: CategoryFilter): number {
  const count = reelCountFor(category);
  const digits = toDigits(value, count);
  digits[index] = ((digit % 10) + 10) % 10;
  return clampValue(fromDigits(digits), category);
}

/** Nudge the reel at `index` by ±1, wrapping the digit 9↔0. */
export function nudgeDigit(value: number, index: number, dir: 1 | -1, category: CategoryFilter): number {
  const count = reelCountFor(category);
  const cur = toDigits(value, count)[index]!;
  return setDigit(value, index, cur + dir, category);
}

/** Index of the last reel before a thousands gap, for the "123 456" grouping. */
export const thousandsGapAfter = (count: number): number => count - 3 - 1; // gap sits after this reel index
