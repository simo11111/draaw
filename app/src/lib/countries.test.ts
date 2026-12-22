import { describe, expect, it } from 'vitest';
import { COUNTRY_CODES, countryName, normalizeCountryCode } from './countries';

describe('country codes', () => {
  it('only contains unique uppercase ISO alpha-2 codes', () => {
    expect(new Set(COUNTRY_CODES).size).toBe(COUNTRY_CODES.length);
    for (const code of COUNTRY_CODES) expect(code).toMatch(/^[A-Z]{2}$/);
    expect(COUNTRY_CODES).toContain('MA');
    expect(COUNTRY_CODES).toContain('FR');
    expect(COUNTRY_CODES).toContain('US');
  });

  it('normalizes valid codes and rejects anything the database would refuse', () => {
    expect(normalizeCountryCode('ma')).toBe('MA');
    expect(normalizeCountryCode(' Fr ')).toBe('FR');
    expect(normalizeCountryCode('Morocco')).toBeNull();
    expect(normalizeCountryCode('M')).toBeNull();
    expect(normalizeCountryCode('')).toBeNull();
    expect(normalizeCountryCode(null)).toBeNull();
  });

  it('turns a code into a readable name', () => {
    expect(countryName('FR')).toBe('France');
    expect(countryName('not-a-code')).toBe('');
  });
});
