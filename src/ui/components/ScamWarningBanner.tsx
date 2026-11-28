import React from 'react';
import { ShieldAlert } from 'lucide-react';
import type { LanguageCode } from '../../engine/types';
import { getDict } from '../../i18n';

export const ScamWarningBanner: React.FC<{ lang: LanguageCode }> = ({ lang }) => {
  const t = getDict(lang);
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-[#E6D3AE] bg-[#FBF5E8] p-4 text-[#5D3608]">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#925710]" />
      <div className="space-y-1 text-sm">
        <p className="font-semibold">{t.app.scamWarning}</p>
        <p className="text-xs text-[#73450C]/90">{t.app.disclaimer}</p>
      </div>
    </div>
  );
};
