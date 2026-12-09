// supabase/paste/ holds the same migrations in small parts (no indentation) for pasting into the SQL Editor.
// They must leave the database exactly as the original files do.
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { Sim } from './supabase-sim';

const PASTE = path.join(__dirname, '..', '..', 'supabase', 'paste');
const shape = (s: Sim) => s.admin<{ x: string }>(`
  select 'fn ' || p.proname || ' ' || regexp_replace(p.prosrc, '\\s+', ' ', 'g') as x from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
  union all select 'pol ' || tablename || ' ' || policyname || ' ' || coalesce(regexp_replace(qual, '\\s+', ' ', 'g'), '') || ' ' || coalesce(regexp_replace(with_check, '\\s+', ' ', 'g'), '') from pg_policies
  union all select 'col ' || table_name || '.' || column_name || ' ' || data_type from information_schema.columns where table_schema = 'public'
  union all select 'trg ' || event_object_table || ' ' || trigger_name || ' ' || event_manipulation from information_schema.triggers
  union all select 'grant ' || table_name || '.' || column_name || ' ' || grantee || ' ' || privilege_type from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated')
  order by 1`);

describe('paste-safe parts', () => {
  it('give the same database as the migration files', async () => {
    const a = await Sim.create('0014');
    const b = await Sim.create('0010');
    for (const f of fs.readdirSync(PASTE).filter(f => f.endsWith('.sql')).sort()) await b.db.exec(fs.readFileSync(path.join(PASTE, f), 'utf8'));
    expect(await shape(b)).toEqual(await shape(a));
  }, 120000);
});

describe('check query', () => {
  it('reports which updates are in', async () => {
    const check = fs.readFileSync(path.join(PASTE, '0000_check.sql'), 'utf8');
    const at = async (upTo: string) => Object.values((await (await Sim.create(upTo)).admin(check))[0]);
    expect(await at('0010')).toEqual([false, false, false, false]);
    expect(await at('0011')).toEqual([true, false, false, false]);
    expect(await at('0012')).toEqual([true, true, false, false]);
    expect(await at('0013')).toEqual([true, true, true, false]);
    expect(await at('0014')).toEqual([true, true, true, true]);
  }, 200000);
});
