-- Trip Ledger: shared trips (like Splitwise).
-- * trip_members: which accounts can open a trip, and which person in the trip each account is.
-- * trip_items: one row per expense or payment, so people adding at the same time don't overwrite each other.
-- * trips.invite_code: the code in an invite link; anyone signed in with the link can join.
-- Safe to run once on an existing database: it moves existing expenses and payments into trip_items.

-- 1. Tables -------------------------------------------------------------------
create table if not exists public.trip_members (
  trip_id       text not null references public.trips (id) on delete cascade,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  member_name   text,                       -- the person in the trip this account is
  display_name  text,                       -- the account's own name, shown to others on the trip
  role          text not null default 'member' check (role in ('owner', 'member')),
  joined_at     timestamptz not null default now(),
  primary key (trip_id, user_id)
);
create index if not exists trip_members_user_idx on public.trip_members (user_id);

create table if not exists public.trip_items (
  trip_id     text not null references public.trips (id) on delete cascade,
  id          text not null,
  kind        text not null check (kind in ('expense', 'payment')),
  data        jsonb not null,
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (trip_id, id)
);

alter table public.trips add column if not exists invite_code text unique;

-- 2. Who belongs to a trip (security definer avoids RLS recursion) -----------
create or replace function public.is_trip_member(t text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trips where id = t and user_id = auth.uid())
      or exists (select 1 from public.trip_members where trip_id = t and user_id = auth.uid());
$$;

create or replace function public.is_trip_owner(t text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.trips where id = t and user_id = auth.uid());
$$;

-- 3. trips: members can read and edit; only the owner deletes -----------------
drop policy if exists "Users can read their own trips" on public.trips;
drop policy if exists "Users can update their own trips" on public.trips;
drop policy if exists "Users can delete their own trips" on public.trips;

create policy "Members can read trips" on public.trips for select to authenticated
  using (public.is_trip_member(id));
create policy "Members can update trips" on public.trips for update to authenticated
  using (public.is_trip_member(id)) with check (public.is_trip_member(id));
create policy "Owners can delete trips" on public.trips for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Members may change the trip's details but never who owns it.
revoke update on public.trips from authenticated;
grant update (data, updated_at, invite_code) on public.trips to authenticated;

-- 4. trip_members -------------------------------------------------------------
alter table public.trip_members enable row level security;

create policy "Members can see who is on a trip" on public.trip_members for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "Owners add themselves" on public.trip_members for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_trip_owner(trip_id));
create policy "Members update their own link" on public.trip_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Leave a trip, or owner removes someone" on public.trip_members for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_trip_owner(trip_id));

-- 5. trip_items ---------------------------------------------------------------
alter table public.trip_items enable row level security;

create policy "Members read items" on public.trip_items for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "Members add items" on public.trip_items for insert to authenticated
  with check (public.is_trip_member(trip_id));
create policy "Members edit items" on public.trip_items for update to authenticated
  using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id));
create policy "Members delete items" on public.trip_items for delete to authenticated
  using (public.is_trip_member(trip_id));

-- 6. Joining with an invite code ----------------------------------------------
-- Preview before joining: trip name, country and the names of people on it.
create or replace function public.trip_preview(code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', t.id,
    'name', t.data->>'name',
    'countryCode', t.data->>'countryCode',
    'cur', t.data->>'cur',
    'members', coalesce(t.data->'members', '[]'::jsonb),
    'taken', coalesce((select jsonb_agg(m.member_name) from public.trip_members m where m.trip_id = t.id and m.member_name is not null), '[]'::jsonb)
  )
  from public.trips t where t.invite_code = code;
$$;

create or replace function public.join_trip(code text, display text default null)
returns text language plpgsql security definer set search_path = public as $$
declare t text;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select id into t from public.trips where invite_code = code;
  if t is null then raise exception 'invalid_code'; end if;
  insert into public.trip_members (trip_id, user_id, role, display_name)
  values (t, auth.uid(), case when exists (select 1 from public.trips where id = t and user_id = auth.uid()) then 'owner' else 'member' end, display)
  on conflict (trip_id, user_id) do update set display_name = coalesce(excluded.display_name, public.trip_members.display_name);
  return t;
end $$;

revoke all on function public.trip_preview(text) from public, anon;
revoke all on function public.join_trip(text, text) from public, anon;
grant execute on function public.trip_preview(text) to authenticated;
grant execute on function public.join_trip(text, text) to authenticated;

-- 7. Move existing data -------------------------------------------------------
insert into public.trip_members (trip_id, user_id, member_name, role)
select id, user_id, nullif(data->>'me', ''), 'owner' from public.trips
on conflict (trip_id, user_id) do nothing;

insert into public.trip_items (trip_id, id, kind, data, created_by)
select t.id, e->>'id', 'expense', e, t.user_id
from public.trips t, jsonb_array_elements(coalesce(t.data->'expenses', '[]'::jsonb)) e
where e->>'id' is not null
on conflict (trip_id, id) do nothing;

insert into public.trip_items (trip_id, id, kind, data, created_by)
select t.id, p->>'id', 'payment', p, t.user_id
from public.trips t, jsonb_array_elements(coalesce(t.data->'payments', '[]'::jsonb)) p
where p->>'id' is not null
on conflict (trip_id, id) do nothing;

update public.trips set data = data - 'expenses' - 'payments' - 'me'
where data ? 'expenses' or data ? 'payments' or data ? 'me';

-- 8. Live updates -------------------------------------------------------------
alter publication supabase_realtime add table public.trip_items;
alter publication supabase_realtime add table public.trip_members;
