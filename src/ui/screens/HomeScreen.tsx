import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  IndianRupee,
  MapPin,
  Pencil,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { CitizenProfile, LanguageCode, Scheme, SchemeEvaluation } from '../../engine/types';
import { getDict } from '../../i18n';
import {
  isVoiceInputAvailable,
  speakText,
  startVoiceCapture,
  stopSpeaking,
} from '../../voice/speech';
import { extractFieldsSmart } from '../../voice/fieldParser';
import type { ConversationScreen } from '../../conversation/machine';
import { Button } from '../components/Button';
import { MicOrb } from '../components/MicOrb';
import { SchemeTicket } from '../components/SchemeTicket';
import { SectionHeader } from '../components/SectionHeader';
import { SpeechToggleButton } from '../components/SpeechToggleButton';
import { VoiceAnswerPanel } from '../components/VoiceAnswerPanel';
import {
  VoiceTranscriptBubble,
  type VoiceBubbleState,
} from '../components/VoiceTranscriptBubble';

interface HomeScreenProps {
  lang: LanguageCode;
  slowSpeech: boolean;
  speechEnabled: boolean;
  helperMode: boolean;
  activeProfile: CitizenProfile;
  schemes: Scheme[];
  evaluations: SchemeEvaluation[];
  missingDocCount: number;
  caseCount: number;
  onStartCheck: () => void;
  onReviewAnswers: () => void;
  onNavigate: (screen: ConversationScreen) => void;
  onOpenScheme?: (schemeId: string) => void;
  onVoiceFieldsExtracted: (fields: Record<string, unknown>) => void;
  onApplyExtractedFields?: (fields: Record<string, unknown>) => Promise<void>;
}

const FEATURED_SCHEME_IDS_WB = [
  'wb_lakshmir_bhandar',
  'wb_swasthya_sathi',
  'wb_kanyashree',
  'as_orunodoi_3',
  'central_ayushman_pmjay',
  'central_pm_kisan',
];

const FEATURED_SCHEME_IDS_AS = [
  'as_orunodoi_3',
  'as_nijut_moina',
  'central_ayushman_pmjay',
  'wb_lakshmir_bhandar',
  'wb_swasthya_sathi',
  'central_pm_kisan',
];

const HEADLINE_ACCENT_WORD: Record<LanguageCode, string> = {
  en: 'schemes',
  bn: 'প্রকল্প',
  as: 'আঁচনি',
  hi: 'योजनाएं',
  ne: 'योजना',
};

function renderHeroHeadline(title: string, lang: LanguageCode): React.ReactNode {
  const keyword = HEADLINE_ACCENT_WORD[lang];
  const idx = keyword ? title.indexOf(keyword) : -1;
  if (idx === -1) return title;
  return (
    <>
      {title.slice(0, idx)}
      <span className="text-[var(--ghost)]">{title.slice(idx, idx + keyword.length)}</span>
      {title.slice(idx + keyword.length)}
    </>
  );
}

