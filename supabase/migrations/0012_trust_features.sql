-- Trip Ledger: trust features. Run after 0011. Safe to run more than once. No existing row is changed or deleted.
-- 1. Invite links: new links expire (links made before this keep working), and each account gets
--    at most 10 wrong invite codes an hour, so codes can't be guessed.
-- 2. Payments: a payment to someone with an account only counts once that person confirms it
--    (or the trip owner does). Before, the app did this; now the database enforces it.
-- 3. Common fund: the trip owner can choose that only they can change or turn off the fund.
-- 4. Payment details (bank/e-wallet, QR) are no longer readable by everyone on a trip. The app's server
--    gives each person only the details of the people they owe (app/api/pay).
-- 5. Change history: every expense and payment added, edited or deleted is recorded; only the trip owner can read it.

-- 1. Invite links -------------------------------------------------------------------------------
alter table public.trips add column if not exists invite_expires_at timestamptz;
grant update (invite_expires_at) on public.trips to authenticated;

create table if not exists public.join_attempts (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references auth.users (id) on delete cascade,
  at       timestamptz not null default now()
);
create index if not exists join_attempts_user_at_idx on public.join_attempts (user_id, at desc);
alter table public.join_attempts enable row level security;
revoke all on public.join_attempts from anon, authenticated; -- server functions only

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

-- Returns the trip id, or null for a wrong or expired code (null instead of an error, so the attempt is counted).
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

-- 3. Trip details: the new fundOwnerOnly setting is allowed (redefines 0011's check) ---------------------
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

-- 0011's guard, plus: invite expiry and the fund setting are the owner's; an owner-only fund can't be changed by others.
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

-- 0011's sync_fund_items, refusing others when the fund is owner-only.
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

-- 2. Payments need the receiver's OK -------------------------------------------------------------------
-- Is this name linked to an account other than the caller's?  (exact match, like the app)
create or replace function public.linked_other(t text, n text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(n, '') <> '' and exists (
    select 1 from public.trip_members m where m.trip_id = t and m.member_name = n and m.user_id is distinct from auth.uid());
$$;

-- 0011's guard_trip_item, plus the payment rule.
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

-- 4. Payment details only for the people you owe --------------------------------------------------------
-- Everyone on a trip can still see names; `pay` is read by the app's server (service role) instead.
revoke select on public.trip_members from anon, authenticated;
grant select (trip_id, user_id, member_name, display_name, role, joined_at) on public.trip_members to authenticated;
-- Your own rows, payment details included.
create or replace function public.my_pay_rows()
returns table (trip_id text, pay jsonb) language sql stable security definer set search_path = public as $$
  select m.trip_id, m.pay from public.trip_members m where m.user_id = auth.uid();
$$;
revoke all on function public.my_pay_rows() from public, anon;
grant execute on function public.my_pay_rows() to authenticated;

-- Payment QR codes: only you can read your own files now; the server hands out short-lived links to the people who owe you.
drop policy if exists "Read files of people you travel with" on storage.objects;
drop policy if exists "Read your own files" on storage.objects;
create policy "Read your own files" on storage.objects for select to authenticated
  using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text);

-- 5. Change history ---------------------------------------------------------------------------------------
create table if not exists public.item_history (
  id       bigint generated always as identity primary key,
  at       timestamptz not null default now(),
  trip_id  text not null,
  item_id  text not null,
  kind     text not null,
  action   text not null check (action in ('add', 'edit', 'delete')),
  user_id  uuid references auth.users (id) on delete set null, -- a deleted account shows as "someone"
  before   jsonb,
  after    jsonb
);
create index if not exists item_history_trip_at_idx on public.item_history (trip_id, at desc);
alter table public.item_history enable row level security;
revoke all on public.item_history from anon, authenticated;
grant select on public.item_history to authenticated;
drop policy if exists "Trip owner reads the history" on public.item_history;
create policy "Trip owner reads the history" on public.item_history for select to authenticated using (public.is_trip_owner(trip_id));

-- The few fields worth showing, not the whole item.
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
