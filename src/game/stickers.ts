/**
 * Sticker album (docs/redesign/02-GAME-SYSTEMS.md): 24 unlockable stickers,
 * drawn in code from a small table (shape + fill + mark), plus the rule that
 * decides which are earned at the end of a session. Pure — the earning layer in
 * session.ts feeds it a context and persists the unlocks.
 */
import type { StickerStats } from './storage';

export type StickerShape = 'disc' | 'square' | 'tag';
/**
 * v0.4.9: 'inferno' (Sērija 10) was removed with streak mode and replaced by
 * 'marketKing' (8 000+ in one 10-round free-play session). A stored 'inferno'
 * unlock is simply not in STICKERS any more, so the album hides it.
 */
export type StickerId =
  | 'bullseye' | 'combo5' | 'week' | 'strongDay' | 'marketKing' | 'flatsPro' | 'duelist' | 'month'
  | 'perfectDay' | 'carsPro' | 'housesPro' | 'first' | 'hundred' | 'thousandRounds' | 'topShelf'
  | 'bargain' | 'nightOwl' | 'earlyBird' | 'noHints' | 'comeback' | 'social' | 'revenge' | 'level10' | 'oracle';

export interface StickerDef {
  id: StickerId;
  name: string; // LV (string QA for ru/en is the M5 milestone)
  shape: StickerShape;
  fill: string; // hex
  mark: string; // short Unbounded glyph/label — never an emoji (renders differently on Android)
  icon?: 'cars' | 'flats' | 'houses'; // category stickers draw the stall icon instead of a text mark
  markOnDark?: boolean; // the fill is dark → use a light mark colour
}

// Palette echoes the Tirgus accents/score colours.
const C = { yellow: '#FFD534', blue: '#2F4BFF', pink: '#FF3D7F', green: '#00B67A', heat: '#FF7A59', mint: '#7FE3C0', sky: '#8FD3FF', orange: '#FF9F1C', violet: '#D9D2FF' };

export const STICKERS: StickerDef[] = [
  { id: 'bullseye', name: 'Acs kā lāzers', shape: 'disc', fill: C.green, mark: '0%' },
  { id: 'combo5', name: 'Kombo', shape: 'tag', fill: C.heat, mark: '×5' },
  { id: 'week', name: 'Nedēļa', shape: 'square', fill: C.orange, mark: '7' },
  { id: 'strongDay', name: 'Stiprā diena', shape: 'disc', fill: C.blue, mark: '4k+' },
  // Design calls it a "star" = border-radius 24 on an 84pt tile, i.e. this rounded square.
  { id: 'marketKing', name: 'Tirgus karalis', shape: 'square', fill: C.heat, mark: '8k' },
  { id: 'flatsPro', name: 'Purvciema eksperts', shape: 'square', fill: C.pink, mark: 'm²', icon: 'flats' },
  { id: 'duelist', name: 'Duelants', shape: 'disc', fill: C.violet, mark: 'VS' },
  { id: 'month', name: 'Mēnesis', shape: 'square', fill: C.orange, mark: '30' },
  { id: 'perfectDay', name: 'Ideālā diena', shape: 'disc', fill: C.green, mark: '5k' },
  { id: 'carsPro', name: 'Auto čalis', shape: 'square', fill: C.sky, mark: 'km', icon: 'cars' },
  { id: 'housesPro', name: 'Mājas sajūta', shape: 'square', fill: C.mint, mark: 'm²', icon: 'houses' },
  { id: 'first', name: 'Pirmais solis', shape: 'disc', fill: C.sky, mark: '1' },
  { id: 'hundred', name: 'Simtnieks', shape: 'disc', fill: C.blue, mark: '100' },
  { id: 'thousandRounds', name: 'Tirgus veterāns', shape: 'tag', fill: C.violet, mark: '1k' },
  { id: 'topShelf', name: 'Augšplaukts', shape: 'disc', fill: C.orange, mark: '500k' },
  { id: 'bargain', name: 'Lētais gals', shape: 'tag', fill: C.mint, mark: '€' },
  { id: 'nightOwl', name: 'Nakts pūce', shape: 'disc', fill: '#231F47', mark: '00', markOnDark: true },
  { id: 'earlyBird', name: 'Agrais putns', shape: 'disc', fill: C.sky, mark: '07' },
  { id: 'noHints', name: 'Bez padomiem', shape: 'square', fill: C.green, mark: '6k' },
  { id: 'comeback', name: 'Atgriešanās', shape: 'tag', fill: C.heat, mark: '↩' },
  { id: 'social', name: 'Kompānija', shape: 'disc', fill: C.pink, mark: '3' },
  { id: 'revenge', name: 'Revanšs', shape: 'disc', fill: C.violet, mark: 'R' },
  { id: 'level10', name: 'Tirgus vilks', shape: 'tag', fill: C.blue, mark: '10' },
  { id: 'oracle', name: 'Cenu orākuls', shape: 'tag', fill: C.yellow, mark: '20' },
];

