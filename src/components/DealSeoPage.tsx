import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Link2,
  MapPin,
  Play,
  ShieldCheck,
  ShoppingBag,
  Tag,
  AlertCircle,
} from 'lucide-react';
import type { Language, ReelPost } from '../types';
import { USD_TO_MAD_RATE } from '../lib/firebase';
import {
  buildYouTubeIframeSrc,
  getCloudinaryVideoThumbnailUrl,
  getReelCoverUrl,
  getReelMediaInfo,
} from '../lib/videoUrl';
import {
  buildDealPath,
  buildDealShareUrl,
  getDealAvailabilityText,
} from '../lib/dealSeo';
import { formatDealCode } from '../lib/dealCode';
import {
  resolveOfferSourcePlatform,
  resolveReelProductName,
  sanitizeExternalUrl,
} from '../lib/linkVerifier';
import { formatPriceDisplay, hasPositiveNumericPrice } from '../lib/price';
import { formatReelLocation } from '../data/locations';
import { isBannerActive } from '../lib/reelStatus';
import { ReelCoverImage } from './ReelCoverImage';

interface DealSeoPageProps {
  reel: ReelPost;
  relatedReels: ReelPost[];
  lang: Language;
  onBackToFeed: () => void;
  onWatchInReels: (reelId: string) => void;
  onOpenDeal: (reel: ReelPost) => void;
  onVisitOffer: (reel: ReelPost, openInNewTab?: boolean, recordClick?: boolean) => void;
  onAddToCart?: (reel: ReelPost) => void;
  onCopyPromo: (code: string) => void;
  onCopyLinkToast: () => void;
}

