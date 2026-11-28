import type { LanguageCode } from '../engine/types';

const REGIONAL_DIGITS: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

const SPOKEN_NUMBERS: Record<string, number> = {
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, twentyfive: 25, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, sixtyfive: 65, seventy: 70, eighty: 80,
  // Bengali & Assamese common ages
  'এক': 1, 'দুই': 2, 'তিন': 3, 'চার': 4, 'পাঁচ': 5, 'ছয়': 6, 'সাত': 7, 'আট': 8, 'নয়': 9, 'দশ': 10,
  'বারো': 12, 'চোদ্দ': 14, 'পনেরো': 15, 'ষোলো': 16, 'সতেরো': 17, 'আঠারো': 18, 'উনিশ': 19, 'কুড়ি': 20,
  'পঁচিশ': 25, 'ত্রিশ': 30, 'পঁয়ত্রিশ': 35, 'চল্লিশ': 40, 'পঞ্চাশ': 50, 'ষাট': 60, 'পঁয়ষট্টি': 65, 'সত্তর': 70, 'আশি': 80,
  'পাঁচিশ': 25, 'ত্ৰিশ': 30, 'চল্লিছ': 40, 'পঞ্চাশৰ': 50, 'ষাঠি': 60, 'সত্তৰ': 70,
  // Hindi & Nepali common ages
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  'अठारह': 18, 'उन्नीस': 19, 'बीस': 20, 'पच्चीस': 25, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60, 'पैंसठ': 65, 'सत्तर': 70, 'अस्सी': 80,
};

export function normalizeDigits(input: string): string {
  return input.replace(/[০-৯०-९]/g, (ch) => REGIONAL_DIGITS[ch] ?? ch);
}

