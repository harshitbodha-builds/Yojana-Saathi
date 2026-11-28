import React from 'react';

export interface SplashLoaderProps {
  title?: string;
  subtitle?: string;
}

export const SplashLoader: React.FC<SplashLoaderProps> = ({
  title = 'Yojana Saathi',
  subtitle = 'যোজনা সাথী · যোজনা সাথী',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Yojana Saathi"
      className="ys-paper-bg flex min-h-screen flex-col items-center justify-center px-6 text-center text-[var(--ys-ink)]"
    >
      <div className="flex flex-col items-center space-y-5 max-w-xs">
        {/* Craft Emblem */}
        <div className="relative flex h-16 w-16 items-center justify-center rounded-[18px] border border-[var(--ys-border)] bg-[var(--ys-surface)] shadow-[var(--ys-shadow-card)]">
          <svg
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
            className="h-9 w-9 text-[var(--ys-green-ink)]"
          >
            <rect
              x="3.5"
              y="3.5"
              width="29"
              height="29"
              rx="8.5"
              stroke="currentColor"
              strokeWidth="1.75"
            />
            <path
              d="M11 21.5C11 15.8 14.8 12 21 11.4C21 17.6 17.2 21.5 11 21.5Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="24.2" cy="24.2" r="2.6" fill="var(--ys-marigold)" />
          </svg>
        </div>

        <div className="space-y-1.5">
          <p className="font-serif text-2xl font-semibold tracking-tight text-[var(--ys-ink)]">
            {title}
          </p>
          <p className="text-xs font-medium text-[var(--ys-muted)]">{subtitle}</p>
        </div>

        {/* Kantha Stitching Animation Thread */}
        <svg
          viewBox="0 0 140 12"
          fill="none"
          aria-hidden="true"
          className="h-3 w-36"
        >
          <line
            x1="4"
            y1="6"
            x2="136"
            y2="6"
            stroke="var(--ys-border)"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <line
            x1="4"
            y1="6"
            x2="136"
            y2="6"
            stroke="var(--ys-green-ink)"
            strokeWidth="2.4"
            strokeLinecap="round"
            className="ys-stitch-path"
          />
          <circle cx="136" cy="6" r="2.5" fill="var(--ys-marigold)" />
        </svg>
      </div>
    </div>
  );
};
