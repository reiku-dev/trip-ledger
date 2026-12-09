import { describe, expect, it } from 'vitest';
import { scrub } from '../lib/errors';

describe('error report scrubbing', () => {
  it('removes tokens, emails, keys, URL queries and long numbers', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NSJ9.abcdefghijk';
    expect(scrub(`Auth failed for rey@example.com: ${jwt}`)).toBe('Auth failed for [email]: [jwt]');
    expect(scrub('at https://mytrip-ledger.vercel.app/auth/callback?code=abc123&next=/ (x.js:1)')).toBe('at https://mytrip-ledger.vercel.app/auth/callback (x.js:1)');
    expect(scrub('https://x.supabase.co/rest/v1/trips#access_token=zzz')).toBe('https://x.supabase.co/rest/v1/trips');
    expect(scrub('apikey=sb_secret_123 password: hunter2 Authorization: Bearer abc')).toBe('apikey=[redacted] password: [redacted] Authorization: Bearer [redacted]');
    expect(scrub('card 4111111111111111 ok')).toBe('card [number] ok');
  });
  it('leaves ordinary messages alone', () => {
    expect(scrub("TypeError: Cannot read properties of undefined (reading 'amt')")).toBe("TypeError: Cannot read properties of undefined (reading 'amt')");
  });
});
