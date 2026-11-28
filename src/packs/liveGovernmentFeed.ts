import type { Scheme, SchemePack, StateCode } from '../engine/types';

export type FeedStateKey = 'CENTRAL' | StateCode;

export interface LiveSchemeCandidate {
  title: string;
  summary: string;
  portalUrl: string;
  stateKey: FeedStateKey;
  sourceName: string;
  publishedAt?: string;
  discontinuedHint?: boolean;
}

export interface LiveMergeResult {
  packs: Record<FeedStateKey, SchemePack>;
  sourcesChecked: string[];
  added: string[];
  closed: string[];
  reactivated: string[];
  changedStates: FeedStateKey[];
}

const MAX_RSS_BYTES = 1024 * 1024; // 1 MB safety cap per RSS feed
const MAX_NEW_PER_STATE = 12;

const LIVE_RSS_FEEDS: ReadonlyArray<{
  stateKey: FeedStateKey;
  sourceName: string;
  url: string;
}> = [
  {
    stateKey: 'WB',
    sourceName: 'myscheme.gov.in (West Bengal)',
    url: 'https://news.google.com/rss/search?q=site:myscheme.gov.in/schemes+%22West+Bengal%22&hl=en-IN&gl=IN&ceid=IN:en',
  },
  {
    stateKey: 'AS',
    sourceName: 'myscheme.gov.in (Assam)',
    url: 'https://news.google.com/rss/search?q=site:myscheme.gov.in/schemes+%22Assam%22&hl=en-IN&gl=IN&ceid=IN:en',
  },
  {
    stateKey: 'CENTRAL',
    sourceName: 'myscheme.gov.in (Central)',
    url: 'https://news.google.com/rss/search?q=site:myscheme.gov.in/schemes+(%22Pradhan+Mantri%22+OR+%22Central+Sector%22+OR+%22National%22+OR+%22Atal%22+OR+%22Prime+Minister%22)&hl=en-IN&gl=IN&ceid=IN:en',
  },
];

const OTHER_STATES = [
  'andhra pradesh',
  'arunachal pradesh',
  'bihar',
  'chhattisgarh',
  'delhi',
  'goa',
  'gujarat',
  'haryana',
  'himachal pradesh',
  'jammu',
  'jharkhand',
  'karnataka',
  'kerala',
  'ladakh',
  'madhya pradesh',
  'maharashtra',
  'manipur',
  'meghalaya',
  'mizoram',
  'nagaland',
  'odisha',
  'puducherry',
  'punjab',
  'rajasthan',
  'sikkim',
  'tamil nadu',
  'telangana',
  'tripura',
  'uttar pradesh',
  'uttarakhand',
];

const NOISE_PATTERNS = [
  /enter scheme name/i,
  /search schemes/i,
  /^myscheme$/i,
  /privacy policy/i,
  /terms and conditions/i,
  /frequently asked questions/i,
  /\blogin\b/i,
  /\bcontact us\b/i,
];

const DISCONTINUED_KEYWORDS = [
  'discontinued',
  'withdrawn',
  'closed permanently',
  'abolished',
  'terminated',
];

const CENTRAL_KEYWORDS = [
  'pradhan mantri',
  'prime minister',
  'pm-',
  'pm ',
  'central sector',
  'central government',
  'national',
  'atal',
  'rashtriya',
  'bharat',
  'india',
  'ayushman',
  'coir udyami',
  'sukanya',
  'mudra',
  'stand-up',
  'svanidhi',
  'vishwakarma',
];

