import { describe, expect, it } from 'vitest';
import {
  ALLOWED_INTERVIEW_FIELDS,
  applyAnswerSideEffects,
  applyGroupPrefills,
  clearAllGroups,
  getPreferredFieldsForGroups,
  pickNextInterviewQuestion,
  selectAllGroups,
  toggleGroupSelection,
} from './machine';
import { computeGroupTags } from '../engine/rulesEngine';
import type { CitizenProfile, Scheme, TargetGroup } from '../engine/types';
import samplePacks from '../packs/sample_packs.json';
import groupsCatalog from '../packs/groups.json';

const ALL_SCHEMES: Scheme[] = [
  ...(samplePacks.CENTRAL.schemes as Scheme[]),
  ...(samplePacks.WB.schemes as Scheme[]),
  ...(samplePacks.AS.schemes as Scheme[]),
];
const GROUPS = groupsCatalog as TargetGroup[];

function makeProfile(overrides: Partial<CitizenProfile> = {}): CitizenProfile {
  return {
    id: 'p_test',
    relation: 'self',
    name_or_nickname: 'Test',
    state: 'WB',
    documents_held: [],
    group_tags: [],
    created_at: '2026-11-27T00:00:00Z',
    ...overrides,
  };
}

describe('Conversation state machine', () => {
  it('applies group prefills without overwriting already-answered profile fields', () => {
    const profile = makeProfile({ gender: 'male', age: 64 });
    const updated = applyGroupPrefills(profile, ['women', 'bpl_low_income'], GROUPS);
    expect(updated.gender).toBe('male'); // not overwritten by women prefill
    expect(updated.income_band).toBe(1); // filled from bpl_low_income prefill
    expect(updated.group_tags).toContain('elderly');
  });

  it('toggles group selection and allows deselecting prefilled/derived groups cleanly', () => {
    const start = makeProfile();
    const withWomen = toggleGroupSelection(start, 'women', GROUPS);
    expect(withWomen.group_tags).toContain('women');
    expect(withWomen.gender).toBe('female');

    const deselectedWomen = toggleGroupSelection(withWomen, 'women', GROUPS);
    expect(deselectedWomen.group_tags).not.toContain('women');
    expect(deselectedWomen.excluded_group_tags).toContain('women');
    expect(deselectedWomen.gender).toBeUndefined();
    expect(computeGroupTags(deselectedWomen)).not.toContain('women');
  });

  it('keeps shared prefill attributes when deselecting one overlapping group', () => {
    const p1 = toggleGroupSelection(makeProfile(), 'women', GROUPS);
    const p2 = toggleGroupSelection(p1, 'widows_single_women', GROUPS);
    expect(p2.group_tags).toContain('women');
    expect(p2.group_tags).toContain('widows_single_women');
    expect(p2.gender).toBe('female');

    // Deselecting women keeps gender: 'female' because widows_single_women still implies it,
    // while keeping 'women' deselected via excluded_group_tags.
    const afterDeselectWomen = toggleGroupSelection(p2, 'women', GROUPS);
    expect(afterDeselectWomen.group_tags).not.toContain('women');
    expect(afterDeselectWomen.group_tags).toContain('widows_single_women');
    expect(afterDeselectWomen.gender).toBe('female');
    expect(computeGroupTags(afterDeselectWomen)).not.toContain('women');
  });

  it('selects all visible groups and clears all groups cleanly', () => {
    const targetIds = ['women', 'farmers', 'persons_with_disabilities'];
    const selectedAll = selectAllGroups(makeProfile(), targetIds, GROUPS);
    for (const id of targetIds) {
      expect(selectedAll.group_tags).toContain(id);
    }

    const cleared = clearAllGroups(selectedAll, GROUPS);
    expect(cleared.group_tags).toEqual([]);
    expect(cleared.gender).toBeUndefined();
    expect(cleared.occupation).toBeUndefined();
    expect(cleared.is_disabled).toBeUndefined();
  });

  it('only picks askable fields in ALLOWED_INTERVIEW_FIELDS even when non-interview fields are missing', () => {
    // Missing state would cause 'state' to be in missing[] for state schemes, which is NOT in ALLOWED_INTERVIEW_FIELDS
    const noStateProfile = makeProfile({ state: undefined });
    const res = pickNextInterviewQuestion(ALL_SCHEMES, noStateProfile, new Set(), 0, GROUPS);
    expect(res.nextField).not.toBeNull();
    expect(ALLOWED_INTERVIEW_FIELDS.has(res.nextField!)).toBe(true);
  });

  it('respects skippedFields and never asks skipped or already-answered fields', () => {
    const profile = makeProfile({ age: 30, gender: 'female' });
    const skipped = new Set<string>(['income_band']);
    const res = pickNextInterviewQuestion(ALL_SCHEMES, profile, skipped, 2, GROUPS);
    expect(res.nextField).not.toBe('age');
    expect(res.nextField).not.toBe('gender');
    expect(res.nextField).not.toBe('income_band');
  });

  it('continues asking remaining required questions past 7 until all resolvable schemes are settled', () => {
    const profile = makeProfile({
      age: 30,
      gender: 'female',
      income_band: 1,
      has_other_pension: false,
      marital_status: 'married',
      is_pregnant: false,
      is_lactating: false,
    });
    const res = pickNextInterviewQuestion(ALL_SCHEMES, profile, new Set(), 7, GROUPS);
    expect(res.nextField).not.toBeNull();
  });

  it('skips irrelevant conditional questions based on previous answers', () => {
    const maleProfile = makeProfile({
      gender: 'male',
      age: 32,
      income_band: 1,
      marital_status: 'married',
      occupation: 'farmer',
      owns_land: true,
      has_children_under_18: false,
      is_disabled: false,
      is_student: false,
    });
    const skipped = new Set<string>();
    const asked: string[] = [];
    for (let i = 0; i < 30; i++) {
      const pick = pickNextInterviewQuestion(ALL_SCHEMES, maleProfile, skipped, i, GROUPS);
      if (!pick.nextField) break;
      asked.push(pick.nextField);
      skipped.add(pick.nextField);
    }
    expect(asked).not.toContain('is_pregnant');
    expect(asked).not.toContain('is_lactating');
    expect(asked).not.toContain('is_shg_member');
    expect(asked).not.toContain('planning_marriage');
    expect(asked).not.toContain('child_age');
    expect(asked).not.toContain('has_girl_child');
    expect(asked).not.toContain('girl_child_age');
    expect(asked).not.toContain('disability_percent_band');
    expect(asked).not.toContain('institution_type');
    expect(asked).not.toContain('percent_marks_band');
    expect(asked).not.toContain('is_minority_community');
    expect(asked).not.toContain('education_level');
    expect(asked).not.toContain('is_tax_payer');
    expect(asked).not.toContain('is_tenant_farmer');
    expect(asked).not.toContain('is_artisan');
    expect(asked).not.toContain('is_street_vendor');
  });

  it('asks conditional follow-ups when prerequisites match (e.g. girl child, student, high income)', () => {
    const studentMother = makeProfile({
      state: 'AS',
      gender: 'female',
      age: 20,
      marital_status: 'unmarried',
      income_band: 4,
      is_student: true,
      has_children_under_18: true,
      has_girl_child: true,
      is_disabled: true,
    });
    const skipped = new Set<string>();
    const asked: string[] = [];
    for (let i = 0; i < 30; i++) {
      const pick = pickNextInterviewQuestion(ALL_SCHEMES, studentMother, skipped, i, GROUPS);
      if (!pick.nextField) break;
      asked.push(pick.nextField);
      skipped.add(pick.nextField);
    }
    expect(asked).toContain('girl_child_age');
    expect(asked).toContain('education_level');
    expect(asked).toContain('percent_marks_band');
    expect(asked).toContain('disability_percent_band');
    expect(asked).toContain('planning_marriage');
    expect(asked).toContain('is_shg_member');
  });

  it('filters preferred fields for groups to ALLOWED_INTERVIEW_FIELDS only', () => {
    const preferred = getPreferredFieldsForGroups(['farmers', 'bpl_low_income'], GROUPS);
    for (const f of preferred) {
      expect(ALLOWED_INTERVIEW_FIELDS.has(f)).toBe(true);
    }
  });

  it('scopes interview questions strictly to schemes matching selected_groups', () => {
    const farmerProfile = applyGroupPrefills(makeProfile({ state: 'WB' }), ['farmers'], GROUPS);
    const skipped = new Set<string>();
    const asked: string[] = [];
    for (let i = 0; i < 25; i++) {
      const pick = pickNextInterviewQuestion(ALL_SCHEMES, farmerProfile, skipped, i, GROUPS);
      if (!pick.nextField) break;
      asked.push(pick.nextField);
      skipped.add(pick.nextField);
    }
    expect(asked).toContain('owns_land');
    expect(asked).toContain('has_bank_account');
    expect(asked).not.toContain('is_student');
    expect(asked).not.toContain('marital_status');
    expect(asked).not.toContain('has_children_under_18');
    expect(asked).not.toContain('is_disabled');
    expect(asked).not.toContain('is_shg_member');
  });

  it('sequences immediate follow-up questions right after the triggering previous answer', () => {
    const afterNoLand = makeProfile({
      state: 'WB',
      selected_groups: ['farmers'],
      occupation: 'farmer',
      age: 42,
      income_band: 2,
      owns_land: false,
    });
    const pick1 = pickNextInterviewQuestion(
      ALL_SCHEMES,
      afterNoLand,
      new Set(),
      3,
      GROUPS,
      Number.POSITIVE_INFINITY,
      'owns_land'
    );
    expect(pick1.nextField).toBe('is_tenant_farmer');

    const afterDisabled = makeProfile({
      state: 'WB',
      age: 35,
      gender: 'male',
      is_disabled: true,
    });
    const pick2 = pickNextInterviewQuestion(
      ALL_SCHEMES,
      afterDisabled,
      new Set(),
      3,
      GROUPS,
      Number.POSITIVE_INFINITY,
      'is_disabled'
    );
    expect(pick2.nextField).toBe('disability_percent_band');

    const afterGirlChild = makeProfile({
      state: 'WB',
      has_children_under_18: true,
      has_girl_child: true,
    });
    const pick3 = pickNextInterviewQuestion(
      ALL_SCHEMES,
      afterGirlChild,
      new Set(),
      2,
      GROUPS,
      Number.POSITIVE_INFINITY,
      'has_girl_child'
    );
    expect(pick3.nextField).toBe('girl_child_age');
  });

  it('asks core Phase 1 questions in natural order (age -> gender -> occupation -> income_band)', () => {
    const start = makeProfile({ state: 'WB' });
    const pick1 = pickNextInterviewQuestion(ALL_SCHEMES, start, new Set(), 0, GROUPS);
    expect(pick1.nextField).toBe('age');
    expect(pick1.remainingCount).toBeGreaterThan(0);

    const afterAge = makeProfile({ state: 'WB', age: 28 });
    const pick2 = pickNextInterviewQuestion(
      ALL_SCHEMES,
      afterAge,
      new Set(),
      1,
      GROUPS,
      Number.POSITIVE_INFINITY,
      'age'
    );
    expect(pick2.nextField).toBe('gender');

    const afterGender = makeProfile({ state: 'WB', age: 28, gender: 'male' });
    const pick3 = pickNextInterviewQuestion(
      ALL_SCHEMES,
      afterGender,
      new Set(),
      2,
      GROUPS,
      Number.POSITIVE_INFINITY,
      'gender'
    );
    expect(pick3.nextField).toBe('occupation');

    const afterOcc = {
      ...afterGender,
      ...applyAnswerSideEffects(afterGender, 'occupation', 'farmer'),
    };
    const pick4 = pickNextInterviewQuestion(
      ALL_SCHEMES,
      afterOcc,
      new Set(),
      3,
      GROUPS,
      Number.POSITIVE_INFINITY,
      'occupation'
    );
    expect(pick4.nextField).toBe('income_band');
  });

  it('prioritizes student education cluster before income when students group is selected and skips adult/parent questions for minors', () => {
    const studentStart = applyGroupPrefills(
      makeProfile({ state: 'WB' }),
      ['students'],
      GROUPS
    );
    const afterAgeGender: CitizenProfile = {
      ...studentStart,
      age: 17,
      gender: 'female',
    };
    const skipped = new Set<string>();
    const asked: string[] = [];
    let last: string | null = 'gender';
    for (let i = 0; i < 20; i++) {
      const pick = pickNextInterviewQuestion(
        ALL_SCHEMES,
        afterAgeGender,
        skipped,
        i,
        GROUPS,
        Number.POSITIVE_INFINITY,
        last
      );
      if (!pick.nextField) break;
      asked.push(pick.nextField);
      skipped.add(pick.nextField);
      last = pick.nextField;
    }

    // Education details come right after age/gender and before income_band
    const eduIdx = asked.indexOf('education_level');
    const instIdx = asked.indexOf('institution_type');
    const incomeIdx = asked.indexOf('income_band');
    expect(eduIdx).toBeGreaterThanOrEqual(0);
    expect(instIdx).toBeGreaterThanOrEqual(0);
    expect(eduIdx).toBeLessThan(incomeIdx);
    expect(instIdx).toBeLessThan(incomeIdx);

    // Minor student does not get irrelevant adult/child/pension/land questions
    expect(asked).not.toContain('is_student');
    expect(asked).not.toContain('has_children_under_18');
    expect(asked).not.toContain('house_type');
    expect(asked).not.toContain('has_other_pension');
    expect(asked).not.toContain('owns_land');
    expect(asked).not.toContain('is_pregnant');
  });

  it('prunes is_lactating when is_pregnant is true, and immediately asks it when is_pregnant is false', () => {
    const baseFemale = makeProfile({
      state: 'WB',
      age: 26,
      gender: 'female',
      marital_status: 'married',
      occupation: 'homemaker',
      income_band: 1,
      has_bank_account: true,
      has_ration_card: true,
      has_other_pension: false,
      has_children_under_18: false,
      house_type: 'pucca',
      is_disabled: false,
      category: 'general',
    });

    const pregnantPick = pickNextInterviewQuestion(
      ALL_SCHEMES,
      { ...baseFemale, is_pregnant: true },
      new Set(),
      10,
      GROUPS,
      Number.POSITIVE_INFINITY,
      'is_pregnant'
    );
    expect(pregnantPick.nextField).not.toBe('is_lactating');

    const notPregnantPick = pickNextInterviewQuestion(
      ALL_SCHEMES,
      { ...baseFemale, is_pregnant: false },
      new Set(),
      10,
      GROUPS,
      Number.POSITIVE_INFINITY,
      'is_pregnant'
    );
    expect(notPregnantPick.nextField).toBe('is_lactating');
  });
});

