-- 28 price cap (D-1, decision by Mārtiņš): the game caps every guess at
-- 999 999 € (6 reels / 6 keypad digits). A listing priced above that can never
-- be guessed correctly on the slot machine, so it must not reach a round at all.
--
-- Both selection predicates get the same clause: `price_eur between 1 and
-- 999 999`. This covers every mode in one place —
--   • private.pick_listings      → solo (get_rounds), daily (build via rpc),
--                                   duel (invite_duel), room (start_room)
--   • private.listings_filtered  → free play / streak (get_rounds_filtered),
--                                   count_listings, car make/model lists
-- The daily is assembled in the build-daily edge function, which queries
-- listings directly; that query carries the same `.lte('price_eur', 999999)`
-- bound (supabase/functions/build-daily/index.ts), so the daily set, its
-- context_prices and the share text never hold a price ≥ 1 000 000 €.
--
-- Rebuilt verbatim from the latest definitions (pick_listings: 24; the price
-- clause is additive, so the partial indexes on (category, price_eur) stay
-- usable), with only the new predicate added.

create or replace function private.pick_listings(p_category text, p_region text, p_n int,
                                                  p_exclude bigint[] default '{}')
returns setof public.listings language sql stable security definer set search_path = public as $$
  -- random() over the fresh index range is fine at 50k rows
  select * from listings l
  where l.status = 'active'
    and l.checked_at > now() - interval '72 hours'
    and (p_category is null or p_category = 'all' or l.category = p_category)
    and (p_region is null or p_region = 'latvia' or l.region = p_region)
    and not (l.id = any(coalesce(p_exclude, '{}')))
    and l.quality >= 0
    and coalesce(array_length(l.photo_urls, 1), 0) >= 1
    and coalesce(l.attributes ->> 'reject_reason', '') <> 'photo_dead'
    and l.price_eur between 1 and 999999   -- D-1: 999 999 € is the max price in the game
  order by random()
  limit p_n
$$;

revoke all on function private.pick_listings(text, text, int, bigint[]) from public;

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
    and l.price_eur between 1 and 999999   -- D-1: 999 999 € is the max price in the game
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
