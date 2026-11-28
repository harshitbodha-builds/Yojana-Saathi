import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { runSchemeTests } from '../../engine/rulesEngine';
import type {
  AppSettings,
  FontScale,
  LanguageCode,
  Scheme,
  SchemeStatus,
} from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { exportAllUserData } from '../../storage/db';

interface AdminScreenProps {
  lang: LanguageCode;
  schemes: Scheme[];
  onSaveScheme: (scheme: Scheme) => void;
}

export const AdminScreen: React.FC<AdminScreenProps> = ({ lang, schemes, onSaveScheme }) => {
  const t = getDict(lang);
  const [selectedId, setSelectedId] = useState(schemes[0]?.id ?? '');
  const selected = schemes.find((s) => s.id === selectedId) ?? schemes[0];

  const [jsonDraft, setJsonDraft] = useState(() => (selected ? JSON.stringify(selected, null, 2) : ''));
  const [testResults, setTestResults] = useState<ReturnType<typeof runSchemeTests>>([]);
  const [statusMessage, setStatusMessage] = useState('');

  const handleSelectScheme = (id: string) => {
    setSelectedId(id);
    const found = schemes.find((s) => s.id === id);
    if (found) {
      setJsonDraft(JSON.stringify(found, null, 2));
      setTestResults([]);
      setStatusMessage('');
    }
  };

  const handleRunTests = () => {
    try {
      const parsed = JSON.parse(jsonDraft) as Scheme;
      const results = runSchemeTests(parsed);
      setTestResults(results);
      setStatusMessage('');
    } catch {
      setStatusMessage('Invalid JSON syntax');
    }
  };

  const bumpVersion = (ver: string) => {
    const parts = ver.split('.');
    const patch = Number(parts[2]?.replace(/\D/g, '') || 0) + 1;
    return `${parts[0] || '0'}.${parts[1] || '1'}.${patch}`;
  };

  const handleSave = (verifyNow = false) => {
    try {
      const parsed = JSON.parse(jsonDraft) as Scheme;
      const results = runSchemeTests(parsed);
      setTestResults(results);
      if (results.some((r) => !r.passed)) {
        setStatusMessage('Fix failing scheme tests before publishing.');
        return;
      }
      const next: Scheme = {
        ...parsed,
        version: bumpVersion(parsed.version || '0.1.0'),
        status: verifyNow ? ('active' as SchemeStatus) : parsed.status,
        last_verified: verifyNow ? new Date().toISOString().slice(0, 10) : parsed.last_verified,
      };
      onSaveScheme(next);
      setJsonDraft(JSON.stringify(next, null, 2));
      setStatusMessage(`Saved v${next.version} (${next.status})`);
    } catch {
      setStatusMessage('Invalid JSON syntax');
    }
  };

  const passedCount = testResults.filter((r) => r.passed).length;
  const failedCount = testResults.filter((r) => !r.passed).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance">{t.admin.title}</h1>
        <p className="mt-1 text-sm text-stone-600">{t.admin.subtitle}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-4 rounded-2xl border border-[#E3DDD1] bg-white divide-y divide-[#EAE4D9] max-h-[540px] overflow-y-auto">
          {schemes.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSelectScheme(s.id)}
              className={`w-full px-4 py-3 text-left transition ${
                s.id === selected?.id ? 'bg-[#EAF3EF] text-[#0A3528]' : 'hover:bg-[#FAF8F4]'
              }`}
            >
              <div className="text-xs text-stone-500">
                {s.level === 'central' ? 'Central' : s.state} · {s.status} · v{s.version}
              </div>
              <div className="text-sm font-bold text-stone-900">{pickLocalized(s.name, lang)}</div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-stone-500">
              {t.admin.statusLabel}: <strong>{selected?.status}</strong> · {t.admin.versionLabel}: <strong>{selected?.version}</strong>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRunTests}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#D8D1C4] bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
              >
                <Play className="h-3.5 w-3.5 text-[#0F4C3A]" />
                <span>{t.admin.runTests}</span>
              </button>
              <button
                type="button"
                onClick={() => handleSave(false)}
                className="min-h-[40px] rounded-xl bg-stone-900 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-stone-800"
              >
                {t.admin.saveScheme}
              </button>
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0F4C3A] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#0A382A]"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{t.admin.markVerified}</span>
              </button>
            </div>
          </div>

          {statusMessage && (
            <div className="rounded-xl border border-[#C5DDD3] bg-[#EAF3EF] px-4 py-2 text-xs font-semibold text-[#0A3528]">
              {statusMessage}
            </div>
          )}

          {testResults.length > 0 && (
            <div className="rounded-2xl border border-[#E3DDD1] bg-[#F8F6F2] p-3 text-xs space-y-1.5">
              <div className="font-bold text-stone-900 tabular-nums">
                {passedCount} {t.admin.testsPassed} · {failedCount} {t.admin.testsFailed}
              </div>
              {testResults.map((r) => (
                <div key={r.index} className="flex items-center gap-2">
                  {r.passed ? (
                    <CheckCircle2 className="h-4 w-4 text-[#0F4C3A]" />
                  ) : (
                    <XCircle className="h-4 w-4 text-[#9F1239]" />
                  )}
                  <span>
                    Test #{r.index + 1}: expected <strong>{r.expected}</strong>, got <strong>{r.actual}</strong>
                  </span>
                </div>
              ))}
            </div>
          )}

          <textarea
            value={jsonDraft}
            onChange={(e) => setJsonDraft(e.target.value)}
            rows={18}
            spellCheck={false}
            className="w-full rounded-2xl border border-[#D8D1C4] bg-[#F8F6F2] p-4 font-mono text-xs text-stone-900 focus:border-[#0F4C3A] focus:bg-white focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};