function StepIllustration({ step, highlighted }: { step: 1 | 2 | 3; highlighted: boolean }) {
  const circleFill = highlighted ? 'var(--ghost-dim)' : 'var(--bg)';
  const circleStroke = highlighted ? 'var(--ghost)' : 'var(--border)';
  const strokeColor = highlighted ? 'var(--ghost)' : 'var(--text-muted)';
  const accentFill = highlighted ? 'var(--ghost-dim)' : 'var(--surface-2)';

  if (step === 1) {
    return (
      <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className="h-14 w-14">
        <circle cx="32" cy="32" r="28" fill={circleFill} stroke={circleStroke} strokeWidth="1.5" />
        <rect x="26" y="16" width="12" height="20" rx="6" stroke={strokeColor} strokeWidth="1.75" />
        <path d="M20 30C20 36.6 25.4 42 32 42C38.6 42 44 36.6 44 30" stroke={strokeColor} strokeWidth="1.75" strokeLinecap="round" />
        <path d="M32 42V49M25 49H39" stroke={strokeColor} strokeWidth="1.75" strokeLinecap="round" />
        <path d="M14 25C12.5 28 12.5 32 14 35M50 25C51.5 28 51.5 32 50 35" stroke={strokeColor} strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  if (step === 2) {
    return (
      <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className="h-14 w-14">
        <circle cx="32" cy="32" r="28" fill={circleFill} stroke={circleStroke} strokeWidth="1.5" />
        <rect x="17" y="18" width="30" height="28" rx="4" stroke={strokeColor} strokeWidth="1.75" />
        <path d="M17 28H47" stroke={strokeColor} strokeWidth="1.5" strokeDasharray="3 3" />
        <path d="M24 36L29.5 41L40 31.5" stroke={strokeColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="43" cy="23" r="2.2" fill={strokeColor} />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" fill="none" aria-hidden="true" className="h-14 w-14">
      <circle cx="32" cy="32" r="28" fill={circleFill} stroke={circleStroke} strokeWidth="1.5" />
      <path d="M21 16H36L43 23V47C43 48.1 42.1 49 41 49H21C19.9 49 19 48.1 19 47V18C19 16.9 19.9 16 21 16Z" stroke={strokeColor} strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M36 16V23H43" stroke={strokeColor} strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M25 30H37M25 36H34" stroke={strokeColor} strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="38" cy="41" r="5" fill={accentFill} stroke={strokeColor} strokeWidth="1.75" />
      <path d="M36.2 41L37.5 42.3L40 39.8" stroke={strokeColor} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  lang,
  slowSpeech,
  speechEnabled,
  helperMode,
  activeProfile,
  schemes,
  evaluations,
  missingDocCount,
  caseCount,
  onStartCheck,
  onReviewAnswers,
  onNavigate,
  onOpenScheme,
  onVoiceFieldsExtracted,
  onApplyExtractedFields,
}) => {
  const t = getDict(lang);
  const shouldReduceMotion = useReducedMotion();
  const [listening, setListening] = useState(false);
  const [showTypeBox, setShowTypeBox] = useState(false);
  const [spokenText, setSpokenText] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [detectedFields, setDetectedFields] = useState<Record<string, unknown>>({});
  const captureStopRef = React.useRef<(() => void) | null>(null);
  const voiceAvailable = isVoiceInputAvailable();

  const eligibleCount = evaluations.filter((e) => e.outcome === 'eligible').length;
  const maybeCount = evaluations.filter((e) => e.outcome === 'maybe').length;

  const evaluationMap = useMemo(() => {
    const map = new Map<string, SchemeEvaluation>();
    for (const ev of evaluations) {
      map.set(ev.scheme.id, ev);
    }
    return map;
  }, [evaluations]);

  const popularSchemes = useMemo(() => {
    const preferredOrder =
      activeProfile.state === 'AS' ? FEATURED_SCHEME_IDS_AS : FEATURED_SCHEME_IDS_WB;
    const byId = new Map(schemes.map((s) => [s.id, s]));
    const picked: Scheme[] = [];
    for (const id of preferredOrder) {
      const found = byId.get(id);
      if (found) picked.push(found);
    }
    for (const s of schemes) {
      if (picked.length >= 6) break;
      if (!picked.some((p) => p.id === s.id)) picked.push(s);
    }
    return picked;
  }, [schemes, activeProfile.state]);

  const hasSavedAnswers =
    activeProfile.age !== undefined ||
    activeProfile.gender !== undefined ||
    activeProfile.occupation !== undefined ||
    activeProfile.income_band !== undefined ||
    activeProfile.is_tax_payer !== undefined ||
    activeProfile.marital_status !== undefined ||
    activeProfile.planning_marriage !== undefined ||
    activeProfile.is_disabled !== undefined ||
    activeProfile.disability_percent_band !== undefined ||
    activeProfile.has_ration_card !== undefined ||
    activeProfile.has_other_pension !== undefined ||
    activeProfile.has_bank_account !== undefined ||
    activeProfile.owns_land !== undefined ||
    activeProfile.is_tenant_farmer !== undefined ||
    activeProfile.is_pregnant !== undefined ||
    activeProfile.is_lactating !== undefined ||
    activeProfile.has_children_under_18 !== undefined ||
    activeProfile.child_age !== undefined ||
    activeProfile.has_girl_child !== undefined ||
    activeProfile.girl_child_age !== undefined ||
    activeProfile.is_student !== undefined ||
    activeProfile.education_level !== undefined ||
    activeProfile.institution_type !== undefined ||
    activeProfile.percent_marks_band !== undefined ||
    activeProfile.is_minority_community !== undefined ||
    activeProfile.is_tea_garden_worker !== undefined ||
    activeProfile.is_artisan !== undefined ||
    activeProfile.is_street_vendor !== undefined ||
    activeProfile.is_unorganised_worker !== undefined ||
    activeProfile.is_unemployed !== undefined ||
    activeProfile.is_entrepreneur !== undefined ||
    activeProfile.is_shg_member !== undefined ||
    activeProfile.disaster_affected !== undefined ||
    activeProfile.category !== undefined ||
    activeProfile.house_type !== undefined ||
    Boolean(activeProfile.district) ||
    Boolean(activeProfile.is_migrant) ||
    (activeProfile.group_tags?.length ?? 0) > 0;

  const handleMicPress = async () => {
    setVoiceError('');
    if (listening) {
      captureStopRef.current?.();
      return;
    }
    if (!voiceAvailable) {
      setVoiceError(t.voice.micUnavailable);
      return;
    }
    stopSpeaking();
    setLiveTranscript('');
    setDetectedFields({});
    setListening(true);
    const capture = startVoiceCapture(lang, {
      onInterim: (interim) => setLiveTranscript(interim),
    });
    captureStopRef.current = capture.stop;
    try {
      const res = await capture.promise;
      captureStopRef.current = null;
      setListening(false);
      if (res.lowConfidence || !res.transcript) {
        setVoiceError(t.interview.sayAgain);
        if (speechEnabled) {
          speakText(t.interview.sayAgain, lang, { slow: slowSpeech });
        }
        return;
      }
      setLiveTranscript(res.transcript);
      setSpokenText(res.transcript);
      setExtracting(true);
      const { fields } = await extractFieldsSmart(res.transcript, lang);
      setExtracting(false);
      if (Object.keys(fields).length > 0) {
        setDetectedFields(fields);
      } else {
        setVoiceError(t.interview.sayAgain);
      }
    } catch (err) {
      captureStopRef.current = null;
      setListening(false);
      setExtracting(false);
      const msg = err instanceof Error ? err.message : '';
      setVoiceError(msg === 'MIC_PERMISSION_DENIED' ? t.voice.micDenied : t.interview.sayAgain);
    }
  };

  const handleTextExtract = async () => {
    if (!spokenText.trim()) return;
    setVoiceError('');
    setLiveTranscript(spokenText.trim());
    setExtracting(true);
    const { fields } = await extractFieldsSmart(spokenText, lang);
    setExtracting(false);
    if (Object.keys(fields).length > 0) {
      setDetectedFields(fields);
    } else {
      onStartCheck();
    }
  };

  const voiceBubbleState: VoiceBubbleState = listening
    ? 'listening'
    : extracting
      ? 'processing'
      : voiceError
        ? 'error'
        : 'idle';

  const revealMotion = shouldReduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 12 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.15 },
        transition: { duration: 0.28, ease: [0.16, 1, 0.3, 1] as const },
      };

  const quickShortcuts: Array<{
    id: ConversationScreen;
    label: string;
    metric: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'results',
      label: t.home.tiles.schemes,
      metric: `${eligibleCount} · ${maybeCount}`,
      icon: <ClipboardList className="h-4 w-4 stroke-[1.75] text-[var(--ys-green-ink)]" />,
    },
    {
      id: 'doc_gap',
      label: t.home.tiles.documents,
      metric: `${missingDocCount}`,
      icon: <FileCheck2 className="h-4 w-4 stroke-[1.75] text-[var(--ys-green-ink)]" />,
    },
    {
      id: 'where_to_go',
      label: t.home.tiles.offices,
      metric: activeProfile.state ?? 'WB / AS',
      icon: <MapPin className="h-4 w-4 stroke-[1.75] text-[var(--ys-green-ink)]" />,
    },
    {
      id: 'cases',
      label: t.home.tiles.cases,
      metric: `${caseCount}`,
      icon: <Briefcase className="h-4 w-4 stroke-[1.75] text-[var(--ys-green-ink)]" />,
    },
    ...(helperMode
      ? [
          {
            id: 'family' as ConversationScreen,
            label: t.home.tiles.family,
            metric: activeProfile.name_or_nickname,
            icon: <Users className="h-4 w-4 stroke-[1.75] text-[var(--ys-green-ink)]" />,
          },
          {
            id: 'helper' as ConversationScreen,
            label: t.home.tiles.helper,
            metric: 'CSC / ASHA',
            icon: <Sparkles className="h-4 w-4 stroke-[1.75] text-[var(--ys-amber-ink)]" />,
          },
        ]
      : []),
  ];

  const getOutcomeLabel = (outcome: SchemeEvaluation['outcome']): string => {
    if (outcome === 'eligible') return t.results.eligible;
    if (outcome === 'maybe') return t.results.maybe;
    return t.results.notEligible;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10 space-y-10 sm:space-y-12">
      {/* Editorial Left-Aligned Hero + MicOrb Focal Element */}
      <section className="grid gap-8 lg:grid-cols-12 items-center">
        {/* Left: Editorial headline, bilingual subtext, guided action */}
        <div className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-semibold tracking-wide text-[var(--ghost)]">
              {helperMode
                ? `${t.home.activeProfile}: ${activeProfile.name_or_nickname}`
                : `${t.home.trustRegion} · ${t.app.name}`}
            </span>
            <SpeechToggleButton
              speechId="home_hero"
              text={`${t.home.editorialTitle} ${t.home.editorialBilingualSub}`}
              lang={lang}
              slowSpeech={slowSpeech}
              className="min-h-[40px] py-1.5"
            />
          </div>

          <h1 className="font-serif text-[1.85rem] sm:text-[2.6rem] font-semibold tracking-tight text-[var(--text)] leading-[1.15] max-w-2xl">
            {renderHeroHeadline(t.home.editorialTitle, lang)}
          </h1>

          <p className="text-base sm:text-lg text-[var(--text-muted)] leading-relaxed max-w-xl">
            {t.home.editorialBilingualSub}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              variant="secondary"
              size="lg"
              onClick={onStartCheck}
              rightIcon={<ArrowRight className="h-4 w-4 stroke-[2]" />}
            >
              {t.home.startInterview}
            </Button>

            {hasSavedAnswers && (
              <Button
                variant="ghost"
                size="md"
                onClick={onReviewAnswers}
                leftIcon={<Pencil className="h-4 w-4 stroke-[1.75] text-[var(--ghost)]" />}
              >
                {t.home.reviewAnswers}
              </Button>
            )}
          </div>

          {/* Compact single-level shortcut strip */}
          <div className="pt-2 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {quickShortcuts.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="flex min-h-[56px] flex-col justify-between rounded-[14px] border border-[var(--border)] bg-[var(--surface-1)] px-3.5 py-2.5 text-left transition hover:border-[var(--ghost-border)] hover:bg-[var(--surface-2)] active:scale-[0.98] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1.5">
                  {item.icon}
                  <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums truncate max-w-[78px]">
                    {item.metric}
                  </span>
                </div>
                <span className="mt-1.5 text-xs font-semibold text-[var(--text)] truncate">
                  {item.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Hero MicOrb + Live Speech Bubble & Editable Chips */}
        <div className="lg:col-span-5">
          <div className="relative overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--surface-1)] p-6 sm:p-7 flex flex-col items-center">
            <MicOrb
              listening={listening}
              onPress={handleMicPress}
              label={t.home.tapAndSpeak}
              secondaryLabel={t.home.tapAndSpeakLocal}
              listeningLabel={t.home.listening}
              ambientLight
            />

            <VoiceTranscriptBubble
              lang={lang}
              state={voiceBubbleState}
              transcript={liveTranscript}
              errorMessage={voiceError}
              detectedFields={detectedFields}
              onEditField={(fieldId, val) =>
                setDetectedFields((prev) => ({ ...prev, [fieldId]: val }))
              }
              onRemoveField={(fieldId) =>
                setDetectedFields((prev) => {
                  const next = { ...prev };
                  delete next[fieldId];
                  return next;
                })
              }
              className="mt-4 w-full"
            />

            {Object.keys(detectedFields).length > 0 && (
              <div className="mt-4 w-full">
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  onClick={() => onVoiceFieldsExtracted(detectedFields)}
                  rightIcon={<ArrowRight className="h-5 w-5 stroke-[2]" />}
                >
                  {t.confirm.confirmBtn}
                </Button>
              </div>
            )}

            <div className="mt-4 w-full flex flex-col items-center">
              <button
                type="button"
                onClick={() => setShowTypeBox((prev) => !prev)}
                aria-expanded={showTypeBox || Boolean(spokenText)}
                className="min-h-[44px] px-3 py-1.5 text-sm font-semibold text-[var(--ys-green-ink)] underline decoration-[var(--ys-green-ink)]/40 underline-offset-4 hover:opacity-85 cursor-pointer"
              >
                {t.home.orTypeDetails}
              </button>

              {(showTypeBox || Boolean(spokenText)) && (
                <div className="mt-3 w-full space-y-2.5 pt-3 border-t border-dashed border-[var(--ys-green-ink)]/25 ys-fade-up">
                  <input
                    type="text"
                    value={spokenText}
                    onChange={(e) => setSpokenText(e.target.value)}
                    placeholder={t.home.quickSpeakPlaceholder}
                    className="min-h-[48px] w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
                  />
                  <Button
                    variant="primary"
                    size="md"
                    fullWidth
                    disabled={!spokenText.trim() || extracting}
                    onClick={handleTextExtract}
                  >
                    {extracting ? '…' : t.home.extractFields}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Trust Strip */}
      <section
        aria-label="Trust promises"
        className="rounded-[16px] border border-[var(--border)] bg-[var(--surface-1)] px-4 py-3.5"
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs sm:text-sm font-medium text-[var(--text)]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--ghost)]" />
            <span>{t.home.trustOffline}</span>
          </div>
          <div className="flex items-center gap-2">
            <IndianRupee className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--ghost)]" />
            <span>{t.home.trustFree}</span>
          </div>
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--ghost)]" />
            <span>{t.home.trustPrivacy}</span>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--ghost)]" />
            <span>{t.home.trustRegion}</span>
          </div>
        </div>
      </section>

      {/* How It Works: 3-Step Horizontal Path with Dashed Line */}
      <motion.section {...revealMotion} className="space-y-6">
        <SectionHeader title={t.home.howItWorksTitle} />

        <div className="relative grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-6">
          {/* Connecting horizontal dashed line in --border behind step illustrations on desktop */}
          <div
            aria-hidden="true"
            className="hidden md:block absolute top-[48px] left-[16%] right-[16%] ys-kantha-line z-0"
          />

          {[
            {
              step: 1 as const,
              title: t.home.howStep1Title,
              desc: t.home.howStep1Desc,
              highlighted: true,
            },
            {
              step: 2 as const,
              title: t.home.howStep2Title,
              desc: t.home.howStep2Desc,
              highlighted: hasSavedAnswers || Object.keys(detectedFields).length > 0,
            },
            {
              step: 3 as const,
              title: t.home.howStep3Title,
              desc: t.home.howStep3Desc,
              highlighted: hasSavedAnswers && (eligibleCount > 0 || maybeCount > 0 || caseCount > 0),
            },
          ].map((item) => (
            <div
              key={item.step}
              className={`relative z-10 flex flex-row md:flex-col items-start gap-4 md:gap-3 rounded-[18px] border bg-[var(--surface-1)] p-5 ${
                item.highlighted ? 'border-[var(--ghost-border)]' : 'border-[var(--border)]'
              }`}
            >
              <div className="shrink-0">
                <StepIllustration step={item.step} highlighted={item.highlighted} />
              </div>
              <div className="space-y-1">
                <h3
                  className={`font-serif text-lg font-semibold ${
                    item.highlighted ? 'text-[var(--ghost)]' : 'text-[var(--text)]'
                  }`}
                >
                  {item.title}
                </h3>
                <p className="text-sm text-[var(--text-muted)] leading-relaxed">
                  {item.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </motion.section>

      {/* Popular Schemes Near You: Horizontal Scroll of SchemeTicket Cards */}
      <motion.section {...revealMotion} className="space-y-5">
        <SectionHeader
          title={t.home.popularTitle}
          subtitle={t.home.popularSub}
          action={
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onNavigate('results')}
              rightIcon={<ArrowRight className="h-4 w-4 stroke-[2]" />}
            >
              {t.home.viewAllSchemes}
            </Button>
          }
        />

        <div className="flex gap-4 overflow-x-auto pb-3 snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0">
          {popularSchemes.map((scheme) => {
            const ev = evaluationMap.get(scheme.id);
            const showOutcome = ev && ev.outcome !== 'not_eligible';
            return (
              <SchemeTicket
                key={scheme.id}
                scheme={scheme}
                lang={lang}
                outcome={showOutcome ? ev.outcome : undefined}
                outcomeLabel={showOutcome ? getOutcomeLabel(ev.outcome) : undefined}
                actionLabel={t.home.checkScheme}
                onSelect={(selected) => {
                  if (onOpenScheme) {
                    onOpenScheme(selected.id);
                  } else {
                    onNavigate('results');
                  }
                }}
                className="min-w-[285px] sm:min-w-[310px] max-w-[320px] snap-start shrink-0"
              />
            );
          })}
        </div>
      </motion.section>

      {/* Built-in Voice Q&A Assistant */}
      <motion.section {...revealMotion}>
        <VoiceAnswerPanel
          lang={lang}
          slowSpeech={slowSpeech}
          speechEnabled={speechEnabled}
          profile={activeProfile}
          schemes={schemes}
          onApplyExtractedFields={onApplyExtractedFields}
          onViewResults={() => onNavigate('results')}
        />
      </motion.section>
    </div>
  );
};
