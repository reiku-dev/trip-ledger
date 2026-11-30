// Offline-first trip storage on top of Supabase.
// Every change is written to this device first (localStorage), then pushed to
// the `trips` table. If the phone is offline, changes wait in a queue and sync
// when the connection comes back.
import type { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import { normalize, type Trip } from './ledger';

export type SyncState = 'idle' | 'saving' | 'saved' | 'offline' | 'error';
export interface StoreSnapshot {
  trips: Record<string, Trip>;
  loaded: boolean;
  sync: SyncState;
  error: string;
}

type Pending = Record<string, Trip | null>; // null = delete

const isNetworkError = (e: { message?: string }) =>
  (typeof navigator !== 'undefined' && navigator.onLine === false) || /fetch|network|load failed|timed? ?out/i.test(e.message || '');

export class TripStore {
  private trips: Record<string, Trip> = {};
  private pending: Pending = {};
  private loaded = false;
  private sync: SyncState = 'idle';
  private error = '';
  private listeners = new Set<(s: StoreSnapshot) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private flushing: Promise<void> | null = null;
  private channel: RealtimeChannel | null = null;
  private readonly key: string;
  private snap: StoreSnapshot;

  constructor(private sb: SupabaseClient, private uid: string) {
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
      this.pending = o.pending || {};
      if (Object.keys(this.trips).length) this.loaded = true; // show cached trips right away
    } catch { /* ignore a broken cache */ }
  }
  private writeCache() {
    try { localStorage.setItem(this.key, JSON.stringify({ trips: this.trips, pending: this.pending })); } catch { /* storage full */ }
  }
  clearCache() {
    try { localStorage.removeItem(this.key); } catch { /* ignore */ }
  }

  /* ----- subscription ----- */
  private makeSnap(): StoreSnapshot {
    return { trips: this.trips, loaded: this.loaded, sync: this.sync, error: this.error };
  }
  private emit() {
    this.snap = this.makeSnap();
    this.listeners.forEach(f => f(this.snap));
  }
  getSnapshot = () => this.snap;
  subscribe = (f: (s: StoreSnapshot) => void) => {
    this.listeners.add(f);
    return () => { this.listeners.delete(f); };
  };

  start() {
    window.addEventListener('online', this.onOnline);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.channel = this.sb
      .channel(`trips:${this.uid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'trips', filter: `user_id=eq.${this.uid}` }, () => {
        void this.refresh();
      })
      .subscribe();
    void this.flush().finally(() => this.refresh());
  }
  stop() {
    window.removeEventListener('online', this.onOnline);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.channel) void this.sb.removeChannel(this.channel);
    if (this.timer) clearTimeout(this.timer);
    this.listeners.clear();
  }
  private onOnline = () => { void this.flush().then(() => this.refresh()); };
  private onVisibility = () => {
    if (document.visibilityState === 'visible') void this.refresh();
    else void this.flushNow();
  };

  /* ----- reads ----- */
  async refresh() {
    const { data, error } = await this.sb.from('trips').select('id, data');
    if (error) {
      this.loaded = true;
      if (isNetworkError(error)) this.sync = 'offline';
      else { this.sync = 'error'; this.error = error.message; }
      this.emit();
      return;
    }
    const next: Record<string, Trip> = {};
    for (const row of data ?? []) {
      try { next[row.id] = normalize(row.data); } catch { /* skip unreadable row */ }
    }
    // Local changes that haven't synced yet win over the server copy.
    for (const id in this.pending) {
      const p = this.pending[id];
      if (p === null) delete next[id];
      else next[id] = p;
    }
    this.trips = next;
    this.loaded = true;
    if (this.sync === 'offline' && !Object.keys(this.pending).length) this.sync = 'saved';
    this.writeCache();
    this.emit();
  }

  /* ----- writes ----- */
  save(t: Trip) {
    this.trips = { ...this.trips, [t.id]: t };
    this.pending[t.id] = t;
    this.writeCache();
    this.sync = 'saving';
    this.emit();
    this.schedule();
  }
  remove(id: string) {
    const next = { ...this.trips };
    delete next[id];
    this.trips = next;
    this.pending[id] = null;
    this.writeCache();
    this.emit();
    this.schedule(0);
  }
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
      // Something changed while we were pushing: push again shortly.
      if (Object.keys(this.pending).length && this.sync === 'saving') this.schedule(300);
    });
    return this.flushing;
  }
  private async push() {
    const ids = Object.keys(this.pending);
    if (!ids.length) {
      if (this.sync === 'saving') { this.sync = 'saved'; this.emit(); }
      return;
    }
    this.sync = 'saving';
    this.emit();
    for (const id of ids) {
      const t = this.pending[id];
      const { error } = t === null
        ? await this.sb.from('trips').delete().eq('id', id)
        : await this.sb.from('trips').upsert({ id, user_id: this.uid, data: t, updated_at: new Date(t.updatedAt).toISOString() });
      if (error) {
        if (isNetworkError(error)) this.sync = 'offline';
        else { this.sync = 'error'; this.error = error.message; }
        this.emit();
        return;
      }
      if (this.pending[id] === t) delete this.pending[id];
      this.writeCache();
    }
    const left = Object.keys(this.pending).length;
    this.sync = left ? 'saving' : 'saved';
    this.error = '';
    this.emit();
  }
}
