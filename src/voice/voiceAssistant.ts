import { computeGroupTags, documentGap, evaluateProfileAgainstPack } from '../engine/rulesEngine';
import type {
  CitizenProfile,
  DocumentGapResult,
  LanguageCode,
  Scheme,
  SchemeEvaluation,
} from '../engine/types';
import { getDict, pickLocalized } from '../i18n';
import { DOCUMENTS_CATALOG, OFFICES_CATALOG } from '../packs/loader';
import { getDocName } from '../utils/helpers';
import { extractFieldsBuiltIn } from './fieldParser';

export interface VoiceAnswerResult {
  answerText: string;
  extractedFields: Record<string, unknown>;
  matchedSchemeIds: string[];
  usedAI: boolean;
  quotaNotice?: string;
}

let answerQuotaCooldownUntil = 0;

function formatFieldReadable(fieldId: string, lang: LanguageCode): string {
  const t = getDict(lang);
  const entry = (t.fields as Record<string, { q: string }>)[fieldId];
  return (entry?.q ?? fieldId.replace(/_/g, ' ')).replace(/\?$/, '');
}

function sanitizeProfileSummary(profile: CitizenProfile): Record<string, unknown> {
  const summary: Record<string, unknown> = {};
  const skip = new Set(['id', 'created_at', 'consent_given_at', 'documents_held', 'group_tags', 'selected_groups']);
  for (const [k, v] of Object.entries(profile)) {
    if (skip.has(k) || v === undefined || v === null || v === '') continue;
    summary[k] = v;
  }
  return summary;
}

function findMentionedScheme(question: string, evaluations: SchemeEvaluation[]): SchemeEvaluation | undefined {
  const lower = question.toLowerCase();
  return evaluations.find((ev) => {
    const names = [
      ev.scheme.name.en,
      ev.scheme.name.bn,
      ev.scheme.name.as,
      ev.scheme.name.hi,
      ev.scheme.name.ne,
      ev.scheme.id.replace(/_/g, ' '),
    ]
      .filter(Boolean)
      .map((s) => s!.toLowerCase());
    return names.some((name) => {
      const shortName = name.split('(')[0].trim();
      return (shortName.length >= 4 && lower.includes(shortName)) || lower.includes(name);
    });
  });
}

export function answerVoiceQuestionOffline(
  question: string,
  lang: LanguageCode,
  profile: CitizenProfile,
  evaluations: SchemeEvaluation[],
  docGap: DocumentGapResult
): { answerText: string; matchedSchemeIds: string[] } {
  const t = getDict(lang);
  const lower = question.toLowerCase();
  const eligible = evaluations.filter((e) => e.outcome === 'eligible');
  const maybe = evaluations.filter((e) => e.outcome === 'maybe');

  // 1. Specific scheme mentioned
  const mentioned = findMentionedScheme(question, evaluations);
  if (mentioned) {
    const name = pickLocalized(mentioned.scheme.name, lang);
    const benefit = pickLocalized(mentioned.scheme.benefit, lang);
    const statusLabel =
      mentioned.outcome === 'eligible'
        ? t.results.eligible
        : mentioned.outcome === 'maybe'
        ? t.results.maybe
        : t.results.notEligible;

    const missingParts: string[] = [];
    if (mentioned.evalResult.missing.length > 0) {
      missingParts.push(
        `${t.results.missingInfo}: ${mentioned.evalResult.missing.slice(0, 3).map((f) => formatFieldReadable(f, lang)).join(', ')}.`
      );
    }
    if (mentioned.docsMissing.length > 0) {
      const docsList = mentioned.docsMissing
        .slice(0, 3)
        .map((req) => ('id' in req ? getDocName(req.id, lang) : req.any_of.map((id) => getDocName(id, lang)).join(' / ')))
        .join(', ');
      missingParts.push(`${t.results.docsNeeded}: ${docsList}.`);
    }

    return {
      answerText: `${name} — ${statusLabel}. ${benefit} ${missingParts.join(' ')} ${t.app.scamWarning}`.trim(),
      matchedSchemeIds: [mentioned.scheme.id],
    };
  }

  // 2. Document query
  if (
    /document|doc|paper|certificate|কাগজ|নথি|প্রমাণপত্র|दस्तावेज|दस्तावेज़|कागजात/.test(lower)
  ) {
    if (docGap.missingRanked.length === 0) {
      const msg =
        eligible.length > 0
          ? `${t.results.eligible}: ${eligible.slice(0, 3).map((e) => pickLocalized(e.scheme.name, lang)).join(', ')}. ${t.app.scamWarning}`
          : `${t.confirm.noAnswersYet} ${t.app.scamWarning}`;
      return { answerText: msg, matchedSchemeIds: eligible.slice(0, 3).map((e) => e.scheme.id) };
    }
    const topDocs = docGap.missingRanked
      .slice(0, 3)
      .map((d) => `${getDocName(d.docId, lang)} (${d.unlocksCount} ${t.docs.schemesWord})`)
      .join(', ');
    return {
      answerText: `${t.docs.missingSection}: ${topDocs}. ${t.app.scamWarning}`,
      matchedSchemeIds: docGap.missingRanked[0]?.schemeIds.slice(0, 3) ?? [],
    };
  }

  // 3. Office / where to go query
  if (/office|where|near|address|অফিস|কোথায়|ক’লৈ|কাৰ্যালয়|দफ्तर|कार्यालय|कहाँ/.test(lower)) {
    const state = profile.state ?? 'WB';
    const matchingOffices = OFFICES_CATALOG.filter(
      (o) =>
        o.state === state &&
        (!profile.district || o.district.toLowerCase() === String(profile.district).toLowerCase())
    );
    const list = (matchingOffices.length > 0 ? matchingOffices : OFFICES_CATALOG.filter((o) => o.state === state)).slice(0, 2);
    const names = list.map((o) => `${o.name} (${o.address}, ${o.timings})`).join('; ');
    return {
      answerText: `${t.offices.title}: ${names}. ${t.app.scamWarning}`,
      matchedSchemeIds: [],
    };
  }

  // 4. General eligibility / scheme match summary
  const topMatches = [...eligible, ...maybe].slice(0, 3);
  if (topMatches.length === 0) {
    return {
      answerText: `${t.results.notEligible}. ${t.confirm.noAnswersYet} ${t.app.disclaimer}`,
      matchedSchemeIds: [],
    };
  }

  const lines = topMatches
    .map((ev) => {
      const status = ev.outcome === 'eligible' ? t.results.eligible : t.results.maybe;
      return `${pickLocalized(ev.scheme.name, lang)} (${status})`;
    })
    .join(', ');

  const docHint =
    docGap.missingRanked.length > 0
      ? ` ${t.docs.missingSection}: ${getDocName(docGap.missingRanked[0].docId, lang)}.`
      : '';

  return {
    answerText: `${t.results.eligible}: ${eligible.length}, ${t.results.maybe}: ${maybe.length}. ${lines}.${docHint} ${t.app.scamWarning}`,
    matchedSchemeIds: topMatches.map((m) => m.scheme.id),
  };
}

