'use client';

import { useEffect, useState } from 'react';
import { money, newId, type Comment, type LogEntry, type Trip } from '@/lib/ledger';
import { Sheet } from './ui';

type Update = (fn: (t: Trip) => void) => void;
const seenKey = (id: string) => `tl.seen.${id}`;
const VERB: Record<LogEntry['act'], string> = { add: 'added', edit: 'edited', delete: 'deleted', confirm: 'confirmed' };
const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 6e4);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)}h ago`;
  return new Date(ms).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
};

/** New activity from others since you last looked. */
export function unseen(T: Trip) {
  let seen = 0;
  try { seen = Number(localStorage.getItem(seenKey(T.id)) || 0); } catch { /* ignore */ }
  return [...T.log, ...T.comments].filter(x => x.by !== T.me && x.at > seen).length;
}

/** Bell in the trip's top bar, with a dot for new activity. */
export function ActivityButton({ T, onOpen }: { T: Trip; onOpen: () => void }) {
  const [n, setN] = useState(0);
  useEffect(() => { setN(unseen(T)); }, [T]);
  return (
    <button className="icon-btn bell" type="button" aria-label={n ? `Activity, ${n} new` : 'Activity'} onClick={onOpen}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
      {n > 0 && <span className="bell-n">{n > 9 ? '9+' : n}</span>}
    </button>
  );
}

export function ActivitySheet({ T, onClose, onOpenExpense, social }: { T: Trip; onClose: () => void; onOpenExpense: (id: string) => void; social: boolean }) {
  const [seenAt] = useState(() => { try { return Number(localStorage.getItem(seenKey(T.id)) || 0); } catch { return 0; } });
  useEffect(() => { try { localStorage.setItem(seenKey(T.id), String(Date.now())); } catch { /* ignore */ } }, [T.id]);
  const exp = new Map(T.expenses.map(e => [e.id, e]));
  type Row = { at: number; by: string; key: string; node: React.ReactNode; open?: string };
  const rows: Row[] = [
    ...T.log.map(l => ({
      at: l.at, by: l.by, key: l.id, open: l.kind === 'expense' && exp.has(l.ref) ? l.ref : undefined,
      node: l.kind === 'trip' ? <><b>{l.by}</b> updated {l.what}</>
        : <><b>{l.by}</b> {VERB[l.act]} {l.kind === 'payment' ? 'a payment' : ''} <span className="what">{l.what}</span>{l.amt ? <> · <span className="num">{money(T, l.amt, l.cur)}</span></> : null}</>,
    })),
    ...T.comments.map(c => ({
      at: c.at, by: c.by, key: c.id, open: exp.has(c.exp) ? c.exp : undefined,
      node: <><b>{c.by}</b> commented on <span className="what">{exp.get(c.exp)?.desc ?? 'an expense'}</span><q>{c.text}</q></>,
    })),
  ].sort((a, b) => b.at - a.at).slice(0, 150);
  return (
    <Sheet title="Activity" onClose={onClose}>
      {!social && <p className="hint">Run <b>0008_comments.sql</b> in Supabase so activity and comments are shared with everyone on the trip.</p>}
      {rows.length ? (
        <ul className="feed">
          {rows.map(r => (
            <li key={r.key} className={r.by !== T.me && r.at > seenAt ? 'new' : ''}>
              <span className="ini" aria-hidden="true">{(r.by || '?').slice(0, 1).toUpperCase()}</span>
              {r.open
                ? <button type="button" className="fbody" onClick={() => { onClose(); onOpenExpense(r.open!); }}><span>{r.node}</span><small>{ago(r.at)}</small></button>
                : <span className="fbody"><span>{r.node}</span><small>{ago(r.at)}</small></span>}
            </li>
          ))}
        </ul>
      ) : <p className="hint">Nothing yet. When anyone adds, edits or pays, it shows up here.</p>}
    </Sheet>
  );
}

/** Comment thread at the bottom of an expense. */
export function Comments({ T, expId, update }: { T: Trip; expId: string; update: Update }) {
  const [text, setText] = useState('');
  const list = T.comments.filter(c => c.exp === expId);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    const c: Comment = { id: newId(), exp: expId, by: T.me || 'Me', text: t.slice(0, 1000), at: Date.now() };
    update(x => { x.comments.push(c); });
    setText('');
  };
  return (
    <div className="field comments"><span className="label">Comments{list.length ? ` (${list.length})` : ''}</span>
      {list.map(c => (
        <div key={c.id} className={`cmt${c.by === T.me ? ' me' : ''}`}>
          <span className="cmt-h"><b>{c.by}</b><small>{ago(c.at)}</small>
            {c.by === T.me && <button type="button" className="link" aria-label="Delete comment" onClick={() => update(x => { x.comments = x.comments.filter(y => y.id !== c.id); })}>Delete</button>}</span>
          <span className="cmt-t">{c.text}</span>
        </div>
      ))}
      <div className="row cmt-new">
        <input type="text" placeholder="Add a comment, e.g. “I only had the rice”" aria-label="Add a comment" value={text} maxLength={1000}
          onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); send(); } }} />
        <button type="button" className="btn soft sm" disabled={!text.trim()} onClick={send}>Send</button>
      </div>
    </div>
  );
}
