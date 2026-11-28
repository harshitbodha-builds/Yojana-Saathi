import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Mic, Send, Square, Volume2, VolumeX, X } from 'lucide-react';
import type { CitizenProfile, LanguageCode, Scheme } from '../../engine/types';
import { getDict } from '../../i18n';
import {
  isVoiceInputAvailable,
  speakText,
  startVoiceCapture,
  stopSpeaking,
  toggleSpeakText,
} from '../../voice/speech';
import { askVoiceQuestion, type VoiceAnswerResult } from '../../voice/voiceAssistant';
import { Button } from './Button';
import { useSpeechPlayback } from './SpeechToggleButton';
import { VoiceTranscriptBubble, type VoiceBubbleState } from './VoiceTranscriptBubble';

interface VoiceAnswerPanelProps {
  lang: LanguageCode;
  slowSpeech: boolean;
  speechEnabled: boolean;
  profile: CitizenProfile;
  schemes: Scheme[];
  onApplyExtractedFields?: (fields: Record<string, unknown>) => Promise<void> | void;
  onViewResults?: () => void;
  onClose?: () => void;
  compact?: boolean;
}

export const VoiceAnswerPanel: React.FC<VoiceAnswerPanelProps> = ({
  lang,
  slowSpeech,
  speechEnabled,
  profile,
  schemes,
  onApplyExtractedFields,
  onViewResults,
  onClose,
  compact = false,
}) => {
  const t = getDict(lang);
  const playback = useSpeechPlayback();
  const [question, setQuestion] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<VoiceAnswerResult | null>(null);
  const [detectedFields, setDetectedFields] = useState<Record<string, unknown>>({});
  const captureStopRef = useRef<(() => void) | null>(null);
  const captureCancelRef = useRef<(() => void) | null>(null);

  const voiceAvailable = isVoiceInputAvailable();
  const playingAnswer = playback.speaking && playback.activeId === 'voice_qa_answer';

  useEffect(() => {
    return () => {
      captureCancelRef.current?.();
      captureStopRef.current = null;
      captureCancelRef.current = null;
    };
  }, []);

  const submitQuestion = async (rawQuestion: string) => {
    const clean = rawQuestion.trim();
    if (!clean) return;
    setErrorMsg('');
    setLiveTranscript(clean);
    setProcessing(true);
    try {
      const answer = await askVoiceQuestion({
        question: clean,
        lang,
        profile,
        schemes,
      });
      setResult(answer);
      const extracted = answer.extractedFields ?? {};
      setDetectedFields(extracted);
      if (Object.keys(extracted).length > 0 && onApplyExtractedFields) {
        await onApplyExtractedFields(extracted);
      }
      if (speechEnabled && answer.answerText) {
        speakText(answer.answerText, lang, {
          id: 'voice_qa_answer',
          slow: slowSpeech,
        });
      }
    } catch {
      setErrorMsg(t.interview.sayAgain);
    } finally {
      setProcessing(false);
    }
  };

  const handleMicToggle = async () => {
    setErrorMsg('');
    if (listening) {
      captureStopRef.current?.();
      return;
    }
    if (!voiceAvailable) {
      setErrorMsg(t.voice.micUnavailable);
      return;
    }
    stopSpeaking();
    setLiveTranscript('');
    setListening(true);
    const capture = startVoiceCapture(lang, {
      onInterim: (interim) => setLiveTranscript(interim),
    });
    captureStopRef.current = capture.stop;
    captureCancelRef.current = capture.cancel;
    try {
      const res = await capture.promise;
      captureStopRef.current = null;
      captureCancelRef.current = null;
      setListening(false);
      if (!res.transcript || res.lowConfidence) {
        setErrorMsg(t.interview.sayAgain);
        if (speechEnabled) {
          speakText(t.interview.sayAgain, lang, { slow: slowSpeech });
        }
        return;
      }
      setQuestion(res.transcript);
      setLiveTranscript(res.transcript);
      await submitQuestion(res.transcript);
    } catch (err) {
      captureStopRef.current = null;
      captureCancelRef.current = null;
      setListening(false);
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'MIC_PERMISSION_DENIED') {
        setErrorMsg(t.voice.micDenied);
      } else {
        setErrorMsg(t.interview.sayAgain);
      }
    }
  };

  const bubbleState: VoiceBubbleState = listening
    ? 'listening'
    : processing
      ? 'processing'
      : errorMsg
        ? 'error'
        : 'idle';

  const handleEditDetectedField = (fieldId: string, newValue: unknown) => {
    setDetectedFields((prev) => ({ ...prev, [fieldId]: newValue }));
    if (onApplyExtractedFields) {
      void onApplyExtractedFields({ [fieldId]: newValue });
    }
  };

  const handleRemoveDetectedField = (fieldId: string) => {
    setDetectedFields((prev) => {
      const next = { ...prev };
      delete next[fieldId];
      return next;
    });
  };

  return (
    <div
      className={`rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] shadow-[var(--ys-shadow-card)] ${
        compact ? 'p-4 sm:p-5 space-y-3.5' : 'p-5 sm:p-6 space-y-4'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg sm:text-xl font-semibold text-[var(--ys-ink)] leading-snug">
            {t.voice.panelTitle}
          </h2>
          {!compact && (
            <p className="mt-1 text-xs sm:text-sm text-[var(--ys-muted)]">
              {t.voice.panelSubtitle}
            </p>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={() => {
              captureCancelRef.current?.();
              stopSpeaking();
              onClose();
            }}
            aria-label="Close"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-paper)] text-[var(--ys-muted)] hover:bg-[var(--ys-well)] hover:text-[var(--ys-ink)] shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4 stroke-[1.85]" />
          </button>
        )}
      </div>

      {/* Live Speech Bubble + Offline Notice + Editable Extracted Chips */}
      <VoiceTranscriptBubble
        lang={lang}
        state={bubbleState}
        transcript={liveTranscript}
        errorMessage={errorMsg}
        processingText={t.voice.answeringVoice}
        detectedFields={detectedFields}
        onEditField={handleEditDetectedField}
        onRemoveField={handleRemoveDetectedField}
      />

      {/* Spoken Answer Card */}
      {result && (
        <div className="rounded-[16px] border border-[var(--ys-sage-border)] bg-[var(--ys-sage)]/55 p-4 space-y-3 ys-fade-up">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[var(--ys-green-ink)]">
              {t.voice.answerLabel}
            </span>
            <button
              type="button"
              disabled={!speechEnabled}
              onClick={() =>
                toggleSpeakText('voice_qa_answer', result.answerText, lang, { slow: slowSpeech })
              }
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-45 cursor-pointer ${
                playingAnswer
                  ? 'border-[var(--ghost)] bg-[var(--ghost-dim)] text-[var(--ghost)] shadow-[var(--focus-halo)]'
                  : 'border-[var(--ghost-border)] bg-[var(--surface-1)] text-[var(--ghost)] hover:bg-[var(--surface-2)]'
              }`}
            >
              {playingAnswer ? (
                <VolumeX className="h-3.5 w-3.5 stroke-[1.85]" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 stroke-[1.85]" />
              )}
              <span>{playingAnswer ? t.voice.stopAnswer : t.voice.replayAnswer}</span>
            </button>
          </div>
          <p className="text-sm sm:text-base text-[var(--ys-ink)] leading-relaxed">
            {result.answerText}
          </p>
          {result.quotaNotice && (
            <p className="text-xs text-[var(--ys-amber-ink)] bg-[var(--ys-marigold-soft)] border border-[var(--ys-marigold-border)] rounded-[12px] px-3 py-2">
              {result.quotaNotice}
            </p>
          )}
        </div>
      )}

      {/* Text Question Input Row */}
      <div className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && question.trim() && !processing) {
              void submitQuestion(question);
            }
          }}
          placeholder={t.voice.inputPlaceholder}
          className="min-h-[48px] min-w-0 flex-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
        />
        <Button
          variant="secondary"
          size="md"
          disabled={!question.trim() || processing || listening}
          onClick={() => void submitQuestion(question)}
          aria-label={t.voice.sendQuestion}
          leftIcon={<Send className="h-4 w-4 stroke-[1.85]" />}
          className="shrink-0"
        >
          <span className="hidden sm:inline">{t.voice.sendQuestion}</span>
        </Button>
      </div>

      {/* Bottom Thumb Zone: Big Marigold Primary CTA (View Schemes when ready, or Tap to Speak) */}
      <div className="space-y-2.5 pt-1">
        {listening ? (
          <button
            type="button"
            onClick={handleMicToggle}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[14px] border border-[var(--ghost-strong)] bg-[var(--ghost-strong)] px-5 py-3 text-base font-semibold text-[var(--on-ghost)] shadow-[var(--ghost-glow)] transition hover:bg-[var(--ghost)] cursor-pointer"
          >
            <Square className="h-4 w-4 animate-pulse stroke-[2]" />
            <span>{t.voice.stopListening}</span>
          </button>
        ) : (
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={processing}
            onClick={handleMicToggle}
            leftIcon={<Mic className="h-5 w-5 stroke-[2]" />}
          >
            {t.voice.startListening}
          </Button>
        )}

        {onViewResults && result && (
          <Button
            variant="secondary"
            size="md"
            fullWidth
            onClick={onViewResults}
            rightIcon={<ArrowRight className="h-4 w-4 stroke-[2]" />}
          >
            {t.voice.viewMatchedSchemes}
          </Button>
        )}
      </div>
    </div>
  );
};
