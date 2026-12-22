-- One-time sign-in codes. NOT applied anywhere yet: needs Rivka's approval.
-- No email address and no code are stored, only keyed hashes. Server (service_role) access only.
create table if not exists public.hadracot_login_codes (
  id bigint generated always as identity primary key,
  email_key text not null,
  code_hash text not null,
  attempts int not null default 0,
  used boolean not null default false,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists hadracot_login_codes_key_idx on public.hadracot_login_codes (email_key, created_at desc);
alter table public.hadracot_login_codes enable row level security;
revoke all on public.hadracot_login_codes from anon, authenticated;
