/**
 * Yojana Saathi — Free Zero-Cost Automated Scheme Sync Pipeline
 *
 * Designed to run daily in GitHub Actions (free tier) or locally via:
 *   npm run sync:schemes
 *   npm run sync:schemes -- --seed-only
 *   npm run sync:schemes -- --dry-run
 *
 * Data sources (all 100% free):
 *   1. PIB India official RSS feed (public XML, no key required)
 *   2. data.gov.in Open Government Data API (optional free DATA_GOV_API_KEY)
 *   3. myScheme / API Setu (optional free API_SETU_API_KEY + API_SETU_CLIENT_ID)
 *   4. Official Central, West Bengal & Assam portal liveness verification
 *      - Automatically marks discontinued / HTTP 410 / persistently vanished schemes as `closed`
 *      - Automatically revives schemes if their official portal returns online
 *   5. Optional free-tier Gemini structuring (GEMINI_API_KEY) for newly discovered schemes
 *      with deterministic rule-based fallback when no key is present.
 *
 * Output:
 *   public/packs/central.json
 *   public/packs/wb.json
 *   public/packs/as.json
 *   public/packs/manifest.json
 *   public/packs/sync-state.json
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import type { Scheme, SchemePack, StateCode } from '../src/engine/types';
import {
  isSafePublicHttpUrl,
  isSafeRemoteFeedUrl,
  validateSchemePack,
  type PackStateKey,
} from '../src/packs/packFeed';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'public', 'packs');
const SYNC_STATE_PATH = path.join(OUTPUT_DIR, 'sync-state.json');
const BUNDLED_PACKS_PATH = path.join(ROOT_DIR, 'src', 'packs', 'sample_packs.json');
const FIELDS_CATALOG_PATH = path.join(ROOT_DIR, 'src', 'packs', 'fields.json');
const DOCS_CATALOG_PATH = path.join(ROOT_DIR, 'src', 'packs', 'documents_catalog.json');

const ARGS = new Set(process.argv.slice(2));
const SEED_ONLY = ARGS.has('--seed-only');
const DRY_RUN = ARGS.has('--dry-run');
const CHECK_LIVENESS = !ARGS.has('--skip-liveness') && !SEED_ONLY;

const MAX_CONSECUTIVE_MISSES_BEFORE_CLOSE = 5;
const PIB_RSS_URL = 'https://pib.gov.in/RssMain.aspx?ModId=6&Lang=1&Regid=3';

interface RawUpstreamCandidate {
  title: string;
  summary: string;
  url: string;
  stateKey: PackStateKey;
  sourceName: string;
  publishedAt?: string;
  discontinuedHint?: boolean;
}

interface SyncState {
  lastRunAt: string;
  consecutiveMisses: Record<string, number>;
  seenExternalUrls: string[];
}

interface SyncDiffReport {
  updatedAt: string;
  sourcesChecked: string[];
  added: string[];
  closed: string[];
  reactivated: string[];
  packs: Record<PackStateKey, { version: string; total: number; active: number; closed: number }>;
}

const SCHEME_KEYWORDS = [
  'yojana',
  'scheme',
  'pension',
  'scholarship',
  'subsidy',
  'bhandar',
  'orunodoi',
  'swasthya',
  'kanyashree',
  'ayushman',
  'pm-kisan',
  'awas',
  'welfare',
  'benefit',
  'stipend',
  'mission',
  'nijut moina',
  'krishak bandhu',
];

const DISCONTINUED_KEYWORDS = [
  'discontinued',
  'withdrawn',
  'closed permanently',
  'abolished',
  'merged and closed',
  'scheme terminated',
];

function slugifyId(prefix: string, title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 42);
  return `${prefix}_${slug || 'scheme'}`;
}

function normalizeTitle(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function bumpPatchVersion(version: string): string {
  const parts = version.split('.').map((p) => Number.parseInt(p, 10));
  if (parts.length === 3 && parts.every((n) => Number.isFinite(n))) {
    return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  }
  return '2.0.1';
}

function loadJsonFile<T>(filePath: string): T {
  return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T;
}

function loadBasePacks(): Record<PackStateKey, SchemePack> {
  const bundled = loadJsonFile<Record<PackStateKey, SchemePack>>(BUNDLED_PACKS_PATH);
  const result = {} as Record<PackStateKey, SchemePack>;

  for (const stateKey of ['CENTRAL', 'WB', 'AS'] as PackStateKey[]) {
    const syncedPath = path.join(OUTPUT_DIR, `${stateKey.toLowerCase()}.json`);
    if (!SEED_ONLY && fs.existsSync(syncedPath)) {
      try {
        const parsed = validateSchemePack(loadJsonFile(syncedPath), stateKey);
        if (parsed) {
          result[stateKey] = parsed;
          continue;
        }
      } catch {
        // Fall back to bundled pack
      }
    }
    result[stateKey] = structuredClone(bundled[stateKey]);
  }
  return result;
}

function loadSyncState(): SyncState {
  if (fs.existsSync(SYNC_STATE_PATH)) {
    try {
      const parsed = loadJsonFile<SyncState>(SYNC_STATE_PATH);
      return {
        lastRunAt: parsed.lastRunAt || '',
        consecutiveMisses: parsed.consecutiveMisses || {},
        seenExternalUrls: Array.isArray(parsed.seenExternalUrls) ? parsed.seenExternalUrls : [],
      };
    } catch {
      // ignore corrupted state
    }
  }
  return { lastRunAt: '', consecutiveMisses: {}, seenExternalUrls: [] };
}

function inferStateFromText(text: string): PackStateKey {
  const lower = text.toLowerCase();
  if (/\bwest bengal\b|\bduare sarkar\b|\bbangla\b|\bkolkata\b/.test(lower)) return 'WB';
  if (/\bassam\b|\bguwahati\b|\borunodoi\b|\bnijut moina\b/.test(lower)) return 'AS';
  return 'CENTRAL';
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'YojanaSaathi-SyncBot/2.0 (Open Civic Scheme Navigator)',
        ...(init?.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Source 1: Official PIB India RSS feed (free, public XML, zero API key required)
 */
