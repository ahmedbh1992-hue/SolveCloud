import type { LinkCategory, LinkVerificationResult } from '../types';

const STORE_DOMAINS = [
  'amazon.',
  'link.amazon',
  'amzn.to',
  'amzn.',
  'noon.com',
  'aliexpress.',
  'alibaba.',
  'shopify.',
  'myshopify.',
  'jumia.',
  'shein.',
  'temu.',
  'ebay.',
  'etsy.',
  'walmart.',
  'target.',
  'namshi.',
  'zalando.',
  'youcan.shop',
  'salla.sa',
  'zid.sa',
  'souq.',
  'daraz.',
  'mercadolibre.',
  'bestbuy.',
  'nike.com',
  'adidas.com',
];

const CPAGRIP_PATTERNS = [
  'cpagrip',
  'file-link',
  'trkapp',
  'trkr',
  'ogads',
  'adblue',
  'adworkmedia',
  'cpalead',
  'locker',
  'verify.',
  'mobverify',
  'contentlocker',
  'reward',
  'fasttrk',
];

const APP_DOMAINS = [
  'play.google.com',
  'apps.apple.com',
  'itunes.apple.com',
  'mediafire.com',
  'apkpure.',
  'aptoide.',
  'testflight.apple.com',
  'galaxystore.samsung.com',
  'appgallery.huawei.com',
  'github.com',
];

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getDomainName(rawUrl: string): string | null {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return null;
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return host || null;
  } catch {
    return null;
  }
}

const BRAND_NAME_MAP: Record<string, string> = {
  aliexpress: 'AliExpress',
  ebay: 'eBay',
  youtube: 'YouTube',
  youtu: 'YouTube',
  tiktok: 'TikTok',
  cpagrip: 'CPAGrip',
  myshopify: 'Shopify',
  shopify: 'Shopify',
  bestbuy: 'BestBuy',
  mercadolibre: 'MercadoLibre',
  mediafire: 'MediaFire',
  github: 'GitHub',
  apkpure: 'APKPure',
  adworkmedia: 'AdWorkMedia',
  cpalead: 'CPAlead',
  ogads: 'OGAds',
  amzn: 'Amazon',
  amazon: 'Amazon',
  instagram: 'Instagram',
  facebook: 'Facebook',
  whatsapp: 'WhatsApp',
  linkedin: 'LinkedIn',
  paypal: 'PayPal',
  soundcloud: 'SoundCloud',
  wordpress: 'WordPress',
  gumroad: 'Gumroad',
  clickbank: 'ClickBank',
  digistore24: 'Digistore24',
  hotmart: 'Hotmart',
  canva: 'Canva',
};

const MULTI_PART_SECOND_LEVEL = new Set([
  'co',
  'com',
  'net',
  'org',
  'gov',
  'edu',
  'ac',
]);

