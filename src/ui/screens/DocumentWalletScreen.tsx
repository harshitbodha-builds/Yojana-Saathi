import React, { useState } from 'react';
import { CheckSquare, FileSearch, FileText, Square, Unlock, Users } from 'lucide-react';
import { documentGap, evaluateProfileAgainstPack } from '../../engine/rulesEngine';
import type { CitizenProfile, LanguageCode, Scheme, SchemeEvaluation } from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { DOCUMENTS_CATALOG } from '../../packs/loader';
import { detectDocumentsFromText, getDocName } from '../../utils/helpers';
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

  const heldSet = new Set(activeProfile.documents_held ?? []);

  // Compute single or combined household gap
  const activeGap = documentGap(evaluations, activeProfile.documents_held ?? []);

  const householdMissingMap = new Map<string, { docId: string; unlocksCount: number; members: Set<string>; schemes: Set<string> }>();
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
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance">{t.docs.title}</h1>
          <p className="mt-1 text-sm text-stone-600">{t.docs.subtitle}</p>
        </div>
        {allProfiles.length > 1 && (
          <button
            type="button"
            onClick={() => setHouseholdMode(!householdMode)}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition whitespace-nowrap shrink-0 ${
              householdMode
                ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white'
                : 'border-[#D8D1C4] bg-white text-stone-800 hover:bg-[#FAF8F4]'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>{t.docs.householdToggle}</span>
          </button>
        )}
      </div>

      {/* Headline Unlock Cards */}
      {rankedMissing.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-stone-900">{t.docs.missingSection}</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {rankedMissing.map((item) => {
              const catalog = DOCUMENTS_CATALOG.find((d) => d.id === item.docId);
              const name = getDocName(item.docId, lang);
              return (
                <div
                  key={item.docId}
                  className="flex flex-col justify-between rounded-2xl border border-[#E6D3AE] bg-white p-5 shadow-sm space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2 text-xs font-bold text-[#693D09]">
                      <span className="inline-flex items-center gap-1.5">
                        <Unlock className="h-4 w-4 shrink-0 text-[#925710]" />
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
                        className="min-h-[36px] min-w-[36px] rounded-lg border-[#E6D3AE] bg-[#FBF5E8] text-[#5D3608] hover:bg-[#F4E8CD]"
                      />
                    </div>

                    {householdMode && (
                      <p className="text-xs text-stone-500">
                        {Array.from(item.members).join(' · ')}
                      </p>
                    )}

                    {catalog && (
                      <div className="space-y-1 text-xs text-stone-600 pt-1">
                        <p>
                          <strong>{t.docs.howToGet}: </strong>
                          {pickLocalized(catalog.how_to_get, lang)}
                        </p>
                        <p>
                          <strong>{t.docs.issuingOffice}: </strong>
                          {pickLocalized(catalog.issuing_office, lang)}
                        </p>
                        <p className="tabular-nums">
                          <strong>{t.docs.cost}: </strong>
                          {pickLocalized(catalog.cost, lang)}
                          {catalog.typical_days !== null && ` · ~${catalog.typical_days} ${t.docs.days}`}
                        </p>
                      </div>
                    )}
                  </div>

                  {!householdMode && (
                    <button
                      type="button"
                      onClick={() => onToggleDocument(item.docId)}
                      className="min-h-[44px] w-full rounded-xl border border-[#0F4C3A] bg-[#EAF3EF] px-4 py-2 text-sm font-semibold text-[#0A3528] transition hover:bg-[#DCECE5]"
                    >
                      Mark as I Have This
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Interactive Document Wallet Checklist */}
      <section className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-bold text-stone-900">{t.docs.haveSection}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {DOCUMENTS_CATALOG.map((doc) => {
            const held = heldSet.has(doc.id);
            const label = pickLocalized(doc.name, lang);
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => onToggleDocument(doc.id)}
                className={`flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition ${
                  held
                    ? 'border-[#0F4C3A] bg-[#EAF3EF] text-[#0A3528]'
                    : 'border-[#E3DDD1] bg-white text-stone-800 hover:bg-[#FAF8F4]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className={`h-5 w-5 shrink-0 ${held ? 'text-[#0F4C3A]' : 'text-stone-400'}`} />
                  <span className="text-sm font-semibold truncate">{label}</span>
                </div>
                {held ? (
                  <CheckSquare className="h-5 w-5 shrink-0 text-[#0F4C3A]" />
                ) : (
                  <Square className="h-5 w-5 shrink-0 text-stone-400" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* On-Device Document Text Scan (collapsed by default for cleaner UI) */}
      <details className="rounded-3xl border border-[#E3DDD1] bg-white p-5 shadow-sm">
        <summary className="flex cursor-pointer items-center gap-2 text-sm font-bold text-stone-900 list-none">
          <FileSearch className="h-5 w-5 text-[#0F4C3A] shrink-0" />
          <span>{t.docs.ocrTitle}</span>
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-xs text-stone-600">{t.docs.ocrDesc}</p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={ocrText}
              onChange={(e) => setOcrText(e.target.value)}
              placeholder="e.g. Ration Card, Aadhaar, SBI Passbook"
              className="min-h-[44px] flex-1 rounded-xl border border-[#D8D1C4] bg-[#F8F6F2] px-4 py-2 text-sm focus:border-[#0F4C3A] focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={handleOCRScan}
              disabled={!ocrText.trim()}
              className="min-h-[44px] rounded-xl bg-stone-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {t.docs.ocrApply}
            </button>
          </div>
          {ocrDetected.length > 0 && (
            <p className="text-xs font-semibold text-[#0F4C3A]">
              Added: {ocrDetected.map((id) => getDocName(id, lang)).join(', ')}
            </p>
          )}
        </div>
      </details>
    </div>
  );
};
