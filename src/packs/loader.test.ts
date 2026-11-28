import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SchemePack } from '../engine/types';

const mockCache = new Map<string, SchemePack>();

vi.mock('../storage/db', () => ({
  getCachedPack: vi.fn(async (packId: string) => mockCache.get(packId)),
  saveCachedPack: vi.fn(async (pack: SchemePack) => {
    mockCache.set(pack.packId, pack);
  }),
  listCustomSchemes: vi.fn(async () => []),
}));

import { getBundledPacks, loadAllPacksWithOfflineCache } from './loader';

describe('loader offline cache & sync behavior', () => {
  afterEach(() => {
    mockCache.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('preserves a newer synced pack in IndexedDB when offline instead of overwriting with older bundled pack', async () => {
    const bundled = getBundledPacks();
    const central = bundled.find((p) => p.state === 'CENTRAL')!;

    const newerCachedPack: SchemePack = {
      ...central,
      version: '2.0.5',
      updatedAt: '2026-12-01',
      schemes: [
        ...central.schemes,
        {
          ...central.schemes[0],
          id: 'central_newer_cached_test',
          name: { en: 'Newer Cached Central Scheme' },
        },
      ],
    };
    mockCache.set(central.packId, newerCachedPack);

    const res = await loadAllPacksWithOfflineCache(false);
    expect(res.source).toBe('cache');
    expect(res.schemes.some((s) => s.id === 'central_newer_cached_test')).toBe(true);
    expect(mockCache.get(central.packId)?.version).toBe('2.0.5');
  });

  it('triggers POST /api/packs/refresh when forceRefresh=true and reports remote X-Pack-Source', async () => {
    const bundled = getBundledPacks();
    const byKey: Record<string, SchemePack> = {
      central: { ...bundled.find((p) => p.state === 'CENTRAL')!, version: '2.1.0' },
      wb: { ...bundled.find((p) => p.state === 'WB')!, version: '2.1.0' },
      as: { ...bundled.find((p) => p.state === 'AS')!, version: '2.1.0' },
    };

    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/packs/refresh' && init?.method === 'POST') {
        return new Response(JSON.stringify({ ok: true, refreshed: true }), { status: 200 });
      }
      const match = /^\/api\/packs\/(central|wb|as)\/latest$/.exec(url);
      if (match) {
        return new Response(JSON.stringify(byKey[match[1]]), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'X-Pack-Source': 'remote',
          },
        });
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await loadAllPacksWithOfflineCache(true, true);
    expect(res.source).toBe('remote');
    expect(fetchMock).toHaveBeenCalledWith('/api/packs/refresh', { method: 'POST' });
    expect(mockCache.get(byKey.central.packId)?.version).toBe('2.1.0');
  });

  it('falls back cleanly to cached/bundled packs when network requests fail', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new Error('Network down');
    }));

    const res = await loadAllPacksWithOfflineCache(true, false);
    expect(res.packs).toHaveLength(3);
    expect(res.schemes.length).toBeGreaterThanOrEqual(50);
  });
});
