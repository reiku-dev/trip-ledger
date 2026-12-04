'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useApp, useFirstName, useRequireUser } from '../providers';
import { countryName, flag } from '@/lib/countries';
import { daysUntil, maskNumber, passportState, type Profile, type Visa } from '@/lib/profile';
import { CountryButton, CountryPicker, Sheet } from '@/components/ui';
import { backupText, peso, tripTotalPHP } from '@/lib/ledger';
import { abroadCount, countryVisits } from '@/lib/travel';
import { THEMES, type Mode } from '@/lib/themes';
import Avatar from '@/components/Avatar';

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
  const [reveal, setReveal] = useState(false);
  if (!user) return <p className="empty center">Loading…</p>;

  const trips = Object.values(snap.trips);
  const visits = countryVisits(trips, profile);
  const pp = passportState(profile);
  const theme = THEMES.find(t => t.id === profile.appearance.accent) ?? THEMES[0];
  const set = (fn: (p: Profile) => void) => { const p = structuredClone(profile); fn(p); saveProfile(p); };
  const name = profile.displayName || String(user.user_metadata?.full_name || user.user_metadata?.name || '');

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
            <h1 style={{ fontSize: 24 }}>{name || 'Your profile'}</h1>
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
          <div className="passport">
            <div className="pp-h"><span>{flag(profile.passport.country)} Passport · {countryName(profile.passport.country)}</span>
              <span className={`pp-badge ${pp.state === 'soon' ? 'soon' : pp.state === 'expired' ? 'expired' : ''}`}>
                {pp.state === 'expired' ? 'Expired' : pp.state === 'soon' ? `${pp.days} days left` : pp.state === 'ok' ? 'Valid' : ''}</span></div>
            <div className="foot" style={{ justifyContent: 'space-between' }}>
              <span className="pp-no">{reveal ? profile.passport.number || '—' : maskNumber(profile.passport.number) || '—'}</span>
              {profile.passport.number && <button className="reveal" type="button" onClick={() => setReveal(r => !r)}>{reveal ? 'Hide' : 'Show'}</button>}
            </div>
            <div className="pp-grid">
              <div><div className="k">Name</div><div className="v">{profile.passport.fullName || '—'}</div></div>
              <div><div className="k">Issued</div><div className="v">{fmt(profile.passport.issueDate)}</div></div>
              <div><div className="k">Expires</div><div className="v">{fmt(profile.passport.expiryDate)}</div></div>
              <div><div className="k">Renew by</div><div className="v">{profile.passport.expiryDate ? fmt(new Date(new Date(profile.passport.expiryDate + 'T00:00:00').getTime() - 183 * 864e5).toISOString().slice(0, 10)) : '—'}</div></div>
            </div>
          </div>
        ) : (
          <button type="button" className="emptybox" style={{ background: 'none', font: 'inherit', cursor: 'pointer' }} onClick={() => setSheet('passport')}>
            <b>Add your passport</b><span>Keep the number and expiry handy, and get a warning when it has less than 6 months left.</span></button>
        )}
        {pp.state === 'soon' && <p className="alert warn"><span>Many countries need 6 months of passport validity on arrival. Renew before booking your next trip abroad.</span></p>}
      </section>

      <section className="card">
        <div className="between"><h2>Visas</h2><button className="btn soft sm" type="button" onClick={() => setSheet('visa')}>Add</button></div>
        {profile.visas.length ? (
          <div className="list">
            {profile.visas.map(v => {
              const d = daysUntil(v.expiry);
              return (
                <div className="item" key={v.id}>
                  <span className="lead" style={{ fontSize: 24 }}>{flag(v.country)}</span>
                  <span className="t">{countryName(v.country)}</span>
                  <span className="s">{v.type || 'Visa'} · expires {fmt(v.expiry)}</span>
                  <span className="v" style={{ fontFamily: 'var(--f-body)', fontWeight: 600, fontSize: 13 }}>
                    <span className={d !== null && d < 0 ? 'neg' : d !== null && d < 60 ? '' : 'pos'}>{d === null ? '' : d < 0 ? 'Expired' : `${d}d left`}</span>
                    <small><button type="button" className="link" style={{ fontSize: 12 }} onClick={() => set(p => { p.visas = p.visas.filter(x => x.id !== v.id); })}>Remove</button></small>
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
          <span className="lead"><span className="swatch" style={{ border: 0, padding: 0, background: 'none' }}><span className="sw" style={{ width: 28, height: 28, background: theme.a, ['--sw2' as string]: theme.b } as React.CSSProperties} /></span></span>
          <span className="t">Appearance</span>
          <span className="s">{theme.label} · {profile.appearance.mode === 'system' ? 'Auto' : profile.appearance.mode === 'light' ? 'Light' : 'Dark'}</span>
          <span className="v" style={{ fontFamily: 'var(--f-body)', color: 'var(--muted)' }}>›</span>
        </button>
      </section>

      <section className="card">
        <h2>Your data</h2>
        <div className="foot">
          <Link className="btn ghost sm" href="/new">Import a trip</Link>
          <button className="btn ghost sm" type="button" onClick={exportAll} disabled={!trips.length}>Copy backup of all trips</button>
        </div>
        <p className="hint">Your trips and profile are private to your account. Passport details are stored in your account so you can see them on any device. <Link href="/privacy">Privacy</Link></p>
        <button className="btn ghost block" type="button" onClick={signOut}>Sign out</button>
        <Link className="link" href="/delete-account" style={{ color: 'var(--owe)', alignSelf: 'center', fontSize: 13 }}>Delete my account</Link>
      </section>

      {sheet === 'appearance' && (
        <Sheet title="Appearance" onClose={() => setSheet('')}>
        <div className="swatches" role="radiogroup" aria-label="Color theme">
            {THEMES.map(t => (
              <button key={t.id} type="button" role="radio" aria-checked={profile.appearance.accent === t.id} className="swatch"
                onClick={() => set(p => { p.appearance.accent = t.id; })}>
                <span className="sw" style={{ background: t.a, ['--sw2' as string]: t.b } as React.CSSProperties} />{t.label}
              </button>
            ))}
          </div>
          <div className="seg" role="radiogroup" aria-label="Light or dark">
            {([['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark']] as [Mode, string][]).map(([m, l]) => (
              <button key={m} type="button" role="radio" aria-selected={profile.appearance.mode === m} aria-checked={profile.appearance.mode === m}
                onClick={() => set(p => { p.appearance.mode = m; })}>{l}</button>
            ))}
          </div>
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

