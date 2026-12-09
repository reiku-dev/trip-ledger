// Offline-first trip storage on top of Supabase, with shared trips.
//
// Data in Supabase:
//   trips         one row per trip: details (name, people, rate…) in `data`, owner in `user_id`
//   trip_items    one row per expense or payment, so people adding at the same time don't clash
//   trip_members  which accounts are on a trip, and which person in the trip each one is
//
// Every change is written to this device first (localStorage) as a queue of small operations,
// then pushed. If the phone is offline the queue waits and syncs when the connection is back.
// Databases that haven't run 0003_shared_trips.sql yet use the older one-document-per-trip format.
import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import { activityBetween, normalize, tripMeta, type Account, type Comment, type Expense, type LogEntry, type PayInfo, type Payment, type Trip } from './ledger';

type ItemKind = 'expense' | 'payment' | 'comment' | 'log';

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'error';
export interface StoreSnapshot {
  trips: Record<string, Trip>;
  loaded: boolean;
  sync: SyncState;
  error: string;
  /** false until the shared-trips SQL (0003) has been run */
  sharing: boolean;
  /** false until the photos SQL (0005) has been run */
  media: boolean;
  /** false until the comments SQL (0008) has been run */
  social: boolean;
  /** a message to show once (e.g. a change the server refused) */
  notice: string;
}

export interface Buddy { userId: string; displayName: string; memberName: string; trips: number }

type Op =
  | { k: 'trip'; id: string; data: Record<string, unknown>; isNew: boolean; patch?: Patch }
  | { k: 'deltrip'; id: string }
  | { k: 'leave'; id: string }
  | { k: 'item'; tripId: string; id: string; kind: ItemKind; data: Expense | Payment | Comment | LogEntry }
  | { k: 'delitem'; tripId: string; id: string }
  | { k: 'me'; tripId: string; name: string }
  | { k: 'legacy'; id: string; data: Trip }
  /** A server function that rewrites many items at once (rename, common fund). `fallback` = the same change as item
   *  upserts, used only while the function doesn't exist yet (0011_security_hardening.sql not run). */
  | { k: 'rpc'; tripId: string; id: string; fn: ServerFn; args: Record<string, unknown>; fallback: ItemOp[] };
type ItemOp = Extract<Op, { k: 'item' }>;
export type ServerFn = 'rename_member' | 'sync_fund_items';
export type SaveOpts = { server?: { fn: ServerFn; args: Record<string, unknown> } };

const isNetworkError = (e: { message?: string }) =>
  (typeof navigator !== 'undefined' && navigator.onLine === false) || /fetch|network|load failed|timed? ?out/i.test(e.message || '');
const missingTable = (e: { code?: string; message?: string }) =>
  e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message || '');
const INVITE_DAYS = 14;
const EXPIRED = 'This invite link has expired or isn’t right. Ask for a new one.';

/** Every row of a query, page by page; stops at the first empty page. */
async function pageAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>, size = 1000) {
  const data: T[] = [];
  for (let from = 0; from < 500_000;) {
    const r = await page(from, from + size - 1);
    if (r.error) return { data: null, error: r.error };
    const rows = (r.data as T[] | null) ?? [];
    if (!rows.length) break;
    data.push(...rows);
    from += rows.length;
  }
  return { data, error: null };
}
const newOpId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const opKey = (o: Op) =>
  o.k === 'item' || o.k === 'delitem' ? `item:${o.tripId}:${o.id}` : o.k === 'me' ? `me:${o.tripId}` : o.k === 'rpc' ? `rpc:${o.tripId}:${o.id}` : `${o.k === 'legacy' ? 'trip' : o.k}:${o.id}`;
const missingFn = (e: { code?: string; message?: string }) =>
  e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message || '');
/** The server refused this change (not allowed, or not valid). Retrying won't help. */
export const refused = (e: { code?: string; message?: string }) =>
  e.code === '42501' || e.code === '22023' || /owner_only|denied:|invalid:|row-level security|permission denied/i.test(e.message || '');
