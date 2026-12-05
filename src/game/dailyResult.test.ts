/**
 * Daily result screen data (TestFlight 0.2.0):
 *  - right after finishing #339 the modal showed a previous day's "506 / 5 000"
 *    with that day's listings for ~250 ms, because the local record still held
 *    the older result → pickDailyResult must never return another day's data;
 *  - the rows used the ad's description (`title_hint`) as the title instead of
 *    the free-play header → reviewItemForStored / reviewItemForOutcome.
 */
import { describe, expect, it } from 'vitest';
import type { Round } from '../api/types';
import { dailyReviewItems, pickDailyResult, type DailySessionSnapshot } from './dailyResult';
import type { Outcome } from './machine';
import { reviewItemForOutcome, reviewItemForStored } from './review';
import type { DailyLocalResult, StoredOutcome } from './storage';

const YESTERDAY = '2026-12-04';
const TODAY = '2026-12-05';

const t = (k: string, o?: Record<string, unknown>) => (o ? `${k}:${JSON.stringify(o)}` : k);

const round = (id: number, patch: Partial<Round> = {}): Round => ({
  id, category: 'flats', region: 'riga', location: 'Purvciems', attributes: { m2: 65, rooms: 3 },
  title_hint: 'Labdien. Vairāk fotogrāfiju un info pm.', photo_urls: [`https://i.ss.com/${id}a.800.jpg`, `https://i.ss.com/${id}b.800.jpg`],
  source: 'ss.com', source_url: `https://ss.com/${id}`, token: `tok-${id}`, ...patch,
});
const outcome = (id: number, score: number, patch: Partial<Round> = {}): Outcome => ({
  round: round(id, patch), roundNo: id, guess: 40_000, price: 50_000, score, rawScore: score, err: 0.2,
  cell: score >= 800 ? '🟩' : '🟨', hints: [], timeMs: 1000, sourceUrl: `https://ss.com/${id}`,
});
/** A record as build 0.2.0 wrote it: no category / attributes / photo_urls. */
const oldStored = (id: number, score: number, patch: Partial<StoredOutcome> = {}): StoredOutcome => ({
  round_no: id, listing_id: id, guess: 1000, price: 2000, score, err: 0.5, cell: '🟥', hints: [],
  location: 'Imanta', title_hint: 'Хозяин продает уютную квартиру', thumb: `https://i.ss.com/${id}.t.jpg`, source_url: `https://ss.com/${id}`, ...patch,
});
const localResult = (day: string, number: number, total: number, patch: Partial<DailyLocalResult> = {}): DailyLocalResult => ({
  day, number, total, grid: '🟥🟥🟥🟥🟥', outcomes: [1, 2, 3, 4, 5].map((i) => oldStored(100 * number + i, Math.floor(total / 5))), synced: true, ...patch,
});

const staleLocal = localResult(YESTERDAY, 338, 506);
const todayOutcomes = [outcome(1, 900), outcome(2, 457), outcome(3, 500), outcome(4, 300), outcome(5, 200)]; // 2357
const finished = (patch: Partial<DailySessionSnapshot> = {}): DailySessionSnapshot => ({
  mode: 'daily', phase: 'SUMMARY', daily: { day: TODAY, number: 339 }, outcomes: todayOutcomes, submitted: null, ...patch,
});

