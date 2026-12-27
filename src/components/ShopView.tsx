import { useMemo, useState } from 'react';
import {
  Search,
  Star,
  ShoppingBag,
  ShieldCheck,
  Play,
  Flame,
  MapPin,
  Globe,
  Crosshair,
  Loader2,
  Info,
} from 'lucide-react';
import type { Language, LocationFilter, ReelPost } from '../types';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { USD_TO_MAD_RATE } from '../lib/firebase';
import { formatReelLocation } from '../data/locations';
import { formatDetectedGeoLabel, type DetectedGeoInfo } from '../lib/geoDetect';
import { ReelCoverImage } from './ReelCoverImage';

interface ShopViewProps {
  reels: ReelPost[];
  lang: Language;
  locationFilter?: LocationFilter;
  locationLabel?: string;
  isLocationFiltered?: boolean;
  detectedGeo?: DetectedGeoInfo | null;
  gpsLoading?: boolean;
  onResetLocation?: () => void;
  onDetectExactGps?: () => void;
  onSelectProduct: (reel: ReelPost) => void;
  onQuickAddToCart: (reel: ReelPost) => void;
  onWatchReel: (reelId: string) => void;
  onOpenCart: () => void;
  cartCount: number;
}

const LIMITED_LOCAL_THRESHOLD = 4;

