import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'green' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--ys-marigold)] text-[var(--ys-marigold-ink)] border border-[#C9890C] hover:bg-[var(--ys-marigold-hover)] shadow-[var(--ys-shadow-flat)]',
  secondary:
    'bg-[var(--ys-surface)] text-[var(--ys-green-ink)] border border-[var(--ys-green-ink)] hover:bg-[var(--ys-sage)] shadow-[var(--ys-shadow-flat)]',
  green:
    'bg-[var(--ys-green)] text-white border border-[var(--ys-green-hover)] hover:bg-[var(--ys-green-hover)] shadow-[var(--ys-shadow-flat)]',
  ghost:
    'bg-transparent text-[var(--ys-ink)] border border-transparent hover:bg-[var(--ys-well)]',
  danger:
    'bg-[var(--ys-vermilion-soft)] text-[var(--ys-vermilion-ink)] border border-[var(--ys-vermilion-border)] hover:opacity-90',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] px-4 py-2 text-sm',
  md: 'min-h-[48px] px-5 py-2.5 text-base',
  lg: 'min-h-[54px] px-6 py-3.5 text-base',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      fullWidth = false,
      leftIcon,
      rightIcon,
      className = '',
      children,
      type = 'button',
      ...props
    },
    ref
  ) => {
    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center gap-2 rounded-[var(--ys-radius-control)] font-semibold transition duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 leading-snug text-center max-w-full shrink-0 cursor-pointer ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${
          fullWidth ? 'w-full' : ''
        } ${className}`}
        {...props}
      >
        {leftIcon && <span className="inline-flex shrink-0 items-center">{leftIcon}</span>}
        <span className="min-w-0 break-words">{children}</span>
        {rightIcon && <span className="inline-flex shrink-0 items-center">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = 'Button';
