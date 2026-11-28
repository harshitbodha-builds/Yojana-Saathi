import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateProfileAgainstPack } from '../engine/rulesEngine';
import type { CitizenProfile, RuleNode, SchemePack } from '../engine/types';
import documentsCatalog from './documents_catalog.json';
import fieldsCatalog from './fields.json';
import groupsCatalog from './groups.json';
import {
  buildSchemeFromCandidate,
  bumpPatchVersion,
  isDuplicateSchemeTitle,
  mergeLiveCandidatesIntoPacks,
  type FeedStateKey,
  type LiveSchemeCandidate,
} from './liveGovernmentFeed';
import { isSafePublicHttpUrl, validateSchemePack } from './packFeed';

const VALID_FIELD_IDS = new Set(fieldsCatalog.map((f) => f.id));
const VALID_DOC_IDS = new Set(documentsCatalog.map((d) => d.id));
const VALID_GROUP_IDS = new Set(groupsCatalog.map((g) => g.id));

function makeProfile(overrides: Partial<CitizenProfile> = {}): CitizenProfile {
  return {
    id: 'test-profile',
    name_or_nickname: 'Test Citizen',
    relation: 'self',
    documents_held: [],
    group_tags: [],
    created_at: '2026-11-28',
    updated_at: '2026-11-28',
    ...overrides,
  };
}

function collectRuleFields(node: RuleNode): string[] {
  if ('field' in node) return [node.field];
  if ('all' in node) return node.all.flatMap(collectRuleFields);
  if ('any' in node) return node.any.flatMap(collectRuleFields);
  if ('not' in node) return collectRuleFields(node.not);
  return [];
}

function makeBasePacks(): Record<FeedStateKey, SchemePack> {
  return {
    CENTRAL: {
      packId: 'central_welfare_pack_v2',
      state: 'CENTRAL',
      version: '2.0.0',
      updatedAt: '2026-11-27',
      schemes: [
        {
          id: 'central_pm_kisan',
          level: 'central',
          state: null,
          status: 'active',
          version: '2.0.0',
          name: { en: 'PM-KISAN (Pradhan Mantri Kisan Samman Nidhi)' },
          benefit: { en: '₹6,000/year for farmers' },
          eligibility: { all: [{ field: 'occupation', op: '==', value: 'farmer' }] },
          documents: [{ id: 'aadhaar' }],
          where: { office_type: ['csc'], portal_url: 'https://pmkisan.gov.in' },
          cost: 'free',
          deadline: null,
          source_url: 'https://pmkisan.gov.in',
          last_verified: '2026-11-27',
          verified_by: 'official_portal_review',
          owner: 'ministry_of_agriculture',
          target_groups: ['farmers'],
        },
      ],
    },
    WB: {
      packId: 'wb_welfare_pack_v2',
      state: 'WB',
      version: '2.0.0',
      updatedAt: '2026-11-27',
      schemes: [
        {
          id: 'wb_kanyashree',
          level: 'state',
          state: 'WB',
          status: 'active',
          version: '2.0.0',
          name: { en: 'Kanyashree Prakalpa' },
          benefit: { en: 'Scholarship for adolescent girls' },
          eligibility: { all: [{ field: 'state', op: '==', value: 'WB' }] },
          documents: [{ id: 'aadhaar' }],
          where: { office_type: ['bdo'], portal_url: 'https://wbkanyashree.gov.in' },
          cost: 'free',
          deadline: null,
          source_url: 'https://wbkanyashree.gov.in',
          last_verified: '2026-11-27',
          verified_by: 'official_portal_review',
          owner: 'govt_of_wb',
          target_groups: ['adolescent_girls'],
        },
      ],
    },
    AS: {
      packId: 'as_welfare_pack_v2',
      state: 'AS',
      version: '2.0.0',
      updatedAt: '2026-11-27',
      schemes: [
        {
          id: 'as_nijut_moina',
          level: 'state',
          state: 'AS',
          status: 'active',
          version: '2.0.0',
          name: { en: 'Nijut Moina Scheme' },
          benefit: { en: 'Monthly stipend for girl students' },
          eligibility: { all: [{ field: 'state', op: '==', value: 'AS' }] },
          documents: [{ id: 'aadhaar' }],
          where: { office_type: ['csc'], portal_url: 'https://assam.gov.in' },
          cost: 'free',
          deadline: null,
          source_url: 'https://assam.gov.in',
          last_verified: '2026-11-27',
          verified_by: 'official_portal_review',
          owner: 'govt_of_assam',
          target_groups: ['students'],
        },
      ],
    },
  };
}

