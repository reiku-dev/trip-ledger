'use client';

import { useState } from 'react';
import { newId, todayYmd, ymdToMs, type Flight, type Trip } from '@/lib/ledger';
import { AIRLINES, AIRPORTS, airlineBy, airportName, flightCode } from '@/lib/flights';
import { useApp } from '@/app/providers';
import { Sheet } from './ui';

type Update = (fn: (t: Trip) => void) => void;

export const fmtTime = (t: string) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const fmtDay = (d: string) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' }) : '');
export const sortFlights = (fs: Flight[]) => [...fs].sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || (a.dep || '99').localeCompare(b.dep || '99'));
const place = (code: string) => (code.length === 3 ? code.toUpperCase() : code);

export function AirlineBadge({ f, size = 40 }: { f: Pick<Flight, 'airline'>; size?: number }) {
  const a = airlineBy(f.airline);
  const label = a ? a.code : (f.airline || '✈').slice(0, 2).toUpperCase();
  return <span className="al-badge" style={{ width: size, height: size, background: a?.bg ?? 'var(--pine)', color: a?.fg ?? '#fff', fontSize: size * 0.34 }} aria-hidden="true">{label}</span>;
}

/** When the flight leaves, as a short phrase ("in 3 days", "tomorrow", "today"). */
export function departsIn(f: Flight) {
  if (!f.date) return '';
  const d = Math.round((ymdToMs(f.date) - ymdToMs(todayYmd())) / 864e5);
  if (d < 0) return '';
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  return `in ${d} days`;
}

/** One flight, as a boarding-pass style row. */
export function FlightRow({ T, f, onOpen, compact }: { T: Trip; f: Flight; onOpen?: () => void; compact?: boolean }) {
  const { toast } = useApp();
  const a = airlineBy(f.airline);
  const code = flightCode(a?.code ?? '', f.number);
  const soon = departsIn(f);
  const Wrap = onOpen ? 'button' : 'div';
  return (
    <div className={`flight${compact ? ' compact' : ''}`}>
      <Wrap type={onOpen ? 'button' : undefined} className="fl-main" onClick={onOpen}>
        <AirlineBadge f={f} size={compact ? 32 : 40} />
        <span className="fl-body">
          <span className="fl-top"><b>{code || 'Flight'}</b><span className="fl-al">{a?.name ?? f.airline}</span>{soon && !compact && <span className="tag">{soon}</span>}</span>
          <span className="fl-route">
            <span><b>{place(f.from) || '—'}</b>{f.dep && <small>{fmtTime(f.dep)}</small>}</span>
            <span className="fl-line" aria-hidden="true"><i>✈</i></span>
            <span className="r"><b>{place(f.to) || '—'}</b>{f.arr && <small>{fmtTime(f.arr)}{f.nextDay ? ' +1' : ''}</small>}</span>
          </span>
          {!compact && <span className="fl-meta">
            {f.date && <span>{fmtDay(f.date)}</span>}
            {f.terminal && <span>Terminal {f.terminal.replace(/^t(erminal)?\s*/i, '')}</span>}
            {f.gate && <span>Gate {f.gate}</span>}
            {f.who.length > 0 && f.who.length < T.members.length && <span>{f.who.join(', ')}</span>}
          </span>}
        </span>
      </Wrap>
      {!compact && (f.ref || code) && (
        <span className="fl-acts">
          {f.ref && <button type="button" className="link" onClick={() => { navigator.clipboard?.writeText(f.ref).then(() => toast('Booking reference copied.')).catch(() => {}); }}>Booking {f.ref} · copy</button>}
          {code && f.number && <a className="link" href={`https://www.google.com/search?q=${encodeURIComponent(code.replace(' ', '') + ' flight status')}`} target="_blank" rel="noreferrer">Flight status</a>}
        </span>
      )}
      {!compact && f.note && <p className="hint" style={{ margin: '6px 0 0' }}>{f.note}</p>}
    </div>
  );
}

