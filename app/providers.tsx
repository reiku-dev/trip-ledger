'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { createClient, supabaseConfigured } from '@/lib/supabase/client';
import { TripStore, type StoreSnapshot } from '@/lib/store';

interface AppCtx {
  sb: SupabaseClient | null;
  /** undefined while checking, null when signed out */
  user: User | null | undefined;
  store: TripStore | null;
  snap: StoreSnapshot;
  toast: (msg: string) => void;
  signOut: () => Promise<void>;
}

const EMPTY: StoreSnapshot = { trips: {}, loaded: false, sync: 'idle', error: '' };
const Ctx = createContext<AppCtx | null>(null);
const noopSub = () => () => {};

export function Providers({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const sb = useMemo(() => (supabaseConfigured ? createClient() : null), []);
  const [user, setUser] = useState<User | null | undefined>(supabaseConfigured ? undefined : null);
  const [store, setStore] = useState<TripStore | null>(null);
  const [msg, setMsg] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = useCallback((m: string) => {
    setMsg(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(''), 4000);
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
  useEffect(() => {
    if (!sb || !uid) { setStore(null); return; }
    const s = new TripStore(sb, uid);
    s.start();
    setStore(s);
    return () => s.stop();
  }, [sb, uid]);

  const snap = useSyncExternalStore(store ? store.subscribe : noopSub, store ? store.getSnapshot : () => EMPTY, () => EMPTY);

  useEffect(() => {
    if (snap.sync === 'error' && snap.error) toast('Not saved: ' + snap.error);
  }, [snap.sync, snap.error, toast]);

  const signOut = useCallback(async () => {
    if (!sb) return;
    if (store) { await store.flushNow(); store.clearCache(); }
    await sb.auth.signOut();
    router.replace('/login');
  }, [sb, store, router]);

  useEffect(() => {
    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);

  return (
    <Ctx.Provider value={{ sb, user, store, snap, toast, signOut }}>
      {children}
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
    if (user === null && supabaseConfigured) router.replace('/login');
  }, [user, router]);
  return user;
}
