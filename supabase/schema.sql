-- Run this once in Supabase → SQL Editor.

create table if not exists items (
  collection text not null,           -- settings | gallery | events | notices | funds | messages
  id         text not null,
  data       jsonb not null,
  sort       bigint not null default 0,
  created_at timestamptz not null default now(),
  primary key (collection, id)
);

create table if not exists members (
  id         text primary key,
  code       text,
  name_en    text,
  name_bn    text,
  role       text default 'Member',
  blood      text,
  phone      text,
  email      text,
  joined     text,
  status     text default 'Active',
  photo      text,
  approval   text not null default 'pending',   -- pending | approved | rejected
  username   text unique,
  pass_hash  text,
  created_at timestamptz not null default now()
);

-- Let the server (service_role) use the tables. Newer Supabase projects do not grant this automatically.
grant usage on schema public to service_role;
grant all on table public.items   to service_role;
grant all on table public.members to service_role;
alter default privileges in schema public grant all on tables to service_role;

-- Only the server (service-role key) may touch these tables; browsers never talk to Supabase directly.
alter table items   enable row level security;
alter table members enable row level security;

-- Public bucket for uploaded photos (reading is public, writing only via the server).
insert into storage.buckets (id, name, public) values ('photos', 'photos', true)
on conflict (id) do update set public = true;