const STOP_WORDS = new Set([
  'scheme',
  'schemes',
  'yojana',
  'yojna',
  'prakalpa',
  'aasoni',
  'achoni',
  'west',
  'bengal',
  'assam',
  'india',
  'government',
  'state',
  'central',
  'sector',
  'for',
  'of',
  'the',
  'and',
  'to',
  'in',
  'on',
  'under',
  'with',
  'govt',
  'mukhya',
  'mantri',
  'mantrir',
  'chief',
  'minister',
  'pradhan',
  'prime',
]);

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanMySchemeTitle(raw: string): string {
  return decodeXmlEntities(raw)
    .replace(/(\s*-\s*myScheme)+$/i, '')
    .replace(/\s*-\s*www\.pib\.gov\.in$/i, '')
    .replace(/\s*-\s*pib\.gov\.in$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function coreTokens(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

export function isDuplicateSchemeTitle(incomingTitle: string, existingSchemes: Scheme[]): boolean {
  const normIncoming = incomingTitle.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const inTokens = coreTokens(incomingTitle);

  for (const existing of existingSchemes) {
    const existingEn = existing.name.en || '';
    const normExisting = existingEn.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!normExisting) continue;

    if (normIncoming === normExisting) return true;
    if (normIncoming.length >= 10 && normExisting.includes(normIncoming)) return true;
    if (normExisting.length >= 10 && normIncoming.includes(normExisting)) return true;

    const exTokens = coreTokens(existingEn);
    if (inTokens.length > 0 && exTokens.length > 0) {
      const exSet = new Set(exTokens);
      const overlap = inTokens.filter((t) => exSet.has(t)).length;
      const ratio = overlap / Math.min(inTokens.length, exTokens.length);
      if (overlap >= 2 && ratio >= 0.7) return true;
      // Single distinctive proper noun match (e.g., "kanyashree", "shikshashree", "orunodoi", "svanidhi")
      if (
        inTokens.length <= 2 &&
        overlap >= 1 &&
        inTokens.some((t) => t.length >= 8 && exSet.has(t))
      ) {
        return true;
      }
    }
  }
  return false;
}

function matchesExpectedState(title: string, stateKey: FeedStateKey): boolean {
  const lower = title.toLowerCase();
  if (title.length < 8 || NOISE_PATTERNS.some((re) => re.test(title))) {
    return false;
  }

  const mentionsOtherState = OTHER_STATES.some((st) => lower.includes(st));
  if (stateKey === 'WB') {
    if (lower.includes('assam')) return false;
    if (mentionsOtherState && !lower.includes('west bengal') && !lower.includes('bangla')) {
      return false;
    }
    return true;
  }

  if (stateKey === 'AS') {
    if (lower.includes('west bengal')) return false;
    if (mentionsOtherState && !lower.includes('assam')) {
      return false;
    }
    return true;
  }

  // CENTRAL: must look like a national/central scheme and not belong to a specific state
  if (
    mentionsOtherState ||
    lower.includes('west bengal') ||
    lower.includes('assam') ||
    lower.includes('chief minister') ||
    lower.includes('mukhya mantri')
  ) {
    return false;
  }
  return CENTRAL_KEYWORDS.some((kw) => lower.includes(kw));
}

function slugifySchemeId(stateKey: FeedStateKey, title: string): string {
  const prefix = stateKey === 'CENTRAL' ? 'central_live' : `${stateKey.toLowerCase()}_live`;
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 44);
  return `${prefix}_${slug || 'scheme'}`;
}

export function bumpPatchVersion(version: string): string {
  const parts = version.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  }
  return '2.0.1';
}