export function getPlatformName(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return null;

  const lowerRaw = trimmed.toLowerCase();
  const host = getDomainName(trimmed);

  // Match Amazon direct, link.amazon, and amzn short/regional domains before generic segment parsing
  const sourceToCheck = host || lowerRaw;
  if (
    sourceToCheck.includes('link.amazon') ||
    sourceToCheck.includes('amazon') ||
    sourceToCheck === 'amzn.to' ||
    sourceToCheck.startsWith('amzn.') ||
    sourceToCheck.includes('.amzn.') ||
    /(^|\/\/|\.)amzn(\/|$|\.)/i.test(lowerRaw)
  ) {
    return 'Amazon';
  }

  if (!host) return null;

  if (host === 'play.google.com') return 'Google Play';
  if (host === 'apps.apple.com' || host === 'itunes.apple.com') return 'App Store';

  const parts = host.split('.').filter(Boolean);
  if (parts.length === 0) return null;

  let baseLabel = parts[0];
  if (parts.length >= 3) {
    const secondLast = parts[parts.length - 2];
    const last = parts[parts.length - 1];
    if (MULTI_PART_SECOND_LEVEL.has(secondLast) && last.length === 2) {
      baseLabel = parts[parts.length - 3];
    } else {
      baseLabel = secondLast;
    }
  } else if (parts.length === 2) {
    baseLabel = parts[0];
  }

  const normalized = baseLabel.toLowerCase();
  if (!normalized) return null;
  if (BRAND_NAME_MAP[normalized]) return BRAND_NAME_MAP[normalized];

  return normalized
    .split(/[-_]+/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');
}

export interface ResolvedOfferSource {
  label: string | null;
  isAmazon: boolean;
}

/**
 * Unified offer source resolver used by both the Reels bottom promo banner and the
 * expanded Verified Offer card. Inspects productUrl, saved sourcePlatform, productTitle,
 * productName, and caption for "amazon", "link.amazon", or "amzn".
 */
export function resolveOfferSourcePlatform(reel: {
  productUrl?: string;
  sourcePlatform?: string;
  productTitle?: string;
  productName?: string;
  caption?: string;
}): ResolvedOfferSource {
  const rawUrl = (reel.productUrl || '').trim();
  const savedPlatform = (reel.sourcePlatform || '').trim();
  const combinedText = [
    rawUrl,
    savedPlatform,
    reel.productTitle || '',
    reel.productName || '',
    reel.caption || '',
  ]
    .join(' ')
    .toLowerCase();

  const matchesAmazon =
    combinedText.includes('link.amazon') ||
    combinedText.includes('amazon') ||
    /\bamzn\b/.test(combinedText) ||
    combinedText.includes('amzn.');

  if (matchesAmazon) {
    return { label: 'Amazon', isAmazon: true };
  }

  if (savedPlatform) {
    return { label: savedPlatform, isAmazon: false };
  }

  const safeUrl = rawUrl ? sanitizeExternalUrl(rawUrl) : null;
  const detected = safeUrl ? getPlatformName(safeUrl) : rawUrl ? getPlatformName(rawUrl) : null;
  return {
    label: detected || null,
    isAmazon: detected === 'Amazon',
  };
}

export function verifyOfferLink(rawUrl: string): LinkVerificationResult {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) {
    return {
      isValid: false,
      isVerified: false,
      category: 'unverified',
      hostname: '',
      labelAr: 'رابط غير صالح',
      labelEn: 'Invalid link',
    };
  }

  const parsed = new URL(safeUrl);
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const full = safeUrl.toLowerCase();

  if (CPAGRIP_PATTERNS.some((p) => full.includes(p))) {
    return {
      isValid: true,
      isVerified: true,
      category: 'cpagrip',
      hostname: host,
      labelAr: 'عرض CPAGrip موثق',
      labelEn: 'Verified CPAGrip Offer',
    };
  }

  if (APP_DOMAINS.some((d) => host.includes(d)) || full.endsWith('.apk')) {
    return {
      isValid: true,
      isVerified: true,
      category: 'app',
      hostname: host,
      labelAr: 'تطبيق موثق',
      labelEn: 'Verified App',
    };
  }

  if (STORE_DOMAINS.some((d) => host.includes(d))) {
    return {
      isValid: true,
      isVerified: true,
      category: 'store',
      hostname: host,
      labelAr: 'متجر موثق',
      labelEn: 'Verified Store',
    };
  }

  const isHttps = parsed.protocol === 'https:';
  return {
    isValid: true,
    isVerified: isHttps,
    category: isHttps ? 'website' : 'unverified',
    hostname: host,
    labelAr: isHttps ? 'رابط خارجي (يُراجع)' : 'رابط خارجي',
    labelEn: isHttps ? 'External Link (Review)' : 'External Link',
  };
}

/**
 * Checks whether an offer URL belongs to the trusted domains list.
 * Unknown, new, and CPA domains return false so they are accepted without blocking
 * and queued in `pending` status for admin approval.
 */