async function fetchPibCandidates(): Promise<{ candidates: RawUpstreamCandidate[]; ok: boolean }> {
  try {
    const res = await fetchWithTimeout(PIB_RSS_URL, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
    });
    if (!res.ok) return { candidates: [], ok: false };
    const xml = await res.text();
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    const candidates: RawUpstreamCandidate[] = [];

    let match: RegExpExecArray | null;
    while ((match = itemRegex.exec(xml)) !== null) {
      const block = match[1];
      const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(block);
      const descMatch = /<description>([\s\S]*?)<\/description>/i.exec(block);
      const linkMatch = /<link>([\s\S]*?)<\/link>/i.exec(block);
      const dateMatch = /<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block);

      const title = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
      const summary = descMatch ? decodeXmlEntities(descMatch[1]) : '';
      const url = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
      const combined = `${title} ${summary}`.toLowerCase();

      if (!title || !isSafePublicHttpUrl(url)) continue;
      const matchesScheme = SCHEME_KEYWORDS.some((kw) => combined.includes(kw));
      if (!matchesScheme) continue;

      candidates.push({
        title,
        summary: summary || title,
        url,
        stateKey: inferStateFromText(combined),
        sourceName: 'pib.gov.in',
        publishedAt: dateMatch ? decodeXmlEntities(dateMatch[1]) : undefined,
        discontinuedHint: DISCONTINUED_KEYWORDS.some((kw) => combined.includes(kw)),
      });
    }

    return { candidates: candidates.slice(0, 15), ok: true };
  } catch {
    return { candidates: [], ok: false };
  }
}

/**
 * Source 2: Open Government Data (data.gov.in) — uses free DATA_GOV_API_KEY if configured
 */
