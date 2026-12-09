-- 0012 part 1 of 3. Run the parts in order.
alter table public.trips add column if not exists invite_expires_at timestamptz;

grant update (invite_expires_at) on public.trips to authenticated;

create table if not exists public.join_attempts (
id       bigint generated always as identity primary key,
user_id  uuid not null references auth.users (id) on delete cascade,
at       timestamptz not null default now()
);

create index if not exists join_attempts_user_at_idx on public.join_attempts (user_id, at desc);

alter table public.join_attempts enable row level security;

revoke all on public.join_attempts from anon, authenticated;

create or replace function public.check_join_attempts()
returns void language plpgsql security definer set search_path = public as $$
begin
delete from public.join_attempts where at < now() - interval '1 day';
if (select count(*) from public.join_attempts where user_id = auth.uid() and at > now() - interval '1 hour') >= 10 then
raise exception 'denied: too many wrong invite codes. Try again in an hour' using errcode = '42501';
end if;
end $$;

revoke all on function public.check_join_attempts() from public, anon, authenticated;

create or replace function public.trip_preview(code text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare r jsonb;
begin
if auth.uid() is null then raise exception 'not_signed_in'; end if;
perform public.check_join_attempts();
select jsonb_build_object(
'id', t.id,
'name', t.data->>'name',
'countryCode', t.data->>'countryCode',
'cur', t.data->>'cur',
'members', coalesce(t.data->'members', '[]'::jsonb),
'taken', coalesce((select jsonb_agg(m.member_name) from public.trip_members m where m.trip_id = t.id and m.member_name is not null), '[]'::jsonb)
) into r
from public.trips t where t.invite_code = code and (t.invite_expires_at is null or t.invite_expires_at > now());
if r is null then insert into public.join_attempts (user_id) values (auth.uid()); end if;
return r;
end $$;

create or replace function public.join_trip(code text, display text default null)
returns text language plpgsql security definer set search_path = public as $$
declare t text;
begin
if auth.uid() is null then raise exception 'not_signed_in'; end if;
perform public.check_join_attempts();
select id into t from public.trips where invite_code = code and (invite_expires_at is null or invite_expires_at > now());
if t is null then
insert into public.join_attempts (user_id) values (auth.uid());
return null;
end if;
insert into public.trip_members (trip_id, user_id, role, display_name)
values (t, auth.uid(), case when exists (select 1 from public.trips where id = t and user_id = auth.uid()) then 'owner' else 'member' end, display)
on conflict (trip_id, user_id) do update set display_name = coalesce(excluded.display_name, public.trip_members.display_name);
return t;
end $$;

revoke all on function public.trip_preview(text) from public, anon;

revoke all on function public.join_trip(text, text) from public, anon;

grant execute on function public.trip_preview(text) to authenticated;

grant execute on function public.join_trip(text, text) to authenticated;

create or replace function public.trip_data_problem(old jsonb, d jsonb)
returns text language plpgsql immutable set search_path = public as $$
declare
k text; v jsonb;
strs text[] := array['id', 'name', 'country', 'countryCode', 'startDate', 'endDate', 'cur', 'sym', 'budgetCur', 'cover', 'view', 'lastCur'];
nums text[] := array['rate', 'budget', 'createdAt', 'updatedAt'];
arrs text[] := array['members', 'provinces', 'places', 'more', 'checklist', 'plan', 'flights'];
objs text[] := array['presence', 'journal'];
bools text[] := array['fundOwnerOnly'];
begin
if d is null or jsonb_typeof(d) <> 'object' then return 'trip details must be an object'; end if;
if octet_length(d::text) > 1048576 and (old is null or octet_length(d::text) > octet_length(old::text)) then
return 'this trip is too big to save';
end if;
for k, v in select key, value from jsonb_each(d) loop
if old is not null and (old->k) is not distinct from v then continue; end if;
if k = any(strs) then
if jsonb_typeof(v) not in ('string', 'null') or char_length(coalesce(v #>> '{}', '')) > 300 then return k || ' must be short text'; end if;
elsif k = any(nums) then
if jsonb_typeof(v) not in ('number', 'null') then return k || ' must be a number'; end if;
elsif k = any(bools) then
if jsonb_typeof(v) not in ('boolean', 'null') then return k || ' must be true or false'; end if;
elsif k = any(arrs) then
if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) > 2000 then return k || ' must be a list'; end if;
if k = 'members' and (jsonb_array_length(v) > 100 or exists (
select 1 from jsonb_array_elements(v) x where jsonb_typeof(x) <> 'string' or char_length(x #>> '{}') > 40)) then
return 'members must be up to 100 names of up to 40 characters';
end if;
elsif k = any(objs) then
if jsonb_typeof(v) <> 'object' then return k || ' must be an object'; end if;
elsif k = 'fund' then
if jsonb_typeof(v) not in ('object', 'null') then return 'fund must be an object'; end if;
else
return k || ' can''t be saved in trip details';
end if;
end loop;
return null;
end $$;

create or replace function public.fund_owner_only(t text)
returns boolean language sql stable security definer set search_path = public as $$
select coalesce((select (data->>'fundOwnerOnly')::boolean from public.trips where id = t), false);
$$;

