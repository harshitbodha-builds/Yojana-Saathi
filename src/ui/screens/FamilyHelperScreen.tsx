import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Printer,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { documentGap, evaluateProfileAgainstPack } from '../../engine/rulesEngine';
import type { CitizenProfile, LanguageCode, Scheme } from '../../engine/types';
import { getDict, pickLocalized } from '../../i18n';
import {
  buildWhatsAppChecklistText,
  downloadChecklistPNG,
  getDocName,
} from '../../utils/helpers';

interface FamilyScreenProps {
  lang: LanguageCode;
  profiles: CitizenProfile[];
  activeProfileId: string;
  schemes: Scheme[];
  onSwitchProfile: (id: string) => void;
  onAddProfile: (name: string, relation: CitizenProfile['relation']) => void;
  onDeleteProfile: (id: string) => void;
}

export const FamilyScreen: React.FC<FamilyScreenProps> = ({
  lang,
  profiles,
  activeProfileId,
  schemes,
  onSwitchProfile,
  onAddProfile,
  onDeleteProfile,
}) => {
  const t = getDict(lang);
  const [name, setName] = useState('');
  const [relation, setRelation] = useState<CitizenProfile['relation']>('spouse');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAddProfile(name.trim(), relation);
    setName('');
  };

  // Household summary calculation
  const householdMembers = profiles.map((p) => {
    const evals = evaluateProfileAgainstPack(schemes, p);
    const eligible = evals.filter((e) => e.outcome === 'eligible');
    const maybe = evals.filter((e) => e.outcome === 'maybe');
    const gap = documentGap(evals, p.documents_held ?? []);
    return { profile: p, eligible, maybe, gap };
  });

  const mergedDocs = new Map<string, number>();
  for (const m of householdMembers) {
    for (const d of m.gap.missingRanked) {
      mergedDocs.set(d.docId, Math.max(mergedDocs.get(d.docId) ?? 0, d.unlocksCount));
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance">{t.family.title}</h1>
        <p className="mt-1 text-sm text-stone-600">{t.family.subtitle}</p>
      </div>

      {/* Add family member */}
      <form
        onSubmit={handleAdd}
        className="rounded-3xl border border-[#E3DDD1] bg-white p-5 shadow-sm flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name / Nickname (e.g. Maa, Baba)"
          className="min-h-[48px] flex-1 rounded-xl border border-[#D8D1C4] bg-[#F8F6F2] px-4 py-2 text-sm focus:border-[#0F4C3A] focus:bg-white focus:outline-none"
        />
        <select
          value={relation}
          onChange={(e) => setRelation(e.target.value as CitizenProfile['relation'])}
          className="min-h-[48px] rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-sm text-stone-900 focus:border-[#0F4C3A] focus:outline-none"
        >
          {(['self', 'spouse', 'parent', 'child', 'other'] as const).map((rel) => (
            <option key={rel} value={rel}>
              {t.family.relationLabels[rel]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={!name.trim()}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[#0F4C3A] px-5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[#0A382A] disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          <span>{t.family.addMember}</span>
        </button>
      </form>

      {/* Household cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {householdMembers.map(({ profile, eligible, maybe }) => {
          const isActive = profile.id === activeProfileId;
          return (
            <div
              key={profile.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 shadow-sm space-y-4 ${
                isActive ? 'border-[#0F4C3A] bg-[#F3F8F6]' : 'border-[#E3DDD1] bg-white'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                  <span>{t.family.relationLabels[profile.relation]} · {profile.state ?? 'WB'}</span>
                  {profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(profile.id)}
                      className="text-stone-400 transition hover:text-[#881337] p-1"
                      aria-label={t.family.deleteMember}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <h2 className="mt-1 text-lg font-bold text-stone-900">{profile.name_or_nickname}</h2>
                <p className="mt-2 text-xs font-semibold text-stone-700 tabular-nums">
                  {t.results.eligible}: {eligible.length} · {t.results.maybe}: {maybe.length}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onSwitchProfile(profile.id)}
                className={`min-h-[44px] w-full rounded-xl px-4 py-2 text-sm font-semibold transition ${
                  isActive
                    ? 'bg-[#0F4C3A] text-white'
                    : 'border border-[#D8D1C4] bg-white text-stone-800 hover:bg-[#FAF8F4]'
                }`}
              >
                {isActive ? t.family.activeNow : t.family.switchTo}
              </button>
            </div>
          );
        })}
      </div>

      {/* Household merged summary */}
      <section className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#0F4C3A]" />
          <h2 className="text-lg font-bold text-stone-900">{t.family.householdSummary}</h2>
        </div>
        {mergedDocs.size === 0 ? (
          <p className="text-sm text-[#0F4C3A] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <span>No missing documents detected across current household profiles.</span>
          </p>
        ) : (
          <div className="divide-y divide-[#EAE4D9]">
            {Array.from(mergedDocs.entries()).map(([docId, count]) => (
              <div key={docId} className="flex items-center justify-between py-2.5 text-sm">
                <span className="font-semibold text-stone-800">{getDocName(docId, lang)}</span>
                <span className="text-xs font-bold text-[#925710] tabular-nums">
                  Unlocks up to {count} schemes
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

interface HelperScreenProps {
  lang: LanguageCode;
  profiles: CitizenProfile[];
  activeProfile: CitizenProfile;
  schemes: Scheme[];
  onSwitchAndCheck: (profileId: string) => void;
  onCreateCitizen: (name: string) => void;
}

export const HelperScreen: React.FC<HelperScreenProps> = ({
  lang,
  profiles,
  activeProfile,
  schemes,
  onSwitchAndCheck,
  onCreateCitizen,
}) => {
  const t = getDict(lang);
  const [query, setQuery] = useState('');
  const [newCitizenName, setNewCitizenName] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);

  const filtered = profiles.filter((p) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name_or_nickname.toLowerCase().includes(q) ||
      String(p.district ?? '').toLowerCase().includes(q)
    );
  });

  const activeEvals = evaluateProfileAgainstPack(schemes, activeProfile);
  const activeGap = documentGap(activeEvals, activeProfile.documents_held ?? []);
  const whatsappText = buildWhatsAppChecklistText(
    activeProfile,
    activeEvals,
    activeGap.missingRanked,
    lang
  );

  const handleShareWhatsApp = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${t.app.name} — ${activeProfile.name_or_nickname}`,
          text: whatsappText,
        });
        return;
      } catch {
        // fallback to whatsapp link
      }
    }
    const url = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl text-balance">{t.helper.title}</h1>
        <p className="mt-1 text-sm text-stone-600">{t.helper.subtitle}</p>
      </div>

      {/* Explicit citizen consent rule */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#E6D3AE] bg-[#FBF5E8] p-4 text-sm text-[#5D3608]">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#925710]" />
        <p className="font-medium">{t.helper.consentWarning}</p>
      </div>

      {/* New citizen quick intake */}
      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-5 shadow-sm space-y-3 no-print">
        <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="h-4 w-4 rounded border-[#D8D1C4] text-[#0F4C3A] accent-[#0F4C3A]"
          />
          <span>Citizen gave explicit spoken/written permission to save profile</span>
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newCitizenName}
            onChange={(e) => setNewCitizenName(e.target.value)}
            placeholder="Citizen name / village"
            className="min-h-[44px] flex-1 rounded-xl border border-[#D8D1C4] bg-[#F8F6F2] px-4 py-2 text-sm focus:border-[#0F4C3A] focus:bg-white focus:outline-none"
          />
          <button
            type="button"
            disabled={!consentChecked || !newCitizenName.trim()}
            onClick={() => {
              onCreateCitizen(newCitizenName.trim());
              setNewCitizenName('');
              setConsentChecked(false);
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#0F4C3A] px-5 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[#0A382A] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-4 w-4" />
            <span>{t.helper.newCitizen}</span>
          </button>
        </div>
      </div>

      {/* Share & Print Actions for active citizen */}
      <div className="rounded-3xl border border-[#E3DDD1] bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="text-xs text-stone-500">{t.home.activeProfile}</div>
            <h2 className="text-lg font-bold text-stone-900">
              {activeProfile.name_or_nickname} ({activeProfile.state ?? 'WB'})
            </h2>
          </div>
          <div className="flex flex-wrap gap-2 no-print">
            <button
              type="button"
              onClick={handleShareWhatsApp}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0F4C3A] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0A382A]"
            >
              <Share2 className="h-4 w-4" />
              <span>{t.helper.shareWhatsApp}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadChecklistPNG(activeProfile, activeEvals, activeGap.missingRanked, lang)
              }
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
            >
              <Download className="h-4 w-4" />
              <span>{t.helper.downloadImage}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#D8D1C4] bg-white px-4 py-2 text-xs font-semibold text-stone-800 transition hover:bg-[#FAF8F4]"
            >
              <Printer className="h-4 w-4" />
              <span>{t.helper.printChecklist}</span>
            </button>
          </div>
        </div>

        {/* Printable Checklist preview */}
        <div className="rounded-2xl border border-[#E3DDD1] bg-[#F8F6F2] p-4 text-sm space-y-2">
          <div className="font-bold text-stone-900">
            {t.results.eligible}: {activeEvals.filter((e) => e.outcome === 'eligible').length}
          </div>
          <ul className="list-disc list-inside space-y-1 text-stone-700">
            {activeEvals
              .filter((e) => e.outcome === 'eligible')
              .map((e) => (
                <li key={e.scheme.id}>{pickLocalized(e.scheme.name, lang)}</li>
              ))}
          </ul>
        </div>
      </div>

      {/* Search saved profiles */}
      <div className="space-y-3 no-print">
        <div className="relative">
          <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-stone-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.helper.searchPlaceholder}
            className="min-h-[44px] w-full rounded-xl border border-[#D8D1C4] bg-white pl-10 pr-4 py-2 text-sm focus:border-[#0F4C3A] focus:outline-none"
          />
        </div>

        <div className="divide-y divide-[#E3DDD1] rounded-2xl border border-[#E3DDD1] bg-white">
          {filtered.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onSwitchAndCheck(p.id)}
              className="flex min-h-[56px] w-full items-center justify-between px-4 py-3 text-left transition hover:bg-[#FAF8F4]"
            >
              <div>
                <div className="text-sm font-bold text-stone-900">{p.name_or_nickname}</div>
                <div className="text-xs text-stone-500">
                  {p.state ?? 'WB'} {p.district ? `· ${p.district}` : ''}
                </div>
              </div>
              <span className="text-xs font-semibold text-[#0F4C3A]">
                {p.id === activeProfile.id ? t.family.activeNow : t.family.switchTo}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
