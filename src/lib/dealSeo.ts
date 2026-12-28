import type { Language, ReelPost } from '../types';
import {
  getCloudinaryVideoThumbnailUrl,
  getReelCoverUrl,
  getReelMediaInfo,
} from './videoUrl';
import { normalizeDealCode } from './dealCode';
import { resolveReelProductName, sanitizeExternalUrl } from './linkVerifier';
import { formatPriceDisplay, hasPositiveNumericPrice } from './price';
import { isBannerActive, isReelPaused } from './reelStatus';
import { formatReelLocation } from '../data/locations';

/**
 * Generates a clean, URL-safe ASCII slug from a product/deal title.
 * Falls back cleanly when input is Arabic/non-Latin only or empty.
 */
export function slugifyDealText(input: string, maxLength = 56): string {
  const cleaned = (input || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleaned) return '';
  if (cleaned.length <= maxLength) return cleaned;
  const trimmed = cleaned.slice(0, maxLength);
  const lastDash = trimmed.lastIndexOf('-');
  return (lastDash > 12 ? trimmed.slice(0, lastDash) : trimmed).replace(/-+$/g, '');
}

/**
 * Deterministic, unique, shareable slug for a deal/video page:
 * e.g. `wireless-earbuds-pro-111`, or `deal-111` / `<id>` fallback.
 */
export function buildDealSlug(
  reel: Pick<ReelPost, 'id' | 'dealCode' | 'productTitle' | 'caption'>
): string {
  const code = normalizeDealCode(reel.dealCode);
  const suffix = code || slugifyDealText(reel.id, 32) || reel.id;
  const rawTitle = (reel.productTitle || reel.caption || '').trim();
  const baseSlug = slugifyDealText(rawTitle, 48);

  if (baseSlug) {
    return `${baseSlug}-${suffix}`;
  }
  return code ? `deal-${code}` : suffix;
}

/**
 * Returns the relative route path for a deal page (e.g. `/deal/wireless-earbuds-111`).
 */
export function buildDealPath(
  reel: Pick<ReelPost, 'id' | 'dealCode' | 'productTitle' | 'caption'>
): string {
  return `/deal/${encodeURIComponent(buildDealSlug(reel))}`;
}

/**
 * Returns the full shareable absolute URL for a deal page.
 */
export function buildDealShareUrl(
  reel: Pick<ReelPost, 'id' | 'dealCode' | 'productTitle' | 'caption'>,
  baseOrigin?: string
): string {
  const origin =
    baseOrigin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://solvereel.web.app');
  const cleanOrigin = origin.replace(/\/+$/, '');
  return `${cleanOrigin}${buildDealPath(reel)}`;
}

/**
 * Parses `/deal/:idOrSlug` from a pathname. Returns null if not on a deal route.
 */