export function ShopView({
  reels,
  lang,
  locationFilter,
  locationLabel,
  isLocationFiltered = false,
  detectedGeo = null,
  gpsLoading = false,
  onResetLocation,
  onDetectExactGps,
  onSelectProduct,
  onQuickAddToCart,
  onWatchReel,
  onOpenCart,
  cartCount,
}: ShopViewProps) {
  const t = getTranslations(lang);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  const categories = useMemo(() => {
    const set = new Set<string>();
    reels.forEach((r) => {
      if (r.category) set.add(r.category);
    });
    return ['ALL', ...Array.from(set)];
  }, [reels]);

  const activeCountry = locationFilter?.country || 'GLOBAL';
  const activeCity = locationFilter?.city || 'ALL';
  const activeNeighborhood = locationFilter?.neighborhood || 'ALL';

  const getLocationMatchScore = (reel: ReelPost): number => {
    if (!isLocationFiltered || activeCountry === 'GLOBAL') return 0;
    const rc = reel.country || 'GLOBAL';
    if (rc !== activeCountry) return 0;
    if (
      activeCity !== 'ALL' &&
      activeNeighborhood !== 'ALL' &&
      reel.city === activeCity &&
      reel.neighborhood === activeNeighborhood
    ) {
      return 3;
    }
    if (activeCity !== 'ALL' && reel.city === activeCity) {
      return 2;
    }
    return 1;
  };

  const { localMatches, otherDeals, totalCount } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = reels.filter((r) => {
      const displayTitle = (r.productTitle || r.caption || '').trim();
      if (!displayTitle) return false;
      const matchesCat = selectedCategory === 'ALL' || r.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      const locLabel = formatReelLocation(r, lang).toLowerCase();
      return (
        displayTitle.toLowerCase().includes(q) ||
        r.authorName.toLowerCase().includes(q) ||
        (r.category || '').toLowerCase().includes(q) ||
        (r.promoCode || '').toLowerCase().includes(q) ||
        (r.dealCode || '').toLowerCase().includes(q) ||
        locLabel.includes(q)
      );
    });

    if (!isLocationFiltered || activeCountry === 'GLOBAL') {
      return {
        localMatches: matched,
        otherDeals: [] as ReelPost[],
        totalCount: matched.length,
      };
    }

    const scored = matched.map((reel, idx) => ({
      reel,
      score: getLocationMatchScore(reel),
      idx,
    }));
    scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

    const localThreshold = activeCity !== 'ALL' ? 2 : 1;
    const local: ReelPost[] = [];
    const others: ReelPost[] = [];
    for (const item of scored) {
      if (item.score >= localThreshold) {
        local.push(item.reel);
      } else {
        others.push(item.reel);
      }
    }

    return {
      localMatches: local,
      otherDeals: others,
      totalCount: matched.length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reels, searchQuery, selectedCategory, lang, isLocationFiltered, activeCountry, activeCity, activeNeighborhood]);

  const nearYouLabel = useMemo(() => {
    if (isLocationFiltered && locationLabel) return locationLabel;
    if (detectedGeo && detectedGeo.country !== 'GLOBAL') {
      return formatDetectedGeoLabel(detectedGeo, lang);
    }
    return null;
  }, [isLocationFiltered, locationLabel, detectedGeo, lang]);

  const getPrice = (reel: ReelPost) =>
    typeof reel.priceUsd === 'number' && reel.priceUsd > 0 ? reel.priceUsd : 29;

  const getDiscountPct = (reel: ReelPost) => {
    const price = getPrice(reel);
    const orig = reel.originalPriceUsd;
    if (!orig || orig <= price) return 0;
    return Math.round(((orig - price) / orig) * 100);
  };

  const getCardLocationBadge = (reel: ReelPost): string | null => {
    if (!reel.country || reel.country === 'GLOBAL') return null;
    const formatted = formatReelLocation(reel, lang);
    return formatted && formatted !== 'Global' && formatted !== 'عالمي' ? formatted : null;
  };

  const renderCard = (reel: ReelPost, isLocalHighlight: boolean) => {
    const price = getPrice(reel);
    const discountPct = getDiscountPct(reel);
    const rating = reel.rating ?? 4.7;
    const sold = reel.soldCount ?? Math.max(12, Math.floor(reel.viewsCount / 30));
    const locationBadge = getCardLocationBadge(reel);
    const cardTitle =
      reel.productTitle ||
      reel.caption ||
      (lang === 'ar' ? 'عرض قريب' : 'Nearby Deal');

    return (
      <article
        key={reel.id}
        className={`group bg-zinc-900/70 backdrop-blur-sm border rounded-2xl overflow-hidden flex flex-col ${
          isLocalHighlight ? 'border-rose-400/35' : 'border-white/10'
        }`}
      >
        {/* Deal Media */}
        <div className="relative aspect-[4/5] bg-zinc-950 overflow-hidden">
          <button
            type="button"
            onClick={() => onSelectProduct(reel)}
            className="w-full h-full block text-start"
          >
            <ReelCoverImage
              reel={reel}
              alt={cardTitle}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              fallbackClassName="w-full h-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-400"
              iconClassName="w-6 h-6"
            />
          </button>

          {discountPct > 0 && (
            <span className="absolute top-2.5 start-2.5 px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[11px] font-mono tabular-nums font-semibold shadow-md shadow-rose-500/20">
              -{discountPct}%
            </span>
          )}

          {/* City / Area badge when available */}
          {locationBadge && (
            <span className="absolute bottom-2.5 start-2.5 max-w-[calc(100%-3.5rem)] inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#09090b]/75 backdrop-blur-md border border-white/15 text-[10px] font-medium text-zinc-100 truncate">
              <MapPin className="w-2.5 h-2.5 text-rose-400 shrink-0" />
              <span className="truncate">{locationBadge}</span>
            </span>
          )}

          <button
            type="button"
            onClick={() => onWatchReel(reel.id)}
            aria-label={t.watchReel}
            title={t.watchReel}
            className="absolute bottom-2.5 end-2.5 w-8 h-8 rounded-full bg-[#09090b]/70 hover:bg-[#09090b]/90 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-white ms-0.5" />
          </button>
        </div>

        {/* Deal Info */}
        <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => onSelectProduct(reel)}
              className="text-start w-full"
            >
              <h2 className="text-xs sm:text-sm font-semibold text-white line-clamp-2 leading-snug group-hover:text-rose-400 transition-colors">
                {cardTitle}
              </h2>
            </button>

            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span className="inline-flex items-center gap-0.5 text-amber-400 font-mono tabular-nums">
                <Star className="w-3 h-3 fill-amber-400" />
                {rating.toFixed(1)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums truncate">
                {formatCompactNumber(sold)} {t.sold}
              </span>
            </div>

            <div className="flex items-center gap-1 text-[11px] text-zinc-400 truncate">
              {reel.isVerifiedLink && (
                <ShieldCheck className="w-3 h-3 text-emerald-400 shrink-0" />
              )}
              <span className="truncate">{reel.authorName}</span>
            </div>
          </div>

          {/* Price + Add to Cart */}
          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0 leading-tight">
              <div className="flex items-baseline gap-1.5">
                <span className="text-sm sm:text-base font-bold text-white font-mono tabular-nums">
                  ${price.toFixed(0)}
                </span>
                {reel.originalPriceUsd && reel.originalPriceUsd > price && (
                  <span className="text-[11px] text-zinc-500 line-through font-mono tabular-nums">
                    ${reel.originalPriceUsd.toFixed(0)}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-zinc-500 font-mono tabular-nums">
                ≈ {(price * USD_TO_MAD_RATE).toFixed(0)} MAD
              </p>
            </div>

            <button
              type="button"
              onClick={() => onQuickAddToCart(reel)}
              aria-label={t.addToCart}
              title={t.addToCart}
              className="h-9 w-9 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white flex items-center justify-center shadow-md shadow-rose-500/20 transition-all shrink-0"
            >
              <ShoppingBag className="w-4 h-4" />
            </button>
          </div>
        </div>
      </article>
    );
  };

  const hasLimitedLocalMatches =
    isLocationFiltered && localMatches.length < LIMITED_LOCAL_THRESHOLD && otherDeals.length > 0;

  return (
    <div className="min-h-[100dvh] bg-[#09090b] lg:ps-[220px] pb-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Header & Search */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-white flex items-center gap-2">
              <MapPin className="w-6 h-6 text-rose-500 shrink-0" />
              <span>{t.shopTitle}</span>
            </h1>
            <p className="text-sm text-zinc-400">{t.shopSubtitle}</p>

            {/* Compact Detected Location Badge + Global + Optional Exact GPS */}
            <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-medium ${
                  isLocationFiltered && nearYouLabel
                    ? 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                    : 'bg-white/[0.05] border-white/10 text-zinc-300'
                }`}
              >
                {isLocationFiltered && nearYouLabel ? (
                  <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
                <span>
                  {nearYouLabel && isLocationFiltered
                    ? lang === 'ar'
                      ? `بالقرب منك: ${nearYouLabel}`
                      : `Near you: ${nearYouLabel}`
                    : nearYouLabel
                    ? lang === 'ar'
                      ? `عالمي · تم اكتشاف: ${nearYouLabel}`
                      : `Global · Detected: ${nearYouLabel}`
                    : lang === 'ar'
                    ? 'عالمي (الكل)'
                    : 'Global (All areas)'}
                </span>
              </span>

              {isLocationFiltered && onResetLocation && (
                <button
                  type="button"
                  onClick={onResetLocation}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[11px] text-emerald-200 font-semibold transition-colors"
                >
                  <Globe className="w-3 h-3 shrink-0" />
                  <span>{lang === 'ar' ? 'عالمي' : 'Global'}</span>
                </button>
              )}

              {onDetectExactGps && (
                <button
                  type="button"
                  onClick={onDetectExactGps}
                  disabled={gpsLoading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-60 border border-sky-400/35 text-[11px] text-sky-200 font-semibold transition-colors"
                >
                  {gpsLoading ? (
                    <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
                  ) : (
                    <Crosshair className="w-3 h-3 shrink-0" />
                  )}
                  <span>
                    {gpsLoading
                      ? lang === 'ar'
                        ? 'جاري التحديد...'
                        : 'Locating...'
                      : lang === 'ar'
                      ? 'GPS دقيق'
                      : 'Exact GPS'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-72">
              <Search className="w-4 h-4 text-zinc-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.shopSearchPlaceholder}
                className="w-full min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl ps-10 pe-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
              />
            </div>
            <button
              type="button"
              onClick={onOpenCart}
              aria-label={t.cartTitle}
              className="relative min-h-[42px] px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-100 inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <ShoppingBag className="w-4 h-4 text-rose-400" />
              <span className="font-mono tabular-nums">{cartCount}</span>
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[38px] px-4 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                  active
                    ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
                    : 'bg-white/[0.06] text-zinc-300 border border-white/10 hover:bg-white/[0.1]'
                }`}
              >
                {cat === 'ALL' ? t.shopAll : cat}
              </button>
            );
          })}
        </div>

        {/* Trending Section Label + Counter */}
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Flame className="w-4 h-4 text-rose-500" />
          <span>
            {isLocationFiltered && localMatches.length > 0
              ? lang === 'ar'
                ? 'عروض قريبة منك أولاً'
                : 'Closest to you first'
              : t.flashDeals}
          </span>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-normal text-zinc-400 font-mono tabular-nums">
            {totalCount}
          </span>
        </div>

        {/* Nearby Deals Grid (Flexible: local first, then rest with clear label) */}
        {totalCount === 0 ? (
          <div className="text-center py-16 space-y-3">
            <p className="text-sm text-zinc-400">{t.noSearchResults}</p>
            {isLocationFiltered && onResetLocation && (
              <button
                type="button"
                onClick={onResetLocation}
                className="min-h-[40px] px-4 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-xs font-semibold shadow-lg shadow-rose-500/20 transition-all"
              >
                {lang === 'ar' ? 'التبديل إلى Global' : 'Switch to Global'}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            {localMatches.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                {localMatches.map((reel) => renderCard(reel, isLocationFiltered))}
              </div>
            )}

            {otherDeals.length > 0 && (
              <div className="space-y-4">
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs ${
                    hasLimitedLocalMatches
                      ? 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                      : 'bg-white/[0.04] border-white/10 text-zinc-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 shrink-0" />
                    <span>
                      {localMatches.length === 0
                        ? lang === 'ar'
                          ? `لا توجد عروض محلية مطابقة تماماً لـ ${nearYouLabel || 'منطقتك'} حالياً — نعرض لك بقية العروض المتاحة.`
                          : `No exact local matches for ${nearYouLabel || 'your area'} yet — showing deals from other regions.`
                        : hasLimitedLocalMatches
                        ? lang === 'ar'
                          ? `النتائج المحلية محدودة (${localMatches.length}) — نعرض لك المزيد من العروض من مناطق أخرى.`
                          : `Limited local results (${localMatches.length}) — showing more deals from other regions.`
                        : lang === 'ar'
                        ? 'عروض إضافية من مناطق أخرى'
                        : 'More deals from other regions'}
                    </span>
                  </div>
                  {onResetLocation && (
                    <button
                      type="button"
                      onClick={onResetLocation}
                      className="text-[11px] font-semibold underline underline-offset-2 hover:text-white transition-colors shrink-0"
                    >
                      {lang === 'ar' ? 'عرض Global' : 'View Global'}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
                  {otherDeals.map((reel) => renderCard(reel, false))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
