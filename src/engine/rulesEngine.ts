import type {
  CitizenProfile,
  DocumentGapResult,
  DocumentRequirement,
  DocumentUnlockAggregate,
  EvalResult,
  FailedCondition,
  RuleLeaf,
  RuleNode,
  Scheme,
  SchemeEvaluation,
  SchemeOutcome,
  ThreeValued,
} from './types';

function isMissingValue(val: unknown): boolean {
  if (val === undefined || val === null || val === '') return true;
  if (typeof val === 'number' && Number.isNaN(val)) return true;
  if (val === '__prefer_not_to_say') return true;
  return false;
}

function isRuleLeaf(node: RuleNode): node is RuleLeaf {
  return 'field' in node && 'op' in node;
}

function compareLeaf(leaf: RuleLeaf, actual: unknown): boolean {
  const expected = leaf.value;
  switch (leaf.op) {
    case '==':
      return actual === expected;
    case '!=':
      return actual !== expected;
    case '>=':
      return typeof actual === 'number' && typeof expected === 'number' && actual >= expected;
    case '<=':
      return typeof actual === 'number' && typeof expected === 'number' && actual <= expected;
    case '>':
      return typeof actual === 'number' && typeof expected === 'number' && actual > expected;
    case '<':
      return typeof actual === 'number' && typeof expected === 'number' && actual < expected;
    case 'in':
      return Array.isArray(expected) && expected.includes(actual as string | number | boolean);
    case 'contains':
      if (Array.isArray(actual)) {
        return actual.includes(expected);
      }
      if (typeof actual === 'string' && typeof expected === 'string') {
        return actual.toLowerCase().includes(expected.toLowerCase());
      }
      return false;
    default:
      return false;
  }
}

export function combineAll(results: EvalResult[]): EvalResult {
  const missingSet = new Set<string>();
  const failedReasons: FailedCondition[] = [];
  const matchedReasons: EvalResult['matchedReasons'] = [];

  let hasNo = false;
  let hasUnknown = false;

  for (const r of results) {
    for (const m of r.missing) missingSet.add(m);
    failedReasons.push(...r.failedReasons);
    matchedReasons.push(...r.matchedReasons);
    if (r.status === 'no') hasNo = true;
    if (r.status === 'unknown') hasUnknown = true;
  }

  if (hasNo) {
    return {
      status: 'no',
      missing: [],
      failedReasons,
      matchedReasons,
    };
  }
  if (hasUnknown) {
    return {
      status: 'unknown',
      missing: Array.from(missingSet),
      failedReasons: [],
      matchedReasons,
    };
  }
  return {
    status: 'yes',
    missing: [],
    failedReasons: [],
    matchedReasons,
  };
}

export function combineAny(results: EvalResult[]): EvalResult {
  const missingSet = new Set<string>();
  const failedReasons: FailedCondition[] = [];
  const matchedReasons: EvalResult['matchedReasons'] = [];

  let hasYes = false;
  let hasUnknown = false;

  for (const r of results) {
    for (const m of r.missing) missingSet.add(m);
    failedReasons.push(...r.failedReasons);
    matchedReasons.push(...r.matchedReasons);
    if (r.status === 'yes') hasYes = true;
    if (r.status === 'unknown') hasUnknown = true;
  }

  if (hasYes) {
    return {
      status: 'yes',
      missing: [],
      failedReasons: [],
      matchedReasons,
    };
  }
  if (hasUnknown) {
    return {
      status: 'unknown',
      missing: Array.from(missingSet),
      failedReasons: [],
      matchedReasons,
    };
  }
  return {
    status: 'no',
    missing: [],
    failedReasons,
    matchedReasons,
  };
}

export function combineNot(result: EvalResult): EvalResult {
  if (result.status === 'unknown') {
    return {
      status: 'unknown',
      missing: [...result.missing],
      failedReasons: [],
      matchedReasons: [],
    };
  }
  if (result.status === 'yes') {
    return {
      status: 'no',
      missing: [],
      failedReasons: result.matchedReasons.map((m) => ({
        field: m.field,
        op: m.op,
        expected: m.expected,
        actual: m.actual,
      })),
      matchedReasons: [],
    };
  }
  return {
    status: 'yes',
    missing: [],
    failedReasons: [],
    matchedReasons: result.failedReasons.map((f) => ({
      field: f.field,
      op: f.op,
      expected: f.expected,
      actual: f.actual,
    })),
  };
}

