import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Loader2,
  Mic,
  Pencil,
  WifiOff,
  X,
} from 'lucide-react';
import type { LanguageCode } from '../../engine/types';
import { getDict } from '../../i18n';
import { FIELDS_CATALOG } from '../../packs/loader';
import { useOnlineStatus } from './OfflineBanner';

export type VoiceBubbleState = 'idle' | 'listening' | 'processing' | 'error';

export interface VoiceTranscriptBubbleProps {
  lang: LanguageCode;
  state: VoiceBubbleState;
  transcript: string;
  errorMessage?: string;
  detectedFields: Record<string, unknown>;
  onEditField: (fieldId: string, newValue: unknown) => void;
  onRemoveField?: (fieldId: string) => void;
  listeningText?: string;
  processingText?: string;
  offlineHintText?: string;
  tapChipHintText?: string;
  className?: string;
}

const WB_DISTRICTS = [
  'Cooch Behar',
  'Kolkata',
  'South 24 Parganas',
  'North 24 Parganas',
  'Birbhum',
  'Murshidabad',
  'Darjeeling',
  'Jalpaiguri',
  'Purulia',
  'Malda',
  'Bankura',
];

const AS_DISTRICTS = [
  'Kamrup',
  'Nagaon',
  'Cachar',
  'Dibrugarh',
  'Barpeta',
  'Jorhat',
  'Sonitpur',
  'Kokrajhar',
  'Tinsukia',
  'Goalpara',
];

const SHORT_FIELD_LABELS: Record<string, Record<LanguageCode, string>> = {
  age: { en: 'Age', bn: 'বয়স', as: 'বয়স', hi: 'उम्र', ne: 'उमेर' },
  district: { en: 'District', bn: 'জেলা', as: 'জিলা', hi: 'जिला', ne: 'जिल्ला' },
  state: { en: 'State', bn: 'রাজ্য', as: 'ৰাজ্য', hi: 'राज्य', ne: 'राज्य' },
  home_state: { en: 'Home state', bn: 'নিজ রাজ্য', as: 'মূল ৰাজ্য', hi: 'गृह राज्य', ne: 'गृह राज्य' },
  occupation: { en: 'Occupation', bn: 'পেশা', as: 'বৃত্তি', hi: 'पेशा', ne: 'पेशा' },
  income_band: { en: 'Annual income', bn: 'বার্ষিক আয়', as: 'বাৰ্ষিক আয়', hi: 'सालाना आय', ne: 'वार्षिक आय' },
  gender: { en: 'Gender', bn: 'লিঙ্গ', as: 'লিংগ', hi: 'लिंग', ne: 'लिङ्ग' },
  marital_status: { en: 'Marital status', bn: 'বৈবাহিক অবস্থা', as: 'বৈবাহিক অৱস্থা', hi: 'वैवाहिक स्थिति', ne: 'वैवाहिक स्थिति' },
  category: { en: 'Category', bn: 'শ্রেণি', as: 'শ্ৰেণী', hi: 'श्रेणी', ne: 'वर्ग' },
  is_student: { en: 'Student', bn: 'ছাত্র/ছাত্রী', as: 'শিক্ষাৰ্থী', hi: 'छात्र', ne: 'विद्यार्थी' },
  owns_land: { en: 'Owns land', bn: 'নিজের জমি', as: 'মাটি আছে', hi: 'जमीन', ne: 'जग्गा' },
  is_disabled: { en: 'Disability', bn: 'প্রতিবন্ধকতা', as: 'দিব্যাংগ', hi: 'दिव्यांगता', ne: 'अपाङ्गता' },
  has_ration_card: { en: 'Ration card', bn: 'রেশন কার্ড', as: 'ৰেচন কাৰ্ড', hi: 'राशन कार्ड', ne: 'रासन कार्ड' },
  has_bank_account: { en: 'Bank account', bn: 'ব্যাঙ্ক অ্যাকাউন্ট', as: 'বেংক একাউণ্ট', hi: 'बैंक खाता', ne: 'बैंक खाता' },
};

export function formatFieldChipValue(
  fieldId: string,
  val: unknown,
  lang: LanguageCode
): string {
  const t = getDict(lang);
  if (val === true) return t.interview.yes;
  if (val === false) return t.interview.no;
  if (val === '__prefer_not_to_say') return t.interview.preferNotToSay;
  if (fieldId === 'state' || fieldId === 'home_state') {
    if (val === 'WB') return t.stateSelect.wb;
    if (val === 'AS') return t.stateSelect.as;
  }
  const fieldText = (
    t.fields as Record<string, { q: string; options?: Record<string, string> }>
  )[fieldId];
  if (fieldText?.options?.[String(val)]) {
    return fieldText.options[String(val)];
  }
  return String(val ?? '');
}

export function formatFieldChipLabel(fieldId: string, lang: LanguageCode): string {
  if (SHORT_FIELD_LABELS[fieldId]?.[lang]) {
    return SHORT_FIELD_LABELS[fieldId][lang];
  }
  const t = getDict(lang);
  const fieldText = (t.fields as Record<string, { q: string }>)[fieldId];
  return (fieldText?.q ?? fieldId.replace(/_/g, ' ')).replace(/\?$/, '');
}

