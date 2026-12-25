import { useEffect, useState } from 'react';
import { X, FileText, Coins, Link2, ShieldAlert, Handshake, BadgePercent } from 'lucide-react';
import type { Language, LegalDocType } from '../types';
import { LEGAL_DOCS, type LegalSection } from '../data/showcaseContent';
import { getTranslations } from '../lib/i18n';

interface LegalModalProps {
  docType: LegalDocType | null;
  lang: Language;
  onClose: () => void;
}

const SECTION_ICONS: Record<LegalSection['id'], typeof FileText> = {
  affiliate: BadgePercent,
  earnings: Coins,
  content: Link2,
  escrow: Handshake,
};

export function LegalModal({ docType, lang, onClose }: LegalModalProps) {
  const t = getTranslations(lang);
  const [activeDoc, setActiveDoc] = useState<LegalDocType>('earning_terms');

  useEffect(() => {
    if (docType) setActiveDoc(docType);
  }, [docType]);

  if (!docType) return null;

  const doc = LEGAL_DOCS[activeDoc];
  const paragraphs = lang === 'ar' ? doc.bodyAr : doc.bodyEn;
  const tabs: Array<{ id: LegalDocType; label: string }> = [
    {
      id: 'earning_terms',
      label: lang === 'ar' ? 'شروط الربح والسياسات' : 'Earning Terms',
    },
    { id: 'terms', label: t.legalTerms },
    { id: 'disclaimer', label: t.legalDisclaimer },
    { id: 'privacy', label: t.legalPrivacy },
  ];

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={lang === 'ar' ? doc.titleAr : doc.titleEn}
        className="w-full sm:max-w-xl bg-zinc-900/95 backdrop-blur-md border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[85vh] flex flex-col animate-sheet-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#09090b]/60 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/25 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-zinc-100 truncate">
                {lang === 'ar' ? doc.titleAr : doc.titleEn}
              </h2>
              <p className="text-[11px] text-zinc-400 font-mono tabular-nums">
                {lang === 'ar' ? 'آخر تحديث:' : 'Updated:'} {doc.updatedAt}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-300 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compact document switcher */}
        <div className="px-4 sm:px-5 pt-2.5 pb-2 border-b border-white/10 bg-[#09090b]/30 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {tabs.map((tab) => {
            const active = activeDoc === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveDoc(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors border ${
                  active
                    ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                    : 'bg-white/[0.04] border-white/10 text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="overflow-y-auto p-4 sm:p-5 space-y-3">
          {paragraphs.map((p, idx) => (
            <p key={idx} className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
              {p}
            </p>
          ))}

          {doc.sections && doc.sections.length > 0 && (
            <div className="space-y-2.5 pt-1">
              {doc.sections.map((section) => {
                const Icon = SECTION_ICONS[section.id] || FileText;
                return (
                  <div
                    key={section.id}
                    className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-1.5"
                  >
                    <h3 className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-white">
                      <Icon className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{lang === 'ar' ? section.titleAr : section.titleEn}</span>
                    </h3>
                    <p className="text-xs sm:text-[13px] text-zinc-300 leading-relaxed">
                      {lang === 'ar' ? section.bodyAr : section.bodyEn}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick link to full Earning Terms & Policies when reading Terms or Disclaimer */}
          {(activeDoc === 'terms' || activeDoc === 'disclaimer') && (
            <div className="pt-2 border-t border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveDoc('earning_terms')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-xs font-semibold text-emerald-300 transition-colors"
              >
                <Coins className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lang === 'ar'
                    ? 'عرض شروط الربح والسياسات الكاملة'
                    : 'View Earning Terms & Policies'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
