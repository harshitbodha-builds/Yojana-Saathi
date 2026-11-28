import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  HelpCircle,
  MinusCircle,
} from 'lucide-react';

export type StatusTone = 'eligible' | 'maybe' | 'not_eligible' | 'ready' | 'warning';

export interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
  className?: string;
}

const TONE_MAP: Record<
  StatusTone,
  { container: string; icon: React.ReactNode }
> = {
  eligible: {
    container: 'border-[var(--ys-sage-border)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
  ready: {
    container: 'border-[var(--ys-sage-border)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]',
    icon: <FileCheck2 className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
  maybe: {
    container: 'border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)] text-[var(--ys-amber-ink)]',
    icon: <HelpCircle className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
  warning: {
    container: 'border-[var(--ys-vermilion-border)] bg-[var(--ys-vermilion-soft)] text-[var(--ys-vermilion-ink)]',
    icon: <AlertCircle className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
  not_eligible: {
    container: 'border-[var(--ys-border)] bg-[var(--ys-well)] text-[var(--ys-muted)]',
    icon: <MinusCircle className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ tone, label, className = '' }) => {
  const style = TONE_MAP[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--ys-radius-sm)] border px-2.5 py-1 text-xs font-semibold leading-tight whitespace-nowrap shrink-0 ${style.container} ${className}`}
    >
      {style.icon}
      <span>{label}</span>
    </span>
  );
};
