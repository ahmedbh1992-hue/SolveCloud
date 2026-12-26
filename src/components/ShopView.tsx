import { useMemo, useState } from 'react';
import {
  Search,
  Star,
  ShoppingBag,
  ShieldCheck,
  Play,
  Flame,
  MapPin,
  X,
} from 'lucide-react';
import type { Language, ReelPost } from '../types';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { USD_TO_MAD_RATE } from '../lib/firebase';
import { ReelCoverImage } from './ReelCoverImage';

interface ShopViewProps {
  reels: ReelPost[];
  lang: Language;
  locationLabel?: string;
  isLocationFiltered?: boolean;
  onResetLocation?: () => void;
  onSelectProduct: (reel: ReelPost) => void;
  onQuickAddToCart: (reel: ReelPost) => void;
  onWatchReel: (reelId: string) => void;
  onOpenCart: () => void;
  cartCount: number;
}

export function ShopView({
  reels,
  lang,
  locationLabel,
  isLocationFiltered = false,
  onResetLocation,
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

  const products = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return reels.filter((r) => {
      if (!r.productTitle) return false;
      const matchesCat = selectedCategory === 'ALL' || r.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        r.productTitle.toLowerCase().includes(q) ||
        r.authorName.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.promoCode || '').toLowerCase().includes(q)
      );
    });
  }, [reels, searchQuery, selectedCategory]);

  const getPrice = (reel: ReelPost) =>
    typeof reel.priceUsd === 'number' && reel.priceUsd > 0 ? reel.priceUsd : 29;

  const getDiscountPct = (reel: ReelPost) => {
    const price = getPrice(reel);
    const orig = reel.originalPriceUsd;
    if (!orig || orig <= price) return 0;
    return Math.round(((orig - price) / orig) * 100);
  };

  return (
    <div className="min-h-[100dvh] bg-[#09090b] lg:ps-[220px] pb-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Header & Search */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-white flex items-center gap-2">
              <ShoppingBag className="w-6 h-6 text-rose-500" />
              <span>{t.shopTitle}</span>
            </h1>
            <p className="text-sm text-zinc-400">{t.shopSubtitle}</p>
            {isLocationFiltered && locationLabel && (
              <div className="pt-1 flex items-center gap-2 text-xs text-zinc-300">
                <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                <span>
                  {lang === 'ar' ? `الموقع: ${locationLabel}` : `Location: ${locationLabel}`}
                </span>
                {onResetLocation && (
                  <button
                    type="button"
                    onClick={onResetLocation}
                    className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:underline font-medium"
                  >
                    <X className="w-3 h-3" />
                    <span>{lang === 'ar' ? 'إظهار الكل' : 'Show all'}</span>
                  </button>
                )}
              </div>
            )}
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

        {/* Trending Section Label */}
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Flame className="w-4 h-4 text-rose-500" />
          <span>{t.flashDeals}</span>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[11px] font-normal text-zinc-400 font-mono tabular-nums">
            {products.length}
          </span>
        </div>

        {/* Products Grid */}
        {products.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <p className="text-sm text-zinc-400">{t.noSearchResults}</p>
            {isLocationFiltered && onResetLocation && (
              <button
                type="button"
                onClick={onResetLocation}
                className="min-h-[40px] px-4 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-xs font-semibold shadow-lg shadow-rose-500/20 transition-all"
              >
                {t.resetFilters}
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-5">
            {products.map((reel) => {
              const price = getPrice(reel);
              const discountPct = getDiscountPct(reel);
              const rating = reel.rating ?? 4.7;
              const sold = reel.soldCount ?? Math.max(12, Math.floor(reel.viewsCount / 30));

              return (
                <article
                  key={reel.id}
                  className="group bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl overflow-hidden flex flex-col"
                >
                  {/* Product Media */}
                  <div className="relative aspect-[4/5] bg-zinc-950 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(reel)}
                      className="w-full h-full block text-start"
                    >
                      <ReelCoverImage
                        reel={reel}
                        alt={reel.productTitle || reel.caption || 'Product'}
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

                  {/* Product Info */}
                  <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(reel)}
                        className="text-start w-full"
                      >
                        <h2 className="text-xs sm:text-sm font-semibold text-white line-clamp-2 leading-snug group-hover:text-rose-400 transition-colors">
                          {reel.productTitle}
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
            })}
          </div>
        )}
      </div>
    </div>
  );
}
