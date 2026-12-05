'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { COUNTRIES, POPULAR, PH_PROVINCES, PH_REGIONS, flag, countryByCode } from '@/lib/countries';

/* ---------- icons (simple strokes, 24px grid) ---------- */
const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
export const Icon = {
  trips: () => <svg viewBox="0 0 24 24" {...P}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>,
  map: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg>,
  user: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>,
  chart: () => <svg viewBox="0 0 24 24" {...P}><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></svg>,
  spark: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" /></svg>,
  plane: () => <svg viewBox="0 0 24 24" {...P}><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z" /></svg>,
  plus: () => <svg viewBox="0 0 24 24" {...P}><path d="M12 5v14M5 12h14" /></svg>,
  back: () => <svg viewBox="0 0 24 24" {...P}><path d="M15 18l-6-6 6-6" /></svg>,
  gear: () => <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>,
  close: () => <svg viewBox="0 0 24 24" {...P}><path d="M18 6L6 18M6 6l12 12" /></svg>,
  chev: () => <svg viewBox="0 0 24 24" {...P} width="18" height="18"><path d="M6 9l6 6 6-6" /></svg>,
  food: () => <svg viewBox="0 0 24 24" {...P}><path d="M4 3v8a3 3 0 0 0 6 0V3M7 3v18M17 3c-2 0-3 2-3 6s1 5 3 5v7" /></svg>,
  transport: () => <svg viewBox="0 0 24 24" {...P}><rect x="4" y="3" width="16" height="14" rx="3" /><path d="M4 11h16M8 21l1-4M16 21l-1-4" /><circle cx="8" cy="14" r=".5" /><circle cx="16" cy="14" r=".5" /></svg>,
  lodging: () => <svg viewBox="0 0 24 24" {...P}><path d="M3 20V8M3 14h18v6M21 14v-2a3 3 0 0 0-3-3h-7v5" /><circle cx="7" cy="11" r="2" /></svg>,
  activities: () => <svg viewBox="0 0 24 24" {...P}><path d="M3 9a2 2 0 0 0 0 6v3h18v-3a2 2 0 0 0 0-6V6H3z" /><path d="M14 6v12" strokeDasharray="2 2" /></svg>,
  shopping: () => <svg viewBox="0 0 24 24" {...P}><path d="M5 8h14l-1 13H6z" /><path d="M9 8a3 3 0 0 1 6 0" /></svg>,
  other: () => <svg viewBox="0 0 24 24" {...P}><circle cx="6" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="18" cy="12" r="1" /></svg>,
  passport: () => <svg viewBox="0 0 24 24" {...P}><rect x="5" y="3" width="14" height="18" rx="2" /><circle cx="12" cy="10" r="3" /><path d="M9 17h6" /></svg>,
};

export function CatIcon({ id, color }: { id: string; color: string }) {
  const I = (Icon as Record<string, () => React.ReactElement>)[id] ?? Icon.other;
  return <span className="cat-ico" style={{ background: color }} aria-hidden="true"><I /></span>;
}

