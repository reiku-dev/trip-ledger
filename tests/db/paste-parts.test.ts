// supabase/paste/ holds the same migrations in small parts (no indentation) for pasting into the SQL Editor.
// They must leave the database exactly as the original files do, and 0000_check.sql must tell partial runs from full ones.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Sim, migrationFiles } from './supabase-sim';

const PASTE = path.join(__dirname, '..', '..', 'supabase', 'paste');
const PARTS = fs.readdirSync(PASTE).filter(f => /^\d{4}_part\d+of\d+\.sql$/.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const read = (f: string) => fs.readFileSync(path.join(PASTE, f), 'utf8');
const CHECK = read('0000_check.sql');
const LAST = migrationFiles().at(-1)!.slice(0, 4);
const shape = (s: Sim) => s.admin<{ x: string }>(`
  select 'fn ' || p.proname || ' ' || regexp_replace(p.prosrc, '\\s+', ' ', 'g') || ' ' || coalesce(array_to_string(p.proacl, ','), '') as x from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  union all select 'pol ' || tablename || ' ' || policyname || ' ' || coalesce(regexp_replace(qual, '\\s+', ' ', 'g'), '') || ' ' || coalesce(regexp_replace(with_check, '\\s+', ' ', 'g'), '') from pg_policies
  union all select 'col ' || table_name || '.' || column_name || ' ' || data_type || ' ' || coalesce(column_default, '') from information_schema.columns where table_schema = 'public'
  union all select 'trg ' || event_object_table || ' ' || trigger_name || ' ' || event_manipulation from information_schema.triggers
  union all select 'idx ' || indexname || ' ' || indexdef from pg_indexes where schemaname = 'public'
  union all select 'grant ' || table_name || '.' || column_name || ' ' || grantee || ' ' || privilege_type from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated', 'service_role')
  union all select 'bucket ' || id || ' ' || coalesce(file_size_limit::text, '') || ' ' || coalesce(array_to_string(allowed_mime_types, ','), '') from storage.buckets
  order by 1`);
const status = async (s: Sim) => Object.fromEntries((await s.admin<{ update: string; done: boolean }>(CHECK)).map(r => [r.update, r.done]));

describe('paste-safe parts', () => {
  it('every migration from 0011 has parts', () => {
    for (const f of migrationFiles().filter(f => f >= '0011')) expect(PARTS.some(p => p.startsWith(f.slice(0, 4)))).toBe(true);
  });
  it('give the same database as the migration files', async () => {
    const a = await Sim.create(LAST);
    const b = await Sim.create('0010');
    for (const f of PARTS) await b.db.exec(read(f));
    expect(await shape(b)).toEqual(await shape(a));
  }, 180000);
});

describe('0000_check.sql', () => {
  it('says done for each finished update, and not done after only some parts of it', async () => {
    const migs = [...new Set(PARTS.map(p => p.slice(0, 4)))];
    for (const mig of migs) {
      const prev = migs[migs.indexOf(mig) - 1] ?? '0010';
      const parts = PARTS.filter(p => p.startsWith(mig));
      for (let k = 0; k <= parts.length; k++) {
        const s = await Sim.create(prev);
        for (const f of parts.slice(0, k)) await s.db.exec(read(f));
        const st = await status(s);
        expect(st[mig], `${mig} after ${k}/${parts.length} parts`).toBe(k === parts.length);
        for (const m of migs.filter(x => x < mig)) expect(st[m], `${m} still done after ${mig} ${k}/${parts.length}`).toBe(true);
        for (const m of migs.filter(x => x > mig)) expect(st[m], `${m} not done yet`).toBe(false);
      }
    }
  }, 600000);
  it('flags re-running an older update after newer ones', async () => {
    const s = await Sim.create(LAST);
    await s.migrate('0011_security_hardening.sql');
    const st = await status(s);
    expect(st['0011']).toBe(true);
    expect(Object.entries(st).filter(([m, v]) => m > '0011' && !v).length).toBeGreaterThan(0);
  }, 120000);
});
