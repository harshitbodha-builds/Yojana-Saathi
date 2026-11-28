import React, { useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import type { LanguageCode } from '../../engine/types';
import { getDict } from '../../i18n';

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export const OfflineBanner: React.FC<{ lang: LanguageCode }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  const t = getDict(lang);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print border-b border-[var(--ys-marigold-border)] bg-[var(--ys-marigold-soft)] px-4 py-2 text-xs font-medium text-[var(--ys-amber-ink)]"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0 text-[var(--ys-amber-ink)] stroke-[1.75]" />
        <span>{t.app.offlineBadge}</span>
      </div>
    </div>
  );
};
