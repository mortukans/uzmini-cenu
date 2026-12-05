/**
 * Builds and runs one night's job queue (docs/03 "Scheduling", "Order of work"):
 *   1. rechecks of tomorrow's daily-set candidates
 *   2. list pages (all categories, interleaved so one broken tree does not eat the budget)
 *   3. detail pages for new rows that passed the list-stage filter
 *   4. remaining rechecks (cut first if the request budget runs out): first the
 *      known rows whose list row no longer matches what we hold, then the due queue
 * A block signal stops everything and records `blocked_until`.
 *
 * Wall clock: the fetcher carries the run deadline (politeness.runBudgetMs).
 * Stage 3 stops taking new detail pages once less than `recheckReserveMs` is
 * left so stage 4 always runs; stage 4 sizes its batch to the time left; and a
 * DeadlineError anywhere ends the run cleanly (accepted rows are still written,
 * the run row is still finished) instead of the CI job being killed mid-way.
 *
 * Edits: a known URL on a list page used to be "touched" and nothing else, so
 * an ad whose seller changed the price or the photos stayed fresh forever with
 * the old price and dead photo URLs. The list row already carries the price
 * and the thumbnail, so stage 3 compares them with the stored row for free
 * (`listChange`); a changed row is not touched there but rechecked in stage 4,
 * which refreshes or expires it from its detail page.
 */
import { buildListJobs, pageUrl, politeness, type ListJob } from './config.ts';
import { findDuplicate } from './deduper.ts';
import { BlockedError, BudgetExhaustedError, DeadlineError, isPhotoAlive, type Fetcher } from './fetcher.ts';
import { normalise, parsePrice } from './normaliser.ts';
import { parseDetail, parseList } from './parser/ss.ts';
import { checkQuality, listStageReject } from './quality.ts';
import { REQUESTS_PER_RECHECK, recheck } from './rechecker.ts';
import type { ParsedListing, RawListing, RejectCode, ScrapeRunRow, SsCategory, SsRawListRow } from './types.ts';
import type { KnownRow, RecheckTarget, Writer } from './writer.ts';

export interface RunOptions {
  categories?: SsCategory[];
  limit?: number; // max detail fetches (dev: SCRAPER_LIMIT)
  dryRun?: boolean;
  skipRechecks?: boolean;
  log?: (s: string) => void;
  /** dry-run collector */
  onListing?: (l: ParsedListing, verdict: { ok: true } | { ok: false; reject: RejectCode }) => void;
}

export interface RunReport extends ScrapeRunRow {
  listPages: number;
  detailPages: number;
  zeroRowPages: string[];
  /** Rows retired as unverified that turned up on a list page again. */
  revived: number;
  /** Active rows retired because nobody could verify them for politeness.unverifiedAfterDays. */
  unverifiedExpired: number;
  /** Known active rows whose list-page price or thumbnail differed from what we hold (seller edited the ad). */
  changed: number;
  blocked?: { url: string; reason: string };
}

/**
 * Identity of an i.ss.com gallery photo, whatever its size variant. The list
 * thumbnail is `…/378190/75637961.th2.jpg`; the stored photo of the same
 * picture is `…/378190/flats-riga-purvciems-75637961.800.jpg` (detail pages
 * add a name prefix), so the id is the trailing number. null = not a gallery photo.
 */
