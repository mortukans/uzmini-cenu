/**
 * Pool hygiene (migration 26): rows nobody can verify stop being `active`, a
 * retired row that shows up on a list page again comes back, and the recheck
 * queue serves the most recently verified rows first. No network: injected fetch.
 */
import { describe, expect, it } from 'vitest';
import { politeness } from '../src/config.ts';
import { Fetcher } from '../src/fetcher.ts';
import { runNight } from '../src/scheduler.ts';
import { createMemoryWriter } from '../src/writer.ts';
import { fixture } from './helpers.ts';

const quiet = { cacheDir: null, intervalMs: 0, jitterMs: 0, headIntervalMs: 0, sleepImpl: async () => {} } as const;
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
const ON_LIST = 'https://www.ss.com/msg/lv/real-estate/flats/riga/purvciems/aemdn.html'; // first row of the list fixture
const OFF_LIST = 'https://www.ss.com/msg/lv/real-estate/flats/riga/centre/zzzzz.html';

const row = (source_url: string, over: Record<string, unknown> = {}) => ({
  source: 'ss', source_url, category: 'flats' as const, price_eur: 52_000, region: 'riga', location: 'Purvciems',
  attributes: { rooms: 2, m2: 50 }, title_hint: null, photo_urls: [], photo_hash: null, status: 'active' as const,
  checked_at: daysAgo(0), ...over,
});

/** Every list URL answers with the flats list fixture; detail pages are never needed (limit 0). */
const listOnly = (async (input: string | URL | Request) => {
  const url = String(input);
  if (url.includes('/msg/')) return new Response('<html>sludinājums nav atrasts</html>', { status: 404 });
  return new Response(fixture('flats/list-purvciems.html'), { status: 200 });
}) as typeof fetch;

describe('dueForRecheck order', () => {
  it('returns the most recently verified stale rows first', async () => {
    const w = createMemoryWriter();
    w.rows.set('a', row('a', { checked_at: daysAgo(9) }));
    w.rows.set('b', row('b', { checked_at: daysAgo(4) }));
    w.rows.set('c', row('c', { checked_at: daysAgo(6) }));
    w.rows.set('fresh', row('fresh', { checked_at: daysAgo(1) }));
    expect((await w.dueForRecheck(2, 3)).map((t) => t.source_url)).toEqual(['b', 'c']);
  });
});

describe('expireUnverified / revive (in-memory writer mirrors the SQL)', () => {
  it('retires only active rows older than the cutoff, marks them, and keeps checked_at', async () => {
    const w = createMemoryWriter();
    const old = daysAgo(12);
    w.rows.set('old', row('old', { checked_at: old }));
    w.rows.set('recent', row('recent', { checked_at: daysAgo(5) }));
    w.rows.set('gone', row('gone', { checked_at: old, status: 'expired' }));
    expect(await w.expireUnverified(10)).toBe(1);
    expect(w.rows.get('old')).toMatchObject({ status: 'expired', checked_at: old, attributes: { expire_reason: 'unverified', rooms: 2 } });
    expect(w.rows.get('recent')!.status).toBe('active');
    expect(w.rows.get('gone')!.attributes).not.toHaveProperty('expire_reason');
  });

  it('revives only rows retired as unverified, and clears the marker', async () => {
    const w = createMemoryWriter();
    w.rows.set('u', row('u', { status: 'expired', checked_at: daysAgo(15), attributes: { rooms: 2, expire_reason: 'unverified' } }));
    w.rows.set('dead', row('dead', { status: 'expired', attributes: { reject_reason: 'photo_dead' } }));
    expect(await w.revive(['u', 'dead', 'missing'])).toBe(1);
    expect(w.rows.get('u')!.status).toBe('active');
    expect(w.rows.get('u')!.attributes).toEqual({ rooms: 2 });
    expect(Date.parse(w.rows.get('u')!.checked_at)).toBeGreaterThan(Date.now() - 60_000);
    expect(w.rows.get('dead')!.status).toBe('expired');
  });
});