async function fetchDataGovCandidates(): Promise<{ candidates: RawUpstreamCandidate[]; ok: boolean }> {
  const apiKey = process.env.DATA_GOV_API_KEY?.trim();
  const resourceIds = (process.env.DATA_GOV_RESOURCE_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (!apiKey || resourceIds.length === 0) {
    return { candidates: [], ok: false };
  }

  const candidates: RawUpstreamCandidate[] = [];
  let anyOk = false;

  for (const resourceId of resourceIds) {
    if (!/^[a-zA-Z0-9-]+$/.test(resourceId)) continue;
    const url = `https://api.data.gov.in/resource/${encodeURIComponent(resourceId)}?api-key=${encodeURIComponent(apiKey)}&format=json&limit=50`;
    try {
      const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) continue;
      anyOk = true;
      const json = (await res.json()) as { records?: Array<Record<string, unknown>> };
      const records = Array.isArray(json.records) ? json.records : [];

      for (const rec of records) {
        const title = String(
          rec.scheme_name || rec.scheme || rec.name || rec.title || ''
        ).trim();
        const summary = String(
          rec.benefit || rec.description || rec.objective || rec.details || title
        ).trim();
        const stateRaw = String(rec.state || rec.state_ut || rec.level || '').trim();
        const link = String(rec.url || rec.website || rec.portal_url || 'https://data.gov.in').trim();
        const statusRaw = String(rec.status || '').toLowerCase();

        if (!title) continue;
        const stateKey = stateRaw
          ? inferStateFromText(stateRaw)
          : inferStateFromText(`${title} ${summary}`);

        candidates.push({
          title,
          summary,
          url: isSafePublicHttpUrl(link) ? link : 'https://data.gov.in',
          stateKey,
          sourceName: 'data.gov.in',
          discontinuedHint: /closed|discontinued|inactive/.test(statusRaw),
        });
      }
    } catch {
      // continue to next resource
    }
  }

  return { candidates, ok: anyOk };
}

/**
 * Source 3: myScheme / API Setu — uses free API_SETU_API_KEY + API_SETU_CLIENT_ID when approved
 */
async function fetchApiSetuCandidates(): Promise<{ candidates: RawUpstreamCandidate[]; ok: boolean }> {
  const apiKey = process.env.API_SETU_API_KEY?.trim();
  const clientId = process.env.API_SETU_CLIENT_ID?.trim();
  const endpoint = process.env.API_SETU_MYSCHEME_URL?.trim();

  if (!apiKey || !clientId || !endpoint || !isSafeRemoteFeedUrl(endpoint)) {
    return { candidates: [], ok: false };
  }

  try {
    const res = await fetchWithTimeout(endpoint, {
      headers: {
        Accept: 'application/json',
        'X-APISETU-APIKEY': apiKey,
        'X-APISETU-CLIENTID': clientId,
      },
    });
    if (!res.ok) return { candidates: [], ok: false };
    const payload = (await res.json()) as {
      data?: Array<Record<string, unknown>>;
      schemes?: Array<Record<string, unknown>>;
    };
    const list = Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(payload.schemes)
        ? payload.schemes
        : [];

    const candidates: RawUpstreamCandidate[] = [];
    for (const item of list) {
      const title = String(item.schemeName || item.name || item.title || '').trim();
      const summary = String(item.briefDescription || item.benefit || item.description || title).trim();
      const slug = String(item.slug || '').trim();
      const url = slug
        ? `https://www.myscheme.gov.in/schemes/${encodeURIComponent(slug)}`
        : String(item.url || 'https://www.myscheme.gov.in');
      const stateStr = String(item.state || item.nodalMinistryName || '');
      if (!title) continue;

      candidates.push({
        title,
        summary,
        url: isSafePublicHttpUrl(url) ? url : 'https://www.myscheme.gov.in',
        stateKey: inferStateFromText(`${stateStr} ${title}`),
        sourceName: 'myscheme.gov.in',
        discontinuedHint: String(item.status || '').toLowerCase() === 'closed',
      });
    }
    return { candidates, ok: true };
  } catch {
    return { candidates: [], ok: false };
  }
}

/**
 * Checks whether an official portal URL is reachable or explicitly gone (HTTP 410).
 */
