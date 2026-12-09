// The trip as an Excel workbook: summary, expenses, payments, and one statement sheet per person.
import { categoryOf } from './categories';
import { balances, conv, isLocal, paidByText, settle, statementOf, tripDates, ymd, type Trip } from './ledger';
import { excelDate, makeXlsx, type Cell, type Sheet } from './xlsx';

const H = (v: string): Cell => ({ v, bold: true });
const M = (cents: number, bold = false): Cell => ({ v: Math.round(cents) / 100, fmt: 'money', bold });
const A = (amt: number): Cell => ({ v: Math.round(amt * 100) / 100, fmt: 'money' });
const D = (at: number | null | undefined): Cell => (at ? { v: excelDate(ymd(at)), fmt: 'date' } : '');

export function tripWorkbook(T: Trip): Uint8Array {
  const V = T.view, L = isLocal(T);
  const { b, owed, paid, sent, recv } = balances(T);
  const total = T.expenses.reduce((s, e) => s + Math.round(conv(T, e.amt, e.cur, V) * 100), 0);

  const summary: Sheet = { name: 'Summary', widths: [24, 16, 16, 16, 16, 22], rows: [
    [H(T.name)], [tripDates(T)], [],
    [H('Total spent'), M(total, true), V], [H('Expenses'), T.expenses.length], [H('People'), T.members.length], [],
    [H(`Per person (${V})`)],
    [H('Person'), H('Paid'), H('Share'), H('Sent'), H('Received'), H('Balance (+ gets back)')],
    ...T.members.map(m => [m, M(paid[m]), M(owed[m]), M(sent[m]), M(recv[m]), M(b[m], true)]),
    [], [H(`Who pays whom (${V})`)], [H('From'), H('To'), H('Amount')],
    ...settle(T).map(([f, t, c]) => [f, t, M(c)] as Cell[]),
  ] };

  const expenses: Sheet = { name: 'Expenses', widths: [12, 30, 16, 18, 30, 14, 9, ...(L ? [] : [14])], rows: [
    [H('Date'), H('What for'), H('Category'), H('Paid by'), H('Split between'), H('Amount'), H('Currency'), ...(L ? [] : [H(`In ${V}`)])],
    ...[...T.expenses].sort((a, c) => (a.at || 0) - (c.at || 0)).map(e => [
      D(e.at), e.desc, categoryOf(e.category).label, paidByText(e), e.split.join(', '), A(e.amt), e.cur, ...(L ? [] : [A(conv(T, e.amt, e.cur, V))]),
    ]),
  ] };

  const payments: Sheet = { name: 'Payments', widths: [12, 16, 16, 14, 9, 18, 20], rows: [
    [H('Date'), H('From'), H('To'), H('Amount'), H('Currency'), H('Status'), H('Reference')],
    ...T.payments.map(p => [D(p.at), p.from, p.fund ? 'Common fund' : p.to, A(p.amt), p.cur, p.pending ? 'Not confirmed yet' : 'Confirmed', p.ref]),
  ] };

  const people: Sheet[] = T.members.slice(0, 40).map(m => {
    const st = statementOf(T, m), t = st.totals;
    return { name: m, widths: [12, 30, 14, 14, 14], rows: [
      [H(`Statement: ${m}`)], [`${T.name} · ${tripDates(T)} · amounts in ${V}`], [],
      [H('Date'), H('What for'), H('Total'), H('Paid'), H('Share')],
      ...st.lines.map(({ e, paid, share }) => [D(e.at), e.desc, A(conv(T, e.amt, e.cur, V)), paid ? M(paid) : '', share ? M(share) : '']),
      [null, H('Total'), null, M(t.paid, true), M(t.share, true)], [],
      [H('Payments'), H('Details'), H('Amount')],
      ...[...st.sent, ...st.received, ...st.waiting].map(p => [D(p.at), `${p.from === m ? `Sent to ${p.fund ? 'common fund' : p.to}` : `Received from ${p.from}`}${p.pending ? ' (not confirmed, not counted)' : ''}`, A(conv(T, p.amt, p.cur, V))]),
      [],
      [H('Paid for the group'), null, M(t.paid)], [H('Minus share of costs'), null, M(-t.share)],
      [H('Plus payments sent'), null, M(t.sent)], [H('Minus payments received'), null, M(-t.received)],
      [H(t.balance >= 0 ? 'Gets back' : 'Still owes'), null, M(Math.abs(t.balance), true)], [],
      ...st.pays.map(([, to, c]) => [`Pays ${to}`, null, M(c)] as Cell[]),
      ...st.gets.map(([from, , c]) => [`${from} pays them`, null, M(c)] as Cell[]),
    ] };
  });
  return makeXlsx([summary, expenses, payments, ...people]);
}
