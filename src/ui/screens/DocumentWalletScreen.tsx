import React, { useEffect, useState } from 'react';
import { Check, FileSearch, FileText, Unlock, Users } from 'lucide-react';
import { documentGap, evaluateProfileAgainstPack } from '../../engine/rulesEngine';
import type { CitizenProfile, LanguageCode, Scheme, SchemeEvaluation } from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { DOCUMENTS_CATALOG } from '../../packs/loader';
import { detectDocumentsFromText, getDocName } from '../../utils/helpers';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { SectionHeader } from '../components/SectionHeader';
import { SpeechToggleButton } from '../components/SpeechToggleButton';

interface DocumentWalletScreenProps {
  lang: LanguageCode;
  slowSpeech?: boolean;
  activeProfile: CitizenProfile;
  allProfiles: CitizenProfile[];
  schemes: Scheme[];
  evaluations: SchemeEvaluation[];
  onToggleDocument: (docId: string) => void;
  onAddDocumentsBatch: (docIds: string[]) => void;
}

export const DocumentWalletScreen: React.FC<DocumentWalletScreenProps> = ({
  lang,
  slowSpeech,
  activeProfile,
  allProfiles,
  schemes,
  evaluations,
  onToggleDocument,
  onAddDocumentsBatch,
}) => {
  const t = getDict(lang);
  const [householdMode, setHouseholdMode] = useState(false);
  const [ocrText, setOcrText] = useState('');
  const [ocrDetected, setOcrDetected] = useState<string[]>([]);
  const [stampingDocId, setStampingDocId] = useState<string | null>(null);

  useEffect(() => {
    if (!stampingDocId) return;
    const timer = window.setTimeout(() => setStampingDocId(null), 320);
    return () => window.clearTimeout(timer);
  }, [stampingDocId]);

  const heldSet = new Set(activeProfile.documents_held ?? []);

  // Compute single or combined household gap
  const activeGap = documentGap(evaluations, activeProfile.documents_held ?? []);

  const householdMissingMap = new Map<
    string,
    { docId: string; unlocksCount: number; members: Set<string>; schemes: Set<string> }
  >();
  if (householdMode) {
    for (const member of allProfiles) {
      const mEvals = evaluateProfileAgainstPack(schemes, member);
      const mGap = documentGap(mEvals, member.documents_held ?? []);
      for (const item of mGap.missingRanked) {
        if (!householdMissingMap.has(item.docId)) {
          householdMissingMap.set(item.docId, {
            docId: item.docId,
            unlocksCount: 0,
            members: new Set(),
            schemes: new Set(),
          });
        }
        const entry = householdMissingMap.get(item.docId)!;
        entry.members.add(member.name_or_nickname);
        for (const sId of item.schemeIds) entry.schemes.add(sId);
        entry.unlocksCount = entry.schemes.size;
      }
    }
  }

  const rankedMissing = householdMode
    ? Array.from(householdMissingMap.values()).sort((a, b) => b.unlocksCount - a.unlocksCount)
    : activeGap.missingRanked.map((m) => ({
        docId: m.docId,
        unlocksCount: m.unlocksCount,
        members: new Set([activeProfile.name_or_nickname]),
        schemes: new Set(m.schemeIds),
      }));

  const handleOCRScan = () => {
    const found = detectDocumentsFromText(ocrText);
    setOcrDetected(found);
    if (found.length > 0) {
      onAddDocumentsBatch(found);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
      <SectionHeader
        as="h1"
        title={t.docs.title}
        subtitle={t.docs.subtitle}
        action={
          allProfiles.length > 1 ? (
            <Button
              variant={householdMode ? 'green' : 'secondary'}
              size="sm"
              onClick={() => setHouseholdMode(!householdMode)}
              leftIcon={<Users className="h-4 w-4 stroke-[1.85]" />}
            >
              {t.docs.householdToggle}
            </Button>
          ) : undefined
        }
      />

      {/* Headline Unlock Cards or Warm All-Ready Empty State */}
      {rankedMissing.length > 0 ? (
        <section className="space-y-3">
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-[var(--ys-ink)]">
            {t.docs.missingSection}
          </h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {rankedMissing.map((item) => {
              const catalog = DOCUMENTS_CATALOG.find((d) => d.id === item.docId);
              const name = getDocName(item.docId, lang);
              return (
                <div
                  key={item.docId}
                  className="flex flex-col justify-between rounded-[18px] border border-[var(--ys-marigold-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-card)] space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2 text-xs font-bold text-[var(--ys-amber-ink)]">
                      <span className="inline-flex items-center gap-1.5">
                        <Unlock className="h-4 w-4 shrink-0 text-[var(--ys-marigold)]" />
                        <span>
                          {t.docs.unlockHeadline} {name} {t.docs.unlockSuffix} {item.unlocksCount}{' '}
                          {item.unlocksCount === 1 ? t.docs.schemeWord : t.docs.schemesWord}
                        </span>
                      </span>
                      <SpeechToggleButton
                        speechId={`doc_${item.docId}`}
                        text={`${t.docs.unlockHeadline} ${name} ${t.docs.unlockSuffix} ${item.unlocksCount} ${
                          item.unlocksCount === 1 ? t.docs.schemeWord : t.docs.schemesWord
                        }. ${catalog ? pickLocalized(catalog.how_to_get, lang) : ''}`}
                        lang={lang}
                        slowSpeech={slowSpeech}
                        compact
                        ariaLabel={`${t.consent.listenBtn}: ${name}`}
                        className="min-h-[36px] min-w-[36px] rounded-[10px] border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)] text-[var(--ys-amber-ink)]"
                      />
                    </div>

                    {householdMode && (
                      <p className="text-xs text-[var(--ys-muted)]">
                        {Array.from(item.members).join(' · ')}
                      </p>
                    )}

                    {catalog && (
                      <div className="space-y-1 text-xs text-[var(--ys-muted)] pt-1 leading-relaxed">
                        <p>
                          <strong className="text-[var(--ys-ink)]">{t.docs.howToGet}: </strong>
                          {pickLocalized(catalog.how_to_get, lang)}
                        </p>
                        <p>
                          <strong className="text-[var(--ys-ink)]">{t.docs.issuingOffice}: </strong>
                          {pickLocalized(catalog.issuing_office, lang)}
                        </p>
                        <p className="tabular-nums">
                          <strong className="text-[var(--ys-ink)]">{t.docs.cost}: </strong>
                          {pickLocalized(catalog.cost, lang)}
                          {catalog.typical_days !== null && ` · ~${catalog.typical_days} ${t.docs.days}`}
                        </p>
                      </div>
                    )}
                  </div>

                  {!householdMode && (
                    <Button
                      variant="secondary"
                      size="sm"
                      fullWidth
                      onClick={() => onToggleDocument(item.docId)}
                    >
                      Mark as I Have This
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <EmptyState
          illustration="document"
          title={t.docs.haveSection}
          description={t.docs.subtitle}
        />
      )}

      {/* Interactive Document Wallet Checklist */}
      <section className="rounded-[20px] border border-[var(--border)] bg-[var(--surface-1)] p-5 sm:p-6 space-y-4">
        <h2 className="font-serif text-lg sm:text-xl font-semibold text-[var(--text)]">
          {t.docs.haveSection}
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DOCUMENTS_CATALOG.map((doc) => {
            const held = heldSet.has(doc.id);
            const label = pickLocalized(doc.name, lang);
            return (
              <button
                key={doc.id}
                type="button"
                aria-pressed={held}
                onClick={() => {
                  if (!held) setStampingDocId(doc.id);
                  onToggleDocument(doc.id);
                }}
                className={`flex min-h-[56px] items-center justify-between gap-3 rounded-[14px] border px-4 py-3 text-left transition cursor-pointer ${
                  held
                    ? 'border-[var(--ghost-border)] bg-[var(--ghost-dim)] text-[var(--ghost)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] hover:border-[var(--ghost-border)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText
                    className={`h-5 w-5 shrink-0 ${
                      held ? 'text-[var(--ghost)]' : 'text-[var(--text-muted)]'
                    }`}
                  />
                  <span className="text-sm font-semibold leading-snug break-words">{label}</span>
                </div>
                <span
                  aria-hidden="true"
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] border-2 transition ${
                    held
                      ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)]'
                      : 'border-[var(--border)] bg-transparent'
                  } ${stampingDocId === doc.id ? 'ys-stamp-tick' : ''}`}
                >
                  {held && <Check className="h-3.5 w-3.5 stroke-[2.75]" />}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* On-Device Document Text Scan */}
      <details className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-flat)]">
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--ys-ink)] list-none">
          <FileSearch className="h-5 w-5 text-[var(--ys-green-ink)] shrink-0" />
          <span>{t.docs.ocrTitle}</span>
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs text-[var(--ys-muted)]">{t.docs.ocrDesc}</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              placeholder="e.g. Ration Card, Aadhaar, SBI Passbook"
              className="min-h-[48px] flex-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
            />
            <Button
              variant="green"
              size="md"
              onClick={handleOCRScan}
              disabled={!ocrText.trim()}
            >
              {t.docs.ocrApply}
            </Button>
          </div>
          {ocrDetected.length > 0 && (
            <p className="text-xs font-semibold text-[var(--ys-green-ink)]">
              Added: {ocrDetected.map((id) => getDocName(id, lang)).join(', ')}
            </p>
          )}
        </div>
      </details>
    </div>
  );
};
