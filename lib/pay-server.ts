// Who you owe on a trip: settle-up transfers you need to make, and people you're paying back in installments.
import { settle, type Trip } from './ledger';

export function payeesOf(T: Trip, me: string): Set<string> {
  const out = new Set<string>();
  for (const [from, to] of settle(T)) if (from === me) out.add(to);
  for (const e of T.expenses) if (e.inst && e.paid && e.paid !== me && e.split.includes(me)) out.add(e.paid);
  return out;
}
