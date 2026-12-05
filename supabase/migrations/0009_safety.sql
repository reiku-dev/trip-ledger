-- Trip Ledger: safer sharing.
-- 1. Edits are merged on the server, so two people editing a trip at once don't erase each other's changes.
-- 2. Roles: only the trip owner can remove people or change the invite link; only the owner, whoever added it,
--    or the people it's about can delete an expense, payment or comment.
-- 3. Error reports from the app, so you can see when something breaks on someone's phone.
-- Run after 0008. Safe to run more than once.

-- 1. Merging edits -------------------------------------------------------------
-- Merge a list of {id, ...} objects: replace changed ones in place, add new ones at the end, drop deleted ids.
create or replace function public.merge_by_id(old jsonb, upd jsonb, del text[])
returns jsonb language sql immutable set search_path = public as $$
  with o as (select v, i from jsonb_array_elements(coalesce(old, '[]'::jsonb)) with ordinality as t(v, i)),
       u as (select v, i from jsonb_array_elements(coalesce(upd, '[]'::jsonb)) with ordinality as t(v, i)),
       kept as (
         select coalesce(u.v, o.v) as v, o.i::numeric as i from o left join u on u.v->>'id' = o.v->>'id'
         where not (coalesce(o.v->>'id', '') = any(coalesce(del, '{}')))
         union all
         select u.v, 1e9 + u.i from u where not exists (select 1 from o where o.v->>'id' = u.v->>'id')
       )
  select coalesce(jsonb_agg(v order by i), '[]'::jsonb) from kept;
$$;

-- Apply a patch from the app:
-- {set: {field: value}, lists: {plan: {upd: [...], del: [ids]}}, journal: {upd: {day: {...}}, del: [days]}}
create or replace function public.patch_trip(t text, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare d jsonb; k text;
begin
  if not public.is_trip_member(t) then raise exception 'not_on_trip'; end if;
  select data into d from public.trips where id = t for update;
  if d is null then raise exception 'not_found'; end if;
  d := d || coalesce(p->'set', '{}'::jsonb);
  for k in select jsonb_object_keys(coalesce(p->'lists', '{}'::jsonb)) loop
    d := jsonb_set(d, array[k], public.merge_by_id(d->k, p->'lists'->k->'upd',
      array(select jsonb_array_elements_text(coalesce(p->'lists'->k->'del', '[]'::jsonb)))));
  end loop;
  if p ? 'journal' then
    d := jsonb_set(d, '{journal}', (coalesce(d->'journal', '{}'::jsonb) || coalesce(p->'journal'->'upd', '{}'::jsonb))
      - array(select jsonb_array_elements_text(coalesce(p->'journal'->'del', '[]'::jsonb))));
  end if;
  update public.trips set data = d, updated_at = now() where id = t;
end $$;
revoke all on function public.patch_trip(text, jsonb) from public, anon;
grant execute on function public.patch_trip(text, jsonb) to authenticated;

-- 2. Roles ------------------------------------------------------------------------
-- Only the owner can remove people from the trip or change the invite link.
create or replace function public.guard_trip_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_trip_owner(new.id) then return new; end if;
  if new.invite_code is distinct from old.invite_code then raise exception 'owner_only: only the trip owner can change the invite link'; end if;
  if jsonb_array_length(coalesce(new.data->'members', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'members', '[]'::jsonb)) then
    raise exception 'owner_only: only the trip owner can remove people';
  end if;
  return new;
end $$;
drop trigger if exists guard_trip_update on public.trips;
create trigger guard_trip_update before update on public.trips for each row execute function public.guard_trip_update();

-- Deleting: the owner, whoever added it, or the people it's about. Older rows without "by" stay deletable by everyone.
create or replace function public.can_delete_item(t text, kind text, d jsonb)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_trip_owner(t) or coalesce(d->>'by', '') = '' or exists (
    select 1 from public.trip_members m where m.trip_id = t and m.user_id = auth.uid() and m.member_name is not null and (
      m.member_name = d->>'by'
      or (kind = 'expense' and m.member_name = d->>'paid')
      or (kind = 'payment' and m.member_name in (d->>'from', d->>'to'))
    ));
$$;
drop policy if exists "Members delete items" on public.trip_items;
create policy "Members delete items" on public.trip_items for delete to authenticated
  using (public.is_trip_member(trip_id) and public.can_delete_item(trip_id, kind, data));

-- 3. Error reports ----------------------------------------------------------------
create table if not exists public.app_errors (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  user_id  uuid default auth.uid() references auth.users (id) on delete set null,
  message  text not null check (char_length(message) <= 1000),
  stack    text check (char_length(stack) <= 6000),
  page     text check (char_length(page) <= 300),
  device   text check (char_length(device) <= 300),
  version  text check (char_length(version) <= 40)
);
alter table public.app_errors enable row level security;
drop policy if exists "Anyone can report an error" on public.app_errors;
create policy "Anyone can report an error" on public.app_errors for insert to anon, authenticated with check (user_id is null or user_id = auth.uid());
-- Nobody can read these from the app. Look at them in Supabase → Table Editor → app_errors.

-- Keep error reports for 90 days at most: old ones are cleared whenever a new one arrives.
create or replace function public.prune_app_errors() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.app_errors where at < now() - interval '90 days';
  return null;
end $$;
drop trigger if exists prune_app_errors on public.app_errors;
create trigger prune_app_errors after insert on public.app_errors for each statement execute function public.prune_app_errors();
