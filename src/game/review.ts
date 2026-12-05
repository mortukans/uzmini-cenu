/**
 * Review row / sheet items (`ReviewItem`) for the session review list, built
 * from a session `Outcome` (free play, streak, a just-finished daily) or from a
 * `StoredOutcome` (a daily result restored from local storage). Pure, so both
 * builders are unit-tested; used by src/ui/screens/SessionSummary.tsx and
 * app/daily/result.tsx.
 */
import type { ReviewItem } from '../ui/components/ListingReviewSheet';
import { headerFor } from './listingHeader';
import type { Outcome } from './machine';
import type { StoredOutcome } from './storage';

export type ReviewT = (k: string, opts?: Record<string, unknown>) => string;

/** Session `Outcome` → review item: header via `headerFor`, every photo, attributes for the chips. */
export function reviewItemForOutcome(o: Outcome, t: ReviewT): ReviewItem {
  const h = headerFor(o.round, t);
  return {
    id: o.round.id,
    category: o.round.category,
    title: h.title,
    subtitle: h.subtitle,
    photoUrls: o.round.photo_urls ?? [],
    attributes: o.round.attributes,
    guess: o.guess,
    price: o.price,
    score: o.score,
    cell: o.cell,
    sourceUrl: o.sourceUrl,
    source: o.round.source,
    roundNo: o.roundNo,
  };
}

/**
 * `StoredOutcome` → review item. Since 0.2.1 the record carries category,
 * attributes and photos, so the header is the free-play one (`BMW 320 · Rīga`).
 * Records written by older builds have none of those: the title falls back to
 * the location, then the title hint, then the round label — the ad's own
 * description (`title_hint`) is never the title when a location exists.
 */
export function reviewItemForStored(o: StoredOutcome, t: ReviewT): ReviewItem {
  const photoUrls = o.photo_urls?.length ? o.photo_urls : o.thumb ? [o.thumb] : [];
  const base = {
    id: o.listing_id, photoUrls, guess: o.guess, price: o.price, score: o.score, cell: o.cell,
    sourceUrl: o.source_url, roundNo: o.round_no,
  };
  if (o.category) {
    const attributes = o.attributes ?? {};
    const h = headerFor({ category: o.category, attributes, location: o.location }, t);
    return { ...base, category: o.category, title: h.title, subtitle: h.subtitle, attributes };
  }
  return { ...base, title: o.location ?? o.title_hint ?? t('round.round_n', { n: o.round_no }), subtitle: null };
}
