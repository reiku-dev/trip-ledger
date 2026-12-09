-- Trip Ledger: saved places (trips.data.saved, merged by id), trip notes (trips.data.notes, up to 5000 characters)
-- and budgets per category (trips.data.catBudgets). Run after 0013. Safe to run more than once. Changes no data.

-- 0013's check, with the three new fields allowed.
create or replace function public.trip_data_problem(old jsonb, d jsonb)
returns text language plpgsql immutable set search_path = public as $$
declare
  k text; v jsonb;
  strs text[] := array['id', 'name', 'country', 'countryCode', 'startDate', 'endDate', 'cur', 'sym', 'budgetCur', 'cover', 'view', 'lastCur'];
  nums text[] := array['rate', 'budget', 'createdAt', 'updatedAt'];
  arrs text[] := array['members', 'provinces', 'places', 'more', 'checklist', 'plan', 'flights', 'stays', 'saved'];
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
    elsif k = 'notes' then
      if jsonb_typeof(v) not in ('string', 'null') or char_length(coalesce(v #>> '{}', '')) > 5000 then return 'notes must be text up to 5000 characters'; end if;
    elsif k = 'catBudgets' then
      if jsonb_typeof(v) not in ('object', 'null') or (jsonb_typeof(v) = 'object' and exists (
        select 1 from jsonb_each(v) c where c.key not in ('food', 'transport', 'lodging', 'activities', 'shopping', 'other') or jsonb_typeof(c.value) <> 'number')) then
        return 'category budgets must be amounts per category';
      end if;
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

-- 0013's patch_trip, with 'saved' merged by id.
create or replace function public.patch_trip(t text, p jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare d jsonb; k text;
begin
  if not public.is_trip_member(t) then raise exception 'not_on_trip'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or octet_length(p::text) > 1048576 then raise exception 'invalid: bad patch' using errcode = '22023'; end if;
  if exists (select 1 from jsonb_object_keys(p) x where x not in ('set', 'lists', 'journal')) then raise exception 'invalid: bad patch' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p->'set', '{}'::jsonb)) <> 'object' or jsonb_typeof(coalesce(p->'lists', '{}'::jsonb)) <> 'object' then
    raise exception 'invalid: bad patch' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(coalesce(p->'lists', '{}'::jsonb)) x where x not in ('plan', 'flights', 'checklist', 'stays', 'saved')) then
    raise exception 'invalid: only plan, flights, checklist, stays and saved places can be merged' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_each(coalesce(p->'lists', '{}'::jsonb)) l
             where jsonb_typeof(l.value) <> 'object'
                or jsonb_typeof(coalesce(l.value->'upd', '[]'::jsonb)) <> 'array'
                or jsonb_typeof(coalesce(l.value->'del', '[]'::jsonb)) <> 'array') then
    raise exception 'invalid: bad patch' using errcode = '22023';
  end if;
  if p ? 'journal' and (jsonb_typeof(p->'journal') <> 'object'
      or jsonb_typeof(coalesce(p->'journal'->'upd', '{}'::jsonb)) <> 'object'
      or jsonb_typeof(coalesce(p->'journal'->'del', '[]'::jsonb)) <> 'array') then
    raise exception 'invalid: bad patch' using errcode = '22023';
  end if;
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