export function isTrustedOfferDomain(rawUrl: string): boolean {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return false;
  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const full = safeUrl.toLowerCase();
    if (CPAGRIP_PATTERNS.some((p) => full.includes(p))) {
      return false;
    }
    if (APP_DOMAINS.some((d) => host.includes(d))) {
      return true;
    }
    if (STORE_DOMAINS.some((d) => host.includes(d))) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function getLinkCategoryLabel(category: LinkCategory, lang: 'ar' | 'en'): string {
  const map: Record<LinkCategory, { ar: string; en: string }> = {
    store: { ar: 'متجر موثق', en: 'Verified Store' },
    cpagrip: { ar: 'عرض CPAGrip موثق', en: 'Verified CPAGrip Offer' },
    app: { ar: 'تطبيق موثق', en: 'Verified App' },
    website: { ar: 'موقع موثق', en: 'Verified Website' },
    unverified: { ar: 'رابط خارجي', en: 'External Link' },
  };
  return map[category]?.[lang] ?? map.website[lang];
}

const IGNORED_URL_SEGMENTS = new Set([
  'dp', 'gp', 'product', 'products', 'item', 'items', 'itm', 'p', 'pd', 'pr', 's',
  'shop', 'store', 'offer', 'offers', 'deal', 'deals', 'buy', 'checkout', 'cart',
  'ref', 'watch', 'shorts', 'embed', 'live', 'video', 'videos', 'reel', 'reels',
  'share', 'l', 'link', 'go', 'redirect', 'click', 'track', 'index', 'home',
  'category', 'categories', 'collections', 'collection', 'catalog', 'listing',
  'en', 'ar', 'fr', 'es', 'de', 'it', 'pt', 'tr', 'ru', 'us', 'uk', 'ca', 'au',
  'ma', 'ae', 'sa', 'eg', 'dz', 'tn', 'www', 'm', 'api', 'v1', 'v2', 'web', 'app',
]);

const PRODUCT_QUERY_KEYS = ['title', 'product', 'name', 'item', 'q', 'keyword', 'query'];

function cleanSlugToTitle(raw: string): string {
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }

  const withoutExt = decoded.replace(/\.(html?|php|aspx?|jsp|cgi)$/i, '');
  const normalized = withoutExt
    .replace(/[-_+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized.length < 3) return '';
  if (IGNORED_URL_SEGMENTS.has(normalized.toLowerCase())) return '';
  // Reject pure numbers, hex strings, or opaque ID tokens (e.g. B0CHX1W1XY, 100500123456)
  if (/^[\d\s.,/-]+$/.test(normalized)) return '';
  if (!/\s/.test(normalized)) {
    if (/^[a-z0-9]{10,}$/i.test(normalized) && /\d/.test(normalized)) return '';
    if (/^b0[a-z0-9]{8}$/i.test(normalized)) return '';
  }

  // Keep Arabic or mixed-case slugs readable; Title-Case plain lowercase Latin slugs
  const hasArabic = /[\u0600-\u06FF]/.test(normalized);
  const isAllLowerLatin = !hasArabic && normalized === normalized.toLowerCase();
  const formatted = isAllLowerLatin
    ? normalized
        .split(' ')
        .map((w) => (w.length > 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
        .join(' ')
    : normalized;

  return formatted.slice(0, 64).trim();
}

/**
 * Extracts a human-readable product name from an offer URL's slug or query title.
 * Returns '' for video IDs (YouTube/Shorts), pure numeric IDs, or invalid URLs.
 */
export function extractProductNameFromUrl(rawUrl: string): string {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) return '';

  try {
    const parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');

    // Never treat YouTube/TikTok/Vimeo video URLs as product names
    if (
      host === 'youtube.com' ||
      host === 'youtu.be' ||
      host === 'youtube-nocookie.com' ||
      host === 'vimeo.com'
    ) {
      return '';
    }

    // 1. Prefer explicit descriptive query params when present (e.g. ?title=iPhone+16+Pro)
    for (const key of PRODUCT_QUERY_KEYS) {
      const value = parsed.searchParams.get(key);
      if (value) {
        const cleaned = cleanSlugToTitle(value);
        if (cleaned) return cleaned;
      }
    }

    // 2. Inspect path segments (e.g. /Apple-iPhone-16/dp/B0..., /products/wireless-headphones)
    const segments = parsed.pathname.split('/').filter(Boolean);
    const candidates: string[] = [];

    for (const seg of segments) {
      const lower = seg.toLowerCase();
      if (IGNORED_URL_SEGMENTS.has(lower)) continue;
      if (/^ref=/i.test(lower)) continue;
      if (/^[a-z]{2}-[a-z]{2}$/i.test(lower)) continue; // locale segment like en-us
      const cleaned = cleanSlugToTitle(seg);
      if (cleaned) candidates.push(cleaned);
    }

    if (candidates.length === 0) return '';

    // Pick the most descriptive candidate (prefers multi-word slugs, then longest clean segment)
    candidates.sort((a, b) => {
      const aWords = a.split(' ').length;
      const bWords = b.split(' ').length;
      if (bWords !== aWords) return bWords - aWords;
      return b.length - a.length;
    });

    return candidates[0];
  } catch {
    return '';
  }
}

/**
 * Resolves the display product name with priority:
 * 1. Explicit manual productName (from optional field in Publish)
 * 2. Auto-extracted name from offer URL (productUrl)
 * 3. Reel productTitle
 * 4. Reel caption
 * 5. Fallback string
 */
export function resolveReelProductName(
  reel: {
    productName?: string;
    productUrl?: string;
    productTitle?: string;
    caption?: string;
  },
  fallback = ''
): string {
  const manual = (reel.productName || '').trim();
  if (manual) return manual;

  const extracted = extractProductNameFromUrl(reel.productUrl || '');
  if (extracted) return extracted;

  const title = (reel.productTitle || '').trim();
  if (title) return title;

  const caption = (reel.caption || '').trim();
  if (caption) return caption;

  return fallback;
}

