-- 0011 part 2 of 4. Run the parts in order.
create or replace function public.rename_in_item(kind text, d jsonb, a text, b text)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb := d; k text;
begin
if r->>'by' = a then r := jsonb_set(r, '{by}', to_jsonb(b)); end if;
if kind = 'expense' then
if r->>'paid' = a then r := jsonb_set(r, '{paid}', to_jsonb(b)); end if;
if jsonb_typeof(r->'split') = 'array' then
r := jsonb_set(r, '{split}', (select coalesce(jsonb_agg(case when x = to_jsonb(a) then to_jsonb(b) else x end order by i), '[]'::jsonb)
from jsonb_array_elements(r->'split') with ordinality s(x, i)));
end if;
foreach k in array array['payers', 'vals'] loop
if jsonb_typeof(r->k) = 'object' and (r->k) ? a then
r := jsonb_set(r, array[k], ((r->k) - a) || jsonb_build_object(b, r->k->a));
end if;
end loop;
if jsonb_typeof(r->'items') = 'array' then
r := jsonb_set(r, '{items}', (select coalesce(jsonb_agg(
case when jsonb_typeof(it->'who') = 'array' then jsonb_set(it, '{who}', (
select coalesce(jsonb_agg(case when w = to_jsonb(a) then to_jsonb(b) else w end order by j), '[]'::jsonb)
from jsonb_array_elements(it->'who') with ordinality v(w, j)))
else it end order by i), '[]'::jsonb)
from jsonb_array_elements(r->'items') with ordinality s(it, i)));
end if;
elsif kind = 'payment' then
if r->>'from' = a then r := jsonb_set(r, '{from}', to_jsonb(b)); end if;
if r->>'to' = a then r := jsonb_set(r, '{to}', to_jsonb(b)); end if;
end if;
return r;
end $$;

create or replace function public.rename_member(t text, old_name text, new_name text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
if auth.uid() is null then raise exception 'not_signed_in'; end if;
if not public.is_trip_member(t) then raise exception 'denied: you''re not on this trip' using errcode = '42501'; end if;
new_name := btrim(coalesce(new_name, ''));
if coalesce(old_name, '') = '' or new_name = '' or char_length(new_name) > 40 then
raise exception 'invalid: names can be 1 to 40 characters' using errcode = '22023';
end if;
if old_name = new_name then return 0; end if;
if exists (select 1 from public.trip_members where trip_id = t and member_name = old_name and user_id <> auth.uid()) then
raise exception 'denied: only % can change their own name', old_name using errcode = '42501';
end if;
if public.name_taken_by_other(t, new_name) then
raise exception 'denied: someone else on this trip already uses the name %', new_name using errcode = '42501';
end if;
update public.trip_items i set data = public.rename_in_item(i.kind, i.data, old_name, new_name), updated_at = now()
where i.trip_id = t and public.rename_in_item(i.kind, i.data, old_name, new_name) is distinct from i.data;
get diagnostics n = row_count;
return n;
end $$;

revoke all on function public.rename_member(text, text, text) from public, anon;

grant execute on function public.rename_member(text, text, text) to authenticated;

create or replace function public.sync_fund_items(t text, old_holder text)
returns integer language plpgsql security definer set search_path = public as $$
declare f jsonb; n integer := 0; m integer;
begin
if auth.uid() is null then raise exception 'not_signed_in'; end if;
if not public.is_trip_member(t) then raise exception 'denied: you''re not on this trip' using errcode = '42501'; end if;
select data->'fund' into f from public.trips where id = t;
if f is null or jsonb_typeof(f) = 'null' then
-- Fund turned off: money put in becomes ordinary payments, costs count as paid by the holder.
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

create or replace function public.trip_data_problem(old jsonb, d jsonb)
returns text language plpgsql immutable set search_path = public as $$
declare
k text; v jsonb;
strs text[] := array['id', 'name', 'country', 'countryCode', 'startDate', 'endDate', 'cur', 'sym', 'budgetCur', 'cover', 'view', 'lastCur'];
nums text[] := array['rate', 'budget', 'createdAt', 'updatedAt'];
arrs text[] := array['members', 'provinces', 'places', 'more', 'checklist', 'plan', 'flights'];
objs text[] := array['presence', 'journal'];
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

