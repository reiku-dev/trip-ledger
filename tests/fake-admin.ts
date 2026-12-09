// A tiny in-memory stand-in for the service-role Supabase client, enough for the API route tests.
type Row = Record<string, unknown>;
type Err = { code?: string; message: string } | null;

export function fakeAdmin(tables: Record<string, Row[]>, opts: { users?: Record<string, string>; missing?: string[]; maxRows?: number;
  rpc?: (fn: string, args: Record<string, unknown>, tables: Record<string, Row[]>) => Promise<{ data: unknown; error: Err }> | { data: unknown; error: Err } } = {}) {
  const getPath = (r: Row, col: string) => col.split(/->>?/).reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Row)[k] : undefined), r);
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let mode: 'select' | 'insert' | 'delete' = 'select', head = false, count = false, single = false, range: [number, number] | null = null, payload: Row | Row[] | null = null;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const b: any = {
      select: (_c?: string, o?: { count?: string; head?: boolean }) => { count = !!o?.count; head = !!o?.head; return b; },
      insert: (p: Row | Row[]) => { mode = 'insert'; payload = p; return b; },
      delete: () => { mode = 'delete'; return b; },
      eq: (c: string, v: unknown) => { filters.push(r => getPath(r, c) === v); return b; },
      in: (c: string, v: unknown[]) => { filters.push(r => v.includes(getPath(r, c))); return b; },
      gte: (c: string, v: string) => { filters.push(r => String(getPath(r, c)) >= v); return b; },
      lt: (c: string, v: string) => { filters.push(r => String(getPath(r, c)) < v); return b; },
      not: (c: string, _op: string, _v: unknown) => { filters.push(r => getPath(r, c) != null); return b; },
      contains: () => b, order: () => b, limit: () => b,
      range: (a: number, z: number) => { range = [a, z]; return b; },
      maybeSingle: () => { single = true; return b; },
      then: (res: (v: unknown) => unknown) => res(run()),
    };
    const run = (): { data: unknown; error: Err; count?: number } => {
      if (opts.missing?.includes(table)) return { data: null, error: { code: '42P01', message: `relation "${table}" does not exist` } };
      const rows = (tables[table] ??= []);
      if (mode === 'insert') { rows.push(...(Array.isArray(payload) ? payload : [payload!])); return { data: null, error: null }; }
      const hit = rows.filter(r => filters.every(f => f(r)));
      if (mode === 'delete') { tables[table] = rows.filter(r => !hit.includes(r)); return { data: null, error: null }; }
      if (single) return { data: hit[0] ?? null, error: null };
      let page = hit;
      if (range) page = hit.slice(range[0], range[1] + 1);
      if (opts.maxRows) page = page.slice(0, opts.maxRows);
      return { data: head ? null : page, error: null, ...(count ? { count: hit.length } : {}) };
    };
    return b;
  };
  return {
    from,
    rpc: async (fn: string, args: Record<string, unknown>) =>
      opts.rpc ? await opts.rpc(fn, args, tables) : { data: null, error: { code: 'PGRST202', message: `Could not find the function public.${fn}` } },
    auth: { getUser: async (t: string) => ({ data: { user: opts.users?.[t] ? { id: opts.users[t] } : null }, error: null }) },
  };
}
