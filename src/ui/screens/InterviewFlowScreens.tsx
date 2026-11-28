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
import type { CitizenProfile, LanguageCode, Scheme, StateCode, TargetGroup } from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { FIELDS_CATALOG, TARGET_GROUPS, getGroupVerifiedCounts } from '../../packs/loader';
import { inferStateFromCoords } from '../../utils/helpers';
import {
  isVoiceInputAvailable,
  speakText,
  startVoiceCapture,
  stopSpeaking,
  toggleSpeakText,
} from '../../voice/speech';
import { extractFieldsSmart, parseSingleFieldAnswer } from '../../voice/fieldParser';
import { Button } from '../components/Button';
import { KanthaProgress } from '../components/KanthaProgress';
import { SpeechToggleButton, useSpeechPlayback } from '../components/SpeechToggleButton';
import {
  VoiceTranscriptBubble,
  type VoiceBubbleState,
} from '../components/VoiceTranscriptBubble';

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

  const wbDistricts = [
    'Cooch Behar',
    'Kolkata',
    'South 24 Parganas',
    'North 24 Parganas',
    'Birbhum',
    'Murshidabad',
    'Darjeeling',
    'Jalpaiguri',
    'Purulia',
  ];
  const asDistricts = [
    'Kamrup',
    'Nagaon',
    'Cachar',
    'Dibrugarh',
    'Barpeta',
    'Jorhat',
    'Sonitpur',
    'Kokrajhar',
  ];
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
      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-card)] sm:p-8 space-y-6 ys-fade-up">
        <KanthaProgress current={0} total={3} label="1 / 3" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--ys-ink)] text-balance leading-snug">
              {t.stateSelect.title}
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-[var(--ys-muted)]">
              {t.stateSelect.subtitle}
            </p>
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
          className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-paper)] px-4 py-3 text-sm font-semibold text-[var(--ys-ink)] transition hover:bg-[var(--ys-well)] cursor-pointer"
        >
          <LocateFixed className="h-4 w-4 text-[var(--ys-green-ink)] stroke-[1.75]" />
          <span>{t.stateSelect.gpsSuggest}</span>
          {gpsStatus && <span className="text-[var(--ys-green-ink)]">· {gpsStatus}</span>}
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
                className={`flex min-h-[68px] items-center justify-between rounded-[16px] border px-5 py-4 text-left transition cursor-pointer ${
                  active
                    ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                    : 'border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-ink)] hover:bg-[var(--ys-paper)]'
                }`}
              >
                <div>
                  <div className="font-serif text-lg font-semibold">{label}</div>
                  <div className="text-xs text-[var(--ys-muted)]">{st}</div>
                </div>
                {active && <CheckCircle2 className="h-6 w-6 text-[var(--ys-green-ink)] stroke-[2]" />}
              </button>
            );
          })}
        </div>

        <div>
          <label className="block text-sm font-semibold text-[var(--ys-ink)] mb-2">
            {t.stateSelect.districtLabel}
          </label>
          <select
            value={(profile.district as string) ?? ''}
            onChange={(e) => onUpdate({ district: e.target.value })}
            className="min-h-[48px] w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-base text-[var(--text)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
          >
            <option value="">—</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-[16px] border border-[var(--ys-border)] bg-[var(--ys-paper)] p-4 space-y-3">
          <label className="flex items-center gap-3 cursor-pointer min-h-[40px]">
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
              className="h-5 w-5 rounded border-[var(--ys-border)] text-[var(--ys-green)] accent-[var(--ys-green)]"
            />
            <span className="text-sm font-semibold text-[var(--ys-ink)]">
              {t.stateSelect.migrantToggle}
            </span>
          </label>

          {isMigrant && (
            <div>
              <label className="block text-xs font-medium text-[var(--ys-muted)] mb-2">
                {t.stateSelect.homeStateLabel}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['WB', 'AS'] as StateCode[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => onUpdate({ home_state: st })}
                    className={`min-h-[44px] rounded-[12px] border px-3 py-2 text-sm font-semibold transition cursor-pointer ${
                      profile.home_state === st
                        ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)]'
                        : 'border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-ink)] hover:bg-[var(--ys-well)]'
                    }`}
                  >
                    {st === 'WB' ? t.stateSelect.wb : t.stateSelect.as}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Thumb Zone: Floating Sticky Primary CTA + Quiet Back */}
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:bottom-4 z-20 pt-2">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => {
              if (!profile.state) onUpdate({ state: 'WB' });
              onNext();
            }}
            rightIcon={<ArrowRight className="h-5 w-5 stroke-[2]" />}
            className="shadow-[var(--ghost-glow)] ring-4 ring-[var(--surface-1)]"
          >
            {t.stateSelect.next}
          </Button>
        </div>
        <div className="!mt-2.5">
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            onClick={onBack}
            leftIcon={<ArrowLeft className="h-4 w-4 stroke-[1.75]" />}
          >
            {t.interview.back}
          </Button>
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
      return <User className="h-5 w-5 stroke-[1.75]" />;
    case 'elderly':
      return <HeartHandshake className="h-5 w-5 stroke-[1.75]" />;
    case 'widows_single_women':
      return <Shield className="h-5 w-5 stroke-[1.75]" />;
    case 'pregnant_lactating_mothers':
    case 'children_infants':
      return <Baby className="h-5 w-5 stroke-[1.75]" />;
    case 'farmers':
    case 'tea_garden_workers':
      return <Sprout className="h-5 w-5 stroke-[1.75]" />;
    case 'students':
      return <GraduationCap className="h-5 w-5 stroke-[1.75]" />;
    case 'persons_with_disabilities':
      return <Accessibility className="h-5 w-5 stroke-[1.75]" />;
    case 'bpl_low_income':
      return <Coins className="h-5 w-5 stroke-[1.75]" />;
    case 'migrant_workers':
      return <Plane className="h-5 w-5 stroke-[1.75]" />;
    case 'housing_seekers':
      return <Home className="h-5 w-5 stroke-[1.75]" />;
    case 'disaster_flood_affected':
      return <FileWarning className="h-5 w-5 stroke-[1.75]" />;
    case 'artisans_weavers':
      return <Hammer className="h-5 w-5 stroke-[1.75]" />;
    case 'street_vendors':
      return <Store className="h-5 w-5 stroke-[1.75]" />;
    default:
      return <Users className="h-5 w-5 stroke-[1.75]" />;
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
      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-card)] sm:p-8 space-y-6 ys-fade-up">
        <KanthaProgress current={1} total={3} label="2 / 3" />

        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--ys-ink)] text-balance leading-snug">
              {t.groupRouter.title}
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-[var(--ys-muted)]">
              {t.groupRouter.subtitle}
            </p>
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-paper)] px-4 py-2.5">
            <span className="text-xs font-semibold text-[var(--ys-ink)] tabular-nums">
              {selectedVisibleCount} / {visibleGroups.length} {t.groupRouter.selectedCount}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onSelectAll(visibleGroupIds)}
                disabled={selectedVisibleCount === visibleGroups.length}
                className="min-h-[40px] rounded-[12px] border border-[var(--ys-sage-border)] bg-[var(--ys-sage)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ys-green-ink)] transition hover:opacity-90 disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                {t.groupRouter.selectAll}
              </button>
              <button
                type="button"
                onClick={onClearAll}
                disabled={selectedGroups.length === 0}
                className="min-h-[40px] rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ys-ink)] transition hover:bg-[var(--ys-well)] disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                {t.groupRouter.deselectAll}
              </button>
            </div>
          </div>
        )}

        {visibleGroups.length === 0 ? (
          <div className="rounded-[16px] border border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)] p-5 text-sm text-[var(--ys-amber-ink)]">
            No groups currently have 5+ verified active schemes in strict mode. Use Skip below to answer questions directly.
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
                  className={`flex items-stretch rounded-[16px] border transition ${
                    active
                      ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                      : 'border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-ink)] hover:bg-[var(--ys-paper)]'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggleGroup(group.id)}
                    className="flex min-h-[64px] flex-1 items-center gap-3 p-4 text-left cursor-pointer"
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ${
                        active ? 'bg-[var(--ghost)] text-[var(--on-ghost)]' : 'bg-[var(--surface-2)] text-[var(--text)]'
                      }`}
                    >
                      {groupIcon(group.id)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold leading-snug">{label}</div>
                      <div className="mt-0.5 text-xs text-[var(--text-muted)] tabular-nums">
                        {stat.total} {t.groupRouter.schemesCount}
                      </div>
                    </div>
                    <div
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] border ${
                        active
                          ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)]'
                          : 'border-[var(--border)] bg-[var(--surface-1)] text-transparent'
                      }`}
                      aria-hidden="true"
                    >
                      <Check className="h-4 w-4 stroke-[2.25]" />
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={!playback.enabled}
                    onClick={() =>
                      toggleSpeakText(`group_${group.id}`, label, lang, { slow: slowSpeech })
                    }
                    aria-label={`${t.groupRouter.audioHint}: ${label}`}
                    className={`flex min-w-[44px] items-center justify-center border-l border-[var(--ys-border)] px-2 disabled:opacity-40 cursor-pointer ${
                      playback.speaking && playback.activeId === `group_${group.id}`
                        ? 'text-[var(--ys-vermilion-ink)] bg-[var(--ys-vermilion-soft)]'
                        : 'text-[var(--ys-muted)] hover:text-[var(--ys-green-ink)]'
                    }`}
                  >
                    {playback.speaking && playback.activeId === `group_${group.id}` ? (
                      <VolumeX className="h-4 w-4 stroke-[1.75]" />
                    ) : (
                      <Volume2 className="h-4 w-4 stroke-[1.75]" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Bottom Thumb Zone: Floating Sticky Primary CTA + Quiet Back/Skip */}
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:bottom-4 z-20 pt-2">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={onContinue}
            rightIcon={<ArrowRight className="h-5 w-5 stroke-[2]" />}
            className="shadow-[var(--ghost-glow)] ring-4 ring-[var(--surface-1)]"
          >
            {t.groupRouter.continue}
          </Button>
        </div>
        <div className="!mt-3 flex items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            leftIcon={<ArrowLeft className="h-4 w-4 stroke-[1.75]" />}
          >
            {t.interview.back}
          </Button>
          <Button variant="ghost" size="sm" onClick={onSkip}>
            {t.groupRouter.skip}
          </Button>
        </div>
      </div>
    </div>
  );
};

/* 3. Interview Question Screen (Calm conversational, one question per screen) */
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
  onApplyMultiFields?: (fields: Record<string, unknown>) => Promise<void> | void;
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
  onApplyMultiFields,
  onSkip,
  onBack,
  onFinishEarly,
}) => {
  const t = getDict(lang);
  const fieldDef = FIELDS_CATALOG.find((f) => f.id === fieldId);
  const fieldText = (
    t.fields as Record<string, { q: string; unit?: string; options?: Record<string, string> }>
  )[fieldId];
  const questionLabel = fieldText?.q ?? fieldId.replace(/_/g, ' ');

  const isBoolean = fieldDef?.type === 'boolean';
  const isNumber = fieldDef?.type === 'number';
  const enumValues = fieldDef?.values ?? [];
  const isSensitive = Boolean(fieldDef?.sensitive);

  const defaultNum = fieldId === 'age' ? '35' : '5';
  const maxNum = fieldId === 'age' ? 120 : 18;
  const [numberVal, setNumberVal] = useState<string>(
    typeof currentValue === 'number' ? String(currentValue) : defaultNum
  );
  const [draftChoice, setDraftChoice] = useState<unknown>(currentValue);
  const [listening, setListening] = useState(false);
  const [processingVoice, setProcessingVoice] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [asrError, setAsrError] = useState('');
  const [detectedFields, setDetectedFields] = useState<Record<string, unknown>>({});

  const captureStopRef = React.useRef<(() => void) | null>(null);
  const captureCancelRef = React.useRef<(() => void) | null>(null);

  useEffect(() => {
    setNumberVal(typeof currentValue === 'number' ? String(currentValue) : defaultNum);
    setDraftChoice(currentValue);
    setListening(false);
    setProcessingVoice(false);
    setLiveTranscript('');
    setAsrError('');
    setDetectedFields({});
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

  const handleVoiceAnswer = async () => {
    setAsrError('');
    if (listening) {
      captureStopRef.current?.();
      return;
    }
    if (!isVoiceInputAvailable()) {
      setAsrError(t.voice.micUnavailable);
      return;
    }
    stopSpeaking();
    setLiveTranscript('');
    setListening(true);
    const capture = startVoiceCapture(lang, {
      onInterim: (interim) => setLiveTranscript(interim),
    });
    captureStopRef.current = capture.stop;
    captureCancelRef.current = capture.cancel;
    try {
      const res = await capture.promise;
      captureStopRef.current = null;
      captureCancelRef.current = null;
      setListening(false);
      if (res.lowConfidence || !res.transcript) {
        setAsrError(t.interview.sayAgain);
        if (speechEnabled) {
          speakText(t.interview.sayAgain, lang, { slow: slowSpeech });
        }
        return;
      }

      setLiveTranscript(res.transcript);
      setProcessingVoice(true);
      const [singleParsed, smart] = await Promise.all([
        Promise.resolve(parseSingleFieldAnswer(fieldId, res.transcript)),
        extractFieldsSmart(res.transcript, lang),
      ]);
      setProcessingVoice(false);

      const mergedDetected: Record<string, unknown> = { ...smart.fields };
      if (singleParsed !== undefined && mergedDetected[fieldId] === undefined) {
        mergedDetected[fieldId] = singleParsed;
      }

      if (Object.keys(mergedDetected).length > 0) {
        setDetectedFields(mergedDetected);
        if (mergedDetected[fieldId] !== undefined) {
          const val = mergedDetected[fieldId];
          if (typeof val === 'number') setNumberVal(String(val));
          setDraftChoice(val);
        }
      } else {
        setAsrError(t.interview.sayAgain);
      }
    } catch (err) {
      captureStopRef.current = null;
      captureCancelRef.current = null;
      setListening(false);
      setProcessingVoice(false);
      const msg = err instanceof Error ? err.message : '';
      setAsrError(msg === 'MIC_PERMISSION_DENIED' ? t.voice.micDenied : t.interview.sayAgain);
    }
  };

  const estimatedTotal = Math.max(questionIndex + 1, questionIndex + remainingCount);
  const selectedGroupLabels = selectedGroups
    .map((id) => TARGET_GROUPS.find((g) => g.id === id))
    .filter((g): g is TargetGroup => Boolean(g))
    .map((g) => pickLocalized(g.name, lang));

  const voiceState: VoiceBubbleState = listening
    ? 'listening'
    : processingVoice
      ? 'processing'
      : asrError
        ? 'error'
        : 'idle';

  const effectiveValue = isNumber
    ? Number(numberVal)
    : detectedFields[fieldId] !== undefined
      ? detectedFields[fieldId]
      : draftChoice;

  const hasValidSelection = isNumber
    ? !Number.isNaN(Number(numberVal)) && numberVal.trim() !== ''
    : effectiveValue !== undefined && effectiveValue !== null && effectiveValue !== '';

  const handlePrimaryCommit = async () => {
    const extraFields: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(detectedFields)) {
      if (k !== fieldId && v !== undefined && v !== null && v !== '') {
        extraFields[k] = v;
      }
    }
    if (Object.keys(extraFields).length > 0 && onApplyMultiFields) {
      await onApplyMultiFields(extraFields);
    }
    if (hasValidSelection) {
      onAnswer(fieldId, effectiveValue);
    } else {
      void handleVoiceAnswer();
    }
  };

  const handleToggleChoice = (val: unknown) => {
    if (effectiveValue === val) {
      setDraftChoice(undefined);
      setDetectedFields((prev) => {
        const next = { ...prev };
        delete next[fieldId];
        return next;
      });
    } else {
      setDraftChoice(val);
      setDetectedFields((prev) => ({ ...prev, [fieldId]: val }));
    }
  };

  const handleChipEdit = (editedId: string, newValue: unknown) => {
    setDetectedFields((prev) => ({ ...prev, [editedId]: newValue }));
    if (editedId === fieldId) {
      if (typeof newValue === 'number') setNumberVal(String(newValue));
      setDraftChoice(newValue);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-card)] sm:p-8 space-y-6 ys-fade-up">
        {/* Kantha Stitch Progress Indicator + Audio Controls */}
        <div className="space-y-3">
          <KanthaProgress
            current={questionIndex}
            total={Math.max(7, estimatedTotal)}
            label={`${t.interview.stepOf} ${questionIndex + 1}`}
            sublabel={
              remainingCount > 1
                ? `~${remainingCount - 1} ${t.interview.remaining}`
                : undefined
            }
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {selectedGroupLabels.length > 0 ? (
              <p className="text-xs font-medium text-[var(--ys-green-ink)] truncate max-w-[200px] sm:max-w-xs">
                {selectedGroupLabels.join(' · ')}
              </p>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap items-center gap-2">
              {onToggleAutoRead && speechEnabled && (
                <button
                  type="button"
                  onClick={onToggleAutoRead}
                  aria-pressed={autoReadQuestions}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    autoReadQuestions
                      ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                      : 'border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-muted)] hover:bg-[var(--ys-paper)]'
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
            </div>
          </div>
        </div>

        {/* One Question Per Screen in Fraunces Serif */}
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--ys-ink)] text-balance leading-snug">
          {questionLabel}
        </h1>

        {/* Live Speech Bubble + Editable Chips */}
        <VoiceTranscriptBubble
          lang={lang}
          state={voiceState}
          transcript={liveTranscript}
          errorMessage={asrError}
          detectedFields={detectedFields}
          onEditField={handleChipEdit}
          onRemoveField={(removedId) => {
            setDetectedFields((prev) => {
              const next = { ...prev };
              delete next[removedId];
              return next;
            });
            if (removedId === fieldId && !isNumber) {
              setDraftChoice(undefined);
            }
          }}
        />

        {/* Input Controls */}
        {isBoolean && (
          <div className="grid grid-cols-2 gap-3">
            {[
              { val: true, label: t.interview.yes },
              { val: false, label: t.interview.no },
            ].map((opt) => {
              const selected = effectiveValue === opt.val;
              return (
                <button
                  key={String(opt.val)}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleToggleChoice(opt.val)}
                  className={`flex min-h-[68px] items-center justify-center gap-2 rounded-[16px] border text-lg font-semibold transition active:scale-[0.98] cursor-pointer ${
                    selected
                      ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:bg-[var(--ghost-dim)]'
                  }`}
                >
                  {selected && <Check className="h-5 w-5 stroke-[2.25]" />}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {isNumber && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const v = String(Math.max(0, (Number(numberVal) || 0) - 5));
                  setNumberVal(v);
                }}
                className="min-h-[56px] min-w-[48px] sm:min-w-[54px] rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-paper)] text-base font-bold text-[var(--ys-ink)] transition hover:bg-[var(--ys-well)] cursor-pointer"
              >
                -5
              </button>
              <button
                type="button"
                onClick={() => {
                  const v = String(Math.max(0, (Number(numberVal) || 0) - 1));
                  setNumberVal(v);
                }}
                className="min-h-[56px] min-w-[44px] sm:min-w-[50px] rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-paper)] text-base font-bold text-[var(--ys-ink)] transition hover:bg-[var(--ys-well)] cursor-pointer"
              >
                -1
              </button>
              <input
                type="number"
                min={0}
                max={maxNum}
                value={numberVal}
                onChange={(e) => setNumberVal(e.target.value)}
                className="min-h-[56px] min-w-0 flex-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-3 text-center text-2xl font-bold text-[var(--text)] tabular-nums focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const v = String(Math.min(maxNum, (Number(numberVal) || 0) + 1));
                  setNumberVal(v);
                }}
                className="min-h-[56px] min-w-[44px] sm:min-w-[50px] rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-paper)] text-base font-bold text-[var(--ys-ink)] transition hover:bg-[var(--ys-well)] cursor-pointer"
              >
                +1
              </button>
              <button
                type="button"
                onClick={() => {
                  const v = String(Math.min(maxNum, (Number(numberVal) || 0) + 5));
                  setNumberVal(v);
                }}
                className="min-h-[56px] min-w-[48px] sm:min-w-[54px] rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-paper)] text-base font-bold text-[var(--ys-ink)] transition hover:bg-[var(--ys-well)] cursor-pointer"
              >
                +5
              </button>
            </div>

            {hasValidSelection && (
              <button
                type="button"
                onClick={handleVoiceAnswer}
                disabled={processingVoice}
                className={`flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[14px] border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-50 cursor-pointer ${
                  listening
                    ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)] shadow-[var(--ghost-glow)]'
                    : 'border-[var(--ghost-border)] bg-[var(--ghost-dim)] text-[var(--ghost)] hover:border-[var(--ghost)]'
                }`}
              >
                {listening ? (
                  <Square className="h-4 w-4 animate-pulse stroke-[2]" />
                ) : (
                  <Mic className="h-4 w-4 stroke-[1.85]" />
                )}
                <span>
                  {processingVoice
                    ? t.voice.processingVoice
                    : listening
                      ? t.voice.stopListening
                      : t.interview.tapMic}
                </span>
              </button>
            )}
          </div>
        )}

        {!isBoolean && !isNumber && enumValues.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {enumValues.map((val) => {
              const key = String(val);
              const optLabel = fieldText?.options?.[key] ?? key.replace(/_/g, ' ');
              const active = effectiveValue === val;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleToggleChoice(val)}
                  className={`flex min-h-[56px] items-center justify-between gap-2 rounded-[14px] border px-4 py-3 text-left text-base font-semibold transition active:scale-[0.98] cursor-pointer ${
                    active
                      ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                      : 'border-[var(--ys-border)] bg-[var(--ys-paper)] text-[var(--ys-ink)] hover:bg-[var(--ys-well)]'
                  }`}
                >
                  <span>{optLabel}</span>
                  {active && <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--ys-green-ink)] stroke-[2]" />}
                </button>
              );
            })}
          </div>
        )}

        {/* Bottom Thumb Zone: Floating Sticky Primary Action + Quiet Secondary Links */}
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:bottom-4 z-20 pt-2">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={!hasValidSelection && processingVoice}
            onClick={() => void handlePrimaryCommit()}
            leftIcon={
              !hasValidSelection ? (
                listening ? (
                  <Square className="h-4 w-4 animate-pulse stroke-[2]" />
                ) : (
                  <Mic className="h-5 w-5 stroke-[2]" />
                )
              ) : undefined
            }
            rightIcon={hasValidSelection ? <ArrowRight className="h-5 w-5 stroke-[2]" /> : undefined}
            className="shadow-[var(--ghost-glow)] ring-4 ring-[var(--surface-1)]"
          >
            {hasValidSelection
              ? remainingCount <= 1
                ? t.interview.finish
                : t.interview.next
              : processingVoice
                ? t.voice.processingVoice
                : listening
                  ? t.voice.stopListening
                  : t.interview.tapMic}
          </Button>
        </div>

        <div className="!mt-3 pt-3 border-t border-dashed border-[var(--ys-green-ink)]/25 flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            leftIcon={<ArrowLeft className="h-4 w-4 stroke-[1.75]" />}
          >
            {t.interview.back}
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {isSensitive && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onAnswer(fieldId, '__prefer_not_to_say')}
              >
                {t.interview.preferNotToSay}
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => onSkip(fieldId)}>
              {t.interview.skipQuestion}
            </Button>
            {onFinishEarly && questionIndex >= 3 && (
              <Button variant="secondary" size="sm" onClick={onFinishEarly}>
                {t.interview.seeResultsNow}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* 4. Confirm-Back Summary Screen with Editable Chips */
export const ConfirmScreen: React.FC<{
  lang: LanguageCode;
  slowSpeech: boolean;
  profile: CitizenProfile;
  onEditField: (fieldId: string) => void;
  onUpdateProfileFields?: (fields: Record<string, unknown>) => Promise<void> | void;
  onConfirm: () => void;
  onBack: () => void;
}> = ({
  lang,
  slowSpeech,
  profile,
  onEditField,
  onUpdateProfileFields,
  onConfirm,
  onBack,
}) => {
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

  const detectedMap: Record<string, unknown> = {};
  for (const k of summaryKeys) {
    const val = profile[k];
    if (val !== undefined && val !== null && val !== '') {
      detectedMap[k] = val;
    }
  }

  const summarySpeechLine = `${t.confirm.title}. ${Object.entries(detectedMap)
    .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${String(v)}`)
    .join('. ')}`;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-card)] sm:p-8 space-y-6 ys-fade-up">
        <KanthaProgress current={3} total={3} label="3 / 3" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--ys-ink)] text-balance leading-snug">
              {t.confirm.title}
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-[var(--ys-muted)]">
              {t.confirm.subtitle}
            </p>
          </div>
          <SpeechToggleButton
            speechId="confirm_summary"
            text={summarySpeechLine}
            lang={lang}
            slowSpeech={slowSpeech}
          />
        </div>

        {Object.keys(detectedMap).length === 0 ? (
          <p className="rounded-[16px] border border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)] p-4 text-sm text-[var(--ys-amber-ink)]">
            {t.confirm.noAnswersYet}
          </p>
        ) : (
          <VoiceTranscriptBubble
            lang={lang}
            state="idle"
            transcript=""
            detectedFields={detectedMap}
            tapChipHintText={t.confirm.editHint}
            onEditField={(fieldId, newValue) => {
              if (onUpdateProfileFields) {
                void onUpdateProfileFields({ [fieldId]: newValue });
              } else {
                onEditField(fieldId);
              }
            }}
          />
        )}

        {/* Bottom Thumb Zone: Floating Sticky Primary CTA + Quiet Back */}
        <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:bottom-4 z-20 pt-2">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={onConfirm}
            leftIcon={<CheckCircle2 className="h-5 w-5 stroke-[2]" />}
            className="shadow-[var(--ghost-glow)] ring-4 ring-[var(--surface-1)]"
          >
            {t.confirm.confirmBtn}
          </Button>
        </div>
        <div className="!mt-2.5">
          <Button
            variant="ghost"
            size="sm"
            fullWidth
            onClick={onBack}
            leftIcon={<ArrowLeft className="h-4 w-4 stroke-[1.75]" />}
          >
            {t.interview.back}
          </Button>
        </div>
      </div>
    </div>
  );
};