describe('liveGovernmentFeed deduplication & merge lifecycle', () => {
  it('bumps patch versions cleanly', () => {
    expect(bumpPatchVersion('2.0.0')).toBe('2.0.1');
    expect(bumpPatchVersion('2.0.9')).toBe('2.0.10');
    expect(bumpPatchVersion('invalid')).toBe('2.0.1');
  });

  it('detects exact, fuzzy, and distinctive proper-noun duplicates without false positives', () => {
    const base = makeBasePacks();
    expect(isDuplicateSchemeTitle('Kanyashree Prakalpa', base.WB.schemes)).toBe(true);
    expect(isDuplicateSchemeTitle('Kanyashree Scheme - West Bengal', base.WB.schemes)).toBe(true);
    expect(isDuplicateSchemeTitle('Mukhya Mantrir Nijut Moina Aasoni', base.AS.schemes)).toBe(true);
    expect(isDuplicateSchemeTitle('Banglashree for MSMEs', base.WB.schemes)).toBe(false);
    expect(isDuplicateSchemeTitle('Arundhati Gold Scheme', base.AS.schemes)).toBe(false);
  });

  it('adds newly discovered schemes, bumps pack version, and skips discontinued hints', () => {
    const base = makeBasePacks();
    const candidates: LiveSchemeCandidate[] = [
      {
        title: 'Disability Pension - West Bengal',
        summary: 'Monthly pension for persons with disabilities in West Bengal',
        portalUrl: 'https://www.myscheme.gov.in/search?keyword=Disability%20Pension',
        stateKey: 'WB',
        sourceName: 'myscheme.gov.in (West Bengal)',
      },
      {
        title: 'Old Discontinued Test Scheme',
        summary: 'This scheme was discontinued permanently',
        portalUrl: 'https://www.myscheme.gov.in/search?keyword=Old',
        stateKey: 'WB',
        sourceName: 'myscheme.gov.in (West Bengal)',
        discontinuedHint: true,
      },
      {
        title: 'Arundhati Gold Scheme',
        summary: 'Financial assistance for brides in Assam',
        portalUrl: 'https://www.myscheme.gov.in/search?keyword=Arundhati',
        stateKey: 'AS',
        sourceName: 'myscheme.gov.in (Assam)',
      },
    ];

    const res = mergeLiveCandidatesIntoPacks(base, candidates, ['myscheme.gov.in'], {
      today: '2026-11-28',
    });

    expect(res.added).toHaveLength(2);
    expect(res.packs.WB.version).toBe('2.0.1');
    expect(res.packs.WB.updatedAt).toBe('2026-11-28');
    expect(res.packs.AS.version).toBe('2.0.1');
    expect(res.packs.CENTRAL.version).toBe('2.0.0'); // unchanged
  });

  it('closes vanished auto-synced schemes and reactivates them if they return, while never closing curated bundled schemes', () => {
    const base = makeBasePacks();
    const firstSync = mergeLiveCandidatesIntoPacks(
      base,
      [
        {
          title: 'West Bengal Artisans Financial Benefit Scheme',
          summary: 'Support for artisans in West Bengal',
          portalUrl: 'https://www.myscheme.gov.in/search?keyword=Artisans',
          stateKey: 'WB',
          sourceName: 'myscheme.gov.in (West Bengal)',
        },
      ],
      ['myscheme.gov.in (West Bengal)'],
      { today: '2026-11-28' }
    );

    const addedId = firstSync.added[0];
    expect(addedId).toBeTruthy();

    // Next sync: WB feed returns a DIFFERENT scheme, so Artisans vanished
    const secondSync = mergeLiveCandidatesIntoPacks(
      firstSync.packs,
      [
        {
          title: 'West Bengal Migrant Workers Welfare Scheme',
          summary: 'Welfare support for migrant workers',
          portalUrl: 'https://www.myscheme.gov.in/search?keyword=Migrant',
          stateKey: 'WB',
          sourceName: 'myscheme.gov.in (West Bengal)',
        },
      ],
      ['myscheme.gov.in (West Bengal)'],
      { today: '2026-11-29' }
    );

    expect(secondSync.closed).toContain(addedId);
    expect(secondSync.packs.WB.schemes.find((s) => s.id === addedId)?.status).toBe('closed');
    // Curated bundled Kanyashree must remain active
    expect(secondSync.packs.WB.schemes.find((s) => s.id === 'wb_kanyashree')?.status).toBe('active');

    // Verify rulesEngine automatically hides the closed scheme from active evaluations
    const wbProfile = makeProfile({
      id: 'p1',
      name_or_nickname: 'Test',
      state: 'WB',
      is_artisan: true,
      has_bank_account: true,
      updated_at: '2026-11-29',
    });
    const evals = evaluateProfileAgainstPack(secondSync.packs.WB.schemes, wbProfile);
    expect(evals.some((e) => e.scheme.id === addedId)).toBe(false);

    // Third sync: Artisans returns -> should reactivate!
    const thirdSync = mergeLiveCandidatesIntoPacks(
      secondSync.packs,
      [
        {
          title: 'West Bengal Artisans Financial Benefit Scheme',
          summary: 'Support for artisans in West Bengal',
          portalUrl: 'https://www.myscheme.gov.in/search?keyword=Artisans',
          stateKey: 'WB',
          sourceName: 'myscheme.gov.in (West Bengal)',
        },
      ],
      ['myscheme.gov.in (West Bengal)'],
      { today: '2026-11-30' }
    );

    expect(thirdSync.reactivated).toContain(addedId);
    expect(thirdSync.packs.WB.schemes.find((s) => s.id === addedId)?.status).toBe('active');
  });

  it('does NOT close auto-synced schemes during an upstream outage (empty feed)', () => {
    const base = makeBasePacks();
    const first = mergeLiveCandidatesIntoPacks(
      base,
      [
        {
          title: 'Biponi Scheme',
          summary: 'Assam marketing support',
          portalUrl: 'https://www.myscheme.gov.in/search?keyword=Biponi',
          stateKey: 'AS',
          sourceName: 'myscheme.gov.in (Assam)',
        },
      ],
      ['myscheme.gov.in (Assam)'],
      { today: '2026-11-28' }
    );

    const outage = mergeLiveCandidatesIntoPacks(first.packs, [], [], { today: '2026-11-29' });
    expect(outage.closed).toHaveLength(0);
    expect(outage.packs.AS.schemes.find((s) => s.id === first.added[0])?.status).toBe('active');
  });

  it('generates catalog-valid fields, document IDs, and target groups for every category type', () => {
    const samples: LiveSchemeCandidate[] = [
      {
        title: 'Widow Pension - West Bengal',
        summary: 'Pension for widows in West Bengal',
        portalUrl: 'https://www.myscheme.gov.in/search?keyword=Widow',
        stateKey: 'WB',
        sourceName: 'myscheme.gov.in',
      },
      {
        title: 'Disability Pension - West Bengal',
        summary: 'Pension for persons with disability',
        portalUrl: 'https://www.myscheme.gov.in/search?keyword=Disability',
        stateKey: 'WB',
        sourceName: 'myscheme.gov.in',
      },
      {
        title: 'Combined Merit Scholarship',
        summary: 'Scholarship for college students in Assam',
        portalUrl: 'https://www.myscheme.gov.in/search?keyword=Merit',
        stateKey: 'AS',
        sourceName: 'myscheme.gov.in',
      },
      {
        title: 'Distribution Of Tractor Unit Under CMSGUY',
        summary: 'Subsidy for farmers in Assam',
        portalUrl: 'https://www.myscheme.gov.in/search?keyword=Tractor',
        stateKey: 'AS',
        sourceName: 'myscheme.gov.in',
      },
    ];

    for (const sample of samples) {
      const scheme = buildSchemeFromCandidate(sample, '2026-11-28');
      for (const field of collectRuleFields(scheme.eligibility)) {
        expect(VALID_FIELD_IDS.has(field), `Invalid field "${field}" in ${scheme.id}`).toBe(true);
      }
      for (const doc of scheme.documents) {
        const ids = 'id' in doc ? [doc.id] : doc.any_of;
        for (const id of ids) {
          expect(VALID_DOC_IDS.has(id), `Invalid document ID "${id}" in ${scheme.id}`).toBe(true);
        }
      }
      for (const group of scheme.target_groups) {
        expect(VALID_GROUP_IDS.has(group), `Invalid target_group "${group}" in ${scheme.id}`).toBe(true);
      }
    }
  });
});

