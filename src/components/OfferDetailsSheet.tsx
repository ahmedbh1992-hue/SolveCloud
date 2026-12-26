import { useCallback, useEffect, useRef, useState } from 'react';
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
  Link2,
  Hash,
  Star,
  Play,
} from 'lucide-react';
import { StickerArrow } from './StickerArrow';
import type { Language, LegalDocType, PriceVoteOption, ReelPost, UserProfile } from '../types';
import { findCountryByCode, getCountryByCode } from '../lib/countries';
import { formatReelLocation } from '../data/locations';
import {
  getDomainName,
  getLinkCategoryLabel,
  resolveOfferSourcePlatform,
  resolveReelProductName,
  sanitizeExternalUrl,
} from '../lib/linkVerifier';
import { formatPriceDisplay, hasPositiveNumericPrice } from '../lib/price';
import { buildDealDeepLink, formatDealCode, normalizeDealCode } from '../lib/dealCode';
import {
  getReelClickLimit,
  getReelClicks,
  hasReachedClickLimit,
  isBannerActive,
  isReelOwner,
} from '../lib/reelStatus';
import {
  getReelCoverUrl,
  getYouTubeThumbnailFromReel,
  isLegacyDefaultReelCover,
} from '../lib/videoUrl';
import {
  blockVignetteTemporarily,
  registerAdBypassAction,
} from '../lib/monetagVignette';

