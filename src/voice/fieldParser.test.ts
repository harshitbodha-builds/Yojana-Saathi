import { describe, expect, it } from 'vitest';
import {
  extractFieldsBuiltIn,
  extractFieldsOffline,
  extractFieldsWithOptionalAI,
  normalizeDigits,
  parseSingleFieldAnswer,
} from './fieldParser';

describe('Regional digit normalization', () => {
  it('converts Bengali and Devanagari digits to ASCII digits', () => {
    expect(normalizeDigits('৬৫ বছর')).toBe('65 বছর');
    expect(normalizeDigits('६४ साल')).toBe('64 साल');
    expect(normalizeDigits('०१२३४५६७८९')).toBe('0123456789');
  });
});

describe('Offline multi-field speech extraction', () => {
  it('extracts age, state, gender, and occupation in English, Bengali, Assamese, Hindi, Nepali', () => {
    expect(extractFieldsOffline('I am 64 years old farmer in West Bengal')).toEqual({
      age: 64,
      state: 'WB',
      occupation: 'farmer',
    });

    expect(extractFieldsOffline('আমার বয়স ৬৫ বছর, আমি কলকাতার মহিলা কৃষক')).toEqual({
      age: 65,
      state: 'WB',
      gender: 'female',
      occupation: 'farmer',
    });

    expect(extractFieldsOffline('মই অসমৰ চাহ বাগিচাৰ শ্ৰমিক')).toEqual({
      state: 'AS',
      occupation: 'tea_garden_worker',
      is_tea_garden_worker: true,
    });

    expect(extractFieldsOffline('मेरी उम्र ६२ साल है, मैं असम से किसान हूं')).toEqual({
      age: 62,
      state: 'AS',
      occupation: 'farmer',
    });

    expect(extractFieldsOffline('मेरो उमेर ४५ वर्ष, म महिला हुँ')).toEqual({
      age: 45,
      gender: 'female',
    });
  });

  it('distinguishes unmarried from married across English, Bengali, and Hindi', () => {
    expect(extractFieldsOffline('I am unmarried').marital_status).toBe('unmarried');
    expect(extractFieldsOffline('আমি অবিবাহিত').marital_status).toBe('unmarried');
    expect(extractFieldsOffline('मैं अविवाहित हूं').marital_status).toBe('unmarried');
    expect(extractFieldsOffline('I am married').marital_status).toBe('married');
    expect(extractFieldsOffline('আমি বিধবা')).toEqual({
      marital_status: 'widow',
      gender: 'female',
    });
  });

  it('does not falsely assign male gender from words like fisherman', () => {
    const res = extractFieldsOffline('I am a female fisherman');
    expect(res.gender).toBe('female');
    const res2 = extractFieldsOffline('fisherman');
    expect(res2.gender).toBeUndefined();
  });

  it('respects negations for pregnant, disabled, and ration card phrases', () => {
    expect(extractFieldsOffline('I am not pregnant').is_pregnant).toBe(false);
    expect(extractFieldsOffline('I have no ration card').has_ration_card).toBe(false);
    expect(extractFieldsOffline('আমি প্রতিবন্ধী নই').is_disabled).toBe(false);
    expect(extractFieldsOffline('मेरा राशन कार्ड नहीं है').has_ration_card).toBe(false);
  });

  it('extracts artisans, street vendors, SHG members, minority, house type, and education level built-in', () => {
    const weaver = extractFieldsBuiltIn('I am a female weaver in SHG with a kutcha house in Assam', 'en');
    expect(weaver).toMatchObject({
      state: 'AS',
      gender: 'female',
      occupation: 'artisan',
      is_artisan: true,
      is_shg_member: true,
      house_type: 'kutcha',
    });

    const vendor = extractFieldsBuiltIn('আমি রাস্তার ধারে হকার, ব্যাঙ্ক অ্যাকাউন্ট আছে', 'bn');
    expect(vendor).toMatchObject({
      occupation: 'street_vendor',
      is_street_vendor: true,
      has_bank_account: true,
    });

    const student = extractFieldsBuiltIn('আমি সংখ্যালঘু কলেজ ছাত্রী, উচ্চ মাধ্যমিক পাস', 'bn');
    expect(student.is_minority_community).toBe(true);
    expect(student.is_student).toBe(true);
  });

  it('runs extractFieldsWithOptionalAI completely locally with usedAI: false', async () => {
    const res = await extractFieldsWithOptionalAI('I am 30 years old street vendor in Assam', 'en');
    expect(res.usedAI).toBe(false);
    expect(res.fields).toMatchObject({
      age: 30,
      state: 'AS',
      occupation: 'street_vendor',
      is_street_vendor: true,
    });
  });

  it('rejects out-of-range ages', () => {
    expect(extractFieldsOffline('999 years old').age).toBeUndefined();
  });
});

