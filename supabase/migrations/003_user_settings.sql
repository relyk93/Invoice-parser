-- Per-user integration settings (webhook trigger). Server-only: RLS on, no policies.
create table if not exists public.user_settings (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  webhook_url    text,
  webhook_secret text,
  updated_at     timestamptz not null default now()
);
alter table public.user_settings enable row level security;
