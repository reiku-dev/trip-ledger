-- Trip Ledger: security follow-up. Run after 0014. Safe to run more than once. Changes no stored data.
-- 1. Trip roster: someone who isn't the owner could replace a person on data.members with another name, as long as
--    the count stayed the same (0011/0012 only checked that the list didn't get shorter). Now every existing name must
--    stay, as many times as it appeared; adding names still works. Renaming goes through rename_member(), which now
--    also renames the person in the trip details (roster, fund holder, flights, who's there, saved places) itself.
-- 2. Push rate limits are checked and logged in one locked database call (push_allow), so parallel requests can't
--    slip past the limits. Only the server (service role) can call it.

-- 1. Roster ------------------------------------------------------------------------------------------------
-- Does the new roster lack any name of the old one (counting repeats)? Anything that isn't a list counts as empty.
create or replace function public.roster_lost(o jsonb, n jsonb)
returns boolean language sql immutable set search_path = public as $$
  with a as (select x, count(*) c from jsonb_array_elements_text(case when jsonb_typeof(o) = 'array' then o else '[]'::jsonb end) x group by x),
       b as (select x, count(*) c from jsonb_array_elements_text(case when jsonb_typeof(n) = 'array' then n else '[]'::jsonb end) x group by x)
  select exists (select 1 from a left join b using (x) where coalesce(b.c, 0) < a.c);
$$;

-- Rename a person inside the trip details.
create or replace function public.rename_in_trip(d jsonb, a text, b text)
returns jsonb language plpgsql immutable set search_path = public as $$
declare r jsonb := d;
begin
  if jsonb_typeof(r->'members') = 'array' then
    r := jsonb_set(r, '{members}', (select coalesce(jsonb_agg(case when x = to_jsonb(a) then to_jsonb(b) else x end order by i), '[]'::jsonb)
                                    from jsonb_array_elements(r->'members') with ordinality s(x, i)));
  end if;
  if jsonb_typeof(r->'fund') = 'object' and r->'fund'->>'holder' = a then r := jsonb_set(r, '{fund,holder}', to_jsonb(b)); end if;
  if jsonb_typeof(r->'flights') = 'array' then
    r := jsonb_set(r, '{flights}', (select coalesce(jsonb_agg(
           case when jsonb_typeof(f->'who') = 'array' then jsonb_set(f, '{who}', (
             select coalesce(jsonb_agg(case when w = to_jsonb(a) then to_jsonb(b) else w end order by j), '[]'::jsonb)
             from jsonb_array_elements(f->'who') with ordinality v(w, j)))
           else f end order by i), '[]'::jsonb)
         from jsonb_array_elements(r->'flights') with ordinality s(f, i)));
  end if;
  if jsonb_typeof(r->'presence') = 'object' and (r->'presence') ? a and not ((r->'presence') ? b) then
    r := jsonb_set(r, '{presence}', ((r->'presence') - a) || jsonb_build_object(b, r->'presence'->a));
  end if;
  if jsonb_typeof(r->'saved') = 'array' then
    r := jsonb_set(r, '{saved}', (select coalesce(jsonb_agg(case when s->>'by' = a then jsonb_set(s, '{by}', to_jsonb(b)) else s end order by i), '[]'::jsonb)
                                  from jsonb_array_elements(r->'saved') with ordinality q(s, i)));
  end if;
  return r;
end $$;

-- 0011's rename_member, now also renaming the person in the trip details (marked so the roster guard allows it).
create or replace function public.rename_member(t text, old_name text, new_name text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer; d jsonb;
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
  select data into d from public.trips where id = t for update;
  -- Two people can't end up with one name (unless the roster was already renamed by an older app version).
  if exists (select 1 from jsonb_array_elements_text(coalesce(d->'members', '[]'::jsonb)) x where x = old_name)
     and exists (select 1 from jsonb_array_elements_text(coalesce(d->'members', '[]'::jsonb)) x where lower(x) = lower(new_name) and x <> old_name) then
    raise exception 'denied: there''s already someone called % on this trip', new_name using errcode = '42501';
  end if;
  update public.trip_items i set data = public.rename_in_item(i.kind, i.data, old_name, new_name), updated_at = now()
  where i.trip_id = t and public.rename_in_item(i.kind, i.data, old_name, new_name) is distinct from i.data;
  get diagnostics n = row_count;
  if public.rename_in_trip(d, old_name, new_name) is distinct from d then
    perform set_config('tl.roster_rename', 'on', true);
    update public.trips set data = public.rename_in_trip(d, old_name, new_name), updated_at = now() where id = t;
    perform set_config('tl.roster_rename', '', true);
  end if;
  return n;
end $$;
revoke all on function public.rename_member(text, text, text) from public, anon;
grant execute on function public.rename_member(text, text, text) to authenticated;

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
    -- Every name on the old roster must still be there, as many times as before (adding names is fine).
    -- rename_member() is the one trusted way to replace a name; it marks its own update.
    if public.roster_lost(old.data->'members', new.data->'members') and coalesce(current_setting('tl.roster_rename', true), '') <> 'on' then
      raise exception 'owner_only: only the trip owner can remove or replace people';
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

-- 2. Push rate limits, atomically ------------------------------------------------------------------------------------
-- Check both limits and log the event under a per-account lock, so two requests at once can't both pass.
-- Returns 'ok', or 'rate_limited' (nothing logged).
create or replace function public.push_allow(p_user uuid, p_trip text, p_event text, p_key text,
  p_user_max integer, p_user_window_s integer, p_same_max integer, p_same_window_s integer)
returns text language plpgsql volatile security definer set search_path = public as $$
begin
  if p_user is null or p_event is null or char_length(p_event) > 40 or char_length(coalesce(p_key, '')) > 200 then
    raise exception 'invalid: bad push event' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('push:' || p_user::text, 0));
  if (select count(*) from public.push_events where user_id = p_user and at > now() - make_interval(secs => p_user_window_s)) >= p_user_max then
    return 'rate_limited';
  end if;
  if (select count(*) from public.push_events where user_id = p_user and event = p_event and key is not distinct from coalesce(p_key, '')
      and at > now() - make_interval(secs => p_same_window_s)) >= p_same_max then
    return 'rate_limited';
  end if;
  insert into public.push_events (user_id, trip_id, event, key) values (p_user, p_trip, p_event, coalesce(p_key, ''));
  return 'ok';
end $$;
revoke all on function public.push_allow(uuid, text, text, text, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.push_allow(uuid, text, text, text, integer, integer, integer, integer) to service_role;
-- The log itself stays server-only (from 0011).
revoke all on public.push_events from anon, authenticated;
