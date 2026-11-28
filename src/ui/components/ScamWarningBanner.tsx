import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { LanguageCode } from '../../engine/types';
import { getDict } from '../../i18n';

export const ScamWarningBanner: React.FC<{ lang: LanguageCode }> = ({ lang }) => {
  const t = getDict(lang);
  return (
    <div className="flex items-start gap-3 rounded-[16px] border border-[var(--warning-border)] bg-[var(--warning-dim)] p-4 text-[var(--warning)]">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--warning)] stroke-[1.75]" aria-hidden="true" />
      <div className="space-y-1 text-sm">
        <p className="font-semibold text-[var(--warning)]">{t.app.scamWarning}</p>
        <p className="text-xs text-[var(--text)]">{t.app.disclaimer}</p>
      </div>
    </div>
  );
};
