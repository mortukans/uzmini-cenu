-- 30 (app 0.5.0): my_standing + feedback.
--
-- my_standing: the caller's place on a board, how many players are on it, and
-- their own total, in one call. Home's daily card shows "12. vieta / no 318
-- šodien" (v0.4.9 §1) and the Rezultāti tab's pinned "Tu" bar shows place +
-- score (my_rank only returned the place). Same ranking as public.leaderboard().
--
-- feedback: v0.4.8 C-3 "Ziņot par problēmu / Ieteikt ideju". Clients never touch
-- the table; submit_feedback (security definer) validates, rate-limits (5 per
-- user per hour) and inserts. A screenshot is uploaded by the client to the
-- private `feedback` bucket under `<uid>/…` first and passed by path.
-- Owner notifications are deferred: add a Supabase Database Webhook on
-- INSERT into public.feedback (e.g. → Telegram) when wanted; no code change.

-- ─── my_standing ────────────────────────────────────────────────────────────
create or replace function public.my_standing(p_scope text default 'global',   -- global | friends
                                              p_period text default 'day')     -- day | week | all
returns table (rank integer, players integer, total bigint)
language sql stable security definer set search_path = public as $$
  with range as (
    select case p_period
             when 'day'  then (now() at time zone 'Europe/Riga')::date
             when 'week' then date_trunc('week', now() at time zone 'Europe/Riga')::date
             else date '2000-01-01' end as from_day
  ),
  agg as (
    select dr.user_id, sum(dr.total)::bigint as total, min(dr.submitted_at) as first_at
    from daily_results dr, range
    where dr.day >= range.from_day
      and (p_scope = 'global' or dr.user_id = auth.uid() or is_friend(dr.user_id))
    group by dr.user_id
  ),
  ranked as (
    select a.user_id, a.total,
           rank() over (order by a.total desc, a.first_at, p.username) as rk
    from agg a join profiles p on p.id = a.user_id
  )
  select (select r.rk from ranked r where r.user_id = auth.uid())::integer,
         (select count(*) from ranked)::integer,
         (select r.total from ranked r where r.user_id = auth.uid());
$$;

revoke all on function public.my_standing(text, text) from public, anon;
grant execute on function public.my_standing(text, text) to authenticated;

-- ─── feedback ───────────────────────────────────────────────────────────────
create table if not exists public.feedback (
  id             bigint generated always as identity primary key,
  user_id        uuid references auth.users (id) on delete cascade,   -- delete_me removes reports with the account
  kind           text not null check (kind in ('bug', 'idea')),
  area           text check (area is null or area ~ '^[a-z_]{1,24}$'),
  text           text not null check (char_length(text) between 10 and 1000),
  screenshot_url text,                                                 -- object path in the private `feedback` bucket
  device         jsonb,                                                -- { version, build, os, model, lang } when the switch is on
  screen         text check (screen is null or char_length(screen) <= 64),
  events         jsonb,                                                -- last ≤ 20 analytics events, no personal data
  reply_email    text,                                                 -- auth email (Apple relay) only when the user asked for a reply
  created_at     timestamptz not null default now(),
  status         text not null default 'new' check (status in ('new', 'seen', 'done', 'wontfix'))
);
create index if not exists feedback_user_created_idx on public.feedback (user_id, created_at desc);
create index if not exists feedback_status_created_idx on public.feedback (status, created_at desc);

alter table public.feedback enable row level security;   -- no policies: RPC-only
revoke all on public.feedback from anon, authenticated;
grant all on public.feedback to service_role;

create or replace function public.submit_feedback(p_kind text, p_area text, p_text text, p_screenshot text,
                                                  p_device jsonb, p_screen text, p_events jsonb, p_reply boolean)
returns table (ticket_id bigint, ticket text)
language plpgsql security definer set search_path = public as $$
declare
  me     uuid := auth.uid();
  recent integer;
  mail   text;
  new_id bigint;
  body   text := btrim(coalesce(p_text, ''));
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if p_kind is null or p_kind not in ('bug', 'idea') then raise exception 'bad_input' using hint = 'kind'; end if;
  if char_length(body) < 10 then raise exception 'too_short'; end if;
  if char_length(body) > 1000 then raise exception 'bad_input' using hint = 'text'; end if;
  if p_area is not null and p_area !~ '^[a-z_]{1,24}$' then raise exception 'bad_input' using hint = 'area'; end if;
  -- the screenshot must be the caller's own upload: `<uid>/<file>` in the feedback bucket
  if p_screenshot is not null and p_screenshot !~ ('^' || me::text || '/[A-Za-z0-9._-]{1,80}$') then
    raise exception 'bad_input' using hint = 'screenshot';
  end if;
  if p_events is not null and (jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20
                               or octet_length(p_events::text) > 16000) then
    raise exception 'bad_input' using hint = 'events';
  end if;
  if p_device is not null and (jsonb_typeof(p_device) <> 'object' or octet_length(p_device::text) > 2000) then
    raise exception 'bad_input' using hint = 'device';
  end if;

  -- rate limit: 5 per user per hour
  select count(*) into recent from feedback f where f.user_id = me and f.created_at > now() - interval '1 hour';
  if recent >= 5 then raise exception 'rate_limited'; end if;

  -- the reply address comes from the account, never from the client
  if coalesce(p_reply, false) then
    select u.email into mail from auth.users u where u.id = me;
  end if;

  insert into feedback (user_id, kind, area, text, screenshot_url, device, screen, events, reply_email)
  values (me, p_kind, p_area, body, p_screenshot, p_device, left(p_screen, 64), p_events, nullif(btrim(mail), ''))
  returning feedback.id into new_id;

  return query select new_id, 'UC-' || lpad(new_id::text, 4, '0');
end $$;

revoke all on function public.submit_feedback(text, text, text, text, jsonb, text, jsonb, boolean) from public, anon;
grant execute on function public.submit_feedback(text, text, text, text, jsonb, text, jsonb, boolean) to authenticated;

-- ─── screenshot bucket (private, ≤ 1 MB JPEG, each user writes only under their own uid) ──
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback', 'feedback', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "feedback screenshots: own folder upload" on storage.objects;
create policy "feedback screenshots: own folder upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'feedback' and (storage.foldername(name))[1] = auth.uid()::text);
