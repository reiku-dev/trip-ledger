# Security model

Who can do what, where it's enforced, and how to deploy changes safely. Enforcement is in the database
(Row Level Security, column grants, triggers) so it holds no matter what client calls the API.

## Accounts on a trip

| Action | Who | Enforced by |
|---|---|---|
| See a trip, its items, members, photos | People on the trip | RLS `is_trip_member` (0003, 0005) |
| Join a trip | Anyone signed in with a live invite code (new links last 14 days); 10 wrong codes per account per hour | `join_trip`, `trip_preview` (0003, 0012) |
| Change own name / display name / payment details on a trip | That account | column grants + `guard_trip_member` (0011) |
| Take a name another account on the trip uses | Nobody | `guard_trip_member` (0011) |
| Move a membership to another trip, change role | Nobody | column grants (0011) |
| Remove or replace people on the roster (`data.members`) | Trip owner. Others can only add names; every existing name must stay, as many times as it appeared | `guard_trip_update` + `roster_lost` (0015) |
| Rename a person (roster, fund, flights, who's there, saved places, items) | Anyone on the trip for a name without an account; otherwise only that account | `rename_member` (0011, trip details from 0015) |
| Change/stop the invite link | Trip owner | `guard_trip_update` (0009, 0011) |
| Delete the trip | Trip owner | RLS (0003) |
| See someone's payment details (bank/e-wallet, QR) | Only people who owe them (settle-up or installments) | column grants + `/api/pay` (0012) |
| Change or turn off the common fund | Anyone on the trip, or only the owner if they turned on "Only I can change the fund" | `guard_trip_update`, `sync_fund_items` (0012) |
| Read the change history | Trip owner | `item_history` RLS (0012) |

## Expenses, payments, comments, activity

| Action | Who | Enforced by |
|---|---|---|
| Add | People on the trip; "added by" must be themselves, blank, or a person without an account | insert policy (0011) |
| Edit | Owner; whoever added it; for expenses the payer or anyone who chipped in; for payments the sender or receiver; older rows without "added by"; the account that created the row | `can_edit_item` + update policy (0011) |
| Delete | Owner; whoever added it; the payer; the sender/receiver | `can_delete_item` (0009) |
| Confirm a payment to someone with an account, or change its amount once confirmed | That receiver or the owner; it starts as "waiting" | `guard_trip_item` (0012) |
| Change "added by", trip, id, kind, creator | Nobody (owner may change "added by") | `guard_trip_item` (0011) |
| Rename someone everywhere | Anyone on the trip for a name without an account; otherwise only that account | `rename_member` (0011) |
| Move fund payments/costs after the fund changes | Anyone on the trip, only to match the saved fund | `sync_fund_items` (0011) |

Trip details (`trips.data`) accept only the fields the app uses, with type and size checks (`trip_data_problem`,
0011). Only fields that change are checked, so older trips with extra fields keep working. Limits: 1 MB per trip,
64 KB per item, 100 people per trip, names up to 40 characters.

## Server routes

- `/api/keepalive` (Vercel Cron, daily): **requires** `CRON_SECRET`. Missing → 500, wrong → 401; nothing runs before the check.
- `/api/push`: requires a valid Supabase session and trip membership. Only known events; "X added" only from whoever
  added it; "says they paid you" only from the payer. Rate-limited with `push_events` (30 per account per 10 minutes,
  each notification once per window; reminders once per 12 hours). From 0015 the check and the log happen in one call,
  `push_allow`, under a per-account advisory lock, so parallel requests can't slip past; only the service role can call
  it. Any database error, including 0015 not being run, refuses the notification (fail closed).
- Request bodies (`/api/push` 2 KB, `/api/pay` 8 KB) are read as a stream and cut off at the limit, whatever
  Content-Length says; bodies that aren't UTF-8 get 400. The other API routes are GET only and read no body.
- The service-role key is used only in `lib/push-server.ts` and `lib/cleanup-server.ts` (server code).

## Photos (`trip-media` bucket)

Private, 5 MB, JPEG/PNG/WebP (enforced by Storage; 0011 re-applies it to buckets made before 0005).
Trip photos: everyone on the trip can add and view; only the uploader or the trip owner can replace or delete.
Personal photos (payment QR): only you can read or write them (0012); people who owe you get a 1-hour link from `/api/pay`.
Unused photos are removed daily by the cron with a 24-hour grace period.

## Error reports (`app_errors`)

Anonymous (no account id), scrubbed on the phone and again in the database (tokens, emails, keys, URL queries,
long numbers), at most 60 per 10 minutes and 20,000 stored, deleted after 90 days. Readable only in the Supabase dashboard.

## Deploying 0011 safely

1. **Before merging**, set `CRON_SECRET` in Vercel → Settings → Environment Variables (Production), as Sensitive.
   Without it, the new cron code refuses every call and the Supabase keep-alive, reminders and photo cleanup stop.
2. Take a backup (Actions → Nightly database backup → Run workflow, or Supabase → Database → Backups).
3. Merge and let Vercel deploy. The new app code works with and without 0011.
4. Run `supabase/migrations/0011_security_hardening.sql` in the Supabase SQL Editor. It is safe to run more than once
   and changes no existing rows.
5. Check: Vercel → Cron Jobs → Run on `/api/keepalive` returns `ok: true`; add an expense; rename someone; open Settle up.

Rollback: the app code can be reverted on its own. 0011 only adds checks; to undo one, re-run the matching part of
0003/0005/0009 (for example the old "Members edit items" policy). No data needs restoring.

## Deploying 0012

Merge first, let Vercel deploy, then run `0012_trust_features.sql`. The app works before and after it. People with the
app open while 0012 runs should reload once (older app versions try to read payment details directly).

## Deploying 0015

Run `0015_security_followup.sql` (or its two parts in `supabase/paste/`) **before** deploying the app code that uses
it: the new `/api/push` refuses notifications until `push_allow` exists. The rest works in either order: older app
versions that send the renamed roster before calling `rename_member` get "only the trip owner can remove or replace
people" for that one change, and the rename still completes through `rename_member`.

Check what's in with `supabase/paste/0000_check.sql`.

## Tests

`npm test` runs the migrations 0001-0011 in PGlite (Postgres in WebAssembly) with Supabase's roles and RLS enforced
(`tests/db`). They show the holes before 0011 and the allowed and refused cases after it.
