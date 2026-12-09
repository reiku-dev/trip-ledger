'use client';

// "Daily overview": pick a day of the trip, see that day's spending against the daily budget and its expenses.
import { useEffect, useRef, useState } from 'react';
import { alt, conv, cents, money, paidByText, todayYmd, tripDayList, ymd, type Trip } from '@/lib/ledger';
import { categoryOf } from '@/lib/categories';
import { CatIcon } from './ui';
import { Gauge } from './Charts';

const dow = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-PH', { weekday: 'short' }).toUpperCase();

export function DailyOverview({ T, onOpen }: { T: Trip; onOpen: (id: string) => void }) {
  const days = tripDayList(T);
  const today = todayYmd();
  const [day, setDay] = useState(() => (days.includes(today) ? today : days.find(d => T.expenses.some(e => e.at && ymd(e.at) === d)) ?? days[0] ?? today));
  const strip = useRef<HTMLDivElement>(null);
  // Center the chosen day in the strip by scrolling the strip itself (scrollIntoView could also move the page).
  useEffect(() => {
    const el = strip.current, b = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && b) el.scrollLeft = b.offsetLeft - el.offsetLeft - (el.clientWidth - b.offsetWidth) / 2;
  }, []);
  if (days.length < 2 || !T.expenses.length) return null;

  const V = T.view;
  const list = T.expenses.filter(e => e.at && ymd(e.at) === day).sort((a, b) => (b.at || 0) - (a.at || 0));
  const spent = list.reduce((s, e) => s + cents(T, e.amt, e.cur), 0) / 100; // in T.view
  // Daily budget: the trip budget spread over its days. Without a budget, compare with the average day so far.
  const dailyBudget = T.budget ? conv(T, T.budget, T.budgetCur, V) / days.length : 0;
  const past = days.filter(d => d <= today);
  const avg = past.length ? T.expenses.filter(e => e.at && ymd(e.at) <= today).reduce((s, e) => s + cents(T, e.amt, e.cur), 0) / 100 / past.length : 0;
  const ref = dailyBudget || avg;
  const pct = ref ? (spent / ref) * 100 : 0;
  const left = dailyBudget - spent;

  return (
    <section className="card">
      <h2>Daily overview</h2>
      <div className="daystrip" ref={strip} role="group" aria-label="Pick a day">
        {days.map(d => (
          <button key={d} type="button" aria-pressed={d === day} className={d === today ? 'today' : ''} onClick={() => setDay(d)}>
            <small>{dow(d)}</small><b>{+d.slice(8)}</b>
          </button>
        ))}
      </div>
      <Gauge pct={pct} center={money(T, spent, V)}
        sub={dailyBudget ? `of ${money(T, dailyBudget, V)} daily budget · ${Math.round(pct)}%` : ref ? `${Math.round(pct)}% of your average day` : 'spent this day'}
        label={`${money(T, spent, V)} spent on ${day}${dailyBudget ? `, ${Math.round(pct)} percent of the daily budget` : ''}`} />
      <div className="kpis">
        {dailyBudget
          ? <div><b className={`num ${left < 0 ? 'neg' : 'pos'}`}>{money(T, Math.abs(left), V)}</b><small>{left < 0 ? 'over that day' : day === today ? 'left today' : 'left that day'}</small></div>
          : <div><b className="num">{money(T, avg, V)}</b><small>average day</small></div>}
        <div><b className="num">{list.length}</b><small>{list.length === 1 ? 'expense' : 'expenses'}</small></div>
        <div><b className="num">{T.members.length}</b><small>people</small></div>
      </div>
      {list.length > 0 ? (
        <div className="list">
          {list.map(e => {
            const c = categoryOf(e.category);
            return (
              <button key={e.id} type="button" className="item btnlike" onClick={() => onOpen(e.id)}>
                <span className="lead"><CatIcon id={c.id} color={c.color} /></span>
                <span className="t">{e.desc}</span>
                <span className="s">{c.label} · {paidByText(e)} paid</span>
                <span className="v">{money(T, e.amt, e.cur)}<small>{alt(T, e.amt, e.cur)}</small></span>
              </button>
            );
          })}
        </div>
      ) : <p className="hint">No expenses on this day.</p>}
    </section>
  );
}
