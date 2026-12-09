// Trip data shape and all money math. Pure functions, no React or Supabase.
import { guessCategory, isCategory, type CategoryId } from './categories';
import { countryCodeFromName } from './countries';

export interface Expense {
  id: string;
  desc: string;
  amt: number;
  cur: string; // 'PHP' or the trip currency
  paid: string;
  split: string[];
  at: number | null; // ms timestamp when added
  category: CategoryId;
  receipt: string; // storage path of a receipt photo, '' = none
  fromFund: boolean; // paid from the common fund (`paid` is the fund holder)
  /** How the cost is divided among `split`. Equal unless set. */
  mode: SplitMode;
  by: string; // who added it (member name); '' for older expenses
  vals: Record<string, number>; // exact: amount each (expense currency) · percent: % each · shares: share count each
  items: BillItem[]; // by item: what each person had
  extra: number; // by item: service charge, tax or tip on top of the items (expense currency)
  /** Paid back to `paid` in installments (e.g. a booking paid monthly). null = pay back any time. */
  inst: Installments | null;
  /** When several people paid one bill: how much each paid (expense currency). Empty = `paid` paid it all. */
  payers: Record<string, number>;
}
/** A schedule for paying back an expense: `n` payments, every month / 2 weeks / week, the first one due on `first`. */
export interface Installments { n: number; every: InstEvery; first: string }
export type InstEvery = 'month' | '2weeks' | 'week';
/** A comment on an expense. Saved as its own row, so two people commenting at once don't clash. */
export interface Comment { id: string; exp: string; by: string; text: string; at: number }
/** One line of the trip's activity feed. */
export interface LogEntry { id: string; by: string; act: 'add' | 'edit' | 'delete' | 'confirm'; kind: 'expense' | 'payment' | 'trip'; ref: string; what: string; amt: number; cur: string; at: number }
export type SplitMode = 'equal' | 'exact' | 'percent' | 'shares' | 'items';
export interface BillItem { id: string; name: string; amt: number; who: string[] }

export interface Payment {
  id: string;
  from: string;
  to: string;
  amt: number;
  cur: string;
  at: number | null;
  fund: boolean; // money put into the common fund (`to` is the fund holder)
  pending: boolean; // sent, but the person paid hasn't confirmed it yet: doesn't count until they do
  ref: string; // GCash or bank reference number
  proof: string; // storage path of a screenshot of the transfer
  by: string; // who recorded it
  for: string; // id of the expense this pays an installment of; '' = a general payment
}

/** An account that can open a shared trip. */
export interface Account {
  userId: string;
  memberName: string; // which person in the trip this account is
  displayName: string;
  role: 'owner' | 'member';
  pay: PayInfo | null; // how to send this person money (GCash, Maya or a bank)
}

/** How to send someone money: any bank or e-wallet. QR Ph codes can be scanned by any of them. */
export interface PayInfo { name: string; number: string; qr: string; provider: string }
export const PAY_PROVIDERS = ['GCash', 'Maya', 'GoTyme', 'SeaBank', 'MariBank', 'BPI', 'BDO', 'UnionBank', 'Metrobank', 'Landbank', 'RCBC', 'Security Bank', 'PNB', 'China Bank', 'CIMB', 'ShopeePay', 'Other bank'];
export interface Stop { code: string; cur: string; rate: number; sym: string }
export interface CheckItem { id: string; text: string; done: boolean }
/** A pooled fund: everyone chips in and shared costs are paid from it. */
export interface Fund { holder: string; target: number; cur: string }
export interface PlanItem { id: string; day: string; time: string; title: string; place: string; done: boolean;
  /** Booking reference and a photo of the ticket (storage path), both optional. */
  ref?: string; ticket?: string }
/** A place someone wants to go: a restaurant, sight, shop. */
export interface SavedPlace { id: string; name: string; kind: 'eat' | 'see' | 'shop' | 'other'; note: string; addr: string; by: string }
/** Where the group sleeps: a hotel, Airbnb or hostel. Nights run from checkIn up to (not including) checkOut. */
export interface Stay { id: string; name: string; address: string; checkIn: string; checkOut: string; ref: string; note: string; exp: string }
export interface DayNote { note: string; mood: string }
export interface Flight {
  id: string; airline: string; number: string; from: string; to: string;
  date: string; dep: string; arr: string; nextDay: boolean; // arrival is the day after
  terminal: string; gate: string; ref: string; who: string[]; note: string;
  /** What actually happened, filled in after the flight. */
  status: '' | 'ontime' | 'delayed' | 'diverted' | 'cancelled';
  actDep: string; actArr: string; landedAt: string;
}

export interface Trip {
  id: string;
  /* Sharing (filled in from the database, never saved inside the trip itself) */
  ownerId: string;
  accounts: Account[];
  inviteCode: string;
  /** When the invite link stops working (ISO time), '' = never (links made before 0012). Not saved in the trip. */
  inviteExpires: string;
  name: string;
  country: string;
  countryCode: string; // ISO alpha-2, '' if unknown
  provinces: string[]; // PSGC codes of PH provinces visited (local trips)
  places: string[]; // cities or areas visited (international trips)
  startDate: string; // YYYY-MM-DD or ''
  endDate: string;
  cur: string; // trip currency code; 'PHP' = local trip
  sym: string;
  rate: number; // pesos per 1 unit of `cur`
  /** Other countries on the same trip (e.g. Japan then Korea), each with its own currency and rate. */
  more: Stop[];
  /** Days each person is there, when not the whole trip ('' = from the start / to the end). */
  presence: Record<string, { from: string; to: string }>;
  members: string[];
  me: string;
  expenses: Expense[];
  payments: Payment[];
  budget: number; // 0 = no budget, in `budgetCur`
  budgetCur: string;
  cover: string; // storage path of the cover photo, '' = none
  checklist: CheckItem[];
  fund: Fund | null;
  /** Only the trip owner can change or turn off the common fund. Left out unless it has been set. */
  fundOwnerOnly?: boolean;
  plan: PlanItem[];
  journal: Record<string, DayNote>; // by YYYY-MM-DD
  flights: Flight[];
  /** Left out of the saved trip while empty (0013 adds it to the allowed fields). */
  stays: Stay[];
  /** Saved places, trip notes and budgets per category (0014). Left out while empty. */
  saved: SavedPlace[];
  notes: string;
  catBudgets: Partial<Record<string, number>>;
  comments: Comment[];
  log: LogEntry[];
  view: string; // currency for totals: 'PHP' or `cur`
  lastCur: string;
  createdAt: number;
  updatedAt: number;
}

