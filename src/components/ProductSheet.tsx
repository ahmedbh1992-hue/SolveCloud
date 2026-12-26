import { useEffect, useState } from 'react';
import {
  X,
  Star,
  ShieldCheck,
  ShoppingBag,
  ExternalLink,
  Copy,
  Check,
  Minus,
  Plus,
  Play,
} from 'lucide-react';
import type { Language, ReelPost } from '../types';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { getLinkCategoryLabel } from '../lib/linkVerifier';
import { USD_TO_MAD_RATE } from '../lib/firebase';
import { UserAvatar } from './UserAvatar';
import { ReelCoverImage } from './ReelCoverImage';

interface ProductSheetProps {
  reel: ReelPost | null;
  lang: Language;
  onClose: () => void;
  onAddToCart: (reel: ReelPost, variant: string | undefined, quantity: number) => void;
  onBuyNow: (reel: ReelPost, variant: string | undefined, quantity: number) => void;
  onVisitExternalOffer: (reel: ReelPost) => void;
  onWatchReel: (reelId: string) => void;
  onCopyPromo: (code: string) => void;
}

export function ProductSheet({
  reel,
  lang,
  onClose,
  onAddToCart,
  onBuyNow,
  onVisitExternalOffer,
  onWatchReel,
  onCopyPromo,
}: ProductSheetProps) {
  const t = getTranslations(lang);
  const [selectedVariant, setSelectedVariant] = useState<string | undefined>(undefined);
  const [quantity, setQuantity] = useState(1);
  const [copiedPromo, setCopiedPromo] = useState(false);

  useEffect(() => {
    if (reel) {
      setSelectedVariant(reel.variants?.[0]);
      setQuantity(1);
      setCopiedPromo(false);
    }
  }, [reel]);

  if (!reel) return null;

  const price = typeof reel.priceUsd === 'number' && reel.priceUsd > 0 ? reel.priceUsd : 29;
  const origPrice = reel.originalPriceUsd && reel.originalPriceUsd > price ? reel.originalPriceUsd : 0;
  const discountPct = origPrice ? Math.round(((origPrice - price) / origPrice) * 100) : 0;
  const rating = reel.rating ?? 4.7;
  const sold = reel.soldCount ?? Math.max(12, Math.floor(reel.viewsCount / 30));
  const stock = reel.stock ?? 20;

  const handleCopy = () => {
    if (!reel.promoCode) return;
    onCopyPromo(reel.promoCode);
    setCopiedPromo(true);
    setTimeout(() => setCopiedPromo(false), 1600);
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-zinc-900/90 backdrop-blur-md border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#09090b]/50 backdrop-blur-md">
          <div className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>{getLinkCategoryLabel(reel.linkType, lang)}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-300 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-5 flex-1">
          <div className="flex gap-4 items-start">
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border border-white/10 shrink-0 bg-zinc-800">
              <ReelCoverImage
                reel={reel}
                alt={reel.productTitle || reel.caption || 'Product'}
                className="w-full h-full object-cover"
                fallbackClassName="w-full h-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-400"
                iconClassName="w-6 h-6"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-2xl font-bold text-white font-mono tabular-nums">
                  ${price.toFixed(0)}
                </span>
                {origPrice > 0 && (
                  <>
                    <span className="text-sm text-zinc-500 line-through font-mono tabular-nums">
                      ${origPrice.toFixed(0)}
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/25 text-rose-300 font-mono tabular-nums font-semibold">
                      -{discountPct}% {t.off}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-zinc-400 font-mono tabular-nums">
                ≈ {(price * USD_TO_MAD_RATE).toFixed(0)} MAD
              </p>
              <h2 className="text-sm sm:text-base font-semibold text-zinc-100 leading-snug">
                {reel.productTitle}
              </h2>
              <div className="flex items-center gap-1.5 text-xs text-zinc-400 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-300 font-mono tabular-nums text-[11px]">
                  <Star className="w-3 h-3 fill-amber-400" />
                  {rating.toFixed(1)}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-zinc-300 font-mono tabular-nums text-[11px]">
                  {formatCompactNumber(sold)} {t.sold}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 tabular-nums text-[11px]">
                  {t.inStock} ({stock})
                </span>
              </div>
            </div>
          </div>

          <p className="text-sm text-zinc-300 leading-relaxed">{reel.caption}</p>

          {/* Creator + Promo Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-white/10">
            <div className="flex items-center gap-2.5">
              <UserAvatar
                src={reel.authorAvatar}
                name={reel.authorName}
                username={reel.authorUsername}
                allowLegacyDefault={Boolean(reel.isShowcase)}
                className="w-9 h-9"
                textClassName="text-xs"
                iconClassName="w-4 h-4"
              />
              <div>
                <p className="text-xs font-semibold text-white">{reel.authorName}</p>
                <p className="text-[11px] text-zinc-400 font-mono">@{reel.authorUsername}</p>
              </div>
            </div>

            {reel.promoCode && (
              <button
                type="button"
                onClick={handleCopy}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/15 text-xs font-mono font-semibold text-zinc-100 transition-colors"
              >
                <span>{reel.promoCode}</span>
                {copiedPromo ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-zinc-300" />
                )}
              </button>
            )}
          </div>

          {/* Variants */}
          {reel.variants && reel.variants.length > 0 && (
            <div className="space-y-2">
              <label className="text-xs font-medium text-zinc-400">{t.selectVariant}</label>
              <div className="flex flex-wrap gap-2">
                {reel.variants.map((variant) => {
                  const active = selectedVariant === variant;
                  return (
                    <button
                      key={variant}
                      type="button"
                      onClick={() => setSelectedVariant(variant)}
                      className={`min-h-[36px] px-3.5 rounded-xl text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-rose-500/15 border-rose-500/50 text-white'
                          : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      {variant}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity */}
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">{t.quantity}</span>
            <div className="inline-flex items-center gap-3 bg-white/[0.04] border border-white/10 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="w-6 text-center text-sm font-mono font-semibold text-white tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(stock, q + 1))}
                aria-label="Increase quantity"
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Secondary Links */}
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onWatchReel(reel.id);
              }}
              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-100 border border-white/10 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{t.watchReel}</span>
            </button>
            <button
              type="button"
              onClick={() => onVisitExternalOffer(reel)}
              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] text-xs text-zinc-100 border border-white/10 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t.visitOffer}</span>
            </button>
          </div>
        </div>

        {/* Sticky Bottom CTA Bar */}
        <div className="p-3.5 border-t border-white/10 bg-[#09090b]/80 backdrop-blur-md flex items-center gap-2.5 pb-safe">
          <button
            type="button"
            onClick={() => onAddToCart(reel, selectedVariant, quantity)}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{t.addToCart}</span>
          </button>
          <button
            type="button"
            onClick={() => onBuyNow(reel, selectedVariant, quantity)}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-rose-500/20 transition-all whitespace-nowrap tabular-nums"
          >
            <span>
              {t.buyNow} · ${(price * quantity).toFixed(0)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
