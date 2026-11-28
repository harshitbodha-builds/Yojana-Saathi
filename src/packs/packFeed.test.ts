import { afterEach, describe, expect, it } from 'vitest';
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
  });

  it('normalizes valid state keys and rejects unknown ones', () => {
    expect(normalizePackState('central')).toBe('CENTRAL');
    expect(normalizePackState('wb')).toBe('WB');
    expect(normalizePackState('AS')).toBe('AS');
    expect(normalizePackState('../etc/passwd')).toBeNull();
  });

  it('allows only HTTPS public remote feed URLs and blocks loopback/private/metadata targets', () => {
    expect(isSafeRemoteFeedUrl('https://raw.githubusercontent.com/org/repo/main/public/packs/wb.json')).toBe(true);
    expect(isSafeRemoteFeedUrl('http://example.com/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://localhost/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://127.0.0.1/wb.json')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://169.254.169.254/latest/meta-data/')).toBe(false);
    expect(isSafeRemoteFeedUrl('https://10.0.0.5/wb.json')).toBe(false);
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

  it('falls back safely to bundled pack when remote URL is unset or invalid', async () => {
    process.env.SCHEME_PACK_WB_URL = 'https://127.0.0.1/evil.json';
    const resolved = await resolvePack('WB', SAMPLE_PACK, '/nonexistent-dir-for-test');
    expect(resolved.origin).toBe('bundled');
    expect(resolved.pack.packId).toBe('wb_welfare_pack_v2');
  });
});
