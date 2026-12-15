-- Apple In-App Purchase subscriptions (via RevenueCat) live in their own table, separate from Stripe's,
-- so the two billing systems can never overwrite each other. Access = active in either.
create table if not exists public.apple_subscriptions (
  user_id              uuid primary key references auth.users(id) on delete cascade,
  status               text not null,
  plan_id              text,
  product_id           text,
  current_period_end   timestamptz,
  cancel_at_period_end boolean not null default false,
  provider_event_ms    bigint not null default 0,
  updated_at           timestamptz not null default now()
);
alter table public.apple_subscriptions enable row level security;
create policy "own_apple_subscription_select"
  on public.apple_subscriptions for select using (auth.uid() = user_id);

-- Atomic, order-safe write: an older event can never overwrite a newer one.
create or replace function public.upsert_apple_subscription(
  p_user uuid, p_status text, p_plan text, p_product text,
  p_expires timestamptz, p_cancel boolean, p_event_ms bigint
) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.apple_subscriptions as a
    (user_id, status, plan_id, product_id, current_period_end, cancel_at_period_end, provider_event_ms, updated_at)
  values (p_user, p_status, p_plan, p_product, p_expires, p_cancel, p_event_ms, now())
  on conflict (user_id) do update set
    status = excluded.status, plan_id = excluded.plan_id, product_id = excluded.product_id,
    current_period_end = excluded.current_period_end, cancel_at_period_end = excluded.cancel_at_period_end,
    provider_event_ms = excluded.provider_event_ms, updated_at = now()
  where a.provider_event_ms <= excluded.provider_event_ms;
$$;
revoke execute on function public.upsert_apple_subscription(uuid, text, text, text, timestamptz, boolean, bigint) from public, anon, authenticated;
grant execute on function public.upsert_apple_subscription(uuid, text, text, text, timestamptz, boolean, bigint) to service_role;
