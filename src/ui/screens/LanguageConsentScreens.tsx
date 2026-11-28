import React from 'react';
import { ArrowRight, CheckCircle2, Lock, ShieldCheck, Volume2, VolumeX } from 'lucide-react';
import type { LanguageCode } from '../../engine/types';
import { getDict } from '../../i18n';
import { speakText } from '../../voice/speech';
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
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wide text-[#0F4C3A]">
              {t.app.name}
            </p>
            <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance">
              {t.language.title}
            </h1>
            <p className="text-sm text-stone-600 flex items-center gap-2">
              {speechEnabled ? (
                <Volume2 className="h-4 w-4 shrink-0 text-[#0F4C3A]" />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0 text-stone-400" />
              )}
              <span>{t.language.subtitle}</span>
            </p>
          </div>
          {onToggleSpeech && (
            <button
              type="button"
              onClick={onToggleSpeech}
              aria-pressed={speechEnabled}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                speechEnabled
                  ? playback.speaking
                    ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white hover:bg-[#0A382A]'
                    : 'border-[#C5DDD3] bg-[#EAF3EF] text-[#0F4C3A] hover:bg-[#DCECE5]'
                  : 'border-[#E3DDD1] bg-[#EFECE4] text-stone-600 hover:bg-[#E5E0D5]'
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
                className={`flex min-h-[68px] w-full items-center justify-between rounded-2xl border px-5 py-4 text-left transition active:scale-[0.99] ${
                  active
                    ? 'border-[#0F4C3A] bg-[#EAF3EF] text-[#0A3528] ring-2 ring-[#0F4C3A]/15'
                    : 'border-[#E3DDD1] bg-white text-stone-900 hover:border-[#CFC8B9] hover:bg-[#FAF8F4]'
                }`}
              >
                <div>
                  <div className="text-xl font-bold">{opt.native}</div>
                  <div className="text-xs text-stone-500">{opt.sub}</div>
                </div>
                <div className="flex items-center gap-3">
                  {speechEnabled && (
                    <Volume2 className={`h-5 w-5 ${active ? 'text-[#0F4C3A]' : 'text-stone-400'}`} />
                  )}
                  {active && <CheckCircle2 className="h-6 w-6 text-[#0F4C3A]" />}
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onContinue}
          className="mt-6 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[#0F4C3A] px-6 py-3 text-base font-semibold text-white transition hover:bg-[#0A382A] active:scale-[0.99]"
        >
          <span>{t.language.continue}</span>
          <ArrowRight className="h-5 w-5" />
        </button>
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
    <div className="mx-auto max-w-2xl px-4 py-8 sm:py-12">
      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance">
            {t.consent.title}
          </h1>
          <ShieldCheck className="h-9 w-9 shrink-0 text-[#0F4C3A]" />
        </div>

        <div className="mt-5 flex items-center gap-2">
          <SpeechToggleButton
            speechId="consent_body"
            text={consentSpeech}
            lang={lang}
            slowSpeech={slowSpeech}
            className="min-h-[48px] flex-1 rounded-2xl border-[#C5DDD3] bg-[#EAF3EF] px-4 py-3 text-sm text-[#0A3528] hover:bg-[#DCECE5]"
          />
          {onToggleSpeech && (
            <button
              type="button"
              onClick={onToggleSpeech}
              aria-pressed={speechEnabled}
              className={`inline-flex min-h-[48px] items-center gap-1.5 rounded-2xl border px-4 py-3 text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                speechEnabled
                  ? playback.speaking
                    ? 'border-[#0F4C3A] bg-[#0F4C3A] text-white hover:bg-[#0A382A]'
                    : 'border-[#E3DDD1] bg-white text-[#0F4C3A] hover:bg-[#FAF8F4]'
                  : 'border-[#D8D1C4] bg-[#EFECE4] text-stone-700 hover:bg-[#E5E0D5]'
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

        <div className="mt-6 space-y-4 text-base leading-relaxed text-stone-800">
          <div className="flex items-start gap-3 rounded-2xl bg-[#F8F6F2] p-4 border border-[#E3DDD1]">
            <Lock className="mt-1 h-5 w-5 shrink-0 text-stone-700" />
            <p>{t.consent.body1}</p>
          </div>
          <div className="flex items-start gap-3 rounded-2xl bg-[#EAF3EF] p-4 border border-[#C5DDD3]">
            <ShieldCheck className="mt-1 h-5 w-5 shrink-0 text-[#0F4C3A]" />
            <p className="font-semibold text-[#0A3528]">{t.consent.body2}</p>
          </div>
          <p className="text-sm text-stone-600">{t.consent.body3}</p>
          <p className="text-sm text-stone-600">{t.consent.sensitiveLine}</p>
        </div>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[52px] rounded-2xl border border-[#D8D1C4] bg-white px-5 py-3 text-base font-semibold text-stone-700 transition hover:bg-[#FAF8F4] sm:w-1/3"
          >
            {t.consent.decline}
          </button>
          <button
            type="button"
            onClick={onAccept}
            className="flex min-h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0F4C3A] px-6 py-3 text-base font-semibold text-white transition hover:bg-[#0A382A] active:scale-[0.99]"
          >
            <CheckCircle2 className="h-5 w-5" />
            <span>{t.consent.accept}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
