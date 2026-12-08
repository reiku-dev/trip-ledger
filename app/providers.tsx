'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createClient, supabaseConfigured } from '@/lib/supabase/client';
import { TripStore, type StoreSnapshot } from '@/lib/store';
import { EMPTY_PROFILE, ProfileStore, type Profile, type ProfileSnap } from '@/lib/profile';
import BottomNav from '@/components/BottomNav';
import SideNav from '@/components/SideNav';
import { installErrorHandlers, reportError, setErrorClient } from '@/lib/errors';
import { polyfillCountryFlagEmojis } from 'country-flag-emoji-polyfill';
import { applyTheme } from '@/lib/themes';

interface AppCtx {
  sb: SupabaseClient | null;
  /** undefined while checking, null when signed out */
  user: User | null | undefined;
  store: TripStore | null;
  snap: StoreSnapshot;
  profile: Profile;
  profileSnap: ProfileSnap;
  saveProfile: (p: Profile) => void;
  toast: (msg: string) => void;
  signOut: () => Promise<void>;
}

const EMPTY: StoreSnapshot = { trips: {}, loaded: false, sync: 'idle', error: '', sharing: false, media: false, social: true, notice: '' };
const EMPTY_P: ProfileSnap = { profile: EMPTY_PROFILE, loaded: false, sync: 'idle' };
const Ctx = createContext<AppCtx | null>(null);
const noopSub = () => () => {};

const NAV_PAGES = ['/', '/map', '/profile', '/new', '/trip', '/wrapped'];

export function Providers({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const sb = useMemo(() => (supabaseConfigured ? createClient() : null), []);
  const [user, setUser] = useState<User | null | undefined>(supabaseConfigured ? undefined : null);
  const [store, setStore] = useState<TripStore | null>(null);
  const [pstore, setPstore] = useState<ProfileStore | null>(null);
  const [msg, setMsg] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 3500);
  }, []);

  useEffect(() => {
    if (!sb) return;
    sb.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === 'PASSWORD_RECOVERY') router.push('/reset-password');
    });
    return () => data.subscription.unsubscribe();
  }, [sb, router]);

  const uid = user?.id;
  // After signing in, go back to the page that asked for it (e.g. an invite link).
  useEffect(() => {
    if (!uid) return;
    try {
      const n = localStorage.getItem('tl-next');
      if (n) { localStorage.removeItem('tl-next'); if (n.startsWith('/') && !n.startsWith('//')) router.replace(n); }
    } catch { /* ignore */ }
  }, [uid, router]);
  useEffect(() => {
    if (!sb || !uid) { setStore(null); setPstore(null); return; }
    const s = new TripStore(sb, uid, String(user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || ''));
    s.start();
    setStore(s);
    const p = new ProfileStore(sb, uid);
    void p.load();
    setPstore(p);
    const onOnline = () => { void p.push(); };
    window.addEventListener('online', onOnline);
    return () => { s.stop(); window.removeEventListener('online', onOnline); };
  }, [sb, uid]);

  const snap = useSyncExternalStore(store ? store.subscribe : noopSub, store ? store.getSnapshot : () => EMPTY, () => EMPTY);
  const profileSnap = useSyncExternalStore(pstore ? pstore.subscribe : noopSub, pstore ? pstore.getSnapshot : () => EMPTY_P, () => EMPTY_P);

  useEffect(() => {
    if (snap.sync === 'error' && snap.error) toast('Not saved: ' + snap.error);
  }, [snap.sync, snap.error, toast]);

  const { mode } = profileSnap.profile.appearance;
  useEffect(() => {
    // Wait for the saved profile before switching, so a signed-in user's theme doesn't flicker.
    if (profileSnap.loaded || !uid) applyTheme(mode);
  }, [mode, profileSnap.loaded, uid]);

  // Share how to pay you (GCash, Maya or bank) with the trips you're on (shown on Settle up).
  const gc = profileSnap.profile.gcash;
  const payKey = JSON.stringify(gc);
  useEffect(() => {
    if (!store || !profileSnap.loaded) return;
    const g = JSON.parse(payKey) as { name: string; number: string; qr: string; provider: string };
    void store.setMyPay(g.number || g.qr ? g : null);
  }, [store, payKey, profileSnap.loaded]);

  const saveProfile = useCallback((p: Profile) => pstore?.save(p), [pstore]);

  const signOut = useCallback(async () => {
    if (!sb) return;
    if (store) { await store.flushNow(); store.clearCache(); }
    if (pstore) { await pstore.push(); pstore.clearCache(); }
    await sb.auth.signOut();
    router.replace('/login');
  }, [sb, store, pstore, router]);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  useEffect(() => { if (snap.notice && store) { toast(snap.notice); store.clearNotice(); } }, [snap.notice, store]); // eslint-disable-line react-hooks/exhaustive-deps
  // Report crashes and sync failures (not being offline) so they can be fixed.
  useEffect(() => { setErrorClient(sb); installErrorHandlers(); }, [sb]);
  // Windows shows country flags as letters ("PH"); load a small flag font there.
  useEffect(() => { polyfillCountryFlagEmojis('Twemoji Country Flags', '/fonts/TwemojiCountryFlags.woff2'); }, []);
  useEffect(() => { if (snap.sync === 'error' && snap.error) reportError(new Error(snap.error), 'Sync'); }, [snap.sync, snap.error]);
  const showNav = !!user && NAV_PAGES.includes(pathname);
  // On wide screens the menu is a sidebar on every signed-in page.
  const showSide = !!user && !/^\/(login|auth|reset-password)/.test(pathname);

  return (
    <Ctx.Provider value={{ sb, user, store, snap, profile: profileSnap.profile, profileSnap, saveProfile, toast, signOut }}>
      {showSide && <SideNav />}
      <main className={`wrap ${showNav ? 'has-nav' : ''} ${showSide ? 'has-side' : ''}`} data-page={pathname}>{children}</main>
      {showNav && <BottomNav />}
      {msg && <div className="toast" role="status">{msg}</div>}
    </Ctx.Provider>
  );
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp must be used inside <Providers>');
  return c;
}

/** Sends signed-out visitors to /login. Returns the user once known. */
export function useRequireUser() {
  const { user } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (user === null && supabaseConfigured) router.replace('/login?next=' + encodeURIComponent(location.pathname + location.search));
  }, [user, router]);
  return user;
}

/** First name to greet the user with. */
export function useFirstName() {
  const { user, profile } = useApp();
  const n = profile.displayName || String(user?.user_metadata?.full_name || user?.user_metadata?.name || '');
  return n.split(' ')[0] || '';
}
