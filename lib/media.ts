// Photos: shrink on the phone before upload, store in the private `trip-media` bucket,
// and show through short-lived signed links.
'use client';

import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

export const BUCKET = 'trip-media';

type Src = { el: CanvasImageSource; w: number; h: number; done: () => void };

function isHeic(file: Blob) {
  const name = (file as File).name || '';
  return /heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(name);
}

/** Load via <img> onload (more forgiving than img.decode(), which Chrome rejects for big photos). */
function loadImg(blob: Blob): Promise<Src> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => res({ el: img, w: img.naturalWidth, h: img.naturalHeight, done: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('decode')); };
    img.src = url;
  });
}

async function loadBitmap(blob: Blob, maxSide: number): Promise<Src> {
  if (typeof createImageBitmap !== 'function') throw new Error('no bitmap');
  // Decode straight to a smaller size when we can: huge phone photos run out of memory otherwise.
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as ImageBitmapOptions);
    if (Math.max(bmp.width, bmp.height) > maxSide * 2) {
      const k = (maxSide * 2) / Math.max(bmp.width, bmp.height);
      const small = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: 'high' });
      bmp.close(); bmp = small;
    }
  } catch {
    bmp = await createImageBitmap(blob);
  }
  return { el: bmp, w: bmp.width, h: bmp.height, done: () => bmp.close() };
}

async function heicToJpeg(file: Blob): Promise<Blob> {
  const heic2any = (await import('heic2any')).default;
  const out = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.9 });
  return Array.isArray(out) ? out[0] : out;
}

async function loadAny(file: Blob, maxSide: number): Promise<Src> {
  const tries: Array<() => Promise<Src>> = [() => loadBitmap(file, maxSide), () => loadImg(file)];
  for (const t of tries) { try { return await t(); } catch { /* next */ } }
  // Samsung/iPhone "high efficiency" photos (HEIC) aren't readable by Chrome; convert them first.
  if (isHeic(file) || !file.type || /octet/.test(file.type)) {
    try {
      const jpg = await heicToJpeg(file);
      try { return await loadBitmap(jpg, maxSide); } catch { return await loadImg(jpg); }
    } catch { /* fall through */ }
  }
  throw new Error('This photo format can’t be opened. Try a screenshot of it, or set your camera to save JPEG instead of “High efficiency”.');
}

/** Resize an image file to fit within maxW×maxH (or crop to exactly w×h) and re-encode as JPEG. */
export async function compressImage(file: Blob, opts: { maxW: number; maxH: number; crop?: boolean; quality?: number }): Promise<Blob> {
  const src = await loadAny(file, Math.max(opts.maxW, opts.maxH));
  try {
    let sw = src.w, sh = src.h, sx = 0, sy = 0, w: number, h: number;
    if (opts.crop) {
      const target = opts.maxW / opts.maxH;
      if (sw / sh > target) { const nw = sh * target; sx = (sw - nw) / 2; sw = nw; } else { const nh = sw / target; sy = (sh - nh) / 2; sh = nh; }
      w = Math.round(Math.min(opts.maxW, sw)); h = Math.round(w / target);
    } else {
      const k = Math.min(1, opts.maxW / sw, opts.maxH / sh);
      w = Math.round(sw * k); h = Math.round(sh * k);
    }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(src.el, sx, sy, sw, sh, 0, 0, w, h);
    return await new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('Couldn’t process this photo. Try another one.'))), 'image/jpeg', opts.quality ?? 0.82));
  } finally {
    src.done();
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
  if (/^https:\/\//.test(path)) return Promise.resolve(path); // already a link (payment QR from /api/pay)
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
  const [url, setUrl] = useState(() => (path && (/^https:\/\//.test(path) ? path : cache.get(path)?.url)) || '');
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
  proof: (tripId: string, paymentId: string) => `trips/${tripId}/proofs/${paymentId}-${Date.now().toString(36)}.jpg`,
  cover: (tripId: string) => `trips/${tripId}/cover-${Date.now().toString(36)}.jpg`,
  ticket: (tripId: string, planId: string) => `trips/${tripId}/tickets/${planId}-${Date.now().toString(36)}.jpg`,
  gcash: (uid: string) => `users/${uid}/gcash-${Date.now().toString(36)}.jpg`,
};
