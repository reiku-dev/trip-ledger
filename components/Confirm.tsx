'use client';

import { useState } from 'react';
import { useApp } from '@/app/providers';
import { alt, money, type Payment, type Trip } from '@/lib/ledger';
import { useSignedUrl } from '@/lib/media';
import { PhotoViewer } from './TripExtras';
import { ping } from '@/lib/push';

type Update = (fn: (t: Trip) => void) => void;

function Row({ T, p, update }: { T: Trip; p: Payment; update: Update }) {
  const { sb, store, toast } = useApp();
  const proof = useSignedUrl(sb, p.proof);
  const [view, setView] = useState(false);
  const mine = p.to === T.me;
  const date = p.at ? new Date(p.at).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  return (
    <div className={`confirm${mine ? ' mine' : ''}`}>
      <div className="cf-top">
        {p.proof && (proof
          ? <button type="button" className="thumb" onClick={() => setView(true)} aria-label="View proof of payment"><img src={proof} alt="Proof of payment" /></button>
          : <span className="thumb" />)}
        <div className="cf-body">
          <span>{mine ? <><b>{p.from}</b> says they paid you</> : <><b>{p.from}</b> → <b>{p.to}</b></>}</span>
          <b className="num cf-amt">{money(T, p.amt, p.cur)}</b>
          <small>{[alt(T, p.amt, p.cur), p.ref && `Ref ${p.ref}`, date].filter(Boolean).join(' · ')}</small>
        </div>
      </div>
      {mine ? (
        <div className="cf-acts">
          <button type="button" className="btn ghost sm" onClick={() => {
            update(t => { t.payments = t.payments.filter(x => x.id !== p.id); });
            toast(`Marked as not received. ${p.from} still owes you.`);
          }}>Not received</button>
          <button type="button" className="btn sm" onClick={() => {
            update(t => { const x = t.payments.find(y => y.id === p.id); if (x) x.pending = false; });
            void ping(sb, store ? () => store.flushNow() : undefined, { event: 'payment-confirmed', tripId: T.id, itemId: p.id });
            toast(`Confirmed. ${p.from}’s payment now counts.`);
          }}>✓ Received</button>
        </div>
      ) : (
        <div className="cf-acts wait">
          <span>⏳ Waiting for {p.to} to confirm</span>
          {p.from === T.me && <button type="button" className="link" onClick={() => update(t => { t.payments = t.payments.filter(x => x.id !== p.id); })}>Cancel</button>}
        </div>
      )}
      {view && proof && <PhotoViewer url={proof} onClose={() => setView(false)} />}
    </div>
  );
}

/** Payments sent but not yet confirmed by the person who was paid. */
export function ConfirmCard({ T, list, update }: { T: Trip; list: Payment[]; update: Update }) {
  const mine = list.filter(p => p.to === T.me), others = list.filter(p => p.to !== T.me);
  return (
    <section className="card">
      <h2>{mine.length ? 'Confirm payments' : 'Waiting for confirmation'}</h2>
      <p className="hint">{mine.length ? 'Check your bank or e-wallet first. A payment only counts once you confirm it.' : 'These count once the person paid confirms they got the money.'}</p>
      <div className="stack" style={{ gap: 10 }}>
        {[...mine, ...others].map(p => <Row key={p.id} T={T} p={p} update={update} />)}
      </div>
    </section>
  );
}