export function evalRule(rule: RuleNode, profile: Record<string, unknown>): EvalResult {
  if (isRuleLeaf(rule)) {
    const actual = profile[rule.field];
    if (isMissingValue(actual)) {
      return {
        status: 'unknown',
        missing: [rule.field],
        failedReasons: [],
        matchedReasons: [],
      };
    }
    const ok = compareLeaf(rule, actual);
    if (ok) {
      return {
        status: 'yes',
        missing: [],
        failedReasons: [],
        matchedReasons: [{ field: rule.field, op: rule.op, expected: rule.value, actual }],
      };
    }
    return {
      status: 'no',
      missing: [],
      failedReasons: [{ field: rule.field, op: rule.op, expected: rule.value, actual }],
      matchedReasons: [],
    };
  }

  if ('all' in rule) {
    return combineAll(rule.all.map((child) => evalRule(child, profile)));
  }
  if ('any' in rule) {
    return combineAny(rule.any.map((child) => evalRule(child, profile)));
  }
  if ('not' in rule) {
    return combineNot(evalRule(rule.not, profile));
  }

  return {
    status: 'unknown',
    missing: [],
    failedReasons: [],
    matchedReasons: [],
  };
}

export function mapThreeValuedToOutcome(status: ThreeValued): SchemeOutcome {
  switch (status) {
    case 'yes':
      return 'eligible';
    case 'no':
      return 'not_eligible';
    case 'unknown':
      return 'maybe';
  }
}

export function isSchemeStale(lastVerified: string | null, referenceDate = new Date()): boolean {
  if (!lastVerified) return true;
  const verifiedTime = Date.parse(lastVerified);
  if (Number.isNaN(verifiedTime)) return true;
  const diffDays = (referenceDate.getTime() - verifiedTime) / (1000 * 60 * 60 * 24);
  return diffDays > 90;
}

export function resolveSchemeDocuments(
  docs: DocumentRequirement[],
  documentsHeld: string[]
): { have: string[]; missing: DocumentRequirement[] } {
  const heldSet = new Set(documentsHeld);
  const have: string[] = [];
  const missing: DocumentRequirement[] = [];

  for (const req of docs) {
    if ('id' in req) {
      if (heldSet.has(req.id)) {
        have.push(req.id);
      } else {
        missing.push(req);
      }
    } else if ('any_of' in req) {
      const found = req.any_of.find((docId) => heldSet.has(docId));
      if (found) {
        have.push(found);
      } else {
        missing.push(req);
      }
    }
  }

  return { have, missing };
}

