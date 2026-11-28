import type {
  DocumentCatalogItem,
  FieldDefinition,
  OfficeLocation,
  RejectionGuide,
  Scheme,
  SchemePack,
  StateCode,
  TargetGroup,
} from '../engine/types';
import { getCachedPack, listCustomSchemes, saveCachedPack } from '../storage/db';
import documentsCatalogJson from './documents_catalog.json';
import fieldsJson from './fields.json';
import groupsJson from './groups.json';
import officesSampleJson from './offices_sample.json';
import rejectionReasonsJson from './rejection_reasons.json';
import samplePacksJson from './sample_packs.json';

export const FIELDS_CATALOG = fieldsJson as FieldDefinition[];
export const TARGET_GROUPS = groupsJson as TargetGroup[];
export const DOCUMENTS_CATALOG = documentsCatalogJson as DocumentCatalogItem[];
export const OFFICES_CATALOG = officesSampleJson as OfficeLocation[];
export const REJECTION_GUIDES = rejectionReasonsJson as RejectionGuide[];

const BUNDLED_PACKS = samplePacksJson as Record<'CENTRAL' | StateCode, SchemePack>;

export function getBundledPacks(): SchemePack[] {
  return [BUNDLED_PACKS.CENTRAL, BUNDLED_PACKS.WB, BUNDLED_PACKS.AS];
}

export async function loadAllPacksWithOfflineCache(onlineSync = true): Promise<{
  packs: SchemePack[];
  schemes: Scheme[];
  source: 'network' | 'cache' | 'bundled';
}> {
  const states: Array<'CENTRAL' | StateCode> = ['CENTRAL', 'WB', 'AS'];
  const packs: SchemePack[] = [];
  let source: 'network' | 'cache' | 'bundled' = 'bundled';

  for (const stateKey of states) {
    const bundled = BUNDLED_PACKS[stateKey];
    let resolvedPack: SchemePack = bundled;

    try {
      const cached = await getCachedPack(bundled.packId);
      if (cached && cached.version === bundled.version) {
        resolvedPack = cached;
        source = 'cache';
      } else {
        await saveCachedPack(bundled);
      }

      if (onlineSync && typeof navigator !== 'undefined' && navigator.onLine) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        try {
          const resp = await fetch(`/api/packs/${stateKey.toLowerCase()}/latest`, {
            signal: controller.signal,
          });
          if (resp.ok) {
            const networkPack = (await resp.json()) as SchemePack;
            if (networkPack && Array.isArray(networkPack.schemes)) {
              resolvedPack = networkPack;
              await saveCachedPack(networkPack);
              source = 'network';
            }
          }
        } catch {
          // Offline or timeout: keep cached/bundled pack silently
        } finally {
          clearTimeout(timer);
        }
      }
    } catch {
      resolvedPack = bundled;
    }

    packs.push(resolvedPack);
  }

  let customSchemes: Scheme[] = [];
  try {
    customSchemes = await listCustomSchemes();
  } catch {
    customSchemes = [];
  }

  const schemeMap = new Map<string, Scheme>();
  for (const pack of packs) {
    for (const s of pack.schemes) {
      schemeMap.set(s.id, s);
    }
  }
  for (const cs of customSchemes) {
    schemeMap.set(cs.id, cs);
  }

  return {
    packs,
    schemes: Array.from(schemeMap.values()),
    source,
  };
}

export function getGroupVerifiedCounts(schemes: Scheme[]): Record<string, { total: number; verifiedActive: number }> {
  const counts: Record<string, { total: number; verifiedActive: number }> = {};
  for (const g of TARGET_GROUPS) {
    counts[g.id] = { total: 0, verifiedActive: 0 };
  }
  for (const scheme of schemes) {
    for (const gId of scheme.target_groups) {
      if (!counts[gId]) counts[gId] = { total: 0, verifiedActive: 0 };
      counts[gId].total += 1;
      if (scheme.status === 'active' && scheme.last_verified) {
        counts[gId].verifiedActive += 1;
      }
    }
  }
  return counts;
}
