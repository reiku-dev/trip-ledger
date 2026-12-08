-- Trip Ledger: stop keeping passport numbers, names and issue dates.
-- The app now saves only the passport's country and expiry date (for the reminder).
-- This removes the rest from everyone's saved profile. Safe to run more than once.
update public.profiles
set data = jsonb_set(
  data, '{passport}',
  jsonb_build_object(
    'country', coalesce(data #>> '{passport,country}', 'PH'),
    'expiryDate', coalesce(data #>> '{passport,expiryDate}', '')
  )
)
where data ? 'passport'
  and (data -> 'passport') - 'country' - 'expiryDate' <> '{}'::jsonb;
