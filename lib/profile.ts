// The traveler's profile: name, travel documents and places visited outside the app.
// Saved to the `profiles` table (one row per user, private by RLS) with a copy on the device.
import type { SupabaseClient } from '@supabase/supabase-js';
import { isTheme, type Mode, type ThemeId } from './themes';

export interface Visa {
  id: string;
  country: string; // ISO alpha-2
  type: string; // e.g. Tourist, Multiple entry
  expiry: string; // YYYY-MM-DD
}

export interface Profile {
  displayName: string;
  homeCity: string;
  nationality: string; // ISO alpha-2
  passport: { fullName: string; number: string; country: string; issueDate: string; expiryDate: string };
  visas: Visa[];
  emergency: { name: string; relation: string; phone: string };
  visitedCountries: string[]; // countries visited before using the app
  visitedProvinces: string[]; // PH provinces visited before using the app
  photo: string; // small JPEG data URL, '' = none
  gcash: { name: string; number: string; qr: string }; // qr = storage path
  appearance: { accent: ThemeId; mode: Mode };
  updatedAt: number;
}

const s = (v: unknown) => (typeof v === 'string' ? v : '');
const d = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
const arr = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(String))] : []);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeProfile(raw: any): Profile {
  const p = raw && typeof raw === 'object' ? raw : {};
  const pp = p.passport || {};
  const em = p.emergency || {};
  return {
    displayName: s(p.displayName),
    homeCity: s(p.homeCity),
    nationality: /^[A-Z]{2}$/.test(p.nationality) ? p.nationality : 'PH',
    passport: { fullName: s(pp.fullName), number: s(pp.number), country: /^[A-Z]{2}$/.test(pp.country) ? pp.country : 'PH', issueDate: d(pp.issueDate), expiryDate: d(pp.expiryDate) },
    visas: (Array.isArray(p.visas) ? p.visas : [])
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((v: any) => v && /^[A-Z]{2}$/.test(v.country))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((v: any) => ({ id: s(v.id) || Math.random().toString(36).slice(2, 9), country: v.country, type: s(v.type), expiry: d(v.expiry) })),
    emergency: { name: s(em.name), relation: s(em.relation), phone: s(em.phone) },
    visitedCountries: arr(p.visitedCountries),
    visitedProvinces: arr(p.visitedProvinces),
    gcash: { name: s(p.gcash?.name), number: s(p.gcash?.number), qr: s(p.gcash?.qr) },
    photo: typeof p.photo === 'string' && p.photo.startsWith('data:image/') && p.photo.length < 300000 ? p.photo : '',
    appearance: {
      // Old color themes (pine, ocean…) become Boarding Pass, or Night Market for people who used dark mode.
      accent: isTheme(p.appearance?.accent) ? p.appearance.accent : p.appearance?.mode === 'dark' ? 'night' : 'pass',
      mode: ['light', 'dark'].includes(p.appearance?.mode) ? p.appearance.mode : 'system',
    },
    updatedAt: typeof p.updatedAt === 'number' ? p.updatedAt : 0,
  };
}

export const EMPTY_PROFILE = normalizeProfile({});

/** Days from today until a YYYY-MM-DD date (negative if past). */
export function daysUntil(date: string, from = new Date()) {
  if (!date) return null;
  const a = new Date(from.toISOString().slice(0, 10) + 'T00:00:00').getTime();
  const b = new Date(date + 'T00:00:00').getTime();
  return Math.round((b - a) / 864e5);
}

export type DocState = 'none' | 'ok' | 'soon' | 'expired';
/** Many countries require 6 months of passport validity on arrival. */
export function passportState(p: Profile, on?: string): { state: DocState; days: number | null } {
  if (!p.passport.expiryDate) return { state: 'none', days: null };
  const days = daysUntil(p.passport.expiryDate, on ? new Date(on + 'T00:00:00') : new Date());
  if (days === null) return { state: 'none', days };
  if (days < 0) return { state: 'expired', days };
  if (days < 183) return { state: 'soon', days };
  return { state: 'ok', days };
}

export const maskNumber = (n: string) => (n.length <= 3 ? n : '•'.repeat(Math.max(0, n.length - 3)) + n.slice(-3));

/* ---------- storage ---------- */
export type ProfileSync = 'idle' | 'saving' | 'saved' | 'offline' | 'error' | 'needs-setup';
export interface ProfileSnap { profile: Profile; loaded: boolean; sync: ProfileSync }

export class ProfileStore {
  private snap: ProfileSnap;
  private listeners = new Set<(s: ProfileSnap) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pending = false;
  private readonly key: string;

  constructor(private sb: SupabaseClient, private uid: string) {
    this.key = `tripledger-profile:${uid}`;
    let cached: Profile | null = null;
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) { const o = JSON.parse(raw); cached = normalizeProfile(o.profile); this.pending = !!o.pending; }
    } catch { /* ignore */ }
    this.snap = { profile: cached ?? EMPTY_PROFILE, loaded: !!cached, sync: 'idle' };
  }

  getSnapshot = () => this.snap;
  subscribe = (f: (s: ProfileSnap) => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  private set(p: Partial<ProfileSnap>) {
    this.snap = { ...this.snap, ...p };
    try { localStorage.setItem(this.key, JSON.stringify({ profile: this.snap.profile, pending: this.pending })); } catch { /* full */ }
    this.listeners.forEach(f => f(this.snap));
  }

  async load() {
    if (this.pending) await this.push();
    const { data, error } = await this.sb.from('profiles').select('data').eq('id', this.uid).maybeSingle();
    if (error) {
      this.set({ loaded: true, sync: missingTable(error) ? 'needs-setup' : 'offline' });
      return;
    }
    if (!this.pending) this.set({ profile: data ? normalizeProfile(data.data) : this.snap.profile, loaded: true });
    else this.set({ loaded: true });
  }

  save(profile: Profile) {
    this.pending = true;
    this.set({ profile: { ...profile, updatedAt: Date.now() }, sync: 'saving' });
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.push(); }, 700);
  }

  async push() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (!this.pending) return;
    const p = this.snap.profile;
    const { error } = await this.sb.from('profiles').upsert({ id: this.uid, data: p, updated_at: new Date().toISOString() });
    if (error) {
      this.set({ sync: missingTable(error) ? 'needs-setup' : 'offline' });
      return;
    }
    if (this.snap.profile === p) this.pending = false;
    this.set({ sync: 'saved' });
  }

  clearCache() { try { localStorage.removeItem(this.key); } catch { /* ignore */ } }
}

const missingTable = (e: { code?: string; message?: string }) =>
  e.code === '42P01' || e.code === 'PGRST205' || /relation .*profiles.* does not exist|could not find the table/i.test(e.message || '');