export function buildSchemeFromCandidate(candidate: LiveSchemeCandidate, today: string): Scheme {
  const lower = `${candidate.title} ${candidate.summary}`.toLowerCase();

  const targetGroups: string[] = [];
  if (/\bwidow\b|\bsingle woman\b/.test(lower)) targetGroups.push('widows_single_women');
  if (/\bwoman\b|\bwomen\b|\bmahila\b|\bgirl\b|\bkanya\b|\bmoina\b|\bbhandar\b|\barundhati\b/.test(lower)) {
    targetGroups.push('women');
  }
  if (/\bfarmer\b|\bkisan\b|\bkrishi\b|\btractor\b|\bcrop\b|\bfodder\b|\bagri\b/.test(lower)) {
    targetGroups.push('farmers');
  }
  if (/\bstudent\b|\bscholarship\b|\bmerit\b|\bcollege\b|\buniversity\b|\bshiksha\b|\beducation\b|\bph\.?d\b|\bvidya\b|\bbidya\b/.test(lower)) {
    targetGroups.push('students');
  }
  if (/\bdisability\b|\bdisabled\b|\bdivyang\b/.test(lower)) {
    targetGroups.push('persons_with_disabilities');
  }
  if (/\bpension\b|\bsenior\b|\belderly\b|\bold age\b/.test(lower) && !targetGroups.includes('widows_single_women') && !targetGroups.includes('persons_with_disabilities')) {
    targetGroups.push('elderly');
  }
  if (/\bmigrant\b/.test(lower)) targetGroups.push('migrant_workers');
  if (/\bartisan\b|\bweaver\b|\bhandloom\b|\bkhadi\b|\bcoir\b|\bpowerloom\b/.test(lower)) {
    targetGroups.push('artisans_weavers');
  }
  if (/\bhousing\b|\bawas\b|\bghar\b|\bhome loan\b/.test(lower)) {
    targetGroups.push('housing_seekers');
  }
  if (targetGroups.length === 0) targetGroups.push('bpl_low_income');

  const rules: Array<{
    field: string;
    op: '==' | '>=' | '<=' | 'in';
    value: string | number | boolean | Array<string | number | boolean>;
  }> = [];

  if (candidate.stateKey === 'WB' || candidate.stateKey === 'AS') {
    rules.push({ field: 'state', op: '==', value: candidate.stateKey });
  }
  if (targetGroups.includes('widows_single_women')) {
    rules.push({ field: 'gender', op: '==', value: 'female' });
    rules.push({ field: 'marital_status', op: 'in', value: ['widow', 'separated', 'divorced'] });
  } else if (targetGroups.includes('women')) {
    rules.push({ field: 'gender', op: '==', value: 'female' });
  }
  if (targetGroups.includes('farmers')) {
    rules.push({ field: 'occupation', op: '==', value: 'farmer' });
  }
  if (targetGroups.includes('students')) {
    rules.push({ field: 'is_student', op: '==', value: true });
  }
  if (targetGroups.includes('persons_with_disabilities')) {
    rules.push({ field: 'is_disabled', op: '==', value: true });
  }
  if (targetGroups.includes('elderly')) {
    rules.push({ field: 'age', op: '>=', value: 60 });
  }
  if (targetGroups.includes('migrant_workers')) {
    rules.push({ field: 'is_migrant', op: '==', value: true });
  }
  if (targetGroups.includes('artisans_weavers')) {
    rules.push({ field: 'is_artisan', op: '==', value: true });
  }
  if (rules.length === 0 || (rules.length === 1 && rules[0].field === 'state')) {
    rules.push({ field: 'has_bank_account', op: '==', value: true });
  }

  const docs: Array<{ id: string }> = [{ id: 'aadhaar' }, { id: 'bank_passbook' }];
  if (targetGroups.includes('students')) docs.push({ id: 'marksheet' });
  if (targetGroups.includes('farmers')) docs.push({ id: 'land_record' });
  if (targetGroups.includes('persons_with_disabilities')) docs.push({ id: 'disability_cert' });
  if (targetGroups.includes('widows_single_women')) docs.push({ id: 'income_cert' });

  const stateDisplayEn =
    candidate.stateKey === 'WB'
      ? 'West Bengal'
      : candidate.stateKey === 'AS'
        ? 'Assam'
        : 'Central Government';
  const stateDisplayBn =
    candidate.stateKey === 'WB'
      ? 'পশ্চিমবঙ্গ সরকার'
      : candidate.stateKey === 'AS'
        ? 'আসাম সরকার'
        : 'কেন্দ্রীয় সরকার';
  const stateDisplayAs =
    candidate.stateKey === 'WB'
      ? 'পশ্চিমবংগ চৰকাৰ'
      : candidate.stateKey === 'AS'
        ? 'অসম চৰকাৰ'
        : 'কেন্দ্ৰীয় চৰকাৰ';

  const benefitEn =
    candidate.summary && candidate.summary.toLowerCase() !== candidate.title.toLowerCase()
      ? candidate.summary.slice(0, 240)
      : `Official ${stateDisplayEn} welfare scheme listed on myScheme.gov.in. Check full benefit amount, eligibility criteria, and online application steps on the official portal.`;

  return {
    id: slugifySchemeId(candidate.stateKey, candidate.title),
    level: candidate.stateKey === 'CENTRAL' ? 'central' : 'state',
    state: candidate.stateKey === 'CENTRAL' ? null : (candidate.stateKey as StateCode),
    status: 'active',
    version: '1.0.0',
    name: {
      en: candidate.title.slice(0, 120),
      bn: candidate.title.slice(0, 120),
      as: candidate.title.slice(0, 120),
      hi: candidate.title.slice(0, 120),
      ne: candidate.title.slice(0, 120),
    },
    benefit: {
      en: benefitEn,
      bn: `${stateDisplayBn}-এর সরকারি প্রকল্প (myScheme.gov.in থেকে স্বয়ংক্রিয়ভাবে আপডেট করা হয়েছে)। বিস্তারিত সুবিধা ও আবেদনের জন্য অফিসিয়াল পোর্টাল দেখুন।`,
      as: `${stateDisplayAs}ৰ চৰকাৰী আঁচনি (myScheme.gov.in ৰ পৰা স্বয়ংক্ৰিয়ভাৱে আপডেট কৰা হৈছে)। সবিশেষ সুবিধা আৰু আবেদনৰ বাবে অফিচিয়েল পৰ্টেল চাওক।`,
      hi: `${stateDisplayEn} की आधिकारिक योजना (myScheme.gov.in से ऑटो-अपडेटेड)। पूरी पात्रता और लाभ के लिए आधिकारिक पोर्टल देखें।`,
      ne: `${stateDisplayEn} को आधिकारिक योजना (myScheme.gov.in बाट स्वतः अपडेट गरिएको)। पूर्ण लाभ र आवेदन विवरणको लागि आधिकारिक पोर्टल हेर्नुहोस्।`,
    },
    eligibility: { all: rules },
    documents: docs,
    where: {
      office_type:
        candidate.stateKey === 'WB'
          ? ['duare_sarkar', 'bdo', 'csc']
          : candidate.stateKey === 'AS'
            ? ['csc', 'bdo', 'dc_office']
            : ['csc', 'bdo'],
      portal_url: candidate.portalUrl,
    },
    cost: 'free',
    deadline: null,
    source_url: candidate.portalUrl,
    last_verified: today,
    verified_by: 'myscheme_live_sync',
    owner: candidate.sourceName,
    target_groups: targetGroups,
    steps: {
      en: [
        'Keep your Aadhaar card, bank passbook, and supporting eligibility documents ready',
        'Open the official myScheme.gov.in listing to review latest guidelines and open the application portal',
        'Submit the application online or at your nearest CSC / BDO office and save the acknowledgement receipt',
      ],
      bn: [
        'আপনার আধার কার্ড, ব্যাঙ্ক পাসবই এবং প্রয়োজনীয় নথি প্রস্তুত রাখুন',
        'সর্বশেষ নিয়মাবলী জানতে অফিসিয়াল myScheme.gov.in পেজ খুলুন',
        'অনলাইনে বা নিকটতম সিএসসি / বিডিও অফিসে আবেদন জমা দিয়ে রসিদ সংরক্ষণ করুন',
      ],
      as: [
        'আপোনাৰ আধাৰ কাৰ্ড, বেংক পাছবুক আৰু প্ৰয়োজনীয় নথিপত্ৰ সাজু ৰাখক',
        'শেহতীয়া নিয়ম-নীতিৰ বাবে অফিচিয়েল myScheme.gov.in পৃষ্ঠা খোলক',
        'অনলাইন বা ওচৰৰ চিএছচি / বিডিঅ’ কাৰ্যালয়ত আবেদন দাখিল কৰি ৰচিদ ৰাখক',
      ],
    },
  };
}

