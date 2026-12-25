import type { SeoCoverSource, SeoGuide } from '../types';
import { sanitizeExternalUrl } from './linkVerifier';
import { parseVideoUrl } from './videoUrl';

const DIRECT_IMAGE_URL_RE = /\.(jpe?g|png|webp|gif|avif|bmp|svg)(\?|#|$)/i;
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export interface LinkCoverExtractionResult {
  url: string | null;
  failed: boolean;
  source?: 'youtube' | 'direct' | 'og' | 'microlink';
}

function isSafeDataImageUrl(raw: string): boolean {
  return SAFE_DATA_IMAGE_RE.test(raw.trim());
}

function resolveMetaImageUrl(raw: string, baseUrl: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const resolved = new URL(trimmed, baseUrl).toString();
    return sanitizeExternalUrl(resolved) || null;
  } catch {
    return null;
  }
}

function parseOgImageFromHtml(html: string, baseUrl: string): string | null {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    const selectors = [
      'meta[property="og:image:secure_url"]',
      'meta[property="og:image"]',
      'meta[name="twitter:image:src"]',
      'meta[name="twitter:image"]',
    ];
    for (const sel of selectors) {
      const content = doc.querySelector(sel)?.getAttribute('content');
      if (content) {
        const safe = resolveMetaImageUrl(content, baseUrl);
        if (safe) return safe;
      }
    }
    const linkImg = doc.querySelector('link[rel="image_src"]')?.getAttribute('href');
    if (linkImg) {
      return resolveMetaImageUrl(linkImg, baseUrl);
    }
  } catch {
    // Ignore HTML parsing errors
  }
  return null;
}

async function fetchWithTimeout(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      signal: controller.signal,
    });
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Extracts a single cover image URL from a post Link:
 * 1. YouTube / Shorts / youtu.be / embed / live -> https://img.youtube.com/vi/<ID>/hqdefault.jpg immediately.
 * 2. Direct image URLs immediately.
 * 3. Direct CORS HTML fetch for og:image / twitter:image.
 * 4. Public Microlink metadata endpoint fallback for stores (AliExpress, Amazon, etc.).
 * Returns { url, failed } so callers can show a clear message when auto-extraction fails.
 */
export async function extractCoverFromLink(
  rawUrl: string,
  externalSignal?: AbortSignal
): Promise<LinkCoverExtractionResult> {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) {
    return { url: null, failed: false };
  }

  // 1. YouTube / Shorts thumbnail (instant, reliable, CORS-free)
  const parsedVideo = parseVideoUrl(safeUrl);
  if (parsedVideo.youtubeId) {
    return {
      url: `https://img.youtube.com/vi/${parsedVideo.youtubeId}/hqdefault.jpg`,
      failed: false,
      source: 'youtube',
    };
  }

  // 2. Direct image URL
  try {
    const u = new URL(safeUrl);
    if (DIRECT_IMAGE_URL_RE.test(u.pathname + u.search)) {
      return { url: safeUrl, failed: false, source: 'direct' };
    }
  } catch {
    return { url: null, failed: true };
  }

  // 3. Direct CORS fetch for og:image (fast timeout)
  try {
    const resp = await fetchWithTimeout(safeUrl, 2800, externalSignal);
    if (resp.ok) {
      const ct = (resp.headers.get('content-type') || '').toLowerCase();
      if (ct.startsWith('image/')) {
        return { url: safeUrl, failed: false, source: 'direct' };
      }
      if (ct.includes('text/html') || ct.includes('application/xhtml')) {
        const html = await resp.text();
        const og = html ? parseOgImageFromHtml(html.slice(0, 140_000), safeUrl) : null;
        if (og) {
          return { url: og, failed: false, source: 'og' };
        }
      }
    }
  } catch (err) {
    if (externalSignal?.aborted) {
      return { url: null, failed: false };
    }
    // Proceed to Microlink fallback on CORS/network failure
    void err;
  }

  // 4. Public Microlink thumbnail metadata fallback (works for many store/product pages like AliExpress)
  try {
    const apiUrl = `https://api.microlink.io/?url=${encodeURIComponent(safeUrl)}&meta=true`;
    const resp = await fetchWithTimeout(apiUrl, 5000, externalSignal);
    if (resp.ok) {
      const json = (await resp.json()) as {
        status?: string;
        data?: { image?: { url?: string } };
      };
      const candidate = json?.data?.image?.url;
      if (candidate) {
        const safeImg = sanitizeExternalUrl(candidate);
        if (safeImg) {
          return { url: safeImg, failed: false, source: 'microlink' };
        }
      }
    }
  } catch {
    if (externalSignal?.aborted) {
      return { url: null, failed: false };
    }
  }

  return { url: null, failed: true };
}

