import { useEffect, useState } from 'react';
import {
  X,
  ExternalLink,
  Copy,
  Check,
  MapPin,
  Globe,
  ShieldCheck,
  MousePointerClick,
  AlertCircle,
  MessageSquare,
} from 'lucide-react';
import type { Language, PriceVoteOption, ReelPost, UserProfile } from '../types';
import { getCountryByCode } from '../lib/countries';
import { formatReelLocation } from '../data/locations';
import { getDomainName, getLinkCategoryLabel, sanitizeExternalUrl } from '../lib/linkVerifier';
import { formatPriceDisplay, hasPositiveNumericPrice } from '../lib/price';
import {
  getReelClickLimit,
  getReelClicks,
  hasReachedClickLimit,
  isBannerActive,
  isReelOwner,
} from '../lib/reelStatus';

interface OfferDetailsSheetProps {
  reel: ReelPost | null;
  currentUser?: UserProfile | null;
  lang: Language;
  userPriceVote?: PriceVoteOption | null;
  onPriceVote?: (reel: ReelPost, vote: PriceVoteOption) => void;
  onClose: () => void;
  onVisitOffer: (reel: ReelPost, openInNewTab?: boolean) => void;
  onRequestEscrow?: (reel: ReelPost) => void;
  onContactAdminActivation?: (reel: ReelPost) => void;
  onCopyPromo: (code: string) => void;
  onOpenShopProduct?: (reel: ReelPost) => void;
}

