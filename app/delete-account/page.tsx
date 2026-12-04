'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useApp } from '../providers';

// Public page (also the "delete account" link for Google Play). Signed-in users can delete here.
export default function DeleteAccountPage() {
  const { sb, user, snap, store, signOut } = useApp();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);

  const trips = Object.values(snap.trips);
  const owned = trips.filter(t => !t.ownerId || t.ownerId === user?.id);
  const sharedOwned = owned.filter(t => t.accounts.length > 1);
  const joined = trips.length - owned.length;

  async function del() {
    if (!sb) return;
    setBusy(true); setErr('');
    try {
      await store?.flushNow();
      const { error } = await sb.rpc('delete_my_account');
      if (error) {
        setErr(/could not find the function|does not exist/i.test(error.message)
          ? 'Account deletion isn’t set up yet. The app owner needs to run supabase/migrations/0004_delete_account.sql.'
          : error.message);
        setBusy(false);
        return;
      }
      store?.clearCache();
      try { Object.keys(localStorage).filter(k => k.startsWith('tripledger')).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
      await sb.auth.signOut().catch(() => {});
      setDone(true);
    } catch (e) {
      setErr((e as Error).message || 'Something went wrong. Try again.');
      setBusy(false);
    }
  }

  if (done) return (
    <section className="card stack center">
      <h1>Account deleted</h1>
      <p className="muted">Your account, profile and trips have been removed. Thanks for using Trip Ledger.</p>
      <Link className="btn" href="/login">Back to sign-in</Link>
    </section>
  );

  return (
    <>
      <header className="topbar">{user ? <Link className="back" href="/profile">‹ Profile</Link> : <Link className="back" href="/login">‹ Trip Ledger</Link>}</header>
      <section className="card stack prose">
        <h1>Delete your account</h1>
        <p>Deleting your Trip Ledger account permanently removes:</p>
        <ul>
          <li>Your sign-in and profile: name, photo, passport details, visas and emergency contact</li>
          <li>Trips you created, with all their expenses and payments{sharedOwned.length ? ', for everyone on them' : ''}</li>
          <li>Your place on trips other people shared with you (their trips stay)</li>
        </ul>
        <p className="hint">Expenses you added to someone else&apos;s trip stay on that trip, so their totals still add up. This can&apos;t be undone. To keep a copy, open each trip&apos;s settings and tap <b>Copy backup data</b> first.</p>

        {!user ? (
          <>
            <p>Sign in to delete your account.</p>
            <Link className="btn block" href="/login?next=/delete-account">Sign in</Link>
          </>
        ) : (
          <>
            <dl className="kv">
              <dt>Account</dt><dd>{user.email}</dd>
              <dt>Trips you created</dt><dd>{owned.length}</dd>
              <dt>Trips you joined</dt><dd>{joined}</dd>
            </dl>
            {sharedOwned.length > 0 && (
              <div className="alert warn"><span><b>{sharedOwned.length} of your trips {sharedOwned.length === 1 ? 'is' : 'are'} shared</b>
                {sharedOwned.map(t => t.name).join(', ')} will be deleted for everyone on {sharedOwned.length === 1 ? 'it' : 'them'}.</span></div>
            )}
            <div className="field">
              <label className="label" htmlFor="delConfirm">Type DELETE to confirm</label>
              <input id="delConfirm" type="text" autoCapitalize="characters" autoComplete="off" value={confirm} onChange={e => setConfirm(e.target.value)} />
            </div>
            <p className="err" role="alert">{err}</p>
            <button className="btn danger block" type="button" disabled={busy || confirm.trim().toUpperCase() !== 'DELETE'} onClick={del}>
              {busy ? 'Deleting…' : 'Delete my account'}
            </button>
            <button className="btn ghost block" type="button" onClick={signOut}>Just sign out instead</button>
          </>
        )}
        <p className="hint">Can&apos;t sign in? Contact the app owner using the support email shown on Google&apos;s sign-in screen and ask for your account to be deleted.</p>
      </section>
    </>
  );
}
