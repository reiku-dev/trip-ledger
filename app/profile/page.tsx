'use client';

import { useState } from 'react';
import Link from 'next/link';
import { InstallRow } from '@/components/InstallPrompt';
import { NotifyCard } from '@/components/Notify';
import { useApp, useFirstName, useRequireUser } from '../providers';
import { countryName, flag } from '@/lib/countries';
import { daysUntil, maskNumber, passportState, type Profile, type Visa } from '@/lib/profile';
import { CountryButton, CountryPicker, Sheet } from '@/components/ui';
import { backupText, peso, tripTotalPHP } from '@/lib/ledger';
import { abroadCount, countryVisits } from '@/lib/travel';
import { MODES } from '@/lib/themes';
import Avatar from '@/components/Avatar';
import PassportCard from '@/components/PassportCard';
import GcashSection from '@/components/GcashSection';
import PassportStamps from '@/components/PassportStamps';

/** Center-crops a picked image to a 256px JPEG so it fits in the profile. */
async function toAvatar(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    c.getContext('2d')!.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
    return c.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const fmt = (d: string) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-PH', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

export default function ProfilePage() {
  const user = useRequireUser();
  const { profile, profileSnap, saveProfile, snap, signOut, toast } = useApp();
  const first = useFirstName();
  const [sheet, setSheet] = useState<'' | 'about' | 'passport' | 'visa' | 'emergency' | 'appearance'>('');
  if (!user) return <p className="empty center">Loading…</p>;

  const trips = Object.values(snap.trips);
  const visits = countryVisits(trips, profile);
  const pp = passportState(profile);
  const set = (fn: (p: Profile) => void) => { const p = structuredClone(profile); fn(p); saveProfile(p); };
  const name = profile.displayName || String(user.user_metadata?.full_name || user.user_metadata?.name || '');

  /** Everything about you in one file: your profile and all your trips (the trips part can be imported again). */
  function downloadMyData() {
    const data = { app: 'tripledger-all', v: 1, exportedAt: new Date().toISOString(), account: { email: user?.email ?? '' }, profile, trips: trips.map(t => JSON.parse(backupText(t)).trip) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = `trip-ledger-data-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Downloaded. The file includes your passport details, so keep it somewhere safe.');
  }

  async function exportAll() {
    const txt = JSON.stringify({ app: 'tripledger-all', v: 1, trips: trips.map(t => JSON.parse(backupText(t)).trip) });
    try { await navigator.clipboard.writeText(txt); toast(`Copied ${trips.length} trips.`); } catch { toast('Couldn’t copy. Open each trip’s settings and use Copy backup data.'); }
  }

  return (
    <>
      <header className="hello">
        <div className="foot" style={{ gap: 14 }}>
          <label className="avatar-edit" title="Change profile photo">
            <Avatar size="lg" />
            <span className="cam" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg></span>
            <input type="file" accept="image/*" aria-label="Change profile photo" onChange={async e => {
              const f = e.target.files?.[0]; e.target.value = '';
              if (!f) return;
              try { const photo = await toAvatar(f); saveProfile({ ...profile, photo }); toast('Profile photo updated.'); }
              catch { toast('That image couldn’t be used. Try a JPG or PNG photo.'); }
            }} />
          </label>
          <div>
            <h1 style={{ fontSize: 'var(--fs-2xl)' }}>{name || 'Your profile'}</h1>
            <p className="hint">{[profile.homeCity, user.email].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
      </header>

      {profileSnap.sync === 'needs-setup' && (
        <div className="alert warn"><span><b>Profile can&apos;t be saved online yet</b>
          Run <code>supabase/migrations/0002_profiles.sql</code> in the Supabase SQL Editor. Until then your profile stays on this device.</span></div>
      )}

      <div className="stats">
        <Link href="/map" className="stat hl"><span className="k">Countries</span><span className="v">{abroadCount(visits, profile.nationality)}</span><small>abroad</small></Link>
        <div className="stat"><span className="k">Trips</span><span className="v">{trips.length}</span><small>logged</small></div>
        <div className="stat"><span className="k">Total spent</span><span className="v sm">{peso(trips.reduce((s, t) => s + tripTotalPHP(t), 0)).replace(/\.\d\d$/, '')}</span><small>all trips</small></div>
      </div>


      <div className="profile-grid">
      <section className="card">
        <div className="between"><h2>About you</h2><button className="btn soft sm" type="button" onClick={() => setSheet('about')}>Edit</button></div>
        <dl className="kv">
          <dt>Name</dt><dd>{name || '—'}</dd>
          <dt>Home city</dt><dd>{profile.homeCity || '—'}</dd>
          <dt>Nationality</dt><dd>{flag(profile.nationality)} {countryName(profile.nationality)}</dd>
        </dl>
      </section>

      <section className="stack" style={{ gap: 10 }}>
        <div className="section-h"><h2>Passport</h2><button className="btn soft sm" type="button" onClick={() => setSheet('passport')}>{profile.passport.number ? 'Edit' : 'Add'}</button></div>
        {profile.passport.number || profile.passport.expiryDate ? (
          <PassportCard profile={profile} />
        ) : (
          <button type="button" className="emptybox" style={{ background: 'none', font: 'inherit', cursor: 'pointer' }} onClick={() => setSheet('passport')}>
            <b>Add your passport</b><span>Keep the number and expiry handy, and get a warning when it has less than 6 months left.</span></button>
        )}
        {pp.state === 'soon' && <p className="alert warn"><span>Many countries need 6 months of passport validity on arrival. Renew before booking your next trip abroad.</span></p>}
      </section>

      <PassportStamps trips={trips} />

      <GcashSection profile={profile} />

      <section className="card">
        <div className="between"><h2>Visas</h2><button className="btn soft sm" type="button" onClick={() => setSheet('visa')}>Add</button></div>
        {profile.visas.length ? (
          <div className="list">
            {profile.visas.map(v => {
              const d = daysUntil(v.expiry);
              return (
                <div className="item" key={v.id}>
                  <span className="lead" style={{ fontSize: 'var(--fs-2xl)' }}>{flag(v.country)}</span>
                  <span className="t">{countryName(v.country)}</span>
                  <span className="s">{v.type || 'Visa'} · expires {fmt(v.expiry)}</span>
                  <span className="v" style={{ fontFamily: 'var(--f-body)', fontWeight: 600, fontSize: 'var(--fs-s)' }}>
                    <span className={d !== null && d < 0 ? 'neg' : d !== null && d < 60 ? '' : 'pos'}>{d === null ? '' : d < 0 ? 'Expired' : `${d}d left`}</span>
                    <small><button type="button" className="link" style={{ fontSize: 'var(--fs-xs)' }} onClick={() => set(p => { p.visas = p.visas.filter(x => x.id !== v.id); })}>Remove</button></small>
                  </span>
                </div>
              );
            })}
          </div>
        ) : <p className="empty">No visas saved. Add ones you hold, like a Japan or US visa.</p>}
      </section>

      <section className="card">
        <div className="between"><h2>Emergency contact</h2><button className="btn soft sm" type="button" onClick={() => setSheet('emergency')}>{profile.emergency.name ? 'Edit' : 'Add'}</button></div>
        {profile.emergency.name ? (
          <dl className="kv">
            <dt>Name</dt><dd>{profile.emergency.name}</dd>
            <dt>Relation</dt><dd>{profile.emergency.relation || '—'}</dd>
            <dt>Phone</dt><dd className="num" style={{ userSelect: 'all' }}>{profile.emergency.phone || '—'}</dd>
          </dl>
        ) : <p className="empty">Who to contact if something happens while you travel.</p>}
      </section>

      <section className="card" style={{ paddingBlock: 6 }}>
        <button type="button" className="item btnlike" onClick={() => setSheet('appearance')}>
          <span className="lead"><span className="mode-dot" aria-hidden="true" /></span>
          <span className="t">Appearance</span>
          <span className="s">{MODES.find(m => m.id === profile.appearance.mode)?.label ?? 'Auto'}</span>
          <span className="v" style={{ fontFamily: 'var(--f-body)', color: 'var(--muted)' }}>›</span>
        </button>
      </section>

      <NotifyCard />

      <section className="card">
        <h2>Your data</h2>
        <div className="foot">
          <Link className="btn ghost sm" href="/new">Import a trip</Link>
          <button className="btn ghost sm" type="button" onClick={exportAll} disabled={!trips.length}>Copy backup of all trips</button>
        </div>
        <p className="hint">Your trips and profile are private to your account. Passport details are stored in your account so you can see them on any device. <Link href="/privacy">Privacy</Link></p>
        <button className="btn ghost block" type="button" onClick={downloadMyData}>Download my data</button>
        <InstallRow />
        <Link className="btn ghost block" href="/new?import=1">Import a trip from backup data</Link>
        <button className="btn ghost block" type="button" onClick={signOut}>Sign out</button>
        <Link className="link" href="/delete-account" style={{ color: 'var(--owe)', alignSelf: 'center', fontSize: 'var(--fs-s)' }}>Delete my account</Link>
      </section>

      </div>

      {sheet === 'appearance' && (
        <Sheet title="Appearance" onClose={() => setSheet('')}>
          <div className="seg" role="radiogroup" aria-label="Light or dark">
            {MODES.map(m => (
              <button key={m.id} type="button" role="radio" aria-checked={profile.appearance.mode === m.id} aria-selected={profile.appearance.mode === m.id}
                onClick={() => set(p => { p.appearance.mode = m.id; })}>{m.label}</button>
            ))}
          </div>
          <p className="hint">Auto matches your phone or computer.</p>
          {profile.photo && <button type="button" className="link" style={{ alignSelf: 'flex-start' }} onClick={() => set(p => { p.photo = ''; })}>Remove profile photo</button>}
        </Sheet>
      )}
      {sheet === 'about' && <AboutSheet profile={profile} fallbackName={name} onSave={p => { saveProfile(p); setSheet(''); }} onClose={() => setSheet('')} />}
      {sheet === 'passport' && <PassportSheet profile={profile} onSave={p => { saveProfile(p); setSheet(''); toast('Passport saved.'); }} onClose={() => setSheet('')} />}
      {sheet === 'visa' && <VisaSheet onSave={v => { set(p => { p.visas.push(v); }); setSheet(''); }} onClose={() => setSheet('')} />}
      {sheet === 'emergency' && <EmergencySheet profile={profile} onSave={p => { saveProfile(p); setSheet(''); }} onClose={() => setSheet('')} />}
    </>
  );
}

function AboutSheet({ profile, fallbackName, onSave, onClose }: { profile: Profile; fallbackName: string; onSave: (p: Profile) => void; onClose: () => void }) {
  const [p, setP] = useState(() => ({ ...structuredClone(profile), displayName: profile.displayName || fallbackName }));
  const [pick, setPick] = useState(false);
  return (
    <Sheet title="About you" onClose={onClose}>
      <div className="field"><label className="label" htmlFor="aName">Name</label><input id="aName" type="text" value={p.displayName} onChange={e => setP({ ...p, displayName: e.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="aCity">Home city</label><input id="aCity" type="text" placeholder="e.g. Quezon City" value={p.homeCity} onChange={e => setP({ ...p, homeCity: e.target.value })} /></div>
      <div className="field"><span className="label">Nationality</span><CountryButton code={p.nationality} onClick={() => setPick(true)} />
        <span className="hint">Your home country is shown in yellow on the map and isn&apos;t counted as “abroad”.</span></div>
      <button className="btn block" type="button" onClick={() => onSave(p)}>Save</button>
      {pick && <CountryPicker value={p.nationality} title="Nationality" onClose={() => setPick(false)} onPick={c => { setP({ ...p, nationality: c }); setPick(false); }} />}
    </Sheet>
  );
}

function PassportSheet({ profile, onSave, onClose }: { profile: Profile; onSave: (p: Profile) => void; onClose: () => void }) {
  const [pp, setPp] = useState(() => structuredClone(profile.passport));
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Sheet title="Passport" onClose={onClose}>
      <div className="field"><span className="label">Issuing country</span><CountryButton code={pp.country} onClick={() => setPick(true)} /></div>
      <div className="field"><label className="label" htmlFor="pName">Full name (as on passport)</label><input id="pName" type="text" autoCapitalize="characters" value={pp.fullName} onChange={e => setPp({ ...pp, fullName: e.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="pNo">Passport number</label><input id="pNo" type="text" autoCapitalize="characters" autoComplete="off" value={pp.number} onChange={e => setPp({ ...pp, number: e.target.value.toUpperCase() })} /></div>
      <div className="row">
        <div className="field"><label className="label" htmlFor="pIss">Date of issue</label><input id="pIss" type="date" value={pp.issueDate} onChange={e => setPp({ ...pp, issueDate: e.target.value })} /></div>
        <div className="field"><label className="label" htmlFor="pExp">Expiry date</label><input id="pExp" type="date" value={pp.expiryDate} onChange={e => setPp({ ...pp, expiryDate: e.target.value })} /></div>
      </div>
      <p className="hint">Saved privately to your account. Only you can see it.</p>
      <p className="err" role="alert">{err}</p>
      <button className="btn block" type="button" onClick={() => {
        if (pp.issueDate && pp.expiryDate && pp.expiryDate <= pp.issueDate) return setErr('The expiry date must be after the issue date.');
        onSave({ ...profile, passport: pp });
      }}>Save passport</button>
      {pick && <CountryPicker value={pp.country} title="Issuing country" onClose={() => setPick(false)} onPick={c => { setPp({ ...pp, country: c }); setPick(false); }} />}
    </Sheet>
  );
}

function VisaSheet({ onSave, onClose }: { onSave: (v: Visa) => void; onClose: () => void }) {
  const [v, setV] = useState<Visa>({ id: Math.random().toString(36).slice(2, 9), country: '', type: '', expiry: '' });
  const [pick, setPick] = useState(false);
  const [err, setErr] = useState('');
  return (
    <Sheet title="Add a visa" onClose={onClose}>
      <div className="field"><span className="label">Country</span><CountryButton code={v.country} onClick={() => setPick(true)} /></div>
      <div className="field"><label className="label" htmlFor="vType">Type</label><input id="vType" type="text" placeholder="e.g. Tourist, multiple entry" value={v.type} onChange={e => setV({ ...v, type: e.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="vExp">Valid until</label><input id="vExp" type="date" value={v.expiry} onChange={e => setV({ ...v, expiry: e.target.value })} /></div>
      <p className="err" role="alert">{err}</p>
      <button className="btn block" type="button" onClick={() => (v.country ? onSave(v) : setErr('Choose the country of the visa.'))}>Add visa</button>
      {pick && <CountryPicker value={v.country} title="Visa for" onClose={() => setPick(false)} onPick={c => { setV({ ...v, country: c }); setPick(false); }} />}
    </Sheet>
  );
}

function EmergencySheet({ profile, onSave, onClose }: { profile: Profile; onSave: (p: Profile) => void; onClose: () => void }) {
  const [e, setE] = useState(() => ({ ...profile.emergency }));
  return (
    <Sheet title="Emergency contact" onClose={onClose}>
      <div className="field"><label className="label" htmlFor="eName">Name</label><input id="eName" type="text" value={e.name} onChange={x => setE({ ...e, name: x.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="eRel">Relation</label><input id="eRel" type="text" placeholder="e.g. Mother, Partner" value={e.relation} onChange={x => setE({ ...e, relation: x.target.value })} /></div>
      <div className="field"><label className="label" htmlFor="ePhone">Phone</label><input id="ePhone" type="tel" placeholder="+63 9xx xxx xxxx" value={e.phone} onChange={x => setE({ ...e, phone: x.target.value })} /></div>
      <button className="btn block" type="button" onClick={() => onSave({ ...profile, emergency: e })}>Save</button>
    </Sheet>
  );
}

