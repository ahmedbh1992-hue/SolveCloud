import { useMemo, useState } from 'react';
import { Search, X, ShieldCheck, Play } from 'lucide-react';
import type { Language, ReelPost } from '../types';
import { getTranslations, formatCompactNumber } from '../lib/i18n';
import { getCountryByCode } from '../lib/countries';

interface SearchOverlayProps {
  open: boolean;
  reels: ReelPost[];
  lang: Language;
  onClose: () => void;
  onSelectReel: (reelId: string) => void;
}

export function SearchOverlay({ open, reels, lang, onClose, onSelectReel }: SearchOverlayProps) {
  const t = getTranslations(lang);
  const [queryText, setQueryText] = useState('');

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return reels.slice(0, 12);
    return reels.filter((r) => {
      return (
        r.caption.toLowerCase().includes(q) ||
        r.productTitle.toLowerCase().includes(q) ||
        (r.promoCode || '').toLowerCase().includes(q) ||
        r.authorName.toLowerCase().includes(q) ||
        r.authorUsername.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });
  }, [queryText, reels]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[95] bg-[#09090b]/95 backdrop-blur-md flex flex-col animate-fade-in">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-white/10 bg-[#09090b]/80 backdrop-blur-md pt-safe">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-zinc-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full min-h-[44px] bg-white/[0.04] border border-white/10 rounded-xl ps-10 pe-4 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 max-w-5xl w-full mx-auto">
        {results.length === 0 ? (
          <p className="text-center text-sm text-zinc-400 py-16">{t.noSearchResults}</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {results.map((reel) => {
              const country = getCountryByCode(reel.country);
              return (
                <button
                  key={reel.id}
                  type="button"
                  onClick={() => {
                    onSelectReel(reel.id);
                    onClose();
                  }}
                  className="group relative aspect-[9/15] rounded-2xl overflow-hidden bg-zinc-900/70 border border-white/10 hover:border-white/20 text-start transition-colors"
                >
                  <img
                    src={reel.posterUrl || reel.productImage}
                    alt={reel.productTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                  <div className="absolute top-2 start-2 flex items-center gap-1 text-[11px] text-white/90 bg-black/55 backdrop-blur-sm border border-white/10 px-2 py-0.5 rounded-full">
                    <span>{country.flag}</span>
                  </div>
                  <div className="absolute bottom-0 inset-x-0 p-3 space-y-1.5">
                    <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                      {reel.productTitle || reel.caption}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-zinc-300 gap-2">
                      <span className="truncate">{reel.authorName}</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums shrink-0 px-1.5 py-0.5 rounded-full bg-black/45 border border-white/10">
                        <Play className="w-2.5 h-2.5" />
                        {formatCompactNumber(reel.viewsCount)}
                      </span>
                    </div>
                    {reel.isVerifiedLink && (
                      <div className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-emerald-300">
                        <ShieldCheck className="w-3 h-3" />
                        <span>{reel.promoCode || (lang === 'ar' ? 'موثق' : 'Verified')}</span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
