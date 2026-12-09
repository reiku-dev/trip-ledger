// A small stand-in for a Supabase database, for testing the real migrations and their Row Level Security.
// PGlite is Postgres compiled to WebAssembly. We add the pieces of Supabase the migrations use:
// the anon / authenticated / service_role roles, auth.users and auth.uid(), storage buckets and objects,
// and Supabase's default table grants. Statements run as `authenticated` (or anon), so RLS really applies.
import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.join(__dirname, '..', '..', 'supabase', 'migrations');

export const BOOT = `
create role anon nologin noinherit;
create role authenticated nologin noinherit;
create role service_role nologin noinherit bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;

create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text,
  owner uuid, owner_id text, created_at timestamptz default now(), updated_at timestamptz default now());
alter table storage.objects enable row level security;
grant all on storage.objects to authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;
`;

/** Migration SQL with the parts PGlite can't run (realtime publication) left out. */
export function migration(file: string) {
  return fs.readFileSync(path.join(DIR, file), 'utf8').replace(/^alter publication supabase_realtime.*$/gm, '');
}

export function migrationFiles(upTo = 'zzzz') {
  return fs.readdirSync(DIR).filter(f => /^\d{4}_.*\.sql$/.test(f) && f.slice(0, 4) <= upTo.slice(0, 4)).sort();
}

export type Who = { uid: string | null; role?: 'authenticated' | 'anon' | 'service_role' };

export class Sim {
  constructor(public db: PGlite) {}
  static async create(upTo?: string) {
    const db = new PGlite();
    await db.exec(BOOT);
    for (const f of migrationFiles(upTo)) await db.exec(migration(f));
    return new Sim(db);
  }
  async migrate(file: string) { await this.db.exec(migration(file)); }
  /** Run one statement as an app user, inside a transaction, like PostgREST does. */
  async as<T = Record<string, unknown>>(who: Who, sql: string, params: unknown[] = []) {
    const role = who.role ?? (who.uid ? 'authenticated' : 'anon');
    return this.db.transaction(async tx => {
      await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [who.uid ?? '']);
      await tx.exec(`set local role ${role}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  }
  /** Same, but returns the error message instead of throwing ('' = allowed). */
  async tryAs(who: Who, sql: string, params: unknown[] = []) {
    try { await this.as(who, sql, params); return ''; } catch (e) { return (e as Error).message || 'error'; }
  }
  async admin<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
    return (await this.db.query<T>(sql, params)).rows;
  }
}
