import React from 'react';
import { ArrowRight, CheckCircle2, Lock, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import type { LanguageCode } from '../../engine/types';
import { getDict } from '../../i18n';
import { speakText } from '../../voice/speech';
import { Button } from '../components/Button';
import { SpeechToggleButton, useSpeechPlayback } from '../components/SpeechToggleButton';

interface LanguageScreenProps {
  currentLang: LanguageCode;
  speechEnabled?: boolean;
  onToggleSpeech?: () => void;
  onSelectLanguage: (lang: LanguageCode) => void;
  onContinue: () => void;
}

export const LanguageScreen: React.FC<LanguageScreenProps> = ({
  currentLang,
  speechEnabled = true,
  onToggleSpeech,
  onSelectLanguage,
  onContinue,
}) => {
  const t = getDict(currentLang);
  const playback = useSpeechPlayback();

  const options: Array<{ code: LanguageCode; native: string; sub: string; sampleAudio: string }> = [
    { code: 'bn', native: 'বাংলা', sub: 'West Bengal & Barak Valley', sampleAudio: 'বাংলা ভাষা নির্বাচন করা হয়েছে' },
    { code: 'as', native: 'অসমীয়া', sub: 'Assam', sampleAudio: 'অসমীয়া ভাষা বাছনি কৰা হৈছে' },
    { code: 'hi', native: 'हिन्दी', sub: 'Hindi', sampleAudio: 'हिंदी भाषा चुनी गई है' },
    { code: 'ne', native: 'नेपाली', sub: 'Darjeeling, Dooars & Assam', sampleAudio: 'नेपाली भाषा छानिएको छ' },
    { code: 'en', native: 'English', sub: 'English', sampleAudio: 'English language selected' },
  ];

  const handleTap = (opt: (typeof options)[number]) => {
    onSelectLanguage(opt.code);
    speakText(opt.sampleAudio, opt.code, { id: `lang_${opt.code}` });
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12 ys-fade-up">
      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] shadow-[var(--ys-shadow-card)]">
        <div className="ys-gamosa-strip rounded-t-[19px]" aria-hidden="true" />
        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[var(--ys-green-ink)]">
                <svg viewBox="0 0 28 28" fill="none" aria-hidden="true" className="h-5 w-5 shrink-0">
                  <rect x="2.5" y="2.5" width="23" height="23" rx="7" stroke="currentColor" strokeWidth="1.75" />
                  <path
                    d="M8.5 16.5C8.5 12 11.5 9 16.5 8.5C16.5 13.5 13.5 16.5 8.5 16.5Z"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle cx="19" cy="19" r="2.2" fill="var(--ghost)" />
                </svg>
                <span>{t.app.name}</span>
              </p>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--ys-ink)] text-balance leading-snug">
                {t.language.title}
              </h1>
              <p className="text-sm text-[var(--ys-muted)] flex items-center gap-2">
                {speechEnabled ? (
                  <Volume2 className="h-4 w-4 shrink-0 text-[var(--ys-green-ink)]" />
                ) : (
                  <VolumeX className="h-4 w-4 shrink-0 text-[var(--ys-muted)]" />
                )}
                <span>{t.language.subtitle}</span>
              </p>
            </div>
            {onToggleSpeech && (
              <button
                type="button"
                onClick={onToggleSpeech}
                aria-pressed={speechEnabled}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  speechEnabled
                    ? playback.speaking
                      ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)] hover:bg-[var(--ghost-strong)]'
                      : 'border-[var(--ys-sage-border)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                    : 'border-[var(--ys-border)] bg-[var(--ys-well)] text-[var(--ys-muted)]'
                }`}
              >
                {speechEnabled ? (
                  <Volume2 className={`h-4 w-4 ${playback.speaking ? 'animate-pulse' : ''}`} />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
                <span>
                  {speechEnabled
                    ? playback.speaking
                      ? t.settings.muteSpeech
                      : t.settings.speechOn
                    : t.settings.speechOff}
                </span>
              </button>
            )}
          </div>

          <div className="mt-6 grid gap-3">
            {options.map((opt) => {
              const active = currentLang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => handleTap(opt)}
                  aria-pressed={active}
                  className={`flex min-h-[68px] w-full items-center justify-between gap-3 rounded-[16px] border px-5 py-4 text-left transition active:scale-[0.99] cursor-pointer ${
                    active
                      ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)] text-[var(--ys-green-ink)]'
                      : 'border-[var(--ys-border)] bg-[var(--ys-paper)] text-[var(--ys-ink)] hover:border-[var(--ys-green-ink)]/40 hover:bg-[var(--ys-well)]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-serif text-xl font-semibold text-[var(--ys-ink)]">
                      {opt.native}
                    </div>
                    <div className="text-xs text-[var(--ys-muted)]">{opt.sub}</div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {speechEnabled && (
                      <Volume2
                        className={`h-5 w-5 ${active ? 'text-[var(--ys-green-ink)]' : 'text-[var(--ys-muted)]'}`}
                      />
                    )}
                    {active && <CheckCircle2 className="h-6 w-6 text-[var(--ys-green-ink)]" />}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="sticky bottom-[calc(16px+env(safe-area-inset-bottom,0px))] md:bottom-4 z-20 mt-6">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={onContinue}
              rightIcon={<ArrowRight className="h-5 w-5 stroke-[2]" />}
              className="shadow-[var(--ghost-glow)] ring-4 ring-[var(--surface-1)]"
            >
              {t.language.continue}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface ConsentScreenProps {
  lang: LanguageCode;
  slowSpeech: boolean;
  speechEnabled?: boolean;
  onToggleSpeech?: () => void;
  onAccept: () => void;
  onBack: () => void;
}

