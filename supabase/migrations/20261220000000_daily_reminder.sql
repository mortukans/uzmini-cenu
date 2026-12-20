-- Daily reminder push: 18:00 Riga time, only to players who have not played
-- today's daily and have not switched the reminder off in Profile.
-- The setting is private (not in the public profiles grant), read/written via RPC.

alter table public.profiles add column if not exists daily_reminder boolean not null default true;

create or replace function public.get_daily_reminder() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select daily_reminder from profiles where id = auth.uid()), true)
$$;

create or replace function public.set_daily_reminder(p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign_in_required'; end if;
  update profiles set daily_reminder = coalesce(p_on, true) where id = auth.uid();
end $$;

revoke all on function public.get_daily_reminder() from public, anon;
revoke all on function public.set_daily_reminder(boolean) from public, anon;
grant execute on function public.get_daily_reminder() to authenticated;
grant execute on function public.set_daily_reminder(boolean) to authenticated;

-- Recipients for send-push 'daily_reminder': has a token, reminder on, today's set
-- exists, and no daily_results row for today. Service role only.
create or replace function public.daily_reminder_recipients(p_day date) returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct t.user_id
  from push_tokens t
  join profiles p on p.id = t.user_id and p.daily_reminder
  where exists (select 1 from daily_sets s where s.day = p_day)
    and not exists (select 1 from daily_results r where r.day = p_day and r.user_id = t.user_id)
$$;
revoke all on function public.daily_reminder_recipients(date) from public, anon, authenticated;
grant execute on function public.daily_reminder_recipients(date) to service_role;

-- pg_cron runs in UTC; Riga is UTC+2 (winter) / UTC+3 (summer). Fire at 15:00 and
-- 16:00 UTC and only send on the run where Riga local time is 18:00.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  perform cron.unschedule(jobid) from cron.job where jobname = 'daily-reminder';
  perform cron.schedule('daily-reminder', '0 15,16 * * *', $j$
    select net.http_post(
      url     := private.functions_url() || '/send-push',
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'Authorization', 'Bearer ' || private.service_key()),
      body    := jsonb_build_object('event', 'daily_reminder',
                                    'payload', jsonb_build_object('day', ((now() at time zone 'Europe/Riga')::date)::text)))
    where private.functions_url() is not null
      and extract(hour from now() at time zone 'Europe/Riga') = 18 $j$);
end $$;
