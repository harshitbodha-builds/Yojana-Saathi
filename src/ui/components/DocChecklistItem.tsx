import React, { useEffect, useState } from 'react';
import { Building2, Check, ChevronDown, ChevronUp, Clock, HelpCircle, IndianRupee } from 'lucide-react';
import type { DocumentRequirement, LanguageCode } from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { DOCUMENTS_CATALOG } from '../../packs/loader';
import { getDocName } from '../../utils/helpers';

export interface DocChecklistItemProps {
  requirement: DocumentRequirement;
  heldDocIds: Set<string>;
  lang: LanguageCode;
  onToggleDoc: (docId: string) => void;
}

export const DocChecklistItem: React.FC<DocChecklistItemProps> = ({
  requirement,
  heldDocIds,
  lang,
  onToggleDoc,
}) => {
  const t = getDict(lang);
  const [expanded, setExpanded] = useState(false);
  const [stampAnimating, setStampAnimating] = useState(false);

  const candidateIds = 'id' in requirement ? [requirement.id] : requirement.any_of;
  const isChecked = candidateIds.some((id) => heldDocIds.has(id));
  const targetDocId = candidateIds.find((id) => heldDocIds.has(id)) ?? candidateIds[0];

  const title = candidateIds.map((id) => getDocName(id, lang)).join(' / ');
  const explanation =
    'id' in requirement ? t.results.docCopyNote : t.results.docAnyOneNote;

  const catalogEntries = candidateIds
    .map((id) => DOCUMENTS_CATALOG.find((d) => d.id === id))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  useEffect(() => {
    if (!stampAnimating) return;
    const timer = window.setTimeout(() => setStampAnimating(false), 320);
    return () => window.clearTimeout(timer);
  }, [stampAnimating]);

  const handleToggle = () => {
    if (!isChecked) {
      setStampAnimating(true);
    }
    onToggleDoc(targetDocId);
  };

  return (
    <div
      className={`overflow-hidden rounded-[16px] border transition ${
        isChecked
          ? 'border-[var(--ys-sage-border)] bg-[var(--ys-sage)]/45'
          : 'border-[var(--ys-border)] bg-[var(--ys-surface)]'
      }`}
    >
      <div className="flex items-start gap-3.5 p-4">
        {/* Custom Stamp-Animated Checkbox */}
        <button
          type="button"
          role="checkbox"
          aria-checked={isChecked}
          aria-label={title}
          onClick={handleToggle}
          className="flex min-h-[48px] min-w-[44px] -m-1.5 items-start justify-center pt-1.5 shrink-0 cursor-pointer"
        >
          <span
            className={`relative flex h-7 w-7 items-center justify-center rounded-[8px] border-2 transition ${
              isChecked
                ? 'border-[var(--ys-green)] bg-[var(--ys-green)] text-white shadow-[var(--ys-shadow-flat)]'
                : 'border-[var(--ys-muted)]/60 bg-[var(--ys-paper)] hover:border-[var(--ys-green)]'
            } ${stampAnimating ? 'ys-stamp-tick' : ''}`}
          >
            {isChecked && <Check className="h-4 w-4 stroke-[2.75]" aria-hidden="true" />}
          </span>
        </button>

        {/* Document Name + Plain-Language Copy Note */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleToggle}
              className="text-left font-serif text-base sm:text-[17px] font-semibold text-[var(--ys-ink)] leading-snug cursor-pointer"
            >
              {title}
            </button>

            {isChecked && (
              <span
                className={`inline-flex items-center gap-1 rounded-[var(--ys-radius-sm)] border-2 border-[var(--ys-green-ink)]/50 bg-[var(--ys-surface)] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--ys-green-ink)] -rotate-2 ${
                  stampAnimating ? 'ys-stamp-tick' : ''
                }`}
              >
                <Check className="h-3 w-3 stroke-[2.5]" aria-hidden="true" />
                <span>{t.results.docReadyBadge}</span>
              </span>
            )}
          </div>

          <p className="text-sm text-[var(--ys-muted)] leading-snug">
            {explanation}
          </p>

          {/* Expandable "Don't have it? Here's how to get it" */}
          {catalogEntries.length > 0 && (
            <div className="pt-1">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((prev) => !prev)}
                className="inline-flex min-h-[38px] items-center gap-1.5 text-xs sm:text-sm font-semibold text-[var(--ys-green-ink)] hover:underline cursor-pointer"
              >
                <HelpCircle className="h-4 w-4 shrink-0 stroke-[1.85]" aria-hidden="true" />
                <span>{t.results.docDontHave}</span>
                {expanded ? (
                  <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Expandable Guidance Body */}
      {expanded && catalogEntries.length > 0 && (
        <div className="border-t border-dashed border-[var(--ys-green)]/25 bg-[var(--ys-paper)] px-4 py-3.5 sm:pl-[62px] space-y-3 ys-fade-up">
          {catalogEntries.map((entry) => (
            <div key={entry.id} className="space-y-1.5 text-xs sm:text-sm text-[var(--ys-ink)]">
              {catalogEntries.length > 1 && (
                <p className="font-semibold text-[var(--ys-green-ink)]">
                  {pickLocalized(entry.name, lang)}
                </p>
              )}
              <p className="leading-relaxed">{pickLocalized(entry.how_to_get, lang)}</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-xs text-[var(--ys-muted)]">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-[var(--ys-green-ink)]" aria-hidden="true" />
                  <span>{pickLocalized(entry.issuing_office, lang)}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <IndianRupee className="h-3.5 w-3.5 shrink-0 text-[var(--ys-green-ink)]" aria-hidden="true" />
                  <span>{pickLocalized(entry.cost, lang)}</span>
                </span>
                {entry.typical_days !== null && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--ys-green-ink)]" aria-hidden="true" />
                    <span>
                      ~{entry.typical_days} {t.docs.days}
                    </span>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
