# Trip Ledger

Split trip expenses with friends and keep a history of every trip. Built with Next.js, Supabase and Vercel.

- **Sign-in:** Google or email/password, through Supabase Auth.
- **Trip history:** every trip is saved to your account and listed with its total in pesos.
- **Currencies:** pick a destination and the currency and starting exchange rate are filled in. You can edit them per trip. **Local** trips use pesos only, and **Other country** lets you enter any currency.
- **Splitting:** split with everyone or some people, add personal expenses, see My spending, and use Settle up (each person pays only the people they owe) with Mark paid.
- **Installs like an app (PWA) and works offline.** Changes save to the phone first and sync when the connection is back.
- **Shared trips (like Splitwise):** Trip settings → Create invite link. Friends sign in, pick their name, and add expenses; everyone sees the same list, live. Each expense is its own row, so people adding at the same time don't overwrite each other.
- **Profile:** passport (with a 6-month validity warning), visas, emergency contact.
- **Travel map:** world map and a Philippine province map, colored by how many trips you made there. Tap a place to mark it as visited before.
- **Categories:** food, transport, lodging, activities, shopping, other, with a breakdown per trip.
- **Live exchange rates** for new trips (`/api/rate`, rates by ExchangeRate-API), editable per trip.
- **Import:** Copy backup data from the old Claude calculator, then paste it under **New trip → Import backup**.

## Stack

| | |
|---|---|
| App | Next.js 16 (App Router) + TypeScript, client components |
| Auth + DB | Supabase: Auth (Google, email) and a Postgres `trips` table with Row Level Security |
| Hosting | Vercel, deployed from GitHub |
| Offline | `public/sw.js` caches the app shell. `lib/store.ts` keeps trips in localStorage and queues writes |

```
app/
  page.tsx              My trips (history + import)
  new/page.tsx          New trip (destination → currency + rate)
  trip/page.tsx         One trip: /trip?id=…
  login/page.tsx        Google + email/password, sign up, forgot password
  reset-password/       Set a new password after the reset email
  auth/callback/        OAuth / email-link code exchange
  providers.tsx         Supabase session + trip store context
components/TripLedger.tsx   The ledger UI
lib/ledger.ts           Trip types, money math, settle-up, backups (pure)
lib/store.ts            Offline-first sync to Supabase
lib/currencies.ts       Destinations and default rates
proxy.ts                Refreshes the Supabase session cookie (Next 16 "proxy", formerly middleware)
supabase/migrations/    Database table + RLS policies
```

## Setup

### 1. Supabase project

1. Create a project at **supabase.com**. Pick a region near you, e.g. **Southeast Asia (Singapore)**.
2. Go to **SQL Editor → New query**, paste [`supabase/migrations/0001_trips.sql`](supabase/migrations/0001_trips.sql), and click **Run**.
   This creates the `trips` table, turns on Row Level Security (each user sees only their own rows), and enables realtime.
   Then run [`supabase/migrations/0002_profiles.sql`](supabase/migrations/0002_profiles.sql) the same way. It creates the private `profiles` table (passport, visas, emergency contact, places visited).
   Then run [`supabase/migrations/0003_shared_trips.sql`](supabase/migrations/0003_shared_trips.sql). It adds shared trips: `trip_members`, `trip_items` (one row per expense/payment), invite codes, and the `join_trip` / `trip_preview` functions. It also moves existing expenses into `trip_items`.
   Then run [`supabase/migrations/0004_delete_account.sql`](supabase/migrations/0004_delete_account.sql). It lets people delete their own account (required by Google Play).
   Then run the rest in order, `0005` to `0011`. `0011_security_hardening.sql` tightens who may change what; see [docs/security.md](docs/security.md).
3. Go to **Project Settings → API** (or click **Connect**) and copy the **Project URL** and the **publishable key** (or legacy **anon** key).

### 2. Local development

```bash
cp .env.example .env.local   # paste the URL and key
npm install
npm run dev                  # http://localhost:3000
```

In Supabase, go to **Authentication → URL Configuration** and add `http://localhost:3000/**` to **Redirect URLs**.

### 3. Deploy on Vercel