describe('Generated public/packs/*.json full integrity audit', () => {
  const packsDir = path.resolve(__dirname, '../../public/packs');
  const states: FeedStateKey[] = ['CENTRAL', 'WB', 'AS'];

  it('validates every single scheme across central.json, wb.json, and as.json against catalogs, URL safety, and rulesEngine', () => {
    const allSchemes = [];
    const seenIds = new Set<string>();

    for (const stateKey of states) {
      const filePath = path.join(packsDir, `${stateKey.toLowerCase()}.json`);
      expect(fs.existsSync(filePath), `Missing ${filePath}`).toBe(true);

      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const validated = validateSchemePack(raw, stateKey);
      expect(validated, `Pack ${stateKey} failed schema validation`).not.toBeNull();

      for (const scheme of validated!.schemes) {
        expect(seenIds.has(scheme.id), `Duplicate scheme ID: ${scheme.id}`).toBe(false);
        seenIds.add(scheme.id);

        expect(isSafePublicHttpUrl(scheme.source_url), `Unsafe source_url in ${scheme.id}`).toBe(true);
        if (scheme.where.portal_url) {
          expect(isSafePublicHttpUrl(scheme.where.portal_url), `Unsafe portal_url in ${scheme.id}`).toBe(true);
        }

        for (const field of collectRuleFields(scheme.eligibility)) {
          expect(VALID_FIELD_IDS.has(field), `Unknown field "${field}" in ${scheme.id}`).toBe(true);
        }
        for (const doc of scheme.documents) {
          const ids = 'id' in doc ? [doc.id] : doc.any_of;
          for (const id of ids) {
            expect(VALID_DOC_IDS.has(id), `Unknown document ID "${id}" in ${scheme.id}`).toBe(true);
          }
        }
        for (const group of scheme.target_groups) {
          expect(VALID_GROUP_IDS.has(group), `Unknown target_group "${group}" in ${scheme.id}`).toBe(true);
        }

        allSchemes.push(scheme);
      }
    }

    expect(allSchemes.length).toBeGreaterThanOrEqual(56);

    // Evaluate every scheme cleanly against diverse citizen profiles
    const testProfiles: CitizenProfile[] = [
      makeProfile({ id: '1', name_or_nickname: 'Empty' }),
      makeProfile({ id: '2', name_or_nickname: 'WB Woman', state: 'WB', gender: 'female', age: 32, income_band: 1, has_bank_account: true }),
      makeProfile({ id: '3', name_or_nickname: 'WB Widow', state: 'WB', gender: 'female', marital_status: 'widow', age: 50, has_bank_account: true }),
      makeProfile({ id: '4', name_or_nickname: 'AS Farmer', state: 'AS', occupation: 'farmer', owns_land: true, has_bank_account: true }),
      makeProfile({ id: '5', name_or_nickname: 'AS Student', state: 'AS', gender: 'female', age: 19, is_student: true, has_bank_account: true }),
      makeProfile({ id: '6', name_or_nickname: 'WB Disabled Senior', state: 'WB', age: 65, is_disabled: true, has_bank_account: true }),
    ];

    for (const profile of testProfiles) {
      const results = evaluateProfileAgainstPack(allSchemes, profile);
      expect(results.length).toBeGreaterThan(0);
    }
  });
});
