'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '../providers';
import { supabaseConfigured } from '@/lib/supabase/client';
import GoogleButton, { GOOGLE_CLIENT_ID } from '@/components/GoogleButton';
import { LoginSky } from '@/components/LoginSky';

function authMessage(e: { message?: string; code?: string } | null) {
  const m = (e?.message || '').toLowerCase();
  const c = e?.code || '';
  if (c === 'invalid_credentials' || m.includes('invalid login')) return 'Wrong email or password.';
  if (c === 'user_already_exists' || m.includes('already registered')) return 'That email already has an account. Sign in instead.';
  if (c === 'email_not_confirmed' || m.includes('not confirmed')) return 'Confirm your email first. Open the link we sent you, then sign in.';
  if (c === 'weak_password' || m.includes('password should')) return 'Use a password with at least 6 characters.';
  if (c === 'validation_failed' || m.includes('invalid email') || m.includes('valid email')) return 'Enter a valid email address.';
  if (c === 'over_request_rate_limit' || c === 'over_email_send_rate_limit' || m.includes('rate limit')) return 'Too many tries. Wait a few minutes, then try again.';
  if (m.includes('provider is not enabled')) return 'This sign-in method is turned off. Turn it on in Supabase under Authentication → Sign In / Providers.';
  if (m.includes('fetch') || m.includes('network')) return 'No internet connection. Connect and try again.';
  return e?.message || 'Sign-in failed. Try again.';
}

export default function LoginPage() {
  const { sb, user, toast } = useApp();
  const router = useRouter();
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // Google first; the email form opens on request, so the screen stays short.
  const [showEmail, setShowEmail] = useState(false);

  // Where to go after signing in (e.g. back to an invite link).
  const nextPath = () => {
    const n = new URLSearchParams(location.search).get('next') || '/';
    return n.startsWith('/') && !n.startsWith('//') ? n : '/';
  };
  // Kept on the device so Google sign-in and email links come back to it too.
  const rememberNext = () => { try { if (nextPath() !== '/') localStorage.setItem('tl-next', nextPath()); } catch { /* ignore */ } };
  useEffect(() => {
    if (user) router.replace(nextPath());
  }, [user, router]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('error')) setErr('That sign-in link expired or was already used. Try again.');
  }, []);

  const origin = () => window.location.origin;
  const onGoogleError = useCallback((m: string) => setErr(m), []);

  async function google() {
    if (!sb) return;
    rememberNext();
    setErr('');
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${origin()}/auth/callback` } });
    if (error) setErr(authMessage(error));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sb) return;
    setErr('');
    if (!email.trim() || !pw) return setErr('Enter your email and password.');
    setBusy(true);
    rememberNext();
    if (mode === 'in') {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw });
      if (error) setErr(authMessage(error));
    } else {
      const { data, error } = await sb.auth.signUp({
        email: email.trim(),
        password: pw,
        options: { data: { full_name: name.trim() }, emailRedirectTo: `${origin()}/auth/callback` },
      });
      if (error) setErr(authMessage(error));
      else if (!data.session) {
        toast('Account created. Check your email and open the confirmation link, then sign in.');
        setMode('in');
      }
    }
    setBusy(false);
  }

  async function forgot() {
    if (!sb) return;
    if (!email.trim()) return setErr('Enter your email above, then tap "Forgot password?" again.');
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${origin()}/auth/callback?next=/reset-password` });
    if (error) setErr(authMessage(error));
    else { setErr(''); toast(`Password reset email sent to ${email.trim()}.`); }
  }

  return (
    <>
      <LoginSky />
      <header className="login-hero">
        <img src="/icons/icon.svg" alt="" width={56} height={56} className="login-logo" />
        <h1>Trip Ledger</h1>
        <p className="sub">Split trip costs with friends,<br />all in one place.</p>
        <ul className="login-perks">
          <li>Split bills</li>
          <li>Common fund</li>
          <li>Works offline</li>
        </ul>
      </header>
      <section className="authbox card">
        <h2 className="login-title">{mode === 'in' ? 'Welcome back' : 'Create your account'}</h2>
        {!supabaseConfigured ? (
          <p className="note">
            Sign-in isn&apos;t connected yet. Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to your
            environment variables (see README.md), then redeploy.
          </p>
        ) : (
          <>
            {GOOGLE_CLIENT_ID
              ? <>
                  <GoogleButton onStart={rememberNext} onError={onGoogleError} />
                  {err && <button className="link" type="button" style={{ alignSelf: 'center', fontSize: 'var(--fs-s)' }} onClick={google}>Google button not working? Try the other way</button>}
                </>
              : <button className="btn google" type="button" onClick={google}>Continue with Google</button>}
            {!showEmail && mode === 'in' ? (
              <button className="btn ghost block" type="button" onClick={() => setShowEmail(true)}>Continue with email</button>
            ) : (<>
              <div className="or">{mode === 'in' ? 'or use email' : 'or sign up with email'}</div>
              <form className="stack login-form" onSubmit={submit} noValidate>
                {mode === 'up' && (
                  <div className="field">
                    <label className="label" htmlFor="aName">Your name</label>
                    <input type="text" id="aName" autoComplete="name" value={name} onChange={e => setName(e.target.value)} />
                  </div>
                )}
                <div className="field">
                  <label className="label" htmlFor="aEmail">Email</label>
                  <input type="email" id="aEmail" autoComplete="email" autoFocus={showEmail && mode === 'in'} value={email} onChange={e => setEmail(e.target.value)} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="aPw">Password</label>
                  <input type="password" id="aPw" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} />
                </div>
                <button className="btn" type="submit" disabled={busy}>{mode === 'in' ? 'Sign in' : 'Create account'}</button>
              </form>
              {mode === 'in' && <button className="link login-forgot" type="button" onClick={forgot}>Forgot password?</button>}
            </>)}
            <p className="login-switch">
              {mode === 'in' ? 'New here? ' : 'Have an account? '}
              <button className="link" type="button" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setErr(''); }}>
                {mode === 'in' ? 'Create an account' : 'Sign in'}
              </button>
            </p>
          </>
        )}
        <p className="err" role="alert">{err}</p>
      </section>
      <p className="hint login-links">
        <a href="/guides">Guides</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms of Service</a>
      </p>
    </>
  );
}
