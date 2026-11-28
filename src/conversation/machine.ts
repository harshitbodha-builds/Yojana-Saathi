import { computeGroupTags, evaluateProfileAgainstPack, nextQuestion } from '../engine/rulesEngine';
import type { CitizenProfile, Scheme, SchemeEvaluation, TargetGroup } from '../engine/types';

export type ConversationScreen =
  | 'language'
  | 'consent'
  | 'home'
  | 'state_select'
  | 'group_router'
  | 'interview'
  | 'confirm_back'
  | 'results'
  | 'doc_gap'
  | 'where_to_go'
  | 'cases'
  | 'family'
  | 'helper'
  | 'admin'
  | 'settings';

export const ALLOWED_INTERVIEW_FIELDS = new Set<string>([
  'age',
  'gender',
  'occupation',
  'income_band',
  'is_tax_payer',
  'marital_status',
  'planning_marriage',
  'is_disabled',
  'disability_percent_band',
  'has_ration_card',
  'has_other_pension',
  'owns_land',
  'is_tenant_farmer',
  'has_bank_account',
  'is_pregnant',
  'is_lactating',
  'has_children_under_18',
  'child_age',
  'has_girl_child',
  'girl_child_age',
  'is_student',
  'education_level',
  'institution_type',
  'percent_marks_band',
  'is_tea_garden_worker',
  'is_artisan',
  'is_street_vendor',
  'is_unorganised_worker',
  'is_unemployed',
  'is_entrepreneur',
  'is_shg_member',
  'is_minority_community',
  'disaster_affected',
  'category',
  'house_type',
]);

export function applyGroupPrefills(
  profile: CitizenProfile,
  selectedGroupIds: string[],
  groups: TargetGroup[]
): CitizenProfile {
  const selectedSet = new Set(selectedGroupIds);
  const nextExcluded = (profile.excluded_group_tags ?? []).filter((g) => !selectedSet.has(g));
  const nextSelectedGroups = Array.from(
    new Set([...(profile.selected_groups ?? []), ...selectedGroupIds])
  );
  const updated: CitizenProfile = {
    ...profile,
    selected_groups: nextSelectedGroups,
    group_tags: Array.from(new Set([...(profile.group_tags ?? []), ...selectedGroupIds])),
    excluded_group_tags: nextExcluded,
  };

  for (const gId of selectedGroupIds) {
    const group = groups.find((g) => g.id === gId);
    if (group?.prefill) {
      for (const [k, v] of Object.entries(group.prefill)) {
        if (updated[k] === undefined || updated[k] === null || updated[k] === '') {
          updated[k] = v;
        }
      }
    }
  }

  updated.group_tags = computeGroupTags(updated);
  return updated;
}

export function toggleGroupSelection(
  profile: CitizenProfile,
  groupId: string,
  groups: TargetGroup[]
): CitizenProfile {
  const existingSelected = profile.selected_groups ?? profile.group_tags ?? [];
  const isSelected = existingSelected.includes(groupId);

  if (!isSelected) {
    return applyGroupPrefills(profile, [groupId], groups);
  }

  // Deselecting: remove from selected_groups & group_tags, record in excluded_group_tags,
  // and clear prefill values from this group unless still implied by another selected group.
  const nextSelected = existingSelected.filter((g) => g !== groupId);
  const nextGroups = (profile.group_tags ?? []).filter((g) => g !== groupId);
  const nextExcluded = Array.from(new Set([...(profile.excluded_group_tags ?? []), groupId]));
  const updated: CitizenProfile = {
    ...profile,
    selected_groups: nextSelected,
    group_tags: nextGroups,
    excluded_group_tags: nextExcluded,
  };

  const removedGroup = groups.find((g) => g.id === groupId);
  if (removedGroup?.prefill) {
    for (const [k, v] of Object.entries(removedGroup.prefill)) {
      if (updated[k] === v) {
        const stillNeeded = nextSelected.some((otherId) => {
          const other = groups.find((item) => item.id === otherId);
          return other?.prefill?.[k] === v;
        });
        if (!stillNeeded) {
          delete updated[k];
        }
      }
    }
  }

  updated.group_tags = computeGroupTags(updated);
  return updated;
}

