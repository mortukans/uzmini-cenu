-- 26 listing hygiene: keep the pool the size the scraper can actually verify.
--
-- Background (Dec 2026): 45k rows were `active` but only 6.6k had been verified
-- in the last 72 h (the only ones pick_listings serves). The nightly recheck
-- re-verified ~500 rows while ~550 new ones arrived, so the unverified pile only
-- grew; the "due for recheck" query (status = 'active' order by checked_at) had
-- no matching index and started hitting the statement timeout, which skipped the
-- expiry stage on those nights. Separately, cron.job_run_details had grown to
-- half the database because sweep-deadlines runs every 10 s.
--
--   1. index for the recheck query
--   2. expire_unverified(): active rows nobody could verify for N days stop
--      being `active`. They are marked, not judged: attributes.expire_reason =
--      'unverified', and checked_at keeps the last time the ad was really seen.
--   3. revive_listings(): an "unverified" row that shows up on a list page again
--      is alive after all and goes back to `active`.
--   4. get_listing_status(): "unverified" is reported as 'unknown', never as
--      "no longer available" (we do not know that).
--   5. nightly prune of unverified rows 30 d after they were last seen, and of
--      the cron run log.

-- ─── 1. index ────────────────────────────────────────────────────────────────

-- scraper: status = 'active' and checked_at < cutoff order by checked_at desc limit n
create index if not exists listings_recheck_idx on public.listings (checked_at desc)
  where status = 'active';
-- prune + revive look up the marker
create index if not exists listings_unverified_idx on public.listings (checked_at)
  where status = 'expired' and (attributes ->> 'expire_reason') = 'unverified';

-- ─── 2. expire what could not be verified ────────────────────────────────────

-- Called by the scraper at the end of a successful night (service role only).
-- Guard: does nothing unless the scraper is demonstrably healthy (>= 500 active
-- rows verified in the last 36 h); an outage must never empty the pool.
-- `_raw` is dropped at the same time: nothing reads it on a retired row.
create or replace function public.expire_unverified(p_days integer default 10)
returns integer language plpgsql security definer
set search_path = public set statement_timeout = '120s' as $$
declare n integer; fresh integer;
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then raise exception 'forbidden'; end if;
  if p_days is null or p_days < 7 then raise exception 'bad_days'; end if;
  select count(*) into fresh from listings
  where status = 'active' and checked_at > now() - interval '36 hours';
  if fresh < 500 then return 0; end if;

  with upd as (
    update listings l
    set status = 'expired',
        attributes = (l.attributes - '_raw') || jsonb_build_object('expire_reason', 'unverified')
    where l.status = 'active' and l.checked_at < now() - make_interval(days => p_days)
    returning 1)
  select count(*) into n from upd;
  return n;
end $$;

-- ─── 3. revive what turned up again ──────────────────────────────────────────

-- p_urls = known source URLs seen on tonight's list pages. Only rows retired as
-- 'unverified' come back; a row expired because the ad was really gone (404,
-- no price, dead photo) stays expired.
create or replace function public.revive_listings(p_urls text[])
returns integer language plpgsql security definer
set search_path = public set statement_timeout = '60s' as $$
declare n integer;
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then raise exception 'forbidden'; end if;
  if p_urls is null or coalesce(array_length(p_urls, 1), 0) = 0 then return 0; end if;
  if array_length(p_urls, 1) > 2000 then raise exception 'bad_n'; end if;
  with upd as (
    update listings l
    set status = 'active', checked_at = now(), attributes = l.attributes - 'expire_reason'
    where l.source_url = any(p_urls)
      and l.status = 'expired' and (l.attributes ->> 'expire_reason') = 'unverified'
    returning 1)
  select count(*) into n from upd;
  return n;
end $$;

revoke all on function public.expire_unverified(integer) from public, anon, authenticated;
revoke all on function public.revive_listings(text[])   from public, anon, authenticated;
grant execute on function public.expire_unverified(integer) to service_role;
grant execute on function public.revive_listings(text[])   to service_role;

-- ─── 4. availability: unverified is unknown, not gone ────────────────────────

create or replace function public.get_listing_status(p_ids bigint[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare res jsonb;
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  if p_ids is null or array_length(p_ids, 1) > 50 then raise exception 'bad_n'; end if;
  perform private.check_rate_hourly('get_listing_status', 120);
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', u.id,
           'status', case
                       when l.id is null then 'unknown'
                       when l.status = 'expired' and (l.attributes ->> 'expire_reason') = 'unverified' then 'unknown'
                       else l.status
                     end,
           'source_url', coalesce(l.source_url, ''),
           'checked_at', l.checked_at) order by u.ord), '[]'::jsonb)
    into res
  from unnest(p_ids) with ordinality as u(id, ord)
  left join listings l on l.id = u.id;
  return res;
end $$;

grant execute on function public.get_listing_status(bigint[]) to authenticated;

-- ─── 5. nightly prune ────────────────────────────────────────────────────────

-- Unverified rows last seen 30 d ago, unless something still references them
-- (guesses, daily sets, duels, rooms). No listing_hashes entry: if the ad is in
-- fact alive and is scraped again later it must be free to come back as new.
create or replace function private.prune_unverified_listings() returns integer
language plpgsql security definer set search_path = public set statement_timeout = '120s' as $$
declare n integer;
begin
  with del as (
    delete from listings l
    where l.status = 'expired' and (l.attributes ->> 'expire_reason') = 'unverified'
      and l.checked_at < now() - interval '30 days'
      and not exists (select 1 from guesses g where g.listing_id = l.id)
      and not exists (select 1 from daily_sets ds where l.id = any(ds.listing_ids))
      and not exists (select 1 from duels d2 where l.id = any(d2.listing_ids))
      and not exists (select 1 from rooms r where l.id = any(r.listing_ids))
    returning 1)
  select count(*) into n from del;
  return n;
end $$;

revoke all on function private.prune_unverified_listings() from public;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('prune-unverified', '40 3 * * *', $j$select private.prune_unverified_listings()$j$);
    -- sweep-deadlines runs every 10 s = 8 640 log rows a day; keep two days of them
    perform cron.schedule('prune-cron-log', '50 3 * * *',
      $j$delete from cron.job_run_details where end_time < now() - interval '2 days'$j$);
  end if;
end $$;
