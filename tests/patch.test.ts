import { describe, expect, it } from 'vitest';
import { makePatch, mergePatch } from '@/lib/store';

describe('trip patches (so two people editing at once don\'t overwrite each other)', () => {
  const prev = { name: 'Japan', budget: 100, plan: [{ id: 'a', t: 'A' }, { id: 'b', t: 'B' }], journal: { d1: 'x' } };

  it('sends only what changed', () => {
    expect(makePatch(prev, structuredClone(prev))).toBeNull();
    const p = makePatch(prev, { ...prev, budget: 200, plan: [{ id: 'b', t: 'B2' }, { id: 'c', t: 'C' }], journal: { d1: 'x', d2: 'y' } })!;
    expect(p.set).toEqual({ budget: 200 });
    expect(p.lists.plan).toEqual({ upd: [{ id: 'b', t: 'B2' }, { id: 'c', t: 'C' }], del: ['a'] });
    expect(p.journal).toEqual({ upd: { d2: 'y' }, del: [] });
  });

  it('merges queued patches, later change wins', () => {
    const a = { set: { budget: 1 }, lists: { plan: { upd: [{ id: 'x', t: 1 }], del: ['y'] } } };
    const b = { set: { budget: 2, name: 'N' }, lists: { plan: { upd: [{ id: 'y', t: 2 }], del: ['x'] } } };
    const m = mergePatch(a, b);
    expect(m.set).toEqual({ budget: 2, name: 'N' });
    expect(m.lists.plan).toEqual({ upd: [{ id: 'y', t: 2 }], del: ['x'] });
  });
});
