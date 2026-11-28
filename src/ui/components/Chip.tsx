import React from 'react';
import { Check } from 'lucide-react';

export interface ChipProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
  icon?: React.ReactNode;
  count?: string | number;
  tone?: 'green' | 'sage';
}

export const Chip: React.FC<ChipProps> = ({
  selected = false,
  icon,
  count,
  tone = 'green',
  className = '',
  children,
  type = 'button',
  ...props
}) => {
  const activeStyle =
    tone === 'sage'
      ? 'border-[var(--ghost)] bg-[var(--ghost-dim)] text-[var(--ghost)] font-semibold'
      : 'border-[var(--ghost)] bg-[var(--ghost-dim)] text-[var(--ghost)] font-semibold';

  const inactiveStyle =
    'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text)] hover:border-[var(--ghost-border)] font-medium';

  return (
    <button
      type={type}
      aria-pressed={selected}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--ys-radius-control)] border px-3.5 py-2 text-sm leading-snug text-left max-w-full shrink-0 transition duration-150 active:scale-[0.98] cursor-pointer ${
        selected ? activeStyle : inactiveStyle
      } ${className}`}
      {...props}
    >
      {selected ? (
        <Check className="h-4 w-4 shrink-0 stroke-[2.25]" aria-hidden="true" />
      ) : (
        icon && <span className="inline-flex shrink-0 items-center">{icon}</span>
      )}
      <span className="min-w-0 break-words">{children}</span>
      {count !== undefined && (
        <span
          className={`tabular-nums text-xs ${
            selected ? 'text-[var(--ghost)] opacity-85' : 'text-[var(--text-muted)]'
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
};
