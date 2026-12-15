-- Usage ledger: server-controlled, so deleting history can never reset a user's monthly quota.
create table if not exists public.usage_events (
  id         uuid        default gen_random_uuid() primary key,
  user_id    uuid        references auth.users(id) on delete cascade not null,
  created_at timestamptz default now() not null
);
create index if not exists usage_events_user_created_idx on public.usage_events(user_id, created_at desc);

-- RLS on with NO policies: only the service role (server) can read/write the ledger.
alter table public.usage_events enable row level security;

-- Backfill from existing history so current-month usage isn't lost.
insert into public.usage_events (user_id, created_at)
select user_id, parsed_at from public.parse_results;

-- History is user-owned: let users delete it, but stop clients inserting rows
-- (the server inserts with the service role).
create policy "own_parse_results_delete"
  on public.parse_results for delete using (auth.uid() = user_id);
drop policy if exists "own_parse_results_insert" on public.parse_results;

create index if not exists parse_results_user_parsed_idx
  on public.parse_results(user_id, parsed_at desc);

-- Show "Cancels on <date>" instead of "Renews" for scheduled cancellations.
alter table public.subscriptions add column if not exists cancel_at_period_end boolean not null default false;

create or replace function public.reserve_usage(p_user uuid, p_limit integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  month_start timestamp := date_trunc('month', now() at time zone 'UTC');
  used bigint;
  reservation_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext(p_user::text));

  select count(*) into used from public.usage_events
  where user_id = p_user
    and created_at >= (month_start at time zone 'UTC')
    and created_at < ((month_start + interval '1 month') at time zone 'UTC');

  if p_limit is not null and used >= p_limit then
    return null;
  end if;

  insert into public.usage_events (user_id) values (p_user) returning id into reservation_id;
  return reservation_id;
end;
$$;

revoke execute on function public.reserve_usage(uuid, integer) from public, anon, authenticated;
grant execute on function public.reserve_usage(uuid, integer) to service_role;
