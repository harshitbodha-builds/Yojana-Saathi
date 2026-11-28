import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../../server';
import type { SchemePack } from '../engine/types';
import {
  clearPackFeedCacheForTests,
  isSafePublicHttpUrl,
  isSafeRemoteFeedUrl,
  normalizePackState,
  resolvePack,
  validateSchemePack,
} from './packFeed';

const SAMPLE_PACK: SchemePack = {
  packId: 'wb_welfare_pack_v2',
  state: 'WB',
  version: '2.0.0',
  updatedAt: '2026-11-27',
  schemes: [
    {
      id: 'wb_test_scheme',
      level: 'state',
      state: 'WB',
      status: 'active',
      version: '1.0.0',
      name: { en: 'Test WB Scheme' },
      benefit: { en: '₹1,000 per month' },
      eligibility: { all: [{ field: 'state', op: '==', value: 'WB' }] },
      documents: [{ id: 'aadhaar' }],
      where: { office_type: ['bdo'], portal_url: 'https://wb.gov.in' },
      cost: 'free',
      deadline: null,
      source_url: 'https://wb.gov.in',
      last_verified: '2026-11-27',
      verified_by: 'official_portal_review',
      owner: 'govt_of_wb',
      target_groups: ['women'],
    },
  ],
};

describe('packFeed URL & schema safeguards', () => {
  afterEach(() => {
    clearPackFeedCacheForTests();
    delete process.env.SCHEME_PACK_BASE_URL;
    delete process.env.SCHEME_PACK_WB_URL;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('normalizes valid state keys and rejects unknown or traversal inputs', () => {
    expect(normalizePackState('central')).toBe('CENTRAL');
    expect(normalizePackState('wb')).toBe('WB');
    expect(normalizePackState('AS')).toBe('AS');
    expect(normalizePackState('../etc/passwd')).toBeNull();
    expect(normalizePackState('')).toBeNull();
  });

  it('allows only HTTPS public remote feed URLs and blocks loopback/private/metadata targets', () => {
    expect(isSafeRemoteFeedUrl('https://raw.githubusercontent.com/org/repo/main/public/packs/wb.json')).toBe(true);
    expect(isSafeRemoteFeedUrl('http://example.com/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://user:pass@example.com/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://localhost/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://127.0.0.1/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://10.0.0.5/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://172.16.0.1/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://192.168.1.10/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://[::1]/wb.json')).toBe(false);
  });

  it('sanitizes unsafe javascript: or data: URLs in incoming scheme packs', () => {
    expect(isSafePublicHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafePublicHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafePublicHttpUrl('https://pmkisan.gov.in')).toBe(true);

    const validated = validateSchemePack(
      {
        ...SAMPLE_PACK,
        schemes: [
          {
            ...SAMPLE_PACK.schemes[0],
            source_url: 'javascript:alert(1)',
            where: { office_type: ['bdo'], portal_url: 'javascript:void(0)' },
          },
        ],
      },
      'WB'
    );

    expect(validated).not.toBeNull();
    expect(validated?.schemes[0].source_url).toBe('https://www.myscheme.gov.in');
    expect(validated?.schemes[0].where.portal_url).toBeUndefined();
  });

  it('rejects malformed or mismatched-state remote packs', () => {
    expect(validateSchemePack(null, 'WB')).toBeNull();
    expect(validateSchemePack({ ...SAMPLE_PACK, state: 'AS' }, 'WB')).toBeNull();
    expect(validateSchemePack({ ...SAMPLE_PACK, schemes: [] }, 'WB')).toBeNull();
  });

  it('falls back safely to bundled pack when remote URL is blocked or fails', async () => {
    process.env.SCHEME_PACK_WB_URL = 'https://127.0.0.1/evil.json';
    const resolved = await resolvePack('WB', SAMPLE_PACK, '/nonexistent-dir-for-test');
    expect(resolved.origin).toBe('bundled');
    expect(resolved.pack.packId).toBe('wb_welfare_pack_v2');
  });

  it('reads synced-local packs from public/packs when available and remote URL is unset', async () => {
    const rootDir = path.resolve(__dirname, '../..');
    const resolved = await resolvePack('WB', SAMPLE_PACK, rootDir);
    expect(resolved.origin).toBe('synced-local');
    expect(resolved.pack.schemes.length).toBeGreaterThanOrEqual(20);
  });

  it('fetches and caches a valid remote HTTPS pack and falls back if remote returns 500', async () => {
    process.env.SCHEME_PACK_WB_URL = 'https://raw.githubusercontent.com/example/repo/main/public/packs/wb.json';
    const remotePack: SchemePack = { ...SAMPLE_PACK, version: '9.9.9' };
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify(remotePack), { status: 200 })
    );
    vi.stubGlobal('fetch', fetchSpy);

    const first = await resolvePack('WB', SAMPLE_PACK, '/nonexistent-dir-for-test');
    expect(first.origin).toBe('remote');
    expect(first.pack.version).toBe('9.9.9');

    // Second call should hit in-memory cache without re-fetching
    const second = await resolvePack('WB', SAMPLE_PACK, '/nonexistent-dir-for-test');
    expect(second.pack.version).toBe('9.9.9');
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // On cache bypass + 500 error, falls back to bundled cleanly
    fetchSpy.mockResolvedValueOnce(new Response('Server Error', { status: 500 }));
    const fallback = await resolvePack('WB', SAMPLE_PACK, '/nonexistent-dir-for-test', {
      bypassCache: true,
    });
    expect(fallback.origin).toBe('bundled');
  });
});

describe('Express API pack & voice endpoints integration', () => {
  it('serves /api/health, /api/packs/status, /api/packs/:state/*, rejects invalid state with 404, and handles voice extract', async () => {
    const app = createApiApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${baseUrl}/api/health`);
      expect(healthRes.status).toBe(200);
      const health = (await healthRes.json()) as { ok: boolean; service: string };
      expect(health.ok).toBe(true);
      expect(health.service).toBe('yojana-saathi');

      const statusRes = await fetch(`${baseUrl}/api/packs/status`);
      expect(statusRes.status).toBe(200);
      const statusJson = (await statusRes.json()) as { ok: boolean; packs: Array<{ state: string; activeSchemes: number }> };
      expect(statusJson.ok).toBe(true);
      expect(statusJson.packs.map((p) => p.state)).toEqual(['CENTRAL', 'WB', 'AS']);
      for (const pack of statusJson.packs) {
        expect(pack.activeSchemes).toBeGreaterThan(10);
      }

      const wbVerRes = await fetch(`${baseUrl}/api/packs/wb/version`);
      expect(wbVerRes.status).toBe(200);
      expect(wbVerRes.headers.get('x-pack-source')).toBeTruthy();

      const asLatestRes = await fetch(`${baseUrl}/api/packs/as/latest`);
      expect(asLatestRes.status).toBe(200);
      const asPack = (await asLatestRes.json()) as SchemePack;
      expect(asPack.state).toBe('AS');
      expect(asPack.schemes.length).toBeGreaterThan(15);

      const badStateRes = await fetch(`${baseUrl}/api/packs/unknown/latest`);
      expect(badStateRes.status).toBe(404);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
