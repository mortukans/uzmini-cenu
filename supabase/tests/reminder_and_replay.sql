-- Checks for migration 20261225000000. Runs on a fresh local stack with seed.sql, rolls back.
--   psql "$DB_URL" -v expect=new -f supabase/tests/reminder_and_replay.sql   after the migration
--   psql "$DB_URL" -v expect=old -f ...                                      before it / after the undo (shows the two bugs)
\set ON_ERROR_STOP on
begin;
select set_config('test.new', (:'expect' = 'new')::text, true);

-- the first 6 characters differ: they become the default username
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, is_anonymous, created_at, updated_at)
select ('0000' || lpad(n::text, 2, '0') || '00-0000-4000-8000-000000000000')::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'r' || n || '@example.test', '{}', '{}', true, now(), now() from generate_series(1, 7) n;
insert into push_tokens (user_id, token, platform)
select ('0000' || lpad(n::text, 2, '0') || '00-0000-4000-8000-000000000000')::uuid, 'ExponentPushToken[test' || n || ']', 'ios' from generate_series(1, 6) n;  -- 7 has no token
-- two phones: still one reminder entry
insert into push_tokens (user_id, token, platform) values ('00000100-0000-4000-8000-000000000000', 'ExponentPushToken[test1b]', 'ios');

create function pg_temp.act(n int) returns void language sql as
  $$ select set_config('request.jwt.claims', format('{"sub":"0000%s00-0000-4000-8000-000000000000","role":"authenticated"}', lpad(n::text, 2, '0')), true) $$;
create function pg_temp.play(k int) returns void language plpgsql as $$
declare r jsonb; i int := 0;
begin
  for r in select * from jsonb_array_elements(public.get_daily() -> 'rounds') loop
    i := i + 1; exit when i > k;
    perform public.submit_guess(r ->> 'token', 10000 * i, 5000);
  end loop;
end $$;
create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'no error'; exception when others then return sqlerrm; end $$;

do $$
declare
  is_new boolean := current_setting('test.new')::boolean;
  today date := (now() at time zone 'Europe/Riga')::date;
  ids uuid[] := array(select ('0000' || lpad(n::text, 2, '0') || '00-0000-4000-8000-000000000000')::uuid from generate_series(1, 7) n);
  got uuid[]; d jsonb; r jsonb; a jsonb; b jsonb; before_rows bigint; t1 jsonb; t2 jsonb; tok text; e text;
begin
  -- 1 not played · 2 four guesses · 3 five guesses, no username, no row · 4 submitted · 5 switched off · 6 solo guesses only · 7 no token
  perform pg_temp.act(2); perform pg_temp.play(4);
  perform pg_temp.act(3); perform pg_temp.play(5);
  perform pg_temp.act(4); perform pg_temp.play(5); perform public.set_username('played_four'); perform public.submit_daily();
  perform pg_temp.act(5); perform public.set_daily_reminder(false);
  perform pg_temp.act(6);
  for r in select * from jsonb_array_elements(public.get_rounds('all', null, 6)) loop perform public.submit_guess(r ->> 'token', 10000, null); end loop;

  select array_agg(x order by x) into got from public.daily_reminder_recipients(today) x where x = any(ids);
  assert got = case when is_new then array[ids[1], ids[2], ids[6]]
                    else array[ids[1], ids[2], ids[3], ids[6]] end, format('recipients: %s', got);
  assert not exists (select 1 from public.daily_reminder_recipients(today + 1)), 'no set for that day -> nobody';
  raise notice 'reminder recipients: ok %', got;

  -- the answer was lost: the same round is sent again (same token; new token; other price)
  perform pg_temp.act(1);
  d := public.get_daily(); tok := d -> 'rounds' -> 0 ->> 'token';
  a := public.submit_guess(tok, 50000, 4000);
  select count(*) into before_rows from guesses;
  if not is_new then
    assert pg_temp.err(format('select public.submit_guess(%L, 50000, 4000)', tok)) = 'already_answered', 'old: locked';
  else
    b := public.submit_guess(tok, 50000, 4000);
    assert b = a, format('repeat gives the same answer: %s / %s', a, b);
    assert (select array_agg(k order by k) from jsonb_object_keys(b) k) = array['guess_eur','price_eur','score','source_url'], 'same shape for 0.5.1 and 0.5.2';
    b := public.submit_guess(public.get_daily() -> 'rounds' -> 0 ->> 'token', (a ->> 'price_eur')::int, 4000);
    assert b = a, format('a new (perfect) price after the reveal must not count: %s', b);
  end if;
  assert (select count(*) from guesses) = before_rows, 'no second row';

  -- the finished day has the same total whatever was repeated afterwards
  perform pg_temp.play(5);  -- round 1 again + 2..5 (new) / fails on round 1 (old)
  perform public.set_username('player_one'); t1 := public.submit_daily();
  perform pg_temp.play(5);
  t2 := public.submit_daily();
  assert t1 = t2, 'total stable after repeats';
  assert (t1 ->> 'total')::int = (select sum(score) from guesses where user_id = ids[1] and mode = 'daily'), 'total = stored scores';
  raise notice 'daily repeat: ok';
