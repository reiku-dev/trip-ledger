// Trips as an .ics file for Google Calendar, Apple Calendar and Outlook: one all-day event per trip,
// plus each flight and each timed plan.
import type { Trip } from './ledger';

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
const day = (d: string) => d.replace(/-/g, '');
const next = (d: string) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10).replace(/-/g, ''); };
const local = (d: string, t: string) => `${day(d)}T${t.replace(':', '')}00`; // floating local time: shows at that hour wherever you are
// Lines over 75 octets (UTF-8 bytes) must be folded, without splitting a character.
const enc = new TextEncoder();
function fold(l: string) {
  const out: string[] = []; let cur = '', bytes = 0;
  for (const ch of l) {
    const n = enc.encode(ch).length;
    if (bytes + n > 75) { out.push(cur); cur = ' '; bytes = 1; }
    cur += ch; bytes += n;
  }
  out.push(cur);
  return out.join('\r\n');
}

export function tripsIcs(trips: Trip[], now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev: string[][] = [];
  for (const T of trips) {
    if (!T.startDate) continue;
    const end = T.endDate || T.startDate;
    ev.push([`UID:trip-${T.id}@mytrip-ledger`, `DTSTART;VALUE=DATE:${day(T.startDate)}`, `DTEND;VALUE=DATE:${next(end)}`, `SUMMARY:${esc('✈ ' + T.name)}`,
      `DESCRIPTION:${esc(`${T.members.join(', ')}\nhttps://mytrip-ledger.vercel.app/trip?id=${T.id}`)}`]);
    for (const f of T.flights) {
      if (!f.date) continue;
      const what = `${f.number || 'Flight'} ${f.from || ''}→${f.to || ''}`.trim();
      ev.push([`UID:flight-${T.id}-${f.id}@mytrip-ledger`, ...(f.dep ? [`DTSTART:${local(f.date, f.dep)}`, `DTEND:${local(f.date, f.arr && f.arr > f.dep ? f.arr : f.dep)}`] : [`DTSTART;VALUE=DATE:${day(f.date)}`, `DTEND;VALUE=DATE:${next(f.date)}`]),
        `SUMMARY:${esc('✈ ' + what)}`, ...(f.ref ? [`DESCRIPTION:${esc('Booking ' + f.ref)}`] : [])]);
    }
    for (const p of T.plan) {
      if (!p.time) continue;
      ev.push([`UID:plan-${T.id}-${p.id}@mytrip-ledger`, `DTSTART:${local(p.day, p.time)}`, `DURATION:PT1H`, `SUMMARY:${esc(p.title)}`,
        ...(p.place ? [`LOCATION:${esc(p.place)}`] : []), ...(p.ref ? [`DESCRIPTION:${esc('Booking ' + p.ref)}`] : [])]);
    }
    for (const s of T.stays) {
      if (!s.checkIn) continue;
      ev.push([`UID:stay-${T.id}-${s.id}@mytrip-ledger`, `DTSTART;VALUE=DATE:${day(s.checkIn)}`, `DTEND;VALUE=DATE:${s.checkOut ? day(s.checkOut) : next(s.checkIn)}`,
        `SUMMARY:${esc('🏨 ' + s.name)}`, ...(s.address ? [`LOCATION:${esc(s.address)}`] : []), ...(s.ref ? [`DESCRIPTION:${esc('Booking ' + s.ref)}`] : [])]);
    }
  }
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Trip Ledger//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Trip Ledger',
    ...ev.flatMap(e => ['BEGIN:VEVENT', `DTSTAMP:${stamp}`, ...e, 'END:VEVENT']), 'END:VCALENDAR'];
  return lines.map(fold).join('\r\n') + '\r\n';
}
