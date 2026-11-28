import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AppSettings,
  CaseRecord,
  CitizenProfile,
  ReminderRecord,
  Scheme,
  SchemePack,
} from '../engine/types';

interface YojanaSathiDB extends DBSchema {
  profiles: {
    key: string;
    value: CitizenProfile;
  };
  cases: {
    key: string;
    value: CaseRecord;
    indexes: { 'by-profile': string };
  };
  reminders: {
    key: string;
    value: ReminderRecord;
    indexes: { 'by-profile': string };
  };
  settings: {
    key: string;
    value: AppSettings;
  };
  scheme_packs: {
    key: string;
    value: SchemePack;
  };
  custom_schemes: {
    key: string;
    value: Scheme;
  };
}

const DB_NAME = 'yojana_sathi_db';
const DB_VERSION = 1;

const FORBIDDEN_PII_KEYS = [
  'aadhaar_number',
  'aadhaar_no',
  'aadhar_number',
  'bank_account_number',
  'bank_account_no',
  'account_number',
  'account_no',
  'raw_photo',
];

export function sanitizeProfileForStorage<T extends Record<string, unknown>>(obj: T): T {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const lower = key.toLowerCase();
    if (FORBIDDEN_PII_KEYS.some((forbidden) => lower.includes(forbidden))) {
      continue;
    }
    clean[key] = value;
  }
  return clean as T;
}

let dbPromise: Promise<IDBPDatabase<YojanaSathiDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<YojanaSathiDB>> {
  if (!dbPromise) {
    dbPromise = openDB<YojanaSathiDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('profiles')) {
          db.createObjectStore('profiles', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('cases')) {
          const caseStore = db.createObjectStore('cases', { keyPath: 'id' });
          caseStore.createIndex('by-profile', 'profile_id');
        }
        if (!db.objectStoreNames.contains('reminders')) {
          const remStore = db.createObjectStore('reminders', { keyPath: 'id' });
          remStore.createIndex('by-profile', 'profile_id');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('scheme_packs')) {
          db.createObjectStore('scheme_packs', { keyPath: 'packId' });
        }
        if (!db.objectStoreNames.contains('custom_schemes')) {
          db.createObjectStore('custom_schemes', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export const DEFAULT_SETTINGS: AppSettings = {
  language: 'bn',
  font_scale: 'normal',
  speech_enabled: true,
  slow_speech: false,
  auto_read_questions: false,
  consent_at: null,
  strict_verified_only: false,
  helper_mode: false,
  low_bandwidth: false,
  pack_versions: {},
};

export async function getSettings(): Promise<AppSettings> {
  const db = await getDB();
  const saved = await db.get('settings', 'app');
  return saved ? { ...DEFAULT_SETTINGS, ...saved } : { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDB();
  await db.put('settings', settings, 'app');
}

export async function listProfiles(): Promise<CitizenProfile[]> {
  const db = await getDB();
  const all = await db.getAll('profiles');
  return all.sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function saveProfile(profile: CitizenProfile): Promise<void> {
  const db = await getDB();
  const sanitized = sanitizeProfileForStorage(profile);
  await db.put('profiles', sanitized);
}

export async function deleteProfile(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('profiles', id);
  const cases = await db.getAllFromIndex('cases', 'by-profile', id);
  for (const c of cases) {
    await db.delete('cases', c.id);
  }
  const rems = await db.getAllFromIndex('reminders', 'by-profile', id);
  for (const r of rems) {
    await db.delete('reminders', r.id);
  }
}

export async function listCases(profileId?: string): Promise<CaseRecord[]> {
  const db = await getDB();
  const all = profileId
    ? await db.getAllFromIndex('cases', 'by-profile', profileId)
    : await db.getAll('cases');
  return all.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function saveCase(record: CaseRecord): Promise<void> {
  const db = await getDB();
  await db.put('cases', record);
}

export async function deleteCase(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('cases', id);
}

export async function listReminders(profileId?: string): Promise<ReminderRecord[]> {
  const db = await getDB();
  const all = profileId
    ? await db.getAllFromIndex('reminders', 'by-profile', profileId)
    : await db.getAll('reminders');
  return all.sort((a, b) => a.fire_at.localeCompare(b.fire_at));
}

export async function saveReminder(reminder: ReminderRecord): Promise<void> {
  const db = await getDB();
  await db.put('reminders', reminder);
}

export async function deleteReminder(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('reminders', id);
}

export async function getCachedPack(packId: string): Promise<SchemePack | undefined> {
  const db = await getDB();
  return db.get('scheme_packs', packId);
}

export async function saveCachedPack(pack: SchemePack): Promise<void> {
  const db = await getDB();
  await db.put('scheme_packs', pack);
}

export async function listCustomSchemes(): Promise<Scheme[]> {
  const db = await getDB();
  return db.getAll('custom_schemes');
}

export async function saveCustomScheme(scheme: Scheme): Promise<void> {
  const db = await getDB();
  await db.put('custom_schemes', scheme);
}

export async function exportAllUserData(): Promise<string> {
  const [profiles, cases, reminders, settings] = await Promise.all([
    listProfiles(),
    listCases(),
    listReminders(),
    getSettings(),
  ]);
  return JSON.stringify(
    {
      exported_at: new Date().toISOString(),
      note: 'Stored locally on device. Never contains Aadhaar or bank account numbers.',
      settings,
      profiles,
      cases,
      reminders,
    },
    null,
    2
  );
}

export async function clearCitizenSessionData(): Promise<void> {
  const db = await getDB();
  await Promise.all([
    db.clear('profiles'),
    db.clear('cases'),
    db.clear('reminders'),
  ]);
}

export async function deleteAllUserData(): Promise<void> {
  const db = await getDB();
  await Promise.all([
    db.clear('profiles'),
    db.clear('cases'),
    db.clear('reminders'),
    db.clear('settings'),
  ]);
}
