import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Loader2, Mic, Send, Square, Volume2, VolumeX, X } from 'lucide-react';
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
import { useSpeechPlayback } from './SpeechToggleButton';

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
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState<VoiceAnswerResult | null>(null);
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
    setProcessing(true);
    try {
      const answer = await askVoiceQuestion({
        question: clean,
        lang,
        profile,
        schemes,
      });
      setResult(answer);
      if (Object.keys(answer.extractedFields).length > 0 && onApplyExtractedFields) {
        await onApplyExtractedFields(answer.extractedFields);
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
    setListening(true);
    const capture = startVoiceCapture(lang);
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

  return (
    <div
      className={`rounded-3xl border border-[#D8D1C4] bg-white shadow-sm ${
        compact ? 'p-4 sm:p-5 space-y-3' : 'p-5 sm:p-6 space-y-4'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-stone-900">{t.voice.panelTitle}</h2>
          {!compact && <p className="mt-0.5 text-xs sm:text-sm text-stone-600">{t.voice.panelSubtitle}</p>}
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
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-[#E3DDD1] text-stone-600 hover:bg-[#EFECE4] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Primary Tap-to-Speak + Text Question Row */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <button
          type="button"
          onClick={handleMicToggle}
          disabled={processing}
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-bold transition whitespace-nowrap shrink-0 disabled:opacity-50 ${
            listening
              ? 'bg-[#9F1239] text-white hover:bg-[#881337]'
              : 'bg-[#0F4C3A] text-white hover:bg-[#0A382A]'
          }`}
        >
          {listening ? <Square className="h-4 w-4 animate-pulse" /> : <Mic className="h-4 w-4" />}
          <span>{listening ? t.voice.stopListening : t.voice.startListening}</span>
        </button>

        <div className="flex flex-1 gap-2">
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
            className="min-h-[48px] min-w-0 flex-1 rounded-2xl border border-[#D8D1C4] bg-[#F8F6F2] px-4 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#0F4C3A] focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            disabled={!question.trim() || processing || listening}
            onClick={() => void submitQuestion(question)}
            aria-label={t.voice.sendQuestion}
            className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            {processing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">{t.voice.sendQuestion}</span>
          </button>
        </div>
      </div>

      {processing && (
        <div className="flex items-center gap-2 rounded-xl bg-[#EAF3EF] border border-[#C5DDD3] px-4 py-2.5 text-xs font-semibold text-[#0A3528]">
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          <span>{t.voice.answeringVoice}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-[#E6D3AE] bg-[#FBF5E8] px-4 py-2.5 text-xs sm:text-sm text-[#5D3608]">
          {errorMsg}
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-[#C5DDD3] bg-[#F3F8F6] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#0F4C3A]">{t.voice.answerLabel}</span>
            <button
              type="button"
              disabled={!speechEnabled}
              onClick={() =>
                toggleSpeakText('voice_qa_answer', result.answerText, lang, { slow: slowSpeech })
              }
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-45 ${
                playingAnswer
                  ? 'border-[#C8848E] bg-[#FDF2F4] text-[#881337]'
                  : 'border-[#C5DDD3] bg-white text-[#0F4C3A] hover:bg-[#EAF3EF]'
              }`}
            >
              {playingAnswer ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span>{playingAnswer ? t.voice.stopAnswer : t.voice.replayAnswer}</span>
            </button>
          </div>
          <p className="text-sm sm:text-base text-stone-900 leading-relaxed">{result.answerText}</p>
          {result.quotaNotice && (
            <p className="text-xs text-[#693D09] bg-[#FBF5E8] border border-[#E6D3AE] rounded-xl px-3 py-1.5">
              {result.quotaNotice}
            </p>
          )}
          {onViewResults && (
            <button
              type="button"
              onClick={onViewResults}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#0F4C3A] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A382A]"
            >
              <span>{t.voice.viewMatchedSchemes}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
