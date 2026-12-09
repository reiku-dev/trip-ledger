-- 0012 part 2 of 3. Run the parts in order.
create or replace function public.guard_trip_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare p text;
begin
if auth.uid() is null then return new; end if; -- server (service role) and migrations
if tg_op = 'UPDATE' then
if new.id is distinct from old.id or new.user_id is distinct from old.user_id then
raise exception 'owner_only: a trip''s owner can''t be changed';
end if;
p := public.trip_data_problem(old.data, new.data);
if p is not null then raise exception 'invalid: %', p using errcode = '22023'; end if;
if public.is_trip_owner(new.id) then return new; end if;
if new.invite_code is distinct from old.invite_code or new.invite_expires_at is distinct from old.invite_expires_at then
raise exception 'owner_only: only the trip owner can change the invite link';
end if;
if jsonb_array_length(coalesce(new.data->'members', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'members', '[]'::jsonb)) then
raise exception 'owner_only: only the trip owner can remove people';
end if;
if (new.data->'fundOwnerOnly') is distinct from (old.data->'fundOwnerOnly') then
raise exception 'owner_only: only the trip owner can change who manages the fund';
end if;
if coalesce((old.data->>'fundOwnerOnly')::boolean, false) and (new.data->'fund') is distinct from (old.data->'fund') then
raise exception 'owner_only: only the trip owner can change the common fund';
end if;
else
if char_length(new.id) > 64 then raise exception 'invalid: trip id is too long' using errcode = '22023'; end if;
p := public.trip_data_problem(null, new.data);
if p is not null then raise exception 'invalid: %', p using errcode = '22023'; end if;
end if;
return new;
end $$;

create or replace function public.sync_fund_items(t text, old_holder text)
returns integer language plpgsql security definer set search_path = public as $$
declare f jsonb; n integer := 0; m integer;
begin
if auth.uid() is null then raise exception 'not_signed_in'; end if;
if not public.is_trip_member(t) then raise exception 'denied: you''re not on this trip' using errcode = '42501'; end if;
if public.fund_owner_only(t) and not public.is_trip_owner(t) then
raise exception 'owner_only: only the trip owner can change the common fund';
end if;
select data->'fund' into f from public.trips where id = t;
if f is null or jsonb_typeof(f) = 'null' then
update public.trip_items set data = jsonb_set(data, '{fund}', 'false'), updated_at = now()
where trip_id = t and kind = 'payment' and data->>'fund' = 'true';
get diagnostics m = row_count; n := n + m;
update public.trip_items set data = jsonb_set(data, '{fromFund}', 'false'), updated_at = now()
where trip_id = t and kind = 'expense' and data->>'fromFund' = 'true';
get diagnostics m = row_count; n := n + m;
elsif coalesce(old_holder, '') <> '' and f->>'holder' is distinct from old_holder then
update public.trip_items set data = jsonb_set(data, '{to}', f->'holder'), updated_at = now()
where trip_id = t and kind = 'payment' and data->>'fund' = 'true' and data->>'to' = old_holder;
get diagnostics m = row_count; n := n + m;
update public.trip_items set data = jsonb_set(data, '{paid}', f->'holder'), updated_at = now()
where trip_id = t and kind = 'expense' and data->>'fromFund' = 'true' and data->>'paid' = old_holder;
get diagnostics m = row_count; n := n + m;
end if;
return n;
end $$;

revoke all on function public.sync_fund_items(text, text) from public, anon;

grant execute on function public.sync_fund_items(text, text) to authenticated;

create or replace function public.linked_other(t text, n text)
returns boolean language sql stable security definer set search_path = public as $$
select coalesce(n, '') <> '' and exists (
select 1 from public.trip_members m where m.trip_id = t and m.member_name = n and m.user_id is distinct from auth.uid());
$$;

create or replace function public.guard_trip_item()
returns trigger language plpgsql set search_path = public as $$
declare fresh boolean;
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
-- A payment to someone else with an account stays "waiting" until they (or the owner) confirm it.
-- On an upsert of an existing row the INSERT trigger runs first; the UPDATE trigger then checks the edit.
if new.kind = 'payment' and not public.is_trip_owner(new.trip_id) and public.linked_other(new.trip_id, new.data->>'to')
and coalesce(new.data->>'pending', 'false') <> 'true' then
fresh := tg_op = 'INSERT';
if fresh and public.item_exists(new.trip_id, new.id) then return new; end if;
if fresh or coalesce(old.data->>'pending', 'false') = 'true'
or (old.data->'amt') is distinct from (new.data->'amt') or (old.data->>'cur') is distinct from (new.data->>'cur')
or (old.data->>'from') is distinct from (new.data->>'from') or (old.data->>'to') is distinct from (new.data->>'to') then
raise exception 'denied: % needs to confirm this payment', new.data->>'to' using errcode = '42501';
end if;
end if;
return new;
end $$;

revoke select on public.trip_members from anon, authenticated;

grant select (trip_id, user_id, member_name, display_name, role, joined_at) on public.trip_members to authenticated;

create or replace function public.my_pay_rows()
returns table (trip_id text, pay jsonb) language sql stable security definer set search_path = public as $$
select m.trip_id, m.pay from public.trip_members m where m.user_id = auth.uid();
$$;

revoke all on function public.my_pay_rows() from public, anon;

grant execute on function public.my_pay_rows() to authenticated;

drop policy if exists "Read files of people you travel with" on storage.objects;

drop policy if exists "Read your own files" on storage.objects;

create policy "Read your own files" on storage.objects for select to authenticated
using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text);

