import React, { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  ClipboardList,
  FileCheck2,
  MapPin,
  Mic,
  MicOff,
  Pencil,
  Sparkles,
  Users,
} from 'lucide-react';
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
import { SpeechToggleButton } from '../components/SpeechToggleButton';
import { VoiceAnswerPanel } from '../components/VoiceAnswerPanel';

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
  onVoiceFieldsExtracted: (fields: Record<string, unknown>) => void;
  onApplyExtractedFields?: (fields: Record<string, unknown>) => Promise<void>;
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
  onVoiceFieldsExtracted,
  onApplyExtractedFields,
}) => {
  const t = getDict(lang);
  const [listening, setListening] = useState(false);
  const [spokenText, setSpokenText] = useState('');
  const [voiceError, setVoiceError] = useState('');
  const [extracting, setExtracting] = useState(false);
  const captureStopRef = React.useRef<(() => void) | null>(null);
  const voiceAvailable = isVoiceInputAvailable();

  const eligibleCount = evaluations.filter((e) => e.outcome === 'eligible').length;
  const maybeCount = evaluations.filter((e) => e.outcome === 'maybe').length;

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
    setListening(true);
    const capture = startVoiceCapture(lang);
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
      setSpokenText(res.transcript);
      setExtracting(true);
      const { fields } = await extractFieldsSmart(res.transcript, lang);
      setExtracting(false);
      if (Object.keys(fields).length > 0) {
        onVoiceFieldsExtracted(fields);
      } else {
        onStartCheck();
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
    setExtracting(true);
    const { fields } = await extractFieldsSmart(spokenText, lang);
    setExtracting(false);
    if (Object.keys(fields).length > 0) {
      onVoiceFieldsExtracted(fields);
    } else {
      onStartCheck();
    }
  };

  const baseTiles: Array<{
    id: ConversationScreen;
    label: string;
    metric: string;
    icon: React.ReactNode;
    accent: string;
  }> = [
    {
      id: 'results',
      label: t.home.tiles.schemes,
      metric: `${eligibleCount} · ${maybeCount}`,
      icon: <ClipboardList className="h-6 w-6 text-[#0F4C3A]" />,
      accent: 'bg-[#EAF3EF] border-[#C5DDD3]',
    },
    {
      id: 'doc_gap',
      label: t.home.tiles.documents,
      metric: `${missingDocCount}`,
      icon: <FileCheck2 className="h-6 w-6 text-[#925710]" />,
      accent: 'bg-[#FBF5E8] border-[#E6D3AE]',
    },
    {
      id: 'where_to_go',
      label: t.home.tiles.offices,
      metric: activeProfile.state ?? 'WB / AS',
      icon: <MapPin className="h-6 w-6 text-[#0F4C3A]" />,
      accent: 'bg-[#EAF3EF] border-[#C5DDD3]',
    },
    {
      id: 'cases',
      label: t.home.tiles.cases,
      metric: `${caseCount}`,
      icon: <Briefcase className="h-6 w-6 text-stone-700" />,
      accent: 'bg-[#EFECE4] border-[#DCD5C7]',
    },
  ];

  const tiles = helperMode
    ? [
        ...baseTiles,
        {
          id: 'family' as ConversationScreen,
          label: t.home.tiles.family,
          metric: activeProfile.name_or_nickname,
          icon: <Users className="h-6 w-6 text-stone-700" />,
          accent: 'bg-[#EFECE4] border-[#DCD5C7]',
        },
        {
          id: 'helper' as ConversationScreen,
          label: t.home.tiles.helper,
          metric: 'CSC / ASHA',
          icon: <Sparkles className="h-6 w-6 text-[#925710]" />,
          accent: 'bg-[#FBF5E8] border-[#E6D3AE]',
        },
      ]
    : baseTiles;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10 space-y-6">
      {/* Primary Hero Card: Clear 3-Step Guide + Primary Check Action */}
      <section className="grid gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 rounded-3xl border border-[#E3DDD1] bg-white p-6 sm:p-8 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4 text-xs font-medium text-stone-500">
              <span>
                {helperMode
                  ? `${t.home.activeProfile}: ${activeProfile.name_or_nickname}`
                  : t.app.name}
              </span>
              <SpeechToggleButton
                speechId="home_hero"
                text={`${t.home.heroTitle}. ${t.home.heroSub}`}
                lang={lang}
                slowSpeech={slowSpeech}
                className="min-h-[40px] py-1.5 text-stone-700"
              />
            </div>

            <h1 className="mt-4 text-2xl font-bold tracking-tight text-stone-900 sm:text-4xl text-balance leading-tight">
              {t.home.heroTitle}
            </h1>
            <p className="mt-2 text-base text-stone-600 max-w-xl">
              {t.home.heroSub}
            </p>

            {/* Simple 3-step guide so first-time citizens immediately know what happens */}
            <div className="mt-5 grid gap-2.5 sm:grid-cols-3 text-xs font-medium text-stone-700">
              <div className="rounded-xl bg-[#F8F6F2] px-3.5 py-2.5 border border-[#E7E2D8]">
                {t.home.step1}
              </div>
              <div className="rounded-xl bg-[#F8F6F2] px-3.5 py-2.5 border border-[#E7E2D8]">
                {t.home.step2}
              </div>
              <div className="rounded-xl bg-[#F8F6F2] px-3.5 py-2.5 border border-[#E7E2D8]">
                {t.home.step3}
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={onStartCheck}
                className="flex min-h-[56px] flex-1 items-center justify-center gap-3 rounded-2xl bg-[#0F4C3A] px-6 py-4 text-base font-bold text-white shadow-sm transition hover:bg-[#0A382A] active:scale-[0.99]"
              >
                <span>{t.home.startInterview}</span>
                <ArrowRight className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={handleMicPress}
                className={`flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border px-6 py-4 text-base font-bold transition active:scale-[0.98] whitespace-nowrap shrink-0 ${
                  listening
                    ? 'border-[#9F1239] bg-[#9F1239] text-white'
                    : 'border-[#B9D4CA] bg-[#EAF3EF] text-[#0A3528] hover:bg-[#DCECE5]'
                }`}
              >
                {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                <span>{listening ? t.home.listening : t.home.micPrompt}</span>
              </button>
            </div>

            {hasSavedAnswers && (
              <button
                type="button"
                onClick={onReviewAnswers}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 hover:bg-[#FAF8F4]"
              >
                <Pencil className="h-4 w-4 text-[#0F4C3A]" />
                <span>{t.home.reviewAnswers}</span>
              </button>
            )}

            {voiceError && (
              <p className="rounded-xl bg-[#FBF5E8] border border-[#E6D3AE] px-4 py-2.5 text-sm text-[#5D3608]">
                {voiceError}
              </p>
            )}

            {/* Quick speech/text prefill box */}
            <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#ECE7DD]">
              <input
                type="text"
                value={spokenText}
                onChange={(e) => setSpokenText(e.target.value)}
                placeholder={t.home.quickSpeakPlaceholder}
                className="min-h-[44px] flex-1 rounded-xl border border-[#D8D1C4] bg-[#F8F6F2] px-4 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#0F4C3A] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                disabled={!spokenText.trim() || extracting}
                onClick={handleTextExtract}
                className="min-h-[44px] rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {extracting ? '…' : t.home.extractFields}
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Quick Navigation Tiles */}
        <div className="lg:col-span-5 grid grid-cols-2 gap-3">
          {tiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              onClick={() => onNavigate(tile.id)}
              className="flex min-h-[112px] flex-col justify-between rounded-2xl border border-[#E3DDD1] bg-white p-4 text-left shadow-sm transition hover:border-[#A9C7BC] hover:bg-[#FCFBF8] active:scale-[0.98]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${tile.accent}`}>
                  {tile.icon}
                </div>
                <span className="text-sm font-bold text-stone-900 tabular-nums truncate max-w-[90px]">
                  {tile.metric}
                </span>
              </div>
              <div className="mt-3 text-sm font-bold text-stone-900 leading-snug">
                {tile.label}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Built-in Voice Speech Q&A Assistant */}
      <VoiceAnswerPanel
        lang={lang}
        slowSpeech={slowSpeech}
        speechEnabled={speechEnabled}
        profile={activeProfile}
        schemes={schemes}
        onApplyExtractedFields={onApplyExtractedFields}
        onViewResults={() => onNavigate('results')}
      />
    </div>
  );
};