export function selectAllGroups(
  profile: CitizenProfile,
  groupIds: string[],
  groups: TargetGroup[]
): CitizenProfile {
  return applyGroupPrefills(profile, groupIds, groups);
}

export function clearAllGroups(
  profile: CitizenProfile,
  groups: TargetGroup[]
): CitizenProfile {
  const current = Array.from(
    new Set([...(profile.selected_groups ?? []), ...(profile.group_tags ?? [])])
  );
  let updated: CitizenProfile = { ...profile };
  for (const gId of current) {
    updated = toggleGroupSelection(updated, gId, groups);
  }
  const allKnownIds = Array.from(
    new Set([...(updated.excluded_group_tags ?? []), ...groups.map((g) => g.id)])
  );
  updated = {
    ...updated,
    selected_groups: [],
    group_tags: [],
    excluded_group_tags: allKnownIds,
  };
  updated.group_tags = computeGroupTags(updated);
  return updated;
}

export function getPreferredFieldsForGroups(
  selectedGroupIds: string[],
  groups: TargetGroup[]
): Set<string> {
  const fields = new Set<string>();
  for (const gId of selectedGroupIds) {
    const g = groups.find((item) => item.id === gId);
    if (g) {
      for (const f of g.profile_fields) {
        if (ALLOWED_INTERVIEW_FIELDS.has(f)) {
          fields.add(f);
        }
      }
    }
  }
  return fields;
}

export function filterSchemesForSelectedGroups(
  schemes: Scheme[],
  selectedGroupIds: string[]
): Scheme[] {
  if (!selectedGroupIds || selectedGroupIds.length === 0) return schemes;
  const selectedSet = new Set(selectedGroupIds);
  const matched = schemes.filter((s) =>
    s.target_groups.some((tg) => selectedSet.has(tg))
  );
  return matched.length > 0 ? matched : schemes;
}

export function applyAnswerSideEffects(
  profile: CitizenProfile,
  fieldId: string,
  value: unknown
): Partial<CitizenProfile> {
  const patch: Partial<CitizenProfile> = { [fieldId]: value };

  if (fieldId === 'income_band') {
    if (Number(value) <= 3) {
      patch.is_tax_payer = false;
    } else if (profile.is_tax_payer === false) {
      patch.is_tax_payer = undefined;
    }
  }

  if (fieldId === 'occupation') {
    const val = String(value);
    if (val === 'student') {
      patch.is_student = true;
      patch.is_unemployed = false;
      patch.is_entrepreneur = false;
      patch.is_artisan = false;
      patch.is_street_vendor = false;
      patch.is_tea_garden_worker = false;
      patch.is_unorganised_worker = false;
      patch.is_tenant_farmer = false;
    } else if (val === 'unemployed') {
      patch.is_unemployed = true;
      patch.is_student = false;
      patch.is_tea_garden_worker = false;
    } else if (val === 'tea_garden_worker') {
      patch.is_tea_garden_worker = true;
      patch.is_unorganised_worker = true;
      patch.is_unemployed = false;
      patch.is_student = false;
    } else if (val === 'tenant_farmer') {
      patch.is_tenant_farmer = true;
      patch.owns_land = false;
      patch.is_unorganised_worker = true;
      patch.is_unemployed = false;
      patch.is_student = false;
      patch.is_tea_garden_worker = false;
    } else if (val === 'artisan') {
      patch.is_artisan = true;
      patch.is_unorganised_worker = true;
      patch.is_unemployed = false;
      patch.is_student = false;
    } else if (val === 'street_vendor') {
      patch.is_street_vendor = true;
      patch.is_unorganised_worker = true;
      patch.is_unemployed = false;
      patch.is_student = false;
    } else if (val === 'entrepreneur' || val === 'self_employed') {
      patch.is_entrepreneur = true;
      patch.is_unemployed = false;
      patch.is_student = false;
    } else if (
      ['labourer', 'construction_worker', 'domestic_worker', 'fisher', 'gig_worker'].includes(val)
    ) {
      patch.is_unorganised_worker = true;
      patch.is_unemployed = false;
      patch.is_student = false;
    } else if (['farmer', 'homemaker', 'ex_serviceman', 'artist_sportsperson'].includes(val)) {
      patch.is_unemployed = false;
      patch.is_student = false;
      if (val !== 'homemaker') {
        patch.is_tea_garden_worker = false;
      }
    } else if (val === 'other') {
      patch.is_unemployed = false;
    }
  }

  if (fieldId === 'has_children_under_18' && value === false) {
    patch.child_age = undefined;
    patch.has_girl_child = false;
    patch.girl_child_age = undefined;
  }
  if (fieldId === 'has_girl_child' && value === false) {
    patch.girl_child_age = undefined;
  }
  if (fieldId === 'is_disabled' && value === false) {
    patch.disability_percent_band = undefined;
  }
  if (fieldId === 'is_student') {
    if (value === true) {
      patch.is_unemployed = false;
    } else if (value === false) {
      patch.institution_type = undefined;
      patch.percent_marks_band = undefined;
    }
  }
  if (fieldId === 'marital_status' && value !== 'unmarried') {
    patch.planning_marriage = false;
  }
  if (fieldId === 'gender' && value !== 'female') {
    patch.is_pregnant = false;
    patch.is_lactating = false;
    patch.is_shg_member = false;
    patch.planning_marriage = false;
  }

  return patch;
}

