/**
 * 0.5.0 = designer packages v0.4.8 (C-1 jackpot, C-3 feedback) + v0.4.9
 * (Home/daily merge, Rezultāti tab, streak mode removed). Pure-logic checks.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../env', () => ({ env: { UNIVERSAL_LINK_HOST: '' }, isConfigured: false }));
vi.mock('../analytics', () => ({ track: vi.fn() }));
vi.mock('../ui/haptics', () => ({ haptic: { submit: vi.fn(async () => {}) } }));
vi.mock('react-native', () => ({ Share: { share: vi.fn(async () => ({ action: 'dismissedAction' })), sharedAction: 'sharedAction' } }));
vi.mock('expo-linking', () => ({ parse: () => ({ path: null }), createURL: (p: string) => p }));
vi.mock('expo-router', () => ({ router: { push: vi.fn(), replace: vi.fn() } }));

import { verdictFor, verdictBand, isHit, score } from './scoring';
import { earnedStickers, countOwned, STICKERS, type StickerEvalCtx } from './stickers';
import { useHomeDaily } from './homeDaily';
import { useResultsTab, RESULTS_DEFAULT } from './resultsTab';
import { buildShareText, dailyShareText } from './dailyShare';
import { XP_BONUS } from './gameConfig';
import { hintsAllowed } from './hints';
import { AREAS, deviceLine, screenshotPath, shakeDetector, textProblem, MIN_TEXT } from '../feedback/feedback';
import { routeForPush } from '../notifications/linking';
import { discFontSize } from '../ui/tirgus/reveal/disc';

describe('C-1 verdicts (explicit thresholds)', () => {
  it('maps points / error to jackpot, perfect, good, ok, bad', () => {
    expect(verdictFor(1000, 0)).toBe('jackpot');
    expect(verdictFor(score(100_000, 100_000), 0)).toBe('jackpot'); // guess = price ⇒ 1000
    expect(verdictFor(852, 0.02)).toBe('perfect');
    expect(verdictFor(900, 0.015)).toBe('perfect');
    expect(verdictFor(449, 0.10)).toBe('good');
    expect(verdictFor(135, 0.25)).toBe('ok');
    expect(verdictFor(100, 0.30)).toBe('bad');
  });
  it('an exact guess with a hint penalty is perfect, not a jackpot', () => {
    expect(verdictFor(850, 0)).toBe('perfect');
  });
  it('disc colour bands: jackpot/perfect/good green, ok orange, bad red', () => {
    expect(['jackpot', 'perfect', 'good'].map((v) => verdictBand(v as never))).toEqual(['good', 'good', 'good']);
    expect(verdictBand('ok')).toBe('ok');
    expect(verdictBand('bad')).toBe('bad');
  });
  it('disc number is one line: 30pt up to 3 digits, 24pt for "1000"', () => {
    expect(discFontSize(0)).toBe(30);
    expect(discFontSize(999)).toBe(30);
    expect(discFontSize(1000)).toBe(24);
  });
});

describe('v0.4.9 free play replaces streak mode', () => {
  it('hints only in free play; a "hit" is within 15 %', () => {
    expect(hintsAllowed('solo')).toBe(true);
    expect(hintsAllowed('daily')).toBe(false);
    expect(isHit(115_000, 100_000)).toBe(true);
    expect(isHit(116_000, 100_000)).toBe(false);
    expect(isHit(0, 100_000)).toBe(false);
  });
  it('the record bonus replaced the best-streak bonus', () => {
    expect(XP_BONUS.newFreePlayRecord).toBe(100);
    expect((XP_BONUS as Record<string, number>).newBestStreak).toBeUndefined();
  });
});

describe('sticker album: Ugunsgrēks out, Tirgus karalis in', () => {
  const base: StickerEvalCtx = {
    stats: { roundsPlayed: 1, flatsIn10: 0, carsIn10: 0, housesIn10: 0, comebacks: 0, duelWins: 0 },
    level: 1, mode: 'solo', totalRounds: 10, sessionTotal: 0, dailyRun: 0, maxGreenRun: 0,
    hadBullseye: false, hadTopShelf: false, hadBargain: false, hintsThisSession: 1,
    isDaily: false, finishHour: null, friendsCount: 0,
  };
  it('still 24 stickers, no inferno, marketKing is a rounded square 8k', () => {
    expect(STICKERS).toHaveLength(24);
    expect(STICKERS.some((s) => (s.id as string) === 'inferno')).toBe(false);
    expect(STICKERS.find((s) => s.id === 'marketKing')).toMatchObject({ shape: 'square', mark: '8k', fill: '#FF7A59' });
  });
  it('marketKing needs ≥ 8 000 in a 10-round free-play session', () => {
    expect(earnedStickers({ ...base, sessionTotal: 8000 })).toContain('marketKing');
    expect(earnedStickers({ ...base, sessionTotal: 7999 })).not.toContain('marketKing');
    expect(earnedStickers({ ...base, mode: 'daily', isDaily: true, totalRounds: 5, sessionTotal: 9000 })).not.toContain('marketKing');
  });
  it('a stored inferno unlock is hidden from the count', () => {
    expect(countOwned({ inferno: '2026-11-01', bullseye: '2026-11-02', week: '2026-11-03' })).toBe(2);
  });
});

describe('Home daily A → B transition gate', () => {
  it('plays once for the finished day', () => {
    const s = useHomeDaily.getState();
    expect(s.consume('2026-12-08')).toBe(false);
    s.markFinished('2026-12-08');
    expect(useHomeDaily.getState().consume('2026-12-07')).toBe(false); // another day
    expect(useHomeDaily.getState().consume('2026-12-08')).toBe(true);
    expect(useHomeDaily.getState().consume('2026-12-08')).toBe(false); // only once
  });
});

describe('Rezultāti tab state', () => {
  it('defaults to Šodien · Globāli, remembers changes, and the receipt link resets to today', () => {
    expect(RESULTS_DEFAULT).toEqual({ period: 'day', scope: 'global' });
    useResultsTab.getState().setPeriod('all');
    useResultsTab.getState().setScope('friends');
    expect(useResultsTab.getState()).toMatchObject({ period: 'all', scope: 'friends' });
    useResultsTab.getState().openToday();
    expect(useResultsTab.getState()).toMatchObject({ period: 'day', scope: 'global' });
  });
});

describe('daily share text (shared by the receipt and Home)', () => {
  it('has no web link while no domain is owned', () => {
    expect(buildShareText(342, 2269, '🟥🟩🟥🟩🟩', 'lv', 12, '')).toBe('Uzmini Cenu #342 · 2 269 / 5 000 · 🔥12\n🟥🟩🟥🟩🟩');
    expect(dailyShareText({ number: 342, total: 2269, grid: '🟩', shareText: 'Uzmini Cenu #342\n🟩\nuzminicenu.lv/d/342' }, 'lv', 0)).not.toMatch(/uzminicenu\.lv/);
  });
});

describe('daily push lands on Home (the Diena tab is gone)', () => {
  it('routes daily / daily_ready to the Home tab', () => {
    expect(routeForPush({ type: 'daily' })).toBe('/(tabs)');
    expect(routeForPush({ type: 'daily_ready' })).toBe('/(tabs)');
  });
});

describe('C-3 feedback rules', () => {
  it('area chips per tab; "Sērija" became "Rezultāti"', () => {
    expect(AREAS.bug).toEqual(['round', 'reveal', 'daily', 'results', 'friends', 'profile', 'other']);
    expect(AREAS.idea).toEqual(['game', 'categories', 'social', 'design', 'other']);
    expect([...AREAS.bug, ...AREAS.idea]).not.toContain('streak');
  });
  it('needs at least 10 characters (trimmed)', () => {
    expect(MIN_TEXT).toBe(10);
    expect(textProblem('   short   ')).toBe('tooShort');
    expect(textProblem('nothing happens on the lever')).toBeNull();
  });
  it('device line shows exactly what is sent', () => {
    expect(deviceLine({ version: '0.5.0', build: '44', os: 'iOS', osVersion: '26.1', model: 'iPhone 16 Pro', lang: 'lv' }))
      .toBe('v0.5.0 (44) · iOS 26.1 · iPhone 16 Pro · LV');
    expect(deviceLine({ version: '0.5.0', build: null, os: 'web', osVersion: null, model: null, lang: 'en' })).toBe('v0.5.0 · web · EN');
  });
  it('screenshots go under the uploader\'s own uid folder', () => {
    expect(screenshotPath('abc-123', 1700000000000)).toBe('abc-123/1700000000000.jpg');
  });
});

describe('shake-to-report detector', () => {
  it('needs two spikes within the window, then cools down', () => {
    let now = 0;
    const detect = shakeDetector(() => now);
    expect(detect(0, 0, 1)).toBe(false); // gravity only
    now = 100; expect(detect(2.5, 0, 1)).toBe(false); // first spike
    now = 400; expect(detect(-2.6, 0, 1)).toBe(true); // second spike → shake
    now = 600; expect(detect(2.5, 0, 1)).toBe(false); // cooling down
    now = 700; expect(detect(-2.5, 0, 1)).toBe(false);
  });
  it('one bump is not a shake', () => {
    let now = 0;
    const detect = shakeDetector(() => now);
    now = 100; expect(detect(3, 0, 1)).toBe(false);
    now = 2000; expect(detect(3, 0, 1)).toBe(false); // too far apart: a new first spike
  });
});