/** Flights on the Overview. */
export function FlightsCard({ T, update, quiet }: { T: Trip; update: Update; quiet?: boolean }) {
  const [edit, setEdit] = useState<{ f?: Flight; ret?: Flight } | null>(null);
  const list = sortFlights(T.flights);
  if (quiet && !list.length) return (
    <>
      <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setEdit({})}>✈ Flying? Add your flights</button>
      {edit && <FlightSheet T={T} f={edit.f} ret={edit.ret} update={update} onClose={() => setEdit(null)} />}
    </>
  );
  const last = list[list.length - 1];
  const hasReturn = list.length >= 2;
  return (
    <section className="card">
      <div className="between"><h2>Flights</h2><button type="button" className="btn soft sm" onClick={() => setEdit({})}>+ Add flight</button></div>
      {list.length ? (
        <div className="stack" style={{ gap: 10, marginTop: 10 }}>
          {list.map(f => <FlightRow key={f.id} T={T} f={f} onOpen={() => setEdit({ f })} />)}
          {!hasReturn && last && <button type="button" className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setEdit({ ret: last })}>+ Add return flight</button>}
        </div>
      ) : <p className="hint">Add your flight number, terminal and booking reference so the whole group has them.</p>}
      {edit && <FlightSheet T={T} f={edit.f} ret={edit.ret} update={update} onClose={() => setEdit(null)} />}
    </section>
  );
}

