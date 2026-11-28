import { describe, expect, it } from 'vitest';
import {
  computeGroupTags,
  documentGap,
  evalRule,
  evaluateProfileAgainstPack,
  evaluateScheme,
  isSchemeStale,
  nextQuestion,
  resolveSchemeDocuments,
  runSchemeTests,
} from './rulesEngine';
import type { RuleNode, Scheme } from './types';
import samplePacks from '../packs/sample_packs.json';
import fieldsCatalog from '../packs/fields.json';
import documentsCatalog from '../packs/documents_catalog.json';
import groupsCatalog from '../packs/groups.json';
import { sanitizeProfileForStorage } from '../storage/db';

function collectRuleFields(node: RuleNode, acc: Set<string>): void {
  if ('field' in node) {
    acc.add(node.field);
    return;
  }
  if ('all' in node) {
    for (const child of node.all) collectRuleFields(child, acc);
  } else if ('any' in node) {
    for (const child of node.any) collectRuleFields(child, acc);
  } else if ('not' in node) {
    collectRuleFields(node.not, acc);
  }
}

describe('Three-valued rules engine & operators', () => {
  it('supports ==, !=, >=, <=, >, <, in, and contains (array & string)', () => {
    expect(evalRule({ field: 'age', op: '>=', value: 60 }, { age: 60 }).status).toBe('yes');
    expect(evalRule({ field: 'age', op: '>', value: 60 }, { age: 60 }).status).toBe('no');
    expect(evalRule({ field: 'age', op: '<=', value: 25 }, { age: 25 }).status).toBe('yes');
    expect(evalRule({ field: 'age', op: '<', value: 25 }, { age: 25 }).status).toBe('no');
    expect(evalRule({ field: 'state', op: '!=', value: 'WB' }, { state: 'AS' }).status).toBe('yes');
    expect(evalRule({ field: 'income_band', op: 'in', value: [1, 2] }, { income_band: 2 }).status).toBe('yes');
    expect(evalRule({ field: 'income_band', op: 'in', value: [1, 2] }, { income_band: 3 }).status).toBe('no');
    expect(evalRule({ field: 'group_tags', op: 'contains', value: 'farmers' }, { group_tags: ['women', 'farmers'] }).status).toBe('yes');
    expect(evalRule({ field: 'district', op: 'contains', value: 'darjeeling' }, { district: 'Darjeeling Sadar' }).status).toBe('yes');
  });

  it('treats null, undefined, empty string, NaN, and __prefer_not_to_say as unknown', () => {
    const rule = { field: 'age', op: '>=' as const, value: 18 };
    expect(evalRule(rule, {}).status).toBe('unknown');
    expect(evalRule(rule, { age: null }).status).toBe('unknown');
    expect(evalRule(rule, { age: '' }).status).toBe('unknown');
    expect(evalRule(rule, { age: Number.NaN }).status).toBe('unknown');
    expect(evalRule(rule, { age: '__prefer_not_to_say' }).status).toBe('unknown');
  });

  it('all with missing field returns unknown not no', () => {
    const rule = {
      all: [
        { field: 'gender', op: '==' as const, value: 'female' },
        { field: 'age', op: '>=' as const, value: 25 },
      ],
    };
    const res = evalRule(rule, { gender: 'female' });
    expect(res.status).toBe('unknown');
    expect(res.missing).toEqual(['age']);
  });

  it('all with one hard no returns no with empty missing even with unknowns', () => {
    const rule = {
      all: [
        { field: 'gender', op: '==' as const, value: 'female' },
        { field: 'age', op: '>=' as const, value: 25 },
      ],
    };
    const res = evalRule(rule, { gender: 'male' });
    expect(res.status).toBe('no');
    expect(res.missing).toEqual([]);
    expect(res.failedReasons).toHaveLength(1);
    expect(res.failedReasons[0].field).toBe('gender');
  });

  it('any with one yes returns yes even with unknowns and hard nos', () => {
    const rule = {
      any: [
        { field: 'is_pregnant', op: '==' as const, value: true },
        { field: 'is_lactating', op: '==' as const, value: true },
      ],
    };
    const res = evalRule(rule, { is_pregnant: true, is_lactating: undefined });
    expect(res.status).toBe('yes');
    expect(res.missing).toEqual([]);
  });

  it('any with all false returns no; any with false + unknown returns unknown', () => {
    const rule = {
      any: [
        { field: 'is_pregnant', op: '==' as const, value: true },
        { field: 'is_lactating', op: '==' as const, value: true },
      ],
    };
    expect(evalRule(rule, { is_pregnant: false, is_lactating: false }).status).toBe('no');
    const partial = evalRule(rule, { is_pregnant: false });
    expect(partial.status).toBe('unknown');
    expect(partial.missing).toEqual(['is_lactating']);
  });

  it('not flips yes/no correctly and keeps unknown', () => {
    const rule = {
      not: { field: 'has_other_pension', op: '==' as const, value: true },
    };
    expect(evalRule(rule, { has_other_pension: false }).status).toBe('yes');
    expect(evalRule(rule, { has_other_pension: true }).status).toBe('no');
    const unknownRes = evalRule(rule, {});
    expect(unknownRes.status).toBe('unknown');
    expect(unknownRes.missing).toEqual(['has_other_pension']);
  });
});