export function photoId(url: string | null | undefined): string | null {
  return url?.match(/^https?:\/\/i\.ss\.com\/gallery\/(?:[^/?#]+\/)*(?:[^/?#]*-)?(\d+)\.[a-z0-9]+\.jpe?g$/i)?.[1] ?? null;
}

/**
 * Did the seller edit a known ad? Compares tonight's list row with the stored
 * row: a sell price that differs, or a thumbnail that is not the stored first
 * photo (only when both sides have one). Pure; null = no sign of an edit.
 */
export function listChange(row: Pick<SsRawListRow, 'cells' | 'thumbUrl'>, known: Pick<KnownRow, 'price_eur' | 'photo_urls'>): 'price' | 'photo' | null {
  const price = parsePrice(row.cells.at(-1));
  if (price.kind === 'sell' && price.eur !== null && price.eur !== Number(known.price_eur)) return 'price';
  const thumb = photoId(row.thumbUrl);
  const stored = photoId(known.photo_urls?.[0]);
  if (thumb && stored && thumb !== stored) return 'photo';
  return null;
}

export async function runNight(fetcher: Fetcher, writer: Writer, opts: RunOptions = {}): Promise<RunReport> {
  const log = opts.log ?? (() => {});
  const report: RunReport = { source: 'ss', requests: 0, new_rows: 0, updated_rows: 0, expired_rows: 0, rejected: {}, errors: 0, listPages: 0, detailPages: 0, zeroRowPages: [], revived: 0, unverifiedExpired: 0, changed: 0 };
  /** The night ran to its end (or to its request / time budget): safe to retire unverified rows. */
  let healthy = false;
  const bumpReject = (c: string) => (report.rejected[c] = (report.rejected[c] ?? 0) + 1);
  const runId = opts.dryRun ? 0 : await writer.startRun('ss', `categories=${(opts.categories ?? ['all']).join(',')}`);

  try {
    // 0. second-consecutive-night guard
    const blockedUntil = await writer.lastBlockedUntil('ss');
    if (blockedUntil && Date.parse(blockedUntil) > Date.now()) {
      report.notes = `skipped: blocked_until ${blockedUntil}`;
      log(report.notes);
      return report;
    }

    // 1. daily-set candidates first
    if (!opts.skipRechecks && !opts.dryRun) {
      const cands = await writer.dailyCandidates(10);
      if (cands.length) {
        const s = await recheck(fetcher, writer, cands, { log });
        report.expired_rows += s.expired;
        log(`daily candidates rechecked: ${JSON.stringify(s)}`);
      }
    }

    // 2. list pages, round-robin over jobs so every category gets page 1 before anyone gets page 3
    const jobs = buildListJobs(opts.categories);
    const queue: { job: ListJob; page: number }[] = [];
    const maxPages = Math.max(...jobs.map((j) => j.pages));
    for (let p = 1; p <= maxPages; p++) for (const job of jobs) if (p <= job.pages) queue.push({ job, page: p });

    const candidates: RawListing[] = [];
    const seenUrls = new Set<string>();
    const zeroStreak = new Map<string, number>();

    for (const { job, page } of queue) {
      if ((zeroStreak.get(job.url) ?? 0) > 0) continue; // page 1 was empty: unknown slug or index page, skip deeper pages
      const url = pageUrl(job.url, page);
      const r = await fetcher.get(url);
      report.listPages++;
      if (r.status !== 200) {
        report.errors++;
        continue;
      }
      let rows = parseList(r.html);
      if (rows.length === 0) {
        // docs/03: retry once after 60 s (skip the wait in dry-run), then raise parser_zero_rows
        if (!opts.dryRun) {
          const again = await fetcher.get(url, { useCache: false });
          rows = parseList(again.html);
        }
        if (rows.length === 0) {
          zeroStreak.set(job.url, 1);
          report.zeroRowPages.push(url);
          log(`parser_zero_rows ${url}${job.unverified ? ' (unverified slug)' : ''}`);
          continue;
        }
      }
      for (const row of rows) {
        if (seenUrls.has(row.sourceUrl)) continue;
        seenUrls.add(row.sourceUrl);
        const code = listStageReject(parsePrice(row.cells.at(-1)).kind, job.url);
        if (code) {
          bumpReject(code);
          continue;
        }
        candidates.push({ category: job.category, listUrl: job.url, row });
      }
    }
    log(`list stage: ${report.listPages} pages, ${candidates.length} candidate rows`);

    // 3. detail pages for rows we do not have yet
    const known = opts.dryRun ? new Map<string, KnownRow>() : await writer.knownRows(candidates.map((c) => c.row.sourceUrl));
    /** Known active rows the seller edited since we stored them: rechecked in stage 4, not touched here. */
    const changed: RecheckTarget[] = [];
    if (!opts.dryRun) {
      const seenKnown: string[] = [];
      const why = { price: 0, photo: 0 };
      for (const c of candidates) {
        const k = known.get(c.row.sourceUrl);
        if (!k) continue;
        const change = k.status === 'active' ? listChange(c.row, k) : null;
        if (change) {
          why[change]++;
          changed.push({ source_url: k.source_url, category: k.category, photo_urls: k.photo_urls, price_eur: k.price_eur });
        } else seenKnown.push(c.row.sourceUrl);
      }
      await writer.touch(seenKnown);
      // on a list page tonight = alive: undo an earlier "unverified" retirement
      report.revived = await writer.revive(seenKnown);
      if (report.revived) log(`revived ${report.revived} listings that were retired as unverified`);
      report.changed = changed.length;
      if (changed.length) log(`changed on list pages: ${changed.length} known rows (price ${why.price}, photo ${why.photo})`);
    }
    // round-robin across categories so a small --limit still yields a mix
    const freshAll = candidates.filter((c) => !known.has(c.row.sourceUrl));
    const byCat = new Map<string, typeof freshAll>();
    for (const c of freshAll) byCat.set(c.category, [...(byCat.get(c.category) ?? []), c]);
    const fresh: typeof freshAll = [];
    for (let i = 0; byCat.size && fresh.length < freshAll.length; i++) for (const q of byCat.values()) { const c = q[i]; if (c) fresh.push(c); }
    const detailBudget = Math.min(opts.limit ?? politeness.detailBudget, politeness.detailBudget);
    const accepted: ParsedListing[] = [];
    const activeByCat = new Map<SsCategory, Awaited<ReturnType<Writer['activeCandidates']>>>();
    let deadlineHit: DeadlineError | undefined;

    const detailLoop = async () => {
    for (const c of fresh.slice(0, detailBudget)) {
      if (!opts.skipRechecks && fetcher.timeLeftMs < politeness.recheckReserveMs) {
        // leave the reserve for stage 4: expiry matters more than more rows
        report.notes = `detail stage cut after ${report.detailPages}/${Math.min(fresh.length, detailBudget)}: ${Math.round(fetcher.timeLeftMs / 60_000)} min left`;
        log(report.notes);
        break;
      }
      const r = await fetcher.get(c.row.sourceUrl);
      report.detailPages++;
      if (r.status === 404) {
        bumpReject('gone_before_fetch');
        continue;
      }
      if (r.status !== 200) {
        report.errors++;
        continue;
      }
      c.detail = parseDetail(r.html, c.row.sourceUrl);
      if (c.detail.notFound) {
        bumpReject('gone_before_fetch');
        continue;
      }
      const listing = normalise(c);
      const q = checkQuality(listing);
      if (!q.ok) {
        bumpReject(q.reject);
        opts.onListing?.(listing, { ok: false, reject: q.reject });
        if (!opts.dryRun) await writer.writeRejected(listing, q.reject);
        continue;
      }
      if (!opts.dryRun) {
        if (!activeByCat.has(c.category)) activeByCat.set(c.category, await writer.activeCandidates(c.category));
        const dup = findDuplicate(q.listing, [...activeByCat.get(c.category)!, ...accepted.filter((a) => a.category === c.category).map(asExisting)]);
        if (dup.dup) {
          bumpReject(dup.code);
          await writer.writeRejected(q.listing, dup.code, dup.of);
          opts.onListing?.(q.listing, { ok: false, reject: dup.code });
          continue;
        }
      }
      // Photo liveness: SS removes an ad's photos first and the CDN then serves a
      // 1×1 GIF with HTTP 200, so one HEAD of the first photo per accepted row.
      const photo = q.listing.photo_urls[0];
      if (photo) {
        let photoOk: boolean | null;
        try {
          photoOk = isPhotoAlive(await fetcher.head(photo));
        } catch (e) {
          if (e instanceof BlockedError || e instanceof BudgetExhaustedError || e instanceof DeadlineError) throw e;
          photoOk = null; // inconclusive (network): keep the row, the recheck catches it later
        }
        if (photoOk === false) {
          bumpReject('photo_dead');
          opts.onListing?.(q.listing, { ok: false, reject: 'photo_dead' });
          if (!opts.dryRun) await writer.writeRejected(q.listing, 'photo_dead');
          continue;
        }
      }
      accepted.push(q.listing);
      opts.onListing?.(q.listing, { ok: true });
    }
    };
    try {
      await detailLoop();
    } catch (e) {
      if (!(e instanceof DeadlineError)) throw e;
      deadlineHit = e; // rows accepted so far are written below
    }
    if (!opts.dryRun && accepted.length) {
      const w = await writer.upsertActive(accepted);
      report.new_rows += w.inserted;
      report.updated_rows += w.updated + candidates.length - fresh.length;
    } else report.new_rows = accepted.length;
    if (deadlineHit) throw deadlineHit;

    // 4. remaining rechecks: bounded by the request budget AND the time left
    if (!opts.skipRechecks && !opts.dryRun) {
      // each recheck may cost two requests (detail page + photo HEAD)
      const byRequests = Math.floor((fetcher.remainingBudget - 5) / REQUESTS_PER_RECHECK);
      const msPerRecheck = politeness.intervalMs + politeness.headIntervalMs + 1500; // + typical latency
      const byTime = Number.isFinite(fetcher.timeLeftMs) ? Math.floor((fetcher.timeLeftMs - 60_000) / msPerRecheck) : Infinity;
      const slots = Math.max(0, Math.min(politeness.recheckBudget, byRequests, byTime));
      // rows the list stage saw change go first, inside the same budget
      const front = changed.slice(0, Math.min(politeness.changedRecheckCap, slots));
      const frontUrls = new Set(front.map((t) => t.source_url));
      const due = (await writer.dueForRecheck(slots - front.length, politeness.recheckAfterDays)).filter((t) => !frontUrls.has(t.source_url));
      if (changed.length) log(`changed rows: ${front.length}/${changed.length} queued for recheck tonight (cap ${politeness.changedRecheckCap}, slots ${slots})`);
      if (front.length + due.length) {
        log(`recheck stage: ${front.length} changed + ${due.length} due (budget ${byRequests}, time ${byTime})`);
        const s = await recheck(fetcher, writer, [...front, ...due], { log });
        report.expired_rows += s.expired;
        report.errors += s.errors;
        log(`rechecked: ${JSON.stringify(s)}`);
      }
    }
    healthy = true;
  } catch (e) {
    if (e instanceof BlockedError) {
      report.blocked = { url: e.url, reason: e.reason };
      report.blocked_until = new Date(Date.now() + politeness.blockHours * 3600_000).toISOString();
      report.notes = `BLOCKED: ${e.reason} on ${e.url}. Hard stop; no retries, no IP change.`;
      log(report.notes);
    } else if (e instanceof BudgetExhaustedError || e instanceof DeadlineError) {
      healthy = true; // ran out of budget, not out of luck
      report.notes = `${report.notes ? `${report.notes}; ` : ''}${e.message}`;
      log(e.message);
    } else {
      report.errors++;
      report.notes = `crash: ${(e as Error).message}`;
      throw e;
    }
  } finally {
    report.requests = fetcher.stats.requests;
    report.errors += fetcher.stats.errors;
    if (fetcher.latencyDegraded()) report.notes = `${report.notes ?? ''} latency_degraded`.trim();
    // Retire what could not be verified. Only after a full run over every category
    // (a partial run never touched the other categories' rows), never after a block
    // or a crash, and never fatal: the run row below must still be written.
    if (!opts.dryRun && healthy && !opts.skipRechecks && !opts.categories) {
      try {
        report.unverifiedExpired = await writer.expireUnverified(politeness.unverifiedAfterDays);
        if (report.unverifiedExpired) log(`retired ${report.unverifiedExpired} listings unverified for ${politeness.unverifiedAfterDays} d`);
      } catch (e) {
        report.errors++;
        log(`expireUnverified failed: ${(e as Error).message}`);
      }
    }
    if (report.revived || report.unverifiedExpired) {
      report.notes = `${report.notes ? `${report.notes}; ` : ''}revived=${report.revived} unverified_expired=${report.unverifiedExpired}`;
    }
    if (report.changed) report.notes = `${report.notes ? `${report.notes}; ` : ''}changed=${report.changed}`;
    if (!opts.dryRun) {
      const { listPages: _l, detailPages: _d, zeroRowPages: _z, blocked: _b, revived: _r, unverifiedExpired: _u, changed: _c, ...row } = report;
      await writer.finishRun(runId, row);
    }
  }
  return report;
}

/** Let freshly accepted rows of this run participate in dedupe against each other. */
function asExisting(l: ParsedListing) {
  return { id: -1, source_url: l.source_url, category: l.category, price_eur: l.price_eur ?? 0, photo_hash: null, photo_urls: l.photo_urls, attributes: l.attributes, title_hint: l.title_hint };
}

export const listRowsToCandidates = (category: SsCategory, listUrl: string, rows: SsRawListRow[]): RawListing[] => rows.map((row) => ({ category, listUrl, row }));
