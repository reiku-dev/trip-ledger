import { describe, expect, it } from 'vitest';
import { normalize } from '../lib/ledger';
import { tripsIcs } from '../lib/ics';

const T = normalize({ id: 't1', name: 'Tokyo; Osaka, Kyoto', members: ['Rey', 'Ronna'], startDate: '2026-12-20', endDate: '2026-12-24',
  flights: [{ id: 'f1', airline: '5J', number: '5J 5054', from: 'MNL', to: 'NRT', date: '2026-12-20', dep: '06:10', arr: '11:35', ref: 'XK2P9Q' }],
  plan: [{ id: 'p1', day: '2026-12-21', time: '10:00', title: 'teamLab Planets — a very long title that needs folding over the seventy-five octet limit 🎟🎟', place: 'Toyosu' }],
  stays: [{ id: 's1', name: 'Hotel Gracery', checkIn: '2026-12-20', checkOut: '2026-12-24' }] } as never);

describe('calendar export (.ics)', () => {
  const ics = tripsIcs([T], new Date('2026-12-09T00:00:00Z'));
  it('has the trip, flight, plan and stay as events', () => {
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(4);
    expect(ics).toContain('DTSTART;VALUE=DATE:20261220');
    expect(ics).toContain('DTEND;VALUE=DATE:20261225'); // all-day end is the day after
    expect(ics).toContain(String.raw`SUMMARY:✈ Tokyo\; Osaka\, Kyoto`);
    expect(ics).toContain('DTSTART:20261220T061000');
  });
  it('folds long lines at 75 bytes without breaking characters, with CRLF endings', () => {
    const enc = new TextEncoder();
    for (const line of ics.split('\r\n')) expect(enc.encode(line).length).toBeLessThanOrEqual(75);
    expect(ics.includes('\n') && !/[^\r]\n/.test(ics)).toBe(true);
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('needs folding over the seventy-five octet limit 🎟🎟');
  });
});