function hasWord(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[\\s,.;:!?()'"\\-])${escaped}(?:$|[\\s,.;:!?()'"\\-])`, 'i').test(text);
}

function hasAnyPhrase(text: string, phrases: string[]): string | undefined {
  return phrases.find((p) => (p.includes(' ') || /[^\x00-\x7F]/.test(p) ? text.includes(p) : hasWord(text, p)));
}

function extractNumberToken(text: string): number | undefined {
  const digitMatch = text.match(/\d{1,3}/);
  if (digitMatch) {
    const n = Number(digitMatch[0]);
    if (!Number.isNaN(n) && n >= 0 && n <= 120) return n;
  }
  const tokens = text.split(/[\s,.;:!?()'"\-]+/).filter(Boolean);
  for (const tok of tokens) {
    if (SPOKEN_NUMBERS[tok] !== undefined) {
      return SPOKEN_NUMBERS[tok];
    }
  }
  return undefined;
}

export function extractFieldsOffline(rawText: string): Record<string, unknown> {
  const text = normalizeDigits(rawText).toLowerCase();
  const extracted: Record<string, unknown> = {};

  // Age detection
  const ageMatch =
    text.match(/(\d{1,3})\s*(?:years?|yrs?|y\/o|বছর|বয়স|বছরের|বছৰ|বয়সৰ|साल|वर्ष|उम्र|उमेर)/) ??
    text.match(/(?:age|বয়স|বয়সৰ|उम्र|उमेर)\s*(?:is|হল|হলো|হয়|है|हो|:)?\s*(\d{1,3})/) ??
    text.match(/^(\d{1,3})$/);
  if (ageMatch) {
    const num = Number(ageMatch[1]);
    if (!Number.isNaN(num) && num >= 0 && num <= 120) {
      extracted.age = num;
    }
  }

  // State detection
  if (
    text.includes('west bengal') ||
    hasWord(text, 'bengal') ||
    text.includes('পশ্চিমবঙ্গ') ||
    text.includes('পশ্চিমবংগ') ||
    text.includes('पश्चिम बंगाल') ||
    text.includes('kolkata') ||
    text.includes('কলকাতা') ||
    text.includes('darjeeling') ||
    text.includes('দার্জিলিং')
  ) {
    extracted.state = 'WB';
  } else if (
    hasWord(text, 'assam') ||
    text.includes('আসাম') ||
    text.includes('অসম') ||
    text.includes('असम') ||
    text.includes('आसाम') ||
    text.includes('guwahati') ||
    text.includes('গুৱাহাটী')
  ) {
    extracted.state = 'AS';
  }

  // Gender (word-boundary safe for English "man"/"male" vs "fisherman"/"woman")
  if (
    hasWord(text, 'woman') ||
    hasWord(text, 'women') ||
    hasWord(text, 'female') ||
    hasWord(text, 'girl') ||
    hasWord(text, 'lady') ||
    text.includes('মহিলা') ||
    text.includes('নারী') ||
    text.includes('মেয়ে') ||
    text.includes('তিৰোতা') ||
    text.includes('ছোৱালী') ||
    text.includes('महिला') ||
    text.includes('औरत') ||
    text.includes('लड़की') ||
    text.includes('छोरी')
  ) {
    extracted.gender = 'female';
  } else if (
    hasWord(text, 'man') ||
    hasWord(text, 'men') ||
    hasWord(text, 'male') ||
    hasWord(text, 'boy') ||
    text.includes('পুরুষ') ||
    text.includes('পুৰুষ') ||
    text.includes('ছেলে') ||
    text.includes('ল’ৰা') ||
    text.includes('पुरुष') ||
    text.includes('आदमी') ||
    text.includes('लड़का')
  ) {
    extracted.gender = 'male';
  } else if (
    hasWord(text, 'transgender') ||
    text.includes('রূপান্তরকামী') ||
    text.includes('তৃতীয় লিংগ') ||
    text.includes('ट्रांसजेंडर') ||
    text.includes('तेस्रो लिङ्गी')
  ) {
    extracted.gender = 'transgender';
  }

  // Marital status (check unmarried BEFORE married)
  if (hasWord(text, 'widow') || text.includes('বিধবা') || text.includes('विधवा')) {
    extracted.marital_status = 'widow';
    extracted.gender = 'female';
  } else if (
    hasWord(text, 'unmarried') ||
    hasWord(text, 'single') ||
    text.includes('অবিবাহিত') ||
    text.includes('अविवाहित')
  ) {
    extracted.marital_status = 'unmarried';
  } else if (
    hasWord(text, 'married') ||
    text.includes('বিবাহিত') ||
    text.includes('विवाहित')
  ) {
    extracted.marital_status = 'married';
  } else if (hasWord(text, 'divorced') || text.includes('বিবাহবিচ্ছিন্ন') || text.includes('तलाकशुदा')) {
    extracted.marital_status = 'divorced';
  }

  // Negation-aware helper
  const hasNegativeContext = (phrase: string) => {
    const idx = text.indexOf(phrase);
    if (idx === -1) return false;
    const before = text.slice(Math.max(0, idx - 18), idx);
    const after = text.slice(idx + phrase.length, Math.min(text.length, idx + phrase.length + 18));
    return (
      /\b(no|not|dont|don't|never|without)\b/.test(before) ||
      /(নেই|নাই|নয়|নই|নন|না|নহয়|নহোঁ|नहीं|ना|छैन|होइन)/.test(`${before} ${after}`)
    );
  };

  // Occupations & derived roles
  if (
    text.includes('tea garden') ||
    text.includes('চা বাগান') ||
    text.includes('চাহ বাগিচা') ||
    text.includes('चाय बागान') ||
    text.includes('चिया बगान')
  ) {
    extracted.occupation = 'tea_garden_worker';
    extracted.is_tea_garden_worker = true;
  } else if (
    text.includes('tenant farmer') ||
    text.includes('sharecropper') ||
    text.includes('ভাগচাষি') ||
    text.includes('ভাগচাষী') ||
    text.includes('আধি') ||
    text.includes('बटाईदार') ||
    text.includes('अधियाँ')
  ) {
    extracted.occupation = 'tenant_farmer';
    extracted.is_tenant_farmer = true;
  } else if (
    hasWord(text, 'farmer') ||
    text.includes('কৃষক') ||
    text.includes('চাষি') ||
    text.includes('খেতিয়ক') ||
    text.includes('किसान')
  ) {
    extracted.occupation = 'farmer';
  } else if (
    hasWord(text, 'student') ||
    text.includes('ছাত্র') ||
    text.includes('ছাত্রী') ||
    text.includes('পড়াশোনা') ||
    text.includes('পঢ়ি') ||
    text.includes('छात्र') ||
    text.includes('पढ़ाई') ||
    text.includes('विद्यार्थी')
  ) {
    extracted.occupation = 'student';
    extracted.is_student = true;
  } else if (
    text.includes('street vendor') ||
    hasWord(text, 'hawker') ||
    hasWord(text, 'vendor') ||
    text.includes('হকার') ||
    text.includes('ফেরিওয়ালা') ||
    text.includes('পথৰ ব্যৱসায়ী') ||
    text.includes('फेरीवाला') ||
    text.includes('रेहड़ी') ||
    text.includes('सडक व्यापारी')
  ) {
    extracted.occupation = 'street_vendor';
    extracted.is_street_vendor = true;
    extracted.is_unorganised_worker = true;
  } else if (
    hasWord(text, 'artisan') ||
    hasWord(text, 'weaver') ||
    hasWord(text, 'carpenter') ||
    hasWord(text, 'blacksmith') ||
    hasWord(text, 'potter') ||
    text.includes('তাঁতি') ||
    text.includes('শিপিনী') ||
    text.includes('কারিগর') ||
    text.includes('कारीगर') ||
    text.includes('बुनकर') ||
    text.includes('कालिगढ')
  ) {
    extracted.occupation = 'artisan';
    extracted.is_artisan = true;
    extracted.is_unorganised_worker = true;
  } else if (
    hasWord(text, 'fisher') ||
    hasWord(text, 'fisherman') ||
    text.includes('মৎস্যজীবী') ||
    text.includes('জেলে') ||
    text.includes('মাছমৰীয়া') ||
    text.includes('मछुआरा') ||
    text.includes('माछा')
  ) {
    extracted.occupation = 'fisher';
    extracted.is_unorganised_worker = true;
  } else if (
    text.includes('construction') ||
    text.includes('নির্মাণ শ্রমিক') ||
    text.includes('নিৰ্মাণ শ্ৰমিক') ||
    text.includes('राजमिस्त्री') ||
    text.includes('निर्माण श्रमिक')
  ) {
    extracted.occupation = 'construction_worker';
    extracted.is_unorganised_worker = true;
  } else if (
    text.includes('domestic worker') ||
    text.includes('গৃহকর্মী') ||
    text.includes('গৃহকৰ্মী') ||
    text.includes('घरेलू कामगार')
  ) {
    extracted.occupation = 'domestic_worker';
    extracted.is_unorganised_worker = true;
  } else if (
    hasWord(text, 'unemployed') ||
    text.includes('বেকার') ||
    text.includes('নিবনুৱা') ||
    text.includes('बेरोजगार') ||
    text.includes('बेरोज़गार')
  ) {
    extracted.occupation = 'unemployed';
    extracted.is_unemployed = true;
  } else if (
    hasWord(text, 'entrepreneur') ||
    hasWord(text, 'business') ||
    text.includes('ব্যবসা') ||
    text.includes('উদ্যোগী') ||
    text.includes('ব্যৱসায়') ||
    text.includes('व्यापार') ||
    text.includes('व्यवसाय')
  ) {
    extracted.occupation = 'entrepreneur';
    extracted.is_entrepreneur = true;
  } else if (
    text.includes('labour') ||
    text.includes('labor') ||
    text.includes('দিনমজুর') ||
    text.includes('দিনমজুৰ') ||
    text.includes('मजदूर') ||
    text.includes('ज्यालादारी')
  ) {
    extracted.occupation = 'labourer';
    extracted.is_unorganised_worker = true;
  } else if (hasWord(text, 'homemaker') || hasWord(text, 'housewife') || text.includes('গৃহবধূ') || text.includes('গৃহিণী') || text.includes('गृहिणी')) {
    extracted.occupation = 'homemaker';
  }

  // Category & minority
  if (hasWord(text, 'sc') || text.includes('scheduled caste') || text.includes('তফসিলি জাতি') || text.includes('অনুসূচিত জাতি') || text.includes('अनुसूचित जाति')) {
    extracted.category = 'sc';
  } else if (hasWord(text, 'st') || text.includes('scheduled tribe') || text.includes('তফসিলি উপজাতি') || text.includes('অনুসূচিত জনজাতি') || text.includes('अनुसूचित जनजाति')) {
    extracted.category = 'st';
  } else if (hasWord(text, 'obc') || text.includes('ওবিসি') || text.includes('ओबीसी')) {
    extracted.category = 'obc';
  } else if (hasWord(text, 'general') || text.includes('সাধারণ') || text.includes('সাধাৰণ') || text.includes('सामान्य')) {
    extracted.category = 'general';
  }

  const minorityPhrases = ['minority', 'সংখ্যালঘু', 'অল্পসংখ্যক', 'अल्पसंख्यक'];
  const matchedMinority = hasAnyPhrase(text, minorityPhrases);
  if (matchedMinority) {
    extracted.is_minority_community = !hasNegativeContext(matchedMinority);
  }

  // SHG member
  const shgPhrases = ['shg', 'self help group', 'স্বনির্ভর গোষ্ঠী', 'আত্মসহায়ক গোট', 'स्वयं सहायता समूह', 'स्वयम् सहायता'];
  const matchedShg = hasAnyPhrase(text, shgPhrases);
  if (matchedShg) {
    extracted.is_shg_member = !hasNegativeContext(matchedShg);
  }

  // Pregnant / lactating
  const pregnantPhrases = ['pregnant', 'গর্ভবতী', 'গৰ্ভৱতী', 'गर्भवती'];
  const matchedPregnant = pregnantPhrases.find((p) => text.includes(p));
  if (matchedPregnant) {
    if (hasNegativeContext(matchedPregnant)) {
      extracted.is_pregnant = false;
    } else {
      extracted.is_pregnant = true;
      extracted.gender = 'female';
    }
  }

  const lactatingPhrases = ['lactating', 'nursing', 'breastfeeding', 'স্তন্যদান', 'দুগ্ধপান', 'दूध पिलाने', 'दुध खुवाउने'];
  const matchedLactating = lactatingPhrases.find((p) => text.includes(p));
  if (matchedLactating) {
    if (hasNegativeContext(matchedLactating)) {
      extracted.is_lactating = false;
    } else {
      extracted.is_lactating = true;
      extracted.gender = 'female';
    }
  }

  // Disability
  const disabledPhrases = ['disabled', 'disability', 'প্রতিবন্ধী', 'দিব্যাংগ', 'अक्षम', 'दिव्यांग', 'अपाङ्ग'];
  const matchedDisabled = disabledPhrases.find((p) => text.includes(p));
  if (matchedDisabled) {
    extracted.is_disabled = !hasNegativeContext(matchedDisabled);
  }

  // Ration card
  const rationPhrases = ['ration card', 'রেশন কার্ড', 'ৰেচন কাৰ্ড', 'राशन कार्ड', 'रासन कार्ड'];
  const matchedRation = rationPhrases.find((p) => text.includes(p));
  if (matchedRation) {
    extracted.has_ration_card = !hasNegativeContext(matchedRation);
  }

  // Bank account
  const bankPhrases = ['bank account', 'ব্যাঙ্ক অ্যাকাউন্ট', 'ব্যাংক অ্যাকাউন্ট', 'বেংক একাউণ্ট', 'बैंक खाता', 'बैंक खाता'];
  const matchedBank = bankPhrases.find((p) => text.includes(p));
  if (matchedBank) {
    extracted.has_bank_account = !hasNegativeContext(matchedBank);
  }

  // Land ownership
  const landPhrases = ['own land', 'owns land', 'চাষের জমি', 'খেতিমাটি', 'खेती की जमीन', 'जग्गा'];
  const matchedLand = landPhrases.find((p) => text.includes(p));
  if (matchedLand) {
    extracted.owns_land = !hasNegativeContext(matchedLand);
  }

  // Flood / disaster
  const floodPhrases = ['flood', 'বন্যা', 'বানপানী', 'বান', 'बाढ़', 'बाढी'];
  const matchedFlood = floodPhrases.find((p) => text.includes(p));
  if (matchedFlood) {
    extracted.disaster_affected = !hasNegativeContext(matchedFlood);
  }

  // House type
  if (hasWord(text, 'homeless') || text.includes('বাড়ি নেই') || text.includes('ঘৰ নাই') || text.includes('घर नहीं') || text.includes('घर छैन')) {
    extracted.house_type = 'homeless';
  } else if (hasWord(text, 'kutcha') || text.includes('কাঁচা বাড়ি') || text.includes('কেঁচা ঘৰ') || text.includes('कच्चा घर') || text.includes('कच्ची घर')) {
    extracted.house_type = 'kutcha';
  } else if (hasWord(text, 'pucca') || text.includes('পাকা বাড়ি') || text.includes('পকা ঘৰ') || text.includes('पक्का घर') || text.includes('पक्की घर')) {
    extracted.house_type = 'pucca';
  }

  // Income band
  if (
    hasWord(text, 'bpl') ||
    hasWord(text, 'poor') ||
    text.includes('দরিদ্র') ||
    text.includes('দৰিদ্ৰ') ||
    text.includes('গরিব') ||
    text.includes('गरीब')
  ) {
    extracted.income_band = 1;
  }

  return extracted;
}

const KNOWN_DISTRICTS = [
  'Kolkata',
  'South 24 Parganas',
  'North 24 Parganas',
  'Birbhum',
  'Murshidabad',
  'Darjeeling',
  'Jalpaiguri',
  'Purulia',
  'Kamrup',
  'Nagaon',
  'Cachar',
  'Dibrugarh',
  'Barpeta',
  'Jorhat',
  'Sonitpur',
  'Kokrajhar',
];

const DISTRICT_ALIASES: Record<string, string> = {
  kolkata: 'Kolkata',
  calcutta: 'Kolkata',
  'কলকাতা': 'Kolkata',
  'कोलकाता': 'Kolkata',
  'south 24 parganas': 'South 24 Parganas',
  'দক্ষিণ ২৪ পরগনা': 'South 24 Parganas',
  'north 24 parganas': 'North 24 Parganas',
  'উত্তর ২৪ পরগনা': 'North 24 Parganas',
  birbhum: 'Birbhum',
  'বীরভূম': 'Birbhum',
  murshidabad: 'Murshidabad',
  'মুর্শিদাবাদ': 'Murshidabad',
  darjeeling: 'Darjeeling',
  'দার্জিলিং': 'Darjeeling',
  'दार्जिलिंग': 'Darjeeling',
  jalpaiguri: 'Jalpaiguri',
  'জলপাইগুড়ি': 'Jalpaiguri',
  purulia: 'Purulia',
  'পুরুলিয়া': 'Purulia',
  kamrup: 'Kamrup',
  guwahati: 'Kamrup',
  'কামৰূপ': 'Kamrup',
  'গুৱাহাটী': 'Kamrup',
  nagaon: 'Nagaon',
  'নগাঁও': 'Nagaon',
  cachar: 'Cachar',
  silchar: 'Cachar',
  'কাছাড়': 'Cachar',
  'কাছাৰ': 'Cachar',
  dibrugarh: 'Dibrugarh',
  'ডিব্ৰুগড়': 'Dibrugarh',
  barpeta: 'Barpeta',
  'বৰপেটা': 'Barpeta',
  jorhat: 'Jorhat',
  'যোৰহাট': 'Jorhat',
  sonitpur: 'Sonitpur',
  tezpur: 'Sonitpur',
  'শোণিতপুৰ': 'Sonitpur',
  kokrajhar: 'Kokrajhar',
  'কোকৰাঝাৰ': 'Kokrajhar',
};

function parseIncomeBandFromText(text: string): number | undefined {
  // Explicit band number 1..5 when spoken directly
  const exactBand = text.match(/^(?:band\s*)?([1-5])$/);
  if (exactBand) return Number(exactBand[1]);

  if (
    text.includes('below 60') ||
    text.includes('under 60') ||
    text.includes('less than 60') ||
    text.includes('very low') ||
    text.includes('60 হাজারের নিচে') ||
    text.includes('60 হাজারের কম') ||
    text.includes('60 हजार से कम') ||
    text.includes('60,000')
  ) {
    if (!text.includes('1.2') && !text.includes('to')) return 1;
  }
  if (
    text.includes('above 5') ||
    text.includes('more than 5') ||
    text.includes('over 5') ||
    text.includes('5 লাখের বেশি') ||
    text.includes('5 लाख से अधिक')
  ) {
    return 5;
  }

  // Parse rupee amounts including "lakh" / "লাখ" / "लाख" / "thousand" / "হাজার" / "हजार"
  const lakhMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lac|lakhs|lacs|লাখ|লক্ষ|लाख)/);
  if (lakhMatch) {
    const rupees = Number(lakhMatch[1]) * 100000;
    if (rupees < 60000) return 1;
    if (rupees <= 120000) return 2;
    if (rupees <= 250000) return 3;
    if (rupees <= 500000) return 4;
    return 5;
  }

  const thousandMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:thousand|k|হাজার|হাজাৰ|हजार|हज़ार)/);
  if (thousandMatch) {
    const rupees = Number(thousandMatch[1]) * 1000;
    if (rupees < 60000) return 1;
    if (rupees <= 120000) return 2;
    if (rupees <= 250000) return 3;
    if (rupees <= 500000) return 4;
    return 5;
  }

  const rawRupees = text.replace(/,/g, '').match(/(\d{4,7})/);
  if (rawRupees) {
    const rupees = Number(rawRupees[1]);
    if (rupees < 60000) return 1;
    if (rupees <= 120000) return 2;
    if (rupees <= 250000) return 3;
    if (rupees <= 500000) return 4;
    return 5;
  }

  return undefined;
}

