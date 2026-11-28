import React from 'react';

export type EmptyIllustration = 'folder' | 'document' | 'search' | 'office';

export interface EmptyStateProps {
  illustration?: EmptyIllustration;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

function LineIllustration({ kind }: { kind: EmptyIllustration }) {
  if (kind === 'document') {
    return (
      <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" className="h-16 w-16 mx-auto">
        <circle cx="36" cy="36" r="32" fill="var(--ys-well)" stroke="var(--ys-border)" strokeWidth="1.5" />
        <path
          d="M24 19H40L48 27V51C48 52.1 47.1 53 46 53H24C22.9 53 22 52.1 22 51V21C22 19.9 22.9 19 24 19Z"
          fill="var(--ys-surface)"
          stroke="var(--ys-green-ink)"
          strokeWidth="1.75"
          strokeLinejoin="round"
        />
        <path d="M40 19V27H48" stroke="var(--ys-green-ink)" strokeWidth="1.75" strokeLinejoin="round" />
        <circle cx="35" cy="40" r="7" fill="var(--ys-sage)" stroke="var(--ys-green-ink)" strokeWidth="1.5" />
        <path d="M31.8 40.2L34.2 42.5L38.6 37.8" stroke="var(--ys-green-ink)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  if (kind === 'search') {
    return (
      <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" className="h-16 w-16 mx-auto">
        <circle cx="36" cy="36" r="32" fill="var(--ys-well)" stroke="var(--ys-border)" strokeWidth="1.5" />
        <circle cx="33" cy="33" r="11" fill="var(--ys-surface)" stroke="var(--ys-green-ink)" strokeWidth="1.85" />
        <path d="M41.5 41.5L50 50" stroke="var(--ys-marigold)" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M29 33H37" stroke="var(--ys-green-ink)" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="2.5 2.5" />
      </svg>
    );
  }

  if (kind === 'office') {
    return (
      <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" className="h-16 w-16 mx-auto">
        <circle cx="36" cy="36" r="32" fill="var(--ys-well)" stroke="var(--ys-border)" strokeWidth="1.5" />
        <path
          d="M36 18C29.4 18 24 23.4 24 30C24 39 36 52 36 52C36 52 48 39 48 30C48 23.4 42.6 18 36 18Z"
          fill="var(--ys-surface)"
          stroke="var(--ys-green-ink)"
          strokeWidth="1.85"
          strokeLinejoin="round"
        />
        <circle cx="36" cy="30" r="4.5" fill="var(--ys-marigold)" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 72 72" fill="none" aria-hidden="true" className="h-16 w-16 mx-auto">
      <circle cx="36" cy="36" r="32" fill="var(--ys-well)" stroke="var(--ys-border)" strokeWidth="1.5" />
      <path
        d="M20 26C20 24.3 21.3 23 23 23H31L34.5 27H49C50.7 27 52 28.3 52 30V47C52 48.7 50.7 50 49 50H23C21.3 50 20 48.7 20 47V26Z"
        fill="var(--ys-surface)"
        stroke="var(--ys-green-ink)"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M27 38H45" stroke="var(--ys-green-ink)" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="4 4" />
      <circle cx="46" cy="23" r="3.5" fill="var(--ys-marigold)" />
    </svg>
  );
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  illustration = 'folder',
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <div
      className={`rounded-[20px] border border-dashed border-[var(--ys-border)] bg-[var(--ys-surface)] px-6 py-9 text-center shadow-[var(--ys-shadow-flat)] space-y-3 ${className}`}
    >
      <LineIllustration kind={illustration} />
      <div className="space-y-1 max-w-md mx-auto">
        <h3 className="font-serif text-lg sm:text-xl font-semibold text-[var(--ys-ink)]">
          {title}
        </h3>
        {description && (
          <p className="text-sm text-[var(--ys-muted)] leading-relaxed">{description}</p>
        )}
      </div>
      {action && <div className="pt-2 flex justify-center">{action}</div>}
    </div>
  );
};
