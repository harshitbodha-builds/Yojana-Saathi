import React, { useState } from 'react';
import { Bell, CheckCircle2, HelpCircle, Trash2 } from 'lucide-react';
import type {
  CaseRecord,
  CaseStage,
  LanguageCode,
  ReminderRecord,
  Scheme,
} from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { REJECTION_GUIDES } from '../../packs/loader';
import { EmptyState } from '../components/EmptyState';
import { SectionHeader } from '../components/SectionHeader';

interface CasesScreenProps {
  lang: LanguageCode;
  cases: CaseRecord[];
  reminders: ReminderRecord[];
  schemes: Scheme[];
  onUpdateCase: (updated: CaseRecord) => void;
  onDeleteCase: (id: string) => void;
  onAddReminder: (rem: ReminderRecord) => void;
  onToggleReminder: (rem: ReminderRecord) => void;
}

const STAGES: CaseStage[] = ['docs_ready', 'applied', 'app_no_saved', 'follow_up', 'outcome'];

export const CasesScreen: React.FC<CasesScreenProps> = ({
  lang,
  cases,
  reminders,
  schemes,
  onUpdateCase,
  onDeleteCase,
  onAddReminder,
  onToggleReminder,
}) => {
  const t = getDict(lang);
  const [selectedRejectionId, setSelectedRejectionId] = useState('');
  const [remFeedback, setRemFeedback] = useState('');

  const selectedRejection = REJECTION_GUIDES.find((r) => r.id === selectedRejectionId);

  const handleScheduleReminder = async (c: CaseRecord, schemeName: string) => {
    const fireAt = c.next_followup || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const rem: ReminderRecord = {
      id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      case_id: c.id,
      profile_id: c.profile_id,
      scheme_id: c.scheme_id,
      title: `${schemeName} (${fireAt})`,
      fire_at: fireAt,
      completed: false,
    };
    onAddReminder(rem);
    setRemFeedback(t.cases.reminderSet);

    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'default') {
          await Notification.requestPermission();
        }
        if (Notification.permission === 'granted') {
          new Notification(t.app.name, { body: rem.title });
        }
      } catch {
        // Ignore notification permission errors
      }
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
      <SectionHeader as="h1" title={t.cases.title} subtitle={t.cases.subtitle} />

      {remFeedback && (
        <div
          role="status"
          className="rounded-[14px] border border-[var(--ys-sage-border)] bg-[var(--ys-sage)] px-4 py-2.5 text-sm font-medium text-[var(--ys-green-ink)]"
        >
          {remFeedback}
        </div>
      )}

      {cases.length === 0 ? (
        <EmptyState
          illustration="folder"
          title={t.cases.title}
          description={t.cases.empty}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cases.map((c) => {
            const scheme = schemes.find((s) => s.id === c.scheme_id);
            const schemeName = scheme ? pickLocalized(scheme.name, lang) : c.scheme_id;
            return (
              <div
                key={c.id}
                className="rounded-[18px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-flat)] space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs text-[var(--ys-muted)] tabular-nums">
                      v{c.scheme_version}
                    </div>
                    <h2 className="font-serif text-lg font-semibold text-[var(--ys-ink)] leading-snug">
                      {schemeName}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteCase(c.id)}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[12px] text-[var(--ys-muted)] transition hover:bg-[var(--ys-vermilion-soft)] hover:text-[var(--ys-vermilion-ink)] cursor-pointer shrink-0"
                    aria-label="Delete case"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {/* Stage buttons */}
                <div className="flex flex-wrap gap-1.5">
                  {STAGES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        onUpdateCase({
                          ...c,
                          stage: st,
                          updated_at: new Date().toISOString(),
                        })
                      }
                      className={`min-h-[38px] rounded-[12px] px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        c.stage === st
                          ? 'bg-[var(--ghost)] text-[var(--on-ghost)]'
                          : 'bg-[var(--surface-2)] text-[var(--text)] hover:bg-[var(--ghost-dim)]'
                      }`}
                    >
                      {t.cases.stages[st]}
                    </button>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-[var(--ys-muted)] mb-1">
                      {t.cases.appNoLabel}
                    </label>
                    <input
                      type="text"
                      value={c.app_no}
                      onChange={(e) =>
                        onUpdateCase({
                          ...c,
                          app_no: e.target.value,
                          updated_at: new Date().toISOString(),
                        })
                      }
                      placeholder="e.g. WB-2026-00412"
                      className="min-h-[44px] w-full rounded-[12px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-sm font-mono text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--ys-muted)] mb-1">
                      {t.cases.followupLabel}
                    </label>
                    <input
                      type="date"
                      value={c.next_followup ?? ''}
                      onChange={(e) =>
                        onUpdateCase({
                          ...c,
                          next_followup: e.target.value,
                          updated_at: new Date().toISOString(),
                        })
                      }
                      className="min-h-[44px] w-full rounded-[12px] border border-[var(--border)] bg-[var(--surface-2)] px-3 py-1.5 text-sm text-[var(--text)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleScheduleReminder(c, schemeName)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-paper)] px-4 py-2 text-xs font-semibold text-[var(--ys-ink)] transition hover:bg-[var(--ys-well)] cursor-pointer"
                >
                  <Bell className="h-4 w-4 text-[var(--ys-green-ink)]" />
                  <span>{t.cases.addReminder}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Local Reminders List */}
      {reminders.length > 0 && (
        <section className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-6 shadow-[var(--ys-shadow-flat)] space-y-3">
          <h2 className="font-serif text-lg font-semibold text-[var(--ys-ink)] flex items-center gap-2">
            <Bell className="h-5 w-5 text-[var(--ys-green-ink)]" />
            <span>Follow-up Reminders ({reminders.length})</span>
          </h2>
          <div className="divide-y divide-[var(--ys-border)]">
            {reminders.map((rem) => (
              <button
                key={rem.id}
                type="button"
                onClick={() => onToggleReminder({ ...rem, completed: !rem.completed })}
                className="flex min-h-[48px] w-full items-center justify-between gap-4 py-2 text-left cursor-pointer"
              >
                <span
                  className={`text-sm ${
                    rem.completed
                      ? 'line-through text-[var(--ys-muted)]'
                      : 'text-[var(--ys-ink)] font-medium'
                  }`}
                >
                  {rem.title}
                </span>
                <CheckCircle2
                  className={`h-5 w-5 shrink-0 ${
                    rem.completed ? 'text-[var(--ghost)]' : 'text-[var(--text-muted)]'
                  }`}
                />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Rejection Helper */}
      <section className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-6 shadow-[var(--ys-shadow-flat)] space-y-4">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-[var(--ys-marigold)]" aria-hidden="true" />
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-[var(--ys-ink)]">
            {t.cases.rejectionTitle}
          </h2>
        </div>

        <select
          value={selectedRejectionId}
          onChange={(e) => setSelectedRejectionId(e.target.value)}
          className="min-h-[48px] w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm text-[var(--text)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
        >
          <option value="">{t.cases.rejectionPlaceholder}</option>
          {REJECTION_GUIDES.map((g) => (
            <option key={g.id} value={g.id}>
              {pickLocalized(g.reason, lang)}
            </option>
          ))}
        </select>

        {selectedRejection && (
          <div className="rounded-[16px] border border-[var(--ys-sage-border)] bg-[var(--ys-sage)] p-4 text-sm text-[var(--ys-green-ink)] leading-relaxed">
            {pickLocalized(selectedRejection.fix_steps, lang)}
          </div>
        )}
      </section>
    </div>
  );
};