/** [from, to, cents] */
export type Transfer = [string, string, number];

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const num = (v: unknown) => (typeof v === 'number' ? v : parseFloat(String(v)));
const pos = (v: unknown) => (num(v) > 0 ? num(v) : null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalize(raw: any): Trip {
  const t = raw && typeof raw === 'object' ? raw : {};
  const cur = /^[A-Z]{3}$/.test(t.cur) ? t.cur : 'PHP';
  const members: string[] = Array.isArray(t.members) ? [...new Set<string>(t.members.map(String).filter(Boolean))] : [];
  const more: Stop[] = (Array.isArray(t.more) ? t.more : [])
    .filter((m: any) => m && /^[A-Z]{2}$/.test(m.code) && /^[A-Z]{3}$/.test(m.cur)) // eslint-disable-line @typescript-eslint/no-explicit-any
    .map((m: any) => ({ code: m.code, cur: m.cur, rate: m.cur === 'PHP' ? 1 : pos(m.rate) ?? 1, sym: String(m.sym || (m.cur === 'PHP' ? '₱' : m.cur + ' ')) })) // eslint-disable-line @typescript-eslint/no-explicit-any
    .filter((m: Stop, i: number, a: Stop[]) => a.findIndex(x => x.code === m.code) === i && m.code !== t.countryCode)
    .slice(0, 8);
  const curs = new Set(['PHP', cur, ...more.map(m => m.cur)]);
  const pickCur = (c: unknown) => (typeof c === 'string' && curs.has(c) ? c : 'PHP');
  const date = (d: unknown) => (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : '');
  const country = String(t.country || '');
  const countryCode = /^[A-Z]{2}$/.test(t.countryCode) ? t.countryCode : cur === 'PHP' ? 'PH' : countryCodeFromName(country);
  return {
    id: String(t.id || newId()),
    ownerId: String(t.ownerId || ''),
    accounts: (Array.isArray(t.accounts) ? t.accounts : []).map((a: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      userId: String(a.userId || ''), memberName: String(a.memberName || ''), displayName: String(a.displayName || ''), role: a.role === 'owner' ? 'owner' : 'member',
      pay: a.pay && (a.pay.number || a.pay.qr) ? { name: String(a.pay.name || ''), number: String(a.pay.number || ''), qr: String(a.pay.qr || ''), provider: String(a.pay.provider || 'GCash').slice(0, 30) } : null,
    })),
    inviteCode: String(t.inviteCode || ''),
    inviteExpires: typeof t.inviteExpires === 'string' ? t.inviteExpires : '',
    ...(typeof t.fundOwnerOnly === 'boolean' ? { fundOwnerOnly: t.fundOwnerOnly } : {}),
    name: String(t.name || 'Untitled trip'),
    country,
    countryCode,
    provinces: Array.isArray(t.provinces) ? [...new Set<string>(t.provinces.map(String))] : [],
    places: Array.isArray(t.places) ? [...new Set<string>(t.places.map((x: unknown) => String(x).trim()).filter(Boolean))].slice(0, 40) : [],
    presence: Object.fromEntries(Object.entries(t.presence && typeof t.presence === 'object' ? t.presence : {})
      .filter(([m]) => members.includes(m))
      .map(([m, v]: [string, any]) => [m, { from: date(v?.from), to: date(v?.to) }]) // eslint-disable-line @typescript-eslint/no-explicit-any
      .filter(([, v]) => (v as { from: string }).from || (v as { to: string }).to)),
    startDate: date(t.startDate),
    endDate: date(t.endDate),
    cur,
    sym: String(t.sym || (cur === 'PHP' ? '₱' : cur + ' ')),
    rate: cur === 'PHP' ? 1 : pos(t.rate) ?? 1,
    more,
    members,
    me: members.includes(t.me) ? t.me : members[0] || '',
    expenses: (Array.isArray(t.expenses) ? t.expenses : [])
      .filter((e: any) => e && num(e.amt) > 0 && Array.isArray(e.split) && e.split.length) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((e: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
        id: String(e.id || newId()),
        desc: String(e.desc || 'Expense'),
        amt: num(e.amt),
        cur: pickCur(e.cur),
        paid: String(e.paid || ''),
        split: e.split.map(String),
        at: pos(e.at),
        category: isCategory(e.category) ? e.category : guessCategory(String(e.desc || '')),
        receipt: typeof e.receipt === 'string' ? e.receipt : '',
        fromFund: !!e.fromFund,
        by: typeof e.by === 'string' ? e.by.slice(0, 40) : '',
        inst: normInst(e.inst),
        payers: normPayers(e.payers, members),
        ...splitFields(e, members),
      })),
    payments: (Array.isArray(t.payments) ? t.payments : [])
      .filter((p: any) => p && num(p.amt) > 0) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((p: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
        id: String(p.id || newId()),
        from: String(p.from || ''),
        to: String(p.to || ''),
        amt: num(p.amt),
        cur: pickCur(p.cur),
        at: pos(p.at),
        fund: !!p.fund,
        pending: !!p.pending,
        ref: String(p.ref || '').trim().slice(0, 40),
        proof: typeof p.proof === 'string' ? p.proof : '',
        by: typeof p.by === 'string' ? p.by.slice(0, 40) : '',
        for: typeof p.for === 'string' ? p.for.slice(0, 40) : '',
      })),
    budget: pos(t.budget) ?? 0,
    budgetCur: pickCur(t.budgetCur),
    cover: typeof t.cover === 'string' ? t.cover : '',
    checklist: (Array.isArray(t.checklist) ? t.checklist : [])
      .filter((c: any) => c && String(c.text || '').trim()) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((c: any) => ({ id: String(c.id || newId()), text: String(c.text), done: !!c.done })), // eslint-disable-line @typescript-eslint/no-explicit-any
    fund: t.fund && typeof t.fund === 'object' && members.includes(t.fund.holder)
      ? { holder: String(t.fund.holder), target: pos(t.fund.target) ?? 0, cur: pickCur(t.fund.cur) } : null,
    plan: (Array.isArray(t.plan) ? t.plan : [])
      .filter((x: any) => x && date(x.day) && String(x.title || '').trim()) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((x: any) => ({ id: String(x.id || newId()), day: date(x.day), time: /^\d{2}:\d{2}$/.test(x.time) ? x.time : '', // eslint-disable-line @typescript-eslint/no-explicit-any
        title: String(x.title).slice(0, 120), place: String(x.place || '').slice(0, 60), done: !!x.done,
        ...(x.ref ? { ref: String(x.ref).slice(0, 60) } : {}), ...(x.ticket ? { ticket: String(x.ticket).slice(0, 300) } : {}) })),
    saved: (Array.isArray(t.saved) ? t.saved : [])
      .filter((x: any) => x && String(x.name || '').trim()) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((x: any) => ({ id: String(x.id || newId()), name: String(x.name).slice(0, 100), kind: (['eat', 'see', 'shop'].includes(x.kind) ? x.kind : 'other') as SavedPlace['kind'], // eslint-disable-line @typescript-eslint/no-explicit-any
        note: String(x.note || '').slice(0, 300), addr: String(x.addr || '').slice(0, 200), by: String(x.by || '').slice(0, 40) })),
    notes: typeof t.notes === 'string' ? t.notes.slice(0, 5000) : '',
    catBudgets: Object.fromEntries(Object.entries(t.catBudgets && typeof t.catBudgets === 'object' ? t.catBudgets : {})
      .filter(([k, v]) => ['food', 'transport', 'lodging', 'activities', 'shopping', 'other'].includes(k) && typeof v === 'number' && v > 0)) as Record<string, number>,
    stays: (Array.isArray(t.stays) ? t.stays : [])
      .filter((x: any) => x && String(x.name || '').trim()) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((x: any) => ({ id: String(x.id || newId()), name: String(x.name).slice(0, 100), address: String(x.address || '').slice(0, 200), // eslint-disable-line @typescript-eslint/no-explicit-any
        checkIn: date(x.checkIn), checkOut: date(x.checkOut), ref: String(x.ref || '').slice(0, 60), note: String(x.note || '').slice(0, 300), exp: String(x.exp || '').slice(0, 64) }))
      .sort((a: Stay, b: Stay) => (a.checkIn || '9').localeCompare(b.checkIn || '9')),
    journal: Object.fromEntries(Object.entries(t.journal && typeof t.journal === 'object' ? t.journal : {})
      .filter(([d, v]: [string, any]) => date(d) && v && (String(v.note || '').trim() || v.mood)) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map(([d, v]: [string, any]) => [d, { note: String(v.note || '').slice(0, 2000), mood: String(v.mood || '').slice(0, 8) }])), // eslint-disable-line @typescript-eslint/no-explicit-any
    comments: (Array.isArray(t.comments) ? t.comments : [])
      .filter((c: any) => c && c.exp && String(c.text || '').trim()) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((c: any) => ({ id: String(c.id || newId()), exp: String(c.exp), by: String(c.by || '').slice(0, 40), text: String(c.text).slice(0, 1000), at: pos(c.at) ?? 0 })) // eslint-disable-line @typescript-eslint/no-explicit-any
      .sort((a: Comment, b: Comment) => a.at - b.at),
    log: (Array.isArray(t.log) ? t.log : [])
      .filter((l: any) => l && l.act && l.kind) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((l: any) => ({ id: String(l.id || newId()), by: String(l.by || '').slice(0, 40), act: l.act, kind: l.kind, ref: String(l.ref || ''), what: String(l.what || '').slice(0, 80), amt: Number(l.amt) || 0, cur: String(l.cur || 'PHP'), at: pos(l.at) ?? 0 })) // eslint-disable-line @typescript-eslint/no-explicit-any
      .sort((a: LogEntry, b: LogEntry) => a.at - b.at).slice(-300),
    flights: (Array.isArray(t.flights) ? t.flights : [])
      .filter((f: any) => f && (String(f.number || '').trim() || String(f.from || '').trim())) // eslint-disable-line @typescript-eslint/no-explicit-any
      .map((f: any) => { const s = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n); const tm = (v: unknown) => (/^\d{2}:\d{2}$/.test(String(v)) ? String(v) : ''); return { // eslint-disable-line @typescript-eslint/no-explicit-any
        id: String(f.id || newId()), airline: s(f.airline, 40), number: s(f.number, 12).toUpperCase(), from: s(f.from, 40), to: s(f.to, 40),
        date: date(f.date), dep: tm(f.dep), arr: tm(f.arr), nextDay: !!f.nextDay, terminal: s(f.terminal, 20), gate: s(f.gate, 10),
        ref: s(f.ref, 20).toUpperCase(), who: Array.isArray(f.who) ? f.who.map(String).filter((m: string) => members.includes(m)) : [], note: s(f.note, 200),
        status: ['ontime', 'delayed', 'diverted', 'cancelled'].includes(f.status) ? f.status : '', actDep: tm(f.actDep), actArr: tm(f.actArr), landedAt: s(f.landedAt, 40) }; })
      .slice(0, 30),
    view: pickCur(t.view),
    lastCur: t.lastCur ? pickCur(t.lastCur) : cur,
    createdAt: pos(t.createdAt) ?? Date.now(),
    updatedAt: pos(t.updatedAt) ?? Date.now(),
  };
}

