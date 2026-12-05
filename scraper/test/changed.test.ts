/**
 * Edits spotted on the list stage. A known URL on a list page used to be only
 * "touched", so an ad whose seller changed the price or the photos stayed fresh
 * with the old price and dead photo URLs. The list row carries the price and
 * the thumbnail: a known active row that no longer matches is rechecked the
 * same night (front of the recheck queue) instead of being touched.
 * No network: injected fetch.
 */
import { describe, expect, it } from 'vitest';
import { politeness } from '../src/config.ts';
import { Fetcher } from '../src/fetcher.ts';
import { MAX_PHOTOS } from '../src/normaliser.ts';
import { parseDetail, parseList } from '../src/parser/ss.ts';
import { REQUESTS_PER_RECHECK } from '../src/rechecker.ts';
import { listChange, photoId, runNight } from '../src/scheduler.ts';
import { createMemoryWriter } from '../src/writer.ts';
import { URLS, fixture } from './helpers.ts';

const quiet = { cacheDir: null, intervalMs: 0, jitterMs: 0, headIntervalMs: 0, sleepImpl: async () => {} } as const;
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

const LIST = fixture('flats/list-purvciems.html');
const DETAIL = fixture('flats/detail-hxnxd.html'); // hxnxd: 52 000 €, first photo …-75637961.800.jpg
const PAGE_PHOTOS = parseDetail(DETAIL, URLS.flatHxnxd).photoUrls.slice(0, MAX_PHOTOS);
/** hxnxd as the list fixture shows it: price cell '52,000 €', thumb …/75637961.th2.jpg */
const LIST_ROW = parseList(LIST).find((r) => r.sourceUrl === URLS.flatHxnxd)!;
const OTHER = 'https://www.ss.com/msg/lv/real-estate/flats/riga/purvciems/aemdn.html'; // first row of the list fixture: 68,000 €, thumb …/77430610.th2.jpg
const OTHER_PHOTO = 'https://i.ss.com/gallery/8/1549/387154/flats-riga-purvciems-77430610.800.jpg';
const OFF_LIST = 'https://www.ss.com/msg/lv/real-estate/flats/riga/centre/zzzzz.html';
const OLD_PHOTO = 'https://i.ss.com/gallery/8/1400/349999/flats-riga-purvciems-69999801.800.jpg';

const row = (source_url: string, over: Record<string, unknown> = {}) => ({
  source: 'ss', source_url, category: 'flats' as const, price_eur: 52_000, region: 'riga', location: 'Purvciems',
  attributes: { rooms: 2, m2: 50 }, title_hint: null, photo_urls: [...PAGE_PHOTOS], photo_hash: null, status: 'active' as const,
  checked_at: daysAgo(1), ...over,
});

/** List URLs answer with the flats list fixture, every detail page with the hxnxd fixture, photo HEADs with a live JPEG. */
function site(calls: { method: string; url: string }[] = []) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ method: init?.method ?? 'GET', url });
    if (url.startsWith('https://i.ss.com/')) return new Response(null, { status: 200, headers: { 'content-type': 'image/jpeg', 'content-length': '48213' } });
    if (url.includes('/zzzzz.html')) return new Response('<html>sludinājums nav atrasts</html>', { status: 404 });
    if (url.includes('/msg/')) return new Response(DETAIL, { status: 200 });
    return new Response(LIST, { status: 200 });
  }) as typeof fetch;
}
const detailGets = (calls: { method: string; url: string }[]) => calls.filter((c) => c.method === 'GET' && c.url.includes('/msg/')).map((c) => c.url);

describe('photoId', () => {
  it('is the same for the list thumbnail and the stored photo of one picture', () => {
    expect(photoId('https://i.ss.com/gallery/8/1513/378190/75637961.th2.jpg')).toBe('75637961');
    expect(photoId('https://i.ss.com/gallery/8/1513/378190/flats-riga-purvciems-75637961.800.jpg')).toBe('75637961');
    expect(photoId('https://i.ss.com/gallery/8/1513/378190/flats-riga-purvciems-75637961.t.jpg')).toBe('75637961');
    expect(photoId(LIST_ROW.thumbUrl)).toBe(photoId(PAGE_PHOTOS[0]));
  });

  it('ignores digits in the name prefix and tells two pictures apart', () => {
    expect(photoId('https://i.ss.com/gallery/8/1543/385534/volkswagen-golf-7-77106704.800.jpg')).toBe('77106704');
    expect(photoId('https://i.ss.com/gallery/5/988/246867/home-stuff-furniture-interior-chairs-49373310.800.jpg')).toBe('49373310');
    expect(photoId(PAGE_PHOTOS[0])).not.toBe(photoId(PAGE_PHOTOS[1]));
  });

  it('is null for anything that is not a gallery photo', () => {
    for (const u of [undefined, null, '', 'https://i.ss.com/img/nophoto.gif', 'https://example.com/gallery/8/1/2/123.800.jpg', 'https://i.ss.com/gallery/8/1/2/photo.jpg', 'not a url']) {
      expect(photoId(u)).toBeNull();
    }
  });
});