async function checkPortalLiveness(url: string): Promise<'ok' | 'gone' | 'unreachable'> {
  if (!isSafePublicHttpUrl(url)) return 'unreachable';
  try {
    const res = await fetchWithTimeout(url, { method: 'HEAD', redirect: 'follow' }, 6000);
    if (res.status === 410) return 'gone';
    if (res.ok || (res.status >= 300 && res.status < 405) || res.status === 403) {
      return 'ok';
    }
    return 'unreachable';
  } catch {
    return 'unreachable';
  }
}

function buildDeterministicScheme(
  candidate: RawUpstreamCandidate,
  today: string
): Scheme {
  const prefix = candidate.stateKey === 'CENTRAL' ? 'central' : candidate.stateKey.toLowerCase();
  const lower = `${candidate.title} ${candidate.summary}`.toLowerCase();

  const targetGroups: string[] = [];
  if (/woman|women|mahila|girl|kanya|bhandar|orunodoi/.test(lower)) targetGroups.push('women');
  if (/farmer|kisan|krishi|crop|agri/.test(lower)) targetGroups.push('farmers');
  if (/student|scholar|college|school|education|merit/.test(lower)) targetGroups.push('students');
  if (/pension|senior|elderly|old age/.test(lower)) targetGroups.push('elderly');
  if (/health|hospital|medical|swasthya|ayushman/.test(lower)) targetGroups.push('bpl_low_income');
  if (/housing|awas|house/.test(lower)) targetGroups.push('housing_seekers');
  if (targetGroups.length === 0) targetGroups.push('bpl_low_income');

  const rules: Array<{ field: string; op: '==' | '>=' | '<=' | 'in'; value: string | number | boolean | Array<string | number | boolean> }> = [];
  if (candidate.stateKey === 'WB' || candidate.stateKey === 'AS') {
    rules.push({ field: 'state', op: '==', value: candidate.stateKey });
  }
  if (targetGroups.includes('women')) {
    rules.push({ field: 'gender', op: '==', value: 'female' });
  }
  if (targetGroups.includes('farmers')) {
    rules.push({ field: 'occupation', op: '==', value: 'farmer' });
  }
  if (targetGroups.includes('students')) {
    rules.push({ field: 'is_student', op: '==', value: true });
  }
  if (targetGroups.includes('elderly')) {
    rules.push({ field: 'age', op: '>=', value: 60 });
  }
  if (rules.length === 0) {
    rules.push({ field: 'has_bank_account', op: '==', value: true });
  }

  return {
    id: slugifyId(prefix, candidate.title),
    level: candidate.stateKey === 'CENTRAL' ? 'central' : 'state',
    state: candidate.stateKey === 'CENTRAL' ? null : (candidate.stateKey as StateCode),
    status: 'unverified',
    version: '1.0.0',
    name: {
      en: candidate.title.slice(0, 120),
      bn: candidate.title.slice(0, 120),
      as: candidate.title.slice(0, 120),
    },
    benefit: {
      en: candidate.summary.slice(0, 260),
      bn: candidate.summary.slice(0, 260),
      as: candidate.summary.slice(0, 260),
    },
    eligibility: { all: rules },
    documents: [{ id: 'aadhaar' }, { id: 'bank_passbook' }],
    where: {
      office_type: candidate.stateKey === 'WB' ? ['duare_sarkar', 'bdo', 'csc'] : ['csc', 'bdo'],
      portal_url: candidate.url,
    },
    cost: 'free',
    deadline: null,
    source_url: candidate.url,
    last_verified: today,
    verified_by: `auto_sync:${candidate.sourceName}`,
    owner: candidate.sourceName,
    target_groups: targetGroups,
    steps: {
      en: [
        'Verify eligibility and keep Aadhaar and bank passbook ready',
        `Visit the official portal (${candidate.url}) or nearest CSC / BDO office`,
        'Submit your application and save the acknowledgement receipt',
      ],
    },
  };
}

/**
 * Optionally enriches newly discovered schemes using Gemini free tier during sync.
 */
