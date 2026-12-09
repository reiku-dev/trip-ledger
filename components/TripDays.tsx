'use client';

import { useEffect, useRef, useState } from 'react';
import { dailySpend, dailySpending, money, newId, nights, stayOn, todayYmd, type DayNote, type PlanItem, type SavedPlace, type Stay, type Trip } from '@/lib/ledger';
import { useApp } from '@/app/providers';
import { compressImage, mediaPath, uploadImage, useSignedUrl } from '@/lib/media';
import { categoryOf } from '@/lib/categories';
import { Sheet } from './ui';
import { FlightRow, sortFlights } from './Flights';
import { tripWeather, wxIcon, type DayWx } from '@/lib/weather';

export const MOODS: [string, string][] = [['😍', 'Amazing'], ['😄', 'Great'], ['🙂', 'Good'], ['😐', 'Okay'], ['😩', 'Tiring'], ['🤒', 'Rough']];
const dayLabel = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
const fmtTime = (t: string) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };

type Update = (fn: (t: Trip) => void) => void;

/** Day-by-day view: what each day cost, the plan for it, and a short journal entry. */
export function DaysTab({ T, update, onSettings }: { T: Trip; update: Update; onSettings: () => void }) {
  const V = T.view;
  const { days, by, other } = dailySpend(T);
  const [plan, setPlan] = useState<{ day: string; item?: PlanItem } | null>(null);
  const [note, setNote] = useState('');
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const [wx, setWx] = useState<Record<string, DayWx>>({});
  const wxKey = days.join() + '|' + T.places.slice(0, 3).join() + T.provinces[0] + T.countryCode;
  useEffect(() => {
    let ok = true;
    tripWeather(T, days).then(w => { if (ok) setWx(w); }).catch(() => {});
    return () => { ok = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wxKey]);
  const today = todayYmd();

  useEffect(() => {
    if (days.includes(today)) refs.current[today]?.scrollIntoView({ block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!days.length) return (
    <>
      <section className="card">
        <h2>Plan your days</h2>
        <p className="hint">Set the trip dates to plan each day, write a short journal, and see what each day cost.</p>
        <button type="button" className="btn soft" onClick={onSettings}>Set trip dates</button>
      </section>
      <StaysCard T={T} update={update} days={days} />
      <SavedPlacesCard T={T} update={update} days={days} />
      <NotesCard T={T} update={update} />
    </>
  );

  const trend = dailySpending(T, today);
  const cats = new Map(trend.days.map(x => [x.day, x.cats]));
  const max = Math.max(1, trend.avg, ...days.map(d => by[d]));
  const top = days.reduce((a, d) => (by[d] > by[a] ? d : a), days[0]);
  const go = (d: string) => refs.current[d]?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <>
      <section className="card">
        <div className="between"><h2>Spending by day</h2><span className="hint">tap a day</span></div>
        <div className="daychart" role="list" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(22px, 1fr))` }}>
          {trend.avg > 0 && <span className="avgline" style={{ bottom: `calc(20px + ${(trend.avg / max).toFixed(4)} * (100% - 20px))` }} aria-hidden="true" />}
          {days.map((d, i) => (
            <button type="button" role="listitem" key={d} className={`${d === top && by[d] ? 'top' : ''} ${d === today ? 'today' : ''}`} onClick={() => go(d)}
              aria-label={`Day ${i + 1}, ${dayLabel(d)}: ${money(T, by[d] / 100, V)}`}>
              <span className="bar"><i style={{ height: `${by[d] ? Math.max(6, (by[d] / max) * 100) : 0}%` }}>
                {Object.entries(cats.get(d) ?? {}).sort((a, b) => b[1] - a[1]).map(([c, v]) => <b key={c} style={{ flexGrow: v, background: categoryOf(c).color }} />)}
              </i></span>
              <span className="d">{i + 1}</span>
            </button>
          ))}
        </div>
        {by[top] > 0 && <p className="hint">Biggest day: <b>Day {days.indexOf(top) + 1}</b> ({dayLabel(top)}), {money(T, by[top] / 100, V)}. Daily average so far (dashed line): {money(T, trend.avg / 100, V)}.</p>}
        {days.includes(today) && trend.avg > 0 && <p className="hint">Today: {money(T, trend.todayTotal / 100, V)}, {trend.todayTotal > trend.avg ? `${Math.round((trend.todayTotal / trend.avg - 1) * 100)}% above` : trend.todayTotal < trend.avg ? `${Math.round((1 - trend.todayTotal / trend.avg) * 100)}% below` : 'right at'} your average.</p>}
        {other > 0 && <p className="hint">{money(T, other / 100, V)} is dated outside the trip. Edit an expense to change its date.</p>}
      </section>

      <StaysCard T={T} update={update} days={days} />
      <SavedPlacesCard T={T} update={update} days={days} />
      <NotesCard T={T} update={update} />

      {days.map((d, i) => {
        const stay = stayOn(T, d);
        const items = T.plan.filter(p => p.day === d).sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.title.localeCompare(b.title));
        const j: DayNote | undefined = T.journal[d];
        return (
          <section key={d} className={`card day${d === today ? ' is-today' : ''}`} ref={el => { refs.current[d] = el; }}>
            <div className="day-head">
              <div><span className="day-n">Day {i + 1}{d === today && <span className="tag">today</span>}</span><h2>{dayLabel(d)}</h2></div>
              <div className="day-r">{j?.mood && <span className="mood" title={MOODS.find(m => m[0] === j.mood)?.[1]}>{j.mood}</span>}<span className="num">{money(T, by[d] / 100, V)}</span></div>
            </div>
            {wx[d] && (() => { const [, ic, label] = wxIcon(wx[d].code); return (
              <div className="wx" title={label}><span className="wx-i" aria-hidden="true">{ic}</span><span>{label}</span><b className="num">{wx[d].hi}°</b><span className="num lo">{wx[d].lo}°</span>
                {wx[d].rain != null && wx[d].rain! >= 20 && <span className="wx-rain">💧 {wx[d].rain}%</span>}
                {d > today && <span className="wx-tag">forecast</span>}</div>
            ); })()}
            <Timeline T={T} day={d} items={items} update={update} onPlan={p => setPlan({ day: d, item: p })} />
            {j?.note && <button type="button" className="journal" onClick={() => setNote(d)}>{j.note}</button>}
            <div className="day-acts">
              <button type="button" className="btn soft sm" onClick={() => setPlan({ day: d })}>+ Plan</button>
              <button type="button" className="btn ghost sm" onClick={() => setNote(d)}>{j ? 'Edit journal' : 'Write journal'}</button>
            </div>
          </section>
        );
      })}

      {Object.keys(wx).length > 0 && <p className="credit">Weather data by <a href="https://open-meteo.com" target="_blank" rel="noopener noreferrer">Open-Meteo.com</a> (CC BY 4.0)</p>}
      {plan && <PlanSheet T={T} day={plan.day} item={plan.item} days={days} update={update} onClose={() => setPlan(null)} />}
      {note && <JournalSheet T={T} day={note} dayN={days.indexOf(note) + 1} update={update} onClose={() => setNote('')} />}
    </>
  );
}

function PlanSheet({ T, day, item, days, update, onClose }: { T: Trip; day: string; item?: PlanItem; days: string[]; update: Update; onClose: () => void }) {
  const [d, setD] = useState(item?.day ?? day);
  const [time, setTime] = useState(item?.time ?? '');
  const [title, setTitle] = useState(item?.title ?? '');
  const [place, setPlace] = useState(item?.place ?? '');
  const [onMap, setOnMap] = useState(true);
  const [ref, setRef] = useState(item?.ref ?? '');
  const [ticket, setTicket] = useState(item?.ticket ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [id] = useState(() => item?.id ?? newId());
  const { sb } = useApp();
  const ticketUrl = useSignedUrl(sb, ticket);
  async function addTicket(f: File) {
    if (!sb) return;
    setBusy(true); setErr('');
    try { setTicket(await uploadImage(sb, mediaPath.ticket(T.id, id), await compressImage(f, { maxW: 1400, maxH: 2000, quality: 0.8 }))); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  }
  function save(e: React.FormEvent) {
    e.preventDefault();
    const tt = title.trim(), pl = place.trim(), rf = ref.trim().slice(0, 60);
    if (!tt) return setErr('What’s the plan?');
    update(t => {
      const v = { day: d, time, title: tt.slice(0, 120), place: pl.slice(0, 60), ...(rf ? { ref: rf } : {}), ...(ticket ? { ticket } : {}) };
      const x = item && t.plan.find(y => y.id === item.id);
      if (x) { delete x.ref; delete x.ticket; Object.assign(x, v); }
      else t.plan.push({ id, done: false, ...v });
      if (pl && onMap && !t.places.some(p => p.toLowerCase() === pl.toLowerCase())) t.places.push(pl);
    });
    onClose();
  }
  const known = !place.trim() || T.places.some(p => p.toLowerCase() === place.trim().toLowerCase());
  return (
    <Sheet title={item ? 'Edit plan' : 'Add to plan'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="field"><label className="label" htmlFor="plTitle">What</label>
          <input id="plTitle" type="text" value={title} maxLength={120} placeholder="e.g. Ride the cable car, dinner at Raohe" autoFocus={!item} onChange={e => { setTitle(e.target.value); setErr(''); }} /></div>
        <div className="row">
          <div className="field" style={{ flex: '1 1 55%' }}><label className="label" htmlFor="plDay">Day</label>
            <select id="plDay" value={d} onChange={e => setD(e.target.value)}>{days.map((x, i) => <option key={x} value={x}>Day {i + 1} · {dayLabel(x)}</option>)}</select></div>
          <div className="field" style={{ flex: '1 1 45%' }}><label className="label" htmlFor="plTime">Time (optional)</label>
            <input id="plTime" type="time" value={time} onChange={e => setTime(e.target.value)} /></div>
        </div>
        <div className="field"><label className="label" htmlFor="plPlace">Place (optional)</label>
          <input id="plPlace" type="text" list="plPlaces" value={place} maxLength={60} placeholder="e.g. Jiufen" onChange={e => setPlace(e.target.value)} />
          <datalist id="plPlaces">{T.places.map(p => <option key={p} value={p} />)}</datalist></div>
        {!known && <label className="checkline"><input type="checkbox" checked={onMap} onChange={e => setOnMap(e.target.checked)} /> Add “{place.trim()}” to the trip map</label>}
        <div className="field"><label className="label" htmlFor="plRef">Booking reference (optional)</label>
          <input id="plRef" type="text" value={ref} maxLength={60} placeholder="e.g. Klook 8H2K1, tour voucher" autoCapitalize="characters" onChange={e => setRef(e.target.value)} /></div>
        <div className="field"><span className="label">Ticket (optional)</span>
          {ticket ? (
            <div className="row" style={{ alignItems: 'center', gap: 10 }}>
              {ticketUrl ? <a href={ticketUrl} target="_blank" rel="noopener noreferrer"><img src={ticketUrl} alt="Ticket" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }} /></a> : <span className="hint">Ticket photo</span>}
              <button type="button" className="link" onClick={() => setTicket('')}>Remove</button>
            </div>
          ) : (
            <label className="btn ghost sm" style={{ alignSelf: 'flex-start' }}>{busy ? 'Uploading…' : 'Add a photo or screenshot'}
              <input type="file" accept="image/*" hidden disabled={busy} onChange={e => { const f = e.target.files?.[0]; if (f) void addTicket(f); e.target.value = ''; }} /></label>
          )}</div>
        <p className="err" role="alert">{err}</p>
        <button className="btn block" type="submit" disabled={busy}>{item ? 'Save' : 'Add to plan'}</button>
        {item && <button type="button" className="btn ghost block danger" onClick={() => { update(t => { t.plan = t.plan.filter(x => x.id !== item.id); }); onClose(); }}>Remove from plan</button>}
      </form>
    </Sheet>
  );
}

function JournalSheet({ T, day, dayN, update, onClose }: { T: Trip; day: string; dayN: number; update: Update; onClose: () => void }) {
  const cur = T.journal[day];
  const [mood, setMood] = useState(cur?.mood ?? '');
  const [text, setText] = useState(cur?.note ?? '');
  function save(e: React.FormEvent) {
    e.preventDefault();
    update(t => {
      const n = text.trim().slice(0, 2000);
      if (!n && !mood) delete t.journal[day]; else t.journal[day] = { note: n, mood };
    });
    onClose();
  }
  return (
    <Sheet title={`Day ${dayN} · ${dayLabel(day)}`} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="field"><span className="label">How was the day?</span>
          <div className="moods" role="radiogroup" aria-label="Mood">
            {MOODS.map(([e, l]) => (
              <button key={e} type="button" role="radio" aria-checked={mood === e} onClick={() => setMood(mood === e ? '' : e)}><span>{e}</span><small>{l}</small></button>
            ))}
          </div>
        </div>
        <div className="field"><label className="label" htmlFor="jNote">Journal</label>
          <textarea id="jNote" rows={6} maxLength={2000} value={text} placeholder="Best food, funniest moment, where you got lost…" onChange={e => setText(e.target.value)} /></div>
        <p className="hint">Everyone on this trip can read the journal.</p>
        <button className="btn block" type="submit">Save</button>
      </form>
    </Sheet>
  );
}

const mapsUrl = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

/** Hotels and other places the group stays, with booking details. */
function StaysCard({ T, update, days }: { T: Trip; update: Update; days: string[] }) {
  const [edit, setEdit] = useState<Stay | 'new' | null>(null);
  const range = (s: Stay) => [s.checkIn && dayLabel(s.checkIn), s.checkOut && dayLabel(s.checkOut)].filter(Boolean).join(' → ');
  return (
    <section className="card">
      <div className="between"><h2>Stays</h2><button type="button" className="btn soft sm" onClick={() => setEdit('new')}>+ Add stay</button></div>
      {T.stays.length ? (
        <div className="list">
          {T.stays.map(s => (
            <button type="button" className="item" key={s.id} onClick={() => setEdit(s)}
              style={{ textAlign: 'left', width: '100%', background: 'none', border: 0, font: 'inherit', color: 'inherit', cursor: 'pointer' }}>
              <span className="lead" aria-hidden="true">🏨</span>
              <span className="t">{s.name}</span>
              <span className="s">{[range(s), nights(s) ? `${nights(s)} night${nights(s) === 1 ? '' : 's'}` : '', s.ref && `Ref ${s.ref}`].filter(Boolean).join(' · ')}</span>
              {s.exp && T.expenses.find(e => e.id === s.exp) && <span className="v">{money(T, T.expenses.find(e => e.id === s.exp)!.amt, T.expenses.find(e => e.id === s.exp)!.cur)}</span>}
            </button>
          ))}
        </div>
      ) : <p className="hint">Add your hotel or Airbnb: dates, address and booking number, so everyone has them on the trip.</p>}
      {edit && <StaySheet T={T} stay={edit === 'new' ? undefined : edit} days={days} update={update} onClose={() => setEdit(null)} />}
    </section>
  );
}

function StaySheet({ T, stay, days, update, onClose }: { T: Trip; stay?: Stay; days: string[]; update: Update; onClose: () => void }) {
  const [name, setName] = useState(stay?.name ?? '');
  const [address, setAddress] = useState(stay?.address ?? '');
  const [checkIn, setIn] = useState(stay?.checkIn ?? days[0] ?? '');
  const [checkOut, setOut] = useState(stay?.checkOut ?? days[days.length - 1] ?? '');
  const [ref, setRef] = useState(stay?.ref ?? '');
  const [note, setNote] = useState(stay?.note ?? '');
  const [exp, setExp] = useState(stay?.exp ?? '');
  const [err, setErr] = useState('');
  const lodging = T.expenses.filter(e => e.category === 'lodging' || e.id === exp);
  function save(e: React.FormEvent) {
    e.preventDefault();
    const n = name.trim();
    if (!n) return setErr('Name the place (e.g. the hotel).');
    if (checkIn && checkOut && checkOut < checkIn) return setErr('Check-out is before check-in.');
    const v: Stay = { id: stay?.id ?? newId(), name: n.slice(0, 100), address: address.trim().slice(0, 200), checkIn, checkOut, ref: ref.trim().slice(0, 60), note: note.trim().slice(0, 300), exp };
    update(t => {
      const i = t.stays.findIndex(x => x.id === v.id);
      if (i >= 0) t.stays[i] = v; else t.stays.push(v);
      t.stays.sort((a, b) => (a.checkIn || '9').localeCompare(b.checkIn || '9'));
    });
    onClose();
  }
  return (
    <Sheet title={stay ? 'Edit stay' : 'Add a stay'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="field"><label className="label" htmlFor="stName">Where</label>
          <input id="stName" type="text" value={name} maxLength={100} placeholder="e.g. Hotel Gracery Shinjuku" autoFocus={!stay} onChange={e => { setName(e.target.value); setErr(''); }} /></div>
        <div className="row">
          <div className="field"><label className="label" htmlFor="stIn">Check in</label><input id="stIn" type="date" value={checkIn} onChange={e => { setIn(e.target.value); if (!checkOut || checkOut < e.target.value) setOut(e.target.value); }} /></div>
          <div className="field"><label className="label" htmlFor="stOut">Check out</label><input id="stOut" type="date" value={checkOut} min={checkIn || undefined} onChange={e => setOut(e.target.value)} /></div>
        </div>
        <div className="field"><label className="label" htmlFor="stAddr">Address (optional)</label>
          <input id="stAddr" type="text" value={address} maxLength={200} onChange={e => setAddress(e.target.value)} />
          {(address.trim() || name.trim()) && <a className="link" href={mapsUrl(address.trim() || name.trim())} target="_blank" rel="noopener noreferrer">Open in Google Maps</a>}</div>
        <div className="field"><label className="label" htmlFor="stRef">Booking reference (optional)</label>
          <input id="stRef" type="text" value={ref} maxLength={60} autoCapitalize="characters" placeholder="e.g. Agoda 123456789" onChange={e => setRef(e.target.value)} /></div>
        {lodging.length > 0 && (
          <div className="field"><label className="label" htmlFor="stExp">Paid with (optional)</label>
            <select id="stExp" value={exp} onChange={e => setExp(e.target.value)}>
              <option value="">Not linked</option>
              {lodging.map(e => <option key={e.id} value={e.id}>{e.desc} · {money(T, e.amt, e.cur)}</option>)}
            </select></div>
        )}
        <div className="field"><label className="label" htmlFor="stNote">Note (optional)</label>
          <textarea id="stNote" rows={2} value={note} maxLength={300} placeholder="e.g. Check-in from 3 PM, front desk on the 2nd floor" onChange={e => setNote(e.target.value)} /></div>
        <p className="hint">Everyone on the trip can see these details.</p>
        <p className="err" role="alert">{err}</p>
        <button className="btn block" type="submit">{stay ? 'Save' : 'Add stay'}</button>
        {stay && <button type="button" className="btn ghost block danger" onClick={() => { update(t => { t.stays = t.stays.filter(x => x.id !== stay.id); }); onClose(); }}>Remove stay</button>}
      </form>
    </Sheet>
  );
}

const dirUrl = (q: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
type Node = { key: string; sort: string; time: string; icon: string; kind: 'flight' | 'stay' | 'plan'; body: React.ReactNode; done?: boolean };

/** One day as a timeline: flights, hotel check-out and check-in, and plans in time order. */
function Timeline({ T, day, items, update, onPlan }: { T: Trip; day: string; items: PlanItem[]; update: Update; onPlan: (p: PlanItem) => void }) {
  const nodes: Node[] = [];
  const staying = stayOn(T, day);
  for (const s of T.stays.filter(x => x.checkOut === day && x.checkIn !== day)) nodes.push({ key: 'o' + s.id, sort: '10:00~', time: '', icon: '🧳', kind: 'stay',
    body: <><b>Check out · {s.name}</b>{s.ref && <small>Booking {s.ref}</small>}</> });
  for (const f of sortFlights(T.flights.filter(x => x.date === day))) nodes.push({ key: 'f' + f.id, sort: f.dep || '00:00~', time: f.dep, icon: '✈', kind: 'flight',
    body: <><FlightRow T={T} f={f} compact />{f.ref && <small>Booking {f.ref}</small>}</> });
  for (const s of T.stays.filter(x => x.checkIn === day)) nodes.push({ key: 'i' + s.id, sort: '15:00~', time: '', icon: '🏨', kind: 'stay',
    body: <><b>Check in · {s.name}</b>
      <small>{[s.address, s.ref && `Booking ${s.ref}`, nights(s) && `${nights(s)} night${nights(s) === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</small>
      {(s.address || s.name) && <a className="link" href={dirUrl(s.address || s.name)} target="_blank" rel="noopener noreferrer">Directions</a>}</> });
  for (const p of items) nodes.push({ key: 'p' + p.id, sort: p.time || '23:59~' + p.title, time: p.time, icon: p.done ? '✓' : '•', kind: 'plan', done: p.done,
    body: <>
      <button type="button" className="tl-title" onClick={() => onPlan(p)}>{p.title}</button>
      {(p.place || p.ref || p.ticket) && <small>{[p.place && `📍 ${p.place}`, (p.ref || p.ticket) && `🎟 ${p.ref || 'Ticket'}`].filter(Boolean).join(' · ')}</small>}
      {p.place && <a className="link" href={dirUrl(p.place)} target="_blank" rel="noopener noreferrer">Directions</a>}
    </> });
  nodes.sort((a, b) => a.sort.localeCompare(b.sort));
  if (!nodes.length && !staying) return null;
  return (
    <>
      {staying && staying.checkIn !== day && <p className="stay-line">🏨 Staying at <b>{staying.name}</b>{staying.ref && <span className="hint"> · {staying.ref}</span>}</p>}
      {nodes.length > 0 && (
        <ol className="timeline">
          {nodes.map(n => (
            <li key={n.key} className={`tl-${n.kind}${n.done ? ' done' : ''}`}>
              <span className="tl-time">{n.time ? fmtTime(n.time) : ''}</span>
              {n.kind === 'plan' ? (
                <input type="checkbox" className="tl-dot" checked={!!n.done} aria-label={`Done: ${items.find(p => 'p' + p.id === n.key)?.title}`}
                  onChange={() => update(t => { const x = t.plan.find(y => 'p' + y.id === n.key); if (x) x.done = !x.done; })} />
              ) : <span className="tl-dot" aria-hidden="true">{n.icon}</span>}
              <div className="tl-body">{n.body}</div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

const KINDS: [SavedPlace['kind'], string, string][] = [['eat', '🍜', 'Food'], ['see', '📸', 'Sights'], ['shop', '🛍', 'Shopping'], ['other', '📍', 'Other']];

/** Places someone wants to go, shared with the group; one tap adds one to a day's plan. */
function SavedPlacesCard({ T, update, days }: { T: Trip; update: Update; days: string[] }) {
  const [edit, setEdit] = useState<SavedPlace | 'new' | null>(null);
  const [kind, setKind] = useState<'all' | SavedPlace['kind']>('all');
  const [planFor, setPlanFor] = useState<SavedPlace | null>(null);
  const shown = T.saved.filter(x => kind === 'all' || x.kind === kind);
  return (
    <section className="card">
      <div className="between"><h2>Saved places</h2><button type="button" className="btn soft sm" onClick={() => setEdit('new')}>+ Save a place</button></div>
      {T.saved.length > 1 && (
        <div className="rchips" role="group" aria-label="Filter">
          {[['all', '', 'All'] as const, ...KINDS].filter(([k]) => k === 'all' || T.saved.some(x => x.kind === k)).map(([k, ic, l]) => (
            <button key={k} type="button" className={`chip${kind === k ? ' on' : ''}`} onClick={() => setKind(k)}>{ic} {l}</button>
          ))}
        </div>
      )}
      {shown.length ? (
        <div className="list">
          {shown.map(x => (
            <div className="item" key={x.id}>
              <span className="lead" aria-hidden="true">{KINDS.find(k => k[0] === x.kind)?.[1]}</span>
              <button type="button" className="t" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', fontWeight: 600, textAlign: 'left', color: 'inherit', cursor: 'pointer' }} onClick={() => setEdit(x)}>{x.name}</button>
              <span className="s">{[x.note, x.by && `saved by ${x.by}`].filter(Boolean).join(' · ')}</span>
              <span className="v" style={{ display: 'flex', gap: 10 }}>
                <a className="link" href={dirUrl(x.addr || x.name)} target="_blank" rel="noopener noreferrer">Directions</a>
                {days.length > 0 && <button type="button" className="link" onClick={() => setPlanFor(x)}>Plan it</button>}
              </span>
            </div>
          ))}
        </div>
      ) : <p className="hint">Save restaurants, sights and shops you want to try, so everyone can see them and add them to a day.</p>}
      {planFor && (
        <Sheet title={`Add “${planFor.name}” to…`} onClose={() => setPlanFor(null)}>
          <div className="stack" style={{ gap: 8 }}>
            {days.map((d, i) => (
              <button key={d} type="button" className="btn ghost block" onClick={() => {
                update(t => { t.plan.push({ id: newId(), day: d, time: '', title: planFor.name.slice(0, 120), place: (planFor.addr || planFor.name).slice(0, 60), done: false }); });
                setPlanFor(null);
              }}>Day {i + 1} · {dayLabel(d)}</button>
            ))}
          </div>
        </Sheet>
      )}
      {edit && <SavedSheet T={T} place={edit === 'new' ? undefined : edit} update={update} onClose={() => setEdit(null)} />}
    </section>
  );
}

function SavedSheet({ T, place, update, onClose }: { T: Trip; place?: SavedPlace; update: Update; onClose: () => void }) {
  const [name, setName] = useState(place?.name ?? '');
  const [kind, setKind] = useState<SavedPlace['kind']>(place?.kind ?? 'eat');
  const [note, setNote] = useState(place?.note ?? '');
  const [addr, setAddr] = useState(place?.addr ?? '');
  const [err, setErr] = useState('');
  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr('Name the place.');
    const v: SavedPlace = { id: place?.id ?? newId(), name: name.trim().slice(0, 100), kind, note: note.trim().slice(0, 300), addr: addr.trim().slice(0, 200), by: place?.by ?? T.me };
    update(t => { const i = t.saved.findIndex(x => x.id === v.id); if (i >= 0) t.saved[i] = v; else t.saved.push(v); });
    onClose();
  }
  return (
    <Sheet title={place ? 'Edit place' : 'Save a place'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="field"><label className="label" htmlFor="svName">Name</label>
          <input id="svName" type="text" value={name} maxLength={100} placeholder="e.g. Ichiran Shibuya" autoFocus={!place} onChange={e => { setName(e.target.value); setErr(''); }} /></div>
        <div className="seg" role="radiogroup" aria-label="Kind">
          {KINDS.map(([k, ic, l]) => <label key={k}><input type="radio" name="svKind" checked={kind === k} onChange={() => setKind(k)} />{ic} {l}</label>)}
        </div>
        <div className="field"><label className="label" htmlFor="svAddr">Address or area (optional)</label>
          <input id="svAddr" type="text" value={addr} maxLength={200} onChange={e => setAddr(e.target.value)} /></div>
        <div className="field"><label className="label" htmlFor="svNote">Note (optional)</label>
          <input id="svNote" type="text" value={note} maxLength={300} placeholder="e.g. Try the tonkotsu, open till 2 AM" onChange={e => setNote(e.target.value)} /></div>
        <p className="err" role="alert">{err}</p>
        <button className="btn block" type="submit">{place ? 'Save' : 'Save place'}</button>
        {place && <button type="button" className="btn ghost block danger" onClick={() => { update(t => { t.saved = t.saved.filter(x => x.id !== place.id); }); onClose(); }}>Remove</button>}
      </form>
    </Sheet>
  );
}

/** Shared notes for the whole trip: packing reminders, Wi-Fi passwords, meeting points. */
function NotesCard({ T, update }: { T: Trip; update: Update }) {
  const [text, setText] = useState(T.notes);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setText(T.notes); }, [T.notes, editing]);
  const save = () => { setEditing(false); if (text !== T.notes) update(t => { t.notes = text.slice(0, 5000); }); };
  return (
    <section className="card">
      <div className="between"><h2>Trip notes</h2>{T.notes && !editing && <button type="button" className="btn soft sm" onClick={() => setEditing(true)}>Edit</button>}</div>
      {editing || !T.notes ? (
        <>
          <label className="sr-only" htmlFor="tNotes">Trip notes</label>
          <textarea id="tNotes" rows={editing ? 6 : 2} maxLength={5000} value={text} placeholder="Shared with everyone on the trip: meeting points, Wi-Fi, what to bring…"
            onFocus={() => setEditing(true)} onChange={e => setText(e.target.value)} />
          {editing && <div className="row" style={{ gap: 8 }}><button type="button" className="btn sm" onClick={save}>Save notes</button>
            <button type="button" className="btn ghost sm" onClick={() => { setText(T.notes); setEditing(false); }}>Cancel</button></div>}
        </>
      ) : <p className="notes-text">{T.notes}</p>}
    </section>
  );
}
