-- Trip Ledger: comments on expenses and the trip activity feed.
-- Both are saved as rows in trip_items (like expenses and payments), so this only allows the two new kinds.
alter table public.trip_items drop constraint if exists trip_items_kind_check;
alter table public.trip_items add constraint trip_items_kind_check check (kind in ('expense', 'payment', 'comment', 'log'));