async function structureCandidateWithOptionalAi(
  candidate: RawUpstreamCandidate,
  today: string,
  validFieldIds: Set<string>,
  validDocIds: Set<string>
): Promise<Scheme> {
  const fallback = buildDeterministicScheme(candidate, today);
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return fallback;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [
        'Convert this official Indian government scheme announcement into structured JSON for Yojana Saathi.',
        `Allowed field IDs for eligibility rules: ${Array.from(validFieldIds).join(', ')}`,
        `Allowed document IDs: ${Array.from(validDocIds).join(', ')}`,
        `State scope: ${candidate.stateKey}`,
        `Title: ${candidate.title}`,
        `Summary: ${candidate.summary}`,
        `URL: ${candidate.url}`,
      ].join('\n'),
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name_en: { type: Type.STRING },
            name_bn: { type: Type.STRING },
            name_as: { type: Type.STRING },
            benefit_en: { type: Type.STRING },
            benefit_bn: { type: Type.STRING },
            benefit_as: { type: Type.STRING },
            document_ids: { type: Type.ARRAY, items: { type: Type.STRING } },
            target_groups: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['name_en', 'benefit_en'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{}') as {
      name_en?: string;
      name_bn?: string;
      name_as?: string;
      benefit_en?: string;
      benefit_bn?: string;
      benefit_as?: string;
      document_ids?: string[];
      target_groups?: string[];
    };

    const docs = (parsed.document_ids || [])
      .filter((id) => validDocIds.has(id))
      .map((id) => ({ id }));

    return {
      ...fallback,
      name: {
        en: parsed.name_en?.trim() || fallback.name.en,
        bn: parsed.name_bn?.trim() || fallback.name.bn,
        as: parsed.name_as?.trim() || fallback.name.as,
      },
      benefit: {
        en: parsed.benefit_en?.trim() || fallback.benefit.en,
        bn: parsed.benefit_bn?.trim() || fallback.benefit.bn,
        as: parsed.benefit_as?.trim() || fallback.benefit.as,
      },
      documents: docs.length > 0 ? docs : fallback.documents,
      target_groups:
        Array.isArray(parsed.target_groups) && parsed.target_groups.length > 0
          ? parsed.target_groups
          : fallback.target_groups,
    };
  } catch {
    return fallback;
  }
}

