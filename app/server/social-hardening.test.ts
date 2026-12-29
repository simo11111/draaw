import { describe, expect, it } from 'vitest';
import { pruneReportHits, readBodyWithCap } from './social';

describe('MD-21 social body cap', () => {
  it('rejects oversized bodies by declared length and by actual length', async () => {
    const declared = new Request('https://api.example.com/social/profile', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'content-length': '999999' },
      body: '{}',
    });
    await expect(readBodyWithCap(declared, 1024)).rejects.toMatchObject({ status: 413 });

    const actual = new Request('https://api.example.com/social/profile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bio: 'x'.repeat(5000) }),
    });
    await expect(readBodyWithCap(actual, 1024)).rejects.toMatchObject({ status: 413 });
  });

  it('parses normal and empty bodies as before', async () => {
    const ok = new Request('https://api.example.com/social/profile', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ bio: 'hi' }),
    });
    await expect(readBodyWithCap(ok, 1024)).resolves.toEqual({ bio: 'hi' });
    const empty = new Request('https://api.example.com/social/profile', { method: 'POST' });
    await expect(readBodyWithCap(empty, 1024)).resolves.toEqual({});
  });
});

describe('MD-21 report limiter pruning', () => {
  it('drops expired entries and bounds the map size', () => {
    const hits = new Map<string, number>([
      ['old', 0],
      ['fresh', 9_500],
    ]);
    pruneReportHits(hits, 10_000, 5_000);
    expect([...hits.keys()]).toEqual(['fresh']);

    const many = new Map<string, number>();
    for (let i = 0; i < 50; i++) many.set(`u${i}`, 10_000);
    pruneReportHits(many, 10_000, 60_000, 10);
    expect(many.size).toBe(10);
    expect(many.has('u49')).toBe(true);
    expect(many.has('u0')).toBe(false);
  });
});
