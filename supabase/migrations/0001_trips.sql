-- Trip Ledger: one row per trip. The whole trip (people, expenses, payments)
-- is stored as JSON in `data`. Row Level Security keeps each user's trips private.

create table if not exists public.trips (
  id          text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  data        jsonb not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists trips_user_id_idx on public.trips (user_id);

alter table public.trips enable row level security;

create policy "Users can read their own trips"
  on public.trips for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can add their own trips"
  on public.trips for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own trips"
  on public.trips for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own trips"
  on public.trips for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Live updates when the same account edits a trip on another device.
alter publication supabase_realtime add table public.trips;