export function parseSingleFieldAnswer(fieldId: string, rawText: string): unknown {
  const text = normalizeDigits(rawText).toLowerCase().trim();
  if (!text) return undefined;

  if (
    text.includes('prefer not to say') ||
    text.includes('dont want to say') ||
    text.includes("don't want to say") ||
    text.includes('বলতে চাই না') ||
    text.includes('ক’ব নিবিচাৰোঁ') ||
    text.includes('কব নিবিচাৰোঁ') ||
    text.includes('नहीं बताना') ||
    text.includes('भन्न चाहन्न')
  ) {
    return '__prefer_not_to_say';
  }

  if (
    fieldId.startsWith('is_') ||
    fieldId.startsWith('has_') ||
    fieldId === 'owns_land' ||
    fieldId === 'lives_alone' ||
    fieldId === 'disaster_affected' ||
    fieldId === 'planning_marriage'
  ) {
    if (
      text.includes("don't know") ||
      text.includes('dont know') ||
      text.includes('not sure') ||
      text.includes('জানি না') ||
      text.includes('নাজানো') ||
      text.includes('पता नहीं') ||
      text.includes('थाहा छैन')
    ) {
      return undefined;
    }

    const noTokens = [
      'no', 'nope', 'not',
      'না', 'নেই', 'নহয়', 'নাই', 'নয়', 'নই', 'নন', 'কৰোঁ না',
      'नहीं', 'ना', 'होइन', 'छैन', 'मिल्दैन',
    ];
    const yesTokens = [
      'yes', 'yeah', 'yep',
      'হ্যাঁ', 'হয়', 'আছে', 'হঁ', 'আছোঁ', 'কৰিছোঁ',
      'हां', 'हाँ', 'है', 'हो', 'छ',
    ];

    if (noTokens.some((w) => hasWord(text, w) || (w.includes(' ') && text.includes(w)))) {
      return false;
    }
    if (yesTokens.some((w) => hasWord(text, w) || (w.includes(' ') && text.includes(w)))) {
      return true;
    }
  }

  if (
    fieldId === 'age' ||
    fieldId === 'child_age' ||
    fieldId === 'girl_child_age' ||
    fieldId === 'number_of_living_children'
  ) {
    const num = extractNumberToken(text);
    if (num !== undefined) return num;
  }

  if (fieldId === 'state' || fieldId === 'home_state') {
    if (hasWord(text, 'wb') || text.includes('west bengal') || text.includes('পশ্চিমবঙ্গ') || text.includes('পশ্চিমবংগ') || text.includes('पश्चिम बंगाल')) {
      return 'WB';
    }
    if (hasWord(text, 'as') || hasWord(text, 'assam') || text.includes('আসাম') || text.includes('অসম') || text.includes('असम') || text.includes('आसाम')) {
      return 'AS';
    }
  }

  if (fieldId === 'district') {
    for (const [alias, canonical] of Object.entries(DISTRICT_ALIASES)) {
      if (text.includes(alias)) return canonical;
    }
    const direct = KNOWN_DISTRICTS.find((d) => text.includes(d.toLowerCase()));
    if (direct) return direct;
  }

  if (fieldId === 'income_band') {
    const band = parseIncomeBandFromText(text);
    if (band !== undefined) return band;
  }

  if (fieldId === 'gender') {
    if (hasWord(text, 'other') || text.includes('অন্যান্য') || text.includes('অন্য') || text.includes('अन्य')) {
      return 'other';
    }
  }

  if (fieldId === 'marital_status') {
    if (hasWord(text, 'separated') || text.includes('আলাদা') || text.includes('বিচ্ছিন্ন') || text.includes('पृथक') || text.includes('अलग')) {
      return 'separated';
    }
  }

  if (fieldId === 'category') {
    if (hasWord(text, 'other') || text.includes('অন্যান্য') || text.includes('अन्य')) {
      return 'other';
    }
  }

  if (fieldId === 'house_type') {
    if (text.includes('semi') || text.includes('আধাপাকা') || text.includes('অর্ধপাকা') || text.includes('अर्ध-पक्का')) {
      return 'semi_pucca';
    }
  }

  if (fieldId === 'occupation') {
    if (text.includes('gig') || hasWord(text, 'delivery') || text.includes('ডেলিভারি') || text.includes('डिलीवरी')) return 'gig_worker';
    if (text.includes('self employed') || text.includes('self-employed') || text.includes('স্বনিযুক্ত') || text.includes('স্বনিয়োজিত') || text.includes('स्वरोजगार')) return 'self_employed';
    if (text.includes('ex serviceman') || text.includes('ex-serviceman') || text.includes('প্রাক্তন সেনা') || text.includes('भूतपूर्व सैनिक')) return 'ex_serviceman';
    if (hasWord(text, 'artist') || hasWord(text, 'sportsperson') || text.includes('শিল্পী') || text.includes('খেলোয়াড়') || text.includes('कलाकार') || text.includes('खिलाड़ी')) return 'artist_sportsperson';
    if (hasWord(text, 'other') || text.includes('অন্যান্য') || text.includes('अन्य')) return 'other';
  }

  if (fieldId === 'land_size_band') {
    if (hasWord(text, 'none') || text.includes('no land') || text.includes('জমি নেই') || text.includes('মাটি নাই')) return 'none';
    if (hasWord(text, 'marginal') || text.includes('প্রান্তিক')) return 'marginal';
    if (hasWord(text, 'small') || text.includes('ক্ষুদ্র') || text.includes('ছোট')) return 'small';
    if (hasWord(text, 'medium') || text.includes('মাঝারি')) return 'medium';
    if (hasWord(text, 'large') || text.includes('বড়')) return 'large';
  }

  if (fieldId === 'education_level') {
    if (text.includes('postgraduate') || hasWord(text, 'pg') || hasWord(text, 'masters') || text.includes('স্নাতকোত্তর') || text.includes('स्नातकोत्तर')) {
      return 'postgraduate';
    }
    if (hasWord(text, 'graduate') || hasWord(text, 'college') || hasWord(text, 'degree') || hasWord(text, 'ug') || text.includes('স্নাতক') || text.includes('কলেজ') || text.includes('स्नातक')) {
      return 'graduate';
    }
    if (text.includes('higher secondary') || text.includes('11') || text.includes('12') || hasWord(text, 'hs') || text.includes('উচ্চ মাধ্যমিক') || text.includes('उच्च माध्यमिक')) {
      return 'higher_secondary';
    }
    if (text.includes('secondary') || text.includes('madhyamik') || text.includes('hslc') || text.includes('10') || text.includes('মাধ্যমিক') || text.includes('दसवीं')) {
      return 'secondary';
    }
    if (text.includes('upper primary') || text.includes('class 8') || text.includes('class 5') || text.includes('অষ্টম')) {
      return 'upper_primary';
    }
    if (hasWord(text, 'primary') || text.includes('প্রাথমিক') || text.includes('प्राथमिक')) {
      return 'primary';
    }
    if (hasWord(text, 'technical') || hasWord(text, 'diploma') || hasWord(text, 'iti') || text.includes('কারিগরি') || text.includes('तकनीकी')) {
      return 'technical';
    }
    if (hasWord(text, 'none') || text.includes('পড়াশোনা নেই') || text.includes('पढ़े नहीं')) {
      return 'none';
    }
  }

  if (fieldId === 'institution_type') {
    if (text.includes('aided') || text.includes('সাহায্যপ্রাপ্ত') || text.includes('সাহায্যপ্ৰাপ্ত') || text.includes('सहायता प्राप्त')) {
      return 'govt_aided';
    }
    if (text.includes('private') || text.includes('বেসরকারি') || text.includes('ব্যক্তিগত') || text.includes('निजी')) {
      return 'private';
    }
    if (text.includes('government') || hasWord(text, 'govt') || text.includes('সরকারি') || text.includes('চৰকাৰী') || text.includes('सरकारी')) {
      return 'govt';
    }
  }

  if (fieldId === 'percent_marks_band') {
    const n = extractNumberToken(text);
    if (n !== undefined) {
      if (n >= 75) return 'above_75';
      if (n >= 60) return '60_to_75';
      if (n >= 50) return '50_to_60';
      return 'below_50';
    }
  }

  if (fieldId === 'disability_percent_band') {
    if (text.includes('unknown') || text.includes('not certified') || text.includes('জানি না') || text.includes('অজানা') || text.includes('पता नहीं')) {
      return 'unknown';
    }
    const n = extractNumberToken(text);
    if (n !== undefined) {
      if (n >= 80) return 'above_80';
      if (n >= 60) return '60_to_80';
      if (n >= 40) return '40_to_60';
      return 'below_40';
    }
  }

  const offline = extractFieldsOffline(rawText);
  if (offline[fieldId] !== undefined) return offline[fieldId];

  return undefined;
}

