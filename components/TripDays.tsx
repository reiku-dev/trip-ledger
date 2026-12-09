'use client';

import { useEffect, useRef, useState } from 'react';
import { dailySpend, dailySpending, money, newId, todayYmd, type DayNote, type PlanItem, type Trip } from '@/lib/ledger';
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
    <section className="card">
      <h2>Plan your days</h2>
      <p className="hint">Set the trip dates to plan each day, write a short journal, and see what each day cost.</p>
      <button type="button" className="btn soft" onClick={onSettings}>Set trip dates</button>
    </section>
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

      {days.map((d, i) => {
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
            {sortFlights(T.flights.filter(f => f.date === d)).map(f => <div key={f.id} style={{ marginTop: 10 }}><FlightRow T={T} f={f} compact /></div>)}
            {items.length > 0 && (
              <ul className="plan">
                {items.map(p => (
                  <li key={p.id} className={p.done ? 'done' : ''}>
                    <input type="checkbox" checked={p.done} aria-label={`Done: ${p.title}`} onChange={() => update(t => { const x = t.plan.find(y => y.id === p.id); if (x) x.done = !x.done; })} />
                    <button type="button" onClick={() => setPlan({ day: d, item: p })}>
                      {p.time && <span className="time">{fmtTime(p.time)}</span>}
                      <span className="title">{p.title}</span>
                      {p.place && <span className="place">📍 {p.place}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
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
  const [err, setErr] = useState('');
  function save(e: React.FormEvent) {
    e.preventDefault();
    const tt = title.trim(), pl = place.trim();
    if (!tt) return setErr('What’s the plan?');
    update(t => {
      const v = { day: d, time, title: tt.slice(0, 120), place: pl.slice(0, 60) };
      if (item) { const x = t.plan.find(y => y.id === item.id); if (x) Object.assign(x, v); }
      else t.plan.push({ id: newId(), done: false, ...v });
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
        <p className="err" role="alert">{err}</p>
        <button className="btn block" type="submit">{item ? 'Save' : 'Add to plan'}</button>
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
