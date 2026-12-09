-- 0012 part 3 of 3. Run the parts in order.
create table if not exists public.item_history (
id       bigint generated always as identity primary key,
at       timestamptz not null default now(),
trip_id  text not null,
item_id  text not null,
kind     text not null,
action   text not null check (action in ('add', 'edit', 'delete')),
user_id  uuid references auth.users (id) on delete set null,
before   jsonb,
after    jsonb
);

create index if not exists item_history_trip_at_idx on public.item_history (trip_id, at desc);

alter table public.item_history enable row level security;

revoke all on public.item_history from anon, authenticated;

grant select on public.item_history to authenticated;

drop policy if exists "Trip owner reads the history" on public.item_history;

create policy "Trip owner reads the history" on public.item_history for select to authenticated using (public.is_trip_owner(trip_id));

create or replace function public.item_summary(kind text, d jsonb)
returns jsonb language sql immutable set search_path = public as $$
select case when d is null then null when kind = 'expense'
then jsonb_strip_nulls(jsonb_build_object('desc', left(d->>'desc', 80), 'amt', d->'amt', 'cur', d->>'cur', 'paid', d->>'paid'))
else jsonb_strip_nulls(jsonb_build_object('amt', d->'amt', 'cur', d->>'cur', 'from', d->>'from', 'to', d->>'to', 'pending', d->'pending'))
end;
$$;

create or replace function public.record_item_history()
returns trigger language plpgsql security definer set search_path = public as $$
declare k text := coalesce(new.kind, old.kind); t text := coalesce(new.trip_id, old.trip_id);
b jsonb; a jsonb;
begin
if k not in ('expense', 'payment') then return null; end if;
if not exists (select 1 from public.trips where id = t) then return null; end if; -- the whole trip is being deleted
b := case when tg_op = 'INSERT' then null else public.item_summary(k, old.data) end;
a := case when tg_op = 'DELETE' then null else public.item_summary(k, new.data) end;
if tg_op = 'UPDATE' and b is not distinct from a then return null; end if; -- nothing shown changed
insert into public.item_history (trip_id, item_id, kind, action, user_id, before, after)
values (t, coalesce(new.id, old.id), k, case tg_op when 'INSERT' then 'add' when 'UPDATE' then 'edit' else 'delete' end, auth.uid(), b, a);
delete from public.item_history where trip_id = t and at < now() - interval '365 days';
return null;
end $$;

drop trigger if exists record_item_history on public.trip_items;

create trigger record_item_history after insert or update or delete on public.trip_items
for each row execute function public.record_item_history();

create or replace function public.forget_trip_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
delete from public.item_history where trip_id = old.id;
return null;
end $$;

drop trigger if exists forget_trip_history on public.trips;

create trigger forget_trip_history after delete on public.trips for each row execute function public.forget_trip_history();

