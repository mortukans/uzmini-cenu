-- Numbers for the weekly owner report (tools/report/weekly.mjs). Service role only. Days are Riga time.
create or replace function public.weekly_stats(p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = public as $$
with g as (select * from guesses where (created_at at time zone 'Europe/Riga')::date between p_from and p_to),
dr as (select * from daily_results where day between p_from and p_to),
active as (select user_id, (created_at at time zone 'Europe/Riga')::date as day from g),
daily as (select day, count(distinct user_id) as players, count(*) as guesses from active group by day)
select jsonb_build_object(
  'players_total', (select count(*) from profiles),
  'players_new', (select count(*) from profiles where (created_at at time zone 'Europe/Riga')::date between p_from and p_to),
  'premium', (select count(*) from profiles where is_premium),
  'active_week', (select count(distinct user_id) from g),
  'returning', (select count(*) from (select user_id from active group by user_id having count(distinct day) >= 2) x),
  'guesses', (select count(*) from g),
  'guesses_by_mode', coalesce((select jsonb_object_agg(mode, n) from (select mode, count(*) n from g group by mode) m), '{}'::jsonb),
  'daily_challenges', (select count(*) from dr),
  'avg_daily', (select round(avg(total)) from dr),
  'best_daily', (select max(total) from dr),
  'duels_started', (select count(*) from duels where (created_at at time zone 'Europe/Riga')::date between p_from and p_to),
  'duels_finished', (select count(*) from duels where (finished_at at time zone 'Europe/Riga')::date between p_from and p_to),
  'rooms_played', (select count(*) from rooms where (started_at at time zone 'Europe/Riga')::date between p_from and p_to),
  'friendships_new', (select count(*) from friendships where (created_at at time zone 'Europe/Riga')::date between p_from and p_to),
  'push_devices', (select count(*) from push_tokens),
  'feedback', (select count(*) from feedback where (created_at at time zone 'Europe/Riga')::date between p_from and p_to),
  'daily', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'players', players, 'count', guesses) order by day) from daily), '[]'::jsonb)
) $$;
revoke all on function public.weekly_stats(date, date) from public, anon, authenticated;
grant execute on function public.weekly_stats(date, date) to service_role;
