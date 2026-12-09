-- 0011 part 4 of 4. Run the parts in order.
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

revoke all on public.push_events from anon, authenticated;

create index if not exists trip_items_installments_idx on public.trip_items (trip_id)
where kind = 'expense' and (data->>'inst') is not null;

create index if not exists trips_end_date_idx on public.trips ((data->>'endDate'));

create index if not exists trips_data_gin_idx on public.trips using gin (data jsonb_path_ops);

