'use client';

import { useEffect } from 'react';

/** Last resort when the whole app fails to load. Kept plain on purpose: no app styles are loaded here. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { import('@/lib/errors').then(m => m.reportError(error, 'App crashed')).catch(() => {}); }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', padding: 24, textAlign: 'center', color: '#1b1f1d' }}>
        <h1 style={{ fontSize: 22 }}>Trip Ledger hit a problem</h1>
        <p>Your trips are saved. Try again, and if it keeps happening, close and reopen the app.</p>
        <button type="button" onClick={() => reset()} style={{ padding: '10px 18px', borderRadius: 12, border: 0, background: '#1e5b44', color: '#fff', fontSize: 16 }}>Try again</button>
      </body>
    </html>
  );
}