export function evaluateScheme(
  scheme: Scheme,
  profile: Record<string, unknown>,
  options?: { allowMigrantHomeState?: boolean }
): SchemeEvaluation {
  const docsHeld = Array.isArray(profile.documents_held) ? (profile.documents_held as string[]) : [];
  const profileState = profile.state as string | undefined;
  const homeState = profile.home_state as string | undefined;

  let isMigrantHomeStateMatch = false;

  // Check state applicability before/with rule evaluation
  if (scheme.level === 'state' && scheme.state) {
    if (profileState && scheme.state !== profileState) {
      if (options?.allowMigrantHomeState && homeState && scheme.state === homeState) {
        isMigrantHomeStateMatch = true;
      } else {
        return {
          scheme,
          outcome: 'not_eligible',
          evalResult: {
            status: 'no',
            missing: [],
            failedReasons: [
              {
                field: 'state',
                op: '==',
                expected: scheme.state,
                actual: profileState,
              },
            ],
            matchedReasons: [],
          },
          docsHave: [],
          docsMissing: scheme.documents,
          isStale: isSchemeStale(scheme.last_verified),
        };
      }
    } else if (!profileState) {
      if (options?.allowMigrantHomeState && homeState && scheme.state === homeState) {
        isMigrantHomeStateMatch = true;
      } else {
        const ruleRes = evalRule(scheme.eligibility, profile);
        const combined = combineAll([
          {
            status: 'unknown',
            missing: ['state'],
            failedReasons: [],
            matchedReasons: [],
          },
          ruleRes,
        ]);
        const { have, missing } = resolveSchemeDocuments(scheme.documents, docsHeld);
        return {
          scheme,
          outcome: mapThreeValuedToOutcome(combined.status),
          evalResult: combined,
          docsHave: have,
          docsMissing: missing,
          isStale: isSchemeStale(scheme.last_verified),
          isMigrantHomeStateMatch,
        };
      }
    }
  }

  const evalResult = evalRule(scheme.eligibility, profile);
  const outcome = mapThreeValuedToOutcome(evalResult.status);
  const { have, missing } = resolveSchemeDocuments(scheme.documents, docsHeld);

  return {
    scheme,
    outcome,
    evalResult,
    docsHave: have,
    docsMissing: missing,
    isStale: isSchemeStale(scheme.last_verified),
    isMigrantHomeStateMatch,
  };
}

export function evaluateProfileAgainstPack(
  schemes: Scheme[],
  profile: Record<string, unknown>,
  options?: { includePausedOrClosed?: boolean; allowMigrantHomeState?: boolean }
): SchemeEvaluation[] {
  const filtered = options?.includePausedOrClosed
    ? schemes
    : schemes.filter((s) => s.status === 'active' || s.status === 'unverified');

  const results = filtered.map((scheme) =>
    evaluateScheme(scheme, profile, {
      allowMigrantHomeState: options?.allowMigrantHomeState ?? Boolean(profile.is_migrant || profile.home_state),
    })
  );

  const order: Record<SchemeOutcome, number> = {
    eligible: 0,
    maybe: 1,
    not_eligible: 2,
  };

  return results.sort((a, b) => {
    const diff = order[a.outcome] - order[b.outcome];
    if (diff !== 0) return diff;
    return a.docsMissing.length - b.docsMissing.length;
  });
}

const FIELD_PHASE_PRIORITY: Record<string, number> = {
  // Phase 1: Core identity & household status (asked strictly in order 10 -> 11 -> 12 -> 16)
  age: 10,
  gender: 11,
  occupation: 12,
  income_band: 16,
  // Phase 2: Primary branch gates & active-branch follow-ups
  education_level: 20,
  institution_type: 21,
  percent_marks_band: 22,
  disability_percent_band: 20,
  owns_land: 20,
  is_tenant_farmer: 21,
  marital_status: 22,
  planning_marriage: 23,
  has_bank_account: 23,
  has_ration_card: 24,
  is_disabled: 25,
  is_student: 25,
  has_children_under_18: 26,
  has_girl_child: 27,
  girl_child_age: 28,
  child_age: 29,
  house_type: 29,
  is_tax_payer: 29,
  // Phase 3: Contextual / secondary work & social details
  category: 30,
  has_other_pension: 31,
  is_minority_community: 32,
  is_shg_member: 33,
  is_pregnant: 34,
  is_lactating: 35,
  is_artisan: 36,
  is_street_vendor: 36,
  is_tea_garden_worker: 36,
  is_unorganised_worker: 37,
  is_unemployed: 37,
  is_entrepreneur: 38,
  disaster_affected: 39,
};