export function refusalNotice(e: { message?: string }) {
  const m = e.message || '';
  const said = m.match(/(?:owner_only|denied|invalid):\s*(.+)$/);
  if (said) return (/^invalid/.test(m.slice(said.index)) ? 'Couldn’t save: ' : '') + said[1].trim().replace(/^./, c => c.toUpperCase()).replace(/\.?$/, '.');
  if (/row-level security|permission denied/i.test(m)) return 'You can’t change that. Only the trip owner, whoever added it, or the people it’s about can.';
  return 'That change wasn’t saved.';
}
const opTrip = (o: Op) => ('tripId' in o ? o.tripId : o.id);

/* ----- Sending only what changed in a trip's details, so the server can merge edits from several people ----- */
type Patch = { set: Record<string, unknown>; lists: Record<string, { upd: { id: string }[]; del: string[] }>; journal?: { upd: Record<string, unknown>; del: string[] } };
const LISTS = ['plan', 'flights', 'checklist', 'stays', 'saved'];
const hasId = (v: unknown): v is { id: string }[] => Array.isArray(v) && v.every(x => x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string');

export function makePatch(prev: Record<string, unknown>, next: Record<string, unknown>): Patch | null {
  const p: Patch = { set: {}, lists: {} };
  for (const k of new Set([...Object.keys(prev), ...Object.keys(next)])) {
    const a = prev[k];
    // A list that's left out (stays, once the last one is deleted) is an empty list.
    const b = next[k] === undefined && LISTS.includes(k) && Array.isArray(a) ? [] : next[k];
    if (same(a, b)) continue;
    if (LISTS.includes(k) && hasId(a) && hasId(b)) {
      const old = new Map(a.map(x => [x.id, x]));
      const upd = b.filter(x => !same(x, old.get(x.id)));
      const del = a.filter(x => !b.some(y => y.id === x.id)).map(x => x.id);
      if (upd.length || del.length) p.lists[k] = { upd, del };
    } else if (k === 'journal' && a && b && typeof a === 'object' && typeof b === 'object') {
      const A = a as Record<string, unknown>, B = b as Record<string, unknown>;
      const upd = Object.fromEntries(Object.entries(B).filter(([d, v]) => !same(v, A[d])));
      const del = Object.keys(A).filter(d => !(d in B));
      p.journal = { upd, del };
    } else p.set[k] = b === undefined ? null : b; // a field that was cleared (notes, category budgets) is saved as null
  }
  return Object.keys(p.set).length || Object.keys(p.lists).length || p.journal ? p : null;
}

/** Two patches waiting to be sent become one; the later change wins. */
export function mergePatch(a: Patch, b: Patch): Patch {
  const lists: Patch['lists'] = { ...a.lists };
  for (const [k, v] of Object.entries(b.lists)) {
    const prev = lists[k] ?? { upd: [], del: [] };
    const upd = [...prev.upd.filter(x => !v.upd.some(y => y.id === x.id) && !v.del.includes(x.id)), ...v.upd];
    lists[k] = { upd, del: [...new Set([...prev.del.filter(id => !v.upd.some(y => y.id === id)), ...v.del])] };
  }
  const journal = a.journal || b.journal ? {
    upd: Object.fromEntries(Object.entries({ ...(a.journal?.upd ?? {}), ...(b.journal?.upd ?? {}) }).filter(([d]) => !(b.journal?.del ?? []).includes(d))),
    del: [...new Set([...(a.journal?.del ?? []).filter(d => !(d in (b.journal?.upd ?? {}))), ...(b.journal?.del ?? [])])],
  } : undefined;
  return { set: { ...a.set, ...b.set }, lists, ...(journal ? { journal } : {}) };
}

export class TripStore {
  private trips: Record<string, Trip> = {};
  private pending: Record<string, Op> = {};
  private order: string[] = [];
  private loaded = false;
  private sharing = true;
  /** false until 0005_media.sql has been run */
  media = true;
  social = true;
  private patchRpc = true;
  /** 0012: other people's payment details come from /api/pay, only for the people you owe. */
  private payViaServer = false;
  private payTimer: ReturnType<typeof setTimeout> | null = null;
  /** A one-off message for the person, e.g. when the server refused a change. */
  notice = '';
  clearNotice() { this.notice = ''; }
  private myPay: PayInfo | null = null;
  private pushedPay = '';
  private sync: SyncState = 'idle';
  private error = '';
  private listeners = new Set<(s: StoreSnapshot) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<void> | null = null;
  private channel: RealtimeChannel | null = null;
  private readonly key: string;
  private snap: StoreSnapshot;

  constructor(private sb: SupabaseClient, private uid: string, private displayName: string) {
    this.key = `tripledger:${uid}`;
    this.readCache();
    this.snap = this.makeSnap();
  }

  /* ----- local cache ----- */
  private readCache() {
    try {
      const raw = localStorage.getItem(this.key);
      if (!raw) return;
      const o = JSON.parse(raw);
      for (const k in o.trips || {}) this.trips[k] = normalize(o.trips[k]);
      if (o.v === 2) { this.pending = o.pending || {}; this.order = o.order || Object.keys(this.pending); }
      else for (const id in o.pending || {}) { // older cache format: whole trips
        const t = o.pending[id];
        this.queue(t ? { k: 'legacy', id, data: normalize(t) } : { k: 'deltrip', id }, false);
      }
      if (Object.keys(this.trips).length) this.loaded = true;
    } catch { /* ignore a broken cache */ }
  }
  private writeCache() {
    try { localStorage.setItem(this.key, JSON.stringify({ v: 2, trips: this.trips, pending: this.pending, order: this.order })); } catch { /* storage full */ }
  }
  clearCache() { try { localStorage.removeItem(this.key); } catch { /* ignore */ } }

  /* ----- subscription ----- */
  private makeSnap(): StoreSnapshot {
    return { trips: this.trips, loaded: this.loaded, sync: this.sync, error: this.error, sharing: this.sharing, media: this.media, social: this.social, notice: this.notice };
  }
  private emit() { this.snap = this.makeSnap(); this.listeners.forEach(f => f(this.snap)); }
  getSnapshot = () => this.snap;
  subscribe = (f: (s: StoreSnapshot) => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };

  start() {
    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisibility);
    const later = () => { if (this.refreshTimer) clearTimeout(this.refreshTimer); this.refreshTimer = setTimeout(() => void this.refresh(), 400); };
    this.channel = this.sb.channel(`trips:${this.uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips' }, later)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trip_items' }, later)
      // trip_members isn't watched: from 0012 its payment details aren't readable, and joining also changes the trip.
      .subscribe();
    void this.flush().finally(() => this.refresh());
  }
  stop() {
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.channel) void this.sb.removeChannel(this.channel);
    if (this.timer) clearTimeout(this.timer);
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.listeners.clear();
  }
  private onOnline = () => { void this.flush().then(() => this.refresh()); };
  private onVisibility = () => {
    if (document.visibilityState === 'visible') void this.refresh();
    else void this.flushNow();
  };

  /* ----- reads ----- */
  async refresh() {
    // Page through everything: the server sends at most 1000 rows per request and doesn't say when it cut a list short.
    type TripRow = { id: string; data: unknown; user_id: string; invite_code: string | null; invite_expires_at?: string | null };
    let trips = await pageAll<TripRow>((a, z) => this.sb.from('trips').select('id, data, user_id, invite_code, invite_expires_at').order('id').range(a, z));
    // Before 0012 there is no invite_expires_at.
    if (trips.error && /invite_expires_at/.test(trips.error.message || '')) {
      trips = await pageAll<TripRow>((a, z) => this.sb.from('trips').select('id, data, user_id, invite_code').order('id').range(a, z));
    }
    if (trips.error) return this.readFailed(trips.error);
    type Mem = { trip_id: string; user_id: string; member_name: string | null; display_name: string | null; role: string; pay?: PayInfo | null };
    const [items, mems0] = await Promise.all([
      pageAll<{ trip_id: string; id: string; kind: string; data: unknown }>((a, z) => this.sb.from('trip_items').select('trip_id, id, kind, data').order('trip_id').order('id').range(a, z)),
      pageAll<Mem>((a, z) => this.sb.from('trip_members').select('trip_id, user_id, member_name, display_name, role, pay').order('trip_id').order('user_id').range(a, z)),
    ]);
    // Before 0005_media.sql there is no `pay` column. From 0012 on, other people's `pay` can't be read directly:
    // the app's server sends the details of the people you owe (loadPay).
    let mems = mems0;
    const hidden = !!mems0.error && (mems0.error.code === '42501' || /permission denied/i.test(mems0.error.message || ''));
    if (mems0.error && (hidden || /pay/.test(mems0.error.message || ''))) {
      mems = await pageAll<Mem>((a, z) => this.sb.from('trip_members').select('trip_id, user_id, member_name, display_name, role').order('trip_id').order('user_id').range(a, z));
      this.media = hidden;
      this.payViaServer = hidden;
    } else if (!mems0.error) { this.media = true; this.payViaServer = false; }
    const err = items.error || mems.error;
    if (err && !missingTable(err)) return this.readFailed(err);
    this.sharing = !err;

    const byTrip = new Map<string, { e: unknown[]; p: unknown[]; c: unknown[]; l: unknown[]; a: Account[] }>();
    const bucket = (id: string) => { if (!byTrip.has(id)) byTrip.set(id, { e: [], p: [], c: [], l: [], a: [] }); return byTrip.get(id)!; };
    for (const r of items.data ?? []) { const b = bucket(r.trip_id); (r.kind === 'payment' ? b.p : r.kind === 'comment' ? b.c : r.kind === 'log' ? b.l : b.e).push(r.data); }
    for (const r of mems.data ?? []) bucket(r.trip_id).a.push({ userId: r.user_id, memberName: r.member_name || '', displayName: r.display_name || '', role: r.role === 'owner' ? 'owner' : 'member', pay: (r as { pay?: PayInfo }).pay ?? null });

    const next: Record<string, Trip> = {};
    for (const row of trips.data ?? []) {
      try {
        const d = (row.data || {}) as Record<string, unknown>;
        const b = bucket(row.id);
        const ids = (xs: unknown[]) => new Set(xs.map(x => (x as { id: string }).id));
        // Old-format trips keep expenses inside the document; combine them with item rows.
        const e = [...b.e, ...((d.expenses as unknown[]) || []).filter(x => !ids(b.e).has((x as { id: string }).id))];
        const p = [...b.p, ...((d.payments as unknown[]) || []).filter(x => !ids(b.p).has((x as { id: string }).id))];
        const mine = b.a.find(a => a.userId === this.uid);
        e.sort((x, y) => ((x as Expense).at || 0) - ((y as Expense).at || 0));
        p.sort((x, y) => ((x as Payment).at || 0) - ((y as Payment).at || 0));
        next[row.id] = normalize({ ...d, id: row.id, expenses: e, payments: p, comments: [...b.c, ...((d.comments as unknown[]) || [])], log: [...b.l, ...((d.log as unknown[]) || [])], me: mine?.memberName || d.me, ownerId: row.user_id, inviteCode: row.invite_code || '', inviteExpires: row.invite_expires_at || '', accounts: b.a });
      } catch { /* skip unreadable row */ }
    }
    // Trips with changes that haven't synced yet keep the local version.
    const busy = new Set(Object.values(this.pending).map(opTrip));
    for (const id of busy) {
      const delOp = this.pending[`deltrip:${id}`] || this.pending[`leave:${id}`];
      if (delOp) delete next[id];
      else if (this.trips[id]) next[id] = this.trips[id];
    }
    if (this.payViaServer) {
      // Keep the payment details we already had until the server sends fresh ones, so nothing flickers.
      for (const id in next) {
        const was = this.trips[id];
        if (was && next[id] !== was) next[id] = { ...next[id], accounts: next[id].accounts.map(a => ({ ...a, pay: a.userId === this.uid ? this.myPay : was.accounts.find(x => x.userId === a.userId)?.pay ?? null })) };
      }
      this.schedulePay();
    }
    this.trips = next;
    this.loaded = true;
    if (this.sync === 'offline' && !this.order.length) this.sync = 'saved';
    this.writeCache();
    this.emit();
  }

  /** 0012: ask the app's server for the payment details of the people you owe, on every trip. */
  private schedulePay() {
    if (this.payTimer) clearTimeout(this.payTimer);
    this.payTimer = setTimeout(() => { this.payTimer = null; void this.loadPay(); }, 400);
  }
  async loadPay() {
    const ids = Object.keys(this.trips).filter(id => this.trips[id].accounts.length > 1).slice(0, 100);
    if (!ids.length || typeof fetch === 'undefined') return;
    try {
      const { data } = await this.sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const r = await fetch('/api/pay', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ tripIds: ids }) });
      if (!r.ok) return;
      const { pays } = (await r.json()) as { pays: Record<string, Record<string, PayInfo>> };
      const next = { ...this.trips };
      for (const id of ids) {
        const t = next[id];
        if (!t) continue;
        const got = pays?.[id] ?? {};
        next[id] = { ...t, accounts: t.accounts.map(a => ({ ...a, pay: a.userId === this.uid ? this.myPay : got[a.memberName] ?? null })) };
      }
      this.trips = next;
      this.writeCache();
      this.emit();
    } catch { /* offline: keep what we had */ }
  }
  private readFailed(error: { message?: string }) {
    this.loaded = true;
    if (isNetworkError(error)) this.sync = 'offline';
    else { this.sync = 'error'; this.error = error.message || 'Unknown error'; }
    this.emit();
  }

  /* ----- writes ----- */
  private queue(op: Op, persist = true) {
    const key = opKey(op);
    if (op.k === 'trip' && this.pending[key]?.k === 'trip') {
      const was = this.pending[key] as Extract<Op, { k: 'trip' }>;
      op = { ...op, isNew: op.isNew || was.isNew, patch: was.patch && op.patch ? mergePatch(was.patch, op.patch) : undefined };
    }
    if (!(key in this.pending)) this.order.push(key);
    this.pending[key] = op;
    if (persist) this.writeCache();
  }

  /** Save a whole trip; only what changed is sent. */
  save(t: Trip, opts: SaveOpts = {}) {
    const prev = this.trips[t.id];
    const viaServer: ItemOp[] = [];
    if (!this.sharing) this.queue({ k: 'legacy', id: t.id, data: t });
    else {
      const meta = tripMeta(t) as unknown as Record<string, unknown>;
      if (!prev) {
        this.queue({ k: 'trip', id: t.id, data: meta, isNew: true });
        if (t.me) this.queue({ k: 'me', tripId: t.id, name: t.me });
      } else {
        const before = tripMeta(prev) as unknown as Record<string, unknown>;
        if (!same(meta, before)) this.queue({ k: 'trip', id: t.id, data: meta, isNew: false, patch: makePatch(before, meta) ?? undefined });
        if (t.me !== prev.me) this.queue({ k: 'me', tripId: t.id, name: t.me });
      }
      // Every change to expenses and payments also goes into the trip's activity feed.
      if (prev && this.social) {
        const acts = activityBetween(prev, t, t.me || this.displayName.split(' ')[0] || 'Someone');
        if (acts.length) t = { ...t, log: [...t.log, ...acts].slice(-300) };
      }
      const diff = (kind: ItemKind, now: { id: string }[], before: { id: string }[]) => {
        const old = new Map(before.map(x => [x.id, x]));
        for (const x of now) {
          if (same(x, old.get(x.id))) continue;
          const op: ItemOp = { k: 'item', tripId: t.id, id: x.id, kind, data: x as Expense };
          // Edits to existing items that a server function makes for everyone (rename, fund) go with that call.
          if (opts.server && old.has(x.id)) viaServer.push(op); else this.queue(op);
        }
        const keep = new Set(now.map(x => x.id));
        for (const x of before) if (!keep.has(x.id)) this.queue({ k: 'delitem', tripId: t.id, id: x.id });
      };
      diff('expense', t.expenses, prev?.expenses ?? []);
      diff('payment', t.payments, prev?.payments ?? []);
      if (this.social) {
        // Comments on a deleted expense go with it.
        const gone = new Set((prev?.expenses ?? []).map(e => e.id).filter(id => !t.expenses.some(e => e.id === id)));
        if (gone.size) t = { ...t, comments: t.comments.filter(c => !gone.has(c.exp)) };
        diff('comment', t.comments, prev?.comments ?? []);
        diff('log', t.log, prev?.log ?? []);
      }
      if (opts.server) {
        const op: Op = { k: 'rpc', tripId: t.id, id: newOpId(), fn: opts.server.fn, args: { t: t.id, ...opts.server.args }, fallback: viaServer };
        this.queue(op);
        // A rename must reach the server before the renamed roster does: from 0015 only rename_member may replace a name
        // on the roster (it renames the trip details itself), so the trip details sent after it match and go through.
        if (opts.server.fn === 'rename_member') {
          const rk = opKey(op), tk = `trip:${t.id}`;
          const ti = this.order.indexOf(tk);
          if (ti >= 0 && ti < this.order.indexOf(rk)) { this.order = this.order.filter(k => k !== rk); this.order.splice(ti, 0, rk); this.writeCache(); }
        }
      }
    }
    if (!prev && !t.ownerId) t = { ...t, ownerId: this.uid, accounts: [{ userId: this.uid, memberName: t.me, displayName: this.displayName, role: 'owner', pay: this.myPay }] };
    this.trips = { ...this.trips, [t.id]: t };
    this.writeCache();
    this.sync = 'saving';
    this.emit();
    this.schedule();
  }

  /** Owner: delete the trip for everyone. Others: leave it. */
  remove(id: string) {
    const t = this.trips[id];
    const owner = !t || !t.ownerId || t.ownerId === this.uid;
    for (const k of Object.keys(this.pending)) if (opTrip(this.pending[k]) === id) { delete this.pending[k]; this.order = this.order.filter(x => x !== k); }
    this.queue(owner ? { k: 'deltrip', id } : { k: 'leave', id });
    const next = { ...this.trips };
    delete next[id];
    this.trips = next;
    this.writeCache();
    this.emit();
    this.schedule(0);
  }

  /* ----- sharing (need a connection) ----- */
  async createInvite(tripId: string) {
    await this.flushNow();
    const code = Array.from(crypto.getRandomValues(new Uint8Array(9)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
    // New links work for 14 days (0012). Before 0012 there's no expiry column: save the code alone.
    const expires = new Date(Date.now() + INVITE_DAYS * 864e5).toISOString();
    let { error } = await this.sb.from('trips').update({ invite_code: code, invite_expires_at: expires }).eq('id', tripId);
    if (error && /invite_expires_at/.test(error.message || '')) ({ error } = await this.sb.from('trips').update({ invite_code: code }).eq('id', tripId));
    if (error) throw new Error(isNetworkError(error) ? 'You’re offline. Connect to create an invite link.' : refused(error) ? refusalNotice(error) : error.message);
    await this.refresh();
    return code;
  }
  async stopInvite(tripId: string) {
    const { error } = await this.sb.from('trips').update({ invite_code: null }).eq('id', tripId);
    if (error) throw new Error(error.message);
    await this.refresh();
  }
  async removeAccount(tripId: string, userId: string) {
    const { error } = await this.sb.from('trip_members').delete().eq('trip_id', tripId).eq('user_id', userId);
    if (error) throw new Error(error.message);
    await this.refresh();
  }
  /** How to pay you (GCash, Maya or bank), copied onto every trip you're on so trip mates can pay you. */
  async setMyPay(pay: PayInfo | null) {
    this.myPay = pay;
    const key = JSON.stringify(pay);
    if (key === this.pushedPay || !this.sharing) return;
    const { error } = await this.sb.from('trip_members').update({ pay }).eq('user_id', this.uid);
    if (!error) { this.pushedPay = key; void this.refresh(); }
  }

  /* ----- travel buddies (0006) ----- */
  private buddyKey() { return `tl.buddies.${this.uid}`; }
  /** People you've been on a trip with, from the last time they were loaded (works offline). */
  cachedBuddies(): Buddy[] {
    try { return JSON.parse(localStorage.getItem(this.buddyKey()) || '[]'); } catch { return []; }
  }
  async buddies(): Promise<Buddy[]> {
    const { data, error } = await this.sb.rpc('my_travel_buddies');
    if (error) {
      if (/my_travel_buddies|PGRST202|42883|function/i.test(error.message + (error.code || ''))) throw new Error('setup');
      throw new Error(isNetworkError(error) ? 'offline' : error.message);
    }
    const list: Buddy[] = (data as { user_id: string; display_name: string | null; member_name: string | null; trips: number }[] || [])
      .map(r => ({ userId: r.user_id, displayName: r.display_name || '', memberName: r.member_name || '', trips: r.trips || 0 }));
    try { localStorage.setItem(this.buddyKey(), JSON.stringify(list)); } catch { /* full */ }
    return list;
  }
  /** Put a buddy on a trip as `name`. The trip must already be saved, so pending changes go first. */
  async addBuddy(tripId: string, userId: string, name: string) {
    await this.flushNow();
    const { error } = await this.sb.rpc('add_buddy_to_trip', { t: tripId, buddy: userId, as_name: name });
    if (error) {
      const m = error.message || '';
      if (/name_taken/.test(m)) throw new Error(`Someone else on this trip already uses the name ${name}.`);
      if (/not_a_buddy/.test(m)) throw new Error('You can only add people you’ve been on a trip with.');
      if (/add_buddy_to_trip|PGRST202|42883/.test(m + (error.code || ''))) throw new Error('Run 0006_travel_buddies.sql in Supabase first.');
      throw new Error(isNetworkError(error) ? 'You’re offline. Connect to add them.' : m);
    }
    await this.refresh();
  }

  async preview(code: string) {
    const { data, error } = await this.sb.rpc('trip_preview', { code });
    if (error) throw new Error(isNetworkError(error) ? 'You’re offline. Connect to join the trip.' : refused(error) ? refusalNotice(error) : error.message);
    return data as null | { id: string; name: string; countryCode: string; cur: string; members: string[]; taken: string[] };
  }
  async join(code: string, memberName: string) {
    const { data, error } = await this.sb.rpc('join_trip', { code, display: this.displayName || null });
    if (error) throw new Error(/invalid_code/.test(error.message) ? EXPIRED : refused(error) ? refusalNotice(error) : error.message);
    if (!data) throw new Error(EXPIRED); // 0012 returns null for a wrong or expired code
    const tripId = String(data);
    const { error: e2 } = await this.sb.from('trip_members').update(this.media && this.myPay ? { member_name: memberName, pay: this.myPay } : { member_name: memberName }).eq('trip_id', tripId).eq('user_id', this.uid);
    if (e2) throw new Error(refused(e2) ? refusalNotice(e2) : e2.message);
    await this.refresh();
    return tripId;
  }

  /* ----- pushing the queue ----- */
  private schedule(ms = 600) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.flush(); }, ms);
  }
  flushNow() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    return this.flush();
  }
  private flush(): Promise<void> {
    if (this.flushing) return this.flushing;
    this.flushing = this.push().finally(() => {
      this.flushing = null;
      if (this.order.length && this.sync === 'saving') this.schedule(300);
    });
    return this.flushing;
  }
  private async run(op: Op): Promise<{ code?: string; message: string } | null> {
    const sb = this.sb, now = new Date().toISOString();
    switch (op.k) {
      case 'trip': {
        if (op.isNew) {
          const r = await sb.from('trips').insert({ id: op.id, user_id: this.uid, data: op.data, updated_at: now });
          if (r.error && r.error.code !== '23505') return r.error;
          if (!r.error) {
            const row: Record<string, unknown> = { trip_id: op.id, user_id: this.uid, role: 'owner', display_name: this.displayName || null };
            if (this.media && this.myPay) row.pay = this.myPay;
            const m = await sb.from('trip_members').insert(row);
            if (m.error && m.error.code !== '23505') return m.error;
            return null;
          }
        }
        if (op.patch && this.patchRpc) {
          const r = await sb.rpc('patch_trip', { t: op.id, p: op.patch });
          if (!r.error) return null;
          // 0009_safety.sql hasn't been run yet: save the whole trip like before.
          if (/patch_trip|PGRST202|42883/.test((r.error.message || '') + (r.error.code || ''))) this.patchRpc = false;
          else return r.error;
        }
        return (await sb.from('trips').update({ data: op.data, updated_at: now }).eq('id', op.id)).error;
      }
      case 'me':
        return (await sb.from('trip_members').update({ member_name: op.name, display_name: this.displayName || null }).eq('trip_id', op.tripId).eq('user_id', this.uid)).error;
      case 'item':
        return (await sb.from('trip_items').upsert({ trip_id: op.tripId, id: op.id, kind: op.kind, data: op.data, updated_at: now }, { onConflict: 'trip_id,id' })).error;
      case 'delitem':
        return (await sb.from('trip_items').delete().eq('trip_id', op.tripId).eq('id', op.id)).error;
      case 'deltrip':
        return (await sb.from('trips').delete().eq('id', op.id)).error;
      case 'leave':
        return (await sb.from('trip_members').delete().eq('trip_id', op.id).eq('user_id', this.uid)).error;
      case 'legacy':
        return (await sb.from('trips').upsert({ id: op.id, user_id: this.uid, data: op.data, updated_at: now })).error;
      case 'rpc': {
        const r = await sb.rpc(op.fn, op.args);
        if (!r.error || !missingFn(r.error)) return r.error;
        // 0011 hasn't been run yet: save the edited items one by one, like before.
        for (const it of op.fallback) { const e = await this.run(it); if (e) return e; }
        return null;
      }
    }
  }
  private async push(): Promise<void> {
    if (!this.order.length) {
      if (this.sync === 'saving') { this.sync = 'saved'; this.emit(); }
      return;
    }
    this.sync = 'saving';
    this.emit();
    for (const key of [...this.order]) {
      const op = this.pending[key];
      if (!op) { this.order = this.order.filter(k => k !== key); continue; }
      let error = await this.run(op);
      if (error && op.k === 'item' && (op.kind === 'comment' || op.kind === 'log') && (error.code === '23514' || /kind_check|violates check/i.test(error.message || ''))) {
        // 0008_comments.sql hasn't been run: comments and activity stay on this phone for now.
        this.social = false;
        error = null;
      }
      if (error && refused(error) && !isNetworkError(error)) {
        // Not allowed or not valid: drop the change, say why, and reload the trip as it is on the server.
        // (Keeping it would block everything queued behind it forever.)
        this.notice = refusalNotice(error);
        delete this.pending[key]; this.order = this.order.filter(k => k !== key); this.writeCache();
        void this.refresh();
        continue;
      }
      if (error && missingTable(error) && op.k !== 'legacy') {
        // The shared-trips SQL hasn't been run: fall back to saving whole trips.
        this.sharing = false;
        const ids = new Set(Object.values(this.pending).map(opTrip));
        this.pending = {}; this.order = [];
        for (const id of ids) this.queue(this.trips[id] ? { k: 'legacy', id, data: this.trips[id] } : { k: 'deltrip', id }, false);
        this.writeCache();
        return this.push();
      }
      if (error) {
        if (isNetworkError(error)) this.sync = 'offline';
        else { this.sync = 'error'; this.error = error.message; }
        this.emit();
        return;
      }
      if (this.pending[key] === op) { delete this.pending[key]; this.order = this.order.filter(k => k !== key); }
      this.writeCache();
    }
    this.sync = this.order.length ? 'saving' : 'saved';
    this.error = '';
    this.emit();
  }
}