export function OfferDetailsSheet({
  reel,
  currentUser = null,
  lang,
  userPriceVote = null,
  onPriceVote,
  onClose,
  onVisitOffer,
  onRequestEscrow,
  onContactAdminActivation,
  onCopyPromo,
  onOpenShopProduct,
}: OfferDetailsSheetProps) {
  const [copiedPromo, setCopiedPromo] = useState(false);

  useEffect(() => {
    setCopiedPromo(false);
  }, [reel?.id]);

  useEffect(() => {
    if (!reel) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [reel, onClose]);

  if (!reel) return null;

  const safeOfferUrl = sanitizeExternalUrl(reel.productUrl || '');
  const domainName = getDomainName(reel.productUrl || '');
  const totalRemainingClicks = getReelClicks(reel);
  const clickLimit = getReelClickLimit(reel);
  const bannerEnabled = isBannerActive(reel);
  const reachedLimit = hasReachedClickLimit(reel);
  const isOwner = isReelOwner(reel, currentUser);
  const hasExplicitPrice = hasPositiveNumericPrice(reel);
  const priceDisplay = formatPriceDisplay(reel);
  const numericPrice = typeof reel.priceUsd === 'number' && reel.priceUsd > 0 ? reel.priceUsd : 0;
  const origPrice = numericPrice > 0 && reel.originalPriceUsd && reel.originalPriceUsd > numericPrice ? reel.originalPriceUsd : 0;
  const discountPct = origPrice ? Math.round(((origPrice - numericPrice) / origPrice) * 100) : 0;
  const priceVotes = {
    deal: Math.max(0, Number(reel.priceVotes?.deal) || 0),
    fair: Math.max(0, Number(reel.priceVotes?.fair) || 0),
    high: Math.max(0, Number(reel.priceVotes?.high) || 0),
  };
  const totalPriceVotes = priceVotes.deal + priceVotes.fair + priceVotes.high;

  const country = getCountryByCode(reel.country);
  const isGlobal = !reel.country || reel.country === 'GLOBAL';
  const hasSubLocation = Boolean(reel.city && reel.city !== 'ALL' && !isGlobal);
  const locationLabel = formatReelLocation(
    { country: reel.country, city: reel.city, neighborhood: reel.neighborhood },
    lang
  );

  const handleCopy = () => {
    if (!reel.promoCode) return;
    onCopyPromo(reel.promoCode);
    setCopiedPromo(true);
    window.setTimeout(() => setCopiedPromo(false), 1800);
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={reel.productTitle || (lang === 'ar' ? 'تفاصيل العرض' : 'Offer Details')}
        className="w-full sm:max-w-md bg-zinc-900/95 backdrop-blur-xl border-t border-white/10 sm:border sm:border-white/10 rounded-t-3xl sm:rounded-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top drag handle */}
        <div className="pt-2.5 pb-1 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-white/25" aria-hidden="true" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-3 pt-1 border-b border-white/10 shrink-0">
          <div className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-medium max-w-[80%]">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            {domainName ? (
              <span dir="ltr" className="truncate font-mono">
                {domainName}
              </span>
            ) : (
              <span className="truncate">{getLinkCategoryLabel(reel.linkType, lang)}</span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-4 py-4 space-y-4 flex-1">
          {/* Image + Title + Description */}
          <div className="flex items-start gap-3.5">
            <img
              src={reel.productImage || reel.posterUrl}
              alt={reel.productTitle}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover border border-white/10 shrink-0 bg-zinc-950"
            />
            <div className="min-w-0 flex-1 space-y-1.5 text-start">
              <h2 className="text-sm sm:text-base font-bold text-white leading-snug">
                {reel.productTitle || (lang === 'ar' ? 'عرض موثّق' : 'Verified Offer')}
              </h2>
              {reel.caption && (
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed line-clamp-4">
                  {reel.caption}
                </p>
              )}
            </div>
          </div>

          {/* Price + Discount */}
          {priceDisplay && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-2xl font-bold text-white font-mono tabular-nums">
                {priceDisplay}
              </span>
              {origPrice > 0 && (
                <>
                  <span className="text-sm text-zinc-500 line-through font-mono tabular-nums">
                    ${origPrice.toFixed(0)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/25 text-rose-300 text-[11px] font-mono font-semibold tabular-nums">
                    -{discountPct}%
                  </span>
                </>
              )}
            </div>
          )}

          {/* Clicks + Location Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs text-zinc-100 font-mono tabular-nums">
              <MousePointerClick className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span>
                {totalRemainingClicks} {lang === 'ar' ? 'نقرة' : 'clicks'}
              </span>
            </span>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs text-zinc-200">
              {isGlobal ? (
                <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : hasSubLocation ? (
                <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              ) : (
                <span className="leading-none">{country.flag}</span>
              )}
              <span>{locationLabel}</span>
            </span>
          </div>

          {/* Price Fairness Voting (shown only when price > 0) */}
          {hasExplicitPrice && onPriceVote && (
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-100">
                  {lang === 'ar' ? 'رأيك في الثمن؟' : 'Price fair?'}
                </span>
                <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                  {totalPriceVotes} {lang === 'ar' ? 'صوت' : totalPriceVotes === 1 ? 'vote' : 'votes'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    {
                      key: 'deal' as const,
                      emoji: '🔥',
                      label: lang === 'ar' ? 'لقطة' : 'Deal',
                      activeClass: 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200',
                      barClass: 'bg-emerald-400/20',
                    },
                    {
                      key: 'fair' as const,
                      emoji: '👌',
                      label: lang === 'ar' ? 'مناسب' : 'Fair',
                      activeClass: 'bg-amber-500/20 border-amber-400/50 text-amber-200',
                      barClass: 'bg-amber-400/20',
                    },
                    {
                      key: 'high' as const,
                      emoji: '💸',
                      label: lang === 'ar' ? 'غالي' : 'High',
                      activeClass: 'bg-rose-500/20 border-rose-400/50 text-rose-200',
                      barClass: 'bg-rose-400/20',
                    },
                  ]
                ).map((opt) => {
                  const count = priceVotes[opt.key];
                  const pct = totalPriceVotes > 0 ? Math.round((count / totalPriceVotes) * 100) : 0;
                  const isSelected = userPriceVote === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => onPriceVote(reel, opt.key)}
                      aria-pressed={isSelected}
                      className={`relative overflow-hidden flex flex-col items-center justify-center gap-0.5 py-2 px-1.5 rounded-xl border text-xs font-medium transition-all ${
                        isSelected
                          ? opt.activeClass
                          : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-zinc-200'
                      }`}
                    >
                      {totalPriceVotes > 0 && (
                        <span
                          aria-hidden="true"
                          style={{ width: `${pct}%` }}
                          className={`pointer-events-none absolute inset-y-0 start-0 transition-all duration-300 ${opt.barClass}`}
                        />
                      )}
                      <span className="relative flex items-center gap-1 whitespace-nowrap">
                        <span aria-hidden="true">{opt.emoji}</span>
                        <span>{opt.label}</span>
                      </span>
                      <span className="relative text-[10px] font-mono tabular-nums text-zinc-300">
                        {count}
                        {totalPriceVotes > 0 ? ` · ${pct}%` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Promo Code */}
          {reel.promoCode && (
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-2.5">
              <div className="min-w-0 text-start">
                <p className="text-[11px] text-zinc-400">
                  {lang === 'ar' ? 'كود الخصم' : 'Promo Code'}
                </p>
                <p className="text-sm font-bold text-white font-mono tracking-wide truncate" dir="ltr">
                  {reel.promoCode}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="shrink-0 h-9 inline-flex items-center gap-1.5 px-3 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-medium text-zinc-100 transition-colors whitespace-nowrap"
              >
                {copiedPromo ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{lang === 'ar' ? 'تم النسخ' : 'Copied'}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                    <span>{lang === 'ar' ? 'نسخ الكود' : 'Copy Code'}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Sticky Bottom Dual Action Bar: Admin Escrow (right in RTL) | Visit Link (left in RTL) */}
        <div className="p-3.5 sm:p-4 border-t border-white/10 bg-[#09090b]/60 backdrop-blur-md pb-safe shrink-0 space-y-2.5">
          {reachedLimit && isOwner ? (
            <div className="rounded-xl bg-amber-500/12 border border-amber-400/30 p-2.5 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-200 leading-relaxed">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  {lang === 'ar'
                    ? `لقد وصلت إلى ${clickLimit} نقرات مجانية، تواصل مع الأدمن للتفعيل`
                    : `You reached ${clickLimit} free clicks, contact Admin to reactivate`}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onContactAdminActivation?.(reel);
                }}
                className="w-full h-10 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-zinc-950 text-xs sm:text-sm font-bold shadow-lg shadow-emerald-500/20 transition-all whitespace-nowrap"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span>
                  {lang === 'ar' ? 'تواصل مع الأدمن للتفعيل' : 'Contact Admin to Activate'}
                </span>
              </button>
            </div>
          ) : !bannerEnabled ? (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 flex items-center gap-2 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'هذا العرض متوقف مؤقتاً'
                  : 'This offer link is temporarily paused'}
              </span>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestEscrow?.(reel);
              }}
              className="w-full h-11 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{lang === 'ar' ? 'وسيط الأدمن' : 'Admin Escrow'}</span>
            </button>

            {safeOfferUrl ? (
              bannerEnabled ? (
                <a
                  href={safeOfferUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onVisitOffer(reel, false)}
                  className="w-full h-11 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-rose-500/20 transition-all whitespace-nowrap"
                >
                  <span>{lang === 'ar' ? 'زيارة رابط' : 'Visit Link'}</span>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => onVisitOffer(reel, false)}
                  className="w-full h-11 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-white/[0.06] border border-white/10 text-zinc-400 text-xs sm:text-sm font-semibold cursor-not-allowed whitespace-nowrap"
                >
                  <span>{lang === 'ar' ? 'متوقف مؤقتاً' : 'Paused'}</span>
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShopProduct?.(reel);
                }}
                className="w-full h-11 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-rose-500/20 transition-all whitespace-nowrap"
              >
                <span>{lang === 'ar' ? 'عرض التفاصيل' : 'View Details'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
