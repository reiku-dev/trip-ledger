'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useApp, useRequireUser } from '../providers';

export default function ResetPasswordPage() {
  const { sb, toast } = useApp();
  const user = useRequireUser();
  const router = useRouter();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sb) return;
    if (pw.length < 6) return setErr('Use a password with at least 6 characters.');
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) return setErr(error.message);
    toast('Password updated.');
    router.replace('/');
  }

  if (!user) return <p className="empty center">Loading…</p>;
  return (
    <section className="authbox card">
      <h2>Set a new password</h2>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label className="label" htmlFor="newPw">New password</label>
          <input type="password" id="newPw" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} />
        </div>
        <button className="btn" type="submit">Save password</button>
        <p className="err" role="alert">{err}</p>
      </form>
    </section>
  );
}
