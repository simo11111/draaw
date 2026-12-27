create table if not exists public.profile_drawings (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  data_url text not null,
  saved_at timestamptz not null default now()
);

create index if not exists idx_profile_drawings_profile_id on public.profile_drawings(profile_id);
