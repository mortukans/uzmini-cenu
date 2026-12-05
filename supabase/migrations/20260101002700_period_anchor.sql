-- 27 period filter anchored to the data, not to the wall clock.
--
-- private.listings_filtered (25) answered "published in the last 24 h / 7 d /
-- 30 d" with `first_seen_at > now() - interval`. But the pool only moves once a
-- day: the scraper runs at 18:00 UTC and the newest ad it stores was published
-- shortly before that. From then on the "24 h" window keeps sliding forward
-- over a pool that stands still, so it drains hour by hour — by the next
-- evening `count_listings(…, '24h')` was down to a handful ("2 listings
-- match") and the app disabled the play tiles, although nothing about the pool
-- had changed since the morning.
--
-- What the player means by "last 24 h" is "the newest day of ads you have".
-- So the window is now measured back from the newest publication date we hold
-- (max(first_seen_at) over active rows) instead of from now(): '24h' = the
-- 24 hours up to the newest ad, and likewise '7d' / '30d'. The answer no
-- longer depends on what time of day the player opens the app, only on the
-- scraper's last run. If the scraper stops for days the windows keep their
-- size and simply stay where the data ends, instead of emptying.
--
-- least(now(), …): first_seen_at is the "Datums" value parsed from the ad
-- page; should a row ever carry a date in the future, the anchor falls back to
-- now() (= the behaviour of migration 25) instead of pushing every window past
-- the real data.
--
-- Cost: the anchor is an uncorrelated scalar subquery, planned once per
-- statement as an InitPlan and answered from the first entry of
-- listings_published_idx (first_seen_at desc where status = 'active') — a
-- single index probe. The function stays a plain SQL table function (stable,
-- no security definer, no SET), so it is still inlined into every caller and
-- the partial indexes stay usable. Signature and every other predicate are
-- unchanged from migration 25; 'all' (or null) never evaluates the period arm.

create or replace function private.listings_filtered(p_category text, p_region text, p_period text,
                                                     p_make text, p_model text)
returns setof public.listings language sql stable as $$
  select l.* from public.listings l
  where l.status = 'active'
    and l.checked_at > now() - interval '72 hours'
    and (p_category is null or p_category = 'all' or l.category = p_category)
    and (p_region is null or p_region = 'latvia' or l.region = p_region)
    and l.quality >= 0
    and coalesce(array_length(l.photo_urls, 1), 0) >= 1
    and coalesce(l.attributes ->> 'reject_reason', '') <> 'photo_dead'
    and (coalesce(p_period, 'all') = 'all'
         or l.first_seen_at > least(now(), (select max(a.first_seen_at) from public.listings a
                                            where a.status = 'active'))
                              - case p_period when '24h' then interval '24 hours'
                                              when '7d'  then interval '7 days'
                                              when '30d' then interval '30 days' end)
    and (p_category is distinct from 'cars' or p_make is null
         or lower(l.attributes ->> 'make') = lower(p_make))
    and (p_category is distinct from 'cars' or p_make is null or p_model is null
         or lower(l.attributes ->> 'model') = lower(p_model))
$$;

revoke all on function private.listings_filtered(text, text, text, text, text) from public;
