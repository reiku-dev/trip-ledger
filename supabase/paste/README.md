# Pasting the database updates into Supabase

The files in `supabase/migrations/` are long and indented. Some editors (especially on a phone) add indentation on
every pasted line and cut the text off, which gives `unterminated dollar-quoted string`. These are the same updates,
split into small parts with no indentation. Tests check they leave the database exactly as the original files do.

1. Run `0000_check.sql`. It lists each update (0011, 0012, …) with `done` true or false, and what's missing.
   It checks something from every part, so an update where only some parts ran shows as not done.
2. For each update that isn't done, run its parts in order (`part1of4`, `part2of4`, …), each as its own query.
   It's safe to run all parts of that update again, even the ones that already ran.
3. Run `0000_check.sql` again: every row should say `done` = true.

Run them in order and don't rerun an older update after a newer one; if you do, run all the newer ones again after it.
On GitHub, open a file and use the **Copy raw file** button (two squares, top right of the file), then paste into
Supabase → SQL Editor → New query → Run.
