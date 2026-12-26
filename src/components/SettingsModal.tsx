import { X, Settings, Globe, Share2, FileText } from 'lucide-react';
import type { Language, LegalDocType } from '../types';
import { getTranslations } from '../lib/i18n';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  lang: Language;
  onSetLang: (next: Language) => void;
  onShareApp: () => void;
  onOpenLegal: (doc: LegalDocType) => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  lang,
  onSetLang,
  onShareApp,
  onOpenLegal,
  onClose,
}: SettingsModalProps) {
  const t = getTranslations(lang);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={lang === 'ar' ? 'الإعدادات' : 'Settings'}
        className="w-full sm:max-w-sm bg-zinc-900/90 backdrop-blur-md border border-white/10 rounded-t-3xl sm:rounded-2xl overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#09090b]/50 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Settings className="w-4 h-4 text-rose-400" />
            <h2 className="text-base font-semibold text-zinc-100">
              {lang === 'ar' ? 'الإعدادات' : 'Settings'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-300 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 pb-safe">
          {/* Language Switcher (AR / EN) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-400">
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              <span>{lang === 'ar' ? 'اللغة' : 'Language'}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/[0.03] border border-white/10">
              <button
                type="button"
                onClick={() => onSetLang('ar')}
                className={`h-10 rounded-xl text-xs font-semibold transition-all ${
                  lang === 'ar'
                    ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                }`}
              >
                العربية (AR)
              </button>
              <button
                type="button"
                onClick={() => onSetLang('en')}
                className={`h-10 rounded-xl text-xs font-semibold transition-all ${
                  lang === 'en'
                    ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                }`}
              >
                English (EN)
              </button>
            </div>
          </div>

          {/* Install App (PWA) */}
          <PWAInstallButton lang={lang} onInstalled={onClose} />

          {/* Share App */}
          <button
            type="button"
            onClick={() => {
              onShareApp();
              onClose();
            }}
            className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 transition-colors"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span>{t.shareApp}</span>
          </button>

          {/* Legal Links */}
          <div className="pt-3 border-t border-white/10 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 px-1">
              <FileText className="w-3 h-3" />
              <span>{lang === 'ar' ? 'المعلومات القانونية' : 'Legal'}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'privacy' as LegalDocType, label: t.legalPrivacy },
                  { id: 'terms' as LegalDocType, label: t.legalTerms },
                  { id: 'disclaimer' as LegalDocType, label: t.legalDisclaimer },
                  {
                    id: 'earning_terms' as LegalDocType,
                    label: lang === 'ar' ? 'شروط الربح والسياسات' : 'Earning Terms',
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLegal(item.id);
                  }}
                  className="px-3 py-1.5 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[11px] text-zinc-300 transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
