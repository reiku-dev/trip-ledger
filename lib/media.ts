// Photos: shrink on the phone before upload, store in the private `trip-media` bucket,
// and show through short-lived signed links.
'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

export const BUCKET = 'trip-media';

/** Resize an image file to fit within maxW×maxH (or crop to exactly w×h) and re-encode as JPEG. */
export async function compressImage(file: Blob, opts: { maxW: number; maxH: number; crop?: boolean; quality?: number }): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0, w: number, h: number;
    if (opts.crop) {
      const target = opts.maxW / opts.maxH;
      if (sw / sh > target) { const nw = sh * target; sx = (sw - nw) / 2; sw = nw; } else { const nh = sw / target; sy = (sh - nh) / 2; sh = nh; }
      w = Math.min(opts.maxW, sw); h = Math.round(w / target);
    } else {
      const k = Math.min(1, opts.maxW / sw, opts.maxH / sh);
      w = Math.round(sw * k); h = Math.round(sh * k);
    }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
    return await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('encode'))), 'image/jpeg', opts.quality ?? 0.82));
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function friendlyStorageError(e: { message?: string } | null) {
  const m = e?.message || '';
  if (/bucket not found/i.test(m)) return 'Photo storage isn’t set up yet. Run supabase/migrations/0005_media.sql in Supabase.';
  if (/fetch|network/i.test(m) || (typeof navigator !== 'undefined' && !navigator.onLine)) return 'You’re offline. Connect to upload photos.';
  if (/row-level security|unauthorized|403/i.test(m)) return 'You don’t have access to upload here.';
  return m || 'Upload failed. Try again.';
}

export async function uploadImage(sb: SupabaseClient, path: string, blob: Blob) {
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: true, cacheControl: '3600' });
  if (error) throw new Error(friendlyStorageError(error));
  return path;
}

export async function removeImage(sb: SupabaseClient, path: string) {
  if (path) await sb.storage.from(BUCKET).remove([path]);
}

/* Signed-link cache, shared by all components. */
const cache = new Map<string, { url: string; exp: number }>();
const inflight = new Map<string, Promise<string>>();
export function signedUrl(sb: SupabaseClient, path: string): Promise<string> {
  const hit = cache.get(path);
  if (hit && hit.exp > Date.now()) return Promise.resolve(hit.url);
  if (inflight.has(path)) return inflight.get(path)!;
  const p = sb.storage.from(BUCKET).createSignedUrl(path, 3600).then(({ data, error }) => {
    inflight.delete(path);
    if (error || !data?.signedUrl) return '';
    cache.set(path, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
    return data.signedUrl;
  });
  inflight.set(path, p);
  return p;
}

export function useSignedUrl(sb: SupabaseClient | null, path: string | undefined) {
  const [url, setUrl] = useState(() => (path && cache.get(path)?.url) || '');
  useEffect(() => {
    let alive = true;
    if (!sb || !path) { setUrl(''); return; }
    signedUrl(sb, path).then(u => { if (alive) setUrl(u); });
    return () => { alive = false; };
  }, [sb, path]);
  return url;
}

export const mediaPath = {
  receipt: (tripId: string, expenseId: string) => `trips/${tripId}/receipts/${expenseId}-${Date.now().toString(36)}.jpg`,
  cover: (tripId: string) => `trips/${tripId}/cover-${Date.now().toString(36)}.jpg`,
  gcash: (uid: string) => `users/${uid}/gcash-${Date.now().toString(36)}.jpg`,
};
