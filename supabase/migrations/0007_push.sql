-- Trip Ledger: phone notifications.
-- Each phone that turns on notifications saves its push address here. Only you can see or change yours;
-- the app's server (with the service key) reads them to send notifications to people on your trips.
create table if not exists public.push_subs (
  endpoint    text primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists push_subs_user_idx on public.push_subs (user_id);
alter table public.push_subs enable row level security;

drop policy if exists "Own push subscriptions" on public.push_subs;
create policy "Own push subscriptions" on public.push_subs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