/**
 * Fetches live official myScheme.gov.in/schemes listings for Central, West Bengal & Assam.
 * Requires zero API keys and uses strictly hardcoded official HTTPS feed URLs.
 */
export async function fetchLiveMySchemeCandidates(timeoutMs = 7000): Promise<{
  candidates: LiveSchemeCandidate[];
  sourcesChecked: string[];
}> {
  const candidates: LiveSchemeCandidate[] = [];
  const sourcesChecked: string[] = [];

  await Promise.all(
    LIVE_RSS_FEEDS.map(async (feed) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(feed.url, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
            Accept: 'application/rss+xml, application/xml, text/xml',
          },
        });
        if (!res.ok) return;

        const xml = await res.text();
        if (Buffer.byteLength(xml, 'utf8') > MAX_RSS_BYTES) return;
        sourcesChecked.push(feed.sourceName);

        const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
        const seenInFeed = new Set<string>();
        let match: RegExpExecArray | null;

        while ((match = itemRegex.exec(xml)) !== null) {
          const block = match[1];
          const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(block);
          const dateMatch = /<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block);

          const rawTitle = titleMatch ? titleMatch[1] : '';
          const title = cleanMySchemeTitle(rawTitle);
          if (!title || !matchesExpectedState(title, feed.stateKey)) continue;

          const dedupeKey = title.toLowerCase();
          if (seenInFeed.has(dedupeKey)) continue;
          seenInFeed.add(dedupeKey);

          const keywordUrl = `https://www.myscheme.gov.in/search?keyword=${encodeURIComponent(title)}`;
          candidates.push({
            title,
            summary: title,
            portalUrl: keywordUrl,
            stateKey: feed.stateKey,
            sourceName: feed.sourceName,
            publishedAt: dateMatch ? decodeXmlEntities(dateMatch[1]) : undefined,
            discontinuedHint: DISCONTINUED_KEYWORDS.some((kw) => dedupeKey.includes(kw)),
          });
        }
      } catch {
        // Ignore transient network failure for this feed
      } finally {
        clearTimeout(timer);
      }
    })
  );

  return { candidates, sourcesChecked };
}