interface OfferDetailsSheetProps {
  reel: ReelPost | null;
  currentUser?: UserProfile | null;
  lang: Language;
  userPriceVote?: PriceVoteOption | null;
  onPriceVote?: (reel: ReelPost, vote: PriceVoteOption) => void;
  onClose: () => void;
  onVisitOffer: (reel: ReelPost, openInNewTab?: boolean, recordClick?: boolean) => void;
  onRequestEscrow?: (reel: ReelPost) => void;
  onContactAdminActivation?: (reel: ReelPost) => void;
  onCopyPromo: (code: string) => void;
  onCopyDealCode?: (code: string) => void;
  onCopyDealLink?: (url: string) => void;
  onOpenShopProduct?: (reel: ReelPost) => void;
  onOpenLegal?: (doc: LegalDocType) => void;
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
  onCopyDealCode,
  onCopyDealLink,
  onOpenShopProduct,
  onOpenLegal,
}: OfferDetailsSheetProps) {
  const [copiedDealCode, setCopiedDealCode] = useState(false);
  const [copiedDealLink, setCopiedDealLink] = useState(false);
  const [clicksPopoverOpen, setClicksPopoverOpen] = useState(false);
  const [imageCandidateIdx, setImageCandidateIdx] = useState(0);
  const [popoverCoords, setPopoverCoords] = useState<{ bottom: number; left: number; width: number }>({
    bottom: 0,
    left: 12,
    width: 208,
  });
  const clicksButtonRef = useRef<HTMLButtonElement | null>(null);
  const clicksPopoverRef = useRef<HTMLDivElement | null>(null);
  const sheetBodyRef = useRef<HTMLDivElement | null>(null);

  const updatePopoverPosition = useCallback(() => {
    const btn = clicksButtonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const width = Math.min(204, Math.max(176, window.innerWidth - 24));
    const alignedLeft = lang === 'ar' ? rect.left : rect.right - width;
    const clampedLeft = Math.max(12, Math.min(alignedLeft, window.innerWidth - width - 12));
    const bottom = Math.max(12, window.innerHeight - rect.top + 6);
    setPopoverCoords({ bottom, left: clampedLeft, width });
  }, [lang]);

  useEffect(() => {
    setCopiedDealCode(false);
    setCopiedDealLink(false);
    setClicksPopoverOpen(false);
    setImageCandidateIdx(0);
  }, [reel?.id]);

  useEffect(() => {
    if (!clicksPopoverOpen) return;
    updatePopoverPosition();

    const handleOutsideClick = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (clicksPopoverRef.current?.contains(target)) return;
      if (clicksButtonRef.current?.contains(target)) return;
      setClicksPopoverOpen(false);
    };

    const handleRepositionOrClose = () => {
      updatePopoverPosition();
    };

    const bodyEl = sheetBodyRef.current;
    const handleScroll = () => setClicksPopoverOpen(false);

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('touchstart', handleOutsideClick, { passive: true });
    window.addEventListener('resize', handleRepositionOrClose);
    bodyEl?.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('touchstart', handleOutsideClick);
      window.removeEventListener('resize', handleRepositionOrClose);
      bodyEl?.removeEventListener('scroll', handleScroll);
    };
  }, [clicksPopoverOpen, updatePopoverPosition]);

  useEffect(() => {
    if (!reel) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (clicksPopoverOpen) {
          e.stopPropagation();
          setClicksPopoverOpen(false);
          return;
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [reel, onClose, clicksPopoverOpen]);

  if (!reel) return null;

  const safeOfferUrl = sanitizeExternalUrl(reel.productUrl || '');
  const domainName = getDomainName(reel.productUrl || '');
  const offerSource = resolveOfferSourcePlatform(reel);
  const sourcePlatformLabel = offerSource.label;
  const isAmazonSource = offerSource.isAmazon;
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
  const priceRatingAvg =
    totalPriceVotes > 0
      ? (priceVotes.deal * 5 + priceVotes.fair * 3 + priceVotes.high * 1 + 2 * 3.5) /
        (totalPriceVotes + 2)
      : 0;
  const roundedPriceStars = Math.round(priceRatingAvg);

  const country = getCountryByCode(reel.country);
  const isGlobal = !reel.country || reel.country === 'GLOBAL';
  const hasSubLocation = Boolean(reel.city && reel.city !== 'ALL' && !isGlobal);
  const locationLabel = formatReelLocation(
    { country: reel.country, city: reel.city, neighborhood: reel.neighborhood },
    lang
  );

  const countryClickEntries = Object.entries(reel.clicksByCountry || {})
    .map(([code, count]) => ({
      code: String(code || '').toUpperCase().trim(),
      count: Math.max(0, Number(count) || 0),
    }))
    .filter((entry) => entry.code && entry.count > 0)
    .sort((a, b) => b.count - a.count);
  const countryClicksSum = countryClickEntries.reduce((sum, entry) => sum + entry.count, 0);
  const unrecordedClicks = Math.max(0, totalRemainingClicks - countryClicksSum);

  const cleanPromoCode = (reel.promoCode || '').trim();
  const dealCodeClean = normalizeDealCode(reel.dealCode);
  const dealCodeBadge = formatDealCode(reel.dealCode);
  const dealDeepLink = buildDealDeepLink(reel);

  const handleCopyDealCode = async () => {
    const valueToCopy = cleanPromoCode || dealCodeClean;
    if (!valueToCopy) return;
    setCopiedDealCode(true);
    try {
      await navigator.clipboard.writeText(valueToCopy);
    } catch {
      // Fallback handled by toast
    }
    if (cleanPromoCode) {
      onCopyPromo(cleanPromoCode);
    } else {
      onCopyDealCode?.(dealCodeClean);
    }
    window.setTimeout(() => setCopiedDealCode(false), 1800);
  };

  const handleCopyDealLink = async () => {
    try {
      await navigator.clipboard.writeText(dealDeepLink);
    } catch {
      // Fallback handled by toast
    }
    onCopyDealLink?.(dealDeepLink);
    setCopiedDealLink(true);
    window.setTimeout(() => setCopiedDealLink(false), 1800);
  };

  const handleAdminEscrowAction = () => {
    blockVignetteTemporarily(2500);
    onClose();
    onRequestEscrow?.(reel);
  };

  const handleVisitLinkAction = () => {
    blockVignetteTemporarily(2500);
    onVisitOffer(reel, false, true);
  };

  const handleContactAdminAction = () => {
    blockVignetteTemporarily(2500);
    onClose();
    onContactAdminActivation?.(reel);
  };

  const bindBypassRef = (action: () => void) => (el: HTMLElement | null) => {
    if (el) registerAdBypassAction(el, action);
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
        className="w-full sm:max-w-md bg-zinc-900/95 backdrop-blur-xl border-t border-white/10 sm:border sm:border-white/10 rounded-t-3xl sm:rounded-3xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top drag handle */}
        <div className="pt-1.5 pb-0.5 flex justify-center shrink-0">
          <div className="w-9 h-1 rounded-full bg-white/25" aria-hidden="true" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-3.5 pb-2 pt-0.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {dealCodeBadge && (
              <span
                dir="ltr"
                className="inline-flex items-center gap-0.5 text-[11px] px-2 py-0.5 rounded-full bg-gradient-to-b from-sky-500 to-blue-600 border border-sky-300/90 text-white font-black font-mono tabular-nums shadow-md shadow-sky-500/45 shrink-0"
              >
                {dealCodeBadge}
              </span>
            )}
            {isAmazonSource ? (
              <div
                dir="ltr"
                title={domainName || 'Amazon'}
                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-[#FF9900]/15 border border-[#FF9900]/45 text-[#FFB84D] font-bold min-w-0 shrink-0"
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="w-3 h-3 shrink-0 fill-none stroke-[#FF9900]"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 15.5c4.5 3.5 11.5 3.5 16 0" />
                  <path d="M17.5 14.5l3 .7-.8 3" />
                </svg>
                <span className="truncate">Amazon</span>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-medium min-w-0">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                {sourcePlatformLabel ? (
                  <span dir="ltr" className="truncate font-semibold" title={domainName || sourcePlatformLabel}>
                    {sourcePlatformLabel}
                  </span>
                ) : domainName ? (
                  <span dir="ltr" className="truncate font-mono">
                    {domainName}
                  </span>
                ) : (
                  <span className="truncate">{getLinkCategoryLabel(reel.linkType, lang)}</span>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body (fits completely on mobile; overflow-y-auto remains as fallback for ultra-short viewports) */}
        <div ref={sheetBodyRef} className="overflow-y-auto px-3.5 py-2 space-y-2 flex-1">
          {/* Image + Title + Description (unified with bottom promo banner source) */}
          <div className="flex items-start gap-2.5">
            {(() => {
              const rawCandidates = [
                getReelCoverUrl(reel),
                (reel.posterUrl || '').trim(),
                getYouTubeThumbnailFromReel(reel),
                (reel.productImage || '').trim(),
              ];
              const candidates: string[] = [];
              for (const url of rawCandidates) {
                if (!url) continue;
                if (!reel.isShowcase && isLegacyDefaultReelCover(url)) continue;
                if (!candidates.includes(url)) candidates.push(url);
              }
              const activeSrc = candidates[imageCandidateIdx] || '';
              if (!activeSrc) {
                return (
                  <div className="w-16 h-16 rounded-xl border border-white/10 shrink-0 bg-zinc-900 flex items-center justify-center text-zinc-400">
                    <Play className="w-6 h-6" />
                  </div>
                );
              }
              return (
                <img
                  src={activeSrc}
                  alt={reel.productTitle || (lang === 'ar' ? 'عرض موثّق' : 'Verified Offer')}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setImageCandidateIdx((prev) =>
                      prev < candidates.length ? prev + 1 : prev
                    )
                  }
                  className="w-16 h-16 rounded-xl object-cover border border-white/10 shrink-0 bg-zinc-950"
                />
              );
            })()}
            <div className="min-w-0 flex-1 space-y-1 text-start">
              <h2 className="text-sm font-bold text-white leading-tight line-clamp-2">
                {reel.productTitle || (lang === 'ar' ? 'عرض موثّق' : 'Verified Offer')}
              </h2>
              {reel.caption && (
                <p className="text-xs text-zinc-300 leading-snug line-clamp-2">
                  {reel.caption}
                </p>
              )}
            </div>
          </div>

          {/* Compact Price + Clicks + Location Row */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            {priceDisplay && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <span dir="ltr" className="text-xl font-bold text-white font-mono tabular-nums leading-none">
                  {priceDisplay}
                </span>
                {origPrice > 0 && (
                  <>
                    <span className="text-xs text-zinc-500 line-through font-mono tabular-nums leading-none">
                      ${origPrice.toFixed(0)}
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/25 text-rose-300 text-[10px] font-mono font-semibold tabular-nums leading-none">
                      -{discountPct}%
                    </span>
                  </>
                )}
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                ref={clicksButtonRef}
                type="button"
                aria-expanded={clicksPopoverOpen}
                aria-haspopup="dialog"
                onClick={(e) => {
                  e.stopPropagation();
                  setClicksPopoverOpen((prev) => {
                    const next = !prev;
                    if (next) updatePopoverPosition();
                    return next;
                  });
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[11px] font-mono tabular-nums leading-none transition-colors cursor-pointer ${
                  clicksPopoverOpen
                    ? 'bg-rose-500/20 border-rose-400/50 text-white'
                    : 'bg-white/[0.06] hover:bg-white/[0.12] border-white/10 hover:border-white/25 text-zinc-100'
                }`}
              >
                <MousePointerClick className="w-3 h-3 text-rose-400 shrink-0" />
                <span>
                  {totalRemainingClicks} {lang === 'ar' ? 'نقرة' : 'clicks'}
                </span>
              </button>

              {totalPriceVotes > 0 && (
                <span
                  dir="ltr"
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-400/25 text-[11px] font-mono tabular-nums leading-none shrink-0"
                  title={`${priceRatingAvg.toFixed(1)} / 5 (${totalPriceVotes})`}
                  aria-label={`${priceRatingAvg.toFixed(1)} / 5`}
                >
                  {[1, 2, 3, 4, 5].map((starIdx) => (
                    <Star
                      key={starIdx}
                      className={`w-2.5 h-2.5 shrink-0 ${
                        starIdx <= roundedPriceStars
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-zinc-600'
                      }`}
                    />
                  ))}
                  <span className="ms-0.5 text-amber-200 font-semibold">
                    {priceRatingAvg.toFixed(1)}
                  </span>
                </span>
              )}

              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] text-zinc-200 leading-none">
                {isGlobal ? (
                  <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
                ) : hasSubLocation ? (
                  <MapPin className="w-3 h-3 text-rose-400 shrink-0" />
                ) : (
                  <span className="leading-none">{country.flag}</span>
                )}
                <span>{locationLabel}</span>
              </span>
            </div>
          </div>

          {/* Deal / Promo Code Quick Copy & Direct Offer Link */}
          {(dealCodeBadge || cleanPromoCode) && (
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 min-w-0">
                  <Hash className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span className="text-[11px] text-zinc-400 truncate">
                    {cleanPromoCode
                      ? lang === 'ar'
                        ? 'كود الخصم'
                        : 'Promo Code'
                      : lang === 'ar'
                      ? 'رقم العرض'
                      : 'Deal Code'}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  {cleanPromoCode && dealCodeBadge && (
                    <span
                      dir="ltr"
                      className="text-[10px] font-semibold text-zinc-400 font-mono tabular-nums px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 leading-none"
                    >
                      {dealCodeBadge}
                    </span>
                  )}
                  <span
                    dir="ltr"
                    className={`text-sm font-bold font-mono tabular-nums tracking-wide leading-none ${
                      cleanPromoCode ? 'text-emerald-300' : 'text-white'
                    }`}
                  >
                    {cleanPromoCode || dealCodeBadge}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-ad-bypass="true"
                  ref={bindBypassRef(handleCopyDealCode)}
                  onClick={handleCopyDealCode}
                  className="h-8 inline-flex items-center justify-center gap-1.5 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[11px] sm:text-xs font-medium text-zinc-100 transition-colors whitespace-nowrap"
                >
                  {copiedDealCode ? (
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
                <button
                  type="button"
                  data-ad-bypass="true"
                  ref={bindBypassRef(handleCopyDealLink)}
                  onClick={handleCopyDealLink}
                  className="h-8 inline-flex items-center justify-center gap-1.5 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[11px] sm:text-xs font-medium text-zinc-100 transition-colors whitespace-nowrap"
                >
                  {copiedDealLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>{lang === 'ar' ? 'تم نسخ الرابط' : 'Link Copied'}</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                      <span>{lang === 'ar' ? 'نسخ رابط العرض' : 'Copy Deal Link'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* Price Fairness Voting (shown only when price > 0) */}
          {hasExplicitPrice && onPriceVote && (
            <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-zinc-100">
                  {lang === 'ar' ? 'رأيك في الثمن؟' : 'Price fair?'}
                </span>
                <span className="text-[10px] text-zinc-400 font-mono tabular-nums">
                  {totalPriceVotes} {lang === 'ar' ? 'صوت' : totalPriceVotes === 1 ? 'vote' : 'votes'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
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
                      className={`relative overflow-hidden flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg border text-[11px] font-medium transition-all ${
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
                      <span className="relative flex items-center gap-1 whitespace-nowrap leading-none">
                        <span aria-hidden="true">{opt.emoji}</span>
                        <span>{opt.label}</span>
                      </span>
                      <span className="relative text-[10px] font-mono tabular-nums text-zinc-300 leading-none">
                        {count}
                        {totalPriceVotes > 0 ? ` · ${pct}%` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Product Name (below voting, directly above Admin Escrow & Visit Link) */}
          {(() => {
            const resolvedProductName = resolveReelProductName(
              reel,
              lang === 'ar' ? 'عرض موثّق' : 'Verified Offer'
            );
            return (
              <div className="rounded-xl bg-white/[0.04] border border-white/10 px-2.5 py-1.5 flex items-center gap-2 min-w-0">
                <span className="text-[11px] text-zinc-400 shrink-0 whitespace-nowrap">
                  {lang === 'ar' ? 'المنتج:' : 'Product:'}
                </span>
                <p
                  title={resolvedProductName}
                  className="text-xs font-semibold text-zinc-100 truncate min-w-0 flex-1 text-start"
                >
                  {resolvedProductName}
                </p>
              </div>
            );
          })()}
        </div>

        {/* Sticky Bottom Dual Action Bar: Admin Escrow (right in RTL) | Visit Link (left in RTL) */}
        <div className="relative z-20 overflow-visible p-3.5 sm:p-4 border-t border-white/10 bg-[#09090b]/85 backdrop-blur-md pb-safe shrink-0 space-y-2.5">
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
                data-ad-bypass="true"
                ref={bindBypassRef(handleContactAdminAction)}
                onClick={handleContactAdminAction}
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

          <div className={`grid gap-2 overflow-visible ${safeOfferUrl ? 'grid-cols-2' : 'grid-cols-1'}`}>
            <button
              type="button"
              data-ad-bypass="true"
              ref={bindBypassRef(handleAdminEscrowAction)}
              onClick={handleAdminEscrowAction}
              className="w-full h-11 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{lang === 'ar' ? 'وسيط الأدمن' : 'Admin Escrow'}</span>
            </button>

            {safeOfferUrl ? (
              bannerEnabled ? (
                <div className="relative overflow-visible">
                  {/* Floating white downward sticker arrow anchored above the top edge of Visit Link */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute -top-6 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
                  >
                    <StickerArrow direction="down" variant="white" className="w-7 h-7" />
                  </div>
                  <a
                    href={safeOfferUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-ad-bypass="true"
                    ref={bindBypassRef(handleVisitLinkAction)}
                    onClick={handleVisitLinkAction}
                    className="w-full h-11 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-rose-500/20 transition-all whitespace-nowrap"
                  >
                    <span>{lang === 'ar' ? 'زيارة رابط' : 'Visit Link'}</span>
                    <ExternalLink className="w-4 h-4 shrink-0" />
                  </a>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => onVisitOffer(reel, false, false)}
                  className="w-full h-11 inline-flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl bg-white/[0.06] border border-white/10 text-zinc-400 text-xs sm:text-sm font-semibold cursor-not-allowed whitespace-nowrap"
                >
                  <span>{lang === 'ar' ? 'متوقف مؤقتاً' : 'Paused'}</span>
                </button>
              )
            ) : null}
          </div>

          <p className="text-[10.5px] leading-tight text-zinc-400 text-center">
            {lang === 'ar'
              ? 'رابط عمولة: قد نحصل على عمولة عند الشراء.'
              : 'Affiliate link: we may earn a commission.'}{' '}
            {onOpenLegal && (
              <button
                type="button"
                onClick={() => onOpenLegal('earning_terms')}
                className="text-zinc-300 hover:text-white underline underline-offset-2 decoration-zinc-500 transition-colors"
              >
                {lang === 'ar' ? 'شروط الربح والسياسات' : 'Earning Terms & Policies'}
              </button>
            )}
          </p>
        </div>
      </div>

      {clicksPopoverOpen && (
        <div
          ref={clicksPopoverRef}
          role="dialog"
          aria-label={lang === 'ar' ? 'النقرات حسب الدولة' : 'Clicks by country'}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            bottom: `${popoverCoords.bottom}px`,
            left: `${popoverCoords.left}px`,
            width: `${popoverCoords.width}px`,
          }}
          className="z-[115] rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 shadow-2xl shadow-black/70 overflow-hidden animate-fade-in"
        >
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-white/10">
            <div className="inline-flex items-center gap-1.5 min-w-0">
              <Globe className="w-3 h-3 text-rose-400 shrink-0" />
              <span className="text-[11px] font-semibold text-zinc-100 truncate">
                {lang === 'ar' ? 'النقرات حسب الدولة' : 'Clicks by Country'}
              </span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setClicksPopoverOpen(false);
              }}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
              className="w-5 h-5 inline-flex items-center justify-center rounded-md hover:bg-white/10 text-zinc-400 hover:text-white transition-colors shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
          {countryClickEntries.length === 0 ? (
            <p className="px-2.5 py-2 text-[10px] text-zinc-400 text-center">
              {lang === 'ar' ? 'لا توجد نقرات حسب الدولة بعد' : 'No country clicks yet'}
            </p>
          ) : (
            <ul className="max-h-32 overflow-y-auto py-0.5 divide-y divide-white/[0.06]">
              {countryClickEntries.map((entry) => {
                const match = findCountryByCode(entry.code);
                const label = match
                  ? lang === 'ar'
                    ? match.nameAr
                    : match.nameEn
                  : entry.code;
                return (
                  <li
                    key={entry.code}
                    className="flex items-center justify-between gap-2 px-2.5 py-1 text-[11px]"
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0 text-zinc-100">
                      {match && match.code !== 'GLOBAL' ? (
                        <span className="leading-none shrink-0" aria-hidden="true">
                          {match.flag}
                        </span>
                      ) : (
                        <Globe className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                      )}
                      <span className="truncate">{label}</span>
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono tabular-nums font-bold text-rose-300 shrink-0"
                    >
                      {entry.count}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          {unrecordedClicks > 0 && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-0.5 border-t border-white/10 bg-white/[0.03] text-[10px] text-zinc-400">
              <span className="truncate">
                {lang === 'ar' ? 'غير مسجّل' : 'Other'}
              </span>
              <span
                dir="ltr"
                className="font-mono tabular-nums font-semibold text-zinc-300 shrink-0"
              >
                {unrecordedClicks}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
