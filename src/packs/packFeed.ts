import fs from 'node:fs';
import path from 'node:path';
import type { Scheme, SchemePack, StateCode } from '../engine/types';
import {
  fetchLiveMySchemeCandidates,
  mergeLiveCandidatesIntoPacks,
} from './liveGovernmentFeed';

export type PackStateKey = 'CENTRAL' | StateCode;
export type PackOrigin = 'remote' | 'synced-local' | 'bundled';

export interface ResolvedPackResult {
  pack: SchemePack;
  origin: PackOrigin;
  fetchedAt: string;
}

export interface PackStatusSummary {
  state: PackStateKey;
  packId: string;
  version: string;
  updatedAt: string;
  origin: PackOrigin;
  remoteConfigured: boolean;
  totalSchemes: number;
  activeSchemes: number;
  closedSchemes: number;
}

interface CacheEntry {
  result: ResolvedPackResult;
  expiresAt: number;
}

const VALID_STATES: ReadonlySet<PackStateKey> = new Set(['CENTRAL', 'WB', 'AS']);
const VALID_STATUSES = new Set(['active', 'paused', 'closed', 'unverified']);
const MAX_REMOTE_BYTES = 2 * 1024 * 1024; // 2 MB cap for safety
const DEFAULT_TTL_MS = 15 * 60 * 1000; // 15 minutes
const REFRESH_COOLDOWN_MS = 15 * 1000; // 15 seconds between forced refreshes

const remotePackCache = new Map<PackStateKey, CacheEntry>();
let lastForcedRefreshAt = 0;

export function normalizePackState(raw: string): PackStateKey | null {
  const key = raw.trim().toUpperCase() as PackStateKey;
  return VALID_STATES.has(key) ? key : null;
}

/**
 * Validates that a scheme URL is a safe http/https URL (blocks javascript:, data:, etc.).
 */
export function isSafePublicHttpUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Checks whether an IPv4 address string falls in loopback, link-local, or private RFC1918 ranges.
 */
function isPrivateOrReservedIpv4(host: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const octets = match.slice(1).map(Number);
  if (octets.some((n) => n < 0 || n > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

/**
 * Strictly validates server-configured remote feed URLs before making outbound requests.
 * Requires HTTPS and blocks localhost, loopback, link-local metadata, and private IP ranges.
 */
export function isSafeRemoteFeedUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;

    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!host) return false;
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      host === '0:0:0:0:0:0:0:1' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:')
    ) {
      return false;
    }
    if (isPrivateOrReservedIpv4(host)) return false;
    return true;
  } catch {
    return false;
  }
}

function sanitizeScheme(raw: unknown): Scheme | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Record<string, unknown>;
  if (typeof s.id !== 'string' || !s.id.trim()) return null;
  if (s.level !== 'central' && s.level !== 'state') return null;
  if (typeof s.status !== 'string' || !VALID_STATUSES.has(s.status)) return null;
  if (!s.name || typeof s.name !== 'object' || typeof (s.name as Record<string, unknown>).en !== 'string') {
    return null;
  }
  if (!s.benefit || typeof s.benefit !== 'object' || typeof (s.benefit as Record<string, unknown>).en !== 'string') {
    return null;
  }
  if (!s.eligibility || typeof s.eligibility !== 'object') return null;
  if (!Array.isArray(s.documents)) return null;
  if (!s.where || typeof s.where !== 'object') return null;

  const whereObj = s.where as Record<string, unknown>;
  const safePortalUrl = isSafePublicHttpUrl(whereObj.portal_url)
    ? whereObj.portal_url.trim()
    : undefined;
  const safeSourceUrl = isSafePublicHttpUrl(s.source_url)
    ? s.source_url.trim()
    : safePortalUrl ?? 'https://www.myscheme.gov.in';

  return {
    ...(s as unknown as Scheme),
    id: s.id.trim(),
    source_url: safeSourceUrl,
    where: {
      office_type: Array.isArray(whereObj.office_type)
        ? whereObj.office_type.filter((item): item is string => typeof item === 'string')
        : ['csc'],
      ...(safePortalUrl ? { portal_url: safePortalUrl } : {}),
    },
    target_groups: Array.isArray(s.target_groups)
      ? s.target_groups.filter((g): g is string => typeof g === 'string')
      : [],
  };
}

