-- Add database-backed authentication columns and sessions table
alter table public.users
  add column if not exists password_hash text,
  add column if not exists auth_provider text not null default 'database';

create table if not exists public.user_sessions (
  id serial primary key,
  token_hash text not null unique,
  user_id integer not null references public.users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.user_sessions enable row level security;
