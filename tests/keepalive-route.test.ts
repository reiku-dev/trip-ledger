import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Every privileged dependency is a spy: the tests assert none of them run before auth.
const createClient = vi.fn();
const pushConfig = vi.fn();
const cleanupPhotos = vi.fn();
vi.mock('@supabase/supabase-js', () => ({ createClient: (...a: unknown[]) => createClient(...a) }));
vi.mock('@/lib/supabase/client', () => ({ SUPABASE_URL: 'https://x.supabase.co', SUPABASE_KEY: 'anon', supabaseConfigured: true }));
vi.mock('@/lib/push-server', () => ({ pushConfig: () => pushConfig(), sendTo: vi.fn() }));
vi.mock('@/lib/cleanup-server', () => ({ cleanupPhotos: (...a: unknown[]) => cleanupPhotos(...a) }));

const SECRET = 'test-cron-secret-0123456789';
const req = (auth?: string) => new Request('https://app.test/api/keepalive', { headers: auth ? { authorization: auth } : {} });

describe('GET /api/keepalive', () => {
  const saved = process.env.CRON_SECRET;
  beforeEach(() => { createClient.mockReset(); pushConfig.mockReset(); cleanupPhotos.mockReset(); });
  afterEach(() => { if (saved === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = saved; });

  it('returns 500 and does nothing when CRON_SECRET is not set', async () => {
    delete process.env.CRON_SECRET;
    const { GET } = await import('../app/api/keepalive/route');
    const res = await GET(req(`Bearer ${SECRET}`));
    expect(res.status).toBe(500);
    expect(createClient).not.toHaveBeenCalled();
    expect(pushConfig).not.toHaveBeenCalled();
    expect(cleanupPhotos).not.toHaveBeenCalled();
  });

  it('returns 401 and does nothing with no or a wrong token', async () => {
    process.env.CRON_SECRET = SECRET;
    const { GET } = await import('../app/api/keepalive/route');
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req('Bearer wrong'))).status).toBe(401);
    expect(createClient).not.toHaveBeenCalled();
    expect(pushConfig).not.toHaveBeenCalled();
    expect(cleanupPhotos).not.toHaveBeenCalled();
  });

  it('runs with the right token (what Vercel Cron sends)', async () => {
    process.env.CRON_SECRET = SECRET;
    const q = { select: () => q, limit: async () => ({ error: null, data: [] }) };
    createClient.mockReturnValue({ from: () => q });
    pushConfig.mockReturnValue(null);
    const { GET } = await import('../app/api/keepalive/route');
    const res = await GET(req(`Bearer ${SECRET}`));
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});