export function nextQuestion(
  evaluations: SchemeEvaluation[],
  skipFields: Set<string> = new Set(),
  preferredGroupFields: Set<string> = new Set(),
  askedCount = 0,
  maxQuestions = Number.POSITIVE_INFINITY,
  followUpPriorityFields: Set<string> = new Set()
): string | null {
  if (Number.isFinite(maxQuestions) && askedCount >= maxQuestions) return null;

  const maybeEvals = evaluations.filter((e) => e.outcome === 'maybe');
  if (maybeEvals.length === 0) return null;

  const counts = new Map<string, number>();
  for (const ev of maybeEvals) {
    const uniqueMissing = new Set(ev.evalResult.missing);
    for (const field of uniqueMissing) {
      if (skipFields.has(field)) continue;
      counts.set(field, (counts.get(field) ?? 0) + 1);
    }
  }

  if (counts.size === 0) return null;

  const getRank = (field: string): number => {
    if (followUpPriorityFields.has(field)) {
      return (FIELD_PHASE_PRIORITY[field] ?? 50) - 60; // Phase 0: immediate follow-up
    }
    const basePhase = FIELD_PHASE_PRIORITY[field] ?? 45;
    // Keep age/gender/occupation strictly ordered (10, 11, 12) before group-specific fields (14) and income_band (16)
    if (basePhase < 20) {
      return basePhase;
    }
    if (preferredGroupFields.has(field)) {
      return 14;
    }
    return Math.floor(basePhase / 10) * 10;
  };

  const entries = Array.from(counts.entries());
  entries.sort((a, b) => {
    const [fieldA, countA] = a;
    const [fieldB, countB] = b;
    const rankA = getRank(fieldA);
    const rankB = getRank(fieldB);
    if (rankA !== rankB) return rankA - rankB;

    const prefA = preferredGroupFields.has(fieldA) ? 1 : 0;
    const prefB = preferredGroupFields.has(fieldB) ? 1 : 0;
    if (prefA !== prefB && Math.abs(countA - countB) <= 1) {
      return prefB - prefA;
    }
    if (countB !== countA) return countB - countA;
    if (prefA !== prefB) return prefB - prefA;
    return (FIELD_PHASE_PRIORITY[fieldA] ?? 45) - (FIELD_PHASE_PRIORITY[fieldB] ?? 45);
  });

  return entries[0][0];
}

export function documentGap(evaluations: SchemeEvaluation[], documentsHeld: string[]): DocumentGapResult {
  const relevant = evaluations.filter((e) => e.outcome === 'eligible' || e.outcome === 'maybe');
  const perScheme: DocumentGapResult['perScheme'] = {};
  const docToSchemes = new Map<string, Map<string, Scheme>>();

  for (const ev of relevant) {
    const resolved = resolveSchemeDocuments(ev.scheme.documents, documentsHeld);
    perScheme[ev.scheme.id] = resolved;

    for (const req of resolved.missing) {
      const candidateIds = 'id' in req ? [req.id] : req.any_of;
      for (const docId of candidateIds) {
        if (!docToSchemes.has(docId)) {
          docToSchemes.set(docId, new Map());
        }
        docToSchemes.get(docId)!.set(ev.scheme.id, ev.scheme);
      }
    }
  }

  const missingRanked: DocumentUnlockAggregate[] = Array.from(docToSchemes.entries())
    .map(([docId, schemeMap]) => ({
      docId,
      unlocksCount: schemeMap.size,
      schemeIds: Array.from(schemeMap.keys()),
      schemes: Array.from(schemeMap.values()),
    }))
    .sort((a, b) => b.unlocksCount - a.unlocksCount || a.docId.localeCompare(b.docId));

  return {
    perScheme,
    missingRanked,
  };
}

