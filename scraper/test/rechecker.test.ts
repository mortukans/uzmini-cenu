/**
 * Dead-photo detection and refresh of edited ads (no network: injected fetch).
 * SS.com removes an ad's photos before the ad itself; i.ss.com then answers
 * HTTP 200 with a 49-byte 1×1 GIF for every photo URL, so a live detail page
 * alone proves nothing. A seller who edits an ad gets new photo URLs (the old
 * ones turn into the same GIF) and maybe a new price: the page is the truth and
 * the row is brought in line with it instead of being expired.
 */
import { describe, expect, it } from 'vitest';
import { Fetcher } from '../src/fetcher.ts';
import { MAX_PHOTOS } from '../src/normaliser.ts';
import { parseDetail } from '../src/parser/ss.ts';
import { REQUESTS_PER_RECHECK, recheck } from '../src/rechecker.ts';
import { runNight } from '../src/scheduler.ts';
import { createMemoryWriter } from '../src/writer.ts';
import { URLS, fixture } from './helpers.ts';

const PHOTO = 'https://i.ss.com/gallery/8/1513/378190/flats-riga-purvciems-75637961.800.jpg';
const GIF_49 = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'); // 1×1 transparent GIF

const gifHead = () => new Response(null, { status: 200, headers: { 'content-type': 'image/gif', 'content-length': String(GIF_49.length) } });
const jpegHead = () => new Response(null, { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': '48213' } });

const DETAIL = fixture('flats/detail-hxnxd.html'); // 52 000 €, 20 photos, the first one is PHOTO
/** What the normaliser would store for that page today. */
const PAGE_PHOTOS = parseDetail(DETAIL, URLS.flatHxnxd).photoUrls.slice(0, MAX_PHOTOS);
/** A photo the seller has since replaced: the CDN answers with the GIF for it. */
const OLD_PHOTO = 'https://i.ss.com/gallery/8/1400/349999/flats-riga-purvciems-69999801.800.jpg';

/** Detail pages come from `detail` (default: the flats fixture); photo HEADs from `photo`. */
function fakeFetch(photo: (url: string) => Response | Promise<Response>, calls: { method: string; url: string }[] = [], detail = DETAIL) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ method: init?.method ?? 'GET', url });
    if (url.startsWith('https://i.ss.com/')) {
      expect(init?.method).toBe('HEAD');
      return photo(url);
    }
    if (url.includes('/msg/')) return new Response(detail, { status: 200 });
    return new Response(fixture('flats/list-purvciems.html'), { status: 200 });
  }) as typeof fetch;
}

const quiet = { cacheDir: null, intervalMs: 0, jitterMs: 0, sleepImpl: async () => {} } as const;

/** The row as we would hold it if nothing had changed since ingest; last verified 10 days ago. */
const stored = (over: Record<string, unknown> = {}) => ({
  source: 'ss', source_url: URLS.flatHxnxd, category: 'flats' as const, price_eur: 52_000, region: 'riga', location: 'Purvciems',
  attributes: { rooms: 2, m2: 50 }, title_hint: null, photo_urls: [...PAGE_PHOTOS], photo_hash: 'ssid:75637961', status: 'active' as const,
  checked_at: new Date(Date.now() - 10 * 86_400_000).toISOString(), ...over,
});

