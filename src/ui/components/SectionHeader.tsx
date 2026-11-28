import React from 'react';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  kicker?: string;
  action?: React.ReactNode;
  as?: 'h1' | 'h2' | 'h3';
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  kicker,
  action,
  as = 'h2',
  className = '',
}) => {
  const HeadingTag = as;
  const headingSize =
    as === 'h1'
      ? 'text-[1.75rem] sm:text-[2.25rem] leading-[1.18]'
      : as === 'h2'
        ? 'text-[1.375rem] sm:text-[1.625rem] leading-[1.24]'
        : 'text-[1.125rem] sm:text-[1.25rem] leading-[1.3]';

  return (
    <div className={`space-y-2.5 ${className}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1 max-w-2xl">
          {kicker && (
            <p className="text-xs font-semibold tracking-wide text-[var(--ys-green-ink)]">
              {kicker}
            </p>
          )}
          <HeadingTag
            className={`font-serif font-semibold tracking-tight text-[var(--ys-ink)] ${headingSize}`}
          >
            {title}
          </HeadingTag>
          {subtitle && (
            <p className="text-sm sm:text-base text-[var(--ys-muted)] leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="ys-kantha-line" aria-hidden="true" />
    </div>
  );
};
