import React from 'react';

export interface KanthaProgressProps {
  current: number; // 0-indexed current step
  total: number;
  label?: string;
  sublabel?: string;
  className?: string;
}

export const KanthaProgress: React.FC<KanthaProgressProps> = ({
  current,
  total,
  label,
  sublabel,
  className = '',
}) => {
  const safeTotal = Math.max(1, Math.min(total, 12));
  const clampedCurrent = Math.max(0, Math.min(current, safeTotal));

  return (
    <div className={`space-y-2 ${className}`}>
      {(label || sublabel) && (
        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--ys-muted)] tabular-nums">
          <span>{label}</span>
          {sublabel && <span className="text-[var(--ys-green-ink)]">{sublabel}</span>}
        </div>
      )}

      {/* Kantha-stitch progress track: filled = done, ghost = current, dashed = upcoming */}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={safeTotal}
        aria-valuenow={Math.min(safeTotal, clampedCurrent + 1)}
        aria-label={label ?? 'Progress'}
        className="flex items-center gap-1.5"
      >
        {Array.from({ length: safeTotal }).map((_, idx) => {
          const isDone = idx < clampedCurrent;
          const isActive = idx === clampedCurrent;
          return (
            <span
              key={idx}
              aria-hidden="true"
              className={`h-2.5 flex-1 rounded-full transition-all duration-200 ${
                isDone
                  ? 'bg-[var(--ghost-strong)]'
                  : isActive
                    ? 'bg-[var(--ghost)] shadow-[var(--focus-halo)]'
                    : 'border border-dashed border-[var(--border)] bg-[var(--surface-2)]'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
};
