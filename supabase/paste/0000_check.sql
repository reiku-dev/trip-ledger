-- Which security and feature updates are already in this database? true = done, false = run it.
select
exists (select 1 from pg_proc where proname = 'rename_member') as "0011 done",
exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'trips' and column_name = 'invite_expires_at') as "0012 done",
coalesce((select prosrc like '%''stays''%' from pg_proc where proname = 'patch_trip' limit 1), false) as "0013 done",
coalesce((select prosrc like '%''saved''%' from pg_proc where proname = 'patch_trip' limit 1), false) as "0014 done";
