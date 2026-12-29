import { describe, expect, it } from 'vitest';
import { periodKeyFor } from './supabase';

describe('MD-22 rankings period keys (match migration 0036)', () => {
  it('keys weekly by ISO week, monthly by month, others all-time', () => {
    expect(periodKeyFor('weekly', new Date('2026-12-29T12:00:00Z'))).toBe('2026-W53');
    expect(periodKeyFor('weekly', new Date('2027-01-01T12:00:00Z'))).toBe('2026-W53');
    expect(periodKeyFor('monthly', new Date('2026-12-29T12:00:00Z'))).toBe('2026-12');
    expect(periodKeyFor('global', new Date('2026-12-29T12:00:00Z'))).toBe('all');
    expect(periodKeyFor('season', new Date('2026-12-29T12:00:00Z'))).toBe('all');
  });
});