export function validateSchemePack(raw: unknown, expectedState: PackStateKey): SchemePack | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.packId !== 'string' || !candidate.packId.trim()) return null;
  if (typeof candidate.version !== 'string' || !candidate.version.trim()) return null;
  if (!Array.isArray(candidate.schemes)) return null;

  const stateVal = String(candidate.state || expectedState).toUpperCase();
  if (stateVal !== expectedState) return null;

  const schemes: Scheme[] = [];
  for (const item of candidate.schemes) {
    const valid = sanitizeScheme(item);
    if (valid) schemes.push(valid);
  }
  if (schemes.length === 0) return null;

  return {
    packId: candidate.packId.trim(),
    state: expectedState,
    version: candidate.version.trim(),
    updatedAt:
      typeof candidate.updatedAt === 'string' && candidate.updatedAt.trim()
        ? candidate.updatedAt.trim()
        : new Date().toISOString().slice(0, 10),
    schemes,
  };
}

export function getConfiguredRemotePackUrl(stateKey: PackStateKey): string | null {
  const overrideVar =
    stateKey === 'CENTRAL'
      ? process.env.SCHEME_PACK_CENTRAL_URL
      : stateKey === 'WB'
        ? process.env.SCHEME_PACK_WB_URL
        : process.env.SCHEME_PACK_AS_URL;

  const direct = overrideVar?.trim();
  if (direct) {
    return isSafeRemoteFeedUrl(direct) ? direct : null;
  }

  const base = process.env.SCHEME_PACK_BASE_URL?.trim().replace(/\/+$/, '');
  if (!base) return null;
  const candidate = `${base}/${stateKey.toLowerCase()}.json`;
  return isSafeRemoteFeedUrl(candidate) ? candidate : null;
}

function getCacheTtlMs(): number {
  const parsed = Number(process.env.SCHEME_PACK_CACHE_TTL_MS);
  if (Number.isFinite(parsed) && parsed >= 30_000 && parsed <= 24 * 60 * 60 * 1000) {
    return parsed;
  }
  return DEFAULT_TTL_MS;
}

function readSyncedLocalPack(stateKey: PackStateKey, rootDir: string): SchemePack | null {
  const packsDir = path.resolve(rootDir, 'public', 'packs');
  const filePath = path.resolve(packsDir, `${stateKey.toLowerCase()}.json`);
  if (!filePath.startsWith(packsDir + path.sep)) return null;
  if (!fs.existsSync(filePath)) return null;

  try {
    const rawText = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(rawText);
    return validateSchemePack(parsed, stateKey);
  } catch {
    return null;
  }
}

async function fetchRemotePack(url: string, stateKey: PackStateKey): Promise<SchemePack | null> {
  if (!isSafeRemoteFeedUrl(url)) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'YojanaSaathi-PackSync/2.0',
      },
    });
    if (!response.ok) return null;

    const contentLength = Number(response.headers.get('content-length') || '0');
    if (contentLength > MAX_REMOTE_BYTES) return null;

    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > MAX_REMOTE_BYTES) return null;

    const parsed: unknown = JSON.parse(text);
    return validateSchemePack(parsed, stateKey);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export async function resolvePack(
  stateKey: PackStateKey,
  bundledPack: SchemePack,
  rootDir: string,
  options?: { bypassCache?: boolean }
): Promise<ResolvedPackResult> {
  const now = Date.now();
  const cached = remotePackCache.get(stateKey);
  if (!options?.bypassCache && cached && cached.expiresAt > now) {
    return cached.result;
  }

  const remoteUrl = getConfiguredRemotePackUrl(stateKey);
  if (remoteUrl) {
    const remotePack = await fetchRemotePack(remoteUrl, stateKey);
    if (remotePack) {
      const result: ResolvedPackResult = {
        pack: remotePack,
        origin: 'remote',
        fetchedAt: new Date().toISOString(),
      };
      remotePackCache.set(stateKey, {
        result,
        expiresAt: now + getCacheTtlMs(),
      });
      return result;
    }
  }

  const syncedLocal = readSyncedLocalPack(stateKey, rootDir);
  if (syncedLocal) {
    const result: ResolvedPackResult = {
      pack: syncedLocal,
      origin: 'synced-local',
      fetchedAt: new Date().toISOString(),
    };
    remotePackCache.set(stateKey, {
      result,
      expiresAt: now + Math.min(getCacheTtlMs(), 60_000),
    });
    return result;
  }

  return {
    pack: bundledPack,
    origin: 'bundled',
    fetchedAt: new Date().toISOString(),
  };
}

