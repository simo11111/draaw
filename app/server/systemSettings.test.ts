import { describe, expect, it } from 'vitest';
import { sanitizeSystemSettings, SYSTEM_DEFAULTS } from './systemSettings';

describe('sanitizeSystemSettings (admin-editable flags)', () => {
  it('keeps the new boolean feature switches as booleans only', () => {
    const out = sanitizeSystemSettings({
      friendRequestNotifications: false,
      profileLikesEnabled: false,
      achievementsEnabled: false,
      roomInvitesEnabled: 0,
      guestPlayEnabled: 'yes',
    });
    expect(out.friendRequestNotifications).toBe(false);
    expect(out.profileLikesEnabled).toBe(false);
    expect(out.achievementsEnabled).toBe(false);
    expect(out.roomInvitesEnabled).toBeUndefined();
    expect(out.guestPlayEnabled).toBeUndefined();
  });

  it('clamps the saved-drawings limits into range', () => {
    expect(sanitizeSystemSettings({ savedDrawingsMax: 99 }).savedDrawingsMax).toBe(10);
    expect(sanitizeSystemSettings({ savedDrawingsMax: 0 }).savedDrawingsMax).toBe(1);
    expect(sanitizeSystemSettings({ vipSavedDrawingsMax: 500 }).vipSavedDrawingsMax).toBe(30);
  });

  it('filters VIP entry sounds to the known list and keeps defaults sane', () => {
    const out = sanitizeSystemSettings({ vipEntrySoundsAllowed: ['chime', 'bogus', 'sparkle'] });
    expect(out.vipEntrySoundsAllowed).toEqual(['chime', 'sparkle']);
    expect(sanitizeSystemSettings({ vipEntrySoundsAllowed: ['bogus'] }).vipEntrySoundsAllowed).toEqual(SYSTEM_DEFAULTS.vipEntrySoundsAllowed);
    expect(SYSTEM_DEFAULTS.vipEntrySoundsAllowed).toContain('fanfare');
  });

  it('accepts the support contact string and ignores unknown keys', () => {
    const out = sanitizeSystemSettings({ supportContact: 'help@mimo.example', evilKey: true });
    expect(out.supportContact).toBe('help@mimo.example');
    expect((out as Record<string, unknown>).evilKey).toBeUndefined();
  });

  it('allows the new forest/ice room themes', () => {
    const out = sanitizeSystemSettings({ vipRoomThemesAllowed: ['forest', 'ice', 'bogus'] });
    expect(out.vipRoomThemesAllowed).toEqual(['forest', 'ice']);
  });
});
