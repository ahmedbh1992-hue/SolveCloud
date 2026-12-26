import { Download, Share } from 'lucide-react';
import type { Language } from '../types';
import { usePWAInstall } from '../lib/usePWAInstall';

interface PWAInstallButtonProps {
  lang: Language;
  onInstalled?: () => void;
}

export function PWAInstallButton({ lang, onInstalled }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  // Hide when already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  // Android / Chrome / Edge install prompt button
  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={async () => {
          const accepted = await install();
          if (accepted) onInstalled?.();
        }}
        className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-xs sm:text-sm font-semibold shadow-md shadow-rose-500/20 transition-all"
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>{lang === 'ar' ? 'تثبيت التطبيق' : 'Install App'}</span>
      </button>
    );
  }

  // iPhone / Safari concise hint
  if (isIOS) {
    return (
      <div className="w-full rounded-xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/25 text-rose-400 flex items-center justify-center shrink-0">
          <Share className="w-4 h-4" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-xs font-semibold text-zinc-100 leading-tight">
            {lang === 'ar' ? 'تثبيت التطبيق' : 'Install App'}
          </p>
          <p className="text-[11px] text-zinc-400 leading-snug">
            {lang === 'ar'
              ? 'مشاركة ← إضافة إلى الشاشة الرئيسية'
              : 'Share → Add to Home Screen'}
          </p>
        </div>
      </div>
    );
  }

  return null;
}
