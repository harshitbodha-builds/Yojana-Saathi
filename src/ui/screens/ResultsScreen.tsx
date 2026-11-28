import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  HeartPulse,
  IndianRupee,
  Mic,
  Pencil,
  RotateCcw,
  Sprout,
  Square,
  UserPlus,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useReducedMotion } from 'motion/react';
import type {
  CaseRecord,
  CitizenProfile,
  LanguageCode,
  Scheme,
  SchemeEvaluation,
} from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import {
  estimateAnnualCashBenefits,
  formatINR,
  getMatchStrength,
  getOneLineBenefit,
  getUrgentDeadlineDays,
  matchesTopicCategory,
  sortEvaluationsByStrength,
  type MatchStrength,
  type SchemeTopicCategory,
} from '../../utils/schemeDisplay';
import { toggleSpeakText } from '../../voice/speech';
import { Button } from '../components/Button';
import { Chip } from '../components/Chip';
import { EmptyState } from '../components/EmptyState';
import { ScamWarningBanner } from '../components/ScamWarningBanner';
import { SchemeTicket, SchemeTicketSkeleton } from '../components/SchemeTicket';
import { SpeechToggleButton, useSpeechPlayback } from '../components/SpeechToggleButton';
import type { StatusTone } from '../components/StatusBadge';
import { VoiceAnswerPanel } from '../components/VoiceAnswerPanel';
import { SchemeDetailView } from './SchemeDetailView';

interface ResultsScreenProps {
  lang: LanguageCode;
  slowSpeech: boolean;
  speechEnabled?: boolean;
  helperMode: boolean;
  activeProfile: CitizenProfile;
  schemes: Scheme[];
  evaluations: SchemeEvaluation[];
  savedCases: CaseRecord[];
  isLoading?: boolean;
  onApplyExtractedFields?: (fields: Record<string, unknown>) => Promise<void>;
  onToggleDocument?: (docId: string) => void;
  onSaveCase: (ev: SchemeEvaluation) => void;
  onAnswerField: (fieldId: string) => void;
  onOpenDocuments: () => void;
  onOpenOffices: () => void;
  onAddFamilyMember: () => void;
  onEditAnswers: () => void;
  onNewCheck: () => void;
  initialSchemeId?: string | null;
  onClearInitialScheme?: () => void;
}

function formatFieldLabel(fieldId: string, lang: LanguageCode): string {
  const t = getDict(lang);
  const entry = (t.fields as Record<string, { q: string }>)[fieldId];
  return (entry?.q ?? fieldId.replace(/_/g, ' ')).replace(/\?$/, '');
}

function formatFieldValue(fieldId: string, val: unknown, lang: LanguageCode): string {
  const t = getDict(lang);
  if (val === true) return t.interview.yes;
  if (val === false) return t.interview.no;
  if (Array.isArray(val)) return val.map((v) => formatFieldValue(fieldId, v, lang)).join(', ');
  const entry = (t.fields as Record<string, { options?: Record<string, string> }>)[fieldId];
  if (entry?.options?.[String(val)]) return entry.options[String(val)];
  return String(val ?? '—');
}