describe('pickDailyResult', () => {
  it('stale local + fresh session → the session (submit still in flight), never the older day', () => {
    const v = pickDailyResult({ session: finished(), local: staleLocal, today: null, clockDay: TODAY });
    expect(v).toMatchObject({ source: 'session', day: TODAY, number: 339, total: 2357, grid: '🟩🟨🟨🟨🟨', pending: true, synced: false });
    expect(v?.outcomes).toBe(todayOutcomes);
    expect(v?.stored).toEqual([]);
  });

  it('stale local + fresh session, after submit_daily → the server total / grid / share text of the session', () => {
    const submitted = { total: 2357, grid: '🟩🟨🟨🟥🟥', shareText: 'Uzmini Cenu #339', synced: true };
    const v = pickDailyResult({ session: finished({ submitted }), local: staleLocal, today: { day: YESTERDAY, number: 338, result: { total: 506, grid: '🟥' } }, clockDay: TODAY });
    expect(v).toMatchObject({ source: 'session', number: 339, total: 2357, grid: '🟩🟨🟨🟥🟥', pending: false, synced: true, shareText: 'Uzmini Cenu #339' });
  });

  it('stale local + no session → nothing (loading state), with or without get_daily', () => {
    expect(pickDailyResult({ session: null, local: staleLocal, today: null, clockDay: TODAY })).toBeNull();
    expect(pickDailyResult({ session: null, local: staleLocal, today: { day: TODAY, number: 339, result: null }, clockDay: TODAY })).toBeNull();
    expect(pickDailyResult({ session: null, local: null, today: null, clockDay: TODAY })).toBeNull();
  });

  it('matching local → local', () => {
    const mine = localResult(TODAY, 339, 2357, { synced: false });
    expect(pickDailyResult({ session: null, local: mine, today: null, clockDay: TODAY }))
      .toMatchObject({ source: 'local', day: TODAY, number: 339, total: 2357, synced: false, pending: false, stored: mine.outcomes, outcomes: [] });
    expect(pickDailyResult({ session: null, local: mine, today: { day: TODAY, number: 339, result: null }, clockDay: TODAY }))
      .toMatchObject({ source: 'local', number: 339, total: 2357 });
  });

  it('server result for today wins over the local totals; local outcomes are used only when they are for that day', () => {
    const today = { day: TODAY, number: 339, result: { total: 2357, grid: '🟩🟨🟨🟥🟥' } };
    const withStale = pickDailyResult({ session: null, local: staleLocal, today, clockDay: TODAY });
    expect(withStale).toMatchObject({ source: 'server', number: 339, total: 2357, synced: true, stored: [] });
    const mine = localResult(TODAY, 339, 2000, { synced: false });
    const withMine = pickDailyResult({ session: null, local: mine, today, clockDay: TODAY });
    expect(withMine).toMatchObject({ source: 'server', total: 2357, stored: mine.outcomes });
  });

  it('a session that is not a finished daily is ignored (solo, mid-round, no daily meta)', () => {
    const mine = localResult(TODAY, 339, 2357);
    for (const session of [finished({ mode: 'solo' }), finished({ phase: 'GUESSING' }), finished({ daily: null }), finished({ outcomes: [] })]) {
      expect(pickDailyResult({ session, local: staleLocal, today: null, clockDay: TODAY })).toBeNull();
      expect(pickDailyResult({ session, local: mine, today: null, clockDay: TODAY })?.source).toBe('local');
    }
  });

  it("yesterday's finished session kept in memory does not hide today's result", () => {
    const old = finished({ daily: { day: YESTERDAY, number: 338 }, submitted: { total: 506, grid: '🟥', shareText: null, synced: true } });
    const v = pickDailyResult({ session: old, local: staleLocal, today: { day: TODAY, number: 339, result: { total: 2357, grid: '🟩' } }, clockDay: TODAY });
    expect(v).toMatchObject({ source: 'server', day: TODAY, number: 339, total: 2357 });
  });

  it('"already played" session (server total, no rounds) takes its rows from the same day\'s local record only', () => {
    const played = finished({ outcomes: [], submitted: { total: 2357, grid: '🟩', shareText: null, synced: true } });
    const mine = localResult(TODAY, 339, 2357);
    expect(pickDailyResult({ session: played, local: mine, today: null, clockDay: TODAY })).toMatchObject({ source: 'session', total: 2357, stored: mine.outcomes });
    expect(pickDailyResult({ session: played, local: staleLocal, today: null, clockDay: TODAY })).toMatchObject({ source: 'session', total: 2357, stored: [] });
  });

  it('whatever is picked, number / total / rows all belong to one day', () => {
    const sessions = [null, finished(), finished({ daily: { day: YESTERDAY, number: 338 } }), finished({ outcomes: [], submitted: { total: 1, grid: '🟥', shareText: null, synced: true } })];
    const locals = [null, staleLocal, localResult(TODAY, 339, 2357)];
    const todays = [null, { day: TODAY, number: 339, result: null }, { day: TODAY, number: 339, result: { total: 2357, grid: '🟩' } }];
    const numberOf: Record<string, number> = { [YESTERDAY]: 338, [TODAY]: 339 };
    for (const session of sessions) for (const local of locals) for (const today of todays) {
      const v = pickDailyResult({ session, local, today, clockDay: TODAY });
      if (!v) continue;
      expect(v.number).toBe(numberOf[v.day]);
      if (v.stored.length) expect(local?.day).toBe(v.day);
      if (v.source === 'local') expect(v.total).toBe(local?.total);
    }
  });
});