export function computeGroupTags(profile: Partial<CitizenProfile>): string[] {
  const tags = new Set<string>(Array.isArray(profile.group_tags) ? profile.group_tags : []);

  if (profile.gender === 'female' && (typeof profile.age !== 'number' || profile.age >= 18)) {
    tags.add('women');
  }
  if (profile.gender === 'female' && typeof profile.age === 'number' && profile.age >= 13 && profile.age <= 19) {
    tags.add('adolescent_girls');
  }
  if (typeof profile.age === 'number' && profile.age >= 60) {
    tags.add('elderly');
  }
  if (profile.marital_status === 'widow' || profile.marital_status === 'separated' || profile.marital_status === 'divorced') {
    tags.add('widows_single_women');
  }
  if (profile.is_pregnant === true || profile.is_lactating === true) {
    tags.add('pregnant_lactating_mothers');
  }
  if ((typeof profile.child_age === 'number' && profile.child_age <= 14) || profile.has_children_under_18 === true) {
    tags.add('children_infants');
  }
  if (profile.is_student === true || profile.occupation === 'student') {
    tags.add('students');
  }
  if (profile.is_unemployed === true || profile.occupation === 'unemployed') {
    tags.add('unemployed_youth');
  }
  if (profile.occupation === 'farmer' || profile.owns_land === true) {
    tags.add('farmers');
  }
  if (profile.is_tenant_farmer === true || profile.occupation === 'tenant_farmer') {
    tags.add('tenant_sharecroppers');
  }
  if (profile.is_fisher === true || profile.occupation === 'fisher') {
    tags.add('fishermen');
  }
  if (profile.is_artisan === true || profile.occupation === 'artisan') {
    tags.add('artisans_weavers');
  }
  if (profile.is_unorganised_worker === true || profile.occupation === 'labourer') {
    tags.add('unorganised_workers');
  }
  if (profile.is_construction_worker === true || profile.occupation === 'construction_worker') {
    tags.add('construction_workers');
  }
  if (profile.is_domestic_worker === true || profile.occupation === 'domestic_worker') {
    tags.add('domestic_workers');
  }
  if (profile.is_street_vendor === true || profile.occupation === 'street_vendor') {
    tags.add('street_vendors');
  }
  if (profile.is_gig_worker === true || profile.occupation === 'gig_worker') {
    tags.add('gig_platform_workers');
  }
  if (profile.is_migrant === true || (profile.home_state && profile.state && profile.home_state !== profile.state)) {
    tags.add('migrant_workers');
  }
  if (profile.is_tea_garden_worker === true || profile.occupation === 'tea_garden_worker') {
    tags.add('tea_garden_workers');
  }
  if (profile.is_disabled === true) {
    tags.add('persons_with_disabilities');
  }
  if (profile.has_chronic_illness === true) {
    tags.add('chronic_illness_patients');
  }
  if (profile.income_band === 1 || profile.income_band === 2 || profile.has_ration_card === true) {
    tags.add('bpl_low_income');
  }
  if (profile.house_type === 'kutcha' || profile.house_type === 'homeless') {
    tags.add('housing_seekers');
  }
  if (profile.category === 'sc') tags.add('sc');
  if (profile.category === 'st') tags.add('st');
  if (profile.category === 'obc') tags.add('obc');
  if (profile.is_minority_community === true) tags.add('minorities');
  if (profile.gender === 'transgender') tags.add('transgender_persons');
  if (profile.is_orphan === true) tags.add('orphans_vulnerable_children');
  if (profile.is_shg_member === true || profile.is_entrepreneur === true) {
    tags.add('self_help_groups_entrepreneurs');
  }
  if (profile.is_ex_serviceman === true || profile.occupation === 'ex_serviceman') {
    tags.add('ex_servicemen_families');
  }
  if (profile.disaster_affected === true) tags.add('disaster_flood_affected');
  if (profile.occupation === 'artist_sportsperson') tags.add('sportspersons_artists');

  if (Array.isArray(profile.excluded_group_tags)) {
    for (const excluded of profile.excluded_group_tags) {
      tags.delete(excluded);
    }
  }

  return Array.from(tags);
}

export function runSchemeTests(scheme: Scheme): Array<{
  index: number;
  passed: boolean;
  expected: SchemeOutcome;
  actual: SchemeOutcome;
  expectedMissing?: string[];
  actualMissing: string[];
}> {
  if (!scheme.tests || scheme.tests.length === 0) return [];
  return scheme.tests.map((test, index) => {
    const res = evaluateScheme(scheme, test.profile);
    const outcomeMatches = res.outcome === test.expect;
    const missingMatches =
      !test.missing ||
      test.missing.every((m) => res.evalResult.missing.includes(m));
    return {
      index,
      passed: outcomeMatches && missingMatches,
      expected: test.expect,
      actual: res.outcome,
      expectedMissing: test.missing,
      actualMissing: res.evalResult.missing,
    };
  });
}