/**
 * Compresses an uploaded image file to a compact Base64 data URL (max width 960px)
 * so manual cover uploads always work quickly and stay well under Firestore doc limits.
 */
export function compressImageFileToDataUrl(
  file: File,
  maxWidth = 960,
  maxBytes = 240_000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const qualities = [0.8, 0.68, 0.55, 0.42];
        let best = '';
        for (const q of qualities) {
          const dataUrl = canvas.toDataURL('image/jpeg', q);
          best = dataUrl;
          if (dataUrl.length <= maxBytes) {
            resolve(dataUrl);
            return;
          }
        }

        // If still large, downscale once more to 640px wide
        if (targetW > 640) {
          const smallScale = 640 / targetW;
          canvas.width = 640;
          canvas.height = Math.max(1, Math.round(targetH * smallScale));
          const ctx2 = canvas.getContext('2d');
          if (ctx2) {
            ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
            best = canvas.toDataURL('image/jpeg', 0.6);
          }
        }
        resolve(best);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Resolves the single saved cover image and source using strict priority:
 * manual > link > none
 */
export function resolveSeoCover(
  manualImage: string,
  linkImage: string
): { coverImage: string; coverImageSource: SeoCoverSource } {
  const cleanManual = manualImage.trim();
  if (cleanManual) {
    const safeManual =
      cleanManual.startsWith('/') || isSafeDataImageUrl(cleanManual)
        ? cleanManual
        : sanitizeExternalUrl(cleanManual);
    if (safeManual) {
      return { coverImage: safeManual, coverImageSource: 'manual' };
    }
  }

  const cleanLink = linkImage.trim();
  if (cleanLink) {
    const safeLink = sanitizeExternalUrl(cleanLink);
    if (safeLink) {
      return { coverImage: safeLink, coverImageSource: 'link' };
    }
  }

  return { coverImage: '', coverImageSource: 'none' };
}

/**
 * Returns the displayable cover image URL for a guide, or null if none.
 */
export function getSafeSeoCoverUrl(
  guide: Pick<SeoGuide, 'coverImage' | 'coverImageSource'>
): string | null {
  if (guide.coverImageSource === 'none') return null;
  const raw = (guide.coverImage || '').trim();
  if (!raw) return null;
  if (raw.startsWith('/') || isSafeDataImageUrl(raw)) return raw;
  return sanitizeExternalUrl(raw) || null;
}

/**
 * Returns the displayable cover image URL for a guide card/reader:
 * 1. Saved coverImage (manual or link).
 * 2. Instant YouTube/Shorts thumbnail derived from linkUrl if no cover is saved yet.
 * 3. null (card stays clean without broken image).
 */
export function getDisplaySeoCoverUrl(
  guide: Pick<SeoGuide, 'coverImage' | 'coverImageSource' | 'linkUrl'>
): string | null {
  const saved = getSafeSeoCoverUrl(guide);
  if (saved) return saved;
  if (guide.coverImageSource === 'none') return null;
  if (guide.linkUrl) {
    const parsed = parseVideoUrl(guide.linkUrl);
    if (parsed.youtubeId) {
      return `https://img.youtube.com/vi/${parsed.youtubeId}/hqdefault.jpg`;
    }
  }
  return null;
}

/**
 * Returns true when an existing guide's coverImage looks like the legacy hardcoded default.
 */
export function isLegacyDefaultSeoCover(coverImage?: string): boolean {
  return Boolean(coverImage && coverImage.includes('seo_guide_creator_'));
}