export function DealSeoPage({
  reel,
  relatedReels,
  lang,
  onBackToFeed,
  onWatchInReels,
  onOpenDeal,
  onVisitOffer,
  onAddToCart,
  onCopyPromo,
  onCopyLinkToast,
}: DealSeoPageProps) {
  const [isHorizontal, setIsHorizontal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPromo, setCopiedPromo] = useState(false);
  const [videoError, setVideoError] = useState(false);

  const mediaInfo = useMemo(
    () =>
      getReelMediaInfo({
        mediaType: reel.mediaType,
        videoUrl: reel.videoUrl,
        embedUrl: reel.embedUrl,
      }),
    [reel.mediaType, reel.videoUrl, reel.embedUrl]
  );

  const isYouTube =
    mediaInfo.isValid &&
    (mediaInfo.mediaType === 'youtube' || mediaInfo.mediaType === 'shorts') &&
    Boolean(mediaInfo.embedUrl);
  const isDirectVideo =
    mediaInfo.isValid && mediaInfo.mediaType === 'video' && Boolean(mediaInfo.videoUrl);

  const posterUrl = useMemo(
    () => getReelCoverUrl(reel) || getCloudinaryVideoThumbnailUrl(reel.videoUrl, 1) || undefined,
    [reel]
  );

  const productName =
    resolveReelProductName(reel, lang) ||
    reel.caption?.slice(0, 80) ||
    (lang === 'ar' ? 'عرض موثق' : 'Verified Deal');
  const formattedCode = formatDealCode(reel.dealCode);
  const sourceInfo = resolveOfferSourcePlatform(reel);
  const isAmazon = sourceInfo.isAmazon;
  const sourcePlatform =
    sourceInfo.label || (lang === 'ar' ? 'رابط موثق' : 'Verified Source');
  const hasPrice = hasPositiveNumericPrice(reel);
  const priceDisplay = hasPrice ? formatPriceDisplay(reel) : '';
  const numericPrice = typeof reel.priceUsd === 'number' && reel.priceUsd > 0 ? reel.priceUsd : 0;
  const locationLabel = formatReelLocation(reel, lang);
  const isLocal = Boolean(reel.country && reel.country !== 'GLOBAL');
  const availability = getDealAvailabilityText(reel, lang);
  const bannerEnabled = isBannerActive(reel);
  const safeOfferUrl = sanitizeExternalUrl(reel.productUrl || '');
  const shareUrl = buildDealShareUrl(reel);
  const uploadDateLabel =
    typeof reel.createdAt === 'number' && Number.isFinite(reel.createdAt) && reel.createdAt > 0
      ? new Date(reel.createdAt).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        })
      : '';

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Fallback ignored safely
    }
    setCopiedLink(true);
    onCopyLinkToast();
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCopyCode = () => {
    if (!reel.promoCode) return;
    onCopyPromo(reel.promoCode);
    setCopiedPromo(true);
    window.setTimeout(() => setCopiedPromo(false), 2000);
  };

  return (
    <div className="min-h-[100dvh] bg-[#09090b] text-zinc-100 pb-24 lg:ps-[220px]">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Top Navigation Strip */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-4">
          <button
            type="button"
            onClick={onBackToFeed}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-zinc-100 transition-colors"
          >
            <BackIcon className="w-4 h-4 shrink-0" />
            <span>{lang === 'ar' ? 'العودة إلى الخلاصة' : 'Back to Feed'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-200 transition-colors"
            >
              {copiedLink ? (
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Link2 className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {copiedLink
                  ? lang === 'ar'
                    ? 'تم النسخ'
                    : 'Copied'
                  : lang === 'ar'
                  ? 'مشاركة الرابط'
                  : 'Copy Link'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onWatchInReels(reel.id)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-xs font-semibold text-white shadow-md shadow-rose-500/20 transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-white shrink-0" />
              <span>{lang === 'ar' ? 'مشاهدة في الريلز' : 'Open in Reels'}</span>
            </button>
          </div>
        </header>

        {/* Main Video Stage (Cloudinary / Direct MP4 / YouTube / Shorts) */}
        <section
          aria-label={lang === 'ar' ? 'مشغّل فيديو العرض' : 'Offer video player'}
          className="relative w-full overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-zinc-900 via-black to-zinc-950 shadow-2xl"
        >
          <div
            className={`relative w-full ${
              isYouTube ? 'aspect-[9/16] sm:aspect-video max-h-[70vh]' : 'aspect-[9/16] sm:aspect-video max-h-[72vh]'
            } flex items-center justify-center`}
          >
            {isYouTube ? (
              <iframe
                src={buildYouTubeIframeSrc(mediaInfo.embedUrl, false, false)}
                title={productName}
                className="w-full h-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : isDirectVideo && !videoError ? (
              <video
                src={mediaInfo.videoUrl}
                poster={posterUrl}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth > 0 && v.videoHeight > 0) {
                    setIsHorizontal(v.videoWidth > v.videoHeight);
                  }
                }}
                onError={() => setVideoError(true)}
                className={`w-full h-full ${
                  isHorizontal
                    ? 'object-contain bg-gradient-to-b from-zinc-900 via-black to-zinc-950'
                    : 'object-contain sm:object-cover bg-black'
                }`}
              />
            ) : (
              <div className="relative w-full h-full min-h-[280px]">
                <ReelCoverImage
                  reel={reel}
                  alt={productName}
                  className="w-full h-full object-contain bg-zinc-950"
                  fallbackClassName="w-full h-full min-h-[280px] bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-400"
                  iconClassName="w-8 h-8"
                />
              </div>
            )}
          </div>
        </section>

        {/* Readable, Indexable Offer Summary (directly below the video player) */}
        <article className="rounded-2xl border border-white/10 bg-zinc-900/70 backdrop-blur-sm p-5 sm:p-6 space-y-5">
          {/* Badges row */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {formattedCode && (
              <span
                dir="ltr"
                className="inline-flex items-center px-2.5 py-1 rounded-full bg-gradient-to-b from-sky-500 to-blue-600 border border-sky-300/80 text-white text-[11px] font-black font-mono tabular-nums leading-none"
              >
                {formattedCode}
              </span>
            )}

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
                isAmazon
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  : 'bg-white/[0.06] border-white/10 text-zinc-200'
              }`}
            >
              <Tag className="w-3 h-3 shrink-0" />
              <span>{sourcePlatform}</span>
            </span>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] text-zinc-200">
              {isLocal ? (
                <MapPin className="w-3 h-3 text-rose-400 shrink-0" />
              ) : (
                <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
              )}
              <span>{locationLabel}</span>
            </span>

            {reel.isVerifiedLink && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[11px] font-semibold text-emerald-200">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'رابط موثق' : 'Verified link'}</span>
              </span>
            )}
          </div>

          {/* Product Name (H1) & Price */}
          <div className="space-y-2">
            <h1 className="text-xl sm:text-2xl font-bold text-white leading-snug">
              {productName}
            </h1>

            {hasPrice && (
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-2xl font-bold text-emerald-300 font-mono tabular-nums">
                  {priceDisplay}
                </span>
                {typeof reel.originalPriceUsd === 'number' &&
                  numericPrice > 0 &&
                  reel.originalPriceUsd > numericPrice && (
                    <span className="text-sm text-zinc-500 line-through font-mono tabular-nums">
                      ${reel.originalPriceUsd.toFixed(0)}
                    </span>
                  )}
                {numericPrice > 0 && (
                  <span className="text-xs text-zinc-400 font-mono tabular-nums">
                    ≈ {(numericPrice * USD_TO_MAD_RATE).toFixed(0)} MAD
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Short Indexable Description Paragraph */}
          <p className="text-sm sm:text-[15px] text-zinc-300 leading-relaxed whitespace-pre-line">
            {reel.caption?.trim() ||
              (lang === 'ar'
                ? `تفاصيل عرض ${productName} مع السعر والرابط المباشر على همزات وصفقات.`
                : `Offer summary for ${productName} including pricing, availability notes, and direct verified link on HotDeals.`)}
          </p>

          {/* Factual Availability & Metadata Row */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs">
            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] border border-white/10 px-3 py-2.5">
              <dt className="text-zinc-400">
                {lang === 'ar' ? 'الحالة والتوفر' : 'Availability'}
              </dt>
              <dd
                className={`inline-flex items-center gap-1 font-semibold ${
                  availability.isAvailable ? 'text-emerald-300' : 'text-amber-300'
                }`}
              >
                {availability.isAvailable ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{availability.label}</span>
              </dd>
            </div>

            {uploadDateLabel && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] border border-white/10 px-3 py-2.5">
                <dt className="text-zinc-400">
                  {lang === 'ar' ? 'تاريخ النشر' : 'Published'}
                </dt>
                <dd className="text-zinc-200 font-medium">{uploadDateLabel}</dd>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] border border-white/10 px-3 py-2.5">
              <dt className="text-zinc-400">{lang === 'ar' ? 'المصدر' : 'Source'}</dt>
              <dd className="text-zinc-200 font-medium">{sourcePlatform}</dd>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.03] border border-white/10 px-3 py-2.5">
              <dt className="text-zinc-400">{lang === 'ar' ? 'المنشور بواسطة' : 'Posted by'}</dt>
              <dd className="text-zinc-200 font-medium truncate">
                {reel.authorName}
              </dd>
            </div>
          </dl>

          {/* Optional Promo Code */}
          {reel.promoCode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 px-4 py-3">
              <div className="text-xs">
                <p className="text-emerald-200/80">
                  {lang === 'ar' ? 'كود الخصم' : 'Promo Code'}
                </p>
                <p className="text-base font-bold font-mono text-emerald-300 tracking-wider">
                  {reel.promoCode}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-semibold text-emerald-100 transition-colors"
              >
                {copiedPromo ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {copiedPromo
                    ? lang === 'ar'
                      ? 'تم النسخ'
                      : 'Copied'
                    : lang === 'ar'
                    ? 'نسخ الكود'
                    : 'Copy Code'}
                </span>
              </button>
            </div>
          )}
        </article>

        {/* Affiliate CTA & Actions cleanly OUTSIDE / BELOW the player and summary */}
        <section
          aria-label={lang === 'ar' ? 'إجراءات العرض' : 'Offer actions'}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3"
        >
          {safeOfferUrl && (
            <button
              type="button"
              onClick={() => onVisitOffer(reel, true, true)}
              disabled={!bannerEnabled}
              className="flex-1 min-h-[48px] px-5 rounded-2xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-lg shadow-rose-500/25 transition-all"
            >
              <ExternalLink className="w-4 h-4 shrink-0" />
              <span>
                {bannerEnabled
                  ? lang === 'ar'
                    ? `زيارة العرض (${sourcePlatform})`
                    : `Visit Offer (${sourcePlatform})`
                  : lang === 'ar'
                  ? 'هذا العرض متوقف مؤقتاً'
                  : 'Offer temporarily paused'}
              </span>
            </button>
          )}

          {onAddToCart && (
            <button
              type="button"
              onClick={() => onAddToCart(reel)}
              className="min-h-[48px] px-5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-100 font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <ShoppingBag className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{lang === 'ar' ? 'أضف للسلة' : 'Add to Cart'}</span>
            </button>
          )}
        </section>

        {/* Related Deals for Internal Crawling & Discovery */}
        {relatedReels.length > 0 && (
          <section className="space-y-3 pt-2">
            <h2 className="text-base font-bold text-white">
              {lang === 'ar' ? 'عروض وفيديوهات مشابهة' : 'More Video Deals'}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {relatedReels.map((item) => {
                const itemName =
                  resolveReelProductName(item, lang) ||
                  item.caption?.slice(0, 60) ||
                  (lang === 'ar' ? 'عرض' : 'Deal');
                const itemCode = formatDealCode(item.dealCode);
                const href = buildDealPath(item);
                return (
                  <a
                    key={item.id}
                    href={href}
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenDeal(item);
                    }}
                    className="group rounded-2xl border border-white/10 bg-zinc-900/70 overflow-hidden flex flex-col hover:border-rose-400/40 transition-colors"
                  >
                    <div className="relative aspect-[4/5] bg-zinc-950 overflow-hidden">
                      <ReelCoverImage
                        reel={item}
                        alt={itemName}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        fallbackClassName="w-full h-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-400"
                        iconClassName="w-5 h-5"
                      />
                      {itemCode && (
                        <span
                          dir="ltr"
                          className="absolute top-2 start-2 px-2 py-0.5 rounded-full bg-sky-600/90 border border-sky-300/70 text-[10px] font-black font-mono text-white"
                        >
                          {itemCode}
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 space-y-1">
                      <p className="text-xs font-semibold text-zinc-100 line-clamp-2 group-hover:text-rose-400 transition-colors">
                        {itemName}
                      </p>
                      {hasPositiveNumericPrice(item) && (
                        <p className="text-xs font-mono font-bold text-emerald-300">
                          {formatPriceDisplay(item)}
                        </p>
                      )}
                    </div>
                  </a>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
