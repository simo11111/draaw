-- 0014_dm_messages.sql
-- Additive: private direct messages between players. All writes go through
-- the Worker with the service-role key; clients only get SELECT on their own
-- conversations (used by Realtime for signed-in players).

create table if not exists public.dm_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  receiver_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint dm_not_self check (sender_id <> receiver_id)
);

create index if not exists dm_pair_idx
  on public.dm_messages (sender_id, receiver_id, created_at desc);
create index if not exists dm_receiver_idx
  on public.dm_messages (receiver_id, created_at desc);

alter table public.dm_messages enable row level security;

drop policy if exists "dm read own" on public.dm_messages;
create policy "dm read own" on public.dm_messages for select
  to authenticated
  using (auth.uid() = sender_id or auth.uid() = receiver_id);

revoke all on public.dm_messages from anon, authenticated;
grant select on public.dm_messages to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.dm_messages';
    exception when duplicate_object then null;
    end;
  end if;
end $$;
