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
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { SectionHeader } from '../components/SectionHeader';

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
      <SectionHeader as="h1" title={t.family.title} subtitle={t.family.subtitle} />

      {/* Add family member */}
      <form
        onSubmit={handleAdd}
        className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-flat)] flex flex-col sm:flex-row gap-3"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name / Nickname (e.g. Maa, Baba)"
          className="min-h-[48px] flex-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
        />
        <select
          value={relation}
          onChange={(e) => setRelation(e.target.value as CitizenProfile['relation'])}
          className="min-h-[48px] rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm text-[var(--text)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
        >
          {(['self', 'spouse', 'parent', 'child', 'other'] as const).map((rel) => (
            <option key={rel} value={rel}>
              {t.family.relationLabels[rel]}
            </option>
          ))}
        </select>
        <Button
          type="submit"
          variant="green"
          size="md"
          disabled={!name.trim()}
          leftIcon={<UserPlus className="h-4 w-4 stroke-[2]" />}
        >
          {t.family.addMember}
        </Button>
      </form>

      {/* Household cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {householdMembers.map(({ profile, eligible, maybe }) => {
          const isActive = profile.id === activeProfileId;
          return (
            <div
              key={profile.id}
              className={`flex flex-col justify-between rounded-[18px] border p-5 shadow-[var(--ys-shadow-flat)] space-y-4 ${
                isActive
                  ? 'border-[var(--ys-green-ink)] bg-[var(--ys-sage)]/55'
                  : 'border-[var(--ys-border)] bg-[var(--ys-surface)]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--ys-muted)]">
                  <span>
                    {t.family.relationLabels[profile.relation]} · {profile.state ?? 'WB'}
                  </span>
                  {profiles.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteProfile(profile.id)}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-[10px] text-[var(--ys-muted)] transition hover:bg-[var(--ys-vermilion-soft)] hover:text-[var(--ys-vermilion-ink)] cursor-pointer"
                      aria-label={t.family.deleteMember}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <h2 className="mt-1 font-serif text-lg font-semibold text-[var(--ys-ink)]">
                  {profile.name_or_nickname}
                </h2>
                <p className="mt-2 text-xs font-semibold text-[var(--ys-ink)] tabular-nums">
                  {t.results.eligible}: {eligible.length} · {t.results.maybe}: {maybe.length}
                </p>
              </div>

              <Button
                variant={isActive ? 'green' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => onSwitchProfile(profile.id)}
              >
                {isActive ? t.family.activeNow : t.family.switchTo}
              </Button>
            </div>
          );
        })}
      </div>

      {/* Household merged summary */}
      <section className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-6 shadow-[var(--ys-shadow-flat)] space-y-3">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[var(--ys-green-ink)]" />
          <h2 className="font-serif text-lg font-semibold text-[var(--ys-ink)]">
            {t.family.householdSummary}
          </h2>
        </div>
        {mergedDocs.size === 0 ? (
          <p className="text-sm text-[var(--ys-green-ink)] flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>No missing documents detected across current household profiles.</span>
          </p>
        ) : (
          <div className="divide-y divide-[var(--ys-border)]">
            {Array.from(mergedDocs.entries()).map(([docId, count]) => (
              <div key={docId} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                <span className="font-semibold text-[var(--ys-ink)]">{getDocName(docId, lang)}</span>
                <span className="text-xs font-bold text-[var(--ys-amber-ink)] tabular-nums shrink-0">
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
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  const handleShareWhatsApp = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (navigator.share) {
      e.preventDefault();
      try {
        await navigator.share({
          title: `${t.app.name} — ${activeProfile.name_or_nickname}`,
          text: whatsappText,
        });
        return;
      } catch {
        // Fallback to opening anchor link
        const a = document.createElement('a');
        a.href = whatsappUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.click();
      }
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
      <SectionHeader as="h1" title={t.helper.title} subtitle={t.helper.subtitle} />

      {/* Explicit citizen consent rule */}
      <div className="flex items-start gap-3 rounded-[16px] border border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)] p-4 text-sm text-[var(--ys-amber-ink)]">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--ys-amber-ink)]" aria-hidden="true" />
        <p className="font-medium">{t.helper.consentWarning}</p>
      </div>

      {/* New citizen quick intake */}
      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 shadow-[var(--ys-shadow-flat)] space-y-3 no-print">
        <label className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-[var(--ys-ink)] cursor-pointer min-h-[40px]">
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => setConsentChecked(e.target.checked)}
            className="h-5 w-5 rounded border-[var(--ys-border)] text-[var(--ys-green)] accent-[var(--ys-green)]"
          />
          <span>Citizen gave explicit spoken/written permission to save profile</span>
        </label>
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={newCitizenName}
            onChange={(e) => setNewCitizenName(e.target.value)}
            placeholder="Citizen name / village"
            className="min-h-[48px] flex-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
          />
          <Button
            variant="green"
            size="md"
            disabled={!consentChecked || !newCitizenName.trim()}
            onClick={() => {
              onCreateCitizen(newCitizenName.trim());
              setNewCitizenName('');
              setConsentChecked(false);
            }}
            leftIcon={<UserPlus className="h-4 w-4 stroke-[2]" />}
          >
            {t.helper.newCitizen}
          </Button>
        </div>
      </div>

      {/* Share & Print Actions for active citizen */}
      <div className="rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-5 sm:p-6 shadow-[var(--ys-shadow-flat)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="text-xs text-[var(--ys-muted)]">{t.home.activeProfile}</div>
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-[var(--ys-ink)]">
              {activeProfile.name_or_nickname} ({activeProfile.state ?? 'WB'})
            </h2>
          </div>
          <div className="flex flex-wrap gap-2 no-print">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleShareWhatsApp}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[14px] bg-[var(--ghost)] px-4 py-2 text-xs font-semibold text-[var(--on-ghost)] transition hover:bg-[var(--ghost-strong)]"
            >
              <Share2 className="h-4 w-4" />
              <span>{t.helper.shareWhatsApp}</span>
            </a>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                downloadChecklistPNG(activeProfile, activeEvals, activeGap.missingRanked, lang)
              }
              leftIcon={<Download className="h-4 w-4" />}
            >
              {t.helper.downloadImage}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.print()}
              leftIcon={<Printer className="h-4 w-4" />}
            >
              {t.helper.printChecklist}
            </Button>
          </div>
        </div>

        {/* Printable Checklist preview */}
        <div className="rounded-[16px] border border-[var(--ys-border)] bg-[var(--ys-paper)] p-4 text-sm space-y-2">
          <div className="font-semibold text-[var(--ys-ink)] tabular-nums">
            {t.results.eligible}: {activeEvals.filter((e) => e.outcome === 'eligible').length}
          </div>
          <ul className="list-disc list-inside space-y-1 text-[var(--ys-muted)]">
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
          <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--ys-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.helper.searchPlaceholder}
            className="min-h-[48px] w-full rounded-[14px] border border-[var(--border)] bg-[var(--surface-2)] pl-10 pr-4 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] focus:border-[var(--ghost)] focus:shadow-[var(--focus-halo)] focus:outline-none"
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            illustration="search"
            title={t.helper.searchPlaceholder}
            action={
              query ? (
                <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
                  {t.results.filters.all}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="divide-y divide-[var(--ys-border)] rounded-[18px] border border-[var(--ys-border)] bg-[var(--ys-surface)] overflow-hidden">
            {filtered.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSwitchAndCheck(p.id)}
                className="flex min-h-[56px] w-full items-center justify-between px-4 py-3 text-left transition hover:bg-[var(--ys-well)] cursor-pointer"
              >
                <div>
                  <div className="text-sm font-semibold text-[var(--ys-ink)]">
                    {p.name_or_nickname}
                  </div>
                  <div className="text-xs text-[var(--ys-muted)]">
                    {p.state ?? 'WB'} {p.district ? `· ${p.district}` : ''}
                  </div>
                </div>
                <span className="text-xs font-semibold text-[var(--ys-green-ink)]">
                  {p.id === activeProfile.id ? t.family.activeNow : t.family.switchTo}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
