# Backups

## What's backed up
- **Database, every night** (2:17 AM Manila): trips, expenses, payments, profiles, members, notifications and sign-in accounts.
  Encrypted with your passphrase and kept for 14 days under GitHub → **Actions → Nightly backup** → a run → **Artifacts**.
- **Photos are not in the nightly backup** (receipts, covers, GCash QR codes). They stay in Supabase Storage.
- **Each person** can download their own data in the app: Profile → **Download my data**.

## Set it up (once)
1. Supabase → your project → **Connect** → **Session pooler**. Copy the connection string and put your database password in place of `[YOUR-PASSWORD]`.
   (If you don't know the password: Project Settings → Database → Reset database password. The app itself doesn't use it.)
2. GitHub → the repo → **Settings → Secrets and variables → Actions → New repository secret**:
   - `SUPABASE_DB_URL`: the connection string from step 1
   - `BACKUP_PASSPHRASE`: a long passphrase. **Save it in your password manager.** Without it a backup can't be opened.
3. GitHub → **Actions → Nightly backup → Run workflow** to test it. It should finish green with one artifact.

## Open a backup
Download the artifact (a .zip), unzip it, then:
```
gpg -d trip-ledger-backup.tar.gz.gpg > backup.tar.gz   # asks for the passphrase
tar xzf backup.tar.gz                                    # gives backup/public.sql and backup/auth.sql
```

## Restore (only if data was lost)
Best into a **new** Supabase project, then point the app at it:
```
psql "<new project's session pooler URL>" -f backup/auth.sql
psql "<new project's session pooler URL>" -f backup/public.sql
```
Then run the Storage part of `supabase/migrations/0005_media.sql` (the bucket and its policies), and change
`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in Vercel.
Ask for help before restoring over the live project.
