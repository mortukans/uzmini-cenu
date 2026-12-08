-- 31 (app 0.5.0, and fixes the 0.4.9 binary in review without an update):
-- a daily played BEFORE choosing a username never reached the leaderboard.
--
-- submit_daily requires a username (the board shows names), the app calls it only
-- right after the 5th round, and nothing submitted the result later. A new player
-- who plays the daily first and picks a name afterwards was missing from the board
-- for good (seen 2026-12-08: "cukurdupsitis", 5 daily guesses, no daily_results row).
--
-- The server already has every daily guess (server-scored), so the board row can be
-- rebuilt at any time:
--   private.sync_daily_results(uid)  writes daily_results for every day the user has
--                                    all 5 daily guesses but no row (same total/grid
--                                    as submit_daily computes);
--   set_username                     runs it once a real username exists;
--   submit_daily                     runs it too (picks up earlier missed days);
--   one-time backfill                for everyone who already has a username.

create or replace function private.sync_daily_results(p_user uuid) returns integer
language plpgsql security definer set search_path = public, extensions as $$
declare n integer;
begin
  if p_user is null then return 0; end if;
  insert into daily_results (day, user_id, total, grid)
  select gs.context_id::date, p_user, coalesce(sum(gs.score), 0)::smallint,
         string_agg(public.grid_cell(gs.guess_eur, cp.price_eur), '' order by gs.round_no)
  from guesses gs
  join context_prices cp
    on cp.context_type = 'daily' and cp.context_id = gs.context_id and cp.listing_id = gs.listing_id
  where gs.user_id = p_user and gs.mode = 'daily'
  group by gs.context_id
  having count(*) = 5
  on conflict (day, user_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function private.sync_daily_results(uuid) from public, anon, authenticated;

-- set_username: unchanged, plus the sync once the name is real.
create or replace function public.set_username(p_username text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v text := lower(trim(coalesce(p_username, '')));
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  if v !~ '^[a-z0-9_]{3,16}$' or public.is_auto_username(v) then raise exception 'username_invalid'; end if;
  if exists (select 1 from profiles where lower(username) = v and id <> auth.uid()) then
    raise exception 'username_taken';
  end if;
  begin
    update profiles set username = v where id = auth.uid();
  exception when unique_violation then
    raise exception 'username_taken';
  end;
  if not found then raise exception 'sign_in_required'; end if;
  -- dailies played before the name existed join the board now
  perform private.sync_daily_results(auth.uid());
  return jsonb_build_object('username', v);
end $$;

-- submit_daily: unchanged, plus the sync (an earlier day missed while nameless).
create or replace function public.submit_daily()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  today date := (now() at time zone 'Europe/Riga')::date;
  tot   int;
  g     text;
  n     int;
  num   int := today - date '2026-01-01' + 1;
begin
  perform private.require_username();   -- the board shows usernames, so one is needed to be on it
  if not exists (select 1 from daily_sets where day = today) then raise exception 'daily_not_ready'; end if;

  select count(*), coalesce(sum(gs.score), 0),
         string_agg(public.grid_cell(gs.guess_eur, cp.price_eur), '' order by gs.round_no)
    into n, tot, g
  from guesses gs
  join context_prices cp on cp.context_type = 'daily' and cp.context_id = today::text and cp.listing_id = gs.listing_id
  where gs.user_id = auth.uid() and gs.mode = 'daily' and gs.context_id = today::text;
  if n <> 5 then raise exception 'daily_incomplete' using hint = n::text; end if;

  perform private.sync_daily_results(auth.uid());
  insert into daily_results (day, user_id, total, grid) values (today, auth.uid(), tot, g)
  on conflict (day, user_id) do nothing;
  -- if already submitted earlier, return the stored row so the share text is stable
  select dr.total, dr.grid into tot, g from daily_results dr where dr.day = today and dr.user_id = auth.uid();

  return jsonb_build_object('total', tot, 'grid', g,
    'share_text', format('Uzmini Cenu #%s  %s / 5 000%s%s%suzminicenu.lv',
                         num, replace(to_char(tot, 'FM9G999'), ',', ' '), chr(10), g, chr(10)));
end $$;

grant execute on function public.set_username(text) to authenticated;
grant execute on function public.submit_daily() to authenticated;

-- one-time backfill: everyone who already chose a username
select count(*) as users_synced
from (select private.sync_daily_results(p.id) from profiles p
      where p.username is not null and not public.is_auto_username(p.username)) s;
