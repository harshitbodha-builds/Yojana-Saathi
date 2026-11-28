import { describe, expect, it } from 'vitest';
import { computeGroupTags, documentGap, evaluateProfileAgainstPack } from '../engine/rulesEngine';
import type { CitizenProfile } from '../engine/types';
import { getBundledPacks } from '../packs/loader';
import { answerVoiceQuestionOffline, askVoiceQuestion } from './voiceAssistant';

const ALL_SCHEMES = getBundledPacks().flatMap((p) => p.schemes);

function makeProfile(overrides: Partial<CitizenProfile> = {}): CitizenProfile {
  const base: CitizenProfile = {
    id: 'test-voice-profile',
    relation: 'self',
    name_or_nickname: 'Test Citizen',
    created_at: new Date().toISOString(),
    state: 'WB',
    district: 'Kolkata',
    age: 35,
    gender: 'female',
    income_band: 1,
    has_bank_account: true,
    has_ration_card: true,
    documents_held: ['aadhaar', 'bank_passbook', 'ration_card'],
    group_tags: [],
    ...overrides,
  };
  base.group_tags = computeGroupTags(base);
  return base;
}

describe('Built-in Voice Q&A assistant (offline deterministic grounding)', () => {
  it('answers general eligibility questions from rules engine results', () => {
    const profile = makeProfile();
    const evaluations = evaluateProfileAgainstPack(ALL_SCHEMES, profile);
    const gap = documentGap(evaluations, profile.documents_held ?? []);

    const res = answerVoiceQuestionOffline('Which schemes am I eligible for?', 'en', profile, evaluations, gap);
    expect(res.matchedSchemeIds.length).toBeGreaterThan(0);
    expect(res.answerText).toContain('Eligible');
  });

  it('answers document-gap questions using documentGap ranking', () => {
    const profile = makeProfile({ documents_held: [] });
    const evaluations = evaluateProfileAgainstPack(ALL_SCHEMES, profile);
    const gap = documentGap(evaluations, profile.documents_held ?? []);

    const res = answerVoiceQuestionOffline('What documents do I need?', 'en', profile, evaluations, gap);
    expect(res.answerText.length).toBeGreaterThan(20);
    expect(res.matchedSchemeIds.length).toBeGreaterThan(0);
  });

  it('answers office location questions in Bengali using OFFICES_CATALOG', () => {
    const profile = makeProfile({ state: 'WB', district: 'Kolkata' });
    const evaluations = evaluateProfileAgainstPack(ALL_SCHEMES, profile);
    const gap = documentGap(evaluations, profile.documents_held ?? []);

    const res = answerVoiceQuestionOffline('আমি কোথায় অফিস খুঁজে পাব?', 'bn', profile, evaluations, gap);
    expect(res.answerText).toContain('Kolkata');
  });

  it('extracts profile facts spoken inside askVoiceQuestion and runs offline cleanly', async () => {
    const profile = makeProfile({ state: 'AS', district: 'Kamrup', gender: 'female', age: 28 });
    const res = await askVoiceQuestion({
      question: 'I am a female tea garden worker in Assam, which schemes fit me?',
      lang: 'en',
      profile,
      schemes: ALL_SCHEMES,
    });

    expect(res.usedAI).toBe(false);
    expect(res.extractedFields).toMatchObject({
      state: 'AS',
      gender: 'female',
      occupation: 'tea_garden_worker',
      is_tea_garden_worker: true,
    });
    expect(res.matchedSchemeIds.length).toBeGreaterThan(0);
    expect(res.answerText.length).toBeGreaterThan(15);
  });
});