describe('State-level evaluation & migrant home_state logic', () => {
  const wbWomen = (samplePacks.WB.schemes as Scheme[])[0];

  it('returns maybe (with missing state) when profile.state is omitted and rules pass', () => {
    const res = evaluateScheme(wbWomen, {
      gender: 'female',
      age: 30,
      has_other_pension: false,
      has_bank_account: true,
    });
    expect(res.outcome).toBe('maybe');
    expect(res.evalResult.missing).toContain('state');
  });

  it('returns not_eligible when profile.state is omitted AND another eligibility rule fails', () => {
    const res = evaluateScheme(wbWomen, {
      gender: 'male',
      age: 30,
      has_other_pension: false,
      has_bank_account: true,
    });
    expect(res.outcome).toBe('not_eligible');
  });

  it('matches migrant home_state scheme when allowMigrantHomeState is enabled', () => {
    const res = evaluateScheme(
      wbWomen,
      {
        state: 'AS',
        home_state: 'WB',
        is_migrant: true,
        gender: 'female',
        age: 35,
        has_other_pension: false,
        has_bank_account: true,
      },
      { allowMigrantHomeState: true }
    );
    expect(res.outcome).toBe('eligible');
    expect(res.isMigrantHomeStateMatch).toBe(true);
  });

  it('rejects wrong state when migrant mode is off', () => {
    const res = evaluateScheme(
      wbWomen,
      {
        state: 'AS',
        gender: 'female',
        age: 35,
        has_other_pension: false,
        has_bank_account: true,
      },
      { allowMigrantHomeState: false }
    );
    expect(res.outcome).toBe('not_eligible');
    expect(res.evalResult.failedReasons[0].field).toBe('state');
  });
});

describe('Staleness, pack filtering, and sorting', () => {
  it('flags null, invalid, and >90-day verified dates as stale', () => {
    const ref = new Date('2026-11-27T00:00:00Z');
    expect(isSchemeStale(null, ref)).toBe(true);
    expect(isSchemeStale('not-a-date', ref)).toBe(true);
    expect(isSchemeStale('2026-08-01', ref)).toBe(true);
    expect(isSchemeStale('2026-10-15', ref)).toBe(false);
  });

  it('excludes paused and closed schemes by default and sorts eligible -> maybe -> not_eligible', () => {
    const base = (samplePacks.CENTRAL.schemes as Scheme[]).find((s) => s.id === 'central_nsap_ignoaps')!;
    const paused: Scheme = { ...base, id: 'paused_1', status: 'paused' };
    const closed: Scheme = { ...base, id: 'closed_1', status: 'closed' };
    const active: Scheme = { ...base, id: 'active_1', status: 'active' };

    const results = evaluateProfileAgainstPack([paused, closed, active], {
      age: 65,
      income_band: 1,
      has_other_pension: false,
    });
    expect(results.map((r) => r.scheme.id)).toEqual(['active_1']);
    expect(results[0].outcome).toBe('eligible');
  });
});

describe('Document gap with any_of and unlock counts', () => {
  it('resolves any_of document alternatives and ranks missing docs by unlock count', () => {
    const schemes = [
      ...(samplePacks.CENTRAL.schemes as Scheme[]),
      ...(samplePacks.WB.schemes as Scheme[]),
    ];
    const evals = evaluateProfileAgainstPack(schemes, {
      state: 'WB',
      gender: 'female',
      age: 30,
      has_other_pension: false,
      has_bank_account: true,
      is_pregnant: true,
      has_ration_card: true,
      income_band: 1,
    });
    const gap = documentGap(evals, ['ration_card']);
    const jsyGap = gap.perScheme['central_janani_suraksha'];
    expect(jsyGap.have).toContain('ration_card');
    expect(gap.missingRanked[0].docId).toBe('aadhaar');
    expect(gap.missingRanked[0].unlocksCount).toBeGreaterThanOrEqual(3);
  });

  it('handles direct resolution with duplicate or empty document lists', () => {
    const res = resolveSchemeDocuments(
      [{ id: 'aadhaar' }, { any_of: ['ration_card', 'income_cert'] }],
      ['income_cert', 'income_cert']
    );
    expect(res.have).toEqual(['income_cert']);
    expect(res.missing).toEqual([{ id: 'aadhaar' }]);
  });
});

