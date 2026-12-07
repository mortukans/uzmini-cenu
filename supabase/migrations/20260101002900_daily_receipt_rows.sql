-- E-04: the daily receipt rows were built only from client-local storage. After a
-- reinstall (AsyncStorage wiped) + Apple sign-in, the 5 rows rendered empty while the
-- total/grid (from daily_results) showed fine. The per-round truth still lives on the
-- server (guesses + context_prices + the price-free daily_sets.snapshot — the Apple
-- merge reassigns guesses.user_id), it was just never returned. Rebuild the rows live
-- inside get_daily so the receipt can read them whenever the local copy is missing.
-- No new column / backfill: this fixes already-submitted users too.

create or replace function public.get_daily()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  today  date := (now() at time zone 'Europe/Riga')::date;
  ds     daily_sets;
  played daily_results;
  items  jsonb := '[]'::jsonb;
  item   jsonb;
  i      int := 0;
  ttl    interval;
  rows_json jsonb := '[]'::jsonb;
  result_json jsonb;
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  select * into ds from daily_sets where day = today;
  if ds.day is null then raise exception 'daily_not_ready'; end if;
  select * into played from daily_results where day = today and user_id = auth.uid();

  -- tokens die at midnight Riga
  ttl := ((today + 1)::timestamp at time zone 'Europe/Riga') - now();
  if ttl < interval '1 minute' then ttl := interval '1 minute'; end if;

  for item in select * from jsonb_array_elements(ds.snapshot) loop
    i := i + 1;
    items := items || ((item - 'price_eur') || jsonb_build_object(
      'round_no', i,
      'token', private.issue_round_token((item ->> 'id')::bigint, 'daily', today::text, i::smallint, ttl)));
  end loop;

  -- Already played: reconstruct the receipt rows (one per guessed listing) from the
  -- caller's own guesses, the actual prices, and the snapshot's price-free listing
  -- fields. Shaped to match the client StoredOutcome so the receipt renders them 1:1.
  if played.day is not null then
    select coalesce(jsonb_agg(q.r order by q.rn), '[]'::jsonb) into rows_json
    from (
      select gs.round_no as rn,
        jsonb_build_object(
          'round_no',   gs.round_no,
          'listing_id', gs.listing_id,
          'guess',      gs.guess_eur,
          'price',      cp.price_eur,
          'score',      gs.score,
          'err',        case when cp.price_eur > 0
                             then abs(gs.guess_eur - cp.price_eur)::numeric / cp.price_eur
                             else 0 end,
          'cell',       public.grid_cell(gs.guess_eur, cp.price_eur),
          'category',   snap.e ->> 'category',
          'location',   snap.e ->> 'location',
          'title_hint', snap.e ->> 'title_hint',
          'source_url', snap.e ->> 'source_url',
          'attributes', coalesce(snap.e -> 'attributes', '{}'::jsonb),
          'photo_urls', coalesce(snap.e -> 'photo_urls', '[]'::jsonb)
        ) as r
      from guesses gs
      join context_prices cp
        on cp.context_type = 'daily' and cp.context_id = today::text and cp.listing_id = gs.listing_id
      left join lateral (
        select e from jsonb_array_elements(ds.snapshot) e where (e ->> 'id')::bigint = gs.listing_id limit 1
      ) snap on true
      where gs.user_id = auth.uid() and gs.mode = 'daily' and gs.context_id = today::text
    ) q;
  end if;

  result_json := case when played.day is null then null
                      else to_jsonb(played) || jsonb_build_object('rows', rows_json) end;

  return jsonb_build_object(
    'day', today,
    'number', today - date '2026-01-01' + 1,            -- "Uzmini Cenu #37"
    'rounds', items,
    'already_played', played.day is not null,
    'result', result_json);
end $$;