export function getImmediateFollowUps(
  profile: CitizenProfile,
  lastAnsweredField?: string | null
): Set<string> {
  const priority = new Set<string>();
  if (!lastAnsweredField) return priority;

  if (lastAnsweredField === 'has_children_under_18' && profile.has_children_under_18 === true) {
    priority.add('has_girl_child');
    priority.add('child_age');
  }
  if (lastAnsweredField === 'has_girl_child') {
    if (profile.has_girl_child === true) {
      priority.add('girl_child_age');
    } else if (profile.has_children_under_18 === true) {
      priority.add('child_age');
    }
  }
  if (lastAnsweredField === 'girl_child_age' && profile.has_children_under_18 === true) {
    priority.add('child_age');
  }
  if (lastAnsweredField === 'child_age' && profile.has_children_under_18 === true) {
    priority.add('has_girl_child');
  }
  if (lastAnsweredField === 'is_disabled' && profile.is_disabled === true) {
    priority.add('disability_percent_band');
  }
  if (
    (lastAnsweredField === 'is_student' && profile.is_student === true) ||
    (lastAnsweredField === 'occupation' && profile.occupation === 'student')
  ) {
    priority.add('education_level');
    priority.add('institution_type');
    priority.add('percent_marks_band');
  }
  if (lastAnsweredField === 'education_level' && profile.is_student === true) {
    priority.add('institution_type');
    priority.add('percent_marks_band');
  }
  if (lastAnsweredField === 'institution_type' && profile.is_student === true) {
    priority.add('percent_marks_band');
  }
  if (lastAnsweredField === 'owns_land' && profile.owns_land === false) {
    priority.add('is_tenant_farmer');
  }
  if (
    lastAnsweredField === 'income_band' &&
    typeof profile.income_band === 'number' &&
    profile.income_band >= 4
  ) {
    priority.add('is_tax_payer');
  }
  if (
    lastAnsweredField === 'marital_status' &&
    profile.marital_status === 'unmarried' &&
    profile.gender === 'female'
  ) {
    priority.add('planning_marriage');
  }
  if (
    lastAnsweredField === 'occupation' &&
    ['unemployed', 'entrepreneur', 'self_employed'].includes(String(profile.occupation ?? ''))
  ) {
    priority.add('education_level');
  }
  if (lastAnsweredField === 'is_pregnant' && profile.is_pregnant === false) {
    priority.add('is_lactating');
  }

  return priority;
}

