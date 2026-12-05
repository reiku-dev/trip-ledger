// Error reports: when something breaks on someone's phone, a short report is saved to the app_errors
// table (0009). Only the page path, the error, the browser and the app version are sent: no trip data.
import type { SupabaseClient } from '@supabase/supabase-js';

let client: SupabaseClient | null = null;
const seen = new Set<string>();
let count = 0;

export const setErrorClient = (c: SupabaseClient | null) => { client = c; };

// Being offline, closing a share menu and browser quirks aren't bugs.
const NOISE = /ResizeObserver loop|^Script error\.?$|Load failed|Failed to fetch|NetworkError|AbortError|The user aborted|cancell?ed|Non-Error promise rejection|ChunkLoadError|Loading chunk/i;

export function reportError(e: unknown, where = '') {
  if (typeof window === 'undefined') return;
  const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : String((e as { message?: unknown })?.message ?? JSON.stringify(e)));
  const message = (where ? `${where}: ` : '') + (err.message || 'Unknown error');
  if (NOISE.test(err.message || '')) return;
  const key = message.slice(0, 200);
  if (seen.has(key) || count >= 8) return; // at most a few reports per visit, no repeats
  seen.add(key); count++;
  const row = {
    message: message.slice(0, 1000),
    stack: (err.stack || '').slice(0, 6000),
    page: location.pathname.slice(0, 300),
    device: navigator.userAgent.slice(0, 300),
    version: (process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || 'dev').slice(0, 7),
  };
  void client?.from('app_errors').insert(row).then(() => {}, () => {});
}

let installed = false;
export function installErrorHandlers() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', ev => reportError(ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', ev => reportError(ev.reason, 'Unhandled'));
}