export const VoiceTranscriptBubble: React.FC<VoiceTranscriptBubbleProps> = ({
  lang,
  state,
  transcript,
  errorMessage,
  detectedFields,
  onEditField,
  onRemoveField,
  listeningText,
  processingText,
  offlineHintText,
  tapChipHintText,
  className = '',
}) => {
  const t = getDict(lang);
  const isOnline = useOnlineStatus();
  const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
  const [draftNumber, setDraftNumber] = useState<string>('');
  const [draftText, setDraftText] = useState<string>('');

  const entries = Object.entries(detectedFields).filter(
    ([, val]) => val !== undefined && val !== null && val !== ''
  );

  const showBubble =
    state !== 'idle' || Boolean(transcript) || Boolean(errorMessage) || entries.length > 0;

  const openEditor = (fieldId: string, currentVal: unknown) => {
    if (editingFieldId === fieldId) {
      setEditingFieldId(null);
      return;
    }
    setEditingFieldId(fieldId);
    setDraftNumber(typeof currentVal === 'number' ? String(currentVal) : '35');
    setDraftText(typeof currentVal === 'string' ? currentVal : '');
  };

  const editingDef = editingFieldId
    ? FIELDS_CATALOG.find((f) => f.id === editingFieldId)
    : undefined;
  const editingFieldText = editingFieldId
    ? (
        t.fields as Record<
          string,
          { q: string; options?: Record<string, string> }
        >
      )[editingFieldId]
    : undefined;

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Offline reassurance notice: nothing is lost */}
      {!isOnline && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[14px] border border-[var(--ys-sage-border)] bg-[var(--ys-sage)]/65 px-3.5 py-2.5 text-xs sm:text-sm text-[var(--ys-green-ink)]"
        >
          <WifiOff className="h-4 w-4 mt-0.5 shrink-0 stroke-[1.85]" />
          <span>
            {offlineHintText ?? t.voice.offlineHint}
          </span>
        </div>
      )}

      {showBubble && (
        <div className="relative rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-4 sm:p-5 shadow-[var(--ys-shadow-card)] space-y-3.5 ys-fade-up">
          {/* Status header row inside speech bubble */}
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            {state === 'listening' && (
              <span className="inline-flex items-center gap-2 text-[var(--ys-vermilion-ink)]">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--ys-vermilion)] opacity-65" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--ys-vermilion)]" />
                </span>
                <Mic className="h-3.5 w-3.5 stroke-[2]" />
                <span>{listeningText ?? t.home.listening}</span>
              </span>
            )}

            {state === 'processing' && (
              <span className="inline-flex items-center gap-2 text-[var(--ys-green-ink)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin stroke-[2]" />
                <span>{processingText ?? t.voice.processingVoice}</span>
              </span>
            )}

            {state === 'error' && (
              <span className="inline-flex items-center gap-2 text-[var(--ys-vermilion-ink)]">
                <AlertCircle className="h-4 w-4 shrink-0 stroke-[2]" />
                <span>{errorMessage || t.interview.sayAgain}</span>
              </span>
            )}

            {state === 'idle' && transcript && (
              <span className="text-[var(--ys-muted)]">{t.interview.confirmHeard}</span>
            )}
          </div>

          {/* Large readable speech bubble text */}
          {(transcript || state === 'listening') && (
            <div className="rounded-[16px] border border-dashed border-[var(--ys-green-ink)]/30 bg-[var(--ys-paper)] px-4 py-3.5">
              <p className="font-serif text-lg sm:text-xl leading-relaxed text-[var(--ys-ink)]">
                {transcript ? `“${transcript}”` : '…'}
              </p>
            </div>
          )}

          {/* Friendly error box when no transcript */}
          {state === 'error' && !transcript && errorMessage && (
            <div className="rounded-[14px] border border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)] px-4 py-3 text-sm text-[var(--ys-amber-ink)]">
              {errorMessage}
            </div>
          )}

          {/* Detected Fields as Editable Chips */}
          {entries.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <p className="text-xs font-medium text-[var(--ys-muted)]">
                {tapChipHintText ?? t.voice.tapChipHint}
              </p>

              <div className="flex flex-wrap gap-2">
                {entries.map(([fieldId, val]) => {
                  const isEditing = editingFieldId === fieldId;
                  const label = formatFieldChipLabel(fieldId, lang);
                  const displayVal = formatFieldChipValue(fieldId, val, lang);
                  return (
                    <button
                      key={fieldId}
                      type="button"
                      onClick={() => openEditor(fieldId, val)}
                      aria-expanded={isEditing}
                      className={`inline-flex min-h-[42px] items-center gap-2 rounded-[14px] border px-3 py-1.5 text-sm transition cursor-pointer ${
                        isEditing
                          ? 'border-[var(--ys-green)] bg-[var(--ys-green)] text-white'
                          : 'border-[var(--ys-sage-border)] bg-[var(--ys-sage)]/75 text-[var(--ys-ink)] hover:bg-[var(--ys-sage)]'
                      }`}
                    >
                      <span className="font-medium opacity-85">{label}:</span>
                      <span className="font-bold">{displayVal}</span>
                      <Pencil className="h-3.5 w-3.5 opacity-75 shrink-0 stroke-[1.85]" />
                    </button>
                  );
                })}
              </div>

              {/* Inline Chip Editor */}
              {editingFieldId && (
                <div className="rounded-[16px] border border-[var(--ys-border)] bg-[var(--ys-paper)] p-3.5 space-y-3 ys-fade-up">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--ys-green-ink)]">
                      {formatFieldChipLabel(editingFieldId, lang)}
                    </span>
                    <div className="flex items-center gap-1">
                      {onRemoveField && (
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveField(editingFieldId);
                            setEditingFieldId(null);
                          }}
                          className="min-h-[34px] rounded-[10px] px-2.5 text-xs font-semibold text-[var(--ys-vermilion-ink)] hover:bg-[var(--ys-vermilion-soft)]"
                        >
                          {t.voice.removeChip}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingFieldId(null)}
                        aria-label="Close"
                        className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-[10px] text-[var(--ys-muted)] hover:bg-[var(--ys-well)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* State / Home state editor */}
                  {(editingFieldId === 'state' || editingFieldId === 'home_state') && (
                    <div className="grid grid-cols-2 gap-2">
                      {(['WB', 'AS'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            onEditField(editingFieldId, st);
                            setEditingFieldId(null);
                          }}
                          className="min-h-[44px] rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3 py-2 text-sm font-semibold hover:border-[var(--ys-green)]"
                        >
                          {st === 'WB' ? t.stateSelect.wb : t.stateSelect.as}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* District editor */}
                  {editingFieldId === 'district' && (
                    <div className="space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={draftText}
                          onChange={(e) => setDraftText(e.target.value)}
                          className="min-h-[44px] flex-1 rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3 text-sm text-[var(--ys-ink)] focus:border-[var(--ys-green)] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (draftText.trim()) {
                              onEditField('district', draftText.trim());
                            }
                            setEditingFieldId(null);
                          }}
                          className="min-h-[44px] rounded-[12px] bg-[var(--ys-green)] px-4 text-sm font-semibold text-white"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[...WB_DISTRICTS.slice(0, 5), ...AS_DISTRICTS.slice(0, 4)].map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => {
                              onEditField('district', d);
                              setEditingFieldId(null);
                            }}
                            className="min-h-[36px] rounded-[10px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--ys-sage)]"
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Boolean editor */}
                  {editingDef?.type === 'boolean' && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onEditField(editingFieldId, true);
                          setEditingFieldId(null);
                        }}
                        className="min-h-[44px] rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3 py-2 text-sm font-semibold hover:bg-[var(--ys-sage)]"
                      >
                        {t.interview.yes}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onEditField(editingFieldId, false);
                          setEditingFieldId(null);
                        }}
                        className="min-h-[44px] rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3 py-2 text-sm font-semibold hover:bg-[var(--ys-well)]"
                      >
                        {t.interview.no}
                      </button>
                    </div>
                  )}

                  {/* Number editor */}
                  {editingDef?.type === 'number' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftNumber(String(Math.max(0, (Number(draftNumber) || 0) - 1)))
                        }
                        className="min-h-[44px] min-w-[44px] rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] font-bold"
                      >
                        -1
                      </button>
                      <input
                        type="number"
                        value={draftNumber}
                        onChange={(e) => setDraftNumber(e.target.value)}
                        className="min-h-[44px] flex-1 rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3 text-center text-base font-bold tabular-nums focus:border-[var(--ys-green)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setDraftNumber(String(Math.min(120, (Number(draftNumber) || 0) + 1)))
                        }
                        className="min-h-[44px] min-w-[44px] rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] font-bold"
                      >
                        +1
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const num = Number(draftNumber);
                          if (!Number.isNaN(num)) onEditField(editingFieldId, num);
                          setEditingFieldId(null);
                        }}
                        className="min-h-[44px] rounded-[12px] bg-[var(--ys-green)] px-4 text-sm font-semibold text-white"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {/* Enum options editor */}
                  {editingDef &&
                    editingDef.type !== 'boolean' &&
                    editingDef.type !== 'number' &&
                    editingFieldId !== 'district' &&
                    editingFieldId !== 'state' &&
                    editingFieldId !== 'home_state' && (
                      <div className="flex flex-wrap gap-2">
                        {(editingDef.values ?? []).map((opt) => {
                          const key = String(opt);
                          const optLabel =
                            editingFieldText?.options?.[key] ?? key.replace(/_/g, ' ');
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => {
                                onEditField(editingFieldId, opt);
                                setEditingFieldId(null);
                              }}
                              className="min-h-[42px] rounded-[12px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-3 py-1.5 text-sm font-semibold hover:border-[var(--ys-green)] hover:bg-[var(--ys-sage)]"
                            >
                              {optLabel}
                            </button>
                          );
                        })}
                      </div>
                    )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