export async function refreshAllPacks(
  bundledPacks: Record<PackStateKey, SchemePack>,
  rootDir: string
): Promise<{
  refreshed: boolean;
  retryAfterSeconds?: number;
  packs: PackStatusSummary[];
  addedCount?: number;
  closedCount?: number;
}> {
  const now = Date.now();
  const elapsed = now - lastForcedRefreshAt;
  if (lastForcedRefreshAt > 0 && elapsed < REFRESH_COOLDOWN_MS) {
    const retryAfterSeconds = Math.ceil((REFRESH_COOLDOWN_MS - elapsed) / 1000);
    const current = await getAllPackStatuses(bundledPacks, rootDir);
    return { refreshed: false, retryAfterSeconds, packs: current };
  }

  lastForcedRefreshAt = now;
  remotePackCache.clear();

  const states: PackStateKey[] = ['CENTRAL', 'WB', 'AS'];
  const anyRemoteConfigured = states.some((st) => Boolean(getConfiguredRemotePackUrl(st)));

  if (!anyRemoteConfigured) {
    // Live free sync directly from official myScheme.gov.in feeds into server memory cache
    const basePacks: Record<PackStateKey, SchemePack> = {
      CENTRAL: readSyncedLocalPack('CENTRAL', rootDir) ?? bundledPacks.CENTRAL,
      WB: readSyncedLocalPack('WB', rootDir) ?? bundledPacks.WB,
      AS: readSyncedLocalPack('AS', rootDir) ?? bundledPacks.AS,
    };

    const { candidates, sourcesChecked } = await fetchLiveMySchemeCandidates(7000);
    if (candidates.length > 0) {
      const merged = mergeLiveCandidatesIntoPacks(basePacks, candidates, sourcesChecked);
      const fetchedAt = new Date().toISOString();
      const summaries: PackStatusSummary[] = [];

      for (const stateKey of states) {
        const result: ResolvedPackResult = {
          pack: merged.packs[stateKey],
          origin: 'remote',
          fetchedAt,
        };
        remotePackCache.set(stateKey, {
          result,
          expiresAt: now + getCacheTtlMs(),
        });
        summaries.push(buildStatusSummary(stateKey, result));
      }

      return {
        refreshed: true,
        packs: summaries,
        addedCount: merged.added.length,
        closedCount: merged.closed.length,
      };
    }
  }

  const summaries: PackStatusSummary[] = [];
  for (const stateKey of states) {
    const resolved = await resolvePack(stateKey, bundledPacks[stateKey], rootDir, {
      bypassCache: true,
    });
    summaries.push(buildStatusSummary(stateKey, resolved));
  }

  return { refreshed: true, packs: summaries };
}

export async function getAllPackStatuses(
  bundledPacks: Record<PackStateKey, SchemePack>,
  rootDir: string
): Promise<PackStatusSummary[]> {
  const states: PackStateKey[] = ['CENTRAL', 'WB', 'AS'];
  const summaries: PackStatusSummary[] = [];
  for (const stateKey of states) {
    const resolved = await resolvePack(stateKey, bundledPacks[stateKey], rootDir);
    summaries.push(buildStatusSummary(stateKey, resolved));
  }
  return summaries;
}

function buildStatusSummary(stateKey: PackStateKey, resolved: ResolvedPackResult): PackStatusSummary {
  const activeSchemes = resolved.pack.schemes.filter(
    (s) => s.status === 'active' || s.status === 'unverified'
  ).length;
  const closedSchemes = resolved.pack.schemes.filter(
    (s) => s.status === 'closed' || s.status === 'paused'
  ).length;

  return {
    state: stateKey,
    packId: resolved.pack.packId,
    version: resolved.pack.version,
    updatedAt: resolved.pack.updatedAt,
    origin: resolved.origin,
    remoteConfigured: Boolean(getConfiguredRemotePackUrl(stateKey)),
    totalSchemes: resolved.pack.schemes.length,
    activeSchemes,
    closedSchemes,
  };
}

export function clearPackFeedCacheForTests(): void {
  remotePackCache.clear();
  lastForcedRefreshAt = 0;
}