/* ---------- currency ---------- */
/** Every currency used on the trip, pesos first. */
export const tripCurs = (T: Trip) => [...new Set(['PHP', T.cur, ...(T.more ?? []).map(m => m.cur)])];
/** Every country on the trip, the main one first. */
export const tripCountries = (T: Trip) => [...new Set([T.countryCode, ...(T.more ?? []).map(m => m.code)].filter(Boolean))];
export const isLocal = (T: Trip) => tripCurs(T).length === 1;
/** Pesos per 1 unit of currency `c` on this trip. */
export const rateOf = (T: Trip, c: string) => (c === 'PHP' ? 1 : c === T.cur ? T.rate : (T.more ?? []).find(m => m.cur === c)?.rate ?? 1);
export const symOf = (T: Trip, c: string) => (c === 'PHP' ? '₱' : c === T.cur ? T.sym || c + ' ' : (T.more ?? []).find(m => m.cur === c)?.sym || c + ' ');
/** The currency to show next to an amount: pesos for foreign amounts, the trip's foreign currency for peso amounts. */
export const otherCur = (T: Trip, c: string) => (c !== 'PHP' ? 'PHP' : T.view !== 'PHP' ? T.view : tripCurs(T).find(x => x !== 'PHP') ?? 'PHP');
export const conv = (T: Trip, a: number, from: string, to: string) =>
  from === to ? a : (a * rateOf(T, from)) / rateOf(T, to);

