import type {
  CitizenProfile,
  DocumentRequirement,
  DocumentUnlockAggregate,
  LanguageCode,
  SchemeEvaluation,
} from '../engine/types';
import { DOCUMENTS_CATALOG } from '../packs/loader';
import { getDict, pickLocalized } from '../i18n';

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function inferStateFromCoords(lat: number, lng: number): 'WB' | 'AS' {
  // Assam roughly lies east of 89.7E and north of 24.1N
  if (lng >= 89.7 && lat >= 24.0) return 'AS';
  return 'WB';
}

export function getDocName(docId: string, lang: LanguageCode): string {
  const found = DOCUMENTS_CATALOG.find((d) => d.id === docId);
  if (found) return pickLocalized(found.name, lang);
  return docId.replace(/_/g, ' ');
}

export function detectDocumentsFromText(rawText: string): string[] {
  const lower = rawText.toLowerCase();
  const detected: string[] = [];
  const rules: Array<[string, RegExp]> = [
    ['aadhaar', /aadhaar|aadhar|uidai|আধার|আধাৰ|आधार/i],
    ['ration_card', /ration|খাদ্যসাথী|রেশন|ৰেচন|राशन|रासन/i],
    ['bank_passbook', /bank|passbook|ifsc|ব্যাঙ্ক|বেংক|পাসবই|बैंक|पासबुक/i],
    ['income_cert', /income|আয়|আয়ৰ|आय\s*(प्रमाण|cert)/i],
    ['age_proof', /voter|epic|বয়স|उम्र|उमेर/i],
    ['birth_cert', /birth\s*(cert|certificate)|জন্ম\s*(শংসাপত্র|প্ৰমাণপত্ৰ)|जन्म\s*(प्रमाण|दर्ता)/i],
    ['residence_cert', /residence|domicile|বাসিন্দা|निवास|स्थायी\s*निवासी/i],
    ['caste_cert', /\b(caste|sc|st|obc)\b|জাতিগত|জাতি|जाति/i],
    ['disability_cert', /disability|udid|প্রতিবন্ধী|দিব্যাংগ|दिव्यांग|अपाङ्ग/i],
    ['land_record', /khatian|parcha|patta|জমি|পর্চা|পট্টা|মাটিৰ|जमीन|जग्गा|खतियान/i],
    ['school_id', /school|college|student|bonafide|স্কুল|কলেজ|বিদ্যালয়|स्कूल|विद्यालय/i],
    ['mother_child_protection_card', /\bmcp\b|mother.*child|মাতৃ.*সুরক্ষা|मातृ.*शिशु/i],
    ['death_cert_spouse', /death\s*cert|মৃত্যু|मृत्यु/i],
    ['passport_photo', /passport\s*photo|পাসপোর্ট.*ছবি|পাছপ’ৰ্ট|पासपोर्ट\s*फोटो/i],
  ];
  for (const [docId, regex] of rules) {
    if (regex.test(lower)) detected.push(docId);
  }
  return detected;
}

export function buildWhatsAppChecklistText(
  profile: CitizenProfile,
  evaluations: SchemeEvaluation[],
  missingRanked: DocumentUnlockAggregate[],
  lang: LanguageCode
): string {
  const t = getDict(lang);
  const eligible = evaluations.filter((e) => e.outcome === 'eligible');
  const maybe = evaluations.filter((e) => e.outcome === 'maybe');

  const lines: string[] = [
    `*${t.app.name}* — ${profile.name_or_nickname || 'Citizen'} (${profile.state ?? 'WB'})`,
    '',
    `✅ *${t.results.eligible} (${eligible.length}):*`,
    ...eligible.slice(0, 6).map((e) => `• ${pickLocalized(e.scheme.name, lang)} — ${pickLocalized(e.scheme.benefit, lang)}`),
    '',
  ];

  if (maybe.length > 0) {
    lines.push(`🟡 *${t.results.maybe} (${maybe.length}):*`);
    for (const m of maybe.slice(0, 4)) {
      lines.push(`• ${pickLocalized(m.scheme.name, lang)}`);
    }
    lines.push('');
  }

  if (missingRanked.length > 0) {
    lines.push(`📄 *${t.docs.missingSection}:*`);
    for (const d of missingRanked.slice(0, 5)) {
      lines.push(`• ${getDocName(d.docId, lang)} (${d.unlocksCount} ${t.docs.schemesWord})`);
    }
    lines.push('');
  }

  lines.push(`⚠️ ${t.app.scamWarning}`);
  lines.push(`ℹ️ ${t.app.disclaimer}`);

  return lines.join('\n');
}

