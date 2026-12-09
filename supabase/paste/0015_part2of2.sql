-- 0015 part 2 of 2. Run the parts in order.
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

revoke all on public.push_events from anon, authenticated;

