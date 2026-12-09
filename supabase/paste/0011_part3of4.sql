-- 0011 part 3 of 4. Run the parts in order.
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
if new.invite_code is distinct from old.invite_code then raise exception 'owner_only: only the trip owner can change the invite link'; end if;
if jsonb_array_length(coalesce(new.data->'members', '[]'::jsonb)) < jsonb_array_length(coalesce(old.data->'members', '[]'::jsonb)) then
raise exception 'owner_only: only the trip owner can remove people';
end if;
else
if char_length(new.id) > 64 then raise exception 'invalid: trip id is too long' using errcode = '22023'; end if;
p := public.trip_data_problem(null, new.data);
if p is not null then raise exception 'invalid: %', p using errcode = '22023'; end if;
end if;
return new;
end $$;

drop trigger if exists guard_trip_update on public.trips;

create trigger guard_trip_update before update on public.trips for each row execute function public.guard_trip_update();

drop trigger if exists guard_trip_insert on public.trips;

create trigger guard_trip_insert before insert on public.trips for each row execute function public.guard_trip_update();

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
if exists (select 1 from jsonb_object_keys(coalesce(p->'lists', '{}'::jsonb)) x where x not in ('plan', 'flights', 'checklist')) then
raise exception 'invalid: only plan, flights and checklist can be merged' using errcode = '22023';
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

update storage.buckets
set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'trip-media';

drop policy if exists "Trip members replace trip files" on storage.objects;

create policy "Trip members replace trip files" on storage.objects for update to authenticated
using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'trips'
and (owner_id = (select auth.uid())::text or public.is_trip_owner((storage.foldername(name))[2])))
with check (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'trips' and public.is_trip_member((storage.foldername(name))[2]));

drop policy if exists "Trip members delete trip files" on storage.objects;

create policy "Trip members delete trip files" on storage.objects for delete to authenticated
using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'trips'
and (owner_id = (select auth.uid())::text or public.is_trip_owner((storage.foldername(name))[2])));

drop policy if exists "Replace your own files" on storage.objects;

create policy "Replace your own files" on storage.objects for update to authenticated
using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text)
with check (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text);

alter table public.app_errors alter column user_id drop default;

create index if not exists app_errors_at_idx on public.app_errors (at);

create or replace function public.scrub_text(s text)
returns text language sql immutable set search_path = public as $$
select regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(s, ''),
'eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}', '[jwt]', 'g'),
'[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g'),
'((api[_-]?key|apikey|access_token|refresh_token|token|secret|password|passwd|authorization)["'':= ]+(Bearer )?)[^\s&"'',;]+', '\1[redacted]', 'gi'),
'\m[0-9]{12,19}\M', '[number]', 'g');
$$;