async function runSync(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  const packs = loadBasePacks();
  const syncState = loadSyncState();
  const fieldsCatalog = loadJsonFile<Array<{ id: string }>>(FIELDS_CATALOG_PATH);
  const docsCatalog = loadJsonFile<Array<{ id: string }>>(DOCS_CATALOG_PATH);
  const validFieldIds = new Set(fieldsCatalog.map((f) => f.id));
  const validDocIds = new Set(docsCatalog.map((d) => d.id));

  const sourcesChecked: string[] = [];
  const added: string[] = [];
  const closed: string[] = [];
  const reactivated: string[] = [];
  let changedStates = new Set<PackStateKey>();

  if (!SEED_ONLY) {
    const [pib, dataGov, apiSetu] = await Promise.all([
      fetchPibCandidates(),
      fetchDataGovCandidates(),
      fetchApiSetuCandidates(),
    ]);

    if (pib.ok) sourcesChecked.push('pib.gov.in');
    if (dataGov.ok) sourcesChecked.push('data.gov.in');
    if (apiSetu.ok) sourcesChecked.push('myscheme.gov.in');

    const allCandidates = [...apiSetu.candidates, ...dataGov.candidates, ...pib.candidates];
    const seenUrls = new Set(syncState.seenExternalUrls);

    for (const candidate of allCandidates) {
      const pack = packs[candidate.stateKey];
      const normCandidateTitle = normalizeTitle(candidate.title);
      const existing = pack.schemes.find(
        (s) =>
          s.source_url === candidate.url ||
          normalizeTitle(s.name.en) === normCandidateTitle
      );

      if (existing) {
        if (candidate.discontinuedHint && existing.status !== 'closed') {
          existing.status = 'closed';
          existing.last_verified = today;
          closed.push(existing.id);
          changedStates.add(candidate.stateKey);
        }
        continue;
      }

      if (candidate.discontinuedHint || seenUrls.has(candidate.url)) {
        continue;
      }

      const structured = await structureCandidateWithOptionalAi(
        candidate,
        today,
        validFieldIds,
        validDocIds
      );
      if (!pack.schemes.some((s) => s.id === structured.id)) {
        pack.schemes.push(structured);
        seenUrls.add(candidate.url);
        added.push(structured.id);
        changedStates.add(candidate.stateKey);
      }
    }

    syncState.seenExternalUrls = Array.from(seenUrls).slice(-500);

    // Polite liveness check on existing scheme portals to detect vanished/410 schemes
    if (CHECK_LIVENESS) {
      sourcesChecked.push('official_portal_liveness');
      for (const stateKey of ['CENTRAL', 'WB', 'AS'] as PackStateKey[]) {
        for (const scheme of packs[stateKey].schemes) {
          const outcome = await checkPortalLiveness(scheme.source_url);
          if (outcome === 'ok') {
            syncState.consecutiveMisses[scheme.id] = 0;
            if (scheme.status === 'closed' && scheme.verified_by?.startsWith('auto_sync')) {
              scheme.status = 'active';
              scheme.last_verified = today;
              reactivated.push(scheme.id);
              changedStates.add(stateKey);
            }
          } else if (outcome === 'gone') {
            syncState.consecutiveMisses[scheme.id] = MAX_CONSECUTIVE_MISSES_BEFORE_CLOSE;
            if (scheme.status !== 'closed') {
              scheme.status = 'closed';
              scheme.last_verified = today;
              closed.push(scheme.id);
              changedStates.add(stateKey);
            }
          } else {
            const misses = (syncState.consecutiveMisses[scheme.id] || 0) + 1;
            syncState.consecutiveMisses[scheme.id] = misses;
            if (misses >= MAX_CONSECUTIVE_MISSES_BEFORE_CLOSE && scheme.status === 'active') {
              scheme.status = 'paused';
              scheme.last_verified = today;
              closed.push(scheme.id);
              changedStates.add(stateKey);
            }
          }
        }
      }
    }
  } else {
    sourcesChecked.push('bundled_seed');
  }

  for (const stateKey of ['CENTRAL', 'WB', 'AS'] as PackStateKey[]) {
    if (changedStates.has(stateKey)) {
      packs[stateKey].version = bumpPatchVersion(packs[stateKey].version);
      packs[stateKey].updatedAt = today;
    }
  }

  const manifest: SyncDiffReport = {
    updatedAt: new Date().toISOString(),
    sourcesChecked,
    added,
    closed,
    reactivated,
    packs: {
      CENTRAL: summarizePack(packs.CENTRAL),
      WB: summarizePack(packs.WB),
      AS: summarizePack(packs.AS),
    },
  };

  if (DRY_RUN) {
    console.log('[sync-schemes] Dry run summary:', JSON.stringify(manifest, null, 2));
    return;
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  for (const stateKey of ['CENTRAL', 'WB', 'AS'] as PackStateKey[]) {
    const outFile = path.join(OUTPUT_DIR, `${stateKey.toLowerCase()}.json`);
    fs.writeFileSync(outFile, `${JSON.stringify(packs[stateKey], null, 2)}\n`, 'utf8');
  }
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8'
  );
  syncState.lastRunAt = manifest.updatedAt;
  fs.writeFileSync(SYNC_STATE_PATH, `${JSON.stringify(syncState, null, 2)}\n`, 'utf8');

  console.log(
    `[sync-schemes] Complete. Added: ${added.length}, Closed/Paused: ${closed.length}, Reactivated: ${reactivated.length}`
  );
}

function summarizePack(pack: SchemePack) {
  const active = pack.schemes.filter(
    (s) => s.status === 'active' || s.status === 'unverified'
  ).length;
  const closed = pack.schemes.filter(
    (s) => s.status === 'closed' || s.status === 'paused'
  ).length;
  return {
    version: pack.version,
    total: pack.schemes.length,
    active,
    closed,
  };
}

runSync().catch((err) => {
  console.error('[sync-schemes] Sync failed:', err);
  process.exitCode = 1;
});