1. Push this repo to GitHub.
2. On **vercel.com** click **Add New → Project** and import the repo. Vercel detects Next.js, so leave the build settings as they are.
3. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (the publishable or anon key)
4. Click **Deploy**. Every later push to `main` deploys again on its own.
5. In Supabase, go to **Authentication → URL Configuration**:
   - **Site URL:** `https://your-app.vercel.app`
   - **Redirect URLs:** add `https://your-app.vercel.app/**`. Optionally also add `https://*-reiku-dev.vercel.app/**` so preview deploys can sign in.

### 4. Email/password sign-in

On by default (**Authentication → Sign In / Providers → Email**).

- **Confirm email** is on by default: new users must click the link in their email before signing in. Open the link on the same device and browser where they signed up, because the PKCE code is stored there.
- The built-in email sender has a low hourly limit. For more users, add your own SMTP under **Authentication → Emails → SMTP Settings**, or turn off **Confirm email** for a private app.

### 5. Google sign-in

1. In **Google Cloud Console** (console.cloud.google.com), create or pick a project.
2. Go to **APIs & Services → OAuth consent screen**. Set it up as **External**, with the app name "Trip Ledger" and your email.
3. Go to **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Web application**
   - **Authorized JavaScript origins:** `https://your-app.vercel.app` (and `http://localhost:3000` for dev)
   - **Authorized redirect URIs:** the callback URL shown in Supabase under **Authentication → Sign In / Providers → Google**. It looks like `https://YOUR-REF.supabase.co/auth/v1/callback`.
4. Copy the **Client ID** and **Client secret** into Supabase (**Sign In / Providers → Google**), turn it on, and click **Save**.

**Show your site instead of the Supabase address on Google's screen:** add `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (the same Client ID) to Vercel's environment variables and redeploy. The sign-in page then uses Google's own button (Google Identity Services + `signInWithIdToken`). Make sure `https://your-app.vercel.app` is in the client's **Authorized JavaScript origins**.

While the consent screen is in **Testing**, only the test users you add can sign in. Click **Publish app** to let anyone with a Google account sign in. Basic scopes (email, profile) don't need Google verification.

### 6. Install on a phone

Open the Vercel URL and sign in.

- **Android (Chrome):** tap **⋮**, then **Install app** or **Add to Home screen**.
- **iPhone (Safari):** tap **Share**, then **Add to Home Screen**.

Open the app once while online so it can cache itself for offline use.

### 7. Bring over the Taiwan trip

1. On the phone that has the old data, open the old **Trip Expense Splitter** page in Claude.
2. Under **Settle up**, tap **Copy backup data**.
3. In Trip Ledger, go to **My trips → Import a trip from a backup**, paste, and tap **Import trip**.

## Notes

- **Data model:** one row per trip, with the whole trip as JSON in `trips.data`. Each trip is edited by one owner, so whole-document upserts keep sync simple. If several people need to edit the same trip later, split it into `trip_members` / `expenses` / `payments` tables.
- **Exchange rates:** each trip keeps its own rate. To change the defaults for new trips, edit `lib/currencies.ts` (approximate reference rates as of late Nov 2026).
- **Offline:** `lib/store.ts` writes every change to `localStorage` first, then upserts to Supabase. Failed writes stay queued and retry when the browser goes online or the app comes back to the foreground. Signing out clears the local copy.
- **Keep-alive:** the Supabase free plan pauses a project after about a week with no activity. `vercel.json` schedules a Vercel Cron Job that calls `/api/keepalive` once a day (01:00 UTC = 9:00 AM Philippine time), which runs a tiny query against the database. **Required:** set a `CRON_SECRET` environment variable in Vercel (Production; at least 16 random characters, e.g. `openssl rand -hex 32`). Vercel Cron sends it automatically as `Authorization: Bearer …`. Without it the endpoint refuses every call (HTTP 500), so the keep-alive, reminders and photo cleanup stop; a wrong or missing token gets HTTP 401. Check runs under Vercel → Settings → Cron Jobs.

## Google Play (Trusted Web Activity)

1. Package the site with **PWABuilder** (pwabuilder.com → Package for stores → Android).
2. In Vercel add `ANDROID_PACKAGE_ID` (e.g. `app.vercel.mytrip_ledger`) and `ANDROID_SHA256_FINGERPRINTS` (the fingerprint from PWABuilder's `assetlinks.json`, plus the one from Play Console → Setup → App signing, comma-separated). Redeploy. They're served at `/.well-known/assetlinks.json`.
3. Play Console: privacy policy `https://mytrip-ledger.vercel.app/privacy`, account deletion URL `https://mytrip-ledger.vercel.app/delete-account`.
