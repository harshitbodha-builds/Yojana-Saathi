import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  ClipboardList,
  FileCheck2,
  Home,
  MapPin,
  Mic,
  Settings,
  Shield,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  applyAnswerSideEffects,
  clearAllGroups,
  pickNextInterviewQuestion,
  selectAllGroups,
  toggleGroupSelection,
  type ConversationScreen,
} from './conversation/machine';
import {
  computeGroupTags,
  documentGap,
  evaluateProfileAgainstPack,
} from './engine/rulesEngine';
import type {
  AppSettings,
  CaseRecord,
  CitizenProfile,
  ReminderRecord,
  Scheme,
  SchemeEvaluation,
} from './engine/types';
import { getDict } from './i18n';
import { loadAllPacksWithOfflineCache, TARGET_GROUPS } from './packs/loader';
import {
  DEFAULT_SETTINGS,
  clearCitizenSessionData,
  deleteAllUserData,
  deleteCase,
  deleteProfile,
  getSettings,
  saveCase,
  saveCustomScheme,
  saveProfile,
  saveReminder,
  saveSettings,
  sanitizeProfileForStorage,
} from './storage/db';
import { OfflineBanner } from './ui/components/OfflineBanner';
import { useSpeechPlayback } from './ui/components/SpeechToggleButton';
import { AdminScreen, SettingsScreen } from './ui/screens/AdminSettingsScreens';
import { CasesScreen } from './ui/screens/CasesScreen';
import { DocumentWalletScreen } from './ui/screens/DocumentWalletScreen';
import { FamilyScreen, HelperScreen } from './ui/screens/FamilyHelperScreen';
import { HomeScreen } from './ui/screens/HomeScreen';
import {
  ConfirmScreen,
  GroupRouterScreen,
  InterviewScreen,
  StateSelectScreen,
} from './ui/screens/InterviewFlowScreens';
import { ConsentScreen, LanguageScreen } from './ui/screens/LanguageConsentScreens';
import { ResultsScreen } from './ui/screens/ResultsScreen';
import { WhereToGoScreen } from './ui/screens/WhereToGoScreen';
import { VoiceAnswerPanel } from './ui/components/VoiceAnswerPanel';
import { parseSchemeIdFromSearch } from './utils/helpers';
import { clearInterruptedSpeech, setSpeechEnabled, stopSpeaking } from './voice/speech';