export const stickerById = (id: StickerId): StickerDef => STICKERS.find((s) => s.id === id)!;

/** Collected stickers that are still in the album (a retired id such as 'inferno' never counts). */
export const countOwned = (book: Record<string, string>): number => STICKERS.filter((s) => book[s.id]).length;

/** How to earn each sticker (LV; the album shows it on locked tiles). From 02-GAME-SYSTEMS. */
export const STICKER_EARN: Record<StickerId, string> = {
  bullseye: 'Mini precīzi (0 %)',
  combo5: '5 zaļas pēc kārtas',
  week: '7 dienas pēc kārtas',
  strongDay: '4000+ dienas izaicinājumā',
  marketKing: '8 000+ brīvajā spēlē',
  flatsPro: '10 dzīvokļi ±10 %',
  duelist: 'Uzvari 5 dueļus',
  month: '30 dienas pēc kārtas',
  perfectDay: '5000 / 5000 dienā',
  carsPro: '10 auto ±10 %',
  housesPro: '10 mājas ±10 %',
  first: 'Pabeidz pirmo kārtu',
  hundred: 'Izspēlē 100 kārtas',
  thousandRounds: 'Izspēlē 1000 kārtas',
  topShelf: 'Virs 500 000 € ±10 %',
  bargain: 'Uzmini <500 € ±10 %',
  nightOwl: 'Spēlē dienu 00–01',
  earlyBird: 'Pabeidz dienu līdz 07',
  noHints: '10 kārtas bez mājieniem, 6000+',
  comeback: 'Zaļa pēc sarkanas ×5',
  social: 'Pievieno 3 draugus',
  revenge: 'Uzvari revanšā',
  level10: 'Sasniedz 10. līmeni',
  oracle: 'Sasniedz 20. līmeni',
};

export interface StickerEvalCtx {
  stats: StickerStats; // cumulative, AFTER this session's deltas are applied
  level: number; // level after this session's XP
  mode: 'solo' | 'daily';
  totalRounds: number | null;
  sessionTotal: number;
  dailyRun: number; // consecutive daily days (daily only)
  maxGreenRun: number; // longest run of green rounds this session
  hadBullseye: boolean;
  hadTopShelf: boolean; // a listing over 500 000 € guessed within 10 % (D-1 replaced "millionaire")
  hadBargain: boolean;
  hintsThisSession: number;
  isDaily: boolean;
  finishHour: number | null; // local hour the daily finished (0–23)
  friendsCount: number;
}

/** All sticker ids whose condition is met (the caller drops the already-owned). */
export function earnedStickers(c: StickerEvalCtx): StickerId[] {
  const out: StickerId[] = [];
  const add = (id: StickerId, cond: boolean) => { if (cond) out.push(id); };

  add('bullseye', c.hadBullseye);
  add('combo5', c.maxGreenRun >= 5);
  add('first', c.stats.roundsPlayed >= 1);
  add('hundred', c.stats.roundsPlayed >= 100);
  add('thousandRounds', c.stats.roundsPlayed >= 1000);
  add('flatsPro', c.stats.flatsIn10 >= 10);
  add('carsPro', c.stats.carsIn10 >= 10);
  add('housesPro', c.stats.housesIn10 >= 10);
  add('topShelf', c.hadTopShelf);
  add('bargain', c.hadBargain);
  add('comeback', c.stats.comebacks >= 5);
  add('duelist', c.stats.duelWins >= 5);
  add('level10', c.level >= 10);
  add('oracle', c.level >= 20);
  add('social', c.friendsCount >= 3);
  // daily-only
  add('week', c.isDaily && c.dailyRun >= 7);
  add('month', c.isDaily && c.dailyRun >= 30);
  add('strongDay', c.isDaily && c.sessionTotal >= 4000);
  add('perfectDay', c.isDaily && c.sessionTotal >= 5000);
  add('nightOwl', c.isDaily && c.finishHour != null && c.finishHour < 1);
  add('earlyBird', c.isDaily && c.finishHour != null && c.finishHour < 7);
  // free play (10-round sessions)
  add('noHints', c.mode === 'solo' && c.totalRounds === 10 && c.hintsThisSession === 0 && c.sessionTotal >= 6000);
  add('marketKing', c.mode === 'solo' && c.totalRounds === 10 && c.sessionTotal >= 8000);

  return out;
}

/** Longest run of consecutive green cells. */
export function maxGreenRun(cells: string[]): number {
  let best = 0, run = 0;
  for (const cell of cells) { if (cell === '🟩') { run++; best = Math.max(best, run); } else run = 0; }
  return best;
}

/** Count of green-right-after-red transitions. */
export function comebacksIn(cells: string[]): number {
  let n = 0;
  for (let i = 1; i < cells.length; i++) if (cells[i] === '🟩' && cells[i - 1] === '🟥') n++;
  return n;
}
