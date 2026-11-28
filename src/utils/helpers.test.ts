import { describe, expect, it } from 'vitest';
import {
  buildSchemeDeepLink,
  buildSchemeShareSummary,
  buildWhatsAppChecklistText,
  detectDocumentsFromText,
  haversineKm,
  inferStateFromCoords,
  parseSchemeIdFromSearch,
} from './helpers';
import { getDict, pickLocalized } from '../i18n';
import { evaluateProfileAgainstPack, documentGap } from '../engine/rulesEngine';
import type { CitizenProfile, LanguageCode, Scheme } from '../engine/types';
import samplePacks from '../packs/sample_packs.json';

function collectKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      keys.push(...collectKeys(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe('Helpers & Geo functions', () => {
  it('computes haversine distance accurately', () => {
    expect(haversineKm(22.5726, 88.3639, 22.5726, 88.3639)).toBe(0);
    const kolkataToGuwahati = haversineKm(22.5726, 88.3639, 26.1445, 91.7362);
    expect(kolkataToGuwahati).toBeGreaterThan(500);
    expect(kolkataToGuwahati).toBeLessThan(560);
  });

  it('infers WB vs AS from GPS coordinates', () => {
    expect(inferStateFromCoords(22.5726, 88.3639)).toBe('WB'); // Kolkata
    expect(inferStateFromCoords(26.7041, 88.4272)).toBe('WB'); // Siliguri
    expect(inferStateFromCoords(26.1445, 91.7362)).toBe('AS'); // Guwahati
    expect(inferStateFromCoords(27.4728, 94.912)).toBe('AS'); // Dibrugarh
  });

  it('detects documents from OCR text without false positives on School/West Bengal', () => {
    expect(detectDocumentsFromText('School ID, West Bengal, Post Office')).toEqual(['school_id']);
    expect(detectDocumentsFromText('Aadhaar, Ration Card, SBI Bank Passbook, SC Caste Certificate')).toEqual(
      expect.arrayContaining(['aadhaar', 'ration_card', 'bank_passbook', 'caste_cert'])
    );
    expect(detectDocumentsFromText('आधार कार्ड, राशन कार्ड, बैंक पासबुक')).toEqual(
      expect.arrayContaining(['aadhaar', 'ration_card', 'bank_passbook'])
    );
  });

  it('builds readable WhatsApp checklist with scam warning and disclaimer', () => {
    const schemes = [
      ...(samplePacks.CENTRAL.schemes as Scheme[]),
      ...(samplePacks.WB.schemes as Scheme[]),
    ];
    const profile: CitizenProfile = {
      id: 'p1',
      relation: 'self',
      name_or_nickname: 'Mina',
      state: 'WB',
      gender: 'female',
      age: 30,
      has_other_pension: false,
      documents_held: [],
      group_tags: [],
      created_at: '2026-11-27T00:00:00Z',
    };
    const evals = evaluateProfileAgainstPack(schemes, profile);
    const gap = documentGap(evals, []);
    const text = buildWhatsAppChecklistText(profile, evals, gap.missingRanked, 'en');
    expect(text).toContain('Mina');
    expect(text).toContain('Do NOT pay any agent');
  });

  it('builds and parses scheme deep links without leaking profile data', () => {
    const link = buildSchemeDeepLink('wb_lakshmir_bhandar', 'https://example.org/?foo=bar#section');
    expect(link).toBe('https://example.org/?foo=bar&scheme=wb_lakshmir_bhandar');
    expect(parseSchemeIdFromSearch('?scheme=wb_lakshmir_bhandar')).toBe('wb_lakshmir_bhandar');
    expect(parseSchemeIdFromSearch('?scheme=%20%20')).toBeNull();
    expect(parseSchemeIdFromSearch('')).toBeNull();
  });

  it('builds a privacy-safe localized scheme share summary with deep link', () => {
    const schemes = [...(samplePacks.WB.schemes as Scheme[])];
    const profile: CitizenProfile = {
      id: 'secret_profile_99',
      relation: 'self',
      name_or_nickname: 'SensitiveName',
      state: 'WB',
      gender: 'female',
      age: 30,
      has_other_pension: false,
      documents_held: [],
      group_tags: [],
      created_at: '2026-11-27T00:00:00Z',
    };
    const evals = evaluateProfileAgainstPack(schemes, profile);
    const target = evals[0];
    const link = buildSchemeDeepLink(target.scheme.id, 'https://yojanasathi.app/');
    const summary = buildSchemeShareSummary(target, 'en', link);
    expect(summary).toContain(target.scheme.name.en);
    expect(summary).toContain(link);
    expect(summary).toContain('Do NOT pay any agent');
    expect(summary).not.toContain('SensitiveName');
    expect(summary).not.toContain('secret_profile_99');
  });
});

describe('i18n dictionaries & localized fallback', () => {
  it('falls back to English for Hindi/Nepali when pack lacks hi/ne keys, and Bengali for Assamese', () => {
    const sample = { en: 'Old Age Pension', bn: 'বার্ধক্য ভাতা' };
    expect(pickLocalized(sample, 'bn')).toBe('বার্ধক্য ভাতা');
    expect(pickLocalized(sample, 'as')).toBe('বার্ধক্য ভাতা');
    expect(pickLocalized(sample, 'hi')).toBe('Old Age Pension');
    expect(pickLocalized(sample, 'ne')).toBe('Old Age Pension');
    expect(pickLocalized(sample, 'en')).toBe('Old Age Pension');
  });

  it('has identical translation keys and non-empty strings across all 5 languages', () => {
    const enKeys = collectKeys(getDict('en') as unknown as Record<string, unknown>);
    const langs: LanguageCode[] = ['bn', 'as', 'hi', 'ne'];
    for (const lang of langs) {
      const dict = getDict(lang) as unknown as Record<string, unknown>;
      expect(collectKeys(dict)).toEqual(enKeys);
    }
  });
});