function createBlankProfile(
  name = 'Self',
  relation: CitizenProfile['relation'] = 'self'
): CitizenProfile {
  return {
    id: `prof_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    relation,
    name_or_nickname: name,
    state: 'WB',
    documents_held: [],
    group_tags: [],
    selected_groups: [],
    created_at: new Date().toISOString(),
  };
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [screen, setScreen] = useState<ConversationScreen>('language');
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [packSource, setPackSource] = useState<string>('bundled');

  const [profiles, setProfiles] = useState<CitizenProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string>('');
  const [cases, setCases] = useState<CaseRecord[]>([]);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);

  // Interview state
  const [askedFieldsHistory, setAskedFieldsHistory] = useState<string[]>([]);
  const [skippedFields, setSkippedFields] = useState<Set<string>>(new Set());
  const [singleEditField, setSingleEditField] = useState<string | null>(null);
  const [returnToConfirm, setReturnToConfirm] = useState(false);
  const [voiceModalOpen, setVoiceModalOpen] = useState(false);
  const [pendingDeepLinkSchemeId, setPendingDeepLinkSchemeId] = useState<string | null>(null);

  const settingsRef = useRef<AppSettings>(settings);
  settingsRef.current = settings;
  const profilesRef = useRef<CitizenProfile[]>(profiles);
  profilesRef.current = profiles;
  const activeProfileIdRef = useRef<string>(activeProfileId);
  activeProfileIdRef.current = activeProfileId;

  // Sync font scale class & speech enabled state
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('scale-normal', 'scale-large', 'scale-xl');
    html.classList.add(`scale-${settings.font_scale}`);
    html.lang = settings.language;
  }, [settings.font_scale, settings.language]);

  const playback = useSpeechPlayback();

  useEffect(() => {
    setSpeechEnabled(settings.speech_enabled);
  }, [settings.speech_enabled]);

  const resetSessionInMemory = useCallback((consentAt?: string | null) => {
    const fresh = createBlankProfile('Self', 'self');
    if (consentAt) fresh.consent_given_at = consentAt;
    profilesRef.current = [fresh];
    setProfiles([fresh]);
    activeProfileIdRef.current = fresh.id;
    setActiveProfileId(fresh.id);
    setCases([]);
    setReminders([]);
    setAskedFieldsHistory([]);
    setSkippedFields(new Set());
    setSingleEditField(null);
    setReturnToConfirm(false);
    return fresh;
  }, []);

  // Initial load: wipe previous session answers on reopen & load packs + settings
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [loadedSettings, packRes] = await Promise.all([
          getSettings(),
          loadAllPacksWithOfflineCache(true),
          clearCitizenSessionData(),
        ]);

        if (!mounted) return;
        settingsRef.current = loadedSettings;
        setSettings(loadedSettings);
        setSchemes(packRes.schemes);
        setPackSource(packRes.source);

        const fresh = resetSessionInMemory(loadedSettings.consent_at);
        await saveProfile(fresh);

        const requestedSchemeId = parseSchemeIdFromSearch(window.location.search);
        const validDeepLinkSchemeId =
          requestedSchemeId && packRes.schemes.some((s) => s.id === requestedSchemeId)
            ? requestedSchemeId
            : null;
        setPendingDeepLinkSchemeId(validDeepLinkSchemeId);

        if (loadedSettings.consent_at) {
          setScreen(validDeepLinkSchemeId ? 'results' : 'home');
        } else {
          setScreen('language');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [resetSessionInMemory]);

  // Auto-delete citizen session data when closing or leaving the app
  useEffect(() => {
    const handleUnload = () => {
      void clearCitizenSessionData();
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        void clearCitizenSessionData().then(async () => {
          const fresh = resetSessionInMemory(settingsRef.current.consent_at);
          await saveProfile(fresh);
          setScreen(settingsRef.current.consent_at ? 'home' : 'language');
        });
      }
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [resetSessionInMemory]);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? createBlankProfile(),
    [profiles, activeProfileId]
  );

  const evaluations = useMemo(
    () => evaluateProfileAgainstPack(schemes, activeProfile),
    [schemes, activeProfile]
  );

  const docGap = useMemo(
    () => documentGap(evaluations, activeProfile.documents_held ?? []),
    [evaluations, activeProfile.documents_held]
  );

  const activeProfileCases = useMemo(
    () => cases.filter((c) => c.profile_id === activeProfile.id),
    [cases, activeProfile.id]
  );

  const t = getDict(settings.language);

  const updateSettingsState = async (patch: Partial<AppSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    setSettings(next);
    await saveSettings(next);
  };

  const getLatestActiveProfile = (): CitizenProfile => {
    const list = profilesRef.current;
    return list.find((p) => p.id === activeProfileIdRef.current) ?? list[0] ?? activeProfile;
  };

  const commitActiveProfile = async (updated: CitizenProfile) => {
    const clean = sanitizeProfileForStorage<CitizenProfile>(updated);
    const nextProfiles = profilesRef.current.map((p) => (p.id === clean.id ? clean : p));
    profilesRef.current = nextProfiles;
    setProfiles(nextProfiles);
    await saveProfile(clean);
    return clean;
  };

  const updateActiveProfile = async (patch: Partial<CitizenProfile>) => {
    const latest = getLatestActiveProfile();
    const merged = sanitizeProfileForStorage<CitizenProfile>({
      ...latest,
      ...patch,
    });
    merged.group_tags = computeGroupTags(merged);
    await commitActiveProfile(merged);
  };

  const resetSessionData = async () => {
    await clearCitizenSessionData();
    const fresh = resetSessionInMemory(settingsRef.current.consent_at);
    await saveProfile(fresh);
  };

  const startFreshInterview = async () => {
    await resetSessionData();
    setScreen('state_select');
  };

  const handleToggleGroup = async (groupId: string) => {
    const latest = getLatestActiveProfile();
    const updated = toggleGroupSelection(latest, groupId, TARGET_GROUPS);
    await commitActiveProfile(updated);
  };

  const handleSelectAllGroups = async (groupIds: string[]) => {
    const latest = getLatestActiveProfile();
    const updated = selectAllGroups(latest, groupIds, TARGET_GROUPS);
    await commitActiveProfile(updated);
  };

  const handleClearAllGroups = async () => {
    const latest = getLatestActiveProfile();
    const updated = clearAllGroups(latest, TARGET_GROUPS);
    await commitActiveProfile(updated);
  };

  const lastAnsweredField = askedFieldsHistory[askedFieldsHistory.length - 1] ?? null;

  const nextQuestionResult = useMemo(
    () =>
      pickNextInterviewQuestion(
        schemes,
        activeProfile,
        skippedFields,
        askedFieldsHistory.length,
        TARGET_GROUPS,
        Number.POSITIVE_INFINITY,
        lastAnsweredField
      ),
    [schemes, activeProfile, skippedFields, askedFieldsHistory.length, lastAnsweredField]
  );

  const currentInterviewField = singleEditField ?? nextQuestionResult.nextField;

  // Clear ongoing/interrupted audio when switching screen or question
  useEffect(() => {
    stopSpeaking();
    clearInterruptedSpeech();
  }, [screen, currentInterviewField]);

  const handleAnswerInterview = async (fieldId: string, value: unknown) => {
    const patch = applyAnswerSideEffects(getLatestActiveProfile(), fieldId, value);
    await updateActiveProfile(patch);
    if (singleEditField && returnToConfirm) {
      setSingleEditField(null);
      setReturnToConfirm(false);
      setScreen('confirm_back');
      return;
    }
    setSingleEditField(null);
    const nextSkipped = new Set(skippedFields);
    nextSkipped.delete(fieldId);
    setSkippedFields(nextSkipped);

    const nextHistory = askedFieldsHistory.includes(fieldId)
      ? askedFieldsHistory
      : [...askedFieldsHistory, fieldId];
    setAskedFieldsHistory(nextHistory);

    // Compute what comes next immediately using updated profile snapshot
    const simulatedProfile: CitizenProfile = {
      ...getLatestActiveProfile(),
      ...patch,
    };
    simulatedProfile.group_tags = computeGroupTags(simulatedProfile);
    const nextPick = pickNextInterviewQuestion(
      schemes,
      simulatedProfile,
      nextSkipped,
      nextHistory.length,
      TARGET_GROUPS,
      Number.POSITIVE_INFINITY,
      fieldId
    );
    if (!nextPick.nextField) {
      setScreen('confirm_back');
    }
  };

  const handleSkipInterviewField = (fieldId: string) => {
    const nextSkipped = new Set(skippedFields);
    nextSkipped.add(fieldId);
    setSkippedFields(nextSkipped);

    if (singleEditField && returnToConfirm) {
      setSingleEditField(null);
      setReturnToConfirm(false);
      setScreen('confirm_back');
      return;
    }
    setSingleEditField(null);

    const nextPick = pickNextInterviewQuestion(
      schemes,
      getLatestActiveProfile(),
      nextSkipped,
      askedFieldsHistory.length,
      TARGET_GROUPS,
      Number.POSITIVE_INFINITY,
      lastAnsweredField
    );
    if (!nextPick.nextField) {
      setScreen('confirm_back');
    }
  };

  const handleInterviewBack = () => {
    if (singleEditField && returnToConfirm) {
      setSingleEditField(null);
      setReturnToConfirm(false);
      setScreen('confirm_back');
      return;
    }
    if (askedFieldsHistory.length === 0) {
      setSingleEditField(null);
      setScreen('group_router');
      return;
    }
    const prevField = askedFieldsHistory[askedFieldsHistory.length - 1];
    setAskedFieldsHistory((prev) => prev.slice(0, -1));
    setReturnToConfirm(false);
    setSingleEditField(prevField);
  };

  const handleSaveCase = async (ev: SchemeEvaluation) => {
    const existing = cases.find(
      (c) => c.profile_id === activeProfile.id && c.scheme_id === ev.scheme.id
    );
    if (existing) {
      setScreen('cases');
      return;
    }
    const record: CaseRecord = {
      id: `case_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      profile_id: activeProfile.id,
      scheme_id: ev.scheme.id,
      scheme_version: ev.scheme.version,
      stage: ev.docsMissing.length === 0 ? 'docs_ready' : 'docs_ready',
      app_no: '',
      next_followup: null,
      notes: '',
      updated_at: new Date().toISOString(),
    };
    await saveCase(record);
    setCases((prev) => [record, ...prev]);
  };

  const handleToggleDocument = async (docId: string) => {
    const held = activeProfile.documents_held ?? [];
    const nextHeld = held.includes(docId) ? held.filter((d) => d !== docId) : [...held, docId];
    await updateActiveProfile({ documents_held: nextHeld });
  };

  const handleAddDocumentsBatch = async (docIds: string[]) => {
    const merged = Array.from(new Set([...(activeProfile.documents_held ?? []), ...docIds]));
    await updateActiveProfile({ documents_held: merged });
  };

  const handleAddFamilyMember = async (name: string, relation: CitizenProfile['relation']) => {
    const created = createBlankProfile(name, relation);
    created.state = getLatestActiveProfile().state ?? 'WB';
    await saveProfile(created);
    const nextProfiles = [...profilesRef.current, created];
    profilesRef.current = nextProfiles;
    setProfiles(nextProfiles);
    activeProfileIdRef.current = created.id;
    setActiveProfileId(created.id);
    await updateSettingsState({ active_profile_id: created.id });
    setAskedFieldsHistory([]);
    setSkippedFields(new Set());
  };

  const handleDeleteAllData = async () => {
    await deleteAllUserData();
    const fresh = createBlankProfile('Self', 'self');
    await saveProfile(fresh);
    profilesRef.current = [fresh];
    setProfiles([fresh]);
    activeProfileIdRef.current = fresh.id;
    setActiveProfileId(fresh.id);
    setCases([]);
    setReminders([]);
    setAskedFieldsHistory([]);
    setSkippedFields(new Set());
    setSingleEditField(null);
    setReturnToConfirm(false);
    settingsRef.current = DEFAULT_SETTINGS;
    setSettings(DEFAULT_SETTINGS);
    setScreen('language');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F4EF] text-stone-700 text-sm font-semibold">
        Yojana Saathi…
      </div>
    );
  }

  const showChrome = screen !== 'language' && screen !== 'consent';

  const showCasesNav = activeProfileCases.length > 0 || settings.helper_mode;

  const navItems: Array<{ id: ConversationScreen; label: string; icon: React.ReactNode }> = [
    { id: 'home', label: t.nav.home, icon: <Home className="h-5 w-5" /> },
    { id: 'results', label: t.nav.schemes, icon: <ClipboardList className="h-5 w-5" /> },
    { id: 'doc_gap', label: t.nav.documents, icon: <FileCheck2 className="h-5 w-5" /> },
    { id: 'where_to_go', label: t.nav.offices, icon: <MapPin className="h-5 w-5" /> },
    ...(showCasesNav
      ? [{ id: 'cases' as ConversationScreen, label: t.nav.cases, icon: <Briefcase className="h-5 w-5" /> }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-[#F6F4EF] text-stone-900 flex flex-col pb-16 md:pb-0">
      {/* Top Bar Contract: 3 clean zones on desktop, compact 48px bar on mobile */}
      {showChrome && (
        <header className="no-print sticky top-0 z-30 border-b border-[#E3DDD1] bg-[#FAF8F4]/92 backdrop-blur-md">
          <div className="mx-auto flex h-12 md:h-14 max-w-6xl items-center justify-between gap-4 md:gap-8 px-4">
            {/* Zone 1: Single-line Brand wordmark */}
            <button
              type="button"
              onClick={() => setScreen('home')}
              className="text-base md:text-lg font-bold tracking-tight text-[#0F4C3A] whitespace-nowrap shrink-0"
            >
              {t.app.name}
            </button>

            {/* Zone 2: Clean single-line nav links on desktop */}
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-stone-950 ${
                    screen === item.id
                      ? 'text-[#0F4C3A] font-semibold underline decoration-2 underline-offset-8'
                      : ''
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {/* Zone 3: Single primary utility action (plus Family only in helper mode) */}
            <div className="flex items-center gap-2 shrink-0">
              {settings.helper_mode && (
                <button
                  type="button"
                  onClick={() => setScreen('family')}
                  aria-label={t.nav.family}
                  className={`hidden sm:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                    screen === 'family'
                      ? 'bg-[#EAF3EF] text-[#0A3528]'
                      : 'text-stone-700 hover:bg-[#EFECE4]'
                  }`}
                >
                  <Users className="h-4 w-4" />
                  <span>{t.nav.family}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setVoiceModalOpen(true)}
                aria-label={t.voice.askBtn}
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  voiceModalOpen
                    ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white'
                    : 'border-[#C5DDD3] bg-[#EAF3EF] text-[#0F4C3A] hover:bg-[#DCECE5]'
                }`}
              >
                <Mic className="h-4 w-4" />
                <span className="hidden lg:inline">{t.voice.askBtn}</span>
              </button>
              <button
                type="button"
                onClick={() => updateSettingsState({ speech_enabled: !settings.speech_enabled })}
                aria-pressed={settings.speech_enabled}
                aria-label={
                  settings.speech_enabled
                    ? playback.speaking
                      ? t.settings.muteSpeech
                      : t.settings.speechOn
                    : t.settings.speechOff
                }
                className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  settings.speech_enabled
                    ? playback.speaking
                      ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white hover:bg-[#0A382A]'
                      : 'border-[#E3DDD1] bg-white text-[#0F4C3A] hover:bg-[#EFECE4]'
                    : 'border-[#E3DDD1] bg-[#EFECE4] text-stone-600 hover:bg-[#E5E0D5]'
                }`}
              >
                {settings.speech_enabled ? (
                  <Volume2 className={`h-4 w-4 ${playback.speaking ? 'animate-pulse' : ''}`} />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
                <span className="hidden sm:inline">
                  {settings.speech_enabled
                    ? playback.speaking
                      ? t.settings.muteSpeech
                      : t.settings.speechOn
                    : t.settings.speechOff}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setScreen('settings')}
                aria-label={t.nav.settings}
                className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                  screen === 'settings'
                    ? 'bg-stone-900 text-white'
                    : 'border border-[#E3DDD1] bg-white text-stone-800 hover:bg-[#EFECE4]'
                }`}
              >
                <Settings className="h-4 w-4" />
                <span className="hidden sm:inline">{t.nav.settings}</span>
              </button>
            </div>
          </div>
        </header>
      )}

      <OfflineBanner lang={settings.language} />

      <main className="flex-1">
        {screen === 'language' && (
          <LanguageScreen
            currentLang={settings.language}
            speechEnabled={settings.speech_enabled}
            onToggleSpeech={() => updateSettingsState({ speech_enabled: !settings.speech_enabled })}
            onSelectLanguage={(language) => updateSettingsState({ language })}
            onContinue={() => setScreen('consent')}
          />
        )}

        {screen === 'consent' && (
          <ConsentScreen
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            speechEnabled={settings.speech_enabled}
            onToggleSpeech={() => updateSettingsState({ speech_enabled: !settings.speech_enabled })}
            onBack={() => setScreen('language')}
            onAccept={async () => {
              const now = new Date().toISOString();
              await updateSettingsState({ consent_at: now });
              await updateActiveProfile({ consent_given_at: now });
              setScreen(pendingDeepLinkSchemeId ? 'results' : 'home');
            }}
          />
        )}

        {screen === 'home' && (
          <HomeScreen
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            speechEnabled={settings.speech_enabled}
            helperMode={settings.helper_mode}
            activeProfile={activeProfile}
            schemes={schemes}
            evaluations={evaluations}
            missingDocCount={docGap.missingRanked.length}
            caseCount={activeProfileCases.length}
            onStartCheck={startFreshInterview}
            onReviewAnswers={() => setScreen('confirm_back')}
            onNavigate={(nextScreen) => setScreen(nextScreen)}
            onVoiceFieldsExtracted={async (fields) => {
              await updateActiveProfile(fields as Partial<CitizenProfile>);
              setScreen('confirm_back');
            }}
            onApplyExtractedFields={async (fields) => {
              await updateActiveProfile(fields as Partial<CitizenProfile>);
            }}
          />
        )}

        {screen === 'state_select' && (
          <StateSelectScreen
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            profile={activeProfile}
            onUpdate={updateActiveProfile}
            onNext={() => setScreen('group_router')}
            onBack={() => setScreen('home')}
          />
        )}

        {screen === 'group_router' && (
          <GroupRouterScreen
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            schemes={schemes}
            selectedGroups={activeProfile.selected_groups ?? []}
            onToggleGroup={handleToggleGroup}
            onSelectAll={handleSelectAllGroups}
            onClearAll={handleClearAllGroups}
            onSkip={async () => {
              await handleClearAllGroups();
              setScreen('interview');
            }}
            onContinue={() => setScreen('interview')}
            onBack={() => setScreen('state_select')}
          />
        )}

        {screen === 'interview' && currentInterviewField && (
          <InterviewScreen
            key={currentInterviewField}
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            speechEnabled={settings.speech_enabled}
            autoReadQuestions={Boolean(settings.auto_read_questions)}
            onToggleAutoRead={() =>
              updateSettingsState({ auto_read_questions: !settings.auto_read_questions })
            }
            fieldId={currentInterviewField}
            questionIndex={askedFieldsHistory.length}
            remainingCount={nextQuestionResult.remainingCount}
            selectedGroups={activeProfile.selected_groups ?? []}
            currentValue={activeProfile[currentInterviewField]}
            onAnswer={handleAnswerInterview}
            onSkip={handleSkipInterviewField}
            onBack={handleInterviewBack}
            onFinishEarly={singleEditField ? undefined : () => setScreen('confirm_back')}
          />
        )}

        {screen === 'interview' && !currentInterviewField && (
          <ConfirmScreen
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            profile={activeProfile}
            onEditField={(fieldId) => {
              if (
                fieldId === 'state' ||
                fieldId === 'district' ||
                fieldId === 'is_migrant' ||
                fieldId === 'home_state'
              ) {
                setScreen('state_select');
                return;
              }
              setSingleEditField(fieldId);
              setReturnToConfirm(true);
              setScreen('interview');
            }}
            onConfirm={() => setScreen('results')}
            onBack={() => setScreen('group_router')}
          />
        )}

        {screen === 'confirm_back' && (
          <ConfirmScreen
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            profile={activeProfile}
            onEditField={(fieldId) => {
              if (
                fieldId === 'state' ||
                fieldId === 'district' ||
                fieldId === 'is_migrant' ||
                fieldId === 'home_state'
              ) {
                setScreen('state_select');
                return;
              }
              setSingleEditField(fieldId);
              setReturnToConfirm(true);
              setScreen('interview');
            }}
            onConfirm={() => setScreen('results')}
            onBack={() => setScreen('group_router')}
          />
        )}

        {screen === 'results' && (
          <ResultsScreen
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            speechEnabled={settings.speech_enabled}
            helperMode={settings.helper_mode}
            activeProfile={activeProfile}
            schemes={schemes}
            evaluations={evaluations}
            savedCases={activeProfileCases}
            onApplyExtractedFields={async (fields) => {
              await updateActiveProfile(fields as Partial<CitizenProfile>);
            }}
            onSaveCase={handleSaveCase}
            onAnswerField={(fieldId) => {
              setSingleEditField(fieldId);
              setReturnToConfirm(true);
              setScreen('interview');
            }}
            onOpenDocuments={() => setScreen('doc_gap')}
            onOpenOffices={() => setScreen('where_to_go')}
            onAddFamilyMember={() => setScreen('family')}
            onEditAnswers={() => setScreen('confirm_back')}
            onNewCheck={startFreshInterview}
            initialSchemeId={pendingDeepLinkSchemeId}
            onClearInitialScheme={() => setPendingDeepLinkSchemeId(null)}
          />
        )}

        {screen === 'doc_gap' && (
          <DocumentWalletScreen
            lang={settings.language}
            slowSpeech={settings.slow_speech}
            activeProfile={activeProfile}
            allProfiles={profiles}
            schemes={schemes}
            evaluations={evaluations}
            onToggleDocument={handleToggleDocument}
            onAddDocumentsBatch={handleAddDocumentsBatch}
          />
        )}

        {screen === 'where_to_go' && (
          <WhereToGoScreen
            lang={settings.language}
            defaultState={activeProfile.state}
            lowBandwidth={settings.low_bandwidth}
          />
        )}

        {screen === 'cases' && (
          <CasesScreen
            lang={settings.language}
            cases={activeProfileCases}
            reminders={reminders.filter((r) => r.profile_id === activeProfile.id)}
            schemes={schemes}
            onUpdateCase={async (updated) => {
              await saveCase(updated);
              setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
            }}
            onDeleteCase={async (id) => {
              await deleteCase(id);
              setCases((prev) => prev.filter((c) => c.id !== id));
            }}
            onAddReminder={async (rem) => {
              await saveReminder(rem);
              setReminders((prev) => [rem, ...prev]);
            }}
            onToggleReminder={async (rem) => {
              await saveReminder(rem);
              setReminders((prev) => prev.map((r) => (r.id === rem.id ? rem : r)));
            }}
          />
        )}

        {screen === 'family' && (
          <FamilyScreen
            lang={settings.language}
            profiles={profiles}
            activeProfileId={activeProfile.id}
            schemes={schemes}
            onSwitchProfile={async (id) => {
              activeProfileIdRef.current = id;
              setActiveProfileId(id);
              await updateSettingsState({ active_profile_id: id });
              setScreen('home');
            }}
            onAddProfile={handleAddFamilyMember}
            onDeleteProfile={async (id) => {
              await deleteProfile(id);
              const remaining = profilesRef.current.filter((p) => p.id !== id);
              profilesRef.current = remaining;
              setProfiles(remaining);
              setCases((prev) => prev.filter((c) => c.profile_id !== id));
              setReminders((prev) => prev.filter((r) => r.profile_id !== id));
              if (activeProfileIdRef.current === id && remaining[0]) {
                activeProfileIdRef.current = remaining[0].id;
                setActiveProfileId(remaining[0].id);
                await updateSettingsState({ active_profile_id: remaining[0].id });
              }
            }}
          />
        )}

        {screen === 'helper' && (
          <HelperScreen
            lang={settings.language}
            profiles={profiles}
            activeProfile={activeProfile}
            schemes={schemes}
            onSwitchAndCheck={async (id) => {
              activeProfileIdRef.current = id;
              setActiveProfileId(id);
              await updateSettingsState({ active_profile_id: id });
              setScreen('results');
            }}
            onCreateCitizen={async (name) => {
              await handleAddFamilyMember(name, 'other');
              setScreen('state_select');
            }}
          />
        )}

        {screen === 'admin' && (
          <AdminScreen
            lang={settings.language}
            schemes={schemes}
            onSaveScheme={async (updatedScheme) => {
              await saveCustomScheme(updatedScheme);
              setSchemes((prev) =>
                prev.some((s) => s.id === updatedScheme.id)
                  ? prev.map((s) => (s.id === updatedScheme.id ? updatedScheme : s))
                  : [...prev, updatedScheme]
              );
            }}
          />
        )}

        {screen === 'settings' && (
          <SettingsScreen
            settings={settings}
            packSource={packSource}
            onUpdateSettings={updateSettingsState}
            onRefreshPacks={async () => {
              const res = await loadAllPacksWithOfflineCache(true);
              setSchemes(res.schemes);
              setPackSource(res.source);
            }}
            onClearSession={resetSessionData}
            onDeleteAllData={handleDeleteAllData}
          />
        )}
      </main>

      {/* Quiet civic disclaimer footer on desktop */}
      {showChrome && (
        <footer className="no-print hidden md:block border-t border-[#E3DDD1] bg-[#FAF8F4] px-4 py-4 text-xs text-stone-500">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5 text-[#0F4C3A]" />
              <span>{t.app.disclaimer}</span>
            </span>
            {settings.helper_mode && (
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setScreen('helper')}
                  className="hover:text-stone-900"
                >
                  {t.nav.helper}
                </button>
              </div>
            )}
          </div>
        </footer>
      )}

      {/* Mobile Fixed Bottom Thumb Navigation Bar (compact h-14) */}
      {showChrome && (
        <nav
          aria-label="Primary mobile navigation"
          className="no-print md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#E3DDD1] bg-[#FAF8F4]/95 backdrop-blur-md pb-safe"
        >
          <div className={`grid items-center h-14 ${navItems.length === 5 ? 'grid-cols-5' : 'grid-cols-4'}`}>
            {navItems.map((item) => {
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
                  className={`flex flex-col items-center justify-center min-h-[44px] px-1 transition ${
                    active ? 'text-[#0F4C3A]' : 'text-stone-500'
                  }`}
                >
                  {item.icon}
                  <span className="mt-0.5 text-[10px] font-semibold tracking-tight truncate max-w-full">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
      {/* Global Built-in Voice Q&A Modal */}
      {voiceModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-stone-950/45 p-0 sm:p-4 backdrop-blur-sm">
          <div className="w-full max-w-2xl rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl overflow-hidden">
            <VoiceAnswerPanel
              lang={settings.language}
              slowSpeech={settings.slow_speech}
              speechEnabled={settings.speech_enabled}
              profile={activeProfile}
              schemes={schemes}
              onApplyExtractedFields={async (fields) => {
                await updateActiveProfile(fields as Partial<CitizenProfile>);
              }}
              onViewResults={() => {
                setVoiceModalOpen(false);
                setScreen('results');
              }}
              onClose={() => setVoiceModalOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