export async function askVoiceQuestion(params: {
  question: string;
  lang: LanguageCode;
  profile: CitizenProfile;
  schemes: Scheme[];
}): Promise<VoiceAnswerResult> {
  const { question, lang, profile, schemes } = params;

  // 1. Extract any profile facts spoken inside the question/statement deterministically
  const extractedFields = extractFieldsBuiltIn(question, lang);
  const simulatedProfile: CitizenProfile = {
    ...profile,
    ...extractedFields,
  };
  simulatedProfile.group_tags = computeGroupTags(simulatedProfile);

  // 2. Always evaluate eligibility deterministically using the rules engine
  const evaluations = evaluateProfileAgainstPack(schemes, simulatedProfile);
  const gap = documentGap(evaluations, simulatedProfile.documents_held ?? []);
  const offlineFallback = answerVoiceQuestionOffline(question, lang, simulatedProfile, evaluations, gap);

  if (typeof fetch !== 'function' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      answerText: offlineFallback.answerText,
      extractedFields,
      matchedSchemeIds: offlineFallback.matchedSchemeIds,
      usedAI: false,
    };
  }

  if (Date.now() < answerQuotaCooldownUntil) {
    return {
      answerText: offlineFallback.answerText,
      extractedFields,
      matchedSchemeIds: offlineFallback.matchedSchemeIds,
      usedAI: false,
      quotaNotice: 'AI voice phrasing quota reached; showing verified offline scheme rules answer.',
    };
  }

  const prioritized = [
    ...evaluations.filter((e) => e.outcome === 'eligible'),
    ...evaluations.filter((e) => e.outcome === 'maybe'),
  ].slice(0, 15);

  const evaluationsSummary = prioritized.map((ev) => ({
    id: ev.scheme.id,
    name: pickLocalized(ev.scheme.name, lang),
    outcome: ev.outcome,
    benefit: pickLocalized(ev.scheme.benefit, lang),
    missingFields: ev.evalResult.missing.map((f) => formatFieldReadable(f, lang)),
    docsMissing: ev.docsMissing.map((req) =>
      'id' in req ? getDocName(req.id, lang) : req.any_of.map((id) => getDocName(id, lang)).join(' / ')
    ),
    officeTypes: ev.scheme.where.office_type,
  }));

  const missingDocsSummary = gap.missingRanked.slice(0, 5).map((d) => {
    const docMeta = DOCUMENTS_CATALOG.find((item) => item.id === d.docId);
    return {
      docName: getDocName(d.docId, lang),
      unlocksCount: d.unlocksCount,
      howToGet: docMeta ? pickLocalized(docMeta.how_to_get, lang) : '',
    };
  });

  try {
    const resp = await fetch('/api/voice/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question,
        lang,
        profileSummary: sanitizeProfileSummary(simulatedProfile),
        evaluationsSummary,
        missingDocsSummary,
        stateCode: simulatedProfile.state ?? 'WB',
      }),
    });

    if (resp.status === 429 || resp.status === 503) {
      answerQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
      const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
      return {
        answerText: offlineFallback.answerText,
        extractedFields,
        matchedSchemeIds: offlineFallback.matchedSchemeIds,
        usedAI: false,
        quotaNotice: errBody.error || 'AI voice phrasing quota reached; showing verified offline scheme rules answer.',
      };
    }

    if (!resp.ok) {
      return {
        answerText: offlineFallback.answerText,
        extractedFields,
        matchedSchemeIds: offlineFallback.matchedSchemeIds,
        usedAI: false,
      };
    }

    const data = (await resp.json()) as { answerText?: string };
    const cleanAnswer = (data.answerText ?? '').trim();
    if (!cleanAnswer) {
      return {
        answerText: offlineFallback.answerText,
        extractedFields,
        matchedSchemeIds: offlineFallback.matchedSchemeIds,
        usedAI: false,
      };
    }

    return {
      answerText: cleanAnswer,
      extractedFields,
      matchedSchemeIds: offlineFallback.matchedSchemeIds,
      usedAI: true,
    };
  } catch {
    return {
      answerText: offlineFallback.answerText,
      extractedFields,
      matchedSchemeIds: offlineFallback.matchedSchemeIds,
      usedAI: false,
    };
  }
}
