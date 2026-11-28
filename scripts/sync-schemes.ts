/**
 * Yojana Saathi — Free Zero-Cost Automated Scheme Sync Pipeline
 *
 * Runs daily in GitHub Actions (free tier) or locally via:
 *   npm run sync:schemes
 *   npm run sync:schemes -- --seed-only
 *   npm run sync:schemes -- --dry-run
 *
 * Zero-key live sources included out of the box:
 *   - myScheme.gov.in/schemes live listings (Central, West Bengal, Assam)
 *   - Official portal liveness checks (detects HTTP 410 / persistently vanished schemes)
 *
 * Optional free key sources (auto-enabled if env vars are present):
 *   - data.gov.in Open Government Data API (DATA_GOV_API_KEY + DATA_GOV_RESOURCE_IDS)
 *   - API Setu / myScheme official API (API_SETU_API_KEY + API_SETU_CLIENT_ID + API_SETU_MYSCHEME_URL)
 *   - Gemini free-tier translation/enrichment (GEMINI_API_KEY)
 */

import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';
import type { Scheme, SchemePack } from '../src/engine/types';
import {
  bumpPatchVersion,
  fetchLiveMySchemeCandidates,
  mergeLiveCandidatesIntoPacks,
  type LiveSchemeCandidate,
} from '../src/packs/liveGovernmentFeed';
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

const ARGS = new Set(process.argv.slice(2));
const SEED_ONLY = ARGS.has('--seed-only');
const DRY_RUN = ARGS.has('--dry-run');
const CHECK_LIVENESS = !ARGS.has('--skip-liveness') && !SEED_ONLY;

const MAX_CONSECUTIVE_MISSES_BEFORE_CLOSE = 5;

interface SyncState {
  lastRunAt: string;
  consecutiveMisses: Record<string, number>;
}

interface SyncDiffReport {
  updatedAt: string;
  sourcesChecked: string[];
  added: string[];
  closed: string[];
  reactivated: string[];
  packs: Record<PackStateKey, { version: string; total: number; active: number; closed: number }>;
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
      };
    } catch {
      // ignore corrupted state
    }
  }
  return { lastRunAt: '', consecutiveMisses: {} };
}

function inferStateFromText(text: string): PackStateKey {
  const lower = text.toLowerCase();
  if (/\bwest bengal\b|\bduare sarkar\b|\bbangla\b|\bkolkata\b/.test(lower)) return 'WB';
  if (/\bassam\b|\bguwahati\b|\borunodoi\b|\bnijut moina\b/.test(lower)) return 'AS';
  return 'CENTRAL';
}

async function fetchWithTimeout(url: string, init?: RequestInit, timeoutMs = 7000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36',
        ...(init?.headers ?? {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchDataGovCandidates(): Promise<{ candidates: LiveSchemeCandidate[]; ok: boolean }> {
  const apiKey = process.env.DATA_GOV_API_KEY?.trim();
  const resourceIds = (process.env.DATA_GOV_RESOURCE_IDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (!apiKey || resourceIds.length === 0) return { candidates: [], ok: false };

  const candidates: LiveSchemeCandidate[] = [];
  let anyOk = false;

  for (const resourceId of resourceIds) {
    if (!/^[a-zA-Z0-9-]+$/.test(resourceId)) continue;
    const url = `https://api.data.gov.in/resource/${encodeURIComponent(resourceId)}?api-key=${encodeURIComponent(apiKey)}&format=json&limit=50`;
    try {
      const res = await fetchWithTimeout(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) continue;
      anyOk = true;
      const json = (await res.json()) as { records?: Array<Record<string, unknown>> };
      for (const rec of json.records ?? []) {
        const title = String(rec.scheme_name || rec.scheme || rec.name || rec.title || '').trim();
        const summary = String(rec.benefit || rec.description || rec.objective || title).trim();
        const stateRaw = String(rec.state || rec.state_ut || '').trim();
        const link = String(rec.url || rec.website || 'https://data.gov.in').trim();
        if (!title) continue;
        candidates.push({
          title,
          summary,
          portalUrl: isSafePublicHttpUrl(link) ? link : 'https://data.gov.in',
          stateKey: stateRaw ? inferStateFromText(stateRaw) : inferStateFromText(`${title} ${summary}`),
          sourceName: 'data.gov.in',
          discontinuedHint: /closed|discontinued|inactive/i.test(String(rec.status || '')),
        });
      }
    } catch {
      // continue
    }
  }
  return { candidates, ok: anyOk };
}

async function fetchApiSetuCandidates(): Promise<{ candidates: LiveSchemeCandidate[]; ok: boolean }> {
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

    const candidates: LiveSchemeCandidate[] = [];
    for (const item of list) {
      const title = String(item.schemeName || item.name || item.title || '').trim();
      const summary = String(item.briefDescription || item.benefit || title).trim();
      const slug = String(item.slug || '').trim();
      const url = slug
        ? `https://www.myscheme.gov.in/schemes/${encodeURIComponent(slug)}`
        : String(item.url || 'https://www.myscheme.gov.in');
      if (!title) continue;
      candidates.push({
        title,
        summary,
        portalUrl: isSafePublicHttpUrl(url) ? url : 'https://www.myscheme.gov.in',
        stateKey: inferStateFromText(`${String(item.state || '')} ${title}`),
        sourceName: 'myscheme.gov.in (API Setu)',
        discontinuedHint: String(item.status || '').toLowerCase() === 'closed',
      });
    }
    return { candidates, ok: true };
  } catch {
    return { candidates: [], ok: false };
  }
}

async function enrichNewSchemesWithOptionalGemini(schemes: Scheme[]): Promise<void> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || schemes.length === 0) return;

  const ai = new GoogleGenAI({ apiKey });
  for (const scheme of schemes.slice(0, 8)) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Provide concise accurate 1-sentence benefit summaries in English, Bengali, and Assamese for this Indian government scheme: "${scheme.name.en}" (${scheme.state ?? 'Central'}). Return JSON.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              name_bn: { type: Type.STRING },
              name_as: { type: Type.STRING },
              benefit_en: { type: Type.STRING },
              benefit_bn: { type: Type.STRING },
              benefit_as: { type: Type.STRING },
            },
          },
        },
      });
      const parsed = JSON.parse(response.text || '{}') as Record<string, string | undefined>;
      if (parsed.name_bn) scheme.name.bn = parsed.name_bn.trim();
      if (parsed.name_as) scheme.name.as = parsed.name_as.trim();
      if (parsed.benefit_en) scheme.benefit.en = parsed.benefit_en.trim();
      if (parsed.benefit_bn) scheme.benefit.bn = parsed.benefit_bn.trim();
      if (parsed.benefit_as) scheme.benefit.as = parsed.benefit_as.trim();
    } catch {
      // Keep deterministic benefit text on quota/error
      break;
    }
  }
}