function FlightSheet({ T, f, ret, update, onClose }: { T: Trip; f?: Flight; ret?: Flight; update: Update; onClose: () => void }) {
  const base = f ?? (ret ? { airline: ret.airline, from: ret.to, to: ret.from, date: T.endDate || '', terminal: '', who: ret.who } : null);
  const [airline, setAirline] = useState(base?.airline ?? '');
  const [other, setOther] = useState(!!base?.airline && !airlineBy(base.airline));
  const [number, setNumber] = useState(f?.number ?? '');
  const [from, setFrom] = useState(base?.from ?? (T.countryCode === 'PH' ? '' : 'MNL'));
  const [to, setTo] = useState(base?.to ?? '');
  const [date, setDate] = useState(base?.date ?? T.startDate ?? '');
  const [dep, setDep] = useState(f?.dep ?? '');
  const [arr, setArr] = useState(f?.arr ?? '');
  const [nextDay, setNextDay] = useState(f?.nextDay ?? false);
  const [terminal, setTerminal] = useState(f?.terminal ?? '');
  const [gate, setGate] = useState(f?.gate ?? '');
  const [ref, setRef] = useState(f?.ref ?? '');
  const [who, setWho] = useState<string[]>(base?.who?.length ? base.who : T.members);
  const [note, setNote] = useState(f?.note ?? '');
  const [err, setErr] = useState('');
  const ap = (v: string) => { const t = v.trim(); const m = t.match(/^([A-Za-z]{3})\b/); return m && airportName(m[1]) ? m[1].toUpperCase() : t; };

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!number.trim() && !from.trim()) return setErr('Add at least the flight number or where it leaves from.');
    if (!who.length) return setErr('Pick who is on this flight.');
    const v: Omit<Flight, 'id'> = {
      airline: airline.trim(), number: number.trim().toUpperCase().replace(/\s+/g, ''), from: ap(from), to: ap(to), date, dep, arr, nextDay,
      terminal: terminal.trim(), gate: gate.trim(), ref: ref.trim().toUpperCase(), who: who.length === T.members.length ? [] : T.members.filter(m => who.includes(m)), note: note.trim(),
    };
    update(t => {
      if (f) { const x = t.flights.find(y => y.id === f.id); if (x) Object.assign(x, v); }
      else t.flights.push({ id: newId(), ...v });
    });
    onClose();
  }

  return (
    <Sheet title={f ? 'Edit flight' : ret ? 'Return flight' : 'Add flight'} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <div className="field"><span className="label">Airline</span>
          <div className="al-pick">
            {AIRLINES.slice(0, 5).map(a => (
              <button key={a.code} type="button" aria-pressed={!other && airline === a.code} onClick={() => { setAirline(a.code); setOther(false); }}>
                <AirlineBadge f={{ airline: a.code }} size={28} /><span>{a.name}</span></button>
            ))}
            <select aria-label="More airlines" value={!other && airline && !AIRLINES.slice(0, 5).some(a => a.code === airline) ? airline : ''}
              onChange={e => { if (e.target.value === '__other') { setOther(true); setAirline(''); } else if (e.target.value) { setAirline(e.target.value); setOther(false); } }}>
              <option value="">More airlines…</option>
              {AIRLINES.slice(5).map(a => <option key={a.code} value={a.code}>{a.name} ({a.code})</option>)}
              <option value="__other">Other (type it)</option>
            </select>
          </div>
          {other && <input type="text" aria-label="Airline name" placeholder="Airline name" value={airline} maxLength={40} onChange={e => setAirline(e.target.value)} />}
        </div>
        <div className="row">
          <div className="field" style={{ flex: '1 1 50%' }}><label className="label" htmlFor="flNo">Flight number</label>
            <input id="flNo" type="text" autoCapitalize="characters" placeholder={airlineBy(airline) ? `${airlineBy(airline)!.code} 123` : 'e.g. 5J 310'} value={number} onChange={e => { setNumber(e.target.value); setErr(''); }} /></div>
          <div className="field" style={{ flex: '1 1 50%' }}><label className="label" htmlFor="flDate">Date</label>
            <input id="flDate" type="date" value={date} onChange={e => setDate(e.target.value)} /></div>
        </div>
        <datalist id="airports">{AIRPORTS.map(([c, n]) => <option key={c} value={`${c} · ${n}`} />)}</datalist>
        <div className="row">
          <div className="field" style={{ flex: 1 }}><label className="label" htmlFor="flFrom">From</label>
            <input id="flFrom" type="text" list="airports" autoCapitalize="characters" placeholder="MNL" value={from} onChange={e => setFrom(e.target.value)} onBlur={() => setFrom(ap(from))} /></div>
          <div className="field" style={{ flex: 1 }}><label className="label" htmlFor="flTo">To</label>
            <input id="flTo" type="text" list="airports" autoCapitalize="characters" placeholder="TPE" value={to} onChange={e => setTo(e.target.value)} onBlur={() => setTo(ap(to))} /></div>
        </div>
        {(airportName(from) || airportName(to)) && <p className="hint" style={{ marginTop: -6 }}>{[airportName(from), airportName(to)].filter(Boolean).join(' → ')}</p>}
        <div className="row">
          <div className="field" style={{ flex: 1 }}><label className="label" htmlFor="flDep">Departs</label><input id="flDep" type="time" value={dep} onChange={e => setDep(e.target.value)} /></div>
          <div className="field" style={{ flex: 1 }}><label className="label" htmlFor="flArr">Arrives</label><input id="flArr" type="time" value={arr} onChange={e => setArr(e.target.value)} /></div>
        </div>
        {dep && arr && <label className="checkline"><input type="checkbox" checked={nextDay} onChange={e => setNextDay(e.target.checked)} /> Arrives the next day</label>}
        <div className="row">
          <div className="field" style={{ flex: 1 }}><label className="label" htmlFor="flTerm">Terminal</label><input id="flTerm" type="text" placeholder="e.g. 3" value={terminal} maxLength={20} onChange={e => setTerminal(e.target.value)} /></div>
          <div className="field" style={{ flex: 1 }}><label className="label" htmlFor="flGate">Gate</label><input id="flGate" type="text" placeholder="optional" value={gate} maxLength={10} onChange={e => setGate(e.target.value)} /></div>
        </div>
        {from.toUpperCase().startsWith('MNL') && <p className="hint" style={{ marginTop: -6 }}>NAIA terminals change now and then. Check your booking or the airline’s app for the terminal.</p>}
        <div className="field"><label className="label" htmlFor="flRef">Booking reference</label>
          <input id="flRef" type="text" autoCapitalize="characters" placeholder="e.g. AB12CD" value={ref} maxLength={20} onChange={e => setRef(e.target.value)} /></div>
        <div className="field"><span className="label">Who’s on this flight</span>
          <div className="chips">
            {T.members.map(m => <button key={m} type="button" className="pick" aria-pressed={who.includes(m)} onClick={() => setWho(w => (w.includes(m) ? w.filter(x => x !== m) : [...w, m]))}>{m}</button>)}
          </div></div>
        <div className="field"><label className="label" htmlFor="flNote">Notes</label>
          <input id="flNote" type="text" placeholder="e.g. 20kg baggage, seat 14A" value={note} maxLength={200} onChange={e => setNote(e.target.value)} /></div>
        <p className="err" role="alert">{err}</p>
        <button className="btn block" type="submit">{f ? 'Save flight' : 'Add flight'}</button>
        {f && <button type="button" className="btn ghost block danger" onClick={() => { update(t => { t.flights = t.flights.filter(x => x.id !== f.id); }); onClose(); }}>Remove flight</button>}
      </form>
    </Sheet>
  );
}
