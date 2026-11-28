import React from 'react';
import { ArrowRight, Clock, FileText } from 'lucide-react';
import type { LanguageCode, Scheme, SchemeOutcome } from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import { getOneLineBenefit } from '../../utils/schemeDisplay';
import { StatusBadge, type StatusTone } from './StatusBadge';

export interface SchemeTicketProps {
  scheme: Scheme;
  lang: LanguageCode;
  variant?: 'compact' | 'featured';
  outcome?: SchemeOutcome;
  outcomeLabel?: string;
  strengthTone?: StatusTone;
  strengthLabel?: string;
  departmentTag?: string;
  benefitHeadline?: string;
  urgentDeadlineLabel?: string | null;
  urgentDeadlineCritical?: boolean;
  featuredBadgeLabel?: string;
  actionLabel?: string;
  docsLabel?: string;
  extraContent?: React.ReactNode;
  footerActions?: React.ReactNode;
  onSelect?: (scheme: Scheme) => void;
  className?: string;
}

export const SchemeTicket: React.FC<SchemeTicketProps> = ({
  scheme,
  lang,
  variant = 'compact',
  outcome,
  outcomeLabel,
  strengthTone,
  strengthLabel,
  departmentTag,
  benefitHeadline,
  urgentDeadlineLabel,
  urgentDeadlineCritical = false,
  featuredBadgeLabel,
  actionLabel,
  docsLabel,
  extraContent,
  footerActions,
  onSelect,
  className = '',
}) => {
  const t = getDict(lang);
  const name = pickLocalized(scheme.name, lang);
  const fullBenefit = pickLocalized(scheme.benefit, lang);
  const oneLine = benefitHeadline ?? getOneLineBenefit(scheme, lang);

  const defaultDept =
    scheme.level === 'central'
      ? t.results.deptCentral
      : scheme.state === 'WB'
        ? `${t.results.deptState} · ${t.stateSelect.wb}`
        : scheme.state === 'AS'
          ? `${t.results.deptState} · ${t.stateSelect.as}`
          : t.results.deptState;

  const deptLabel = departmentTag ?? defaultDept;
  const badgeTone: StatusTone | undefined = strengthTone ?? outcome;
  const badgeLabel = strengthLabel ?? outcomeLabel;
  const docsCount = scheme.documents?.length ?? 0;
  const isFeatured = variant === 'featured';

  const cardInner = (
    <>
      {/* Top body */}
      <div className={isFeatured ? 'p-5 sm:p-7 space-y-3.5 flex-1' : 'p-4 sm:p-5 space-y-2.5 flex-1'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isFeatured && featuredBadgeLabel && (
              <span className="inline-flex items-center rounded-[var(--ys-radius-sm)] border border-[var(--ghost-border)] bg-[var(--ghost-dim)] px-2.5 py-0.5 text-[11px] font-bold tracking-wide text-[var(--ghost)]">
                {featuredBadgeLabel}
              </span>
            )}
            <span className="font-semibold text-[var(--text-muted)]">
              {deptLabel}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {urgentDeadlineLabel && (
              <span
                className={`inline-flex items-center gap-1 rounded-[var(--ys-radius-sm)] border px-2 py-0.5 text-[11px] font-bold ${
                  urgentDeadlineCritical
                    ? 'border-[var(--danger-border)] bg-[var(--danger-dim)] text-[var(--danger)]'
                    : 'border-[var(--warning-border)] bg-[var(--warning-dim)] text-[var(--warning)]'
                }`}
              >
                <Clock className="h-3 w-3 shrink-0 stroke-[2]" aria-hidden="true" />
                <span>{urgentDeadlineLabel}</span>
              </span>
            )}
            {badgeTone && badgeLabel && (
              <StatusBadge tone={badgeTone} label={badgeLabel} />
            )}
          </div>
        </div>

        <h3
          className={`font-serif font-semibold leading-snug text-[var(--text)] ${
            isFeatured ? 'text-xl sm:text-2xl' : 'text-[1.125rem]'
          } ${onSelect && !footerActions ? 'group-hover:text-[var(--ghost)] transition-colors' : ''}`}
        >
          {name}
        </h3>

        {/* Crisp one-line benefit highlight */}
        <p
          className={`font-semibold text-[var(--ghost)] leading-snug ${
            isFeatured ? 'text-base sm:text-lg' : 'text-sm line-clamp-1'
          }`}
        >
          {oneLine}
        </p>

        {/* Supporting context on featured ticket */}
        {isFeatured && fullBenefit !== oneLine && (
          <p className="text-sm sm:text-[15px] text-[var(--text-muted)] leading-relaxed line-clamp-2">
            {fullBenefit}
          </p>
        )}

        {extraContent}
      </div>

      {/* Notched perforated tear edge */}
      <div
        className={`ys-ticket-perf bg-[var(--bg)]/55 ${
          isFeatured ? 'px-5 sm:px-7 py-3.5' : 'px-4 sm:px-5 py-3'
        }`}
      >
        {footerActions ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
                <FileText className="h-3.5 w-3.5 shrink-0 stroke-[1.75] text-[var(--ghost)]" />
                <span>{docsLabel ?? `${docsCount} documents`}</span>
              </span>
              {scheme.cost === 'free' && (
                <span className="font-medium text-[var(--text-muted)]">{t.results.costFree}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">{footerActions}</div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[var(--text-muted)] tabular-nums">
              <FileText className="h-3.5 w-3.5 shrink-0 stroke-[1.75] text-[var(--ghost)]" />
              <span>{docsLabel ?? `${docsCount} documents`}</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--ghost)] group-hover:translate-x-0.5 transition-transform">
              <span>{actionLabel ?? 'Check'}</span>
              <ArrowRight className="h-3.5 w-3.5 stroke-[2]" />
            </span>
          </div>
        )}
      </div>
    </>
  );

  const shellClass = `group relative flex flex-col justify-between overflow-hidden rounded-[18px] border text-left transition duration-150 hover:border-[var(--ghost)] hover:shadow-[var(--focus-halo)] active:border-[var(--ghost)] active:shadow-[var(--focus-halo)] ${
    outcome === 'not_eligible'
      ? 'border-[var(--border)] bg-[var(--surface-1)] opacity-85'
      : isFeatured
        ? 'border-[var(--border)] border-l-4 border-l-[var(--ghost)] bg-[var(--ghost-dim)]'
        : 'border-[var(--border)] bg-[var(--surface-1)]'
  }`;

  if (footerActions) {
    return <article className={`${shellClass} ${className}`}>{cardInner}</article>;
  }

  return (
    <button
      type="button"
      onClick={() => onSelect?.(scheme)}
      className={`${shellClass} active:scale-[0.99] cursor-pointer ${className}`}
    >
      {cardInner}
    </button>
  );
};