export function money(T: Trip, n: number, c: string) {
  const r = Math.round(Math.abs(n) * 100) / 100;
  const d = Number.isInteger(r) ? 0 : 2; // ₱1,500 — centavos only when there are any
  return (n < -0.004 ? '−' : '') + symOf(T, c) + r.toLocaleString('en-PH', { minimumFractionDigits: d, maximumFractionDigits: 2 });
}
export const peso = (n: number) => {
  const r = Math.round(n * 100) / 100;
  return '₱' + r.toLocaleString('en-PH', { minimumFractionDigits: Number.isInteger(r) ? 0 : 2, maximumFractionDigits: 2 });
};

/** "≈ ¥1,300" — empty on local trips. */
export const alt = (T: Trip, a: number, c: string) =>
  isLocal(T) ? '' : '≈ ' + money(T, conv(T, a, c, otherCur(T, c)), otherCur(T, c));
export const altP = (T: Trip, a: number, c: string) => (isLocal(T) ? '' : ` (${alt(T, a, c)})`);
export const curName = (_T: Trip, c: string) => (c === 'PHP' ? 'pesos' : c);

export const fmtD = (ms: number, withYear = false) =>
  new Date(ms).toLocaleDateString('en-PH', withYear ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });

/* ---------- splitting (all in cents of the display currency) ---------- */
const MODES: SplitMode[] = ['equal', 'exact', 'percent', 'shares', 'items'];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function splitFields(e: any, members: string[]) {
  const mode: SplitMode = MODES.includes(e.mode) ? e.mode : 'equal';
  const vals: Record<string, number> = {};
  if (e.vals && typeof e.vals === 'object') for (const [k, v] of Object.entries(e.vals)) { const n = Number(v); if (members.includes(k) && n >= 0 && isFinite(n)) vals[k] = Math.round(n * 100) / 100; }
  const items: BillItem[] = (Array.isArray(e.items) ? e.items : []).slice(0, 80)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((x: any) => ({ id: String(x?.id || newId()), name: String(x?.name || '').slice(0, 60), amt: Math.max(0, Math.round((Number(x?.amt) || 0) * 100) / 100), who: Array.isArray(x?.who) ? x.who.map(String).filter((m: string) => members.includes(m)) : [] }))
    .filter((x: BillItem) => x.amt > 0 || x.name);
  const extra = Math.max(0, Math.round((Number(e.extra) || 0) * 100) / 100);
  return { mode, vals, items, extra };
}

/** How heavily each person counts in an expense. Shares of the cost are in proportion to these. */
export function weightsOf(e: Pick<Expense, 'split' | 'mode' | 'vals' | 'items'>): Record<string, number> {
  const w: Record<string, number> = {};
  if (e.mode === 'items' && e.items.length) {
    for (const it of e.items) { const who = it.who.length ? it.who : e.split; for (const m of who) w[m] = (w[m] || 0) + it.amt / who.length; }
  } else if (e.mode === 'exact' || e.mode === 'percent' || e.mode === 'shares') {
    for (const m of e.split) w[m] = e.vals[m] ?? 0;
  }
  const sum = Object.values(w).reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return Object.fromEntries(e.split.map(m => [m, 1]));
  return w;
}

/** Divide `cents` by weight, so every cent lands on someone (largest remainder). */
export function weighted(cents: number, w: Record<string, number>) {
  const ks = Object.keys(w).filter(k => w[k] > 0);
  const sum = ks.reduce((a, k) => a + w[k], 0);
  const o: Record<string, number> = {};
  if (!ks.length || !sum) return o;
  const raw = ks.map(k => (cents * w[k]) / sum);
  const fl = raw.map(Math.floor);
  let rem = cents - fl.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - fl[i], i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (rem <= 0) break; fl[i]++; rem--; }
  ks.forEach((k, i) => { o[k] = fl[i]; });
  return o;
}

/** Each person's part of an expense, in cents of the display currency. */
export const expShares = (T: Trip, e: Expense) => (e.mode === 'equal' || !e.mode ? shares(cents(T, e.amt, e.cur), e.split) : weighted(cents(T, e.amt, e.cur), weightsOf(e)));

export function shares(cents: number, split: string[]) {
  const n = split.length;
  const base = Math.floor(cents / n);
  let rem = cents - base * n;
  const o: Record<string, number> = {};
  split.forEach(p => {
    o[p] = base + (rem > 0 ? 1 : 0);
    if (rem > 0) rem--;
  });
  return o;
}

export const cents = (T: Trip, a: number, c: string) => Math.round(conv(T, a, c, T.view) * 100);

export function balances(T: Trip) {
  const z = () => Object.fromEntries(T.members.map(m => [m, 0])) as Record<string, number>;
  const b = z(), paid = z(), owed = z(), sent = z(), recv = z();
  for (const e of T.expenses) {
    const c = cents(T, e.amt, e.cur);
    for (const [p, pc] of Object.entries(payerCents(T, e, c))) if (p in b) { b[p] += pc; paid[p] += pc; }
    const sh = expShares(T, e);
    for (const p in sh) if (p in b) { b[p] -= sh[p]; owed[p] += sh[p]; }
  }
  for (const p of T.payments) {
    if (p.pending) continue;
    const c = cents(T, p.amt, p.cur);
    if (p.from in b) { b[p.from] += c; sent[p.from] += c; }
    if (p.to in b) { b[p.to] -= c; recv[p.to] += c; }
  }
  return { b, paid, owed, sent, recv };
}

/** Each person pays only the people they actually owe, netted per pair. */
export function settle(T: Trip): Transfer[] {
  const d: Record<string, number> = {};
  const SEP = '\u0001';
  const has = (m: string) => T.members.includes(m);
  const add = (a: string, b: string, c: number) => {
    if (a === b || !c || !has(a) || !has(b)) return;
    d[a + SEP + b] = (d[a + SEP + b] || 0) + c;
  };
  for (const e of T.expenses) {
    const sh = expShares(T, e);
    const pc = payerCents(T, e, cents(T, e.amt, e.cur));
    if (Object.keys(pc).length < 2) { for (const p in sh) add(p, e.paid, sh[p]); continue; }
    for (const [from, row] of Object.entries(splitAmongPayers(sh, pc))) for (const [to, c] of Object.entries(row)) add(from, to, c);
  }
  for (const p of T.payments) if (!p.pending) add(p.to, p.from, cents(T, p.amt, p.cur));
  const out: Transfer[] = [];
  const done = new Set<string>();
  for (const k in d) {
    const [a, b] = k.split(SEP);
    const pk = [a, b].sort().join(SEP);
    if (done.has(pk)) continue;
    done.add(pk);
    const net = (d[a + SEP + b] || 0) - (d[b + SEP + a] || 0);
    if (net > 1) out.push([a, b, net]);
    else if (net < -1) out.push([b, a, -net]);
  }
  return out.sort((x, y) => x[0].localeCompare(y[0]) || y[2] - x[2]);
}

