import type { LinkCategory, LinkVerificationResult } from '../types';

const STORE_DOMAINS = [
  'amazon.',
  'amzn.to',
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
  const host = getDomainName(rawUrl);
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
    labelAr: isHttps ? 'موقع موثق' : 'موقع ويب',
    labelEn: isHttps ? 'Verified Website' : 'Website',
  };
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