describe('recheck: photo liveness', () => {
  it('expires a listing whose page is alive but whose first photo is the 49-byte GIF', async () => {
    const calls: { method: string; url: string }[] = [];
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(gifHead, calls) });
    const w = createMemoryWriter();
    const old = new Date(Date.now() - 10 * 86_400_000).toISOString();
    w.rows.set(URLS.flatHxnxd, {
      source: 'ss', source_url: URLS.flatHxnxd, category: 'flats', price_eur: 52_000, region: 'riga', location: 'Purvciems',
      attributes: { rooms: 2, m2: 50 }, title_hint: null, photo_urls: [PHOTO], photo_hash: null, status: 'active', checked_at: old,
    });

    const stats = await recheck(f, w, await w.dueForRecheck(10, 3));

    expect(stats).toMatchObject({ checked: 1, expired: 1, photoDead: 1, alive: 0, errors: 0 });
    const row = w.rows.get(URLS.flatHxnxd)!;
    expect(row.status).toBe('expired');
    expect(row.attributes.reject_reason).toBe('photo_dead');
    expect(row.attributes.rooms).toBe(2); // merged, not replaced
    // one GET for the page, one HEAD for the page's first photo, both on the budget
    expect(calls.map((c) => c.method)).toEqual(['GET', 'HEAD']);
    expect(calls[1]!.url).toBe(PHOTO);
    expect(f.stats.requests).toBe(2);
  });

  it('keeps a listing alive (touched) when the first photo is a real JPEG', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead) });
    const w = createMemoryWriter();
    const old = new Date(Date.now() - 10 * 86_400_000).toISOString();
    w.rows.set(URLS.flatHxnxd, {
      source: 'ss', source_url: URLS.flatHxnxd, category: 'flats', price_eur: 52_000, region: 'riga', location: null,
      attributes: {}, title_hint: null, photo_urls: [PHOTO], photo_hash: null, status: 'active', checked_at: old,
    });
    const stats = await recheck(f, w, [{ source_url: URLS.flatHxnxd, category: 'flats', photo_urls: [PHOTO] }]);
    expect(stats).toMatchObject({ checked: 1, expired: 0, photoDead: 0, alive: 1 });
    const row = w.rows.get(URLS.flatHxnxd)!;
    expect(row.status).toBe('active');
    expect(Date.parse(row.checked_at)).toBeGreaterThan(Date.parse(old));
    expect(row.attributes.reject_reason).toBeUndefined();
  });

  it('a 404 or a non-JPEG content type on the photo also means photo_dead', async () => {
    for (const res of [() => new Response(null, { status: 404 }), () => new Response(null, { status: 200, headers: { 'content-type': 'text/html', 'content-length': '50000' } })]) {
      const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(res) });
      const w = createMemoryWriter();
      const stats = await recheck(f, w, [{ source_url: URLS.flatHxnxd, category: 'flats', photo_urls: [PHOTO] }]);
      expect(stats.photoDead).toBe(1);
    }
  });

  it('a network error on the HEAD is inconclusive: the row stays alive, counted as an error', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(() => Promise.reject(new TypeError('fetch failed'))) });
    const w = createMemoryWriter();
    const stats = await recheck(f, w, [{ source_url: URLS.flatHxnxd, category: 'flats', photo_urls: [PHOTO] }]);
    expect(stats).toMatchObject({ checked: 1, expired: 0, photoDead: 0, alive: 1, errors: 1 });
  });

  it('HEADs the page\'s first photo when the row has none on record', async () => {
    const calls: { method: string; url: string }[] = [];
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(gifHead, calls) });
    const stats = await recheck(f, createMemoryWriter(), [{ source_url: URLS.flatHxnxd, category: 'flats' }], { dryRun: true });
    expect(stats.photoDead).toBe(1);
    expect(calls[1]!.url).toBe(PHOTO); // first .800.jpg of detail-hxnxd.html
  });
});