describe('Next question picker', () => {
  it('picks most frequent missing field across maybe schemes', () => {
    const schemes = [
      ...(samplePacks.CENTRAL.schemes as Scheme[]),
      ...(samplePacks.WB.schemes as Scheme[]),
    ];
    const evals = evaluateProfileAgainstPack(schemes, {
      state: 'WB',
      gender: 'female',
    });
    const next = nextQuestion(evals, new Set(['state', 'gender']), new Set(), 0, 7);
    expect(next).toBe('age');
  });

  it('prioritizes preferredGroupFields when counts are tied or within 1', () => {
    const schemes = [
      ...(samplePacks.CENTRAL.schemes as Scheme[]),
      ...(samplePacks.WB.schemes as Scheme[]),
    ];
    const evals = evaluateProfileAgainstPack(schemes, { state: 'WB' });
    const next = nextQuestion(evals, new Set(['state']), new Set(['is_student']), 0, 7);
    expect(next).not.toBeNull();
  });

  it('continues past 7 questions by default until all maybe schemes are resolved', () => {
    const schemes = samplePacks.WB.schemes as Scheme[];
    const evals = evaluateProfileAgainstPack(schemes, { state: 'WB' });
    const next = nextQuestion(evals, new Set(['state']), new Set(), 10);
    expect(next).not.toBeNull();
  });

  it('still respects an explicit maxQuestions argument if provided', () => {
    const schemes = samplePacks.WB.schemes as Scheme[];
    const evals = evaluateProfileAgainstPack(schemes, { state: 'WB' });
    const next = nextQuestion(evals, new Set(), new Set(), 7, 7);
    expect(next).toBeNull();
  });
});

describe('Group tag computation across target groups', () => {
  it('derives appropriate target group tags from profile fields', () => {
    const tags = computeGroupTags({
      gender: 'female',
      age: 16,
      marital_status: 'widow',
      is_pregnant: true,
      has_children_under_18: true,
      is_student: true,
      occupation: 'farmer',
      owns_land: true,
      is_disabled: true,
      income_band: 1,
      house_type: 'kutcha',
      category: 'st',
      disaster_affected: true,
      state: 'WB',
      home_state: 'AS',
    });
    expect(tags).toEqual(
      expect.arrayContaining([
        'adolescent_girls',
        'widows_single_women',
        'pregnant_lactating_mothers',
        'children_infants',
        'students',
        'farmers',
        'persons_with_disabilities',
        'bpl_low_income',
        'housing_seekers',
        'st',
        'disaster_flood_affected',
        'migrant_workers',
      ])
    );
  });
});

describe('Sample packs schema & built-in tests integrity', () => {
  const allSchemes: Scheme[] = [
    ...(samplePacks.CENTRAL.schemes as Scheme[]),
    ...(samplePacks.WB.schemes as Scheme[]),
    ...(samplePacks.AS.schemes as Scheme[]),
  ];

  const validFieldIds = new Set(fieldsCatalog.map((f) => f.id));
  const validDocIds = new Set(documentsCatalog.map((d) => d.id));
  const validGroupIds = new Set(groupsCatalog.map((g) => g.id));

  for (const scheme of allSchemes) {
    it(`passes built-in tests & schema integrity for ${scheme.id}`, () => {
      const results = runSchemeTests(scheme);
      expect(results.length).toBeGreaterThanOrEqual(3);
      for (const r of results) {
        expect(r.passed).toBe(true);
      }

      const usedFields = new Set<string>();
      collectRuleFields(scheme.eligibility, usedFields);
      for (const f of usedFields) {
        expect(validFieldIds.has(f)).toBe(true);
      }

      for (const docReq of scheme.documents) {
        if ('id' in docReq) {
          expect(validDocIds.has(docReq.id)).toBe(true);
        } else {
          for (const alt of docReq.any_of) {
            expect(validDocIds.has(alt)).toBe(true);
          }
        }
      }

      for (const grp of scheme.target_groups) {
        expect(validGroupIds.has(grp)).toBe(true);
      }
    });
  }
});

describe('DPDP PII protection', () => {
  it('strips Aadhaar number and bank account number before storage', () => {
    const dirty = {
      id: 'p1',
      name_or_nickname: 'Mina',
      aadhaar_number: '1234-5678-9012',
      bank_account_number: '9988776655',
      documents_held: ['aadhaar'],
    };
    const clean = sanitizeProfileForStorage(dirty);
    expect('aadhaar_number' in clean).toBe(false);
    expect('bank_account_number' in clean).toBe(false);
    expect(clean.name_or_nickname).toBe('Mina');
  });
});
