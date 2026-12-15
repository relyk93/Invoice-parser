-- Opt-in: email each parsed invoice to the user's own account address.
alter table public.user_settings add column if not exists email_results boolean not null default false;

-- Cooldown for the "send test email" button (protects the shared sending quota).
alter table public.user_settings add column if not exists last_test_email_at timestamptz;
