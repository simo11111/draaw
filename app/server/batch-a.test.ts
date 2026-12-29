import { describe, expect, it, vi } from 'vitest';
import { RoomDO } from './room';
import { LobbyDO } from './lobby';
import { allowedOrigin, rateLimited } from './worker';
import {
  FAIL_SAFE_SETTINGS,
  fetchSystemSettings,
  resetSystemSettingsCache,
} from './systemSettings';
import { RoomEngine, DEFAULT_SETTINGS } from '../src/game/engine';

const ENV = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'test-key' };

describe('MD-20 system settings fail closed', () => {
  it('returns fail-safe defaults when configured but unreadable, then last-known', async () => {
    resetSystemSettingsCache();
    const failing = vi.fn(async () => new Response('nope', { status: 500 }));
    const safe = await fetchSystemSettings(ENV, failing as typeof fetch);
    expect(safe).toEqual(FAIL_SAFE_SETTINGS);
    expect(safe.maintenanceMode).toBe(true);
    expect(safe.registrationsOpen).toBe(false);

    const ok = vi.fn(async () =>
      new Response(JSON.stringify([{ key: 'maintenance_mode', value: false }]), { status: 200 }),
    );
    const live = await fetchSystemSettings(ENV, ok as typeof fetch);
    expect(live.maintenanceMode).toBe(false);

    // Later failure serves the last-known copy, not permissive defaults.
    const again = await fetchSystemSettings(ENV, failing as typeof fetch);
    expect(again.maintenanceMode).toBe(false);
    resetSystemSettingsCache();
  });

  it('keeps plain defaults when unconfigured (local dev)', async () => {
    const settings = await fetchSystemSettings({});
    expect(settings.maintenanceMode).toBe(false);
    expect(settings.registrationsOpen).toBe(true);
  });
});

describe('MD-09 CORS allowlist + edge rate limit', () => {
  it('echoes only the production site and localhost origins', () => {
    expect(allowedOrigin('https://mimo-draw.pages.dev')).toBe('https://mimo-draw.pages.dev');
    expect(allowedOrigin('http://localhost:5173')).toBe('http://localhost:5173');
    expect(allowedOrigin('http://127.0.0.1:8787')).toBe('http://127.0.0.1:8787');
    expect(allowedOrigin('https://evil.example')).toBeNull();
    expect(allowedOrigin('https://mimo-draw.pages.dev.evil.example')).toBeNull();
    expect(allowedOrigin(null)).toBeNull();
  });

  it('uses the ratelimit binding by IP+bucket and degrades gracefully', async () => {
    const request = new Request('https://api.example/room/ABC123', {
      headers: { 'cf-connecting-ip': '203.0.113.7' },
    });
    await expect(rateLimited({} as never, request, 'room')).resolves.toBe(false);
    const limiter = { limit: vi.fn(async () => ({ success: false })) };
    await expect(rateLimited({ RATE_LIMITER: limiter } as never, request, 'room')).resolves.toBe(true);
    expect(limiter.limit).toHaveBeenCalledWith({ key: 'room:203.0.113.7' });
    const broken = { limit: vi.fn(async () => { throw new Error('down'); }) };
    await expect(rateLimited({ RATE_LIMITER: broken } as never, request, 'room')).resolves.toBe(false);
  });
});

function fakeLobbyCtx() {
  const store = new Map<string, unknown>();
  const delay = () => new Promise((resolve) => setTimeout(resolve, 5));
  return {
    store,
    ctx: {
      storage: {
        get: async (key: string) => {
          const value = store.get(key);
          const snapshot = value ? structuredClone(value) : undefined;
          await delay();
          return snapshot;
        },
        put: async (key: string, value: unknown) => {
          await delay();
          store.set(key, structuredClone(value));
        },
      },
      getWebSockets: () => [],
      acceptWebSocket: () => undefined,
    },
  };
}

describe('MD-18 lobby directory serialization', () => {
  it('concurrent registrations do not lose each other', async () => {
    const { ctx } = fakeLobbyCtx();
    const lobby = new LobbyDO(ctx as never);
    const register = (code: string, host: string) =>
      lobby.fetch(
        new Request('https://lobby/register', {
          method: 'POST',
          body: JSON.stringify({ code, name: `Room ${code}`, host, players: 2, maxPlayers: 8 }),
        }),
      );
    await Promise.all([register('AAAA11', 'Alice'), register('BBBB22', 'Bob')]);
    const res = await lobby.fetch(new Request('https://lobby/rooms'));
    const body = (await res.json()) as { rooms: { code: string }[] };
    expect(body.rooms.map((room) => room.code).sort()).toEqual(['AAAA11', 'BBBB22']);
  });
});

function fakeRoomCtx(sockets: unknown[] = []) {
  const alarms: number[] = [];
  const store = new Map<string, unknown>();
  return {
    alarms,
    store,
    ctx: {
      storage: {
        get: async (key: string) => store.get(key),
        put: async (key: string, value: unknown) => void store.set(key, value),
        setAlarm: async (at: number) => void alarms.push(at),
        deleteAll: async () => store.clear(),
      },
      getWebSockets: () => sockets,
      acceptWebSocket: () => undefined,
    },
  };
}

describe('MD-07/MD-08 room alarms and load serialization', () => {
  it('schedules a wake at host-grace expiry in the lobby', async () => {
    const { ctx, alarms } = fakeRoomCtx([{}]);
    const room = new RoomDO(ctx as never, {} as never);
    const engine = new RoomEngine('TEST01', { ...DEFAULT_SETTINGS });
    engine.addPlayer('a', 'Alice', 'fox', { isHost: true });
    engine.addPlayer('b', 'Bob', 'owl');
    engine.removePlayer('a'); // lobby: deleted, grace window starts
    (room as never as { engine: RoomEngine }).engine = engine;
    await (room as never as { scheduleAlarm(): Promise<void> }).scheduleAlarm();
    expect(alarms).toHaveLength(1);
    expect(alarms[0]).toBe(engine.hostGraceUntil + 50);
    // After grace, tick migrates the host to the remaining player.
    engine.tick(engine.hostGraceUntil + 100);
    expect(engine.hostId).toBe('b');
  });

  it('concurrent loadEngine calls share one load', async () => {
    const { ctx, store } = fakeRoomCtx();
    let gets = 0;
    const original = ctx.storage.get;
    ctx.storage.get = async (key: string) => {
      gets += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return original(key);
    };
    void store;
    const room = new RoomDO(ctx as never, {} as never);
    const load = (room as never as { loadEngine(): Promise<unknown> }).loadEngine.bind(room);
    const [one, two] = await Promise.all([load(), load()]);
    expect(one).toBeNull();
    expect(two).toBeNull();
    expect(gets).toBe(5); // one load = 5 storage keys, not two loads
  });
});