describe('Single-field answer parser (substring & negation regressions)', () => {
  it('parses Assamese, Nepali, Hindi, Bengali, and English booleans accurately', () => {
    // Regressions that previously collided on substrings:
    expect(parseSingleFieldAnswer('has_ration_card', 'নহয়')).toBe(false); // Assamese no (contains হয়)
    expect(parseSingleFieldAnswer('has_ration_card', 'होइन')).toBe(false); // Nepali no (contains हो)
    expect(parseSingleFieldAnswer('has_ration_card', 'छैन')).toBe(false); // Nepali no (contains छ)
    expect(parseSingleFieldAnswer('has_ration_card', 'नहीं है')).toBe(false); // Hindi no (contains है)

    expect(parseSingleFieldAnswer('has_ration_card', 'হয়')).toBe(true);
    expect(parseSingleFieldAnswer('has_ration_card', 'হ্যাঁ')).toBe(true);
    expect(parseSingleFieldAnswer('has_ration_card', 'না')).toBe(false);
    expect(parseSingleFieldAnswer('has_ration_card', 'हां')).toBe(true);
    expect(parseSingleFieldAnswer('has_ration_card', 'हो')).toBe(true);
    expect(parseSingleFieldAnswer('has_ration_card', 'छ')).toBe(true);
    expect(parseSingleFieldAnswer('has_ration_card', 'yes')).toBe(true);
    expect(parseSingleFieldAnswer('has_ration_card', 'no')).toBe(false);
    expect(parseSingleFieldAnswer('has_ration_card', "I don't know")).toBeUndefined();
  });

  it('parses numeric field answers with regional digits & spoken words', () => {
    expect(parseSingleFieldAnswer('age', '৬৮')).toBe(68);
    expect(parseSingleFieldAnswer('child_age', '४')).toBe(4);
    expect(parseSingleFieldAnswer('age', 'ষাট')).toBe(60);
    expect(parseSingleFieldAnswer('age', '200')).toBeUndefined();
  });

  it('parses education_level, institution_type, percent_marks_band, and disability_percent_band', () => {
    expect(parseSingleFieldAnswer('education_level', 'Class 12 HS')).toBe('higher_secondary');
    expect(parseSingleFieldAnswer('institution_type', 'সরকারি')).toBe('govt');
    expect(parseSingleFieldAnswer('percent_marks_band', '৭৮')).toBe('above_75');
    expect(parseSingleFieldAnswer('disability_percent_band', '45')).toBe('40_to_60');
    expect(parseSingleFieldAnswer('disability_percent_band', 'unknown')).toBe('unknown');
  });

  it('parses income_band, state/home_state, district aliases, house_type, occupation, land_size_band, and prefer not to say', () => {
    expect(parseSingleFieldAnswer('income_band', '40000')).toBe(1);
    expect(parseSingleFieldAnswer('income_band', '৬০ হাজারের নিচে')).toBe(1);
    expect(parseSingleFieldAnswer('income_band', '90 thousand')).toBe(2);
    expect(parseSingleFieldAnswer('income_band', '1.8 lakh')).toBe(3);
    expect(parseSingleFieldAnswer('income_band', '৪ লাখ')).toBe(4);
    expect(parseSingleFieldAnswer('income_band', 'above 5 lakh')).toBe(5);

    expect(parseSingleFieldAnswer('state', 'West Bengal')).toBe('WB');
    expect(parseSingleFieldAnswer('home_state', 'অসম')).toBe('AS');

    expect(parseSingleFieldAnswer('district', 'কলকাতা')).toBe('Kolkata');
    expect(parseSingleFieldAnswer('district', 'Guwahati')).toBe('Kamrup');
    expect(parseSingleFieldAnswer('district', 'Silchar')).toBe('Cachar');

    expect(parseSingleFieldAnswer('house_type', 'আধাপাকা বাড়ি')).toBe('semi_pucca');
    expect(parseSingleFieldAnswer('occupation', 'delivery gig worker')).toBe('gig_worker');
    expect(parseSingleFieldAnswer('land_size_band', 'marginal')).toBe('marginal');
    expect(parseSingleFieldAnswer('category', 'prefer not to say')).toBe('__prefer_not_to_say');
    expect(parseSingleFieldAnswer('income_band', 'বলতে চাই না')).toBe('__prefer_not_to_say');
  });
});
