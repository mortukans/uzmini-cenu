-- What happens when a duel round runs out: nobody stuck, right winner, one notification.
--   psql "$DB_URL" -f supabase/tests/duel_deadline.sql        fresh local stack + seed.sql, rolls back
\set ON_ERROR_STOP on
begin;
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, is_anonymous, created_at, updated_at)
select ('0000c' || n || '00-0000-4000-8000-000000000000')::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       'd' || n || '@example.test', '{}', '{}', true, now(), now() from generate_series(1, 2) n;
-- notifications are queued by pg_net inside this transaction and never leave: it is rolled back
select vault.create_secret('http://127.0.0.1:9', 'functions_url'), vault.create_secret('test', 'service_key');

create function pg_temp.act(n int) returns void language sql as
  $$ select set_config('request.jwt.claims', format('{"sub":"0000c%s00-0000-4000-8000-000000000000","role":"authenticated"}', n), true) $$;
create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; return 'no error'; exception when others then return sqlerrm; end $$;
create function pg_temp.expire(d uuid) returns void language sql as
  $$ update duels set round_deadline = now() - interval '10 seconds' where id = d $$;
create function pg_temp.pushes(d uuid, ev text) returns bigint language sql as
  $$ select count(*) from net.http_request_queue where convert_from(body, 'utf8')::jsonb ->> 'event' = ev
       and convert_from(body, 'utf8')::jsonb -> 'payload' ->> 'duel_id' = d::text $$;
create function pg_temp.new_duel() returns uuid language plpgsql as $$
declare did uuid;
begin
  perform pg_temp.act(1); did := (public.invite_duel('0000c200-0000-4000-8000-000000000000', 'all') ->> 'duel_id')::uuid;
  perform pg_temp.act(2); perform public.accept_duel(did);
  return did;
end $$;
create function pg_temp.guess(d uuid, who int, r int, price int) returns text language plpgsql as $$
declare t text;
begin
  perform pg_temp.act(who); t := public.duel_tokens(d) -> (r - 1) ->> 'token';
  return pg_temp.err(format('select public.submit_guess(%L, %s, 5000)', t, price));
end $$;
create function pg_temp.price(d uuid, r int) returns int language sql as
  $$ select price_eur from context_prices c join duels x on x.id = d where c.context_type = 'duel' and c.context_id = d::text and c.listing_id = x.listing_ids[r] $$;

do $$ begin
  perform pg_temp.act(1); perform public.set_username('dead_one');
  perform pg_temp.act(2); perform public.set_username('dead_two');
  perform public.request_friend('0000c100-0000-4000-8000-000000000000');
  perform pg_temp.act(1); perform public.accept_friend('0000c200-0000-4000-8000-000000000000');
end $$;

-- 1. player 1 answers rounds 1-4 perfectly, player 2 never does; round 5 nobody. Every way to close is used.
do $$
declare d uuid := pg_temp.new_duel(); x duels; tok text; n int; u1 text := '0000c100-0000-4000-8000-000000000000';
begin
  for r in 1..5 loop
    select * into x from duels where id = d;
    assert x.current_round = r and x.status = 'live', format('round %s open, got %s %s', r, x.current_round, x.status);
    if r < 5 then assert pg_temp.guess(d, 1, r, pg_temp.price(d, r)) = 'no error'; end if;
    perform pg_temp.act(2); tok := public.duel_tokens(d) -> (r - 1) ->> 'token';
    perform pg_temp.expire(d);
    assert pg_temp.err(format('select public.submit_guess(%L, 1000, null)', tok)) in ('round_closed', 'too_late'), 'late guess refused';
    select * into x from duels where id = d;
    assert x.current_round = r and x.status = 'live' and not x.results ? r::text, 'the refusal changes nothing';
    assert pg_temp.pushes(d, 'duel_finished') = 0, 'and announces nothing';
    if r % 2 = 1 then perform public.poke('duel', d::text); perform public.poke('duel', d::text);   -- both phones poke
                 else n := private.sweep_deadlines(); end if;
    perform private.sweep_deadlines();
  end loop;
  select * into x from duels where id = d;
  assert x.status = 'finished' and x.finished_at is not null and x.round_deadline is null, 'finished after round 5';
  assert (select count(*) from jsonb_object_keys(x.results)) = 5, 'five results';
  assert x.scores = jsonb_build_object(u1, 4000), format('player 1 wins 4000 : 0, got %s', x.scores);
  assert pg_temp.pushes(d, 'duel_finished') = 1, 'one finished notification';
  raise notice 'one player missing: ok';
end $$;

-- 2. last round: player 2 is in time, player 1 (leading) too late. The late guess counts for nobody.
do $$
declare d uuid := pg_temp.new_duel(); x duels; tok text;
begin
  perform pg_temp.act(1); tok := public.duel_tokens(d) -> 4 ->> 'token';
  for r in 1..4 loop perform pg_temp.guess(d, 1, r, 1); perform pg_temp.guess(d, 2, r, 1); end loop;
  assert pg_temp.guess(d, 2, 5, pg_temp.price(d, 5)) = 'no error';
  perform pg_temp.expire(d); perform pg_temp.act(1);
  assert pg_temp.err(format('select public.submit_guess(%L, %s, null)', tok, pg_temp.price(d, 5))) in ('round_closed', 'too_late');
  assert pg_temp.pushes(d, 'duel_finished') = 0;
  perform public.poke('duel', d::text); perform private.sweep_deadlines();
  assert pg_temp.err(format('select public.submit_guess(%L, %s, null)', tok, pg_temp.price(d, 5))) = 'round_closed', 'after the end too';
  select * into x from duels where id = d;
  assert x.status = 'finished' and (x.scores ->> '0000c200-0000-4000-8000-000000000000')::int > (x.scores ->> '0000c100-0000-4000-8000-000000000000')::int, format('player 2 wins, got %s', x.scores);
  assert pg_temp.pushes(d, 'duel_finished') = 1, 'one finished notification';
  raise notice 'late in the last round: ok';
end $$;

-- 3. both gone: the sweep alone ends it, 0 : 0. Within the 3 s grace a guess still counts.
do $$
declare d uuid := pg_temp.new_duel(); x duels;
begin
  update duels set round_deadline = now() - interval '2 seconds' where id = d;
  assert pg_temp.guess(d, 1, 1, 1000) = 'no error', 'grace';
  for i in 1..5 loop perform pg_temp.expire(d); perform private.sweep_deadlines(); end loop;
  select * into x from duels where id = d;
  assert x.status = 'finished' and pg_temp.pushes(d, 'duel_finished') = 1, 'ended by the sweep alone';
  perform pg_temp.new_duel();   -- and the pair can duel again
  raise notice 'both gone: ok';
end $$;
select 'duel_deadline passed' as result;
rollback;
