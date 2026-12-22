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
        className="w-full sm:max-w-lg bg-[#14141B] border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[88vh] flex flex-col overflow-hidden animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <div className="flex items-center gap-2 text-xs text-[#10B981] font-medium">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>{getLinkCategoryLabel(reel.linkType, lang)}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-white/10 text-zinc-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-4 sm:p-5 space-y-5 flex-1">
          <div className="flex gap-4 items-start">
            <img
              src={reel.productImage || reel.posterUrl}
              alt={reel.productTitle}
              referrerPolicy="no-referrer"
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover border border-white/10 shrink-0 bg-[#1C1C26]"
            />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-baseline gap-2 flex-wrap">
                <span className="text-2xl font-bold text-white font-mono tabular-nums">
                  ${price.toFixed(0)}
                </span>
                {origPrice > 0 && (
                  <>
                    <span className="text-sm text-zinc-500 line-through font-mono tabular-nums">
                      ${origPrice.toFixed(0)}
                    </span>
                    <span className="text-xs text-[#FF3B5C] font-mono font-semibold">
                      -{discountPct}% {t.off}
                    </span>
                  </>
                )}
              </div>
              <p className="text-xs text-zinc-400 font-mono tabular-nums">
                ≈ {(price * USD_TO_MAD_RATE).toFixed(0)} MAD
              </p>
              <h2 className="text-sm sm:text-base font-semibold text-white leading-snug">
                {reel.productTitle}
              </h2>
              <div className="flex items-center gap-2 text-xs text-zinc-400 flex-wrap">
                <span className="inline-flex items-center gap-0.5 text-amber-400 font-mono tabular-nums">
                  <Star className="w-3.5 h-3.5 fill-amber-400" />
                  {rating.toFixed(1)}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {formatCompactNumber(sold)} {t.sold}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-[#10B981]">
                  {t.inStock} ({stock})
                </span>
              </div>
            </div>
          </div>

          <p className="text-sm text-zinc-300 leading-relaxed">{reel.caption}</p>

          {/* Creator + Promo Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 py-3 border-y border-white/10">
            <div className="flex items-center gap-2.5">
              <img
                src={reel.authorAvatar || reel.productImage}
                alt={reel.authorName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-white/10"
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
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-dashed border-white/25 text-xs font-mono font-semibold text-white"
              >
                <span>{reel.promoCode}</span>
                {copiedPromo ? (
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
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
                          ? 'bg-[#FF3B5C]/15 border-[#FF3B5C] text-white'
                          : 'bg-[#0B0B0F] border-white/10 text-zinc-300 hover:bg-white/5'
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
            <div className="inline-flex items-center gap-3 bg-[#0B0B0F] border border-white/10 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white"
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
                className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-white"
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
              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-zinc-200 border border-white/10"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{t.watchReel}</span>
            </button>
            <button
              type="button"
              onClick={() => onVisitExternalOffer(reel)}
              className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-zinc-200 border border-white/10"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>{t.visitOffer}</span>
            </button>
          </div>
        </div>

        {/* Sticky Bottom CTA Bar */}
        <div className="p-3.5 border-t border-white/10 bg-[#0B0B0F] flex items-center gap-2.5 pb-safe">
          <button
            type="button"
            onClick={() => onAddToCart(reel, selectedVariant, quantity)}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>{t.addToCart}</span>
          </button>
          <button
            type="button"
            onClick={() => onBuyNow(reel, selectedVariant, quantity)}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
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
