import React from 'react';
import { Mic, MicOff } from 'lucide-react';

export interface MicOrbProps {
  listening: boolean;
  onPress: () => void;
  label: string;
  secondaryLabel?: string;
  listeningLabel?: string;
  disabled?: boolean;
  ambientLight?: boolean;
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
  ambientLight = false,
  className = '',
}) => {
  return (
    <div className={`flex flex-col items-center text-center ${className}`}>
      <div className="relative flex items-center justify-center p-4">
        {/* Very subtle radial ghost-green light (max 8% opacity), behind Home mic orb only */}
        {ambientLight && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-24 rounded-full ys-orb-radial-light"
          />
        )}

        {/* Soft pulsing ring using --ghost-dim */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-1 rounded-full border-2 border-[var(--ghost-dim)] bg-[var(--ghost-dim)] ${
            listening ? 'ys-orb-ring-fast' : 'ys-orb-ring'
          }`}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-3 rounded-full border border-[var(--ghost-dim)]"
        />

        <button
          type="button"
          onClick={onPress}
          disabled={disabled}
          aria-pressed={listening}
          aria-label={listening ? (listeningLabel ?? label) : label}
          className={`relative z-10 flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-full border-2 border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)] transition duration-150 hover:bg-[var(--ghost-strong)] hover:border-[var(--ghost-strong)] active:scale-[0.96] disabled:opacity-50 cursor-pointer ${
            listening ? 'bg-[var(--ghost-strong)] border-[var(--ghost-strong)] shadow-[var(--ghost-glow)]' : 'shadow-[var(--ghost-glow)]'
          }`}
        >
          {listening ? (
            <MicOff className="h-9 w-9 sm:h-10 sm:w-10 stroke-[1.85]" />
          ) : (
            <Mic className="h-9 w-9 sm:h-10 sm:w-10 stroke-[1.85]" />
          )}
        </button>
      </div>

      {/* Live waveform bars in --ghost while listening */}
      <div
        aria-hidden="true"
        className={`relative z-10 mt-1 flex h-6 items-center justify-center gap-1.5 transition-opacity duration-200 ${
          listening ? 'opacity-100' : 'opacity-45'
        }`}
      >
        {WAVE_DELAYS.map((delay, idx) => (
          <span
            key={idx}
            style={listening ? { animationDelay: delay } : undefined}
            className={`w-1 rounded-full transition-all ${
              listening
                ? 'h-5 bg-[var(--ghost)] ys-wave-bar'
                : idx === 2
                  ? 'h-3.5 bg-[var(--ghost)]/60'
                  : idx === 1 || idx === 3
                    ? 'h-2.5 bg-[var(--ghost)]/45'
                    : 'h-1.5 bg-[var(--ghost)]/30'
            }`}
          />
        ))}
      </div>

      <p className="relative z-10 mt-2 font-serif text-lg sm:text-xl font-semibold text-[var(--text)]">
        {listening ? (listeningLabel ?? label) : label}
      </p>
      {secondaryLabel && !listening && (
        <p className="relative z-10 mt-0.5 text-sm font-medium text-[var(--text-muted)]">
          {secondaryLabel}
        </p>
      )}
    </div>
  );
};