export const grandTotal = (T: Trip) => T.expenses.reduce((s, e) => s + conv(T, e.amt, e.cur, T.view), 0);
export const tripTotalPHP = (T: Trip) => T.expenses.reduce((s, e) => s + conv(T, e.amt, e.cur, 'PHP'), 0);

const dayMs = (d: string) => new Date(d + 'T00:00:00').getTime();

/** First and last day of the trip: the dates you set, otherwise from the expenses. */
export function tripRange(T: Trip): [number, number] | null {
  if (T.startDate) return [dayMs(T.startDate), dayMs(T.endDate || T.startDate)];
  const ats = T.expenses.map(e => e.at).filter((x): x is number => !!x);
  if (!ats.length) return null;
  return [Math.min(...ats), Math.max(...ats)];
}

export function tripDates(T: Trip) {
  const r = tripRange(T);
  if (!r) return 'Started ' + fmtD(T.createdAt, true);
  const [a, b] = r;
  if (new Date(a).toDateString() === new Date(b).toDateString()) return fmtD(a, true);
  if (new Date(a).getFullYear() !== new Date(b).getFullYear()) return `${fmtD(a, true)} – ${fmtD(b, true)}`;
  return `${fmtD(a)} – ${fmtD(b, true)}`;
}

export function tripYear(T: Trip) {
  const r = tripRange(T);
  return new Date(r ? r[0] : T.createdAt).getFullYear();
}

export type TripStatus = 'upcoming' | 'ongoing' | 'past' | 'open';
export function tripStatus(T: Trip): TripStatus {
  if (!T.startDate) return 'open';
  const today = dayMs(new Date().toISOString().slice(0, 10));
  const a = dayMs(T.startDate), b = dayMs(T.endDate || T.startDate);
  if (today < a) return 'upcoming';
  if (today > b) return 'past';
  return 'ongoing';
}

export function tripDays(T: Trip) {
  const r = tripRange(T);
  if (!r) return 0;
  return Math.round((new Date(r[1]).setHours(0, 0, 0, 0) - new Date(r[0]).setHours(0, 0, 0, 0)) / 864e5) + 1;
}

/** Total per category, in cents of the display currency, biggest first. */
export function categoryTotals(T: Trip) {
  const o: Record<string, number> = {};
  for (const e of T.expenses) o[e.category] = (o[e.category] || 0) + cents(T, e.amt, e.cur);
  return Object.entries(o).sort((a, b) => b[1] - a[1]);
}

