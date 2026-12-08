import type { Category, Lang } from '../api/types';

/** `78 500 €` in lv/ru, `€78,500` in en (docs/02 §1.2). */
export function formatEur(n: number | null | undefined, lang: Lang = 'lv'): string {
  if (n == null || !Number.isFinite(n)) return '— €';
  const abs = Math.abs(Math.round(n));
  if (lang === 'en') return `€${abs.toLocaleString('en-US')}`;
  const grouped = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' '); // thin space
  return `${grouped} €`;
}

/** Points / scores: `3 001` in lv/ru (thin space), `3,001` in en — matches the "/ 5 000" vs "/ 5,000" strings. */
export function formatInt(n: number, lang: Lang = 'lv'): string {
  const abs = Math.round(n);
  if (lang === 'en') return abs.toLocaleString('en-US');
  return String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** `1,2 M €` for summaries. */
export function formatEurShort(n: number, lang: Lang = 'lv'): string {
  if (n >= 1_000_000) {
    const m = (n / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return lang === 'en' ? `€${m}M` : `${m.replace('.', ',')} M €`;
  }
  return formatEur(n, lang);
}

export function formatPercent(err: number, lang: Lang = 'lv'): string {
  const p = Math.round(err * 100);
  return lang === 'en' ? `${p}%` : `${p} %`;
}

/** Quick +/- steps per category (docs/02 §1.2). */
export const QUICK_STEPS: Record<Category | 'all', [number, number]> = {
  flats: [1000, 10000],
  houses: [1000, 10000],
  land: [1000, 5000],
  cars: [100, 500],
  random: [1, 10],
  all: [100, 1000],
};

// D-1 (Mārtiņš): the game caps every guess at 999 999 € — 6 reels / 6 keypad
// digits in every category. Listings priced above that are filtered out before
// they ever reach a round (see private.pick_listings / build-daily), so the 7th
// reel is gone and there is no per-category digit count any more.
export const MAX_DIGITS: Record<Category | 'all', number> = {
  flats: 6, houses: 6, land: 6, cars: 6, random: 6, all: 6,
};

/** The one hard price ceiling for the whole game (6 digits). */
export const MAX_PRICE_EUR = 999_999;

export function formatKm(km: number): string {
  return `${km.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} km`;
}
