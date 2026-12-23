import { X, FileText } from 'lucide-react';
import type { Language, LegalDocType } from '../types';
import { LEGAL_DOCS } from '../data/showcaseContent';
import { getTranslations } from '../lib/i18n';

interface LegalModalProps {
  docType: LegalDocType | null;
  lang: Language;
  onClose: () => void;
}

export function LegalModal({ docType, lang, onClose }: LegalModalProps) {
  const t = getTranslations(lang);
  if (!docType) return null;
  const doc = LEGAL_DOCS[docType];
  const paragraphs = lang === 'ar' ? doc.bodyAr : doc.bodyEn;

  return (
    <div
      className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl bg-zinc-900/90 backdrop-blur-md border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[85vh] flex flex-col animate-sheet-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#09090b]/50 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <FileText className="w-5 h-5 text-rose-400" />
            <div>
              <h2 className="text-base font-semibold text-zinc-100">
                {lang === 'ar' ? doc.titleAr : doc.titleEn}
              </h2>
              <p className="text-xs text-zinc-400 font-mono tabular-nums">{doc.updatedAt}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-300 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5 space-y-4">
          {paragraphs.map((p, idx) => (
            <p key={idx} className="text-sm text-zinc-200 leading-7">
              {p}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