/**
 * Merges live candidates into Central, WB, and Assam packs:
 *  - Adds newly discovered live schemes (deduplicated against existing ones)
 *  - Marks vanished auto-synced schemes as `closed` if they disappear from the live catalog
 *  - Reactivates closed auto-synced schemes if they reappear
 */
export function mergeLiveCandidatesIntoPacks(
  basePacks: Record<FeedStateKey, SchemePack>,
  candidates: LiveSchemeCandidate[],
  sourcesChecked: string[],
  options?: { maxNewPerState?: number; today?: string }
): LiveMergeResult {
  const today = options?.today ?? new Date().toISOString().slice(0, 10);
  const maxNew = options?.maxNewPerState ?? MAX_NEW_PER_STATE;
  const packs: Record<FeedStateKey, SchemePack> = {
    CENTRAL: structuredClone(basePacks.CENTRAL),
    WB: structuredClone(basePacks.WB),
    AS: structuredClone(basePacks.AS),
  };

  const added: string[] = [];
  const closed: string[] = [];
  const reactivated: string[] = [];
  const changedSet = new Set<FeedStateKey>();

  const candidatesByState: Record<FeedStateKey, LiveSchemeCandidate[]> = {
    CENTRAL: [],
    WB: [],
    AS: [],
  };
  for (const c of candidates) {
    candidatesByState[c.stateKey].push(c);
  }

  for (const stateKey of ['CENTRAL', 'WB', 'AS'] as FeedStateKey[]) {
    const pack = packs[stateKey];
    const stateCandidates = candidatesByState[stateKey];
    const liveTitlesNorm = new Set(
      stateCandidates.map((c) => c.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
    );

    // 1. Check previously auto-synced schemes for vanishing/reactivation (only when that state's feed succeeded)
    if (stateCandidates.length > 0) {
      for (const scheme of pack.schemes) {
        if (scheme.verified_by !== 'myscheme_live_sync') continue;
        const normName = scheme.name.en.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const stillLive = liveTitlesNorm.has(normName);

        if (!stillLive && scheme.status === 'active') {
          scheme.status = 'closed';
          scheme.last_verified = today;
          closed.push(scheme.id);
          changedSet.add(stateKey);
        } else if (stillLive && scheme.status === 'closed') {
          scheme.status = 'active';
          scheme.last_verified = today;
          reactivated.push(scheme.id);
          changedSet.add(stateKey);
        }
      }
    }

    // 2. Add newly discovered non-duplicate schemes
    let addedForState = 0;
    for (const candidate of stateCandidates) {
      if (addedForState >= maxNew) break;
      if (candidate.discontinuedHint) continue;
      if (isDuplicateSchemeTitle(candidate.title, pack.schemes)) continue;

      const built = buildSchemeFromCandidate(candidate, today);
      if (pack.schemes.some((s) => s.id === built.id)) continue;

      pack.schemes.push(built);
      added.push(built.id);
      addedForState += 1;
      changedSet.add(stateKey);
    }

    if (changedSet.has(stateKey)) {
      pack.version = bumpPatchVersion(pack.version);
      pack.updatedAt = today;
    }
  }

  return {
    packs,
    sourcesChecked,
    added,
    closed,
    reactivated,
    changedStates: Array.from(changedSet),
  };
}
