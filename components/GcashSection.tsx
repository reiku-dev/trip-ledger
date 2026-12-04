'use client';

import { useState } from 'react';
import { useApp } from '@/app/providers';
import type { Profile } from '@/lib/profile';
import { compressImage, mediaPath, removeImage, uploadImage, useSignedUrl } from '@/lib/media';
import { Sheet } from './ui';
import { PhotoPicker, PhotoViewer } from './TripExtras';

/** GCash details shown to trip mates on Settle up, so they know where to send money. */
export default function GcashSection({ profile }: { profile: Profile }) {
  const { sb, saveProfile, snap, toast } = useApp();
  const [open, setOpen] = useState(false);
  const qr = useSignedUrl(sb, profile.gcash.qr);
  const [view, setView] = useState(false);
  const g = profile.gcash;
  return (
    <section className="card">
      <div className="between"><h2>GCash for settling up</h2><button className="btn soft sm" type="button" onClick={() => setOpen(true)}>{g.number || g.qr ? 'Edit' : 'Add'}</button></div>
      {g.number || g.qr ? (
        <div className="foot" style={{ alignItems: 'center' }}>
          {qr && <button type="button" className="thumb" onClick={() => setView(true)} aria-label="View GCash QR"><img src={qr} alt="" /></button>}
          <div><b>{g.name || 'GCash'}</b><br /><span className="num muted">{g.number || 'QR only'}</span></div>
        </div>
      ) : <p className="empty">Add your GCash number or QR. When friends owe you, Settle up shows a “Pay via GCash” button with it.</p>}
      <p className="hint">Only people on your trips can see this.</p>
      {view && qr && <PhotoViewer url={qr} onClose={() => setView(false)} />}
      {open && <GcashSheet profile={profile} media={snap.media} onClose={() => setOpen(false)} onSave={p => { saveProfile(p); setOpen(false); toast('GCash details saved.'); }} sbReady={!!sb} />}
    </section>
  );
}

function GcashSheet({ profile, onSave, onClose, media }: { profile: Profile; onSave: (p: Profile) => void; onClose: () => void; media: boolean; sbReady: boolean }) {
  const { sb, user } = useApp();
  const [g, setG] = useState({ ...profile.gcash });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const qr = useSignedUrl(sb, g.qr);
  async function pick(f: File) {
    if (!sb || !user) return;
    setBusy(true); setErr('');
    try {
      const blob = await compressImage(f, { maxW: 800, maxH: 800, quality: 0.9 });
      const path = await uploadImage(sb, mediaPath.gcash(user.id), blob);
      if (g.qr && g.qr !== profile.gcash.qr) void removeImage(sb, g.qr);
      setG(x => ({ ...x, qr: path }));
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  return (
    <Sheet title="GCash for settling up" onClose={onClose}>
      <div className="field"><label className="label" htmlFor="gName">Account name</label>
        <input id="gName" type="text" placeholder="e.g. REY P." value={g.name} onChange={e => setG({ ...g, name: e.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="gNo">GCash number</label>
        <input id="gNo" type="tel" inputMode="tel" placeholder="09xx xxx xxxx" value={g.number} onChange={e => setG({ ...g, number: e.target.value })} /></div>
      {media ? (
        <div className="field"><span className="label">QR code</span>
          <div className="foot">
            {qr && <span className="thumb"><img src={qr} alt="Your GCash QR" /></span>}
            <PhotoPicker label={g.qr ? 'Replace QR' : 'Upload QR'} onFile={pick} busy={busy} />
            {g.qr && <button type="button" className="link" style={{ color: 'var(--owe)' }} onClick={() => setG({ ...g, qr: '' })}>Remove</button>}
          </div>
          <span className="hint">In GCash, tap QR → Generate QR → Download, then upload the saved picture here.</span>
          <p className="err" role="alert">{err}</p>
        </div>
      ) : <p className="note">QR upload turns on after the app owner runs <code>0005_media.sql</code> in Supabase. You can save your number now.</p>}
      <button className="btn block" type="button" disabled={busy} onClick={() => {
        if (g.number && !/^[0-9+\s-]{10,16}$/.test(g.number.trim())) return setErr('Enter a valid mobile number, like 0917 123 4567.');
        onSave({ ...profile, gcash: { name: g.name.trim(), number: g.number.trim(), qr: g.qr } });
      }}>Save</button>
    </Sheet>
  );
}
