import { describe, expect, it } from 'vitest';
import { checkCronAuth } from '../lib/cron-auth';

const SECRET = 'a-long-random-cron-secret-123';

describe('cron auth (fail closed)', () => {
  it('500 when CRON_SECRET is missing', () => {
    expect(checkCronAuth(`Bearer ${SECRET}`, undefined)).toMatchObject({ ok: false, status: 500 });
    expect(checkCronAuth(null, '')).toMatchObject({ ok: false, status: 500 });
  });
  it('500 when CRON_SECRET is too short to be safe', () => {
    expect(checkCronAuth('Bearer abc', 'abc')).toMatchObject({ ok: false, status: 500 });
  });
  it('401 when the header is missing or wrong', () => {
    expect(checkCronAuth(null, SECRET)).toMatchObject({ ok: false, status: 401 });
    expect(checkCronAuth('Bearer nope', SECRET)).toMatchObject({ ok: false, status: 401 });
    expect(checkCronAuth(SECRET, SECRET)).toMatchObject({ ok: false, status: 401 });
    expect(checkCronAuth(`Bearer ${SECRET}x`, SECRET)).toMatchObject({ ok: false, status: 401 });
  });
  it('ok with the right bearer token', () => {
    expect(checkCronAuth(`Bearer ${SECRET}`, SECRET)).toEqual({ ok: true });
  });
});
