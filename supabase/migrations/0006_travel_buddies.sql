-- Trip Ledger: add friends you've traveled with before, without an invite link.
-- * my_travel_buddies(): everyone who has been on a trip with you in the app.
-- * add_buddy_to_trip(): puts one of them on a trip you're on. The trip then shows up in their app.
-- Only people who already share another trip with you can be added this way, so strangers can't add you.
-- Anyone added can leave the trip from its settings. Run 0005_media.sql before this one.

create or replace function public.my_travel_buddies()
returns table (user_id uuid, display_name text, member_name text, trips int, last_seen timestamptz)
language sql stable security definer set search_path = public as $$
  with mine as (select trip_id from public.trip_members where user_id = auth.uid()),
  others as (
    select m.user_id, m.display_name, m.member_name, m.joined_at, m.trip_id
    from public.trip_members m join mine using (trip_id)
    where m.user_id <> auth.uid()
  )
  select o.user_id,
         (array_agg(o.display_name order by o.joined_at desc) filter (where o.display_name is not null))[1],
         (array_agg(o.member_name order by o.joined_at desc) filter (where o.member_name is not null))[1],
         count(distinct o.trip_id)::int,
         max(o.joined_at)
  from others o
  group by o.user_id
  order by count(distinct o.trip_id) desc, max(o.joined_at) desc
  limit 200;
$$;

create or replace function public.add_buddy_to_trip(t text, buddy uuid, as_name text)
returns void language plpgsql security definer set search_path = public as $$
declare d text; p jsonb;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if not public.is_trip_member(t) then raise exception 'not_on_trip'; end if;
  if buddy = auth.uid() or not exists (
    select 1 from public.trip_members a join public.trip_members b on a.trip_id = b.trip_id
    where a.user_id = auth.uid() and b.user_id = buddy and a.trip_id <> t
  ) then raise exception 'not_a_buddy'; end if;
  if coalesce(trim(as_name), '') = '' then raise exception 'name_required'; end if;
  if exists (select 1 from public.trip_members where trip_id = t and member_name = as_name and user_id <> buddy) then
    raise exception 'name_taken';
  end if;
  select display_name into d from public.trip_members where user_id = buddy and display_name is not null order by joined_at desc limit 1;
  select pay into p from public.trip_members where user_id = buddy and pay is not null order by joined_at desc limit 1;
  insert into public.trip_members (trip_id, user_id, member_name, display_name, role, pay)
  values (t, buddy, as_name, d, 'member', p)
  on conflict (trip_id, user_id) do update set member_name = coalesce(public.trip_members.member_name, excluded.member_name);
end $$;

revoke all on function public.my_travel_buddies() from public, anon;
revoke all on function public.add_buddy_to_trip(text, uuid, text) from public, anon;
grant execute on function public.my_travel_buddies() to authenticated;
grant execute on function public.add_buddy_to_trip(text, uuid, text) to authenticated;