export function parseDealRouteFromPathname(pathname: string): string | null {
  const match = (pathname || '').match(/^\/deal\/([^/?#]+)\/?$/i);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return match[1].trim() || null;
  }
}

/**
 * Matches a reel against a route `:idOrSlug` param:
 * 1. Exact ID match
 * 2. Exact generated slug match
 * 3. Numeric deal code match (`111` or `deal-111` or trailing `-111`)
 * 4. Trailing `-<id>` match
 */
export function findReelByIdOrSlug(reels: ReelPost[], rawParam: string): ReelPost | null {
  const param = (rawParam || '').trim();
  if (!param) return null;
  const lower = param.toLowerCase();

  // 1. Exact ID match
  const byId = reels.find((r) => r.id === param || r.id.toLowerCase() === lower);
  if (byId) return byId;

  // 2. Exact slug match
  const bySlug = reels.find((r) => buildDealSlug(r).toLowerCase() === lower);
  if (bySlug) return bySlug;

  // 3. Numeric code match (`111`, `deal-111`, or trailing `-111`)
  const codeDirect = normalizeDealCode(param);
  if (codeDirect) {
    const byCode = reels.find((r) => normalizeDealCode(r.dealCode) === codeDirect);
    if (byCode) return byCode;
  }

  const trailingMatch = param.match(/-(\d+)$/);
  if (trailingMatch?.[1]) {
    const trailingCode = normalizeDealCode(trailingMatch[1]);
    if (trailingCode) {
      const byTrailingCode = reels.find(
        (r) => normalizeDealCode(r.dealCode) === trailingCode
      );
      if (byTrailingCode) return byTrailingCode;
    }
  }

  // 4. Trailing ID suffix
  const byIdSuffix = reels.find((r) => lower.endsWith(`-${r.id.toLowerCase()}`));
  if (byIdSuffix) return byIdSuffix;

  return null;
}

/**
 * Resolves the best real thumbnail URL for SEO/OpenGraph/VideoObject.
 * Supports explicit poster/thumbnail, YouTube thumbnail, and Cloudinary JPG auto-extraction.
 */
export function resolveDealSeoThumbnail(reel: ReelPost): string | undefined {
  const candidate =
    getReelCoverUrl(reel) ||
    getCloudinaryVideoThumbnailUrl(reel.videoUrl, 1) ||
    undefined;
  if (!candidate) return undefined;
  const clean = candidate.trim();
  if (!clean || clean.startsWith('data:')) return undefined;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/') && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${clean}`;
  }
  return undefined;
}

/**
 * Builds a concise, human-readable SEO title for a deal page.
 */
export function buildDealSeoTitle(reel: ReelPost, lang: Language): string {
  const productName = resolveReelProductName(reel, lang) || (lang === 'ar' ? 'عرض مميز' : 'Verified Deal');
  const code = normalizeDealCode(reel.dealCode);
  const priceText = hasPositiveNumericPrice(reel) ? formatPriceDisplay(reel) : '';
  const parts = [productName];
  if (priceText) parts.push(priceText);
  if (code) parts.push(`#${code}`);
  const core = parts.join(' – ');
  const brand = lang === 'ar' ? 'همزات وصفقات | HotDeals' : 'HotDeals';
  const full = `${core} | ${brand}`;
  return full.length > 72 ? `${productName.slice(0, 48)} | ${brand}` : full;
}

/**
 * Builds a clean meta description / summary from real reel data only.
 */
export function buildDealSeoDescription(reel: ReelPost, lang: Language): string {
  const name = resolveReelProductName(reel, lang);
  const caption = (reel.caption || '').replace(/\s+/g, ' ').trim();
  const priceText = hasPositiveNumericPrice(reel) ? formatPriceDisplay(reel) : '';
  const location = formatReelLocation(reel, lang);
  const parts: string[] = [];

  if (caption && caption !== name) {
    parts.push(caption);
  } else if (name) {
    parts.push(name);
  }

  if (priceText) {
    parts.push(lang === 'ar' ? `السعر: ${priceText}` : `Price: ${priceText}`);
  }
  if (reel.promoCode) {
    parts.push(lang === 'ar' ? `كود الخصم: ${reel.promoCode}` : `Promo code: ${reel.promoCode}`);
  }
  if (location && location !== 'Global' && location !== 'عالمي') {
    parts.push(location);
  }

  const text = parts.join(' • ').trim();
  if (!text) {
    return lang === 'ar'
      ? 'شاهد فيديو العرض وتفاصيل السعر والرابط الموثق على همزات وصفقات (HotDeals).'
      : 'Watch this offer reel with verified price, details, and direct link on HotDeals.';
  }
  return text.length > 160 ? `${text.slice(0, 157).trim()}...` : text;
}

/**
 * Builds a strictly factual Schema.org VideoObject JSON-LD object using real fields only:
 * - No fake ratings, no placeholder embed URLs, no fabricated timestamps.
 */
export function buildVideoObjectJsonLd(
  reel: ReelPost,
  canonicalUrl: string,
  lang: Language
): Record<string, unknown> {
  const name =
    resolveReelProductName(reel, lang) ||
    reel.caption?.slice(0, 80) ||
    (lang === 'ar' ? 'عرض فيديو على HotDeals' : 'HotDeals Video Offer');
  const description = buildDealSeoDescription(reel, lang);
  const thumbnailUrl = resolveDealSeoThumbnail(reel);
  const mediaInfo = getReelMediaInfo({
    mediaType: reel.mediaType,
    videoUrl: reel.videoUrl,
    embedUrl: reel.embedUrl,
  });

  const schema: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name,
    description,
    url: canonicalUrl,
  };

  if (thumbnailUrl) {
    schema.thumbnailUrl = [thumbnailUrl];
  }

  if (typeof reel.createdAt === 'number' && Number.isFinite(reel.createdAt) && reel.createdAt > 0) {
    schema.uploadDate = new Date(reel.createdAt).toISOString();
  }

  if (mediaInfo.isValid && mediaInfo.mediaType === 'video') {
    const safeVideoUrl = sanitizeExternalUrl(mediaInfo.videoUrl);
    if (safeVideoUrl) {
      schema.contentUrl = safeVideoUrl;
    }
  } else if (
    mediaInfo.isValid &&
    (mediaInfo.mediaType === 'youtube' || mediaInfo.mediaType === 'shorts') &&
    mediaInfo.embedUrl
  ) {
    const safeEmbed = sanitizeExternalUrl(mediaInfo.embedUrl);
    if (safeEmbed) {
      schema.embedUrl = safeEmbed;
    }
  }

  return schema;
}

/**
 * Returns factual availability note for a reel without fabricating inventory claims.
 */
export function getDealAvailabilityText(reel: ReelPost, lang: Language): {
  label: string;
  isAvailable: boolean;
} {
  const paused = isReelPaused(reel) || !isBannerActive(reel);
  if (paused) {
    return {
      label: lang === 'ar' ? 'مؤقت / قيد المراجعة' : 'Temporarily paused',
      isAvailable: false,
    };
  }
  return {
    label: lang === 'ar' ? 'متاح الآن عبر الرابط' : 'Available via direct link',
    isAvailable: true,
  };
}