describe('recheck: an edited ad is refreshed, not expired', () => {
  it('stored photo dead, new alive photo on the page, new price: the row stays active with the page\'s photos and price', async () => {
    const calls: { method: string; url: string }[] = [];
    // only the page's current photos are alive; the stored ones are the tombstone GIF
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch((url) => (PAGE_PHOTOS.includes(url) ? jpegHead() : gifHead()), calls) });
    const w = createMemoryWriter();
    const before = stored({ price_eur: 60_000, photo_urls: [OLD_PHOTO, OLD_PHOTO.replace('801.', '802.')], photo_hash: 'ssid:69999801' });
    const was = before.checked_at; // the memory writer mutates rows in place
    w.rows.set(URLS.flatHxnxd, before);

    const stats = await recheck(f, w, await w.dueForRecheck(10, 3));

    expect(stats).toMatchObject({ checked: 1, alive: 1, expired: 0, photoDead: 0, priceChanged: 1, photosChanged: 1, errors: 0 });
    const row = w.rows.get(URLS.flatHxnxd)!;
    expect(row.status).toBe('active');
    expect(row.price_eur).toBe(52_000);
    expect(row.photo_urls).toEqual(PAGE_PHOTOS);
    expect(row.photo_urls).toHaveLength(MAX_PHOTOS); // same slice the normaliser stores
    expect(row.photo_hash).toBe('ssid:75637961'); // follows the first photo
    expect(row.attributes).toEqual({ rooms: 2, m2: 50 });
    expect(Date.parse(row.checked_at)).toBeGreaterThan(Date.parse(was));
    // the HEAD goes to the PAGE's first photo, never to the stored (dead) one; two requests in all
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([`GET ${URLS.flatHxnxd}`, `HEAD ${PHOTO}`]);
    expect(f.stats.requests).toBe(REQUESTS_PER_RECHECK);
  });

  it('a changed price alone is updated; the photo list is not rewritten', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead) });
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, stored({ price_eur: 55_000 }));
    const patches: unknown[] = [];
    const spy = { ...w, refresh: async (url: string, patch: { price_eur?: number; photo_urls?: string[] }) => (patches.push(patch), w.refresh(url, patch)) };

    const stats = await recheck(f, spy, await w.dueForRecheck(10, 3));

    expect(stats).toMatchObject({ alive: 1, priceChanged: 1, photosChanged: 0 });
    expect(patches).toEqual([{ price_eur: 52_000 }]);
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'active', price_eur: 52_000, photo_urls: PAGE_PHOTOS });
  });

  it('an unchanged ad is only touched: no refresh, same price and photos', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead) });
    const w = createMemoryWriter();
    const before = stored();
    const was = before.checked_at; // the memory writer mutates rows in place
    w.rows.set(URLS.flatHxnxd, before);
    let refreshes = 0;
    const touched: string[] = [];
    const spy = {
      ...w,
      refresh: async () => void refreshes++,
      touch: async (urls: string[]) => {
        touched.push(...urls);
        await w.touch(urls);
      },
    };

    const stats = await recheck(f, spy, await w.dueForRecheck(10, 3));

    expect(stats).toMatchObject({ checked: 1, alive: 1, expired: 0, priceChanged: 0, photosChanged: 0 });
    expect(refreshes).toBe(0);
    expect(touched).toEqual([URLS.flatHxnxd]);
    const row = w.rows.get(URLS.flatHxnxd)!;
    expect(row).toMatchObject({ status: 'active', price_eur: 52_000, photo_urls: PAGE_PHOTOS, photo_hash: 'ssid:75637961' });
    expect(Date.parse(row.checked_at)).toBeGreaterThan(Date.parse(was));
  });

  it('a page without photos expires the row as photo_dead, without a HEAD', async () => {
    const calls: { method: string; url: string }[] = [];
    const noPhotos = DETAIL.replaceAll('i.ss.com/gallery', 'i.ss.com/removed');
    const parsed = parseDetail(noPhotos, URLS.flatHxnxd);
    expect(parsed.photoUrls).toEqual([]);
    expect(parsed.priceText).toContain('52 000');
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead, calls, noPhotos) });
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, stored());

    const stats = await recheck(f, w, await w.dueForRecheck(10, 3));

    expect(stats).toMatchObject({ checked: 1, expired: 1, photoDead: 1, alive: 0, photosChanged: 0 });
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'expired', attributes: { reject_reason: 'photo_dead', rooms: 2 }, photo_urls: PAGE_PHOTOS });
    expect(calls.map((c) => c.method)).toEqual(['GET']);
  });

  it('new photos on the page that are dead on the CDN still expire the row, stored data untouched', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(gifHead) });
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, stored({ price_eur: 60_000, photo_urls: [OLD_PHOTO] }));
    const stats = await recheck(f, w, await w.dueForRecheck(10, 3));
    expect(stats).toMatchObject({ expired: 1, photoDead: 1, alive: 0, priceChanged: 0, photosChanged: 0 });
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'expired', price_eur: 60_000, photo_urls: [OLD_PHOTO], attributes: { reject_reason: 'photo_dead' } });
  });

  it('a price edited out of the playable range expires the row instead of updating it', async () => {
    const cheap = DETAIL.replace(/52 000 €/g, '1 €');
    expect(parseDetail(cheap, URLS.flatHxnxd).priceText).toMatch(/^1 €/);
    const calls: { method: string; url: string }[] = [];
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead, calls, cheap) });
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, stored());
    const stats = await recheck(f, w, await w.dueForRecheck(10, 3));
    expect(stats).toMatchObject({ expired: 1, photoDead: 0, alive: 0, priceChanged: 0 });
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'expired', price_eur: 52_000 });
    expect(w.rows.get(URLS.flatHxnxd)!.attributes).not.toHaveProperty('reject_reason');
    expect(calls.map((c) => c.method)).toEqual(['GET']);
  });

  it('an inconclusive HEAD still takes the page\'s price and photo list', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(() => Promise.reject(new TypeError('fetch failed'))) });
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, stored({ price_eur: 60_000, photo_urls: [OLD_PHOTO] }));
    const stats = await recheck(f, w, await w.dueForRecheck(10, 3));
    expect(stats).toMatchObject({ alive: 1, expired: 0, errors: 1, priceChanged: 1, photosChanged: 1 });
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'active', price_eur: 52_000, photo_urls: PAGE_PHOTOS });
  });

  it('a target without a stored price / photo list on record is verified but never rewritten', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead) });
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, stored({ price_eur: 60_000, photo_urls: [OLD_PHOTO] }));
    const stats = await recheck(f, w, [{ source_url: URLS.flatHxnxd, category: 'flats' }]);
    expect(stats).toMatchObject({ alive: 1, priceChanged: 0, photosChanged: 0 });
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'active', price_eur: 60_000, photo_urls: [OLD_PHOTO] });
  });

  it('dry-run compares but writes nothing', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead) });
    const w = createMemoryWriter();
    const before = stored({ price_eur: 60_000, photo_urls: [OLD_PHOTO] });
    const was = before.checked_at; // the memory writer mutates rows in place
    w.rows.set(URLS.flatHxnxd, before);
    const stats = await recheck(f, w, await w.dueForRecheck(10, 3), { dryRun: true });
    expect(stats).toMatchObject({ alive: 1, priceChanged: 1, photosChanged: 1 });
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'active', price_eur: 60_000, photo_urls: [OLD_PHOTO], checked_at: was });
  });
});

