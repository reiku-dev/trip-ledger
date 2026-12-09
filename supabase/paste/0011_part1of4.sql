-- 0011 part 1 of 4. Run the parts in order.
create or replace function public.from_app()
returns boolean language sql stable set search_path = public as $$
select current_user in ('anon', 'authenticated');
$$;

create or replace function public.name_taken_by_other(t text, n text)
returns boolean language sql stable security definer set search_path = public as $$
select coalesce(btrim(n), '') <> '' and exists (
select 1 from public.trip_members m
where m.trip_id = t and lower(m.member_name) = lower(btrim(n)) and m.user_id is distinct from auth.uid());
$$;

revoke all on function public.name_taken_by_other(text, text) from public, anon;

grant execute on function public.name_taken_by_other(text, text) to authenticated;

revoke update on public.trip_members from anon, authenticated;

grant update (member_name, display_name, pay) on public.trip_members to authenticated;

create or replace function public.guard_trip_member()
returns trigger language plpgsql set search_path = public as $$
begin
if not public.from_app() then return new; end if;
if tg_op = 'UPDATE' and (new.trip_id is distinct from old.trip_id or new.user_id is distinct from old.user_id or new.role is distinct from old.role) then
raise exception 'denied: you can only change your own name on a trip' using errcode = '42501';
end if;
if tg_op = 'INSERT' and new.user_id is distinct from auth.uid() then
raise exception 'denied: you can only add yourself' using errcode = '42501';
end if;
if new.member_name is not null and (tg_op = 'INSERT' or new.member_name is distinct from old.member_name) then
if char_length(btrim(new.member_name)) = 0 or char_length(new.member_name) > 40 then
raise exception 'invalid: names can be 1 to 40 characters' using errcode = '22023';
end if;
if public.name_taken_by_other(new.trip_id, new.member_name) then
raise exception 'denied: someone else on this trip already uses the name %', new.member_name using errcode = '42501';
end if;
end if;
if char_length(coalesce(new.display_name, '')) > 80 then raise exception 'invalid: display name is too long' using errcode = '22023'; end if;
if new.pay is not null and octet_length(new.pay::text) > 4096 then raise exception 'invalid: payment details are too long' using errcode = '22023'; end if;
return new;
end $$;

drop trigger if exists guard_trip_member on public.trip_members;

create trigger guard_trip_member before insert or update on public.trip_members
for each row execute function public.guard_trip_member();

create or replace function public.can_edit_item(t text, kind text, d jsonb)
returns boolean language sql stable security definer set search_path = public as $$
select public.is_trip_owner(t) or coalesce(d->>'by', '') = '' or exists (
select 1 from public.trip_members m where m.trip_id = t and m.user_id = auth.uid() and m.member_name is not null and (
m.member_name = d->>'by'
or (kind = 'expense' and (m.member_name = d->>'paid'
or (jsonb_typeof(d->'payers') = 'object' and (d->'payers') ? m.member_name)))
or (kind = 'payment' and m.member_name in (d->>'from', d->>'to'))
));
$$;

revoke all on function public.can_edit_item(text, text, jsonb) from public, anon;

grant execute on function public.can_edit_item(text, text, jsonb) to authenticated;

create or replace function public.item_exists(t text, i text)
returns boolean language sql stable security definer set search_path = public as $$
select exists (select 1 from public.trip_items where trip_id = t and id = i);
$$;

revoke all on function public.item_exists(text, text) from public, anon;

grant execute on function public.item_exists(text, text) to authenticated;

drop policy if exists "Members add items" on public.trip_items;

create policy "Members add items" on public.trip_items for insert to authenticated
with check (
public.is_trip_member(trip_id)
and created_by = (select auth.uid())
and (public.is_trip_owner(trip_id) or not public.name_taken_by_other(trip_id, data->>'by') or public.item_exists(trip_id, id))
);

drop policy if exists "Members edit items" on public.trip_items;

create policy "Members edit items" on public.trip_items for update to authenticated
using (public.is_trip_member(trip_id) and (created_by = (select auth.uid()) or public.can_edit_item(trip_id, kind, data)))
with check (public.is_trip_member(trip_id));

create or replace function public.guard_trip_item()
returns trigger language plpgsql set search_path = public as $$
begin
if not public.from_app() then return new; end if;
if char_length(new.id) > 64 then raise exception 'invalid: id is too long' using errcode = '22023'; end if;
if jsonb_typeof(new.data) <> 'object' then raise exception 'invalid: item must be an object' using errcode = '22023'; end if;
if octet_length(new.data::text) > 65536 and (tg_op = 'INSERT' or octet_length(new.data::text) > octet_length(old.data::text)) then
raise exception 'invalid: this item is too big to save' using errcode = '22023';
end if;
if tg_op = 'UPDATE' then
if new.trip_id is distinct from old.trip_id or new.id is distinct from old.id or new.kind is distinct from old.kind
or new.created_by is distinct from old.created_by then
raise exception 'denied: items can''t be moved' using errcode = '42501';
end if;
if coalesce(old.data->>'by', '') <> '' and (new.data->>'by') is distinct from (old.data->>'by') and not public.is_trip_owner(new.trip_id) then
raise exception 'denied: who added an item can''t be changed' using errcode = '42501';
end if;
end if;
return new;
end $$;

drop trigger if exists guard_trip_item on public.trip_items;

create trigger guard_trip_item before insert or update on public.trip_items
for each row execute function public.guard_trip_item();