interface SettingsScreenProps {
  settings: AppSettings;
  packSource: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRefreshPacks: () => Promise<void>;
  onClearSession: () => Promise<void>;
  onDeleteAllData: () => Promise<void>;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  packSource,
  onUpdateSettings,
  onRefreshPacks,
  onClearSession,
  onDeleteAllData,
}) => {
  const t = getDict(settings.language);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [clearedNote, setClearedNote] = useState(false);

  const handleExport = async () => {
    const json = await exportAllUserData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yojana-saathi-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance">{t.settings.title}</h1>
        <p className="mt-1 text-xs font-medium text-[#0F4C3A]">{t.settings.privacyNote}</p>
      </div>

      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm space-y-6">
        {/* Language */}
        <div className="space-y-2">
          <label className="block text-sm font-bold text-stone-900">{t.settings.languageLabel}</label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {(['bn', 'as', 'hi', 'ne', 'en'] as LanguageCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onUpdateSettings({ language: code })}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                  settings.language === code
                    ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white'
                    : 'border-[#D8D1C4] bg-white text-stone-800 hover:bg-[#FAF8F4]'
                }`}
              >
                {code === 'bn'
                  ? 'বাংলা'
                  : code === 'as'
                  ? 'অসমীয়া'
                  : code === 'hi'
                  ? 'हिन्दी'
                  : code === 'ne'
                  ? 'नेपाली'
                  : 'English'}
              </button>
            ))}
          </div>
        </div>

        {/* Font Scale */}
        <div className="space-y-2">
          <label className="block text-sm font-bold text-stone-900">{t.settings.fontScaleLabel}</label>
          <div className="grid grid-cols-3 gap-2">
            {(['normal', 'large', 'xl'] as FontScale[]).map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => onUpdateSettings({ font_scale: scale })}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                  settings.font_scale === scale
                    ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white'
                    : 'border-[#D8D1C4] bg-white text-stone-800 hover:bg-[#FAF8F4]'
                }`}
              >
                {t.settings.fontScales[scale]}
              </button>
            ))}
          </div>
        </div>

        {/* Toggles */}
        <div className="divide-y divide-[#EAE4D9]">
          <label className="flex min-h-[52px] items-center justify-between gap-4 py-3 cursor-pointer">
            <span className="text-sm font-semibold text-stone-800">{t.settings.speechEnabledLabel}</span>
            <input
              type="checkbox"
              checked={settings.speech_enabled}
              onChange={(e) => onUpdateSettings({ speech_enabled: e.target.checked })}
              className="h-5 w-5 rounded border-[#D8D1C4] text-[#0F4C3A] accent-[#0F4C3A]"
            />
          </label>
          <label
            className={`flex min-h-[52px] items-center justify-between gap-4 py-3 ${
              settings.speech_enabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
            }`}
          >
            <span className="text-sm font-semibold text-stone-800">{t.settings.slowSpeechLabel}</span>
            <input
              type="checkbox"
              disabled={!settings.speech_enabled}
              checked={settings.slow_speech}
              onChange={(e) => onUpdateSettings({ slow_speech: e.target.checked })}
              className="h-5 w-5 rounded border-[#D8D1C4] text-[#0F4C3A] accent-[#0F4C3A]"
            />
          </label>
          <label
            className={`flex min-h-[52px] items-center justify-between gap-4 py-3 ${
              settings.speech_enabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
            }`}
          >
            <span className="text-sm font-semibold text-stone-800">{t.settings.autoReadLabel}</span>
            <input
              type="checkbox"
              disabled={!settings.speech_enabled}
              checked={Boolean(settings.auto_read_questions)}
              onChange={(e) => onUpdateSettings({ auto_read_questions: e.target.checked })}
              className="h-5 w-5 rounded border-[#D8D1C4] text-[#0F4C3A] accent-[#0F4C3A]"
            />
          </label>
          <label className="flex min-h-[52px] items-center justify-between gap-4 py-3 cursor-pointer">
            <span className="text-sm font-semibold text-stone-800">{t.settings.lowBandwidthLabel}</span>
            <input
              type="checkbox"
              checked={settings.low_bandwidth}
              onChange={(e) => onUpdateSettings({ low_bandwidth: e.target.checked })}
              className="h-5 w-5 rounded border-[#D8D1C4] text-[#0F4C3A] accent-[#0F4C3A]"
            />
          </label>
        </div>

        {/* Clear current answers */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <button
            type="button"
            onClick={async () => {
              await onClearSession();
              setClearedNote(true);
            }}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-sm font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
          >
            <Trash2 className="h-4 w-4 text-stone-600" />
            <span>{t.settings.clearSession}</span>
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#C8848E] bg-[#FDF2F4] px-4 py-2 text-sm font-bold text-[#881337] transition hover:bg-[#FCE7EB]"
          >
            <Trash2 className="h-4 w-4" />
            <span>{t.settings.deleteAll}</span>
          </button>
        </div>

        {clearedNote && (
          <p className="text-xs font-semibold text-[#0F4C3A]">{t.settings.clearSession} ✓</p>
        )}

        {/* Helper & Advanced Options tucked neatly away */}
        <details className="rounded-2xl border border-[#E3DDD1] bg-[#F8F6F2] p-4">
          <summary className="cursor-pointer text-xs font-semibold text-stone-700">
            {t.settings.advancedTools}
          </summary>
          <div className="mt-4 space-y-4">
            <label className="flex min-h-[44px] items-center justify-between gap-4 cursor-pointer">
              <span className="text-sm font-semibold text-stone-800">{t.settings.helperModeLabel}</span>
              <input
                type="checkbox"
                checked={settings.helper_mode}
                onChange={(e) => onUpdateSettings({ helper_mode: e.target.checked })}
                className="h-5 w-5 rounded border-[#D8D1C4] text-[#0F4C3A] accent-[#0F4C3A]"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E3DDD1] bg-white p-3">
              <div className="text-xs text-stone-600">
                <div className="font-bold text-stone-900">{t.settings.packStatus}</div>
                <div>Source: {packSource}</div>
              </div>
              <button
                type="button"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  await onRefreshPacks();
                  setRefreshing(false);
                }}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{t.settings.refreshPacks}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleExport}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
            >
              <Download className="h-4 w-4" />
              <span>{t.settings.exportData}</span>
            </button>
          </div>
        </details>
      </div>

      {/* Delete confirmation modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/45 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-xl space-y-4">
            <h2 className="text-lg font-bold text-stone-900">{t.settings.deleteConfirmTitle}</h2>
            <p className="text-sm text-stone-600">{t.settings.deleteConfirmBody}</p>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-sm font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
              >
                {t.settings.cancel}
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteAllData();
                  setConfirmDelete(false);
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-[#9F1239] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#881337]"
              >
                {t.settings.confirmDeleteBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
