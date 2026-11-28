import type { LanguageCode, Scheme, SchemeEvaluation } from '../engine/types';
import { getDict, pickLocalized } from '../i18n';

export type SchemeTopicCategory =
  | 'all'
  | 'money'
  | 'health'
  | 'education'
  | 'farming'
  | 'women';

export type MatchStrength = 'strong' | 'likely' | 'check' | 'not_eligible';

export function getMatchStrength(ev: SchemeEvaluation): MatchStrength {
  if (ev.outcome === 'eligible') {
    if (ev.docsMissing.length === 0 || ev.evalResult.matchedReasons.length >= 2) {
      return 'strong';
    }
    return 'likely';
  }
  if (ev.outcome === 'maybe') {
    if (ev.evalResult.missing.length <= 1) {
      return 'likely';
    }
    return 'check';
  }
  return 'not_eligible';
}

const STRENGTH_RANK: Record<MatchStrength, number> = {
  strong: 0,
  likely: 1,
  check: 2,
  not_eligible: 3,
};

export function sortEvaluationsByStrength(evaluations: SchemeEvaluation[]): SchemeEvaluation[] {
  return [...evaluations].sort((a, b) => {
    const rankDiff = STRENGTH_RANK[getMatchStrength(a)] - STRENGTH_RANK[getMatchStrength(b)];
    if (rankDiff !== 0) return rankDiff;
    // Prefer schemes with fewer missing fields / more matched reasons / fewer missing docs
    const missingDiff = a.evalResult.missing.length - b.evalResult.missing.length;
    if (missingDiff !== 0) return missingDiff;
    const docsDiff = a.docsMissing.length - b.docsMissing.length;
    if (docsDiff !== 0) return docsDiff;
    return b.evalResult.matchedReasons.length - a.evalResult.matchedReasons.length;
  });
}

export function matchesTopicCategory(scheme: Scheme, category: SchemeTopicCategory): boolean {
  if (category === 'all') return true;
  const groups = scheme.target_groups ?? [];
  const id = scheme.id.toLowerCase();
  const benefitEn = (scheme.benefit.en ?? '').toLowerCase();

  if (category === 'women') {
    return (
      groups.some((g) =>
        ['women', 'adolescent_girls', 'widows_single_women', 'pregnant_lactating_mothers'].includes(g)
      ) ||
      /(mahila|kanyashree|rupashree|lakshmir|orunodoi|nijut|arundhati|swanirbhar|widow|pmmvy|janani|ujjwala)/.test(
        id
      )
    );
  }

  if (category === 'farming') {
    return (
      groups.some((g) => ['farmers', 'tea_garden_workers'].includes(g)) ||
      /(kisan|krishak|krishi|shasya|chah_bagicha|crop|farmer)/.test(id)
    );
  }

  if (category === 'education') {
    return (
      groups.includes('students') ||
      /(kanyashree|nijut|sabooj|student|aikyashree|svmcm|sikshashree|pragyan|anundoram|sukanya|vishwakarma)/.test(
        id
      )
    );
  }

  if (category === 'health') {
    return (
      groups.includes('pregnant_lactating_mothers') ||
      /(ayushman|swasthya|atal_amrit|janani|pmmvy|shishu_sathi|samajik_suraksha)/.test(id) ||
      /(hospital|health cover|treatment|nutrition|maternity)/.test(benefitEn)
    );
  }

  if (category === 'money') {
    return (
      groups.some((g) =>
        [
          'bpl_low_income',
          'elderly',
          'widows_single_women',
          'persons_with_disabilities',
          'unemployed_youth',
          'street_vendors',
          'artisans_weavers',
          'self_help_groups_entrepreneurs',
          'housing_seekers',
          'disaster_flood_affected',
          'unorganised_workers',
        ].includes(g)
      ) ||
      /₹/.test(benefitEn) ||
      /(pension|grant|loan|allowance|stipend|cash)/.test(benefitEn)
    );
  }

  return true;
}

function parseIndianRupeeNumber(rawNumber: string, unitWord?: string): number {
  const numeric = Number(rawNumber.replace(/,/g, ''));
  if (Number.isNaN(numeric) || numeric <= 0) return 0;
  const u = (unitWord ?? '').toLowerCase();
  if (u.startsWith('lakh') || u === 'l') return numeric * 100000;
  if (u.startsWith('crore') || u === 'cr') return numeric * 10000000;
  return numeric;
}

