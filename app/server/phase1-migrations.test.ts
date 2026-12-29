import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Static regression checks for the Phase 1 migration and CI gate. These do
// not touch any database; they pin the exact protections MD-02/MD-04/MD-14
// require so a later edit cannot silently drop them.
const migration = readFileSync(
  new URL('../supabase/migrations/0033_phase1_rls_and_word_secrecy.sql', import.meta.url),
  'utf8',
).toLowerCase();
const ci = readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8');
const deploy = readFileSync(
  new URL('../../.github/workflows/deploy-mimo-draw-worker.yml', import.meta.url),
  'utf8',
);

describe('MD-02 profile_likes / profile_drawings RLS', () => {
  it('enables RLS and revokes all client access (Worker service role only)', () => {
    expect(migration).toContain('alter table public.profile_likes enable row level security');
    expect(migration).toContain('alter table public.profile_drawings enable row level security');
    expect(migration).toContain('revoke all on public.profile_likes from anon, authenticated');
    expect(migration).toContain('revoke all on public.profile_drawings from anon, authenticated');
    expect(migration).not.toMatch(/grant .* on public\.profile_(likes|drawings) to (anon|authenticated)/);
  });
});

describe('MD-04 word dictionary secrecy', () => {
  it('removes client read access to the secret words table', () => {
    expect(migration).toContain('drop policy if exists "words read" on public.words');
    expect(migration).toContain('revoke all on public.words from anon, authenticated');
    expect(migration).not.toMatch(/grant .* on public\.words to (anon|authenticated)/);
  });
});

describe('MD-14 CI gate before production deploy', () => {
  it('runs typecheck, tests and builds on pull requests', () => {
    expect(ci).toContain('pull_request:');
    expect(ci).toContain('npm run typecheck');
    expect(ci).toContain('npm test');
    expect(ci).toContain('npm run build');
    expect(ci).toContain('npm run worker:bundle');
  });

  it('gates the deploy job on CI and installs the secret before deploying', () => {
    expect(deploy).toContain('uses: ./.github/workflows/ci.yml');
    expect(deploy).toContain('needs: verify');
    expect(deploy.indexOf('wrangler secret put')).toBeLessThan(deploy.indexOf('wrangler deploy'));
    expect(deploy).toContain('environment: production');
  });
});