export const ConsentScreen: React.FC<ConsentScreenProps> = ({
  lang,
  slowSpeech,
  speechEnabled = true,
  onToggleSpeech,
  onAccept,
  onBack,
}) => {
  const t = getDict(lang);
  const playback = useSpeechPlayback();
  const consentSpeech = `${t.consent.title}. ${t.consent.body1} ${t.consent.body2} ${t.consent.body3} ${t.consent.sensitiveLine}`;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12 ys-fade-up">
      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] shadow-[var(--ys-shadow-card)]">
        <div className="ys-gamosa-strip rounded-t-[19px]" aria-hidden="true" />
        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--ys-ink)] text-balance leading-snug">
              {t.consent.title}
            </h1>
            <ShieldCheck className="h-9 w-9 shrink-0 text-[var(--ys-green-ink)] stroke-[1.75]" aria-hidden="true" />
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <SpeechToggleButton
              speechId="consent_body"
              text={consentSpeech}
              lang={lang}
              slowSpeech={slowSpeech}
              className="min-h-[48px] flex-1 rounded-[14px] border-[var(--ys-sage-border)] bg-[var(--ys-sage)] px-4 py-3 text-sm text-[var(--ys-green-ink)]"
            />
            {onToggleSpeech && (
              <button
                type="button"
                onClick={onToggleSpeech}
                aria-pressed={speechEnabled}
                className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-[14px] border px-4 py-3 text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  speechEnabled
                    ? playback.speaking
                      ? 'border-[var(--ghost)] bg-[var(--ghost)] text-[var(--on-ghost)]'
                      : 'border-[var(--ys-border)] bg-[var(--ys-paper)] text-[var(--ys-green-ink)] hover:bg-[var(--ys-well)]'
                    : 'border-[var(--ys-border)] bg-[var(--ys-well)] text-[var(--ys-muted)]'
                }`}
              >
                {speechEnabled ? (
                  <Volume2 className={`h-4 w-4 ${playback.speaking ? 'animate-pulse' : ''}`} />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
                <span>
                  {speechEnabled
                    ? playback.speaking
                      ? t.settings.muteSpeech
                      : t.settings.speechOn
                    : t.settings.speechOff}
                </span>
              </button>
            )}
          </div>

          <div className="mt-6 space-y-4 text-base leading-relaxed text-[var(--ys-ink)]">
            <div className="flex items-start gap-3 rounded-[16px] bg-[var(--ys-paper)] p-4 border border-[var(--ys-border)]">
              <Lock className="mt-1 h-5 w-5 shrink-0 text-[var(--ys-muted)]" aria-hidden="true" />
              <p>{t.consent.body1}</p>
            </div>
            <div className="flex items-start gap-3 rounded-[16px] bg-[var(--ys-sage)] p-4 border border-[var(--ys-sage-border)]">
              <ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-[var(--ys-green-ink)]" aria-hidden="true" />
              <p className="font-semibold text-[var(--ys-green-ink)]">{t.consent.body2}</p>
            </div>
            <p className="text-sm text-[var(--ys-muted)]">{t.consent.body3}</p>
            <p className="text-sm text-[var(--ys-muted)]">{t.consent.sensitiveLine}</p>
          </div>

          <div className="sticky bottom-[calc(16px+env(safe-area-inset-bottom,0px))] md:bottom-4 z-20 mt-8">
            <Button
              variant="primary"
              size="lg"
              fullWidth
              onClick={onAccept}
              leftIcon={<CheckCircle2 className="h-5 w-5 stroke-[2]" />}
              className="shadow-[var(--ghost-glow)] ring-4 ring-[var(--surface-1)]"
            >
              {t.consent.accept}
            </Button>
          </div>
          <div className="mt-2.5">
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              onClick={onBack}
            >
              {t.consent.decline}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