describe('runNight: new listings are HEAD-checked at ingest', () => {
  it('drops a fresh listing with a dead first photo as reject photo_dead (one HEAD per accepted row)', async () => {
    const calls: { method: string; url: string }[] = [];
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(gifHead, calls) });
    const w = createMemoryWriter();
    const report = await runNight(f, w, { categories: ['flats'], limit: 1, skipRechecks: true });

    expect(report.detailPages).toBe(1);
    expect(report.rejected.photo_dead).toBe(1);
    expect(report.new_rows).toBe(0);
    expect(calls.filter((c) => c.method === 'HEAD')).toHaveLength(1);
    const rejected = [...w.rows.values()].filter((r) => r.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reject).toBe('photo_dead');
    expect(report.requests).toBe(f.stats.requests); // HEAD counted against the nightly budget
    expect(report.requests).toBe(report.listPages + report.detailPages + 1);
  });

  it('accepts the same listing when the photo is a real JPEG', async () => {
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead) });
    const w = createMemoryWriter();
    const report = await runNight(f, w, { categories: ['flats'], limit: 1, skipRechecks: true });
    expect(report.new_rows).toBe(1);
    expect(report.rejected.photo_dead).toBeUndefined();
    expect([...w.rows.values()].filter((r) => r.status === 'active')).toHaveLength(1);
  });
});

describe('runNight: wall-clock deadline', () => {
  it('stops taking detail pages when less than the recheck reserve is left, and finishes cleanly', async () => {
    const calls: { method: string; url: string }[] = [];
    // 10 minutes left (< politeness.recheckReserveMs = 30 min): list stage runs, detail stage is cut at once
    const f = new Fetcher({ ...quiet, fetchImpl: fakeFetch(jpegHead, calls), deadlineAt: 10 * 60_000, nowImpl: () => 0 });
    const w = createMemoryWriter();
    const report = await runNight(f, w, { categories: ['flats'], limit: 5 });
    expect(report.listPages).toBeGreaterThan(0);
    expect(report.detailPages).toBe(0);
    expect(report.new_rows).toBe(0);
    expect(report.notes).toMatch(/detail stage cut after 0\//);
    expect(calls.filter((c) => c.method === 'HEAD')).toHaveLength(0);
  });

  it('a deadline hit mid-way still writes the rows accepted so far and records it in notes', async () => {
    let now = 0;
    const calls: { method: string; url: string }[] = [];
    const inner = fakeFetch(jpegHead, calls);
    const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
      const r = await inner(input, init);
      if (init?.method === 'HEAD') now = 5000; // the clock passes the deadline right after the first photo check
      return r;
    }) as typeof fetch;
    const f = new Fetcher({ ...quiet, fetchImpl, deadlineAt: 1000, nowImpl: () => now });
    const w = createMemoryWriter();
    const report = await runNight(f, w, { categories: ['flats'], limit: 3, skipRechecks: true });
    expect(report.detailPages).toBe(1); // second detail page refused by the deadline
    expect(report.new_rows).toBe(1);
    expect([...w.rows.values()].filter((r) => r.status === 'active')).toHaveLength(1);
    expect(report.notes).toMatch(/run deadline reached/);
  });
});
