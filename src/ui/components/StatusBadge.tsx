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
    container: 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)]',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
  ready: {
    container: 'border-[var(--ghost-border)] bg-[var(--ghost-dim)] text-[var(--ghost)]',
    icon: <FileCheck2 className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
  maybe: {
    container: 'border-[var(--text-muted)] bg-transparent text-[var(--text-muted)]',
    icon: <HelpCircle className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
  warning: {
    container: 'border-[var(--danger-border)] bg-[var(--danger-dim)] text-[var(--danger)]',
    icon: <AlertCircle className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden="true" />,
  },
  not_eligible: {
    container: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]',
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
