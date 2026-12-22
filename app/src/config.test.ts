import { describe, expect, it } from 'vitest';
import { isServerSupabaseKey } from './config';

function jwt(payload: Record<string, unknown>): string {
  const encode = (value: Record<string, unknown>) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

describe('Supabase key safety', () => {
  it('accepts publishable and legacy anon keys', () => {
    expect(isServerSupabaseKey('sb_publishable_abc')).toBe(false);
    expect(isServerSupabaseKey(jwt({ role: 'anon' }))).toBe(false);
  });

  it('rejects secret and service-role keys', () => {
    expect(isServerSupabaseKey('sb_secret_abc')).toBe(true);
    expect(isServerSupabaseKey(jwt({ role: 'service_role' }))).toBe(true);
  });

  it('ignores empty and malformed values', () => {
    expect(isServerSupabaseKey(undefined)).toBe(false);
    expect(isServerSupabaseKey('')).toBe(false);
    expect(isServerSupabaseKey('not-a-jwt')).toBe(false);
    expect(isServerSupabaseKey('a.b.c')).toBe(false);
  });
});