describe('review items (daily result rows look like free play)', () => {
  it('session outcome: header from category + location, every photo, attributes for the chips', () => {
    const item = reviewItemForOutcome(outcome(7, 900), t);
    expect(item).toMatchObject({ id: 7, category: 'flats', title: 'category.flats', subtitle: 'Purvciems', attributes: { m2: 65, rooms: 3 }, roundNo: 7, score: 900, source: 'ss.com' });
    expect(item.photoUrls).toEqual(['https://i.ss.com/7a.800.jpg', 'https://i.ss.com/7b.800.jpg']);
    expect(item.title).not.toContain('Labdien');
  });

  it('cars use make + model as the title ("BMW 320 · Rīga")', () => {
    const car = outcome(8, 500, { category: 'cars', location: 'Rīga', attributes: { make: 'BMW', model: '320', year: 2012 } });
    expect(reviewItemForOutcome(car, t)).toMatchObject({ title: 'BMW 320', subtitle: 'Rīga' });
  });

  it('stored outcome written by 0.2.1+: same header, full photo list, attributes', () => {
    const stored: StoredOutcome = {
      ...oldStored(9, 700), location: 'Rīga', category: 'cars', attributes: { make: 'BMW', model: '320' },
      photo_urls: ['https://i.ss.com/9a.800.jpg', 'https://i.ss.com/9b.800.jpg'],
    };
    const item = reviewItemForStored(stored, t);
    expect(item).toMatchObject({ id: 9, category: 'cars', title: 'BMW 320', subtitle: 'Rīga', attributes: { make: 'BMW', model: '320' }, sourceUrl: 'https://ss.com/9', roundNo: 9 });
    expect(item.photoUrls).toHaveLength(2);
    expect(reviewItemForStored({ ...stored, category: 'flats', attributes: undefined, location: 'Teika' }, t)).toMatchObject({ title: 'category.flats', subtitle: 'Teika', attributes: {} });
  });

  it('old stored outcome (no category): location, then title hint, then the round label — never the description when a location exists', () => {
    const withLocation = reviewItemForStored(oldStored(3, 100), t);
    expect(withLocation).toMatchObject({ title: 'Imanta', subtitle: null, photoUrls: ['https://i.ss.com/3.t.jpg'] });
    expect(withLocation.category).toBeUndefined();
    expect(withLocation.attributes).toBeUndefined();
    expect(reviewItemForStored(oldStored(3, 100, { location: null }), t).title).toBe('Хозяин продает уютную квартиру');
    expect(reviewItemForStored(oldStored(3, 100, { location: null, title_hint: null, thumb: null }), t)).toMatchObject({ title: 'round.round_n:{"n":3}', photoUrls: [] });
  });

  it('dailyReviewItems prefers the whole session rounds over the stored ones', () => {
    const mine = localResult(TODAY, 339, 2357);
    const fromSession = dailyReviewItems(pickDailyResult({ session: finished(), local: mine, today: null, clockDay: TODAY }), t);
    expect(fromSession.map((i) => i.id)).toEqual([1, 2, 3, 4, 5]);
    expect(fromSession[0]).toMatchObject({ title: 'category.flats', subtitle: 'Purvciems' });
    const fromLocal = dailyReviewItems(pickDailyResult({ session: null, local: mine, today: null, clockDay: TODAY }), t);
    expect(fromLocal.map((i) => i.id)).toEqual(mine.outcomes.map((o) => o.listing_id));
    expect(dailyReviewItems(null, t)).toEqual([]);
  });
});
