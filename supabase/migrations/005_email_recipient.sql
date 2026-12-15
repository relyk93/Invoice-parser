-- Optional separate (verified) address for result emails, e.g. for Apple "Hide My Email" users.
-- The confirmed address lives in email_to; a replacement waits in email_pending until confirmed.
alter table public.user_settings
  add column if not exists email_to text,
  add column if not exists email_to_verified boolean not null default false,
  add column if not exists email_pending text,
  add column if not exists email_verify_token text,
  add column if not exists email_verify_expires timestamptz,
  add column if not exists last_test_email_at timestamptz;

-- Atomically claim the right to send an on-demand email (60s cooldown per user).
create or replace function public.claim_email_slot(p_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare claimed uuid;
begin
  insert into public.user_settings (user_id, last_test_email_at) values (p_user, now())
  on conflict (user_id) do update set last_test_email_at = now()
    where public.user_settings.last_test_email_at is null
       or public.user_settings.last_test_email_at < now() - interval '60 seconds'
  returning user_id into claimed;
  return claimed is not null;
end;
$$;
revoke execute on function public.claim_email_slot(uuid) from public, anon, authenticated;
grant execute on function public.claim_email_slot(uuid) to service_role;
