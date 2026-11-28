import React from 'react';
import { Mic, MicOff } from 'lucide-react';

export interface MicOrbProps {
  listening: boolean;
  onPress: () => void;
  label: string;
  secondaryLabel?: string;
  listeningLabel?: string;
  disabled?: boolean;
  className?: string;
}

const WAVE_DELAYS = ['0ms', '140ms', '280ms', '110ms', '220ms'];

export const MicOrb: React.FC<MicOrbProps> = ({
  listening,
  onPress,
  label,
  secondaryLabel,
  listeningLabel,
  disabled = false,
  className = '',
}) => {
  return (
    <div className={`flex flex-col items-center text-center ${className}`}>
      <div className="relative flex items-center justify-center p-4">
        {/* Soft pulsing ring */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-1 rounded-full border-2 ${
            listening
              ? 'border-[var(--ys-vermilion)]/55 ys-orb-ring-fast'
              : 'border-[var(--ys-marigold)]/55 ys-orb-ring'
          }`}
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-3 rounded-full border ${
            listening
              ? 'border-[var(--ys-vermilion)]/35'
              : 'border-[var(--ys-marigold)]/45'
          }`}
        />

        <button
          type="button"
          onClick={onPress}
          disabled={disabled}
          aria-pressed={listening}
          aria-label={listening ? (listeningLabel ?? label) : label}
          className={`relative z-10 flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-full border-2 transition duration-150 active:scale-[0.96] disabled:opacity-50 cursor-pointer shadow-[0_6px_20px_rgba(232,163,23,0.28)] ${
            listening
              ? 'border-[#9D261B] bg-[var(--ys-vermilion)] text-white shadow-[0_6px_22px_rgba(200,57,43,0.34)]'
              : 'border-[#C7870A] bg-[var(--ys-marigold)] text-[var(--ys-marigold-ink)] hover:bg-[var(--ys-marigold-hover)]'
          }`}
        >
          {listening ? (
            <MicOff className="h-9 w-9 sm:h-10 sm:w-10 stroke-[1.85]" />
          ) : (
            <Mic className="h-9 w-9 sm:h-10 sm:w-10 stroke-[1.85]" />
          )}
        </button>
      </div>

      {/* Live waveform when listening */}
      <div
        aria-hidden="true"
        className={`mt-1 flex h-6 items-center justify-center gap-1.5 transition-opacity duration-200 ${
          listening ? 'opacity-100' : 'opacity-45'
        }`}
      >
        {WAVE_DELAYS.map((delay, idx) => (
          <span
            key={idx}
            style={listening ? { animationDelay: delay } : undefined}
            className={`w-1 rounded-full transition-all ${
              listening
                ? 'h-5 bg-[var(--ys-vermilion)] ys-wave-bar'
                : idx === 2
                  ? 'h-3.5 bg-[var(--ys-green-ink)]/50'
                  : idx === 1 || idx === 3
                    ? 'h-2.5 bg-[var(--ys-green-ink)]/40'
                    : 'h-1.5 bg-[var(--ys-green-ink)]/30'
            }`}
          />
        ))}
      </div>

      <p className="mt-2 font-serif text-lg sm:text-xl font-semibold text-[var(--ys-ink)]">
        {listening ? (listeningLabel ?? label) : label}
      </p>
      {secondaryLabel && !listening && (
        <p className="mt-0.5 text-sm font-medium text-[var(--ys-muted)]">
          {secondaryLabel}
        </p>
      )}
    </div>
  );
};
