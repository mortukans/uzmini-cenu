-- NOT APPLIED YET (prepared 2026-12-25, waits for the owner's OK).
--
-- 1. The 18:00 reminder went to players who HAD played today. It looked only at
--    daily_results, which needs a chosen username and is written after the summary;
--    a player without a username, or one who left on the last reveal, has all 5 guesses
--    and no row. The guesses themselves are the truth.
-- 2. submit_guess(daily) is safe to repeat: when the answer was lost on the way, the retry
--    used to fail with already_answered for ever and the day's set could not be finished
--    (apps up to 0.5.1 and 0.5.2 build 53). It now returns the stored guess and its score.
-- 3. The push-receipts job called an Edge Function that was never deployed: a 404 every 15 min.

create or replace function public.daily_reminder_recipients(p_day date) returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct t.user_id
  from push_tokens t
  join profiles p on p.id = t.user_id and p.daily_reminder
  where exists (select 1 from daily_sets s where s.day = p_day)
    and not exists (select 1 from daily_results r where r.day = p_day and r.user_id = t.user_id)
    and (select count(distinct g.listing_id) from guesses g
         where g.user_id = t.user_id and g.mode = 'daily' and g.context_id = p_day::text) < 5
$$;
revoke all on function public.daily_reminder_recipients(date) from public, anon, authenticated;
grant execute on function public.daily_reminder_recipients(date) to service_role;

create or replace function public.submit_guess(p_token text, p_guess integer, p_time_ms integer default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  t        jsonb;
  ctx      text;
  ctx_id   text;
  lid      bigint;
  rno      smallint;
  price    integer;
  s        smallint;
  deadline timestamptz;
  nonce    text;
  src_url  text;
  v_guess  integer := p_guess;
begin
  if p_guess is null or p_guess < 1 or p_guess > 100000000 then raise exception 'bad_guess'; end if;
  t      := private.verify_round_token(p_token);
  ctx    := t ->> 'c';
  ctx_id := t ->> 'x';
  lid    := (t ->> 'l')::bigint;
  rno    := (t ->> 'r')::smallint;
  if ctx not in ('solo','streak','daily','duel','room') then raise exception 'bad_token'; end if;

  -- price source: snapshot side table for contexts, live table for solo/streak
  if ctx in ('duel', 'room', 'daily') then
    select price_eur into price from context_prices
    where context_type = ctx and context_id = ctx_id and listing_id = lid;
  else
    select price_eur into price from listings where id = lid;
  end if;
  if price is null then raise exception 'listing_gone'; end if;

  -- close an overdue round first ("advance on next write", docs/06)
  if ctx in ('duel', 'room') then perform private.maybe_close_expired(ctx, ctx_id); end if;

  -- deadline check for synced modes (+3 s grace); async duels have no deadline
  if ctx = 'duel' then
    select case when d.async then 'infinity'::timestamptz else d.round_deadline end into deadline
      from duels d
      where d.id = ctx_id::uuid
        and ((d.status = 'live' and (d.async or d.current_round = rno))
          or (d.status = 'invited' and d.async and d.challenger = auth.uid()));
    if deadline is null then raise exception 'round_closed'; end if;
    if now() > deadline + interval '3 seconds' then raise exception 'too_late'; end if;
  elsif ctx = 'room' then
    select round_deadline into deadline from rooms where code = ctx_id and status = 'live' and current_round = rno;
    if deadline is null then raise exception 'round_closed'; end if;
    if now() > deadline + interval '3 seconds' then raise exception 'too_late'; end if;
  elsif ctx = 'daily' then
    if ctx_id <> (now() at time zone 'Europe/Riga')::date::text then raise exception 'token_expired'; end if;
  end if;

  s := public.score(p_guess, price);
  -- solo/streak: nonce makes each issued token single-use;
  -- contexts: nonce dropped so one answer per (user, context, listing) regardless of re-issued tokens
  nonce := case when ctx in ('solo','streak') then t ->> 'n' else null end;

  begin
    insert into guesses (user_id, listing_id, mode, context_id, round_no, guess_eur, score, token_nonce, time_ms, suspicious)
    values (auth.uid(), lid, ctx, ctx_id, rno, p_guess, s, nonce, p_time_ms,
            coalesce(p_time_ms, 100000) < 400 and abs(p_guess - price)::numeric / price <= 0.02);
  exception when unique_violation then
    -- daily: the same player sends the same round again because the first answer never
    -- reached the phone. Return the STORED guess (never the new one) so the round can go on.
    if ctx <> 'daily' then raise exception 'already_answered'; end if;
    select g.guess_eur, g.score into v_guess, s from guesses g
      where g.user_id = auth.uid() and g.mode = 'daily' and g.context_id = ctx_id and g.listing_id = lid;
    if v_guess is null then raise exception 'already_answered'; end if;
  end;
  -- AFTER INSERT trigger (14) advances duel/room rounds when everyone has answered

  select l.source_url into src_url from listings l where l.id = lid;
  return jsonb_build_object('price_eur', price, 'score', s, 'guess_eur', v_guess,
                            'source_url', coalesce(src_url, ''));
end $$;
grant execute on function public.submit_guess(text, integer, integer) to authenticated;

do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'push-receipts';
end $$;