describe('listChange', () => {
  const known = { price_eur: 52_000, photo_urls: PAGE_PHOTOS };

  it('null when the list row shows the stored price and the stored first photo', () => {
    expect(listChange(LIST_ROW, known)).toBeNull();
  });

  it('price: the list price is a sell price that differs from the stored one', () => {
    expect(listChange(LIST_ROW, { ...known, price_eur: 60_000 })).toBe('price');
    expect(listChange({ cells: ['2', '50', '49,500 €'], thumbUrl: LIST_ROW.thumbUrl }, known)).toBe('price');
  });

  it('a list price that is not a sell price proves nothing', () => {
    for (const cell of ['', '-', 'pērku', '350 €/mēn.', 'vienojoties']) {
      expect(listChange({ cells: ['2', '50', cell], thumbUrl: LIST_ROW.thumbUrl }, known)).toBeNull();
    }
    expect(listChange({ cells: [], thumbUrl: LIST_ROW.thumbUrl }, known)).toBeNull();
  });

  it('photo: the thumbnail is another picture than the stored first photo', () => {
    expect(listChange(LIST_ROW, { ...known, photo_urls: [OLD_PHOTO, ...PAGE_PHOTOS] })).toBe('photo');
    // only the FIRST stored photo counts: it is the one the app shows
    expect(listChange(LIST_ROW, { ...known, photo_urls: [PAGE_PHOTOS[1]!, PAGE_PHOTOS[0]!] })).toBe('photo');
  });

  it('photos are compared only when both sides have one', () => {
    expect(listChange({ cells: LIST_ROW.cells }, known)).toBeNull(); // no thumbnail on the list row
    expect(listChange({ cells: LIST_ROW.cells, thumbUrl: 'https://i.ss.com/img/nophoto.gif' }, known)).toBeNull();
    expect(listChange(LIST_ROW, { ...known, photo_urls: [] })).toBeNull(); // nothing stored
  });
});

