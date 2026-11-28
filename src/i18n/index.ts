import type { LanguageCode, LocalizedText } from '../engine/types';
import { as } from './as';
import { bn } from './bn';
import { en, type TranslationDict } from './en';
import { hi } from './hi';
import { ne } from './ne';

const DICTS: Record<LanguageCode, TranslationDict> = { bn, as, hi, ne, en };

export function getDict(lang: LanguageCode): TranslationDict {
  return DICTS[lang] ?? bn;
}

export function pickLocalized(text: LocalizedText | undefined, lang: LanguageCode): string {
  if (!text) return '';
  const val = text[lang];
  if (val && val !== 'TODO') return val;
  if ((lang === 'bn' || lang === 'as') && text.bn && text.bn !== 'TODO') {
    return text.bn;
  }
  if (text.en && text.en !== 'TODO') return text.en;
  return text.bn ?? '';
}
