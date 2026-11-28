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
import { Button } from '../components/Button';
import { SectionHeader } from '../components/SectionHeader';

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
      <SectionHeader as="h1" title={t.admin.title} subtitle={t.admin.subtitle} />

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        <div className="lg:col-span-4 rounded-[18px] border border-[var(--ys-border)] bg-[var(--ys-surface)] divide-y divide-[var(--ys-border)] max-h-[540px] overflow-y-auto">
          {schemes.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => handleSelectScheme(s.id)}
              className={`w-full px-4 py-3 text-left transition cursor-pointer ${
                s.id === selected?.id
                  ? 'bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                  : 'hover:bg-[var(--ys-well)]'
              }`}
            >
              <div className="text-xs text-[var(--ys-muted)] tabular-nums">
                {s.level === 'central' ? 'Central' : s.state} · {s.status} · v{s.version}
              </div>
              <div className="text-sm font-semibold text-[var(--ys-ink)]">
                {pickLocalized(s.name, lang)}
              </div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-6 shadow-[var(--ys-shadow-flat)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--ys-muted)]">
              {t.admin.statusLabel}: <strong className="text-[var(--ys-ink)]">{selected?.status}</strong> ·{' '}
              {t.admin.versionLabel}: <strong className="text-[var(--ys-ink)]">{selected?.version}</strong>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={handleRunTests}
                leftIcon={<Play className="h-3.5 w-3.5" />}
              >
                {t.admin.runTests}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => handleSave(false)}>
                {t.admin.saveScheme}
              </Button>
              <Button
                variant="green"
                size="sm"
                onClick={() => handleSave(true)}
                leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
              >
                {t.admin.markVerified}
              </Button>
            </div>
          </div>

          {statusMessage && (
            <div
              className={`rounded-[14px] border px-4 py-2 text-xs font-semibold ${
                statusMessage.startsWith('Invalid') || statusMessage.startsWith('Fix')
                  ? 'border-[var(--danger-border)] bg-[var(--danger-dim)] text-[var(--danger)]'
                  : 'border-[var(--ghost-border)] bg-[var(--ghost-dim)] text-[var(--ghost)]'
              }`}
            >
              {statusMessage}
            </div>
          )}

          {testResults.length > 0 && (
            <div className="rounded-[16px] border border-[var(--ys-border)] bg-[var(--ys-paper)] p-3 text-xs space-y-1.5">
              <div className="font-bold text-[var(--ys-ink)] tabular-nums">
                {passedCount} {t.admin.testsPassed} · {failedCount} {t.admin.testsFailed}
              </div>
              {testResults.map((r) => (
                <div key={r.index} className="flex items-center gap-2 text-[var(--ys-ink)]">
                  {r.passed ? (
                    <CheckCircle2 className="h-4 w-4 text-[var(--ys-green-ink)]" />
                  ) : (
                    <XCircle className="h-4 w-4 text-[var(--ys-vermilion-ink)]" />
                  )}
                  <span>
                    Test #{r.index + 1}: expected <strong>{r.expected}</strong>, got{' '}
                    <strong>{r.actual}</strong>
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
            className="w-full rounded-[16px] border border-[var(--border)] bg-[var(--surface-2)] p-4 font-mono text-xs text-[var(--text)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};

interface SettingsScreenProps {
  settings: AppSettings;
  packSource: string;
  packSummary?: string;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRefreshPacks: () => Promise<void>;
  onClearSession: () => Promise<void>;
  onDeleteAllData: () => Promise<void>;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  packSource,
  packSummary,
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
      <SectionHeader as="h1" title={t.settings.title} subtitle={t.settings.privacyNote} />

      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-6 shadow-[var(--ys-shadow-flat)] space-y-6">
        {/* Language */}
        <div className="space-y-2">
          <label className="block text-sm font-semibold text-[var(--ys-ink)]">
            {t.settings.languageLabel}
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {(['bn', 'as', 'hi', 'ne', 'en'] as LanguageCode[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onUpdateSettings({ language: code })}
                className={`min-h-[44px] rounded-[12px] border px-3 py-2 text-sm font-semibold transition cursor-pointer ${
                  settings.language === code
                    ? 'border-[var(--ghost)] bg-[var(--ghost-dim)] text-[var(--ghost)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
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
          <label className="block text-sm font-semibold text-[var(--ys-ink)]">
            {t.settings.fontScaleLabel}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['normal', 'large', 'xl'] as FontScale[]).map((scale) => (
              <button
                key={scale}
                type="button"
                onClick={() => onUpdateSettings({ font_scale: scale })}
                className={`min-h-[44px] rounded-[12px] border px-3 py-2 text-sm font-semibold transition cursor-pointer ${
                  settings.font_scale === scale
                    ? 'border-[var(--ghost)] bg-[var(--ghost-dim)] text-[var(--ghost)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {t.settings.fontScales[scale]}
              </button>
            ))}
          </div>
        </div>

        {/* Toggles */}
        <div className="divide-y divide-[var(--ys-border)]">
          <label className="flex min-h-[52px] items-center justify-between gap-4 py-3 cursor-pointer">
            <span className="text-sm font-semibold text-[var(--ys-ink)]">
              {t.settings.speechEnabledLabel}
            </span>
            <input
              type="checkbox"
              checked={settings.speech_enabled}
              onChange={(e) => onUpdateSettings({ speech_enabled: e.target.checked })}
              className="h-5 w-5 rounded border-[var(--ys-border)] text-[var(--ys-green)] accent-[var(--ys-green)]"
            />
          </label>
          <label
            className={`flex min-h-[52px] items-center justify-between gap-4 py-3 ${
              settings.speech_enabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
            }`}
          >
            <span className="text-sm font-semibold text-[var(--ys-ink)]">
              {t.settings.slowSpeechLabel}
            </span>
            <input
              type="checkbox"
              disabled={!settings.speech_enabled}
              checked={settings.slow_speech}
              onChange={(e) => onUpdateSettings({ slow_speech: e.target.checked })}
              className="h-5 w-5 rounded border-[var(--ys-border)] text-[var(--ys-green)] accent-[var(--ys-green)]"
            />
          </label>
          <label
            className={`flex min-h-[52px] items-center justify-between gap-4 py-3 ${
              settings.speech_enabled ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
            }`}
          >
            <span className="text-sm font-semibold text-[var(--ys-ink)]">
              {t.settings.autoReadLabel}
            </span>
            <input
              type="checkbox"
              disabled={!settings.speech_enabled}
              checked={Boolean(settings.auto_read_questions)}
              onChange={(e) => onUpdateSettings({ auto_read_questions: e.target.checked })}
              className="h-5 w-5 rounded border-[var(--ys-border)] text-[var(--ys-green)] accent-[var(--ys-green)]"
            />
          </label>
          <label className="flex min-h-[52px] items-center justify-between gap-4 py-3 cursor-pointer">
            <span className="text-sm font-semibold text-[var(--ys-ink)]">
              {t.settings.lowBandwidthLabel}
            </span>
            <input
              type="checkbox"
              checked={settings.low_bandwidth}
              onChange={(e) => onUpdateSettings({ low_bandwidth: e.target.checked })}
              className="h-5 w-5 rounded border-[var(--ys-border)] text-[var(--ys-green)] accent-[var(--ys-green)]"
            />
          </label>
        </div>

        {/* Clear current answers */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Button
            variant="secondary"
            size="md"
            className="flex-1"
            onClick={async () => {
              await onClearSession();
              setClearedNote(true);
            }}
            leftIcon={<Trash2 className="h-4 w-4" />}
          >
            {t.settings.clearSession}
          </Button>
          <Button
            variant="danger"
            size="md"
            className="flex-1"
            onClick={() => setConfirmDelete(true)}
            leftIcon={<Trash2 className="h-4 w-4" />}
          >
            {t.settings.deleteAll}
          </Button>
        </div>

        {clearedNote && (
          <p className="text-xs font-semibold text-[var(--ys-green-ink)]">
            {t.settings.clearSession} ✓
          </p>
        )}

        {/* Helper & Advanced Options tucked neatly away */}
        <details className="rounded-[16px] border border-[var(--ys-border)] bg-[var(--ys-paper)] p-4">
          <summary className="cursor-pointer text-xs font-semibold text-[var(--ys-ink)]">
            {t.settings.advancedTools}
          </summary>
          <div className="mt-4 space-y-4">
            <label className="flex min-h-[44px] items-center justify-between gap-4 cursor-pointer">
              <span className="text-sm font-semibold text-[var(--ys-ink)]">
                {t.settings.helperModeLabel}
              </span>
              <input
                type="checkbox"
                checked={settings.helper_mode}
                onChange={(e) => onUpdateSettings({ helper_mode: e.target.checked })}
                className="h-5 w-5 rounded border-[var(--ys-border)] text-[var(--ys-green)] accent-[var(--ys-green)]"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-3">
              <div className="text-xs text-[var(--ys-muted)] space-y-0.5">
                <div className="font-bold text-[var(--ys-ink)]">{t.settings.packStatus}</div>
                <div>
                  Source: <span className="font-semibold text-[var(--ghost)]">{packSource}</span>
                </div>
                {packSummary && (
                  <div className="tabular-nums">{packSummary}</div>
                )}
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={refreshing}
                onClick={async () => {
                  setRefreshing(true);
                  await onRefreshPacks();
                  setRefreshing(false);
                }}
                leftIcon={<RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />}
              >
                {t.settings.refreshPacks}
              </Button>
            </div>

            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={handleExport}
              leftIcon={<Download className="h-4 w-4" />}
            >
              {t.settings.exportData}
            </Button>
          </div>
        </details>
      </div>

      {/* Delete confirmation modal */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--backdrop)] p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.settings.deleteConfirmTitle}
            className="w-full max-w-md rounded-[20px] border border-[var(--border)] bg-[var(--surface-2)] p-6 space-y-4"
          >
            <h2 className="font-serif text-lg font-semibold text-[var(--text)]">
              {t.settings.deleteConfirmTitle}
            </h2>
            <p className="text-sm text-[var(--text-muted)]">{t.settings.deleteConfirmBody}</p>
            <div className="flex gap-3">
              <Button
                variant="secondary"
                size="md"
                className="flex-1"
                onClick={() => setConfirmDelete(false)}
              >
                {t.settings.cancel}
              </Button>
              <button
                type="button"
                onClick={async () => {
                  await onDeleteAllData();
                  setConfirmDelete(false);
                }}
                className="min-h-[48px] flex-1 rounded-[14px] bg-[var(--danger)] px-4 py-2 text-sm font-bold text-[var(--on-danger)] transition hover:opacity-90 cursor-pointer"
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
