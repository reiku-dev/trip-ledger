-- Trip Ledger: let people delete their own account (required by Google Play).
-- Deleting the auth user cascades to: their profile, trips they own (with those
-- trips' expenses, payments and members), and their membership in other trips.
-- Expenses they added to other people's trips stay, with created_by set to null.

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
