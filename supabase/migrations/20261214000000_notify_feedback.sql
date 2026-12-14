-- Email the owner on every new feedback row: trigger → pg_net → Edge Function notify-feedback → Resend.
-- The shared secret lives in Vault (name 'notify_secret'), never in this file.
create extension if not exists pg_net;

create or replace function public.notify_feedback() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare v_secret text;
begin
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_secret';
  if v_secret is null then return new; end if;
  perform net.http_post(
    url := 'https://szlqqshbuswezepvnzsb.supabase.co/functions/v1/notify-feedback',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    body := jsonb_build_object('id', new.id));
  return new;
end $$;
revoke all on function public.notify_feedback() from public, anon, authenticated;

drop trigger if exists feedback_notify on public.feedback;
create trigger feedback_notify after insert on public.feedback
  for each row execute function public.notify_feedback();
