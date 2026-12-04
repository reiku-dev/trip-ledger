-- Trip Ledger: photos (receipts, trip covers, GCash QR codes).
-- Private bucket `trip-media`:
--   trips/<trip_id>/...   readable and writable by people on that trip
--   users/<user_id>/...   written by that user; readable by people who share a trip with them
-- Also adds trip_members.pay: each person's GCash details, shown on Settle up to their trip mates.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-media', 'trip-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

alter table public.trip_members add column if not exists pay jsonb;

create or replace function public.shares_trip_with(other uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select other = auth.uid() or exists (
    select 1 from public.trip_members a join public.trip_members b on a.trip_id = b.trip_id
    where a.user_id = auth.uid() and b.user_id = other
  );
$$;
grant execute on function public.shares_trip_with(uuid) to authenticated;

-- Trip files
create policy "Trip members read trip files" on storage.objects for select to authenticated
  using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'trips' and public.is_trip_member((storage.foldername(name))[2]));
create policy "Trip members add trip files" on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'trips' and public.is_trip_member((storage.foldername(name))[2]));
create policy "Trip members replace trip files" on storage.objects for update to authenticated
  using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'trips' and public.is_trip_member((storage.foldername(name))[2]));
create policy "Trip members delete trip files" on storage.objects for delete to authenticated
  using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'trips' and public.is_trip_member((storage.foldername(name))[2]));

-- Personal files (GCash QR)
create policy "Read files of people you travel with" on storage.objects for select to authenticated
  using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'users'
         and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
         and public.shares_trip_with(((storage.foldername(name))[2])::uuid));
create policy "Add your own files" on storage.objects for insert to authenticated
  with check (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "Replace your own files" on storage.objects for update to authenticated
  using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text);
create policy "Delete your own files" on storage.objects for delete to authenticated
  using (bucket_id = 'trip-media' and (storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text);