export function pickNextInterviewQuestion(
  schemes: Scheme[],
  profile: CitizenProfile,
  skippedFields: Set<string>,
  askedCount: number,
  groups: TargetGroup[],
  maxQuestions = Number.POSITIVE_INFINITY,
  lastAnsweredField?: string | null
): { nextField: string | null; evaluations: SchemeEvaluation[]; remainingCount: number } {
  const explicitSelectedGroups = profile.selected_groups ?? [];
  const scopedSchemes = filterSchemesForSelectedGroups(schemes, explicitSelectedGroups);
  const evaluations = evaluateProfileAgainstPack(scopedSchemes, profile);
  const preferred = getPreferredFieldsForGroups(
    explicitSelectedGroups.length > 0 ? explicitSelectedGroups : (profile.group_tags ?? []),
    groups
  );
  const followUpPriority = getImmediateFollowUps(profile, lastAnsweredField);

  // Filter out fields already answered, skipped, or not in ALLOWED_INTERVIEW_FIELDS
  const alreadyHandled = new Set<string>(skippedFields);
  for (const ev of evaluations) {
    for (const f of ev.evalResult.missing) {
      if (!ALLOWED_INTERVIEW_FIELDS.has(f)) {
        alreadyHandled.add(f);
      }
    }
  }
  for (const field of ALLOWED_INTERVIEW_FIELDS) {
    if (profile[field] !== undefined && profile[field] !== null && profile[field] !== '') {
      alreadyHandled.add(field);
    }
  }

  const occ = String(profile.occupation ?? '');

  // Conditional relevance based on previous answers:
  // 1. Reproductive / women-specific questions
  if (
    profile.gender !== 'female' ||
    (typeof profile.age === 'number' && (profile.age < 18 || profile.age > 49)) ||
    (profile.is_student === true &&
      typeof profile.age === 'number' &&
      profile.age < 20 &&
      !explicitSelectedGroups.includes('pregnant_lactating_mothers'))
  ) {
    alreadyHandled.add('is_pregnant');
    alreadyHandled.add('is_lactating');
  } else if (profile.is_pregnant === true) {
    // All maternal schemes treat pregnant || lactating identically
    alreadyHandled.add('is_lactating');
  }
  if (
    profile.gender !== 'female' ||
    (typeof profile.age === 'number' && profile.age < 18)
  ) {
    alreadyHandled.add('is_shg_member');
  }
  if (profile.gender !== 'female' || (typeof profile.age === 'number' && profile.age < 13)) {
    alreadyHandled.add('marital_status');
  }
  if (
    profile.gender !== 'female' ||
    profile.marital_status !== 'unmarried' ||
    (typeof profile.age === 'number' && (profile.age < 18 || profile.age > 45))
  ) {
    alreadyHandled.add('planning_marriage');
  }

  // 2. Child follow-ups
  if (
    typeof profile.age === 'number' &&
    profile.age < 18 &&
    !explicitSelectedGroups.includes('children_infants')
  ) {
    alreadyHandled.add('has_children_under_18');
    alreadyHandled.add('child_age');
    alreadyHandled.add('has_girl_child');
    alreadyHandled.add('girl_child_age');
  } else if (profile.has_children_under_18 !== true) {
    alreadyHandled.add('child_age');
    alreadyHandled.add('has_girl_child');
    alreadyHandled.add('girl_child_age');
  } else if (profile.has_girl_child !== true) {
    alreadyHandled.add('girl_child_age');
  }

  // 3. Disability follow-up
  if (profile.is_disabled !== true) {
    alreadyHandled.add('disability_percent_band');
  }

  // 4. Student / scholarship / youth employment follow-ups
  if (
    ((typeof profile.age === 'number' && profile.age > 40) ||
      (occ !== '' && !['student', 'unemployed', 'other'].includes(occ))) &&
    !explicitSelectedGroups.includes('students')
  ) {
    alreadyHandled.add('is_student');
  }
  if (profile.is_student !== true) {
    alreadyHandled.add('institution_type');
    alreadyHandled.add('percent_marks_band');
    alreadyHandled.add('is_minority_community');
  } else {
    alreadyHandled.add('is_unemployed');
  }
  const needsEducationLevel =
    profile.is_student === true ||
    profile.is_unemployed === true ||
    profile.is_entrepreneur === true ||
    ['student', 'unemployed', 'entrepreneur', 'self_employed'].includes(occ);
  if (!needsEducationLevel) {
    alreadyHandled.add('education_level');
  }

  // 5. Under-16 / youth age guard for adult work / housing / pension / tax questions
  if (typeof profile.age === 'number' && profile.age < 16) {
    alreadyHandled.add('is_unemployed');
    alreadyHandled.add('is_entrepreneur');
    alreadyHandled.add('is_artisan');
    alreadyHandled.add('is_street_vendor');
    alreadyHandled.add('is_unorganised_worker');
    alreadyHandled.add('is_tea_garden_worker');
    alreadyHandled.add('is_tax_payer');
    alreadyHandled.add('has_other_pension');
  }
  if (
    typeof profile.age === 'number' &&
    profile.age < 18 &&
    !explicitSelectedGroups.includes('housing_seekers') &&
    !explicitSelectedGroups.includes('bpl_low_income')
  ) {
    alreadyHandled.add('house_type');
  }

  // 6. Pension relevance check: only ask if person could qualify for any pension scheme
  if (
    typeof profile.age === 'number' &&
    profile.age < 60 &&
    profile.is_disabled === false &&
    (profile.gender !== 'female' ||
      (profile.age < 25 && profile.marital_status !== 'widow'))
  ) {
    alreadyHandled.add('has_other_pension');
  }

  // 7. Tax payer follow-up (not needed for low income bands 1-3)
  if (typeof profile.income_band === 'number' && profile.income_band <= 3) {
    alreadyHandled.add('is_tax_payer');
  }

  // 8. Occupation-guided pruning to avoid asking redundant work/land sub-questions
  if (
    occ !== '' &&
    !['farmer', 'tenant_farmer', 'labourer', 'other'].includes(occ) &&
    !explicitSelectedGroups.includes('farmers') &&
    !explicitSelectedGroups.includes('housing_seekers') &&
    !explicitSelectedGroups.includes('disaster_flood_affected')
  ) {
    alreadyHandled.add('owns_land');
  }
  if (
    profile.owns_land !== false ||
    (occ !== '' && !['farmer', 'tenant_farmer', 'labourer', 'other'].includes(occ))
  ) {
    alreadyHandled.add('is_tenant_farmer');
  }
  if (occ !== '' && !['artisan', 'self_employed', 'homemaker', 'unemployed', 'other'].includes(occ)) {
    alreadyHandled.add('is_artisan');
  }
  if (occ !== '' && !['street_vendor', 'self_employed', 'unemployed', 'other'].includes(occ)) {
    alreadyHandled.add('is_street_vendor');
  }
  if (
    occ !== '' &&
    !['tea_garden_worker', 'labourer', 'other'].includes(occ) &&
    !explicitSelectedGroups.includes('tea_garden_workers')
  ) {
    alreadyHandled.add('is_tea_garden_worker');
  }
  if (
    occ !== '' &&
    !['unemployed', 'entrepreneur', 'self_employed', 'homemaker', 'other'].includes(occ) &&
    !explicitSelectedGroups.includes('self_help_groups_entrepreneurs') &&
    !explicitSelectedGroups.includes('unemployed_youth')
  ) {
    alreadyHandled.add('is_entrepreneur');
  }
  if (
    occ === 'student' ||
    occ === 'ex_serviceman' ||
    occ === 'homemaker' ||
    (occ === 'farmer' && profile.owns_land === true)
  ) {
    alreadyHandled.add('is_unorganised_worker');
  }

  const remainingFieldsSet = new Set<string>();
  for (const ev of evaluations) {
    if (ev.outcome !== 'maybe') continue;
    for (const f of ev.evalResult.missing) {
      if (!alreadyHandled.has(f) && ALLOWED_INTERVIEW_FIELDS.has(f)) {
        remainingFieldsSet.add(f);
      }
    }
  }

  const candidate = nextQuestion(
    evaluations,
    alreadyHandled,
    preferred,
    askedCount,
    maxQuestions,
    followUpPriority
  );
  if (candidate && ALLOWED_INTERVIEW_FIELDS.has(candidate)) {
    return { nextField: candidate, evaluations, remainingCount: remainingFieldsSet.size };
  }

  return { nextField: null, evaluations, remainingCount: 0 };
}