describe('runNight: a known row that changed on the list is rechecked the same night', () => {
  it('list price differs: the row is rechecked and refreshed from its page in the same run', async () => {
    const calls: { method: string; url: string }[] = [];
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, row(URLS.flatHxnxd, { price_eur: 60_000 })); // list + page say 52 000
    w.rows.set(OTHER, row(OTHER, { price_eur: 68_000, photo_urls: [OTHER_PHOTO] })); // matches its list row

    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: site(calls) }), w, { categories: ['flats'], limit: 0 });

    expect(report.changed).toBe(1);
    expect(detailGets(calls)).toEqual([URLS.flatHxnxd]); // verified fresh a day ago, yet rechecked tonight
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'active', price_eur: 52_000, photo_urls: PAGE_PHOTOS });
    expect(Date.parse(w.rows.get(URLS.flatHxnxd)!.checked_at)).toBeGreaterThan(Date.now() - 60_000);
    expect(report.notes).toMatch(/changed=1/);
    expect(w.runs.at(-1)).not.toHaveProperty('changed'); // report-only field, never reaches scrape_runs
    expect(w.runs.at(-1)!.notes).toMatch(/changed=1/);
  });

  it('thumbnail is another picture: the row is rechecked and gets the page\'s photo list', async () => {
    const calls: { method: string; url: string }[] = [];
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, row(URLS.flatHxnxd, { photo_urls: [OLD_PHOTO] })); // price still right

    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: site(calls) }), w, { categories: ['flats'], limit: 0 });

    expect(report.changed).toBe(1);
    expect(detailGets(calls)).toEqual([URLS.flatHxnxd]);
    expect(calls.filter((c) => c.method === 'HEAD').map((c) => c.url)).toEqual([PAGE_PHOTOS[0]]); // never the stored, dead one
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'active', price_eur: 52_000, photo_urls: PAGE_PHOTOS, photo_hash: 'ssid:75637961' });
  });

  it('a known unchanged row is only touched: no detail fetch, nothing rewritten', async () => {
    const calls: { method: string; url: string }[] = [];
    const w = createMemoryWriter();
    const before = row(OTHER, { price_eur: 68_000, photo_urls: [OTHER_PHOTO] });
    const was = before.checked_at; // the memory writer mutates rows in place
    w.rows.set(OTHER, before);

    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: site(calls) }), w, { categories: ['flats'], limit: 0 });

    expect(report.changed).toBe(0);
    expect(detailGets(calls)).toEqual([]);
    expect(calls.filter((c) => c.method === 'HEAD')).toHaveLength(0);
    expect(w.rows.get(OTHER)).toMatchObject({ status: 'active', price_eur: 68_000, photo_urls: [OTHER_PHOTO] });
    expect(Date.parse(w.rows.get(OTHER)!.checked_at)).toBeGreaterThan(Date.parse(was));
    expect(report.notes ?? '').not.toMatch(/changed=/);
  });

  it('changed rows go ahead of the due queue and count against the same budget', async () => {
    // how many requests the list stage alone costs
    const probe = new Fetcher({ ...quiet, fetchImpl: site() });
    await runNight(probe, createMemoryWriter(), { categories: ['flats'], limit: 0, skipRechecks: true });

    const calls: { method: string; url: string }[] = [];
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, row(URLS.flatHxnxd, { price_eur: 60_000 }));
    const stale = row(OFF_LIST, { checked_at: daysAgo(5) }); // due for a recheck, its page is a 404
    const was = stale.checked_at; // the memory writer mutates rows in place
    w.rows.set(OFF_LIST, stale);
    // room for exactly one recheck after the list stage (the scheduler keeps 5 requests in hand)
    const f = new Fetcher({ ...quiet, fetchImpl: site(calls), budget: probe.stats.requests + 5 + REQUESTS_PER_RECHECK });

    const report = await runNight(f, w, { categories: ['flats'], limit: 0 });

    expect(report.changed).toBe(1);
    expect(detailGets(calls)).toEqual([URLS.flatHxnxd]); // the one slot went to the changed row
    expect(w.rows.get(URLS.flatHxnxd)!.price_eur).toBe(52_000);
    expect(w.rows.get(OFF_LIST)).toMatchObject({ status: 'active', checked_at: was });
    expect(report.expired_rows).toBe(0);
  });

  it('a changed row is never touched by the list stage: with no recheck it keeps its old checked_at', async () => {
    const calls: { method: string; url: string }[] = [];
    const w = createMemoryWriter();
    const before = row(URLS.flatHxnxd, { price_eur: 60_000 });
    const was = before.checked_at; // the memory writer mutates rows in place
    w.rows.set(URLS.flatHxnxd, before);
    w.rows.set(OTHER, row(OTHER, { price_eur: 68_000, photo_urls: [OTHER_PHOTO] }));

    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: site(calls) }), w, { categories: ['flats'], limit: 0, skipRechecks: true });

    expect(report.changed).toBe(1);
    expect(detailGets(calls)).toEqual([]);
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ price_eur: 60_000, checked_at: was }); // not passed off as verified
    expect(Date.parse(w.rows.get(OTHER)!.checked_at)).toBeGreaterThan(Date.parse(was)); // the unchanged one is
  });

  it('only ACTIVE known rows count as changed; a rejected or expired one is left as it was', async () => {
    const calls: { method: string; url: string }[] = [];
    const w = createMemoryWriter();
    w.rows.set(URLS.flatHxnxd, row(URLS.flatHxnxd, { price_eur: 60_000, status: 'rejected' }));
    w.rows.set(OTHER, row(OTHER, { price_eur: 1, photo_urls: [OLD_PHOTO], status: 'expired' }));

    const report = await runNight(new Fetcher({ ...quiet, fetchImpl: site(calls) }), w, { categories: ['flats'], limit: 0 });

    expect(report.changed).toBe(0);
    expect(detailGets(calls)).toEqual([]);
    expect(w.rows.get(URLS.flatHxnxd)).toMatchObject({ status: 'rejected', price_eur: 60_000 });
    expect(w.rows.get(OTHER)).toMatchObject({ status: 'expired', price_eur: 1 });
  });

  it('queues at most politeness.changedRecheckCap changed rows a night', async () => {
    const cap = politeness.changedRecheckCap;
    politeness.changedRecheckCap = 2;
    try {
      const calls: { method: string; url: string }[] = [];
      const w = createMemoryWriter();
      const onList = parseList(LIST).slice(0, 5).map((r) => r.sourceUrl);
      for (const u of onList) w.rows.set(u, row(u, { price_eur: 1_234_567 })); // none of the list prices
      const report = await runNight(new Fetcher({ ...quiet, fetchImpl: site(calls) }), w, { categories: ['flats'], limit: 0 });
      expect(report.changed).toBe(5); // all found …
      expect(detailGets(calls)).toEqual(onList.slice(0, 2)); // … two rechecked tonight, in list order
      expect(report.notes).toMatch(/changed=5/);
    } finally {
      politeness.changedRecheckCap = cap;
    }
  });
});
