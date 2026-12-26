import { parseVideoUrl } from './videoUrl';

const AUTO_THUMB_CACHE_KEY = 'solvereels_auto_thumbs_v1';
const MAX_CACHED_THUMBS = 40;
const CAPTURE_TIMEOUT_MS = 9000;

interface CachedThumbEntry {
  url: string;
  at: number;
}

const memoryCache = new Map<string, string>();
const failedCache = new Set<string>();
const inFlightCaptures = new Map<string, Promise<string | null>>();
let storageLoaded = false;

function ensureStorageLoaded(): void {
  if (storageLoaded || typeof window === 'undefined') return;
  storageLoaded = true;
  try {
    const raw = window.localStorage.getItem(AUTO_THUMB_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, CachedThumbEntry>;
    if (!parsed || typeof parsed !== 'object') return;
    for (const [k, entry] of Object.entries(parsed)) {
      if (entry && typeof entry.url === 'string' && entry.url.startsWith('data:image/')) {
        memoryCache.set(k, entry.url);
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

function persistStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const entries: Array<[string, CachedThumbEntry]> = [];
    const now = Date.now();
    for (const [k, url] of memoryCache.entries()) {
      entries.push([k, { url, at: now }]);
    }
    const trimmed = entries.slice(-MAX_CACHED_THUMBS);
    const obj: Record<string, CachedThumbEntry> = {};
    for (const [k, entry] of trimmed) {
      obj[k] = entry;
    }
    window.localStorage.setItem(AUTO_THUMB_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // Quota exceeded or storage blocked — evict older half and retry once
    try {
      const keys = Array.from(memoryCache.keys());
      const keep = keys.slice(-Math.max(8, Math.floor(keys.length / 2)));
      const obj: Record<string, CachedThumbEntry> = {};
      const now = Date.now();
      for (const k of keep) {
        const val = memoryCache.get(k);
        if (val) obj[k] = { url: val, at: now };
      }
      window.localStorage.setItem(AUTO_THUMB_CACHE_KEY, JSON.stringify(obj));
    } catch {
      // Memory cache remains active
    }
  }
}

function normalizeCacheKey(videoUrl: string): string {
  return videoUrl.trim();
}

export function getCachedAutoThumbnail(videoUrl?: string): string | null {
  const key = normalizeCacheKey(videoUrl || '');
  if (!key) return null;
  ensureStorageLoaded();
  return memoryCache.get(key) || null;
}

export function saveAutoThumbnailToCache(videoUrl: string, dataUrl: string): void {
  const key = normalizeCacheKey(videoUrl);
  if (!key || !dataUrl || !dataUrl.startsWith('data:image/')) return;
  ensureStorageLoaded();
  memoryCache.set(key, dataUrl);
  failedCache.delete(key);
  persistStorage();
}

export function hasAutoThumbnailFailed(videoUrl?: string): boolean {
  const key = normalizeCacheKey(videoUrl || '');
  if (!key) return false;
  return failedCache.has(key);
}

export interface CaptureFrameOptions {
  seekSeconds?: number;
  maxWidth?: number;
  quality?: number;
}

function drawFrameToDataUrl(
  video: HTMLVideoElement,
  maxWidth: number,
  quality: number
): string | null {
  const vw = video.videoWidth || 0;
  const vh = video.videoHeight || 0;
  if (vw <= 0 || vh <= 0) return null;

  const scale = vw > maxWidth ? maxWidth / vw : 1;
  const targetW = Math.max(1, Math.round(vw * scale));
  const targetH = Math.max(1, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  try {
    ctx.drawImage(video, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (!dataUrl || dataUrl === 'data:,' || dataUrl.length < 120) {
      return null;
    }
    return dataUrl;
  } catch {
    // Tainted canvas (CORS) or encoding error
    return null;
  }
}

function captureFromVideoSource(
  src: string,
  isCrossOriginRemote: boolean,
  options?: CaptureFrameOptions
): Promise<string | null> {
  const seekSeconds = options?.seekSeconds ?? 1;
  const maxWidth = options?.maxWidth ?? 480;
  const quality = options?.quality ?? 0.72;

  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(null);
      return;
    }

    const video = document.createElement('video');
    let settled = false;
    let seekAttempted = false;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore cleanup errors
      }
    };

    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      // Last-chance grab if a frame is already decoded
      const lastChance = drawFrameToDataUrl(video, maxWidth, quality);
      finish(lastChance);
    }, CAPTURE_TIMEOUT_MS);

    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (isCrossOriginRemote) {
      video.crossOrigin = 'anonymous';
    }

    const tryCapture = () => {
      const dataUrl = drawFrameToDataUrl(video, maxWidth, quality);
      finish(dataUrl);
    };

    video.onseeked = () => {
      tryCapture();
    };

    video.onloadeddata = () => {
      if (settled) return;
      if (seekAttempted) {
        tryCapture();
        return;
      }
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 0.25) {
        const target = Math.min(seekSeconds, Math.max(0.1, duration - 0.1));
        if (Math.abs((video.currentTime || 0) - target) > 0.08) {
          seekAttempted = true;
          try {
            video.currentTime = target;
            return;
          } catch {
            // Fall through to immediate first-frame grab
          }
        }
      }
      tryCapture();
    };

    video.onloadedmetadata = () => {
      if (settled || seekAttempted) return;
      const duration = video.duration;
      if (Number.isFinite(duration) && duration > 0.25) {
        const target = Math.min(seekSeconds, Math.max(0.1, duration - 0.1));
        seekAttempted = true;
        try {
          video.currentTime = target;
        } catch {
          seekAttempted = false;
        }
      }
    };

    video.onerror = () => {
      finish(null);
    };

    video.src = src;
    try {
      video.load();
    } catch {
      finish(null);
    }
  });
}

/**
 * Captures a JPEG thumbnail frame from a local video File (never hits CORS).
 */
export async function captureVideoFrameFromFile(
  file: File,
  options?: CaptureFrameOptions
): Promise<string | null> {
  if (typeof URL === 'undefined' || !file) return null;
  let objectUrl = '';
  try {
    objectUrl = URL.createObjectURL(file);
    return await captureFromVideoSource(objectUrl, false, options);
  } catch {
    return null;
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore revoke error
      }
    }
  }
}

/**
 * Captures a JPEG thumbnail frame from a direct video URL once per session,
 * caching successes in memory + localStorage and remembering failures so
 * unreadable/CORS-blocked URLs are never retried repeatedly.
 */
export async function captureVideoFrameFromUrl(
  videoUrl: string,
  options?: CaptureFrameOptions
): Promise<string | null> {
  const key = normalizeCacheKey(videoUrl);
  if (!key) return null;

  // Skip YouTube / Shorts URLs — they already have img.youtube.com thumbnails
  const parsed = parseVideoUrl(key);
  if (parsed.mediaType === 'youtube' || parsed.mediaType === 'shorts') {
    return null;
  }

  ensureStorageLoaded();

  const cached = memoryCache.get(key);
  if (cached) return cached;

  if (failedCache.has(key)) return null;

  const existing = inFlightCaptures.get(key);
  if (existing) return existing;

  const task = (async () => {
    const isRemote = /^https?:\/\//i.test(key);
    const dataUrl = await captureFromVideoSource(key, isRemote, options);
    inFlightCaptures.delete(key);
    if (dataUrl) {
      memoryCache.set(key, dataUrl);
      persistStorage();
      return dataUrl;
    }
    failedCache.add(key);
    return null;
  })();

  inFlightCaptures.set(key, task);
  return task;
}
