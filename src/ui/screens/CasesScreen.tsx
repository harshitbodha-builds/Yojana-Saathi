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
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance">{t.cases.title}</h1>
        <p className="mt-1 text-sm text-stone-600">{t.cases.subtitle}</p>
      </div>

      {remFeedback && (
        <div className="rounded-xl border border-[#C5DDD3] bg-[#EAF3EF] px-4 py-2.5 text-sm font-medium text-[#0A3528]">
          {remFeedback}
        </div>
      )}

      {cases.length === 0 ? (
        <div className="rounded-3xl border border-[#E3DDD1] bg-white p-8 text-center text-sm text-stone-600">
          {t.cases.empty}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {cases.map((c) => {
            const scheme = schemes.find((s) => s.id === c.scheme_id);
            const schemeName = scheme ? pickLocalized(scheme.name, lang) : c.scheme_id;
            return (
              <div
                key={c.id}
                className="rounded-2xl border border-[#E3DDD1] bg-white p-5 shadow-sm space-y-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-stone-500">v{c.scheme_version}</div>
                    <h2 className="text-base font-bold text-stone-900">{schemeName}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteCase(c.id)}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-stone-400 transition hover:bg-[#FDF2F4] hover:text-[#881337]"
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
                      className={`min-h-[36px] rounded-xl px-3 py-1 text-xs font-semibold transition ${
                        c.stage === st
                          ? 'bg-[#0F4C3A] text-white'
                          : 'bg-[#EFECE4] text-stone-700 hover:bg-[#E3DDD1]'
                      }`}
                    >
                      {t.cases.stages[st]}
                    </button>
                  ))}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">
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
                      className="min-h-[40px] w-full rounded-xl border border-[#D8D1C4] bg-[#F8F6F2] px-3 py-1.5 text-sm font-mono focus:border-[#0F4C3A] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-600 mb-1">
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
                      className="min-h-[40px] w-full rounded-xl border border-[#D8D1C4] bg-[#F8F6F2] px-3 py-1.5 text-sm focus:border-[#0F4C3A] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleScheduleReminder(c, schemeName)}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
                >
                  <Bell className="h-4 w-4 text-[#0F4C3A]" />
                  <span>{t.cases.addReminder}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Local Reminders List */}
      {reminders.length > 0 && (
        <section className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <Bell className="h-5 w-5 text-[#0F4C3A]" />
            <span>Follow-up Reminders ({reminders.length})</span>
          </h2>
          <div className="divide-y divide-[#EAE4D9]">
            {reminders.map((rem) => (
              <button
                key={rem.id}
                type="button"
                onClick={() => onToggleReminder({ ...rem, completed: !rem.completed })}
                className="flex min-h-[48px] w-full items-center justify-between gap-4 py-2 text-left"
              >
                <span className={`text-sm ${rem.completed ? 'line-through text-stone-400' : 'text-stone-800 font-medium'}`}>
                  {rem.title}
                </span>
                <CheckCircle2 className={`h-5 w-5 shrink-0 ${rem.completed ? 'text-[#0F4C3A]' : 'text-stone-300'}`} />
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Rejection Helper */}
      <section className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-[#925710]" />
          <h2 className="text-lg font-bold text-stone-900">{t.cases.rejectionTitle}</h2>
        </div>

        <select
          value={selectedRejectionId}
          onChange={(e) => setSelectedRejectionId(e.target.value)}
          className="min-h-[48px] w-full rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-sm text-stone-900 focus:border-[#0F4C3A] focus:outline-none"
        >
          <option value="">{t.cases.rejectionPlaceholder}</option>
          {REJECTION_GUIDES.map((g) => (
            <option key={g.id} value={g.id}>
              {pickLocalized(g.reason, lang)}
            </option>
          ))}
        </select>

        {selectedRejection && (
          <div className="rounded-2xl border border-[#C5DDD3] bg-[#F3F8F6] p-4 text-sm text-[#0A3528] leading-relaxed">
            {pickLocalized(selectedRejection.fix_steps, lang)}
          </div>
        )}
      </section>
    </div>
  );
};