function getStrengthBadgeMeta(
  strength: MatchStrength,
  lang: LanguageCode
): { tone: StatusTone; label: string } {
  const t = getDict(lang);
  switch (strength) {
    case 'strong':
      return { tone: 'eligible', label: t.results.strengthStrong };
    case 'likely':
      return { tone: 'ready', label: t.results.strengthLikely };
    case 'check':
      return { tone: 'maybe', label: t.results.strengthCheck };
    default:
      return { tone: 'not_eligible', label: t.results.notEligible };
  }
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  lang,
  slowSpeech,
  speechEnabled = true,
  helperMode,
  activeProfile,
  schemes,
  evaluations,
  savedCases,
  isLoading = false,
  onApplyExtractedFields,
  onToggleDocument,
  onSaveCase,
  onAnswerField,
  onOpenDocuments,
  onOpenOffices,
  onAddFamilyMember,
  onEditAnswers,
  onNewCheck,
  initialSchemeId,
  onClearInitialScheme,
}) => {
  const t = getDict(lang);
  const shouldReduceMotion = useReducedMotion();
  const [topicFilter, setTopicFilter] = useState<SchemeTopicCategory>('all');
  const [showOtherSchemes, setShowOtherSchemes] = useState(false);
  const [enteringSkeleton, setEnteringSkeleton] = useState(
    () => !shouldReduceMotion && !initialSchemeId
  );
  const playback = useSpeechPlayback();
  const [selectedSchemeId, setSelectedSchemeId] = useState<string | null>(null);
  const [showVoiceQa, setShowVoiceQa] = useState(false);

  useEffect(() => {
    if (!enteringSkeleton) return;
    const id = window.setTimeout(() => setEnteringSkeleton(false), 240);
    return () => window.clearTimeout(id);
  }, [enteringSkeleton]);

  const syncSchemeUrlParam = (schemeId: string | null) => {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    try {
      const url = new URL(window.location.href);
      if (schemeId) {
        url.searchParams.set('scheme', schemeId);
      } else {
        url.searchParams.delete('scheme');
      }
      window.history.replaceState(null, '', url.toString());
    } catch {
      // Ignore history errors in restricted contexts
    }
  };

  const openSchemeDetail = (ev: SchemeEvaluation) => {
    setSelectedSchemeId(ev.scheme.id);
    syncSchemeUrlParam(ev.scheme.id);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: shouldReduceMotion ? 'auto' : 'smooth' });
    }
  };

  const closeSchemeDetail = () => {
    setSelectedSchemeId(null);
    syncSchemeUrlParam(null);
  };

  useEffect(() => {
    if (!initialSchemeId || evaluations.length === 0) return;
    const match = evaluations.find((e) => e.scheme.id === initialSchemeId);
    if (match) {
      setSelectedSchemeId(match.scheme.id);
      syncSchemeUrlParam(match.scheme.id);
    }
    onClearInitialScheme?.();
  }, [initialSchemeId, evaluations, onClearInitialScheme]);

  useEffect(() => {
    if (!selectedSchemeId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSchemeDetail();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedSchemeId]);

  const reading = playback.speaking && playback.activeId === 'results_top3';

  const eligible = useMemo(
    () => evaluations.filter((e) => e.outcome === 'eligible'),
    [evaluations]
  );
  const maybe = useMemo(
    () => evaluations.filter((e) => e.outcome === 'maybe'),
    [evaluations]
  );
  const notEligible = useMemo(
    () => evaluations.filter((e) => e.outcome === 'not_eligible'),
    [evaluations]
  );

  const qualifyingSorted = useMemo(
    () => sortEvaluationsByStrength([...eligible, ...maybe]),
    [eligible, maybe]
  );

  const qualifyCount = qualifyingSorted.length;

  const benefitEstimate = useMemo(
    () => estimateAnnualCashBenefits(qualifyingSorted),
    [qualifyingSorted]
  );

  const categoryCounts = useMemo(() => {
    const cats: SchemeTopicCategory[] = ['all', 'money', 'health', 'education', 'farming', 'women'];
    const map: Record<SchemeTopicCategory, number> = {
      all: qualifyingSorted.length,
      money: 0,
      health: 0,
      education: 0,
      farming: 0,
      women: 0,
    };
    for (const c of cats) {
      if (c === 'all') continue;
      map[c] = qualifyingSorted.filter((ev) => matchesTopicCategory(ev.scheme, c)).length;
    }
    return map;
  }, [qualifyingSorted]);

  const filteredQualifying = useMemo(
    () => qualifyingSorted.filter((ev) => matchesTopicCategory(ev.scheme, topicFilter)),
    [qualifyingSorted, topicFilter]
  );

  const filteredNotEligible = useMemo(
    () => notEligible.filter((ev) => matchesTopicCategory(ev.scheme, topicFilter)),
    [notEligible, topicFilter]
  );

  const savedSchemeIds = useMemo(
    () => new Set(savedCases.map((c) => c.scheme_id)),
    [savedCases]
  );

  const handleReadTop3 = () => {
    if (!speechEnabled) return;
    const top = qualifyingSorted.slice(0, 3);
    if (top.length === 0) {
      toggleSpeakText('results_top3', t.results.notEligible, lang, { slow: slowSpeech });
      return;
    }
    const script = top
      .map((ev, i) => {
        const strength = getStrengthBadgeMeta(getMatchStrength(ev), lang);
        const name = pickLocalized(ev.scheme.name, lang);
        const benefit = getOneLineBenefit(ev.scheme, lang);
        return `${i + 1}. ${strength.label}: ${name}. ${benefit}.`;
      })
      .join(' ');
    toggleSpeakText('results_top3', `${script} ${t.app.scamWarning}`, lang, {
      slow: slowSpeech,
    });
  };

  const strongCount = qualifyingSorted.filter((e) => getMatchStrength(e) === 'strong').length;
  const likelyCount = qualifyingSorted.filter((e) => getMatchStrength(e) === 'likely').length;
  const checkCount = qualifyingSorted.filter((e) => getMatchStrength(e) === 'check').length;

  const benefitEstimateParts: string[] = [];
  if (benefitEstimate.annualCashTotal > 0) {
    benefitEstimateParts.push(`${formatINR(benefitEstimate.annualCashTotal)}${t.results.perYear}`);
  }
  if (benefitEstimate.oneTimeGrantTotal > 0) {
    benefitEstimateParts.push(
      `${formatINR(benefitEstimate.oneTimeGrantTotal)} ${t.results.oneTimeGrantsNote}`
    );
  }
  if (benefitEstimate.hasHealthCover) {
    benefitEstimateParts.push(t.results.healthCoverNote);
  }

  const filterChips: Array<{
    id: SchemeTopicCategory;
    label: string;
    icon?: React.ReactNode;
  }> = [
    { id: 'all', label: t.results.filters.all },
    { id: 'money', label: t.results.filters.money, icon: <IndianRupee className="h-3.5 w-3.5 stroke-[1.85]" /> },
    { id: 'health', label: t.results.filters.health, icon: <HeartPulse className="h-3.5 w-3.5 stroke-[1.85]" /> },
    { id: 'education', label: t.results.filters.education, icon: <GraduationCap className="h-3.5 w-3.5 stroke-[1.85]" /> },
    { id: 'farming', label: t.results.filters.farming, icon: <Sprout className="h-3.5 w-3.5 stroke-[1.85]" /> },
    { id: 'women', label: t.results.filters.women, icon: <UserRound className="h-3.5 w-3.5 stroke-[1.85]" /> },
  ];

  const showSkeleton = isLoading || enteringSkeleton;
  const topMatch = !showSkeleton && filteredQualifying.length > 0 ? filteredQualifying[0] : null;
  const compactMatches = !showSkeleton && filteredQualifying.length > 1 ? filteredQualifying.slice(1) : [];

  const renderSchemeTicketCard = (
    ev: SchemeEvaluation,
    variant: 'featured' | 'compact'
  ) => {
    const isSaved = savedSchemeIds.has(ev.scheme.id);
    const name = pickLocalized(ev.scheme.name, lang);
    const benefitLine = getOneLineBenefit(ev.scheme, lang);
    const strength = getMatchStrength(ev);
    const strengthMeta = getStrengthBadgeMeta(strength, lang);

    const deptTag =
      ev.scheme.level === 'central'
        ? t.results.deptCentral
        : ev.scheme.state === 'WB'
          ? `${t.results.deptState} · ${t.stateSelect.wb}`
          : ev.scheme.state === 'AS'
            ? `${t.results.deptState} · ${t.stateSelect.as}`
            : t.results.deptState;

    const urgentDays = getUrgentDeadlineDays(ev.scheme.deadline);
    const urgentDeadlineLabel =
      urgentDays !== null
        ? urgentDays <= 14
          ? `${urgentDays} ${t.results.daysLeft}`
          : t.results.deadlineUrgent
        : null;

    const docsLabel =
      ev.outcome === 'not_eligible'
        ? `${ev.scheme.documents.length} ${t.docs.schemeWord}`
        : `${t.results.docsNeeded}: ${ev.docsHave.length} ${t.results.docsReadyCount} · ${ev.docsMissing.length} ${t.results.docsMissingCount}`;

    const extraContent = (
      <div className="space-y-2.5 pt-0.5">
        {ev.isMigrantHomeStateMatch && (
          <p className="text-xs font-semibold text-[var(--ys-green-ink)]">
            {t.results.migrantHomeNote} ({ev.scheme.state})
          </p>
        )}

        {/* Why eligible (compact on featured, subtle on eligible) */}
        {ev.outcome === 'eligible' && ev.evalResult.matchedReasons.length > 0 && variant === 'featured' && (
          <div className="rounded-[12px] border border-[var(--ys-sage-border)] bg-[var(--ys-sage)]/45 px-3.5 py-2.5 text-xs text-[var(--ys-green-ink)]">
            <span className="font-semibold">{t.results.whyEligible}: </span>
            {ev.evalResult.matchedReasons
              .map((m) => formatFieldLabel(m.field, lang))
              .join(' · ')}
          </div>
        )}

        {/* Missing info quick-answer buttons when Check / Maybe */}
        {ev.outcome === 'maybe' && ev.evalResult.missing.length > 0 && (
          <div className="rounded-[12px] border border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)]/70 px-3 py-2.5 space-y-2 text-xs text-[var(--ys-amber-ink)]">
            <div>
              <span className="font-semibold">{t.results.missingInfo}: </span>
              {ev.evalResult.missing.map((f) => formatFieldLabel(f, lang)).join(', ')}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ev.evalResult.missing.slice(0, 2).map((fieldId) => (
                <button
                  key={fieldId}
                  type="button"
                  onClick={() => onAnswerField(fieldId)}
                  className="min-h-[34px] rounded-[10px] border border-[var(--ys-marigold-border)] bg-[var(--ys-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ys-amber-ink)] transition hover:bg-[var(--ys-marigold-soft)] cursor-pointer"
                >
                  {formatFieldLabel(fieldId, lang)}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Failed reasons when inspecting non-matching schemes */}
        {ev.outcome === 'not_eligible' && ev.evalResult.failedReasons.length > 0 && (
          <div className="rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-paper)] px-3 py-2 text-xs text-[var(--ys-muted)]">
            <span className="font-semibold text-[var(--ys-ink)]">{t.results.failedReason}: </span>
            {ev.evalResult.failedReasons
              .map(
                (f) =>
                  `${formatFieldLabel(f.field, lang)} (${formatFieldValue(f.field, f.actual, lang)})`
              )
              .join(' · ')}
          </div>
        )}
      </div>
    );

    const footerActions = (
      <>
        <SpeechToggleButton
          speechId={`scheme_card_${ev.scheme.id}`}
          text={`${strengthMeta.label}: ${name}. ${benefitLine}.`}
          lang={lang}
          slowSpeech={slowSpeech}
          compact
          className="min-h-[44px] min-w-[44px]"
          ariaLabel={`${t.consent.listenBtn}: ${name}`}
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() => openSchemeDetail(ev)}
          className="flex-1 min-w-[120px]"
        >
          {t.results.viewDetails}
        </Button>
        {ev.outcome !== 'not_eligible' && (
          <Button
            variant={isSaved ? 'ghost' : variant === 'featured' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => onSaveCase(ev)}
            leftIcon={
              isSaved ? (
                <BookmarkCheck className="h-4 w-4 stroke-[2] text-[var(--ys-green-ink)]" />
              ) : (
                <BookmarkPlus className="h-4 w-4 stroke-[2]" />
              )
            }
            className={
              isSaved
                ? 'border border-[var(--ys-sage-border)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                : ''
            }
          >
            {isSaved ? t.results.savedCase : t.results.saveCase}
          </Button>
        )}
      </>
    );

    return (
      <SchemeTicket
        key={ev.scheme.id}
        scheme={ev.scheme}
        lang={lang}
        variant={variant}
        outcome={ev.outcome}
        strengthTone={strengthMeta.tone}
        strengthLabel={strengthMeta.label}
        departmentTag={deptTag}
        benefitHeadline={benefitLine}
        urgentDeadlineLabel={urgentDeadlineLabel}
        urgentDeadlineCritical={urgentDays !== null && urgentDays < 3}
        featuredBadgeLabel={variant === 'featured' ? t.results.topMatchLabel : undefined}
        docsLabel={docsLabel}
        extraContent={extraContent}
        footerActions={footerActions}
      />
    );
  };

  const selectedEvaluation = selectedSchemeId
    ? evaluations.find((e) => e.scheme.id === selectedSchemeId) ?? null
    : null;

  if (selectedEvaluation) {
    return (
      <SchemeDetailView
        evaluation={selectedEvaluation}
        lang={lang}
        slowSpeech={slowSpeech}
        activeProfile={activeProfile}
        isSaved={savedSchemeIds.has(selectedEvaluation.scheme.id)}
        onToggleDocument={onToggleDocument}
        onSaveCase={onSaveCase}
        onOpenDocuments={() => {
          closeSchemeDetail();
          onOpenDocuments();
        }}
        onOpenOffices={() => {
          closeSchemeDetail();
          onOpenOffices();
        }}
        onBack={closeSchemeDetail}
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-5">
      {/* Warm Editorial Summary Header */}
      <section className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="space-y-2">
            <h1 className="font-serif text-[1.65rem] sm:text-[2.1rem] font-semibold tracking-tight text-[var(--ys-ink)] text-balance leading-tight">
              {t.results.qualifyHeadlinePrefix}{' '}
              <span className="text-[var(--ys-green-ink)] tabular-nums">{qualifyCount}</span>{' '}
              {qualifyCount === 1
                ? t.results.qualifyHeadlineSingle
                : t.results.qualifyHeadlinePlural}
            </h1>

            {benefitEstimateParts.length > 0 && (
              <p className="inline-flex flex-wrap items-center gap-1.5 rounded-[12px] border border-[var(--ys-sage-border)] bg-[var(--ys-sage)]/55 px-3 py-1.5 text-xs sm:text-sm font-semibold text-[var(--ys-green-ink)] tabular-nums">
                <span>{t.results.benefitEstPrefix}</span>
                <span>{benefitEstimateParts.join(' · ')}</span>
              </p>
            )}

            <p className="text-xs sm:text-sm text-[var(--ys-muted)] tabular-nums">
              {t.results.strengthStrong}: {strongCount} · {t.results.strengthLikely}: {likelyCount} · {t.results.strengthCheck}: {checkCount}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!speechEnabled}
              onClick={handleReadTop3}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-[var(--ys-radius-control)] border px-4 py-2 text-sm font-semibold transition whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer ${
                reading
                  ? 'border-[var(--ghost)] bg-[var(--ghost-dim)] text-[var(--ghost)] shadow-[var(--focus-halo)]'
                  : 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)] hover:bg-[var(--ghost-strong)] hover:border-[var(--ghost-strong)]'
              }`}
            >
              {!speechEnabled ? (
                <VolumeX className="h-4 w-4 stroke-[1.85]" />
              ) : reading ? (
                <Square className="h-4 w-4 stroke-[1.85]" />
              ) : (
                <Volume2 className="h-4 w-4 stroke-[1.85]" />
              )}
              <span>
                {!speechEnabled
                  ? t.settings.speechOff
                  : reading
                    ? t.results.stopReading
                    : t.results.readTop3}
              </span>
            </button>

            <Button
              variant={showVoiceQa ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setShowVoiceQa((prev) => !prev)}
              aria-expanded={showVoiceQa}
              leftIcon={<Mic className="h-4 w-4 stroke-[1.85]" />}
            >
              {t.voice.askBtn}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={onEditAnswers}
              leftIcon={<Pencil className="h-4 w-4 stroke-[1.85]" />}
            >
              {t.results.editAnswers}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={onNewCheck}
              leftIcon={<RotateCcw className="h-4 w-4 stroke-[1.85]" />}
            >
              {t.results.newCheck}
            </Button>

            {helperMode && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onAddFamilyMember}
                leftIcon={<UserPlus className="h-4 w-4 stroke-[1.85]" />}
              >
                {t.results.addFamilyMember}
              </Button>
            )}
          </div>
        </div>

        <div className="ys-kantha-line" aria-hidden="true" />
      </section>

      {showVoiceQa && (
        <VoiceAnswerPanel
          lang={lang}
          slowSpeech={slowSpeech}
          speechEnabled={speechEnabled}
          profile={activeProfile}
          schemes={schemes}
          onApplyExtractedFields={onApplyExtractedFields}
          onClose={() => setShowVoiceQa(false)}
          compact
        />
      )}

      {/* Scam warning & disclaimer */}
      <ScamWarningBanner lang={lang} />

      {/* Category Filter Chips (pins below top header when scrolling down) */}
      <div
        role="region"
        aria-label="Scheme categories"
        className="sticky top-[54px] md:top-[60px] z-20 -mx-4 px-4 py-2.5 bg-[var(--bg)] border-y border-[var(--border)]"
      >
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 sm:flex-wrap">
          {filterChips.map((chip) => (
            <Chip
              key={chip.id}
              selected={topicFilter === chip.id}
              icon={chip.icon}
              count={categoryCounts[chip.id]}
              onClick={() => setTopicFilter(chip.id)}
            >
              {chip.label}
            </Chip>
          ))}
        </div>
      </div>

      {/* Skeleton Loading State Matching Ticket Shape */}
      {showSkeleton ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading matching schemes">
          <SchemeTicketSkeleton variant="featured" />
          <div className="grid gap-4 md:grid-cols-2">
            <SchemeTicketSkeleton />
            <SchemeTicketSkeleton />
            <SchemeTicketSkeleton />
            <SchemeTicketSkeleton />
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredQualifying.length === 0 ? (
            <EmptyState
              illustration="search"
              title={t.results.noFilterMatches}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {topicFilter !== 'all' && (
                    <Button variant="secondary" size="sm" onClick={() => setTopicFilter('all')}>
                      {t.results.filters.all}
                    </Button>
                  )}
                  <Button variant="primary" size="sm" onClick={onEditAnswers}>
                    {t.results.editAnswers}
                  </Button>
                </div>
              }
            />
          ) : (
            <div className="space-y-5">
              {/* Top Match: Larger Featured Ticket */}
              {topMatch && (
                <div>{renderSchemeTicketCard(topMatch, 'featured')}</div>
              )}

              {/* Remaining Qualifying Matches: Compact Ticket Grid */}
              {compactMatches.length > 0 && (
                <div className="grid gap-4 md:grid-cols-2">
                  {compactMatches.map((ev) => renderSchemeTicketCard(ev, 'compact'))}
                </div>
              )}
            </div>
          )}

          {/* Collapsible Non-Matching Schemes for Full Transparency */}
          {filteredNotEligible.length > 0 && (
            <div className="pt-2 space-y-4">
              <div className="ys-kantha-line" aria-hidden="true" />
              <div className="flex justify-center sm:justify-start">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowOtherSchemes((prev) => !prev)}
                  rightIcon={
                    showOtherSchemes ? (
                      <ChevronUp className="h-4 w-4 stroke-[1.85]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 stroke-[1.85]" />
                    )
                  }
                >
                  {showOtherSchemes ? t.results.hideNotEligible : t.results.showNotEligible} (
                  {filteredNotEligible.length})
                </Button>
              </div>

              {showOtherSchemes && (
                <div className="grid gap-4 md:grid-cols-2">
                  {filteredNotEligible.map((ev) => renderSchemeTicketCard(ev, 'compact'))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