/**
 * Pure built-in multi-language speech field extractor (no external or AI API required).
 */
export function extractFieldsBuiltIn(transcript: string, _lang?: LanguageCode): Record<string, unknown> {
  return extractFieldsOffline(transcript);
}

export async function extractFieldsWithOptionalAI(
  transcript: string,
  lang: LanguageCode
): Promise<{ fields: Record<string, unknown>; usedAI: boolean }> {
  return { fields: extractFieldsBuiltIn(transcript, lang), usedAI: false };
}

let extractQuotaCooldownUntil = 0;

function looksLikeQuestion(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    text.includes('?') ||
    /\b(which|what|how|where|when|why|who|am i|can i|eligible|scheme|schemes|document|documents|office|offices)\b/.test(
      lower
    ) ||
    /(কোন|কী|কিভাবে|কোথায়|কবে|দরকার|কাগজ|অফিস|योजना|कौन|क्या|कहाँ|कैसे|दस्तावेज|दस्तावेज़|অফিস|কাৰ্যালয়)/.test(
      lower
    )
  );
}

/**
 * Smart built-in speech extractor: runs instant local deterministic extraction first,
 * then enriches with server-side Gemini extraction when online if fields are missing.
 */
export async function extractFieldsSmart(
  transcript: string,
  lang: LanguageCode,
  targetFieldId?: string
): Promise<{ fields: Record<string, unknown>; usedAI: boolean }> {
  if (targetFieldId) {
    const localVal = parseSingleFieldAnswer(targetFieldId, transcript);
    if (localVal !== undefined) {
      return { fields: { [targetFieldId]: localVal }, usedAI: false };
    }
  } else {
    const localFields = extractFieldsBuiltIn(transcript, lang);
    if (Object.keys(localFields).length >= 1 || looksLikeQuestion(transcript)) {
      return { fields: localFields, usedAI: false };
    }
  }

  if (
    Date.now() < extractQuotaCooldownUntil ||
    typeof fetch !== 'function' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      fields: targetFieldId ? {} : extractFieldsBuiltIn(transcript, lang),
      usedAI: false,
    };
  }

  try {
    const resp = await fetch('/api/voice/extract-fields', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transcript, lang, targetFieldId }),
    });
    if (resp.status === 429 || resp.status === 503) {
      extractQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
      return {
        fields: targetFieldId ? {} : extractFieldsBuiltIn(transcript, lang),
        usedAI: false,
      };
    }
    if (!resp.ok) {
      return {
        fields: targetFieldId ? {} : extractFieldsBuiltIn(transcript, lang),
        usedAI: false,
      };
    }
    const data = (await resp.json()) as { fields?: Record<string, unknown> };
    const localFallback = targetFieldId ? {} : extractFieldsBuiltIn(transcript, lang);
    return {
      fields: { ...localFallback, ...(data.fields ?? {}) },
      usedAI: true,
    };
  } catch {
    return {
      fields: targetFieldId ? {} : extractFieldsBuiltIn(transcript, lang),
      usedAI: false,
    };
  }
}