/** Expenses grouped by day (newest first). */
export function expensesByDay(T: Trip) {
  const groups: { key: string; label: string; items: Expense[]; total: number }[] = [];
  const idx = new Map<string, number>();
  for (const e of [...T.expenses].reverse()) {
    const key = e.at ? new Date(e.at).toDateString() : 'undated';
    if (!idx.has(key)) {
      idx.set(key, groups.length);
      groups.push({ key, label: e.at ? new Date(e.at).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' }) : 'No date', items: [], total: 0 });
    }
    const g = groups[idx.get(key)!];
    g.items.push(e);
    g.total += cents(T, e.amt, e.cur);
  }
  return groups;
}

export function myStats(T: Trip, me: string) {
  const today = new Date().toDateString();
  let own = 0, grp = 0, td = 0;
  const rows: { e: Expense; mine: number; solo: boolean }[] = [];
  for (const e of T.expenses) {
    if (!e.split.includes(me)) continue;
    const mine = expShares(T, e)[me] || 0;
    const solo = e.split.length === 1;
    if (solo) own += mine; else grp += mine;
    if (e.at && new Date(e.at).toDateString() === today) td += mine;
    rows.push({ e, mine, solo });
  }
  return { own, grp, td, rows: rows.reverse() };
}

export function summaryText(T: Trip) {
  const V = T.view, t = settle(T), total = grandTotal(T);
  return (
    `${T.name} — Total: ${money(T, total, V)}${altP(T, total, V)}` +
    (isLocal(T) ? '' : `\nRate: ${symOf(T, T.cur).trim()}1 = ₱${T.rate}`) +
    '\n\nExpenses:\n' +
    T.expenses.map(e => `• ${e.desc}: ${money(T, e.amt, e.cur)}${altP(T, e.amt, e.cur)} — paid by ${paidByText(e)}; split: ${e.split.join(', ')}`).join('\n') +
    (T.payments.length ? '\n\nPayments made:\n' + T.payments.map(p => `• ${p.from} → ${p.to}: ${money(T, p.amt, p.cur)}`).join('\n') : '') +
    '\n\nStill to settle:\n' +
    (t.length ? t.map(([f, to, c]) => `• ${f} → ${to}: ${money(T, c / 100, V)}${altP(T, c / 100, V)}`).join('\n') : 'Everyone is settled!')
  );
}

/* ---------- backups ---------- */
export const backupText = (T: Trip) => JSON.stringify({ app: 'tripledger', v: 1, trip: T });

export function parseBackup(txt: string): Trip {
  const bad = "That doesn't look like backup data. Copy it again and paste the whole thing.";
  let o: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { o = JSON.parse(String(txt).trim()); } catch { throw new Error(bad); }
  if (o && o.app === 'tripledger' && o.trip) return normalize({ ...o.trip, id: newId(), updatedAt: Date.now() });
  const S = o && o.app === 'hatian' ? o.data : o;
  if (S && Array.isArray(S.members) && Array.isArray(S.expenses)) return fromOldCalculator(S);
  throw new Error(bad);
}

// The first calculator (a Claude page) stored one Taiwan trip, in NT$ and ₱.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromOldCalculator(S: any): Trip {
  const ts = (x: unknown) => (num(x) > 1e12 ? num(x) : null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ex = S.expenses.map((e: any) => ({ ...e, id: String(e.id), at: ts(e.id), cur: e.cur === 'TWD' ? 'TWD' : 'PHP' }));
  const ats = ex.map((e: Expense) => e.at).filter(Boolean) as number[];
  return normalize({
    id: newId(), name: S.trip || 'Taiwan trip', country: 'Taiwan', cur: 'TWD', sym: 'NT$', rate: num(S.rate) || 1.945,
    members: S.members, me: S.me, expenses: ex,
    payments: (S.payments || []).map((p: any) => ({ ...p, id: String(p.id), at: ts(p.id) })), // eslint-disable-line @typescript-eslint/no-explicit-any
    view: S.view === 'TWD' ? 'TWD' : 'PHP', lastCur: S.cur === 'PHP' ? 'PHP' : 'TWD',
    createdAt: ats.length ? Math.min(...ats) : Date.now(), updatedAt: Date.now(),
  });
}

/** Fields that belong to the shared trip document (not per-person or per-expense). */
export function tripMeta(T: Trip) {
  const { expenses, payments, comments, log, me, ownerId, accounts, inviteCode, inviteExpires, stays, saved, notes, catBudgets, ...meta } = T; // eslint-disable-line @typescript-eslint/no-unused-vars
  // Newer fields are left out while empty, so trips still save on databases without 0013/0014.
  return { ...meta, ...(stays.length ? { stays } : {}), ...(saved.length ? { saved } : {}), ...(notes.trim() ? { notes } : {}),
    ...(Object.keys(catBudgets).length ? { catBudgets } : {}) } as typeof meta;
}
export const isShared = (T: Trip) => T.accounts.length > 1 || !!T.inviteCode;
/** The invite link exists and hasn't expired. */
export const inviteLive = (T: Trip, now = Date.now()) => !!T.inviteCode && (!T.inviteExpires || Date.parse(T.inviteExpires) > now);
/** Can this account change the common fund? */
export const canManageFund = (T: Trip, userId?: string) => !T.fundOwnerOnly || isOwnerOf(T, userId);

/** Days left in the trip including today (0 if it ended or has no dates). */
export function daysLeft(T: Trip) {
  if (!T.startDate) return 0;
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00').getTime();
  const a = new Date(T.startDate + 'T00:00:00').getTime(), b = new Date((T.endDate || T.startDate) + 'T00:00:00').getTime();
  if (today > b) return 0;
  return Math.round((b - Math.max(a, today)) / 864e5) + 1;
}

/** Suggested before-you-go list. Abroad trips get travel-document items. */
export function defaultChecklist(T: Trip): CheckItem[] {
  const abroad = T.countryCode && T.countryCode !== 'PH';
  const items = abroad
    ? ['Passport valid 6+ months after return', 'Visa (if needed for this country)', 'eTravel registration (within 72 hours before your flight)',
       'Travel tax paid or exemption ready', 'Flight and hotel bookings saved offline', `Cash or card for ${T.cur}`, 'eSIM, pocket WiFi or roaming',
       'Travel insurance', 'Power adapter and power bank', 'Pack clothes and toiletries']
    : ['Valid ID', 'Bookings and tickets saved offline', 'Cash and e-wallet (GCash, Maya)', 'Power bank and chargers', 'Pack clothes and toiletries', 'Medicine and first aid'];
  return items.map(text => ({ id: newId(), text, done: false }));
}


/* ---------- Days ---------- */
export const ymd = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const todayYmd = () => ymd(Date.now());
/** Noon on that day, so time zones never push it to the next or previous date. */
export const ymdToMs = (d: string) => new Date(d + 'T12:00:00').getTime();

/** Every date of the trip, in order. */
export function tripDayList(T: Trip): string[] {
  const r = tripRange(T);
  if (!r) return [];
  const out: string[] = [];
  for (let d = new Date(ymd(r[0]) + 'T12:00:00'); out.length < 120; d.setDate(d.getDate() + 1)) {
    const k = ymd(d.getTime());
    out.push(k);
    if (k >= ymd(r[1])) break;
  }
  return out;
}

/** Spending per day in cents of the view currency, plus anything outside the trip dates. */
export function dailySpend(T: Trip) {
  const days = tripDayList(T);
  const by: Record<string, number> = Object.fromEntries(days.map(d => [d, 0]));
  let other = 0;
  for (const e of T.expenses) {
    const c = cents(T, e.amt, e.cur);
    const k = e.at ? ymd(e.at) : '';
    if (k && k in by) by[k] += c; else other += c;
  }
  return { days, by, other };
}

/** Common fund totals in cents of the view currency. */
export function fundStats(T: Trip) {
  if (!T.fund) return null;
  const given: Record<string, number> = Object.fromEntries(T.members.map(m => [m, 0]));
  let collected = 0, spent = 0;
  for (const p of T.payments) if (p.fund && !p.pending) { const c = cents(T, p.amt, p.cur); collected += c; given[p.from] = (given[p.from] || 0) + c; }
  for (const e of T.expenses) if (e.fromFund) spent += cents(T, e.amt, e.cur);
  const target = T.fund.target ? cents(T, T.fund.target, T.fund.cur) : 0;
  return { collected, spent, left: collected - spent, given, target };
}

/* ---------- Payment confirmation ---------- */
/** A payment to someone who has the app needs them to confirm it, unless you are that person. */
export const needsConfirm = (T: Trip, to: string) => to !== T.me && T.accounts.some(a => a.memberName === to && !!a.userId);
/** Payments others say they sent you, waiting for you to confirm. */
export const toConfirm = (T: Trip) => T.payments.filter(p => p.pending && p.to === T.me);

/* ---------- Activity ---------- */
/** What changed between two versions of a trip, as feed entries by `by`. */
export function activityBetween(prev: Trip, next: Trip, by: string): LogEntry[] {
  const out: LogEntry[] = [];
  const at = Date.now();
  const ent = (act: LogEntry['act'], kind: LogEntry['kind'], ref: string, what: string, amt: number, cur: string) => out.push({ id: newId(), by, act, kind, ref, what, amt, cur, at });
  const pe = new Map(prev.expenses.map(e => [e.id, e])), ne = new Map(next.expenses.map(e => [e.id, e]));
  for (const e of next.expenses) {
    const o = pe.get(e.id);
    if (!o) ent('add', 'expense', e.id, e.desc, e.amt, e.cur);
    else if (JSON.stringify(o) !== JSON.stringify(e)) ent('edit', 'expense', e.id, e.desc, e.amt, e.cur);
  }
  for (const e of prev.expenses) if (!ne.has(e.id)) ent('delete', 'expense', e.id, e.desc, e.amt, e.cur);
  const pp = new Map(prev.payments.map(p => [p.id, p])), np = new Map(next.payments.map(p => [p.id, p]));
  const pw = (p: Payment) => `${p.from} → ${p.fund ? 'common fund' : p.to}`;
  for (const p of next.payments) {
    const o = pp.get(p.id);
    if (!o) ent('add', 'payment', p.id, pw(p), p.amt, p.cur);
    else if (o.pending && !p.pending) ent('confirm', 'payment', p.id, pw(p), p.amt, p.cur);
    else if (JSON.stringify(o) !== JSON.stringify(p)) ent('edit', 'payment', p.id, pw(p), p.amt, p.cur);
  }
  for (const p of prev.payments) if (!np.has(p.id)) ent('delete', 'payment', p.id, pw(p), p.amt, p.cur);
  // Renaming someone touches every expense: show it as one line, not dozens.
  if (out.length > 6) return [{ id: newId(), by, act: 'edit', kind: 'trip', ref: '', what: `${out.length} expenses and payments`, amt: 0, cur: 'PHP', at }];
  return out;
}

/* ---------- Who can change what ---------- */
/** The trip owner (or anyone on a trip that isn't shared). */
export const isOwnerOf = (T: Trip, userId: string | undefined) => !T.ownerId || T.ownerId === userId || T.accounts.length <= 1;
/** The owner, whoever added it, or whoever paid can change or delete an expense. Older ones (no "by") are open to all. */
export const canEditExpense = (T: Trip, e: Expense, userId: string | undefined) => isOwnerOf(T, userId) || !e.by || e.by === T.me || e.paid === T.me || T.me in (e.payers ?? {});
export const canEditPayment = (T: Trip, p: Payment, userId: string | undefined) => isOwnerOf(T, userId) || !p.by || [p.by, p.from, p.to].includes(T.me);

/* ---------- installments ---------- */
const EVERY: InstEvery[] = ['month', '2weeks', 'week'];
export const EVERY_LABEL: Record<InstEvery, string> = { month: 'Monthly', '2weeks': 'Every 2 weeks', week: 'Weekly' };
export function normInst(v: unknown): Installments | null {
  const i = v as Partial<Installments> | null;
  if (!i || typeof i !== 'object') return null;
  const n = Math.round(Number(i.n));
  if (!(n >= 2 && n <= 36) || !EVERY.includes(i.every as InstEvery) || !/^\d{4}-\d{2}-\d{2}$/.test(String(i.first))) return null;
  return { n, every: i.every as InstEvery, first: String(i.first) };
}

/** Due date of payment number k (0 = the first). Monthly keeps the same day, or the month's last day if shorter. */
export function instDue(i: Installments, k: number): string {
  const [y, m, d] = i.first.split('-').map(Number);
  if (i.every === 'month') {
    const last = new Date(y, m + k, 0).getDate(); // day 0 of the next month = last day of this one
    return ymd(new Date(y, m - 1 + k, Math.min(d, last), 12).getTime());
  }
  return ymd(new Date(y, m - 1, d + k * (i.every === 'week' ? 7 : 14), 12).getTime());
}

/** Split `c` cents into n payments; the first ones take the extra cent. */
export function instParts(c: number, n: number) {
  const base = Math.floor(c / n), rem = c - base * n;
  return Array.from({ length: n }, (_, k) => base + (k < rem ? 1 : 0));
}

/** One person's installments for an expense. Amounts are in cents of the expense's currency. */
export interface InstRow {
  who: string;
  share: number; // their whole part
  parts: { due: string; amt: number }[];
  paid: number; // confirmed so far
  waiting: number; // sent, not yet confirmed
  done: number; // how many payments are fully covered
  next: { k: number; due: string; amt: number } | null; // what's left of the next payment
  late: boolean;
  settled: boolean; // all paid, including by an ordinary "Mark paid"
}

/** Everyone's installments for an expense that is being paid back in installments. */
export function instRows(T: Trip, e: Expense, today = todayYmd()): InstRow[] {
  if (!e.inst) return [];
  const total = Math.round(e.amt * 100);
  const sh = e.mode === 'equal' || !e.mode ? shares(total, e.split) : weighted(total, weightsOf(e));
  const owes = settle(T);
  const inE = (p: Payment) => Math.round(conv(T, p.amt, p.cur, e.cur) * 100);
  return e.split.filter(m => m !== e.paid && (sh[m] || 0) > 0 && T.members.includes(m)).map(who => {
    const share = sh[who];
    const amts = instParts(share, e.inst!.n);
    const parts = amts.map((amt, k) => ({ due: instDue(e.inst!, k), amt }));
    const mine = T.payments.filter(p => p.for === e.id && p.from === who && p.to === e.paid);
    // Paid off another way (an ordinary "Mark paid"): they owe the payer nothing now and have paid them something.
    // Owing nothing only because the payer owes them more elsewhere doesn't count as paid.
    const settled = !owes.some(([f, t]) => f === who && t === e.paid) && T.payments.some(p => !p.pending && p.from === who && p.to === e.paid);
    const paid = settled ? share : Math.min(share, mine.filter(p => !p.pending).reduce((a, p) => a + inE(p), 0));
    const waiting = settled ? 0 : mine.filter(p => p.pending).reduce((a, p) => a + inE(p), 0);
    let cum = 0, done = 0, next: InstRow['next'] = null;
    for (let k = 0; k < parts.length; k++) {
      cum += parts[k].amt;
      if (cum <= paid) { done++; continue; }
      next = { k, due: parts[k].due, amt: cum - paid };
      break;
    }
    return { who, share, parts, paid, waiting, done, next, late: !!next && next.due < today, settled: settled || !next };
  });
}

/** Expenses being paid back in installments that still have something left, the soonest due first. */
export function openInstallments(T: Trip) {
  return T.expenses.filter(e => e.inst)
    .map(e => ({ e, rows: instRows(T, e) }))
    .sort((a, b) => {
      const n = (x: InstRow[]) => x.filter(r => r.next).map(r => r.next!.due).sort()[0] ?? '9999';
      return n(a.rows).localeCompare(n(b.rows));
    });
}

/* ---------- several payers ---------- */
export function normPayers(v: unknown, members: string[]): Record<string, number> {
  if (!v || typeof v !== 'object') return {};
  const o = Object.fromEntries(Object.entries(v as Record<string, unknown>)
    .map(([m, a]) => [m, Math.round(Number(a) * 100) / 100] as const)
    .filter(([m, a]) => members.includes(m) && a > 0));
  return Object.keys(o).length > 1 ? o : {};
}
/** Who paid an expense and how much, in the cents `c` it is worth (one entry when one person paid). */
export function payerCents(T: Trip, e: Expense, c = cents(T, e.amt, e.cur)): Record<string, number> {
  const ps = e.payers ?? {};
  if (Object.keys(ps).length < 2 || e.fromFund) return { [e.paid]: c };
  return weighted(c, ps);
}
export const payersOf = (e: Expense) => (Object.keys(e.payers ?? {}).length > 1 && !e.fromFund ? Object.keys(e.payers) : [e.paid]);
/** "Rey", "Rey & Jed" or "Rey, Jed & Noel" */
export function paidByText(e: Expense) {
  if (e.fromFund) return 'Common fund';
  const ps = payersOf(e);
  return ps.length < 3 ? ps.join(' & ') : `${ps.slice(0, -1).join(', ')} & ${ps[ps.length - 1]}`;
}

/* ---------- who's there which days ---------- */
/** People on the trip on a day (everyone, unless their arrive/leave dates say otherwise). */
export function presentOn(T: Trip, day: string) {
  return T.members.filter(m => {
    const p = T.presence?.[m];
    return !p || !day || ((!p.from || p.from <= day) && (!p.to || day <= p.to));
  });
}

/** Who owes which payer what: each person's share goes to the payers in proportion to what they paid,
 *  then single cents are moved so every payer gets back exactly what they paid. */
export function splitAmongPayers(sh: Record<string, number>, pc: Record<string, number>) {
  const rows: Record<string, Record<string, number>> = {};
  const col: Record<string, number> = Object.fromEntries(Object.keys(pc).map(p => [p, 0]));
  for (const m in sh) { rows[m] = weighted(sh[m], pc); for (const p in rows[m]) col[p] += rows[m][p]; }
  for (let guard = 0; guard < 1000; guard++) {
    const over = Object.keys(pc).find(p => col[p] > pc[p]), under = Object.keys(pc).find(p => col[p] < pc[p]);
    if (!over || !under) break;
    const m = Object.keys(rows).find(k => rows[k][over] > 0);
    if (!m) break;
    rows[m][over]--; rows[m][under] = (rows[m][under] || 0) + 1; col[over]--; col[under]++;
  }
  return rows;
}

/* ---------- Per-person statement ---------- */
export interface StatementLine { e: Expense; paid: number; share: number } // cents in T.view
export interface Statement {
  person: string;
  lines: StatementLine[];
  sent: Payment[]; received: Payment[]; // confirmed payments
  waiting: Payment[]; // not confirmed yet (not counted)
  totals: { paid: number; share: number; sent: number; received: number; balance: number };
  pays: Transfer[]; gets: Transfer[];
}
/** Everything one person paid, owes and sent, adding up to their balance (balance > 0 = others owe them). */
export function statementOf(T: Trip, person: string): Statement {
  const lines: StatementLine[] = [];
  for (const e of [...T.expenses].sort((a, b) => (a.at || 0) - (b.at || 0))) {
    const paidC = payerCents(T, e)[person] || 0;
    const share = expShares(T, e)[person] || 0;
    if (paidC || share) lines.push({ e, paid: paidC, share });
  }
  const mine = T.payments.filter(p => p.from === person || p.to === person);
  const sent = mine.filter(p => !p.pending && p.from === person), received = mine.filter(p => !p.pending && p.to === person);
  const c = (p: Payment) => Math.round(conv(T, p.amt, p.cur, T.view) * 100);
  const { b } = balances(T);
  const tr = settle(T);
  return {
    person, lines, sent, received, waiting: mine.filter(p => p.pending),
    totals: {
      paid: lines.reduce((s, l) => s + l.paid, 0), share: lines.reduce((s, l) => s + l.share, 0),
      sent: sent.reduce((s, p) => s + c(p), 0), received: received.reduce((s, p) => s + c(p), 0), balance: b[person] ?? 0,
    },
    pays: tr.filter(x => x[0] === person), gets: tr.filter(x => x[1] === person),
  };
}

/* ---------- Spending trends ---------- */
export interface DaySpend { day: string; total: number; cats: Record<string, number> } // cents in T.view
/** Spending per day of the trip (and any day with expenses outside it), with the daily average so far. */
export function dailySpending(T: Trip, today = todayYmd()) {
  const map = new Map<string, DaySpend>();
  for (const d of tripDayList(T)) map.set(d, { day: d, total: 0, cats: {} });
  for (const e of T.expenses) {
    if (!e.at) continue;
    const d = ymd(e.at);
    const row = map.get(d) ?? { day: d, total: 0, cats: {} };
    const c = cents(T, e.amt, e.cur);
    row.total += c; row.cats[e.category] = (row.cats[e.category] || 0) + c;
    map.set(d, row);
  }
  const days = [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
  // Average over the days that have happened (all of them once the trip is over), or the days with spending if there are no dates.
  const counted = tripDayList(T).length ? days.filter(d => d.day <= today) : days.filter(d => d.total);
  const sum = counted.reduce((s, d) => s + d.total, 0);
  return { days, avg: counted.length ? Math.round(sum / counted.length) : 0, todayTotal: map.get(today)?.total ?? 0 };
}

/** Pesos spent in each month of a year, across trips (by the expense's date, or the trip's start if it has none). */
export function monthlySpendingPHP(trips: Trip[], year: number) {
  const out = Array.from({ length: 12 }, () => 0);
  for (const T of trips) for (const e of T.expenses) {
    const d = e.at ? ymd(e.at) : T.startDate;
    if (!d || +d.slice(0, 4) !== year) continue;
    out[+d.slice(5, 7) - 1] += conv(T, e.amt, e.cur, 'PHP');
  }
  return out.map(v => Math.round(v * 100) / 100);
}

/** The stay for the night of `day` (checked in on or before it, checking out after it). */
export const stayOn = (T: Trip, day: string) => T.stays.find(s => s.checkIn && s.checkIn <= day && (!s.checkOut || s.checkOut > day));
export const nights = (s: Stay) => (s.checkIn && s.checkOut ? Math.max(0, Math.round((ymdToMs(s.checkOut) - ymdToMs(s.checkIn)) / 864e5)) : 0);
