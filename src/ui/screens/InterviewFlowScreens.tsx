import React, { useEffect, useState } from 'react';
import {
  Accessibility,
  ArrowLeft,
  ArrowRight,
  Baby,
  Check,
  CheckCircle2,
  Coins,
  FileWarning,
  GraduationCap,
  Hammer,
  HeartHandshake,
  Home,
  LocateFixed,
  Mic,
  Plane,
  Shield,
  Sprout,
  Square,
  Store,
  User,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CitizenProfile, LanguageCode, StateCode, TargetGroup } from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { FIELDS_CATALOG, TARGET_GROUPS, getGroupVerifiedCounts } from '../../packs/loader';
import type { Scheme } from '../../engine/types';
import { inferStateFromCoords } from '../../utils/helpers';
import {
  isVoiceInputAvailable,
  speakText,
  startVoiceCapture,
  stopSpeaking,
  toggleSpeakText,
} from '../../voice/speech';
import { extractFieldsSmart, parseSingleFieldAnswer } from '../../voice/fieldParser';
import { SpeechToggleButton, useSpeechPlayback } from '../components/SpeechToggleButton';

/* 1. State Select Screen */
export const StateSelectScreen: React.FC<{
  lang: LanguageCode;
  slowSpeech: boolean;
  profile: CitizenProfile;
  onUpdate: (patch: Partial<CitizenProfile>) => void;
  onNext: () => void;
  onBack: () => void;
}> = ({ lang, slowSpeech, profile, onUpdate, onNext, onBack }) => {
  const t = getDict(lang);
  const [gpsStatus, setGpsStatus] = useState('');
  const isMigrant = Boolean(profile.is_migrant || profile.home_state);

  const wbDistricts = ['Kolkata', 'South 24 Parganas', 'North 24 Parganas', 'Birbhum', 'Murshidabad', 'Darjeeling', 'Jalpaiguri', 'Purulia'];
  const asDistricts = ['Kamrup', 'Nagaon', 'Cachar', 'Dibrugarh', 'Barpeta', 'Jorhat', 'Sonitpur', 'Kokrajhar'];
  const selectedState = profile.state ?? 'WB';
  const districts = selectedState === 'AS' ? asDistricts : wbDistricts;

  const detectGPS = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS unavailable');
      return;
    }
    setGpsStatus('…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const inferred = inferStateFromCoords(pos.coords.latitude, pos.coords.longitude);
        onUpdate({ state: inferred });
        setGpsStatus(inferred === 'WB' ? t.stateSelect.wb : t.stateSelect.as);
      },
      () => setGpsStatus('Location permission denied'),
      { timeout: 6000 }
    );
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#0F4C3A] mb-1">1 / 3</p>
            <h1 className="text-2xl font-bold text-stone-900 text-balance">{t.stateSelect.title}</h1>
            <p className="mt-1 text-sm text-stone-600">{t.stateSelect.subtitle}</p>
          </div>
          <SpeechToggleButton
            speechId="state_select_title"
            text={`${t.stateSelect.title}. ${t.stateSelect.subtitle}`}
            lang={lang}
            slowSpeech={slowSpeech}
            compact
            ariaLabel={t.consent.listenBtn}
          />
        </div>

        <button
          type="button"
          onClick={detectGPS}
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[#D8D1C4] bg-[#F8F6F2] px-4 py-3 text-sm font-semibold text-stone-800 transition hover:bg-[#EFECE4]"
        >
          <LocateFixed className="h-4 w-4 text-[#0F4C3A]" />
          <span>{t.stateSelect.gpsSuggest}</span>
          {gpsStatus && <span className="text-[#0F4C3A]">· {gpsStatus}</span>}
        </button>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(['WB', 'AS'] as StateCode[]).map((st) => {
            const active = selectedState === st;
            const label = st === 'WB' ? t.stateSelect.wb : t.stateSelect.as;
            return (
              <button
                key={st}
                type="button"
                onClick={() => {
                  if (st !== selectedState) {
                    onUpdate({ state: st, district: '' });
                  } else if (!profile.state) {
                    onUpdate({ state: st });
                  }
                }}
                className={`flex min-h-[68px] items-center justify-between rounded-2xl border px-5 py-4 text-left transition ${
                  active
                    ? 'border-[#0F4C3A] bg-[#EAF3EF] text-[#0A3528] ring-2 ring-[#0F4C3A]/15'
                    : 'border-[#E3DDD1] bg-white text-stone-900 hover:bg-[#FAF8F4]'
                }`}
              >
                <div>
                  <div className="text-lg font-bold">{label}</div>
                  <div className="text-xs text-stone-500">{st}</div>
                </div>
                {active && <CheckCircle2 className="h-6 w-6 text-[#0F4C3A]" />}
              </button>
            );
          })}
        </div>

        <div>
          <label className="block text-sm font-semibold text-stone-800 mb-2">
            {t.stateSelect.districtLabel}
          </label>
          <select
            value={(profile.district as string) ?? ''}
            onChange={(e) => onUpdate({ district: e.target.value })}
            className="min-h-[48px] w-full rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-base text-stone-900 focus:border-[#0F4C3A] focus:outline-none"
          >
            <option value="">—</option>
            {districts.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div className="rounded-2xl border border-[#E3DDD1] bg-[#F8F6F2] p-4 space-y-3">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={isMigrant}
              onChange={(e) => {
                const checked = e.target.checked;
                onUpdate({
                  is_migrant: checked,
                  home_state: checked ? (selectedState === 'WB' ? 'AS' : 'WB') : undefined,
                });
              }}
              className="h-5 w-5 rounded border-[#D8D1C4] text-[#0F4C3A] accent-[#0F4C3A] focus:ring-[#0F4C3A]"
            />
            <span className="text-sm font-semibold text-stone-800">{t.stateSelect.migrantToggle}</span>
          </label>

          {isMigrant && (
            <div>
              <label className="block text-xs font-medium text-stone-600 mb-2">
                {t.stateSelect.homeStateLabel}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['WB', 'AS'] as StateCode[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onUpdate({ home_state: st })}
                    className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                      profile.home_state === st
                        ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white'
                        : 'border-[#D8D1C4] bg-white text-stone-800 hover:bg-[#FAF8F4]'
                    }`}
                  >
                    {st === 'WB' ? t.stateSelect.wb : t.stateSelect.as}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[52px] rounded-2xl border border-[#D8D1C4] bg-white px-5 py-3 text-base font-semibold text-stone-700 transition hover:bg-[#FAF8F4]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (!profile.state) onUpdate({ state: 'WB' });
              onNext();
            }}
            className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0F4C3A] px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#0A382A]"
          >
            <span>{t.stateSelect.next}</span>
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

/* 2. Group Router Screen */
function groupIcon(groupId: string) {
  switch (groupId) {
    case 'women':
    case 'adolescent_girls':
      return <User className="h-5 w-5" />;
    case 'elderly':
      return <HeartHandshake className="h-5 w-5" />;
    case 'widows_single_women':
      return <Shield className="h-5 w-5" />;
    case 'pregnant_lactating_mothers':
    case 'children_infants':
      return <Baby className="h-5 w-5" />;
    case 'farmers':
    case 'tea_garden_workers':
      return <Sprout className="h-5 w-5" />;
    case 'students':
      return <GraduationCap className="h-5 w-5" />;
    case 'persons_with_disabilities':
      return <Accessibility className="h-5 w-5" />;
    case 'bpl_low_income':
      return <Coins className="h-5 w-5" />;
    case 'migrant_workers':
      return <Plane className="h-5 w-5" />;
    case 'housing_seekers':
      return <Home className="h-5 w-5" />;
    case 'disaster_flood_affected':
      return <FileWarning className="h-5 w-5" />;
    case 'artisans_weavers':
      return <Hammer className="h-5 w-5" />;
    case 'street_vendors':
      return <Store className="h-5 w-5" />;
    default:
      return <Users className="h-5 w-5" />;
  }
}

export const GroupRouterScreen: React.FC<{
  lang: LanguageCode;
  slowSpeech: boolean;
  schemes: Scheme[];
  selectedGroups: string[];
  onToggleGroup: (groupId: string) => void;
  onSelectAll: (groupIds: string[]) => void;
  onClearAll: () => void;
  onSkip: () => void;
  onContinue: () => void;
  onBack: () => void;
}> = ({
  lang,
  slowSpeech,
  schemes,
  selectedGroups,
  onToggleGroup,
  onSelectAll,
  onClearAll,
  onSkip,
  onContinue,
  onBack,
}) => {
  const t = getDict(lang);
  const playback = useSpeechPlayback();
  const counts = getGroupVerifiedCounts(schemes);

  const visibleGroups: TargetGroup[] = TARGET_GROUPS.filter((g) => {
    const stat = counts[g.id] ?? { total: 0, verifiedActive: 0 };
    return stat.total > 0;
  });

  const visibleGroupIds = visibleGroups.map((g) => g.id);
  const selectedVisibleCount = visibleGroupIds.filter((id) => selectedGroups.includes(id)).length;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:py-8">
      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#0F4C3A] mb-1">2 / 3</p>
            <h1 className="text-2xl font-bold text-stone-900 text-balance">{t.groupRouter.title}</h1>
            <p className="mt-1 text-sm text-stone-600">{t.groupRouter.subtitle}</p>
          </div>
          <SpeechToggleButton
            speechId="group_router_title"
            text={`${t.groupRouter.title}. ${t.groupRouter.subtitle}`}
            lang={lang}
            slowSpeech={slowSpeech}
            className="self-start"
          />
        </div>

        {visibleGroups.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#E3DDD1] bg-[#F8F6F2] px-4 py-2.5">
            <span className="text-xs font-semibold text-stone-700 tabular-nums">
              {selectedVisibleCount} / {visibleGroups.length} {t.groupRouter.selectedCount}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectAll(visibleGroupIds)}
                disabled={selectedVisibleCount === visibleGroups.length}
                className="min-h-[40px] rounded-xl border border-[#C5DDD3] bg-[#EAF3EF] px-3.5 py-1.5 text-xs font-semibold text-[#0A3528] transition hover:bg-[#DCECE5] disabled:opacity-40 whitespace-nowrap"
              >
                {t.groupRouter.selectAll}
              </button>
              <button
                type="button"
                onClick={onClearAll}
                disabled={selectedGroups.length === 0}
                className="min-h-[40px] rounded-xl border border-[#D8D1C4] bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:bg-[#FAF8F4] disabled:opacity-40 whitespace-nowrap"
              >
                {t.groupRouter.deselectAll}
              </button>
            </div>
          </div>
        )}

        {visibleGroups.length === 0 ? (
          <div className="rounded-2xl border border-[#E6D3AE] bg-[#FBF5E8] p-5 text-sm text-[#5D3608]">
            No groups currently have 5+ verified active schemes in strict mode. Use Pilot Preview or Skip below to answer questions directly.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleGroups.map((group) => {
              const active = selectedGroups.includes(group.id);
              const label = pickLocalized(group.name, lang);
              const stat = counts[group.id] ?? { total: 0, verifiedActive: 0 };
              return (
                <div
                  key={group.id}
                  className={`flex items-stretch rounded-2xl border transition ${
                    active
                      ? 'border-[#0F4C3A] bg-[#EAF3EF] text-[#0A3528] ring-2 ring-[#0F4C3A]/15'
                      : 'border-[#E3DDD1] bg-white text-stone-900 hover:bg-[#FAF8F4]'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggleGroup(group.id)}
                    className="flex min-h-[64px] flex-1 items-center gap-3 p-4 text-left"
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        active ? 'bg-[#0F4C3A] text-white' : 'bg-[#EFECE4] text-stone-700'
                      }`}
                    >
                      {groupIcon(group.id)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold leading-snug">{label}</div>
                      <div className="mt-0.5 text-xs text-stone-500 tabular-nums">
                        {stat.total} {t.groupRouter.schemesCount}
                      </div>
                    </div>
                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${
                        active
                          ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white'
                          : 'border-[#D8D1C4] bg-white text-transparent'
                      }`}
                      aria-hidden="true"
                    >
                      <Check className="h-4 w-4" />
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!playback.enabled}
                    onClick={() => toggleSpeakText(`group_${group.id}`, label, lang, { slow: slowSpeech })}
                    aria-label={`${t.groupRouter.audioHint}: ${label}`}
                    className={`flex min-w-[44px] items-center justify-center border-l border-[#E3DDD1] px-2 disabled:opacity-40 ${
                      playback.speaking && playback.activeId === `group_${group.id}`
                        ? 'text-[#881337] bg-[#FDF2F4]'
                        : 'text-stone-500 hover:text-[#0F4C3A]'
                    }`}
                  >
                    {playback.speaking && playback.activeId === `group_${group.id}` ? (
                      <VolumeX className="h-4 w-4" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[52px] rounded-2xl border border-[#D8D1C4] bg-white px-5 py-3 text-base font-semibold text-stone-700 transition hover:bg-[#FAF8F4]"
          >
            <ArrowLeft className="h-5 w-5 mx-auto" />
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="min-h-[52px] rounded-2xl border border-[#D8D1C4] bg-white px-5 py-3 text-sm font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
          >
            {t.groupRouter.skip}
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0F4C3A] px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#0A382A]"
          >
            <span>{t.groupRouter.continue}</span>
            <ArrowRight className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

/* 3. Interview Question Screen (Adaptive, one question per screen) */
export const InterviewScreen: React.FC<{
  lang: LanguageCode;
  slowSpeech: boolean;
  speechEnabled?: boolean;
  autoReadQuestions?: boolean;
  onToggleAutoRead?: () => void;
  fieldId: string;
  questionIndex: number;
  remainingCount?: number;
  selectedGroups?: string[];
  currentValue: unknown;
  onAnswer: (fieldId: string, value: unknown) => void;
  onSkip: (fieldId: string) => void;
  onBack: () => void;
  onFinishEarly?: () => void;
}> = ({
  lang,
  slowSpeech,
  speechEnabled = true,
  autoReadQuestions = false,
  onToggleAutoRead,
  fieldId,
  questionIndex,
  remainingCount = 1,
  selectedGroups = [],
  currentValue,
  onAnswer,
  onSkip,
  onBack,
  onFinishEarly,
}) => {
  const t = getDict(lang);
  const fieldDef = FIELDS_CATALOG.find((f) => f.id === fieldId);
  const fieldText = (t.fields as Record<string, { q: string; unit?: string; options?: Record<string, string> }>)[fieldId];
  const questionLabel = fieldText?.q ?? fieldId.replace(/_/g, ' ');

  const defaultNum = fieldId === 'age' ? '35' : '5';
  const maxNum = fieldId === 'age' ? 120 : 18;
  const [numberVal, setNumberVal] = useState<string>(
    typeof currentValue === 'number' ? String(currentValue) : defaultNum
  );
  const [listening, setListening] = useState(false);
  const [processingVoice, setProcessingVoice] = useState(false);
  const [asrMessage, setAsrMessage] = useState('');
  const captureStopRef = React.useRef<(() => void) | null>(null);
  const captureCancelRef = React.useRef<(() => void) | null>(null);

  useEffect(() => {
    setNumberVal(typeof currentValue === 'number' ? String(currentValue) : defaultNum);
    setListening(false);
    setProcessingVoice(false);
    setAsrMessage('');
    return () => {
      captureCancelRef.current?.();
      captureStopRef.current = null;
      captureCancelRef.current = null;
    };
  }, [fieldId, currentValue, defaultNum]);

  useEffect(() => {
    if (autoReadQuestions && speechEnabled && questionLabel) {
      speakText(questionLabel, lang, { id: `interview_${fieldId}`, slow: slowSpeech });
    }
  }, [autoReadQuestions, speechEnabled, fieldId, questionLabel, lang, slowSpeech]);

  const formatSpokenConfirmation = (val: unknown): string => {
    if (val === true) return t.interview.yes;
    if (val === false) return t.interview.no;
    if (val === '__prefer_not_to_say') return t.interview.preferNotToSay;
    if (fieldText?.options?.[String(val)]) return fieldText.options[String(val)];
    return String(val);
  };

  const handleVoiceAnswer = async () => {
    setAsrMessage('');
    if (listening) {
      captureStopRef.current?.();
      return;
    }
    if (!isVoiceInputAvailable()) {
      setAsrMessage(t.voice.micUnavailable);
      return;
    }
    stopSpeaking();
    setListening(true);
    const capture = startVoiceCapture(lang);
    captureStopRef.current = capture.stop;
    captureCancelRef.current = capture.cancel;
    try {
      const res = await capture.promise;
      captureStopRef.current = null;
      captureCancelRef.current = null;
      setListening(false);
      if (res.lowConfidence || !res.transcript) {
        setAsrMessage(t.interview.sayAgain);
        if (speechEnabled) {
          speakText(t.interview.sayAgain, lang, { slow: slowSpeech });
        }
        return;
      }

      let parsed = parseSingleFieldAnswer(fieldId, res.transcript);
      if (parsed === undefined) {
        setProcessingVoice(true);
        const smart = await extractFieldsSmart(res.transcript, lang, fieldId);
        setProcessingVoice(false);
        parsed = smart.fields[fieldId];
      }

      if (parsed !== undefined) {
        const readable = formatSpokenConfirmation(parsed);
        setAsrMessage(`${t.interview.confirmHeard} "${res.transcript}" → ${readable}`);
        if (typeof parsed === 'number') setNumberVal(String(parsed));
        if (speechEnabled) {
          speakText(`${t.interview.confirmHeard} ${readable}`, lang, { slow: slowSpeech });
        }
        onAnswer(fieldId, parsed);
      } else {
        setAsrMessage(`${t.interview.confirmHeard} "${res.transcript}" — ${t.interview.sayAgain}`);
      }
    } catch (err) {
      captureStopRef.current = null;
      captureCancelRef.current = null;
      setListening(false);
      setProcessingVoice(false);
      const msg = err instanceof Error ? err.message : '';
      setAsrMessage(msg === 'MIC_PERMISSION_DENIED' ? t.voice.micDenied : t.interview.sayAgain);
    }
  };

  const isBoolean = fieldDef?.type === 'boolean';
  const isNumber = fieldDef?.type === 'number';
  const enumValues = fieldDef?.values ?? [];
  const isSensitive = Boolean(fieldDef?.sensitive);

  const estimatedTotal = Math.max(questionIndex + 1, questionIndex + remainingCount);
  const progressPct = Math.min(100, Math.round(((questionIndex + 1) / estimatedTotal) * 100));
  const selectedGroupLabels = selectedGroups
    .map((id) => TARGET_GROUPS.find((g) => g.id === id))
    .filter((g): g is TargetGroup => Boolean(g))
    .map((g) => pickLocalized(g.name, lang));

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm sm:p-8 space-y-6">
        {/* Progress header */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-stone-600 tabular-nums">
              <span>{t.interview.stepOf} {questionIndex + 1}</span>
              {remainingCount > 1 && (
                <span className="text-stone-400"> · ~{remainingCount - 1} {t.interview.remaining}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onToggleAutoRead && speechEnabled && (
                <button
                  type="button"
                  onClick={onToggleAutoRead}
                  aria-pressed={autoReadQuestions}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    autoReadQuestions
                      ? 'border-[#0F4C3A] bg-[#EAF3EF] text-[#0A3528]'
                      : 'border-[#E3DDD1] bg-white text-stone-600 hover:bg-[#FAF8F4]'
                  }`}
                >
                  <span>{autoReadQuestions ? t.voice.autoReadOn : t.voice.autoReadOff}</span>
                </button>
              )}
              <SpeechToggleButton
                speechId={`interview_${fieldId}`}
                text={questionLabel}
                lang={lang}
                slowSpeech={slowSpeech}
              />
              <button
                type="button"
                onClick={handleVoiceAnswer}
                disabled={processingVoice}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                  listening
                    ? 'bg-[#9F1239] text-white hover:bg-[#881337]'
                    : 'bg-[#EAF3EF] text-[#0A3528] border border-[#C5DDD3] hover:bg-[#DCECE5]'
                }`}
              >
                {listening ? <Square className="h-4 w-4 animate-pulse" /> : <Mic className="h-4 w-4" />}
                <span>
                  {processingVoice
                    ? t.voice.processingVoice
                    : listening
                    ? t.voice.stopListening
                    : t.interview.tapMic}
                </span>
              </button>
            </div>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EFECE4]">
            <div
              className="h-full rounded-full bg-[#0F4C3A] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {selectedGroupLabels.length > 0 && (
            <p className="text-xs font-medium text-[#0F4C3A] truncate">
              {selectedGroupLabels.join(' · ')}
            </p>
          )}
        </div>

        {/* Question */}
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance leading-snug">
          {questionLabel}
        </h1>

        {asrMessage && (
          <div className="rounded-xl border border-[#E6D3AE] bg-[#FBF5E8] px-4 py-2.5 text-sm text-[#5D3608]">
            {asrMessage}
          </div>
        )}

        {/* Input controls */}
        {isBoolean && (
          <div className="grid grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => onAnswer(fieldId, true)}
              className={`flex min-h-[72px] items-center justify-center gap-2 rounded-2xl border text-lg font-bold transition active:scale-[0.98] ${
                currentValue === true
                  ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white'
                  : 'border-[#E3DDD1] bg-white text-stone-900 hover:bg-[#F3F8F6]'
              }`}
            >
              <Check className="h-6 w-6" />
              <span>{t.interview.yes}</span>
            </button>
            <button
              type="button"
              onClick={() => onAnswer(fieldId, false)}
              className={`flex min-h-[72px] items-center justify-center gap-2 rounded-2xl border text-lg font-bold transition active:scale-[0.98] ${
                currentValue === false
                  ? 'border-stone-900 bg-stone-900 text-white'
                  : 'border-[#E3DDD1] bg-white text-stone-900 hover:bg-[#FAF8F4]'
              }`}
            >
              <span>{t.interview.no}</span>
            </button>
          </div>
        )}

        {isNumber && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNumberVal(String(Math.max(0, (Number(numberVal) || 0) - 5)))}
                className="min-h-[56px] min-w-[48px] sm:min-w-[54px] rounded-2xl border border-[#D8D1C4] bg-[#F8F6F2] text-base font-bold text-stone-900 transition hover:bg-[#EFECE4]"
              >
                -5
              </button>
              <button
                type="button"
                onClick={() => setNumberVal(String(Math.max(0, (Number(numberVal) || 0) - 1)))}
                className="min-h-[56px] min-w-[44px] sm:min-w-[50px] rounded-2xl border border-[#D8D1C4] bg-[#F8F6F2] text-base font-bold text-stone-900 transition hover:bg-[#EFECE4]"
              >
                -1
              </button>
              <input
                type="number"
                min={0}
                max={maxNum}
                value={numberVal}
                onChange={(e) => setNumberVal(e.target.value)}
                className="min-h-[56px] min-w-0 flex-1 rounded-2xl border border-[#D8D1C4] bg-white px-3 text-center text-2xl font-bold text-stone-900 tabular-nums focus:border-[#0F4C3A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setNumberVal(String(Math.min(maxNum, (Number(numberVal) || 0) + 1)))}
                className="min-h-[56px] min-w-[44px] sm:min-w-[50px] rounded-2xl border border-[#D8D1C4] bg-[#F8F6F2] text-base font-bold text-stone-900 transition hover:bg-[#EFECE4]"
              >
                +1
              </button>
              <button
                type="button"
                onClick={() => setNumberVal(String(Math.min(maxNum, (Number(numberVal) || 0) + 5)))}
                className="min-h-[56px] min-w-[48px] sm:min-w-[54px] rounded-2xl border border-[#D8D1C4] bg-[#F8F6F2] text-base font-bold text-stone-900 transition hover:bg-[#EFECE4]"
              >
                +5
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                const n = Number(numberVal);
                if (!Number.isNaN(n)) onAnswer(fieldId, n);
              }}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0F4C3A] px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#0A382A]"
            >
              <span>{t.interview.next}</span>
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        )}

        {!isBoolean && !isNumber && enumValues.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {enumValues.map((val) => {
              const key = String(val);
              const optLabel = fieldText?.options?.[key] ?? key.replace(/_/g, ' ');
              const active = currentValue === val;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onAnswer(fieldId, val)}
                  className={`flex min-h-[56px] items-center justify-between rounded-2xl border px-4 py-3 text-left text-base font-semibold transition active:scale-[0.98] ${
                    active
                      ? 'border-[#0F4C3A] bg-[#EAF3EF] text-[#0A3528] ring-2 ring-[#0F4C3A]/15'
                      : 'border-[#E3DDD1] bg-white text-stone-900 hover:bg-[#FAF8F4]'
                  }`}
                >
                  <span>{optLabel}</span>
                  {active && <CheckCircle2 className="h-5 w-5 shrink-0 text-[#0F4C3A]" />}
                </button>
              );
            })}
          </div>
        )}

        {/* Sensitive prefer-not-to-say + skip + back */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#EAE4D9]">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-[#FAF8F4]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.interview.back}</span>
          </button>

          <div className="flex flex-wrap gap-2">
            {isSensitive && (
              <button
                type="button"
                onClick={() => onAnswer(fieldId, '__prefer_not_to_say')}
                className="min-h-[44px] rounded-xl border border-[#D8D1C4] bg-[#F8F6F2] px-4 py-2 text-sm font-semibold text-stone-700 transition hover:bg-[#EFECE4]"
              >
                {t.interview.preferNotToSay}
              </button>
            )}
            <button
              type="button"
              onClick={() => onSkip(fieldId)}
              className="min-h-[44px] rounded-xl border border-[#E3DDD1] px-4 py-2 text-sm font-semibold text-stone-600 transition hover:bg-[#FAF8F4]"
            >
              {t.interview.skipQuestion}
            </button>
            {onFinishEarly && questionIndex >= 3 && (
              <button
                type="button"
                onClick={onFinishEarly}
                className="min-h-[44px] rounded-xl border border-[#C5DDD3] bg-[#EAF3EF] px-4 py-2 text-sm font-semibold text-[#0A3528] transition hover:bg-[#DCECE5]"
              >
                {t.interview.seeResultsNow}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* 4. Confirm-Back Summary Screen */
export const ConfirmScreen: React.FC<{
  lang: LanguageCode;
  slowSpeech: boolean;
  profile: CitizenProfile;
  onEditField: (fieldId: string) => void;
  onConfirm: () => void;
  onBack: () => void;
}> = ({ lang, slowSpeech, profile, onEditField, onConfirm, onBack }) => {
  const t = getDict(lang);

  const summaryKeys = [
    'state',
    'district',
    'is_migrant',
    'home_state',
    'age',
    'gender',
    'marital_status',
    'planning_marriage',
    'occupation',
    'category',
    'income_band',
    'is_tax_payer',
    'has_ration_card',
    'has_other_pension',
    'has_bank_account',
    'owns_land',
    'is_tenant_farmer',
    'is_disabled',
    'disability_percent_band',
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
    'is_minority_community',
    'is_tea_garden_worker',
    'is_artisan',
    'is_street_vendor',
    'is_unorganised_worker',
    'is_unemployed',
    'is_entrepreneur',
    'is_shg_member',
    'disaster_affected',
    'house_type',
  ];

  const filledEntries = summaryKeys
    .filter((k) => profile[k] !== undefined && profile[k] !== null && profile[k] !== '')
    .map((k) => {
      const raw = profile[k];
      const fieldText = (t.fields as Record<string, { q: string; options?: Record<string, string> }>)[k];
      let label = fieldText?.q ?? k;
      if (k === 'is_migrant') label = t.stateSelect.migrantToggle;
      if (k === 'home_state') label = t.stateSelect.homeStateLabel;

      let displayVal = String(raw);
      if (raw === true) displayVal = t.interview.yes;
      else if (raw === false) displayVal = t.interview.no;
      else if (raw === '__prefer_not_to_say') displayVal = t.interview.preferNotToSay;
      else if (k === 'home_state') displayVal = raw === 'WB' ? t.stateSelect.wb : raw === 'AS' ? t.stateSelect.as : String(raw);
      else if (fieldText?.options?.[String(raw)]) displayVal = fieldText.options[String(raw)];
      return {
        fieldId: k,
        label,
        displayVal,
      };
    });

  const summarySpeechLine = `${t.confirm.title}. ${filledEntries
    .map((e) => `${e.label}: ${e.displayVal}`)
    .join('. ')}`;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm sm:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-stone-900 text-balance">{t.confirm.title}</h1>
            <p className="mt-1 text-sm text-stone-600">{t.confirm.subtitle}</p>
          </div>
          <SpeechToggleButton
            speechId="confirm_summary"
            text={summarySpeechLine}
            lang={lang}
            slowSpeech={slowSpeech}
          />
        </div>

        {filledEntries.length === 0 ? (
          <p className="rounded-2xl border border-[#E6D3AE] bg-[#FBF5E8] p-4 text-sm text-[#5D3608]">
            {t.confirm.noAnswersYet}
          </p>
        ) : (
          <div className="divide-y divide-[#EAE4D9] rounded-2xl border border-[#E3DDD1] bg-[#F8F6F2]">
            {filledEntries.map((entry) => (
              <button
                key={entry.fieldId}
                type="button"
                onClick={() => onEditField(entry.fieldId)}
                className="flex min-h-[56px] w-full items-center justify-between gap-4 px-4 py-3 text-left transition hover:bg-[#EFECE4]/70"
              >
                <span className="text-sm text-stone-600">{entry.label}</span>
                <span className="text-sm font-bold text-stone-900">{entry.displayVal}</span>
              </button>
            ))}
          </div>
        )}

        <p className="text-xs text-stone-500">{t.confirm.editHint}</p>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[52px] rounded-2xl border border-[#D8D1C4] bg-white px-5 py-3 text-base font-semibold text-stone-700 transition hover:bg-[#FAF8F4]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0F4C3A] px-6 py-3 text-base font-bold text-white shadow-sm transition hover:bg-[#0A382A]"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{t.confirm.confirmBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