/** How many requests the list stage alone costs for these options (probe run on an empty pool). */
async function listStageRequests(opts: { categories?: ['flats'] } = {}): Promise<number> {
  const probe = new Fetcher({ ...quiet, fetchImpl: listOnly });
  await runNight(probe, createMemoryWriter(), { ...opts, limit: 0, skipRechecks: true });
  return probe.stats.requests;
}

describe('runNight: pool hygiene', () => {
  it('a full night revives a retired row that is on a list page again', async () => {
    const w = createMemoryWriter();
    w.rows.set(ON_LIST, row(ON_LIST, { status: 'expired', checked_at: daysAgo(20), attributes: { rooms: 2, expire_reason: 'unverified' } }));
    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: listOnly }), w, { limit: 0 });

    expect(report.revived).toBe(1);
    expect(w.rows.get(ON_LIST)!.status).toBe('active');
    expect(w.rows.get(ON_LIST)!.attributes).toEqual({ rooms: 2 });
    expect(report.notes).toMatch(/revived=1 unverified_expired=0/);
    expect(w.runs.at(-1)).not.toHaveProperty('revived'); // report-only fields never reach scrape_runs
  });

  it('a stale row the recheck stage reaches is judged by its page, not retired as unverified', async () => {
    const w = createMemoryWriter();
    w.rows.set(OFF_LIST, row(OFF_LIST, { checked_at: daysAgo(politeness.unverifiedAfterDays + 2) }));
    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: listOnly }), w, { limit: 0 });

    expect(w.rows.get(OFF_LIST)!.status).toBe('expired'); // its page answered 404: really gone
    expect(w.rows.get(OFF_LIST)!.attributes).not.toHaveProperty('expire_reason');
    expect(report.expired_rows).toBe(1);
    expect(report.unverifiedExpired).toBe(0);
  });

  it('retires rows the recheck stage could not reach (request budget spent on the list stage)', async () => {
    const w = createMemoryWriter();
    w.rows.set(OFF_LIST, row(OFF_LIST, { checked_at: daysAgo(politeness.unverifiedAfterDays + 2) }));
    w.rows.set('recent', row('recent', { checked_at: daysAgo(politeness.unverifiedAfterDays - 2) }));
    const f = new Fetcher({ ...quiet, fetchImpl: listOnly, budget: (await listStageRequests()) + 2 });
    const report = await runNight(f, w, { limit: 0 });

    expect(report.unverifiedExpired).toBe(1);
    expect(w.rows.get(OFF_LIST)).toMatchObject({ status: 'expired', attributes: { expire_reason: 'unverified' } });
    expect(w.rows.get('recent')!.status).toBe('active');
    expect(report.notes).toMatch(/unverified_expired=1/);
  });

  it('never retires anything on a partial run (one category)', async () => {
    const w = createMemoryWriter();
    w.rows.set(OFF_LIST, row(OFF_LIST, { checked_at: daysAgo(40) }));
    const f = new Fetcher({ ...quiet, fetchImpl: listOnly, budget: (await listStageRequests({ categories: ['flats'] })) + 2 });
    const report = await runNight(f, w, { categories: ['flats'], limit: 0 });
    expect(report.unverifiedExpired).toBe(0);
    expect(w.rows.get(OFF_LIST)!.status).toBe('active');
  });

  it('never retires anything with rechecks switched off', async () => {
    const w = createMemoryWriter();
    w.rows.set(OFF_LIST, row(OFF_LIST, { checked_at: daysAgo(40) }));
    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: listOnly }), w, { limit: 0, skipRechecks: true });
    expect(report.unverifiedExpired).toBe(0);
    expect(w.rows.get(OFF_LIST)!.status).toBe('active');
  });

  it('never retires anything after a block', async () => {
    const w = createMemoryWriter();
    w.rows.set(OFF_LIST, row(OFF_LIST, { checked_at: daysAgo(40) }));
    const blocked = (async () => new Response('', { status: 429 })) as typeof fetch;
    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: blocked }), w, { limit: 0 });
    expect(report.blocked).toBeTruthy();
    expect(report.unverifiedExpired).toBe(0);
    expect(w.rows.get(OFF_LIST)!.status).toBe('active');
  });
});
