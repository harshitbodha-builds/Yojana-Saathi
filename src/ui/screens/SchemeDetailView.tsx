import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  Clock,
  Download,
  ExternalLink,
  FileText,
  Link2,
  MapPin,
  Navigation,
  Phone,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import type {
  CitizenProfile,
  DocumentRequirement,
  LanguageCode,
  OfficeLocation,
  SchemeEvaluation,
} from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { OFFICES_CATALOG } from '../../packs/loader';
import {
  buildSchemeDeepLink,
  buildSchemeShareSummary,
  copyTextToClipboard,
  getDocName,
} from '../../utils/helpers';
import { getMatchStrength, getOneLineBenefit } from '../../utils/schemeDisplay';
import { Button } from '../components/Button';
import { DocChecklistItem } from '../components/DocChecklistItem';
import { ScamWarningBanner } from '../components/ScamWarningBanner';
import { SpeechToggleButton } from '../components/SpeechToggleButton';
import { StatusBadge, type StatusTone } from '../components/StatusBadge';

export interface SchemeDetailViewProps {
  evaluation: SchemeEvaluation;
  lang: LanguageCode;
  slowSpeech: boolean;
  activeProfile: CitizenProfile;
  isSaved: boolean;
  onToggleDocument?: (docId: string) => void;
  onSaveCase: (ev: SchemeEvaluation) => void;
  onOpenDocuments: () => void;
  onOpenOffices: () => void;
  onBack: () => void;
}

function formatDocReq(req: DocumentRequirement, lang: LanguageCode): string {
  if ('id' in req) return getDocName(req.id, lang);
  return req.any_of.map((id) => getDocName(id, lang)).join(' / ');
}

function getOfficeLocalizedName(o: OfficeLocation, lang: LanguageCode): string {
  if (lang === 'bn' && o.name_bn) return o.name_bn;
  if (lang === 'as' && o.name_as) return o.name_as;
  if (lang === 'hi' && o.name_hi) return o.name_hi;
  if (lang === 'ne' && o.name_ne) return o.name_ne;
  return o.name;
}