async function checkPortalLiveness(url: string): Promise<'ok' | 'gone' | 'unreachable'> {
  if (!isSafePublicHttpUrl(url)) return 'unreachable';
  try {
    const res = await fetchWithTimeout(url, { method: 'HEAD', redirect: 'follow' }, 5000);
    if (res.status === 410) return 'gone';
    if (res.ok || (res.status >= 300 && res.status < 405) || res.status === 403) return 'ok';
    return 'unreachable';
  } catch {
    return 'unreachable';
  }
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

async function runSync(): Promise<void> {
  const today = new Date().toISOString().slice(0, 10);
  let packs = loadBasePacks();
  const syncState = loadSyncState();

  const sourcesChecked: string[] = [];
  const added: string[] = [];
  const closed: string[] = [];
  const reactivated: string[] = [];

  if (!SEED_ONLY) {
    const [mySchemeLive, dataGov, apiSetu] = await Promise.all([
      fetchLiveMySchemeCandidates(),
      fetchDataGovCandidates(),
      fetchApiSetuCandidates(),
    ]);

    sourcesChecked.push(...mySchemeLive.sourcesChecked);
    if (dataGov.ok) sourcesChecked.push('data.gov.in');
    if (apiSetu.ok) sourcesChecked.push('myscheme.gov.in (API Setu)');

    const allCandidates = [
      ...apiSetu.candidates,
      ...dataGov.candidates,
      ...mySchemeLive.candidates,
    ];

    const merged = mergeLiveCandidatesIntoPacks(packs, allCandidates, sourcesChecked, { today });
    packs = merged.packs;
    added.push(...merged.added);
    closed.push(...merged.closed);
    reactivated.push(...merged.reactivated);

    if (added.length > 0) {
      const newlyAddedSchemes: Scheme[] = [];
      for (const stateKey of ['CENTRAL', 'WB', 'AS'] as PackStateKey[]) {
        for (const s of packs[stateKey].schemes) {
          if (added.includes(s.id)) newlyAddedSchemes.push(s);
        }
      }
      await enrichNewSchemesWithOptionalGemini(newlyAddedSchemes);
    }

    if (CHECK_LIVENESS) {
      sourcesChecked.push('official_portal_liveness');
      const livenessChanged = new Set<PackStateKey>();
      for (const stateKey of ['CENTRAL', 'WB', 'AS'] as PackStateKey[]) {
        for (const scheme of packs[stateKey].schemes) {
          if (scheme.verified_by === 'myscheme_live_sync') continue;
          const outcome = await checkPortalLiveness(scheme.source_url);
          if (outcome === 'ok') {
            syncState.consecutiveMisses[scheme.id] = 0;
          } else if (outcome === 'gone') {
            syncState.consecutiveMisses[scheme.id] = MAX_CONSECUTIVE_MISSES_BEFORE_CLOSE;
            if (scheme.status !== 'closed') {
              scheme.status = 'closed';
              scheme.last_verified = today;
              closed.push(scheme.id);
              livenessChanged.add(stateKey);
            }
          } else {
            const misses = (syncState.consecutiveMisses[scheme.id] || 0) + 1;
            syncState.consecutiveMisses[scheme.id] = misses;
            if (misses >= MAX_CONSECUTIVE_MISSES_BEFORE_CLOSE && scheme.status === 'active') {
              scheme.status = 'paused';
              scheme.last_verified = today;
              closed.push(scheme.id);
              livenessChanged.add(stateKey);
            }
          }
        }
        if (livenessChanged.has(stateKey) && !merged.changedStates.includes(stateKey)) {
          packs[stateKey].version = bumpPatchVersion(packs[stateKey].version);
          packs[stateKey].updatedAt = today;
        }
      }
    }
  } else {
    sourcesChecked.push('bundled_seed');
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
    `[sync-schemes] Complete. Sources: ${sourcesChecked.join(', ')} | Added: ${added.length}, Closed/Paused: ${closed.length}, Reactivated: ${reactivated.length}`
  );
}

runSync().catch((err) => {
  console.error('[sync-schemes] Sync failed:', err);
  process.exitCode = 1;
});