export function getOneLineBenefit(scheme: Scheme, lang: LanguageCode): string {
  const t = getDict(lang);
  const full = pickLocalized(scheme.benefit, lang);
  const en = scheme.benefit.en ?? '';

  // For Bengali, Assamese, Hindi, Nepali: keep native localized wording cleanly truncated
  // unless we want crisp short phrasing—Wait: extracting the first clause before ';' or '(' or '.' keeps native script 100% natural!
  if (lang !== 'en') {
    const firstSentence = full.split(/[।.;]/)[0]?.trim() || full;
    return firstSentence.length > 82 ? `${firstSentence.slice(0, 79).trim()}…` : firstSentence;
  }

  // English: format crisp one-line headline e.g. "₹1,000/month" or "Up to ₹5 Lakh/year"
  const rangeMonthly = en.match(/₹\s*([\d,]+)\s*(?:per\s*month|\/month|\/mo)\b/i);
  if (rangeMonthly) {
    return `₹${rangeMonthly[1]}${t.results.perMonth}`;
  }

  const lakhYearly = en.match(/₹\s*([\d.]+)\s*(Lakh|L)\s*(?:per\s*(?:family\s*per\s*)?year|\/year|annual)/i);
  if (lakhYearly) {
    const prefix = /up to/i.test(en) ? 'Up to ' : '';
    return `${prefix}₹${lakhYearly[1]} Lakh${t.results.perYear}`;
  }

  const rangeYearly = en.match(/₹\s*([\d,]+)\s*(?:to|–|-)\s*₹?\s*([\d,]+)\s*(?:per\s*year|\/year)/i);
  if (rangeYearly) {
    return `₹${rangeYearly[1]}–₹${rangeYearly[2]}${t.results.perYear}`;
  }

  const singleYearly = en.match(/₹\s*([\d,]+)\s*(?:per\s*year|\/year|annual)/i);
  if (singleYearly) {
    return `₹${singleYearly[1]}${t.results.perYear}`;
  }

  const oneTimeMatch = en.match(/(?:one-time|seed capital|financial grant|cash incentive|toolkit|grant)[^₹]{0,24}₹\s*([\d,.]+(?:\s*Lakh)?)/i)
    ?? en.match(/₹\s*([\d,.]+(?:\s*Lakh)?)\s*(?:one-time|financial grant|cash incentive|grant|seed capital)/i);
  if (oneTimeMatch) {
    return `₹${oneTimeMatch[1].trim()} grant`;
  }

  const firstClause = full.split(/[.;]/)[0]?.trim() || full;
  return firstClause.length > 76 ? `${firstClause.slice(0, 73).trim()}…` : firstClause;
}

export interface BenefitEstimateSummary {
  annualCashTotal: number;
  oneTimeGrantTotal: number;
  hasHealthCover: boolean;
}

export function estimateAnnualCashBenefits(
  evaluations: SchemeEvaluation[]
): BenefitEstimateSummary {
  const qualifying = evaluations.filter((e) => e.outcome === 'eligible' || e.outcome === 'maybe');
  const basePool =
    evaluations.some((e) => e.outcome === 'eligible')
      ? evaluations.filter((e) => e.outcome === 'eligible')
      : qualifying;

  let annualCashTotal = 0;
  let oneTimeGrantTotal = 0;
  let hasHealthCover = false;

  for (const ev of basePool) {
    const en = ev.scheme.benefit.en ?? '';
    const lower = en.toLowerCase();

    if (/health cover|cashless.*treatment|hospital treatment/.test(lower)) {
      hasHealthCover = true;
      continue;
    }

    // Do not count loans or insurance sums as cash income
    if (/\bloan\b|\bcredit\b|death benefit|accidental insurance|life cover/.test(lower) && !/subsidy grant/.test(lower)) {
      continue;
    }

    const monthlyMatch = en.match(/₹\s*([\d,]+)\s*(?:per\s*month|\/month|\/mo|monthly)/i);
    if (monthlyMatch) {
      const monthly = parseIndianRupeeNumber(monthlyMatch[1]);
      if (monthly > 0 && monthly <= 20000) {
        annualCashTotal += monthly * 12;
        continue;
      }
    }

    const yearlyMatch = en.match(/₹\s*([\d,]+)\s*(?:per\s*year|\/year|annual)/i)
      ?? en.match(/₹\s*([\d,]+)\s*(?:to|–|-)\s*₹?\s*[\d,]+\s*(?:per\s*year|\/year)/i);
    if (yearlyMatch) {
      const yearly = parseIndianRupeeNumber(yearlyMatch[1]);
      if (yearly > 0 && yearly <= 200000) {
        annualCashTotal += yearly;
        continue;
      }
    }

    // Small direct one-time cash grants (exclude ₹1.2L+ housing grants from annual cash total)
    const grantMatch = en.match(/₹\s*([\d,]+)\s*(?:one-time|cash|financial grant|grant|incentive|seed capital)/i)
      ?? en.match(/(?:one-time|cash incentive|financial grant|seed capital)[^₹]{0,20}₹\s*([\d,]+)/i);
    if (grantMatch) {
      const grant = parseIndianRupeeNumber(grantMatch[1]);
      if (grant > 0 && grant <= 60000) {
        oneTimeGrantTotal += grant;
      }
    }
  }

  return { annualCashTotal, oneTimeGrantTotal, hasHealthCover };
}

export function getUrgentDeadlineDays(deadline: string | null | undefined): number | null {
  if (!deadline) return null;
  const trimmed = deadline.trim();
  if (!trimmed) return null;

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const diffDays = Math.ceil((parsed - Date.now()) / (1000 * 60 * 60 * 24));
    if (diffDays >= 0 && diffDays <= 30) {
      return diffDays;
    }
    return null;
  }

  if (/(urgent|closing soon|last date|ends soon)/i.test(trimmed)) {
    return 7;
  }

  return null;
}

export function formatINR(amount: number): string {
  try {
    return `₹${new Intl.NumberFormat('en-IN').format(Math.round(amount))}`;
  } catch {
    return `₹${Math.round(amount)}`;
  }
}