export function downloadChecklistPNG(
  profile: CitizenProfile,
  evaluations: SchemeEvaluation[],
  missingRanked: DocumentUnlockAggregate[],
  lang: LanguageCode
): void {
  const t = getDict(lang);
  const eligible = evaluations.filter((e) => e.outcome === 'eligible');
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  const lineHeight = 34;
  const totalRows = Math.min(eligible.length, 6) + Math.min(missingRanked.length, 5) + 8;
  canvas.height = Math.max(540, totalRows * lineHeight + 140);

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const styles = getComputedStyle(document.documentElement);
  const token = (name: string) => styles.getPropertyValue(name).trim();

  ctx.fillStyle = token('--bg');
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header band
  ctx.fillStyle = token('--surface-1');
  ctx.fillRect(0, 0, canvas.width, 104);
  ctx.fillStyle = token('--border');
  ctx.fillRect(0, 103, canvas.width, 1);

  ctx.fillStyle = token('--text');
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`${t.app.name} — ${profile.name_or_nickname || 'Citizen'} (${profile.state ?? 'WB'})`, 36, 52);
  ctx.font = '18px sans-serif';
  ctx.fillStyle = token('--text-muted');
  ctx.fillText(t.app.disclaimer, 36, 84);

  let y = 150;
  ctx.fillStyle = token('--ghost');
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`${t.results.eligible}: ${eligible.length}`, 36, y);
  y += 36;

  ctx.font = '18px sans-serif';
  ctx.fillStyle = token('--text');
  for (const ev of eligible.slice(0, 6)) {
    ctx.fillText(`• ${pickLocalized(ev.scheme.name, lang)}`, 48, y);
    y += lineHeight;
  }

  y += 18;
  ctx.fillStyle = token('--text');
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(t.docs.missingSection, 36, y);
  y += 36;

  ctx.font = '18px sans-serif';
  ctx.fillStyle = token('--warning');
  if (missingRanked.length === 0) {
    ctx.fillStyle = token('--ghost');
    ctx.fillText('• All required documents marked ready', 48, y);
    y += lineHeight;
  } else {
    for (const d of missingRanked.slice(0, 5)) {
      ctx.fillText(`• ${getDocName(d.docId, lang)} (${d.unlocksCount} ${t.docs.schemesWord})`, 48, y);
      y += lineHeight;
    }
  }

  y += 28;
  ctx.fillStyle = token('--surface-2');
  ctx.fillRect(36, y - 24, canvas.width - 72, 48);
  ctx.strokeStyle = token('--warning-border');
  ctx.strokeRect(36, y - 24, canvas.width - 72, 48);
  ctx.fillStyle = token('--warning');
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText(t.app.scamWarning, 50, y + 6);

  const link = document.createElement('a');
  link.download = `yojana-saathi-checklist-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function formatSchemeDocRequirement(req: DocumentRequirement, lang: LanguageCode): string {
  if ('id' in req) return getDocName(req.id, lang);
  return req.any_of.map((id) => getDocName(id, lang)).join(' / ');
}

export function buildSchemeDeepLink(schemeId: string, baseHref?: string): string {
  const fallbackOrigin = 'https://yojanasathi.local/';
  const rawBase =
    baseHref ?? (typeof window !== 'undefined' && window.location?.href ? window.location.href : fallbackOrigin);
  try {
    const url = new URL(rawBase, fallbackOrigin);
    url.hash = '';
    url.searchParams.set('scheme', schemeId);
    return url.toString();
  } catch {
    return `?scheme=${encodeURIComponent(schemeId)}`;
  }
}

export function parseSchemeIdFromSearch(search: string): string | null {
  try {
    const raw = new URLSearchParams(search).get('scheme');
    const trimmed = raw?.trim();
    return trimmed ? trimmed : null;
  } catch {
    return null;
  }
}

export function buildSchemeShareSummary(
  ev: SchemeEvaluation,
  lang: LanguageCode,
  deepLink: string
): string {
  const t = getDict(lang);
  const name = pickLocalized(ev.scheme.name, lang);
  const benefit = pickLocalized(ev.scheme.benefit, lang);
  const levelLabel =
    ev.scheme.level === 'central'
      ? 'Central'
      : ev.scheme.state === 'WB'
      ? t.stateSelect.wb
      : ev.scheme.state === 'AS'
      ? t.stateSelect.as
      : ev.scheme.state;
  const statusLabel =
    ev.outcome === 'eligible'
      ? t.results.eligible
      : ev.outcome === 'maybe'
      ? t.results.maybe
      : t.results.notEligible;

  const docNames = ev.scheme.documents.map((req) => formatSchemeDocRequirement(req, lang));
  const lines: string[] = [
    `${name} (${levelLabel})`,
    `${statusLabel} · ${t.results.costFree}`,
    benefit,
  ];

  if (docNames.length > 0) {
    lines.push(`${t.results.docsNeeded}: ${docNames.join(', ')}`);
  }

  if (ev.scheme.source_url.startsWith('http')) {
    lines.push(`${t.results.sourceLabel}: ${ev.scheme.source_url}`);
  }

  lines.push(deepLink);
  lines.push(t.app.scamWarning);
  lines.push(t.app.disclaimer);

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback to execCommand below
    }
  }

  if (typeof document === 'undefined' || !document.body) return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}