function pickBestOffice(
  ev: SchemeEvaluation,
  profile: CitizenProfile
): OfficeLocation | null {
  const preferredState = ev.scheme.state ?? profile.state ?? 'WB';
  const stateMatches = OFFICES_CATALOG.filter((o) => o.state === preferredState);
  const pool = stateMatches.length > 0 ? stateMatches : OFFICES_CATALOG;
  if (pool.length === 0) return null;

  const districtLower = (profile.district ?? '').trim().toLowerCase();
  const officeTypes = ev.scheme.where?.office_type ?? [];

  const scored = pool.map((office) => {
    let score = 0;
    if (districtLower && office.district.toLowerCase() === districtLower) score += 10;
    if (officeTypes.includes(office.type)) score += 5;
    if (office.type === 'csc') score += 1;
    return { office, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.office ?? pool[0];
}

function downloadSingleSchemeChecklistPNG(
  ev: SchemeEvaluation,
  office: OfficeLocation | null,
  heldDocIds: Set<string>,
  lang: LanguageCode
): void {
  const t = getDict(lang);
  const name = pickLocalized(ev.scheme.name, lang);
  const benefit = getOneLineBenefit(ev.scheme, lang);
  const docs = ev.scheme.documents;

  const canvas = document.createElement('canvas');
  canvas.width = 880;
  const height = 440 + docs.length * 42 + (office ? 130 : 40);
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm paper background
  ctx.fillStyle = '#FAF6EE';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Gamosa accent strip top
  ctx.fillStyle = '#C8392B';
  ctx.fillRect(0, 0, canvas.width, 8);

  // Ink green header band
  ctx.fillStyle = '#0F4C3A';
  ctx.fillRect(0, 8, canvas.width, 108);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText(name.slice(0, 56), 36, 56);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = '#DCE8DF';
  ctx.fillText(`${t.app.name} · ${benefit}`.slice(0, 74), 36, 92);

  let y = 160;
  ctx.fillStyle = '#1B2420';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.fillText(`2. ${t.results.part2Title}`, 36, y);
  y += 34;

  ctx.font = '18px sans-serif';
  for (const req of docs) {
    const ids = 'id' in req ? [req.id] : req.any_of;
    const ready = ids.some((id) => heldDocIds.has(id));
    ctx.fillStyle = ready ? '#0F4C3A' : '#5B6A62';
    ctx.fillText(`${ready ? '[✓]' : '[ ]'} ${formatDocReq(req, lang)} — ${t.results.docCopyNote}`, 44, y);
    y += 38;
  }

  if (office) {
    y += 18;
    ctx.fillStyle = '#1B2420';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(`3. ${t.results.part3Title}`, 36, y);
    y += 32;
    ctx.font = '17px sans-serif';
    ctx.fillStyle = '#1B2420';
    ctx.fillText(getOfficeLocalizedName(office, lang), 44, y);
    y += 28;
    ctx.fillStyle = '#5B6A62';
    ctx.fillText(`${office.address} · ${office.timings}`, 44, y);
    y += 28;
    if (office.phone) {
      ctx.fillText(`${t.results.callOffice}: ${office.phone}`, 44, y);
    }
  }

  y = canvas.height - 46;
  ctx.fillStyle = '#FDF3DC';
  ctx.fillRect(36, y - 26, canvas.width - 72, 42);
  ctx.fillStyle = '#6C4604';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillText(t.app.scamWarning, 50, y);

  const link = document.createElement('a');
  link.download = `yojana-saathi-${ev.scheme.id}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export const SchemeDetailView: React.FC<SchemeDetailViewProps> = ({
  evaluation,
  lang,
  slowSpeech,
  activeProfile,
  isSaved,
  onToggleDocument,
  onSaveCase,
  onOpenDocuments,
  onOpenOffices,
  onBack,
}) => {
  const t = getDict(lang);
  const { scheme } = evaluation;
  const [showPrintCard, setShowPrintCard] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied'>('idle');

  const heldDocIds = useMemo(
    () => new Set(activeProfile.documents_held ?? []),
    [activeProfile.documents_held]
  );

  const name = pickLocalized(scheme.name, lang);
  const fullBenefit = pickLocalized(scheme.benefit, lang);
  const oneLineBenefit = getOneLineBenefit(scheme, lang);

  const strength = getMatchStrength(evaluation);
  const strengthTone: StatusTone =
    strength === 'strong'
      ? 'eligible'
      : strength === 'likely'
        ? 'ready'
        : strength === 'check'
          ? 'maybe'
          : 'not_eligible';
  const strengthLabel =
    strength === 'strong'
      ? t.results.strengthStrong
      : strength === 'likely'
        ? t.results.strengthLikely
        : strength === 'check'
          ? t.results.strengthCheck
          : t.results.notEligible;

  const deptLabel =
    scheme.level === 'central'
      ? t.results.deptCentral
      : scheme.state === 'WB'
        ? `${t.results.deptState} · ${t.stateSelect.wb}`
        : scheme.state === 'AS'
          ? `${t.results.deptState} · ${t.stateSelect.as}`
          : t.results.deptState;

  const bestOffice = useMemo(
    () => pickBestOffice(evaluation, activeProfile),
    [evaluation, activeProfile]
  );

  const readyDocsCount = scheme.documents.filter((req) => {
    const ids = 'id' in req ? [req.id] : req.any_of;
    return ids.some((id) => heldDocIds.has(id));
  }).length;

  const stepsList = scheme.steps
    ? scheme.steps[lang] ??
      (lang === 'as' ? scheme.steps.bn : undefined) ??
      scheme.steps.en
    : [];

  const deepLink = buildSchemeDeepLink(scheme.id);
  const shareSummary = buildSchemeShareSummary(evaluation, lang, deepLink);
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareSummary)}`;

  const directionsUrl = bestOffice
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${bestOffice.name}, ${bestOffice.address}`
      )}`
    : undefined;

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(deepLink);
    if (ok) {
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus('idle'), 2200);
    }
  };

  const fullSpeechScript = [
    name,
    `${t.results.part1Title}: ${fullBenefit}`,
    `${t.results.part2Title}: ${scheme.documents.map((d) => formatDocReq(d, lang)).join(', ')}`,
    bestOffice
      ? `${t.results.part3Title}: ${getOfficeLocalizedName(bestOffice, lang)}, ${bestOffice.address}, ${bestOffice.timings}`
      : '',
    t.app.scamWarning,
  ]
    .filter(Boolean)
    .join('. ');

  /* Neat One-Page Printable Checklist Card JSX (used both for print-only & Print Preview modal) */
  const onePageChecklistCard = (
    <div className="overflow-hidden rounded-[18px] border border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-ink)]">
      <div className="ys-gamosa-strip" aria-hidden="true" />
      <div className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-dashed border-[var(--ys-border)] pb-3.5">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ys-green-ink)]">
              {t.app.name} · {t.results.checklistCardTitle}
            </p>
            <h2 className="mt-1 font-serif text-xl font-semibold text-[var(--ys-ink)]">
              {name}
            </h2>
            <p className="mt-0.5 text-sm font-semibold text-[var(--ys-green-ink)]">
              {oneLineBenefit}
            </p>
          </div>
          <span className="rounded-[10px] border border-[var(--ys-border)] bg-[var(--ys-paper)] px-2.5 py-1 text-xs font-semibold text-[var(--ys-muted)]">
            {deptLabel} · {t.results.costFree}
          </span>
        </div>

        {/* Section 1: Documents Checklist */}
        <div className="space-y-2">
          <h3 className="font-serif text-sm font-semibold text-[var(--ys-ink)]">
            {t.results.part2Title} ({readyDocsCount}/{scheme.documents.length})
          </h3>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {scheme.documents.map((req, idx) => {
              const ids = 'id' in req ? [req.id] : req.any_of;
              const isHeld = ids.some((id) => heldDocIds.has(id));
              return (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded-[10px] border border-[var(--ys-border)] bg-[var(--ys-paper)]/60 px-3 py-2 text-xs"
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border ${
                      isHeld
                        ? 'border-[var(--ys-green)] bg-[var(--ys-green)] text-white'
                        : 'border-[var(--ys-muted)] bg-[var(--ys-surface)]'
                    }`}
                  >
                    {isHeld && <Check className="h-3 w-3 stroke-[2.5]" />}
                  </span>
                  <span>
                    <strong className="block text-[var(--ys-ink)]">
                      {formatDocReq(req, lang)}
                    </strong>
                    <span className="text-[var(--ys-muted)]">
                      {'id' in req ? t.results.docCopyNote : t.results.docAnyOneNote}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Section 2: Where to go & Steps */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-dashed border-[var(--ys-border)]">
          {bestOffice && (
            <div className="space-y-1 text-xs">
              <h3 className="font-serif text-sm font-semibold text-[var(--ys-ink)]">
                {t.results.part3Title}
              </h3>
              <p className="font-semibold text-[var(--ys-ink)]">
                {getOfficeLocalizedName(bestOffice, lang)}
              </p>
              <p className="text-[var(--ys-muted)]">{bestOffice.address}</p>
              <p className="text-[var(--ys-muted)]">{bestOffice.timings}</p>
              {bestOffice.phone && (
                <p className="font-medium text-[var(--ys-green-ink)]">
                  {t.results.callOffice}: {bestOffice.phone}
                </p>
              )}
            </div>
          )}

          {stepsList.length > 0 && (
            <div className="space-y-1 text-xs">
              <h3 className="font-serif text-sm font-semibold text-[var(--ys-ink)]">
                {t.results.applicationSteps}
              </h3>
              <ol className="list-decimal list-inside space-y-0.5 text-[var(--ys-muted)]">
                {stepsList.slice(0, 3).map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </div>

        <div className="rounded-[10px] border border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)] px-3 py-2 text-[11px] font-semibold text-[var(--ys-amber-ink)]">
          {t.results.checklistCardSub} {t.app.scamWarning}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Hidden print-only version so Ctrl+P / Print prints a clean 1-page card */}
      <div className="print-only">{onePageChecklistCard}</div>

      <div className="no-print mx-auto max-w-3xl px-4 pt-5 pb-28 sm:pt-8 space-y-6 ys-fade-up">
        {/* Top Navigation + Utility Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            leftIcon={<ArrowLeft className="h-4 w-4 stroke-[2]" />}
            className="-ml-2"
          >
            {t.results.backToSchemes}
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            <SpeechToggleButton
              speechId={`scheme_detail_${scheme.id}`}
              text={fullSpeechScript}
              lang={lang}
              slowSpeech={slowSpeech}
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowPrintCard(true)}
              leftIcon={<Printer className="h-4 w-4 stroke-[1.85]" />}
            >
              {t.results.printChecklist}
            </Button>
          </div>
        </div>

        {/* Scheme Story Header Card */}
        <header className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] overflow-hidden shadow-[var(--ys-shadow-card)]">
          <div className="ys-gamosa-strip" aria-hidden="true" />
          <div className="p-5 sm:p-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ys-muted)]">
                {deptLabel} <span aria-hidden="true">·</span> {t.results.costFree}
              </span>
              <StatusBadge tone={strengthTone} label={strengthLabel} />
            </div>

            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--ys-ink)] text-balance leading-snug">
              {name}
            </h1>

            <p className="text-base sm:text-lg font-bold text-[var(--ys-green-ink)]">
              {oneLineBenefit}
            </p>
          </div>
        </header>

        <ScamWarningBanner lang={lang} />

        {/* PART 1: What you get */}
        <section className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-7 shadow-[var(--ys-shadow-flat)] space-y-4">
          <div className="flex items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ys-sage)] font-serif text-sm font-bold text-[var(--ys-green-ink)]">
              1
            </span>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[var(--ys-ink)]">
              {t.results.part1Title}
            </h2>
          </div>

          <p className="text-base text-[var(--ys-ink)] leading-relaxed">{fullBenefit}</p>

          {stepsList.length > 0 && (
            <div className="rounded-[16px] border border-[var(--ys-border)] bg-[var(--ys-paper)] p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--ys-muted)]">
                {t.results.applicationSteps}
              </h3>
              <ol className="space-y-2 text-sm text-[var(--ys-ink)]">
                {stepsList.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--ys-sage)] text-xs font-bold text-[var(--ys-green-ink)] tabular-nums">
                      {idx + 1}
                    </span>
                    <span className="leading-relaxed">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {scheme.source_url.startsWith('http') && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[var(--ys-muted)]">
              <a
                href={scheme.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-semibold text-[var(--ys-green-ink)] hover:underline break-all"
              >
                <span>{t.results.sourceLabel}: {scheme.source_url}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>

              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[10px] border border-[var(--ys-border)] bg-[var(--ys-paper)] px-2.5 py-1 text-xs font-semibold text-[var(--ys-ink)] hover:bg-[var(--ys-well)] cursor-pointer"
              >
                {copyStatus === 'copied' ? (
                  <Check className="h-3.5 w-3.5 text-[var(--ys-green-ink)]" />
                ) : (
                  <Link2 className="h-3.5 w-3.5 text-[var(--ys-muted)]" />
                )}
                <span>{copyStatus === 'copied' ? t.results.linkCopied : t.results.copyLink}</span>
              </button>
            </div>
          )}
        </section>

        {/* PART 2: Documents to bring */}
        <section className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-7 shadow-[var(--ys-shadow-flat)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ys-sage)] font-serif text-sm font-bold text-[var(--ys-green-ink)]">
                2
              </span>
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[var(--ys-ink)]">
                {t.results.part2Title}
              </h2>
            </div>

            <span className="rounded-[var(--ys-radius-sm)] border border-[var(--ys-sage-border)] bg-[var(--ys-sage)]/70 px-3 py-1 text-xs font-bold text-[var(--ys-green-ink)] tabular-nums">
              {readyDocsCount} / {scheme.documents.length} {t.results.docsReadyCount}
            </span>
          </div>

          <div className="space-y-3">
            {scheme.documents.map((req, idx) => (
              <DocChecklistItem
                key={idx}
                requirement={req}
                heldDocIds={heldDocIds}
                lang={lang}
                onToggleDoc={(docId) => onToggleDocument?.(docId)}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenDocuments}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[var(--ys-green-ink)] hover:underline cursor-pointer"
            >
              <FileText className="h-4 w-4 stroke-[1.85]" />
              <span>{t.nav.documents}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPrintCard(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-[var(--ys-ink)] hover:text-[var(--ys-green-ink)] hover:underline cursor-pointer"
            >
              <Printer className="h-4 w-4 stroke-[1.85]" />
              <span>{t.results.printChecklist}</span>
            </button>
          </div>
        </section>

        {/* PART 3: Where to go */}
        <section className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-7 shadow-[var(--ys-shadow-flat)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ys-sage)] font-serif text-sm font-bold text-[var(--ys-green-ink)]">
                3
              </span>
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[var(--ys-ink)]">
                {t.results.part3Title}
              </h2>
            </div>

            <button
              type="button"
              onClick={onOpenOffices}
              className="text-xs sm:text-sm font-semibold text-[var(--ys-green-ink)] hover:underline cursor-pointer"
            >
              {t.results.seeAllOffices}
            </button>
          </div>

          {bestOffice && (
            <div className="overflow-hidden rounded-[18px] border border-[var(--ys-border)] bg-[var(--ys-paper)]">
              {/* Theme-matched Offline Map Placeholder Illustration */}
              <div className="relative h-40 sm:h-44 w-full overflow-hidden border-b border-[var(--ys-border)] bg-[var(--ys-well)]">
                <svg
                  viewBox="0 0 600 180"
                  preserveAspectRatio="xMidYMid slice"
                  aria-hidden="true"
                  className="h-full w-full"
                >
                  {/* Soft sage parks & land blocks */}
                  <rect width="600" height="180" fill="var(--ys-well)" />
                  <path d="M0 30 Q140 55 240 20 T480 45 L600 25 L600 0 L0 0 Z" fill="var(--ys-sage)" opacity="0.85" />
                  <rect x="45" y="65" width="110" height="75" rx="14" fill="var(--ys-sage)" opacity="0.7" />
                  <rect x="415" y="75" width="140" height="70" rx="14" fill="var(--ys-sage)" opacity="0.65" />
                  {/* Roads */}
                  <path d="M-20 115 C140 100 260 120 410 85 S540 90 620 75" stroke="var(--ys-surface)" strokeWidth="14" fill="none" />
                  <path d="M-20 115 C140 100 260 120 410 85 S540 90 620 75" stroke="var(--ys-border)" strokeWidth="2" strokeDasharray="6 6" fill="none" />
                  <path d="M235 -10 L275 190" stroke="var(--ys-surface)" strokeWidth="10" fill="none" />
                  <path d="M350 -10 L325 190" stroke="var(--ys-surface)" strokeWidth="8" fill="none" />
                  {/* Location pin */}
                  <circle cx="295" cy="96" r="24" fill="var(--ys-marigold)" opacity="0.24" />
                  <path
                    d="M295 56 C283 56 273 65.5 273 77.5 C273 93 295 112 295 112 C295 112 317 93 317 77.5 C317 65.5 307 56 295 56 Z"
                    fill="var(--ys-green)"
                  />
                  <circle cx="295" cy="77" r="7" fill="var(--ys-paper)" />
                </svg>

                <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-[10px] border border-[var(--ys-border)] bg-[var(--ys-surface)]/95 px-2.5 py-1 text-xs font-semibold text-[var(--ys-ink)] shadow-[var(--ys-shadow-flat)]">
                  <MapPin className="h-3.5 w-3.5 text-[var(--ys-green-ink)] stroke-[2]" />
                  <span>
                    {bestOffice.district}, {bestOffice.state}
                  </span>
                </div>

                <div className="absolute bottom-2.5 right-3 rounded-[8px] border border-[var(--ys-border)] bg-[var(--ys-surface)]/90 px-2.5 py-1 text-[11px] font-medium text-[var(--ys-muted)]">
                  {t.results.offlineMapCaption}
                </div>
              </div>

              {/* Office Info + Directions & Call Actions */}
              <div className="p-4 sm:p-5 space-y-4">
                <div className="space-y-1.5">
                  <h3 className="font-serif text-lg font-semibold text-[var(--ys-ink)]">
                    {getOfficeLocalizedName(bestOffice, lang)}
                  </h3>
                  <p className="text-sm text-[var(--ys-muted)]">{bestOffice.address}</p>
                  <p className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[var(--ys-ink)] pt-0.5">
                    <Clock className="h-4 w-4 text-[var(--ys-green-ink)] stroke-[1.85]" aria-hidden="true" />
                    <span>{bestOffice.timings}</span>
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5">
                  {directionsUrl && (
                    <a
                      href={directionsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[var(--ys-radius-control)] border border-[var(--ys-green)] bg-[var(--ys-green)] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--ys-green-hover)]"
                    >
                      <Navigation className="h-4 w-4 stroke-[2]" />
                      <span>{t.results.getDirections}</span>
                    </a>
                  )}
                  {bestOffice.phone && (
                    <a
                      href={`tel:${bestOffice.phone}`}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[var(--ys-radius-control)] border border-[var(--ys-green-ink)] bg-[var(--ys-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--ys-green-ink)] transition hover:bg-[var(--ys-sage)]"
                    >
                      <Phone className="h-4 w-4 stroke-[2]" />
                      <span>
                        {t.results.callOffice} ({bestOffice.phone})
                      </span>
                    </a>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Sticky Bottom Bar: Save for later (works offline) + Share on WhatsApp */}
        <div className="sticky bottom-[64px] md:bottom-0 z-20 -mx-4 px-4 py-3 bg-[var(--ys-paper)]/95 backdrop-blur-xs border-t border-[var(--ys-border)] shadow-[var(--ys-shadow-sheet)]">
          <div className="mx-auto flex max-w-3xl flex-col sm:flex-row gap-2.5">
            <Button
              variant="secondary"
              size="lg"
              onClick={() => onSaveCase(evaluation)}
              leftIcon={
                isSaved ? (
                  <BookmarkCheck className="h-5 w-5 stroke-[2] text-[var(--ys-green-ink)]" />
                ) : (
                  <BookmarkPlus className="h-5 w-5 stroke-[2]" />
                )
              }
              className={`sm:flex-1 ${
                isSaved ? 'bg-[var(--ys-sage)] border-[var(--ys-sage-border)]' : ''
              }`}
            >
              {isSaved ? t.results.savedForLater : t.results.saveForLater}
            </Button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[52px] sm:flex-1 items-center justify-center gap-2 rounded-[var(--ys-radius-control)] border border-[#D4910F] bg-[var(--ys-marigold)] px-5 py-3 text-base font-semibold text-[var(--ys-marigold-ink)] shadow-[var(--ys-shadow-flat)] transition hover:bg-[var(--ys-marigold-hover)] active:scale-[0.99]"
            >
              <Share2 className="h-5 w-5 stroke-[2]" />
              <span>{t.results.shareWhatsApp}</span>
            </a>
          </div>
        </div>
      </div>

      {/* Neat One-Page Checklist Preview Modal */}
      {showPrintCard && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPrintCard(false);
          }}
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--ys-backdrop)] p-0 sm:p-4 backdrop-blur-xs"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t.results.checklistCardTitle}
            className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-[20px] sm:rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-paper)] p-4 sm:p-6 shadow-[var(--ys-shadow-sheet)] space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-semibold text-[var(--ys-ink)]">
                {t.results.checklistCardTitle}
              </h2>
              <button
                type="button"
                onClick={() => setShowPrintCard(false)}
                aria-label="Close"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] text-[var(--ys-muted)] hover:text-[var(--ys-ink)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {onePageChecklistCard}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button
                variant="secondary"
                size="md"
                onClick={() =>
                  downloadSingleSchemeChecklistPNG(evaluation, bestOffice, heldDocIds, lang)
                }
                leftIcon={<Download className="h-4 w-4 stroke-[2]" />}
                className="flex-1"
              >
                {t.helper.downloadImage}
              </Button>
              <Button
                variant="primary"
                size="md"
                onClick={() => window.print()}
                leftIcon={<Printer className="h-4 w-4 stroke-[2]" />}
                className="flex-1"
              >
                {t.results.printNowBtn}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
