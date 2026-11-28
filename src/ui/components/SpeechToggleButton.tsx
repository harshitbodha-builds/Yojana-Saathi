import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { LanguageCode } from '../../engine/types';
import { getDict } from '../../i18n';
import {
  getSpeechPlaybackState,
  subscribeSpeechState,
  toggleSpeakText,
  type SpeechPlaybackState,
} from '../../voice/speech';

export function useSpeechPlayback(): SpeechPlaybackState {
  const [state, setState] = useState<SpeechPlaybackState>(() => getSpeechPlaybackState());

  useEffect(() => {
    return subscribeSpeechState(setState);
  }, []);

  return state;
}

interface SpeechToggleButtonProps {
  speechId: string;
  text: string;
  lang: LanguageCode;
  slowSpeech?: boolean;
  label?: string;
  muteLabel?: string;
  compact?: boolean;
  className?: string;
  ariaLabel?: string;
}

export const SpeechToggleButton: React.FC<SpeechToggleButtonProps> = ({
  speechId,
  text,
  lang,
  slowSpeech,
  label,
  muteLabel,
  compact = false,
  className = '',
  ariaLabel,
}) => {
  const t = getDict(lang);
  const playback = useSpeechPlayback();
  const isPlayingThis = playback.speaking && playback.activeId === speechId;
  const idleLabel = label ?? t.consent.listenBtn;
  const activeLabel = muteLabel ?? t.settings.muteSpeech;

  return (
    <button
      type="button"
      disabled={!playback.enabled}
      onClick={() => toggleSpeakText(speechId, text, lang, { slow: slowSpeech })}
      aria-pressed={isPlayingThis}
      aria-label={ariaLabel ?? (isPlayingThis ? activeLabel : idleLabel)}
      className={`inline-flex items-center justify-center gap-1.5 rounded-[12px] border transition disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer ${
        compact ? 'min-h-[40px] min-w-[40px] px-2.5' : 'min-h-[44px] px-3 py-2 text-xs font-semibold'
      } ${
        isPlayingThis
          ? 'border-[var(--ghost)] bg-[var(--ghost-dim)] text-[var(--ghost)] shadow-[var(--focus-halo)]'
          : 'border-[var(--border)] bg-[var(--surface-1)] text-[var(--ghost)] hover:bg-[var(--surface-2)] hover:border-[var(--ghost-border)]'
      } ${className}`}
    >
      {isPlayingThis ? <VolumeX className="h-4 w-4 shrink-0" /> : <Volume2 className="h-4 w-4 shrink-0" />}
      {!compact && <span>{playback.enabled ? (isPlayingThis ? activeLabel : idleLabel) : t.settings.speechOff}</span>}
    </button>
  );
};
