import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import type { LanguageCode } from '../../engine/types';
import { getDict } from '../../i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    install,
  };
}

export const PWAInstallButton: React.FC<{ lang: LanguageCode; compact?: boolean }> = ({ lang, compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const t = getDict(lang);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] bg-[var(--ys-green)] px-4 py-2 text-sm font-semibold text-white shadow-[var(--ys-shadow-flat)] transition hover:bg-[var(--ys-green-hover)] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>{compact ? t.app.installApp : t.app.installApp}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[14px] border border-[var(--ys-border)] bg-[var(--ys-surface)] px-4 py-2 text-sm font-semibold text-[var(--ys-ink)] transition hover:bg-[var(--ys-well)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-4 w-4 shrink-0 text-[var(--ys-green-ink)]" />
          <span>{t.app.installIOS}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--ys-backdrop)] p-4 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-[20px] border border-[var(--ys-border)] bg-[var(--ys-surface)] p-6 shadow-[var(--ys-shadow-sheet)]">
              <h3 className="font-serif text-lg font-semibold text-[var(--ys-ink)]">{t.app.installIOS}</h3>
              <p className="mt-3 text-sm leading-relaxed text-[var(--ys-muted)]">
                1. Tap the <strong className="text-[var(--ys-ink)]">Share</strong> icon in Safari toolbar.<br />
                2. Scroll down and tap <strong className="text-[var(--ys-ink)]">Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 min-h-[44px] w-full rounded-[14px] bg-[var(--ys-green)] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[var(--ys-green-hover)] cursor-pointer"
              >
                {t.settings.cancel}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