exception when others then
  if not is_new and sqlerrm = 'already_answered' then raise notice 'old behaviour confirmed: the repeated round is refused'; else raise; end if;
end $$;

-- free play, duel and room stay single-use; yesterday's token stays dead; another player's token is refused
do $$
declare r jsonb; t text; did uuid; u1 uuid := '00000100-0000-4000-8000-000000000000'; u2 uuid := '00000200-0000-4000-8000-000000000000'; rc text; lid bigint;
begin
  perform pg_temp.act(7);
  r := public.get_rounds('all', null, 1) -> 0; t := r ->> 'token';
  perform public.submit_guess(t, 1000, null);
  assert pg_temp.err(format('select public.submit_guess(%L, 1000, null)', t)) = 'already_answered', 'solo single use';

  lid := (public.get_daily() -> 'rounds' -> 0 ->> 'id')::bigint;
  insert into context_prices (context_type, context_id, listing_id, price_eur)
    values ('daily', ((now() at time zone 'Europe/Riga')::date - 1)::text, lid, 5) on conflict do nothing;
  t := private.issue_round_token(lid, 'daily', ((now() at time zone 'Europe/Riga')::date - 1)::text, 1::smallint, interval '1 hour');
  assert pg_temp.err(format('select public.submit_guess(%L, 1000, null)', t)) = 'token_expired', 'yesterday stays closed';

  t := public.get_daily() -> 'rounds' -> 0 ->> 'token';
  perform pg_temp.act(6);
  assert pg_temp.err(format('select public.submit_guess(%L, 1000, null)', t)) = 'bad_token', 'token of another player';

  perform pg_temp.act(1); if public.is_auto_username((select username from profiles where id = u1)) then perform public.set_username('player_one'); end if;
  perform pg_temp.act(2); perform public.set_username('player_two');
  perform public.request_friend(u1); perform pg_temp.act(1); perform public.accept_friend(u2);
  did := (public.invite_duel(u2, 'all') ->> 'duel_id')::uuid;
  perform pg_temp.act(2); t := public.accept_duel(did) -> 0 ->> 'token';
  perform public.submit_guess(t, 1000, null);
  assert pg_temp.err(format('select public.submit_guess(%L, 2000, null)', t)) = 'already_answered', 'duel single use';

  perform pg_temp.act(1); rc := public.create_room('all', 5::smallint) ->> 'code';
  perform pg_temp.act(2); perform public.join_room(rc);
  perform pg_temp.act(1); perform public.start_room(rc); t := public.room_tokens(rc) -> 0 ->> 'token';
  perform public.submit_guess(t, 1000, null);
  assert pg_temp.err(format('select public.submit_guess(%L, 2000, null)', t)) = 'already_answered', 'room single use';
  raise notice 'solo / duel / room / yesterday / other player: ok';
end $$;

-- who may call what
do $$
begin
  assert has_function_privilege('authenticated', 'public.submit_guess(text,integer,integer)', 'execute'), 'app can guess';
  assert has_function_privilege('service_role', 'public.daily_reminder_recipients(date)', 'execute'), 'send-push can ask';
  assert not has_function_privilege('authenticated', 'public.daily_reminder_recipients(date)', 'execute')
     and not has_function_privilege('anon', 'public.daily_reminder_recipients(date)', 'execute'), 'players cannot list recipients';
  assert (select count(*) from cron.job where jobname = 'push-receipts') = case when current_setting('test.new')::boolean then 0 else 1 end, 'push-receipts job';
  assert (select count(*) from cron.job where jobname in ('daily-reminder','build-daily','sweep-deadlines','retention-nightly','purge-anon-weekly')) = 5, 'other jobs untouched';
  raise notice 'grants and cron: ok';
end $$;
select 'reminder_and_replay (' || :'expect' || ') passed' as result;
rollback;
