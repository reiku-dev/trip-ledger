-- Trip Ledger: security hardening.
-- Run after 0010. Safe to run more than once. Nothing is dropped or rewritten: no table, column or row of
-- existing data is deleted or changed. It only tightens who may change what, and adds checks on new writes.
--
-- 1. trip_members: people can change only their own name, display name and payment details on a trip.
--    They can no longer move their row to another trip (which let anyone join any trip by its id),
--    make themselves owner, or take a name that another account on the trip already uses.
-- 2. trip_items: editing an expense, payment, comment or activity entry follows the same rules as the app:
--    the trip owner, whoever added it, or the people it's about. "Added by" can't be forged or changed.
--    Renaming someone and changing the common fund go through two small server functions instead.
-- 3. Trip details: only known fields with the right types and sizes can be saved (patch_trip and direct updates).
-- 4. Photos: bucket size/type limits are enforced even if the bucket existed before 0005; only the person
--    who uploaded a trip photo, or the trip owner, can replace or delete it.
-- 5. Error reports: no account id is stored, secrets and emails are scrubbed, and floods are dropped.
-- 6. Push notifications: a log the server uses to rate-limit /api/push (only the server can see it).
-- 7. Indexes for the daily reminders.

-- 0. Helpers ------------------------------------------------------------------------
-- Is this statement coming straight from the app (PostgREST as anon/authenticated)?
-- Security-definer functions, the service role and migrations run as other roles and are trusted.
create or replace function public.from_app()
returns boolean language sql stable set search_path = public as $$
  select current_user in ('anon', 'authenticated');
$$;

-- Is this name linked to an account other than the caller's on this trip? (case-insensitive)
create or replace function public.name_taken_by_other(t text, n text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(btrim(n), '') <> '' and exists (
    select 1 from public.trip_members m
    where m.trip_id = t and lower(m.member_name) = lower(btrim(n)) and m.user_id is distinct from auth.uid());
$$;
revoke all on function public.name_taken_by_other(text, text) from public, anon;
grant execute on function public.name_taken_by_other(text, text) to authenticated;

-- 1. trip_members ----------------------------------------------------------------------
-- Only these columns can be changed from the app. trip_id, user_id and role can't.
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

-- 2. trip_items ------------------------------------------------------------------------
-- Same rules as canEditExpense / canEditPayment in lib/ledger.ts. Rows without "by" (older ones) stay editable.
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

-- Does this item exist already? (An upsert of an existing item is an edit: the edit rules below decide.)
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

-- What a row is (its trip, id, kind, who created it, and who added it) never changes from the app.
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

-- Replace one person's name with another inside an item.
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

-- Rename a person on every expense, payment, comment and activity entry of a trip.
-- Same rule as the app: a name nobody's account is linked to can be renamed by anyone on the trip;
-- a linked name only by that account. The trip's own details (members, fund, flights) are saved by the app.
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

-- After the common fund changes hands or is turned off, move its payments and costs to match.
-- Only does what the trip's saved fund says, so it can't be used to rewrite other items.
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

-- 3. Trip details ---------------------------------------------------------------------------
-- What's wrong with a trip's details, or null. Only fields that changed are checked, so existing trips keep working.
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

-- Only the owner can remove people or change the invite link (from 0009), plus the checks above.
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

-- patch_trip from 0009, with its shape checked. The result is checked again by the trigger above.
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

-- 4. Photos -----------------------------------------------------------------------------------
-- 0005 used "on conflict do nothing", so a bucket made earlier by hand may have no limits. Set them.
update storage.buckets
set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'trip-media';

-- Anyone on the trip can still add and view trip photos. Replacing or deleting one is for whoever uploaded it
-- or the trip owner (the daily cleanup removes photos nothing uses any more, with the server key).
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

-- 5. Error reports ------------------------------------------------------------------------------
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

create or replace function public.guard_app_error()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Drop floods quietly: at most 60 reports in 10 minutes and 20,000 kept in all.
  if (select count(*) from public.app_errors where at > now() - interval '10 minutes') >= 60 then return null; end if;
  if (select count(*) from public.app_errors) >= 20000 then return null; end if;
  new.user_id := null; -- reports are anonymous
  new.at := now();
  new.message := left(public.scrub_text(new.message), 1000);
  new.stack := nullif(left(public.scrub_text(new.stack), 6000), '');
  new.page := nullif(left(split_part(split_part(public.scrub_text(new.page), '?', 1), '#', 1), 300), '');
  new.device := nullif(left(new.device, 300), '');
  new.version := nullif(left(new.version, 40), '');
  return new;
end $$;
drop trigger if exists guard_app_error on public.app_errors;
create trigger guard_app_error before insert on public.app_errors for each row execute function public.guard_app_error();

-- 6. Push notification log (rate limits for /api/push) -----------------------------------------
create table if not exists public.push_events (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  user_id  uuid not null references auth.users (id) on delete cascade,
  trip_id  text,
  event    text not null check (char_length(event) <= 40),
  key      text check (char_length(key) <= 200)
);
create index if not exists push_events_user_at_idx on public.push_events (user_id, at desc);
alter table public.push_events enable row level security;
-- No policies: only the server (service role) reads and writes it.
revoke all on public.push_events from anon, authenticated;

-- 7. Indexes for the daily reminders ---------------------------------------------------------------
create index if not exists trip_items_installments_idx on public.trip_items (trip_id)
  where kind = 'expense' and (data->>'inst') is not null;
create index if not exists trips_end_date_idx on public.trips ((data->>'endDate'));
create index if not exists trips_data_gin_idx on public.trips using gin (data jsonb_path_ops);
