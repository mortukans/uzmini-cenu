/**
 * Rechecks (docs/03): re-fetch active listings whose `checked_at` is older
 * than 3 d (most recently verified first), plus the rows the list stage saw
 * change tonight. 404 or "sludinājums nav atrasts" → expired; an alive page is
 * the truth about the ad and the row is brought in line with it.
 *
 * Sellers edit ads: a new price, new photos (new i.ss.com URLs — the old ones
 * then answer 200 with a 1×1 GIF and the app rendered a blank box). So on an
 * alive page with a sell price:
 *   - price: the page's price replaces the stored one when it differs;
 *   - photos: the page's photo list (same slice the normaliser stores) replaces
 *     the stored one when it differs, after one HEAD of the PAGE's first photo.
 *     SS also removes an ad's photos before the ad itself, so a page without
 *     photos, or whose first photo is dead on the CDN, still expires the row
 *     with `attributes.reject_reason = 'photo_dead'`.
 * A row that needed no correction is only touched (checked_at). Each target
 * costs at most two requests of the budget: the page and the photo HEAD.
 */
import { politeness } from './config.ts';
import { BlockedError, BudgetExhaustedError, DeadlineError, isPhotoAlive, type Fetcher } from './fetcher.ts';
import { MAX_PHOTOS, parsePrice } from './normaliser.ts';
import { detailIsGone, parseDetail } from './parser/ss.ts';
import { THRESHOLDS } from './quality.ts';
import type { RecheckTarget, RefreshPatch, Writer } from './writer.ts';

export interface RecheckStats {
  checked: number;
  expired: number;
  /** Subset of `expired`: page alive, no photos or first photo dead on the CDN. */
  photoDead: number;
  /** Page alive and playable; includes the rows counted in priceChanged / photosChanged. */
  alive: number;
  errors: number;
  /** Subset of `alive`: the page's price differed from the stored one and replaced it. */
  priceChanged: number;
  /** Subset of `alive`: the page's photo list differed from the stored one and replaced it. */
  photosChanged: number;
}

/** Requests one recheck may cost: the detail page plus the photo HEAD. */
export const REQUESTS_PER_RECHECK = 2;

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export async function recheck(
  fetcher: Fetcher,
  writer: Writer,
  targets: RecheckTarget[],
  opts: { log?: (s: string) => void; dryRun?: boolean } = {},
): Promise<RecheckStats> {
  const log = opts.log ?? (() => {});
  const stats: RecheckStats = { checked: 0, expired: 0, photoDead: 0, alive: 0, errors: 0, priceChanged: 0, photosChanged: 0 };
  const alive: string[] = [];
  const refreshed: { url: string; patch: RefreshPatch }[] = [];
  const gone: string[] = [];
  const photoDead: string[] = [];
  try {
    for (const t of targets) {
      let r;
      try {
        r = await fetcher.get(t.source_url, { useCache: false });
      } catch (e) {
        if (e instanceof BlockedError || e instanceof BudgetExhaustedError || e instanceof DeadlineError) throw e;
        stats.errors++;
        continue;
      }
      stats.checked++;
      // a redirect away from the ad (e.g. to the list) also means gone
      const redirected = r.status >= 300 && r.status < 400;
      if (detailIsGone(r.status, r.html) || redirected) {
        gone.push(t.source_url);
        stats.expired++;
        log(`expired ${t.source_url} (${redirected ? `redirect ${r.location}` : r.status})`);
        continue;
      }
      const d = parseDetail(r.html, t.source_url);
      const p = parsePrice(d.priceText);
      if (p.kind !== 'sell' || p.eur === null) {
        gone.push(t.source_url); // became rent/buy/no price: not playable any more
        stats.expired++;
        continue;
      }
      // an edit can also move the price out of the playable range (same bounds as at ingest)
      const range = THRESHOLDS[t.category];
      if (p.eur < range.min || p.eur > range.max) {
        gone.push(t.source_url);
        stats.expired++;
        log(`expired ${t.source_url} (price ${p.eur} outside ${range.min}..${range.max})`);
        continue;
      }
      // Photos: the page's list is the truth; the stored one may predate an edit.
      const pagePhotos = d.photoUrls.slice(0, MAX_PHOTOS);
      const photo = pagePhotos[0];
      if (!photo) {
        photoDead.push(t.source_url);
        stats.expired++;
        stats.photoDead++;
        log(`expired ${t.source_url} (no photos on page)`);
        continue;
      }
      try {
        if (!isPhotoAlive(await fetcher.head(photo))) {
          photoDead.push(t.source_url);
          stats.expired++;
          stats.photoDead++;
          log(`expired ${t.source_url} (photo_dead ${photo})`);
          continue;
        }
      } catch (e) {
        if (e instanceof BlockedError || e instanceof BudgetExhaustedError || e instanceof DeadlineError) throw e;
        stats.errors++; // network hiccup: inconclusive, the page itself was alive and still names its photos
      }
      const patch: RefreshPatch = {};
      if (t.price_eur != null && Number(t.price_eur) !== p.eur) {
        patch.price_eur = p.eur;
        stats.priceChanged++;
      }
      if (t.photo_urls != null && !sameList(t.photo_urls, pagePhotos)) {
        patch.photo_urls = pagePhotos;
        stats.photosChanged++;
      }
      if (patch.price_eur !== undefined || patch.photo_urls) {
        refreshed.push({ url: t.source_url, patch });
        log(`refreshed ${t.source_url} (${[patch.price_eur !== undefined ? `price ${t.price_eur} -> ${p.eur}` : '', patch.photo_urls ? `photos ${t.photo_urls?.[0] ?? 'none'} -> ${photo}` : ''].filter(Boolean).join(', ')})`);
      } else alive.push(t.source_url);
      stats.alive++;
    }
  } finally {
    if (!opts.dryRun) {
      await writer.touch(alive);
      for (const r of refreshed) await writer.refresh(r.url, r.patch);
      await writer.expire(gone);
      await writer.expirePhotoDead(photoDead);
    }
  }
  return stats;
}

export const recheckDefaults = { limit: politeness.recheckBudget, olderThanDays: politeness.recheckAfterDays };