/* ---------- bottom sheet ---------- */
export function Sheet({ title, onClose, children, tall }: { title: string; onClose: () => void; children: React.ReactNode; tall?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Runs once when the sheet opens. (It used to re-run on every re-render, which pulled focus
  // out of the text box being typed in.)
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', onKey);
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus({ preventScroll: true });
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, []);
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className={`sheet${tall ? ' tall' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <div className="grab" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" type="button" aria-label="Close" onClick={onClose}><Icon.close /></button>
        </div>
        {children}
      </div>
    </>
  );
}

/* ---------- country picker ---------- */
export function CountryButton({ code, onClick, placeholder = 'Choose a country' }: { code: string; onClick: () => void; placeholder?: string }) {
  const c = code ? countryByCode(code) : undefined;
  return (
    <button type="button" className="select-btn" onClick={onClick}>
      {c ? <><span className="fl">{flag(c.code)}</span><span>{c.name}</span></> : <span className="muted">{placeholder}</span>}
      <span className="chev"><Icon.chev /></span>
    </button>
  );
}

export function CountryPicker({ value, onPick, onClose, title = 'Choose a country', multi }: {
  value: string | string[]; onPick: (code: string) => void; onClose: () => void; title?: string; multi?: boolean;
}) {
  const [q, setQ] = useState('');
  const sel = new Set(Array.isArray(value) ? value : [value]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t) return COUNTRIES.filter(c => c.name.toLowerCase().includes(t) || c.code.toLowerCase() === t || c.cur.toLowerCase() === t);
    const pop = POPULAR.map(p => COUNTRIES.find(c => c.code === p)!).filter(Boolean);
    return [...pop, ...COUNTRIES.filter(c => !POPULAR.includes(c.code))];
  }, [q]);
  return (
    <Sheet title={title} onClose={onClose} tall>
      <input type="search" placeholder="Search countries" value={q} onChange={e => setQ(e.target.value)} autoFocus aria-label="Search countries" />
      <div className="picker-list" role="listbox" aria-multiselectable={multi}>
        {list.map((c, i) => (
          <button key={c.code} type="button" role="option" aria-selected={sel.has(c.code)} onClick={() => onPick(c.code)}
            style={!q && i === POPULAR.length ? { borderTop: '6px solid var(--line)' } : undefined}>
            <span className="fl">{flag(c.code)}</span>
            <span>{c.name}{c.code === 'PH' ? ' (local trip)' : ''}</span>
            <span className="cc">{multi ? (sel.has(c.code) ? '✓' : '') : c.cur}</span>
          </button>
        ))}
        {!list.length && <p className="empty" style={{ padding: 12 }}>No country matches “{q}”.</p>}
      </div>
      {multi && <button className="btn block" type="button" onClick={onClose}>Done</button>}
    </Sheet>
  );
}

/* ---------- PH province picker ---------- */
export function ProvincePicker({ value, onToggle, onClose }: { value: string[]; onToggle: (code: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const sel = new Set(value);
  const groups = useMemo(() => {
    const t = q.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const plain = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const hits = PH_PROVINCES.filter(p => !t || plain(p.name).includes(t) || plain(p.region).includes(t) || p.alias.includes(t));
    const order = [...PH_REGIONS, ...new Set(PH_PROVINCES.map(p => p.region))];
    return [...new Set(order)].map(r => ({ r, items: hits.filter(p => p.region === r) })).filter(g => g.items.length);
  }, [q]);
  const found = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <Sheet title="Where in the Philippines?" onClose={onClose} tall>
      <input type="search" placeholder="Search province, region or place (e.g. Boracay)" value={q} onChange={e => setQ(e.target.value)} aria-label="Search provinces" />
      <div className="picker-list" role="listbox" aria-multiselectable="true">
        {groups.map(g => (
          <div key={g.r} role="group" aria-label={g.r}>
            <div className="picker-group">{g.r}</div>
            {g.items.map(p => {
              const t = q.trim().toLowerCase();
              const why = t && p.alias.includes(t) && !p.name.toLowerCase().includes(t) ? p.alias.split(' ').filter(w => w.includes(t)).slice(0, 2).join(', ') : '';
              return (
                <button key={p.code} type="button" role="option" aria-selected={sel.has(p.code)} onClick={() => onToggle(p.code)}>
                  <span>{p.name}{why && <><br /><span className="hint">Includes {why.replace(/\b\w/g, c => c.toUpperCase())}</span></>}</span>
                  <span className="cc">{sel.has(p.code) ? '✓' : ''}</span>
                </button>
              );
            })}
          </div>
        ))}
        {!found && <p className="empty" style={{ padding: 12 }}>Nothing matches “{q}”.</p>}
      </div>
      <button className="btn block" type="button" onClick={onClose}>Done · {value.length} selected</button>
    </Sheet>
  );
}