export const SchemeTicketSkeleton: React.FC<{
  variant?: 'compact' | 'featured';
  className?: string;
}> = ({ variant = 'compact', className = '' }) => {
  const isFeatured = variant === 'featured';
  return (
    <div
      aria-hidden="true"
      className={`overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--surface-1)] ${className}`}
    >
      <div className={isFeatured ? 'p-5 sm:p-7 space-y-4' : 'p-4 sm:p-5 space-y-3'}>
        <div className="flex items-center justify-between gap-2">
          <div className="h-3.5 w-24 rounded-full ys-skeleton-shimmer" />
          <div className="h-6 w-16 rounded-[var(--ys-radius-sm)] ys-skeleton-shimmer" />
        </div>
        <div className={`rounded-md ys-skeleton-shimmer ${isFeatured ? 'h-7 w-3/4' : 'h-5 w-4/5'}`} />
        <div className={`rounded-md ys-skeleton-shimmer ${isFeatured ? 'h-5 w-1/2' : 'h-4 w-3/5'}`} />
        {isFeatured && <div className="h-4 w-5/6 rounded-md ys-skeleton-shimmer" />}
      </div>
      <div
        className={`ys-ticket-perf bg-[var(--bg)]/55 flex items-center justify-between gap-3 ${
          isFeatured ? 'px-5 sm:px-7 py-4' : 'px-4 sm:px-5 py-3.5'
        }`}
      >
        <div className="h-3.5 w-28 rounded-full ys-skeleton-shimmer" />
        <div className="h-9 w-24 rounded-[var(--ys-radius-control)] ys-skeleton-shimmer" />
      </div>
    </div>
  );
};
