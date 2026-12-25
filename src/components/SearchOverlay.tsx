import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, X, ShieldCheck, Play, Film } from 'lucide-react';
import type { Language, ReelPost } from '../types';
import { getTranslations, formatCompactNumber } from '../lib/i18n';
import { getCountryByCode } from '../lib/countries';
import { formatDealCode, normalizeDealCode, parseDealSearchQuery } from '../lib/dealCode';
import { getReelCoverUrl } from '../lib/videoUrl';

interface SearchOverlayProps {
  open: boolean;
  reels: ReelPost[];
  lang: Language;
  onClose: () => void;
  onSelectReel: (reelId: string, matchedCode?: string) => void;
  onClearSearchCode?: () => void;
}

export function SearchOverlay({
  open,
  reels,
  lang,
  onClose,
  onSelectReel,
  onClearSearchCode,
}: SearchOverlayProps) {
  const t = getTranslations(lang);
  const [queryText, setQueryText] = useState('');
  const autoJumpArmedRef = useRef(false);
  const autoJumpTimerRef = useRef<number | null>(null);

  const parsedCode = useMemo(() => parseDealSearchQuery(queryText), [queryText]);

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return reels.slice(0, 12);

    const matches = reels.filter((r) => {
      const cleanCode = normalizeDealCode(r.dealCode);
      if (parsedCode && cleanCode) {
        if (cleanCode === parsedCode || cleanCode.includes(parsedCode)) return true;
      }
      return (
        r.id.toLowerCase() === q ||
        (cleanCode && `#${cleanCode}`.includes(q)) ||
        (cleanCode && `deal-${cleanCode}`.includes(q)) ||
        r.caption.toLowerCase().includes(q) ||
        r.productTitle.toLowerCase().includes(q) ||
        (r.promoCode || '').toLowerCase().includes(q) ||
        r.authorName.toLowerCase().includes(q) ||
        r.authorUsername.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });

    if (parsedCode) {
      matches.sort((a, b) => {
        const aExact = normalizeDealCode(a.dealCode) === parsedCode ? 0 : 1;
        const bExact = normalizeDealCode(b.dealCode) === parsedCode ? 0 : 1;
        return aExact - bExact;
      });
    }
    return matches;
  }, [queryText, reels, parsedCode]);

  const exactCodeMatches = useMemo(() => {
    if (!parsedCode) return [];
    return reels.filter((r) => normalizeDealCode(r.dealCode) === parsedCode);
  }, [parsedCode, reels]);

  const exactCodeMatch = exactCodeMatches.length === 1 ? exactCodeMatches[0] : null;

  // Disarm auto-jump whenever the overlay closes so returning to search shows results instead of bouncing back
  useEffect(() => {
    if (!open) {
      autoJumpArmedRef.current = false;
      if (autoJumpTimerRef.current !== null) {
        window.clearTimeout(autoJumpTimerRef.current);
        autoJumpTimerRef.current = null;
      }
    }
  }, [open]);

  // Automatically open the video/reels screen when a numeric code query matches exactly one deal
  useEffect(() => {
    if (autoJumpTimerRef.current !== null) {
      window.clearTimeout(autoJumpTimerRef.current);
      autoJumpTimerRef.current = null;
    }
    if (!open || !parsedCode || !autoJumpArmedRef.current) return;

    const singleMatch = exactCodeMatch || (results.length === 1 ? results[0] : null);
    if (!singleMatch) return;

    autoJumpTimerRef.current = window.setTimeout(() => {
      autoJumpTimerRef.current = null;
      autoJumpArmedRef.current = false;
      const codeToKeep = normalizeDealCode(singleMatch.dealCode) || parsedCode;
      onSelectReel(singleMatch.id, codeToKeep);
      onClose();
    }, 350);

    return () => {
      if (autoJumpTimerRef.current !== null) {
        window.clearTimeout(autoJumpTimerRef.current);
        autoJumpTimerRef.current = null;
      }
    };
  }, [open, parsedCode, exactCodeMatch, results, onSelectReel, onClose]);

  const jumpToReel = (reel: ReelPost) => {
    if (autoJumpTimerRef.current !== null) {
      window.clearTimeout(autoJumpTimerRef.current);
      autoJumpTimerRef.current = null;
    }
    autoJumpArmedRef.current = false;
    const codeToKeep = parsedCode ? normalizeDealCode(reel.dealCode) || parsedCode : undefined;
    onSelectReel(reel.id, codeToKeep);
    onClose();
  };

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
            onChange={(e) => {
              const nextVal = e.target.value;
              autoJumpArmedRef.current = true;
              setQueryText(nextVal);
              if (!nextVal.trim()) {
                onClearSearchCode?.();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (exactCodeMatch || results.length === 1)) {
                e.preventDefault();
                const target = exactCodeMatch || results[0];
                jumpToReel(target);
              }
            }}
            placeholder={
              lang === 'ar'
                ? 'ابحث برقم العرض (#101) أو اسم المنتج أو الكود...'
                : 'Search by deal code (#101), product, or promo...'
            }
            className="w-full min-h-[44px] bg-white/[0.04] border border-white/10 rounded-xl ps-10 pe-10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
          />
          {queryText && (
            <button
              type="button"
              onClick={() => {
                autoJumpArmedRef.current = false;
                setQueryText('');
                onClearSearchCode?.();
              }}
              aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
              className="absolute top-1/2 -translate-y-1/2 end-2.5 h-6 w-6 flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.15] text-zinc-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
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
                  onClick={() => jumpToReel(reel)}
                  className="group relative aspect-[9/15] rounded-2xl overflow-hidden bg-zinc-900/70 border border-white/10 hover:border-white/20 text-start transition-colors"
                >
                  {getReelCoverUrl(reel) ? (
                    <img
                      src={getReelCoverUrl(reel)!}
                      alt={reel.productTitle}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-400">
                      <Film className="w-6 h-6" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent" />
                  <div className="absolute top-2 start-2 flex items-center gap-1 text-[11px] text-white/90 bg-black/55 backdrop-blur-sm border border-white/10 px-2 py-0.5 rounded-full">
                    <span>{country.flag}</span>
                  </div>
                  {formatDealCode(reel.dealCode) && (
                    <div
                      dir="ltr"
                      className={`absolute top-2 end-2 text-[11px] font-bold font-mono tabular-nums px-2 py-0.5 rounded-full border backdrop-blur-sm ${
                        parsedCode && normalizeDealCode(reel.dealCode) === parsedCode
                          ? 'bg-rose-500 text-white border-rose-300/60 shadow-lg shadow-rose-500/30'
                          : 'bg-black/65 text-rose-200 border-rose-400/35'
                      }`}
                    >
                      {formatDealCode(reel.dealCode)}
                    </div>
                  )}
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
