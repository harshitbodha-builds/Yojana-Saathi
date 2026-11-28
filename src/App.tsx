import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Briefcase,
  ClipboardList,
  FileCheck2,
  FileText,
  Home,
  LifeBuoy,
  MapPin,
  Mic,
  Settings,
  Shield,
  Users,
  Volume2,
  VolumeX,
  X,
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
import { OfflineBanner, useOnlineStatus } from './ui/components/OfflineBanner';
import { SplashLoader } from './ui/components/SplashLoader';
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
  const [helpSheetOpen, setHelpSheetOpen] = useState(false);
  const [pendingDeepLinkSchemeId, setPendingDeepLinkSchemeId] = useState<string | null>(null);
  const isOnline = useOnlineStatus();
  const shouldReduceMotion = useReducedMotion();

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
      <SplashLoader
        title={t.app.name}
        subtitle={t.home.editorialBilingualSub}
      />
    );
  }

  const showChrome = screen !== 'language' && screen !== 'consent';

  const showCasesNav = activeProfileCases.length > 0 || settings.helper_mode;

  const desktopNavItems: Array<{ id: ConversationScreen; label: string }> = [
    { id: 'home', label: t.nav.home },
    { id: 'results', label: t.nav.schemesShort },
    { id: 'doc_gap', label: t.nav.documents },
    { id: 'where_to_go', label: t.nav.offices },
    ...(showCasesNav ? [{ id: 'cases' as ConversationScreen, label: t.nav.cases }] : []),
  ];

  const isSchemesActive =
    screen === 'results' ||
    screen === 'state_select' ||
    screen === 'group_router' ||
    screen === 'interview' ||
    screen === 'confirm_back';

  const isHelpRouteActive =
    helpSheetOpen ||
    screen === 'where_to_go' ||
    screen === 'cases' ||
    screen === 'family' ||
    screen === 'helper' ||
    screen === 'settings' ||
    screen === 'admin';

  const topLangOptions: Array<{ code: 'en' | 'bn' | 'as'; label: string }> = [
    { code: 'en', label: 'EN' },
    { code: 'bn', label: 'বাংলা' },
    { code: 'as', label: 'অসমীয়া' },
  ];

  return (
    <div className="ys-paper-bg min-h-screen text-[var(--ys-ink)] flex flex-col pb-20 md:pb-0">
      <a href="#main-content" className="ys-skip-link">
        Skip to main content
      </a>
      {/* Top App Bar: Logo left, EN/বাংলা/অসমীয়া switcher center-right, Works offline pill */}
      {showChrome && (
        <header className="no-print sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface-1)]">
          <div className="mx-auto flex h-[54px] md:h-[60px] max-w-6xl items-center justify-between gap-1.5 md:gap-6 px-2.5 sm:px-4">
            {/* Left: Single-stroke craft emblem + Fraunces wordmark */}
            <button
              type="button"
              onClick={() => {
                setHelpSheetOpen(false);
                setScreen('home');
              }}
              className="flex items-center gap-1.5 sm:gap-2 text-left min-w-0 min-h-[44px] py-1 cursor-pointer"
            >
              <svg
                viewBox="0 0 28 28"
                fill="none"
                aria-hidden="true"
                className="h-6 w-6 shrink-0 text-[var(--ys-green-ink)]"
              >
                <rect
                  x="2.5"
                  y="2.5"
                  width="23"
                  height="23"
                  rx="7"
                  stroke="currentColor"
                  strokeWidth="1.75"
                />
                <path
                  d="M8.5 16.5C8.5 12 11.5 9 16.5 8.5C16.5 13.5 13.5 16.5 8.5 16.5Z"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="19" cy="19" r="2.2" fill="var(--ghost)" />
              </svg>
              <span className="font-serif text-[13px] sm:text-lg font-semibold tracking-tight text-[var(--text)] truncate max-w-[92px] min-[400px]:max-w-[135px] sm:max-w-none">
                {t.app.name}
              </span>
            </button>

            {/* Desktop Navigation Links */}
            <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-5 text-sm font-medium text-[var(--ys-muted)]">
              {desktopNavItems.map((item) => {
                const active =
                  item.id === 'results' ? isSchemesActive : screen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setScreen(item.id)}
                    className={`whitespace-nowrap shrink-0 py-1.5 transition-colors hover:text-[var(--ys-ink)] cursor-pointer ${
                      active
                        ? 'text-[var(--ghost)] font-semibold underline decoration-[var(--ghost)] decoration-2 underline-offset-8'
                        : ''
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Center-Right: Language Switcher + Works Offline Pill + Desktop utilities */}
            <div className="flex items-center gap-1 sm:gap-2.5 shrink-0">
              <div
                role="group"
                aria-label="Language switcher"
                className="inline-flex items-center rounded-[12px] border border-[var(--border)] bg-[var(--surface-2)] p-0.5"
              >
                {topLangOptions.map((opt) => {
                  const isCurrent = settings.language === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => updateSettingsState({ language: opt.code })}
                      aria-pressed={isCurrent}
                      className={`min-h-[32px] sm:min-h-[36px] rounded-[9px] px-1.5 sm:px-2.5 py-1 text-[11px] sm:text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer ${
                        isCurrent
                          ? 'bg-[var(--ghost-dim)] text-[var(--ghost)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-1)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Works offline status pill (ghost green online, warning offline) */}
              <span
                role="status"
                aria-live="polite"
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 sm:px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                  isOnline
                    ? 'border-[var(--ghost-border)] bg-[var(--ghost-dim)] text-[var(--ghost)]'
                    : 'border-[var(--warning-border)] bg-[var(--warning-dim)] text-[var(--warning)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full shrink-0 ${
                    isOnline ? 'bg-[var(--ghost)]' : 'bg-[var(--warning)]'
                  }`}
                />
                <span className="hidden min-[400px]:inline">
                  {isOnline ? t.app.worksOffline : t.app.offlineNow}
                </span>
                <span className="min-[400px]:hidden">
                  {isOnline
                    ? settings.language === 'bn' || settings.language === 'as'
                      ? 'অফলাইন'
                      : 'Offline'
                    : t.app.offlineNow}
                </span>
              </span>

              {/* Desktop / Tablet Secondary Actions */}
              <div className="hidden md:flex items-center gap-1.5">
                {settings.helper_mode && (
                  <button
                    type="button"
                    onClick={() => setScreen('family')}
                    aria-label={t.nav.family}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      screen === 'family'
                        ? 'bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                        : 'text-[var(--ys-ink)] hover:bg-[var(--ys-well)]'
                    }`}
                  >
                    <Users className="h-4 w-4 stroke-[1.75]" />
                    <span className="hidden xl:inline">{t.nav.family}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setVoiceModalOpen(true)}
                  aria-label={t.voice.askBtn}
                  className={`inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-[12px] border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                    voiceModalOpen
                      ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)]'
                      : 'border-[var(--ghost-border)] bg-[var(--ghost-dim)] text-[var(--ghost)] hover:opacity-90'
                  }`}
                >
                  <Mic className="h-4 w-4 stroke-[1.75]" />
                  <span className="hidden xl:inline">{t.voice.askBtn}</span>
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
                  className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-[12px] border px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                    settings.speech_enabled
                      ? playback.speaking
                        ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)]'
                        : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--ghost)] hover:border-[var(--ghost-border)]'
                      : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
                  }`}
                >
                  {settings.speech_enabled ? (
                    <Volume2 className="h-4 w-4 stroke-[1.75]" />
                  ) : (
                    <VolumeX className="h-4 w-4 stroke-[1.75]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('settings')}
                  aria-label={t.nav.settings}
                  className={`inline-flex min-h-[38px] min-w-[38px] items-center justify-center gap-1.5 rounded-[12px] px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                    screen === 'settings'
                      ? 'bg-[var(--ghost)] text-[var(--on-ghost)]'
                      : 'border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] hover:border-[var(--ghost-border)]'
                  }`}
                >
                  <Settings className="h-4 w-4 stroke-[1.75]" />
                </button>
              </div>
            </div>
          </div>
        </header>
      )}

      <OfflineBanner lang={settings.language} />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <motion.div
          key={screen}
          initial={shouldReduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: shouldReduceMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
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
            onOpenScheme={(schemeId) => {
              setPendingDeepLinkSchemeId(schemeId);
              setScreen('results');
            }}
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
            onApplyMultiFields={async (fields) => {
              await updateActiveProfile(fields as Partial<CitizenProfile>);
            }}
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
            onUpdateProfileFields={async (fields) => {
              await updateActiveProfile(fields as Partial<CitizenProfile>);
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
            onUpdateProfileFields={async (fields) => {
              await updateActiveProfile(fields as Partial<CitizenProfile>);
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
            onToggleDocument={handleToggleDocument}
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
            packSummary={`${schemes.filter((s) => s.status === 'active' || s.status === 'unverified').length} active (Central ${schemes.filter((s) => s.level === 'central' && (s.status === 'active' || s.status === 'unverified')).length} · WB ${schemes.filter((s) => s.state === 'WB' && (s.status === 'active' || s.status === 'unverified')).length} · Assam ${schemes.filter((s) => s.state === 'AS' && (s.status === 'active' || s.status === 'unverified')).length})`}
            onUpdateSettings={updateSettingsState}
            onRefreshPacks={async () => {
              const res = await loadAllPacksWithOfflineCache(true, true);
              setSchemes(res.schemes);
              setPackSource(res.source);
            }}
            onClearSession={resetSessionData}
            onDeleteAllData={handleDeleteAllData}
          />
        )}
        </motion.div>
      </main>

      {/* Quiet civic disclaimer footer with thin Assamese gamosa border strip */}
      {showChrome && (
        <footer className="no-print bg-[var(--surface-1)] border-t border-[var(--border)]">
          <div className="ys-gamosa-strip" aria-hidden="true" />
          <div className="mx-auto flex flex-col sm:flex-row max-w-6xl sm:items-center justify-between gap-3 px-4 py-4 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-start sm:items-center gap-2">
              <Shield className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-[var(--ghost)] stroke-[1.75]" />
              <span>{t.app.disclaimer}</span>
            </span>
            <div className="flex items-center gap-4">
              {settings.helper_mode && (
                <button
                  type="button"
                  onClick={() => setScreen('helper')}
                  className="hover:text-[var(--text)] cursor-pointer"
                >
                  {t.nav.helper}
                </button>
              )}
              <button
                type="button"
                onClick={() => setScreen('settings')}
                className="hover:text-[var(--text)] cursor-pointer"
              >
                {t.nav.settings}
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Mobile Help & Support Drawer (keeps all existing routes 1 tap away) */}
      {showChrome && helpSheetOpen && (
        <div
          className="no-print md:hidden fixed inset-0 z-40 flex items-end bg-[var(--backdrop)]"
          onClick={() => setHelpSheetOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.nav.help}
            className="w-full rounded-t-[20px] border-t border-[var(--border)] bg-[var(--surface-2)] px-4 pt-3 pb-20 ys-fade-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[var(--ys-border)]" aria-hidden="true" />
            <div className="flex items-center justify-between pb-3 border-b border-dashed border-[var(--ys-green-ink)]/25">
              <h2 className="font-serif text-lg font-semibold text-[var(--ys-ink)]">
                {t.nav.help}
              </h2>
              <button
                type="button"
                onClick={() => setHelpSheetOpen(false)}
                aria-label={t.settings.cancel}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[12px] text-[var(--ys-muted)] hover:bg-[var(--ys-well)] cursor-pointer"
              >
                <X className="h-5 w-5 stroke-[1.75]" />
              </button>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={() => {
                  setHelpSheetOpen(false);
                  setScreen('where_to_go');
                }}
                className={`flex min-h-[48px] items-center gap-3 rounded-[14px] border px-4 py-2.5 text-left text-sm font-semibold transition cursor-pointer ${
                  screen === 'where_to_go'
                    ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                    : 'border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-ink)]'
                }`}
              >
                <MapPin className="h-5 w-5 shrink-0 stroke-[1.75] text-[var(--ys-green-ink)]" />
                <span>{t.nav.offices}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHelpSheetOpen(false);
                  setVoiceModalOpen(true);
                }}
                className="flex min-h-[48px] items-center gap-3 rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-4 py-2.5 text-left text-sm font-semibold text-[var(--ys-ink)] cursor-pointer"
              >
                <Mic className="h-5 w-5 shrink-0 stroke-[1.75] text-[var(--ys-green-ink)]" />
                <span>{t.voice.askBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setHelpSheetOpen(false);
                  setScreen('cases');
                }}
                className={`flex min-h-[48px] items-center justify-between gap-3 rounded-[14px] border px-4 py-2.5 text-left text-sm font-semibold transition cursor-pointer ${
                  screen === 'cases'
                    ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                    : 'border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-ink)]'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Briefcase className="h-5 w-5 shrink-0 stroke-[1.75] text-[var(--ys-green-ink)]" />
                  <span>{t.nav.cases}</span>
                </span>
                {activeProfileCases.length > 0 && (
                  <span className="tabular-nums text-xs text-[var(--ys-muted)]">
                    {activeProfileCases.length}
                  </span>
                )}
              </button>

              {settings.helper_mode && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setHelpSheetOpen(false);
                      setScreen('family');
                    }}
                    className="flex min-h-[48px] items-center gap-2 rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--ys-ink)] cursor-pointer"
                  >
                    <Users className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--ys-green-ink)]" />
                    <span>{t.nav.family}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setHelpSheetOpen(false);
                      setScreen('helper');
                    }}
                    className="flex min-h-[48px] items-center gap-2 rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3.5 py-2 text-sm font-semibold text-[var(--ys-ink)] cursor-pointer"
                  >
                    <ClipboardList className="h-4 w-4 shrink-0 stroke-[1.75] text-[var(--ys-green-ink)]" />
                    <span>{t.nav.helper}</span>
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setHelpSheetOpen(false);
                  setScreen('settings');
                }}
                className={`flex min-h-[48px] items-center gap-3 rounded-[14px] border px-4 py-2.5 text-left text-sm font-semibold transition cursor-pointer ${
                  screen === 'settings'
                    ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                    : 'border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-ink)]'
                }`}
              >
                <Settings className="h-5 w-5 shrink-0 stroke-[1.75] text-[var(--ys-green-ink)]" />
                <span>{t.nav.settings}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Navigation: Home, Schemes, Documents, Help */}
      {showChrome && (
        <nav
          aria-label="Primary mobile navigation"
          className="no-print md:hidden fixed bottom-0 left-0 right-0 z-50 border-t border-[var(--border)] bg-[var(--surface-1)] pb-safe"
        >
          <div className="grid grid-cols-4 items-center min-h-[60px]">
            <button
              type="button"
              onClick={() => {
                setHelpSheetOpen(false);
                setScreen('home');
              }}
              aria-current={screen === 'home' && !helpSheetOpen ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[52px] py-1 px-0.5 transition cursor-pointer ${
                screen === 'home' && !helpSheetOpen
                  ? 'text-[var(--ghost)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {screen === 'home' && !helpSheetOpen && (
                <span className="absolute top-0 inset-x-4 h-[2.5px] rounded-b bg-[var(--ghost)]" aria-hidden="true" />
              )}
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                  screen === 'home' && !helpSheetOpen ? 'bg-[var(--ghost-dim)]' : ''
                }`}
              >
                <Home className="h-[19px] w-[19px] stroke-[1.85]" />
              </span>
              <span className="mt-0.5 text-[10.5px] sm:text-[11px] font-semibold leading-[1.35] text-center max-w-full">
                {t.nav.home}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHelpSheetOpen(false);
                setScreen('results');
              }}
              aria-current={isSchemesActive && !helpSheetOpen ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[52px] py-1 px-0.5 transition cursor-pointer ${
                isSchemesActive && !helpSheetOpen
                  ? 'text-[var(--ghost)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {isSchemesActive && !helpSheetOpen && (
                <span className="absolute top-0 inset-x-4 h-[2.5px] rounded-b bg-[var(--ghost)]" aria-hidden="true" />
              )}
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                  isSchemesActive && !helpSheetOpen ? 'bg-[var(--ghost-dim)]' : ''
                }`}
              >
                <FileText className="h-[19px] w-[19px] stroke-[1.85]" />
              </span>
              <span className="mt-0.5 text-[10.5px] sm:text-[11px] font-semibold leading-[1.35] text-center max-w-full">
                {t.nav.schemesShort}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHelpSheetOpen(false);
                setScreen('doc_gap');
              }}
              aria-current={screen === 'doc_gap' && !helpSheetOpen ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center min-h-[52px] py-1 px-0.5 transition cursor-pointer ${
                screen === 'doc_gap' && !helpSheetOpen
                  ? 'text-[var(--ghost)]'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              {screen === 'doc_gap' && !helpSheetOpen && (
                <span className="absolute top-0 inset-x-4 h-[2.5px] rounded-b bg-[var(--ghost)]" aria-hidden="true" />
              )}
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                  screen === 'doc_gap' && !helpSheetOpen ? 'bg-[var(--ghost-dim)]' : ''
                }`}
              >
                <FileCheck2 className="h-[19px] w-[19px] stroke-[1.85]" />
              </span>
              <span className="mt-0.5 text-[10.5px] sm:text-[11px] font-semibold leading-[1.35] text-center max-w-full">
                {t.nav.documents}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setHelpSheetOpen((prev) => !prev)}
              aria-expanded={helpSheetOpen}
              className={`relative flex flex-col items-center justify-center min-h-[52px] py-1 px-0.5 transition cursor-pointer ${
                isHelpRouteActive ? 'text-[var(--ghost)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {isHelpRouteActive && (
                <span className="absolute top-0 inset-x-4 h-[2.5px] rounded-b bg-[var(--ghost)]" aria-hidden="true" />
              )}
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                  isHelpRouteActive ? 'bg-[var(--ghost-dim)]' : ''
                }`}
              >
                <LifeBuoy className="h-[19px] w-[19px] stroke-[1.85]" />
              </span>
              <span className="mt-0.5 text-[10.5px] sm:text-[11px] font-semibold leading-[1.35] text-center max-w-full">
                {t.nav.help}
              </span>
            </button>
          </div>
        </nav>
      )}
      {/* Global Built-in Voice Q&A Modal */}
      {voiceModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--backdrop)] p-0 sm:p-4">
          <div className="w-full max-w-2xl rounded-t-[20px] sm:rounded-[20px] border border-[var(--border)] bg-[var(--surface-2)] overflow-hidden">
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
