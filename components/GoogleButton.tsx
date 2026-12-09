'use client';

import { useEffect, useRef } from 'react';
import { useApp } from '@/app/providers';

/* Google's own "Sign in with Google" button (Google Identity Services).
   Google talks to this website directly, so its account chooser names this site
   instead of the Supabase project address. The ID token is then handed to Supabase. */

interface GoogleId {
  accounts: { id: {
    initialize: (o: Record<string, unknown>) => void;
    renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
  } };
}
declare global { interface Window { google?: GoogleId } }

export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '';

let script: Promise<void> | null = null;
function loadScript() {
  if (!script) script = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { script = null; reject(new Error('load')); };
    document.head.appendChild(s);
  });
  return script;
}

async function makeNonce() {
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}

export default function GoogleButton({ onStart, onError, dark }: { onStart?: () => void; onError: (msg: string) => void; dark?: boolean }) {
  const { sb } = useApp();
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef({ onStart, onError });
  cb.current = { onStart, onError };

  useEffect(() => {
    if (!sb || !GOOGLE_CLIENT_ID || !ref.current) return;
    let alive = true;
    (async () => {
      try {
        await loadScript();
        const { raw, hashed } = await makeNonce();
        if (!alive || !window.google || !ref.current) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: hashed,
          ux_mode: 'popup',
          callback: async (r: { credential?: string }) => {
            if (!r.credential) return cb.current.onError('Google sign-in was cancelled.');
            cb.current.onStart?.();
            const { error } = await sb.auth.signInWithIdToken({ provider: 'google', token: r.credential, nonce: raw });
            if (error) cb.current.onError(/nonce/i.test(error.message) ? 'Sign-in expired. Tap the Google button again.' : error.message);
          },
        });
        window.google.accounts.id.renderButton(ref.current, {
          type: 'standard', theme: dark ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'continue_with',
          width: Math.min(400, Math.max(200, ref.current.offsetWidth)),
        });
      } catch {
        if (alive) cb.current.onError('Couldn’t load Google sign-in. Check your connection.');
      }
    })();
    return () => { alive = false; };
  }, [sb, dark]);

  // Google's personalized button ("Continue as …") draws on a white square; clip it to the pill so no white box shows in dark mode.
  return <div ref={ref} className="gbtn" style={{ minHeight: 44, display: 'flex', justifyContent: 'center' }} />;
}
