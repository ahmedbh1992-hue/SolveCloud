import type { Language } from '../types';

export const CLOUDINARY_CLOUD_NAME =
  import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || 'cp5ha2oq';
export const CLOUDINARY_UPLOAD_PRESET =
  import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || 'solvereels_preset';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_VIDEO_DURATION_SEC = 60; // 60 seconds max
export const DAILY_VIDEO_UPLOAD_LIMIT = 3; // Per-account daily upload cap to protect 25 monthly credits

const DAILY_QUOTA_KEY = 'solvereels_daily_uploads_v1';
const CHUNK_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB chunks (Cloudinary minimum)
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm)$/i;
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm']);

export type UploadErrorReason =
  | 'DURATION_EXCEEDED'
  | 'QUOTA_EXCEEDED'
  | 'FORMAT_INVALID'
  | 'SIZE_EXCEEDED';

export class CloudinaryUploadError extends Error {
  reason?: UploadErrorReason;
  constructor(message: string, reason?: UploadErrorReason) {
    super(message);
    this.name = 'CloudinaryUploadError';
    this.reason = reason;
  }
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  resourceType: 'image' | 'video';
  duration?: number;
  width?: number;
  height?: number;
  bytes?: number;
}

export interface UploadProgressInfo {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  phase: 'uploading' | 'processing';
}

export interface CloudinaryUploadOptions {
  onDetailedProgress?: (info: UploadProgressInfo) => void;
  signal?: AbortSignal;
  lang?: Language;
  userId?: string;
}

function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readQuotaMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(DAILY_QUOTA_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeQuotaMap(map: Record<string, number>): void {
  try {
    localStorage.setItem(DAILY_QUOTA_KEY, JSON.stringify(map));
  } catch {
    // Storage unavailable
  }
}

export function getDailyVideoUploadCount(userId?: string): number {
  const key = `${getTodayKey()}:${userId || 'guest'}`;
  const map = readQuotaMap();
  return Math.max(0, Number(map[key] || 0));
}

export function getRemainingDailyVideoUploads(userId?: string): number {
  return Math.max(0, DAILY_VIDEO_UPLOAD_LIMIT - getDailyVideoUploadCount(userId));
}

export function recordDailyVideoUpload(userId?: string): void {
  const today = getTodayKey();
  const key = `${today}:${userId || 'guest'}`;
  const prev = readQuotaMap();
  const cleaned: Record<string, number> = {};
  for (const [k, v] of Object.entries(prev)) {
    if (k.startsWith(today)) {
      cleaned[k] = v;
    }
  }
  cleaned[key] = (cleaned[key] || 0) + 1;
  writeQuotaMap(cleaned);
}

/**
 * Reads video duration in seconds via a temporary HTML5 <video> element
 * with preload="metadata" so the whole file is never buffered into memory.
 */
export function getVideoDurationSeconds(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      reject(new Error('Browser video metadata API unavailable'));
      return;
    }
    const video = document.createElement('video');
    const objectUrl = URL.createObjectURL(file);
    let settled = false;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(objectUrl);
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Metadata read timeout'));
    }, 10_000);

    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    video.onloadedmetadata = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      const duration = video.duration;
      cleanup();
      if (!Number.isFinite(duration) || duration <= 0) {
        reject(new Error('Invalid video duration'));
        return;
      }
      resolve(duration);
    };

    video.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Could not read video metadata'));
    };

    video.src = objectUrl;
  });
}

function formatCloudinaryError(status: number, rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (status === 401 || lower.includes('unknown api key')) {
    return `Cloudinary رفض الرفع (401 Unknown API key): تأكد من صحة Cloud Name (${CLOUDINARY_CLOUD_NAME}) من لوحة تحكم Cloudinary، ومن أن Preset (${CLOUDINARY_UPLOAD_PRESET}) مضبوط على Unsigned.`;
  }
  if (lower.includes('upload preset not found')) {
    return `الـ Upload Preset (${CLOUDINARY_UPLOAD_PRESET}) غير موجود في حساب Cloudinary (${CLOUDINARY_CLOUD_NAME}). أنشئه من Settings → Upload → Upload presets واضبطه على Unsigned.`;
  }
  if (lower.includes('unsigned')) {
    return `الـ Preset (${CLOUDINARY_UPLOAD_PRESET}) ليس مضبوطاً على Unsigned. غيّر Signing Mode إلى Unsigned في Cloudinary.`;
  }
  return rawMessage || `تعذر الرفع إلى Cloudinary (HTTP ${status})`;
}

/**
 * Returns an optimized Cloudinary video delivery URL so Reels play quickly
 * while minimizing bandwidth credit consumption.
 */
export function optimizeCloudinaryVideoUrl(url: string): string {
  if (!url || !url.includes('res.cloudinary.com') || !url.includes('/video/upload/')) {
    return url;
  }
  if (url.includes('/video/upload/f_auto') || url.includes('/video/upload/q_auto')) {
    return url;
  }
  return url.replace('/video/upload/', '/video/upload/f_auto,q_auto:good,w_720,c_limit/');
}

function makeUploadId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `sr_${crypto.randomUUID().replace(/-/g, '')}`;
    }
  } catch {
    // Fallback below
  }
  return `sr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function parseUploadResponse(
  rawText: string,
  resourceType: 'image' | 'video',
  fileSize: number
): CloudinaryUploadResult {
  const data = JSON.parse(rawText);
  if (!data.secure_url) {
    throw new Error('لم يُرجع Cloudinary رابطاً آمناً للملف.');
  }
  const finalUrl =
    resourceType === 'video' ? optimizeCloudinaryVideoUrl(data.secure_url) : data.secure_url;
  return {
    secureUrl: finalUrl,
    publicId: data.public_id || '',
    resourceType,
    duration: typeof data.duration === 'number' ? data.duration : undefined,
    width: typeof data.width === 'number' ? data.width : undefined,
    height: typeof data.height === 'number' ? data.height : undefined,
    bytes: typeof data.bytes === 'number' ? data.bytes : fileSize,
  };
}

function sendSingleXhr(
  endpoint: string,
  formData: FormData,
  timeoutMs: number,
  extraHeaders: Record<string, string>,
  onLoadedBytes: (loaded: number, total?: number) => void,
  onUploadSent?: () => void,
  signal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
    let bytesFinishedSending = false;
    xhr.open('POST', endpoint, true);
    xhr.timeout = timeoutMs;
    for (const [k, v] of Object.entries(extraHeaders)) {
      xhr.setRequestHeader(k, v);
    }

    const onAbort = () => xhr.abort();
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onLoadedBytes(event.loaded, event.total);
      }
    };

    xhr.upload.onload = () => {
      bytesFinishedSending = true;
      onUploadSent?.();
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.responseText);
      } else {
        let message = '';
        try {
          const errData = JSON.parse(xhr.responseText);
          message = String(errData?.error?.message || '');
        } catch {
          message = '';
        }
        reject(new Error(formatCloudinaryError(xhr.status, message)));
      }
    };

    xhr.onabort = () => {
      cleanup();
      reject(new DOMException('Upload cancelled', 'AbortError'));
    };

    xhr.ontimeout = () => {
      cleanup();
      reject(
        new Error(
          bytesFinishedSending
            ? 'تم إرسال الملف لكن انتهت مهلة معالجة Cloudinary. تحقق من الإنترنت أو تأكد أن solvereels_preset لا يحتوي على تحويلات ثقيلة.'
            : 'انتهت مهلة رفع الملف. جرّب شبكة أسرع أو فيديو أصغر.'
        )
      );
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error('خطأ في الاتصال أثناء الرفع إلى Cloudinary. تحقق من الإنترنت ثم أعد المحاولة.'));
    };

    xhr.send(formData);
  });
}

async function sendWithFetchFallback(
  endpoint: string,
  formData: FormData,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<string> {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      throw new DOMException('Upload cancelled', 'AbortError');
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });
    const text = await resp.text();
    if (!resp.ok) {
      let message = '';
      try {
        const errData = JSON.parse(text);
        message = String(errData?.error?.message || '');
      } catch {
        message = '';
      }
      throw new Error(formatCloudinaryError(resp.status, message));
    }
    return text;
  } catch (err) {
    if (externalSignal?.aborted) {
      throw new DOMException('Upload cancelled', 'AbortError');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'انتهت مهلة معالجة Cloudinary. تحقق من إعدادات solvereels_preset (Unsigned وبدون Eager transformations) أو جرّب رابط الفيديو المباشر.'
      );
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function uploadToCloudinary(
  file: File,
  resourceType: 'image' | 'video',
  onProgress?: (percent: number) => void,
  options?: CloudinaryUploadOptions
): Promise<CloudinaryUploadResult> {
  const lang: Language = options?.lang || 'ar';

  if (resourceType === 'image') {
    const isValidImage =
      file.type.startsWith('image/') || (!file.type && IMAGE_EXT_RE.test(file.name));
    if (!isValidImage) {
      throw new CloudinaryUploadError(
        lang === 'ar'
          ? 'صيغة الصورة غير مدعومة (JPG / PNG / WebP).'
          : 'Unsupported image format (JPG / PNG / WebP).',
        'FORMAT_INVALID'
      );
    }
    if (file.size > MAX_IMAGE_BYTES) {
      throw new CloudinaryUploadError(
        lang === 'ar'
          ? 'حجم الصورة أكبر من الحد المسموح (10 MB).'
          : 'Image exceeds the 10 MB limit.',
        'SIZE_EXCEEDED'
      );
    }
  } else {
    // Strictly allow MP4 / WebM only
    const mime = file.type.toLowerCase();
    const isValidVideo = ALLOWED_VIDEO_MIMES.has(mime) || (!mime && VIDEO_EXT_RE.test(file.name));
    if (!isValidVideo) {
      throw new CloudinaryUploadError(
        lang === 'ar'
          ? 'يُسمح فقط برفع الفيديوهات بصيغة MP4 أو WebM.'
          : 'Only MP4 and WebM video formats are supported.',
        'FORMAT_INVALID'
      );
    }

    // Strict 25 MB size limit to protect Cloudinary monthly credits
    if (file.size > MAX_VIDEO_BYTES) {
      throw new CloudinaryUploadError(
        lang === 'ar'
          ? 'حجم الفيديو يتجاوز الحد الأقصى (25 MB). يرجى تقليص الحجم أو إدخال رابط فيديو خارجي.'
          : 'Video exceeds the 25 MB limit. Compress it or paste an external video URL.',
        'SIZE_EXCEEDED'
      );
    }

    // Check daily account quota before uploading
    if (getRemainingDailyVideoUploads(options?.userId) <= 0) {
      throw new CloudinaryUploadError(
        lang === 'ar'
          ? `بلغت الحد اليومي للرفع المباشر إلى Cloudinary (${DAILY_VIDEO_UPLOAD_LIMIT} فيديوهات يومياً) لحماية الرصيد الشهري. استخدم خيار "إدخال رابط فيديو خارجي" بالأسفل.`
          : `You reached the daily direct upload limit (${DAILY_VIDEO_UPLOAD_LIMIT}/day) to protect the monthly credit balance. Use the external video URL option below.`,
        'QUOTA_EXCEEDED'
      );
    }

    // Read duration via temporary <video> element and enforce <= 60 seconds
    let durationSec = 0;
    try {
      durationSec = await getVideoDurationSeconds(file);
    } catch {
      throw new CloudinaryUploadError(
        lang === 'ar'
          ? 'تعذر التحقق من مدة الفيديو. تأكد أن الملف MP4 أو WebM سليم أو استخدم رابط فيديو خارجي.'
          : 'Could not read video duration. Ensure it is a valid MP4/WebM file or paste an external video URL.',
        'FORMAT_INVALID'
      );
    }
    if (durationSec > MAX_VIDEO_DURATION_SEC) {
      throw new CloudinaryUploadError(
        lang === 'ar'
          ? `مدة الفيديو (${Math.round(durationSec)} ثانية) تتجاوز الحد الأقصى المسموح به للرفع المباشر (60 ثانية). يرجى قصّ الفيديو أو استخدام خيار "إدخال رابط فيديو خارجي" بالأسفل.`
          : `Video duration (${Math.round(durationSec)}s) exceeds the 60-second direct upload limit. Trim it or paste an external video URL below.`,
        'DURATION_EXCEEDED'
      );
    }
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    CLOUDINARY_CLOUD_NAME
  )}/${resourceType}/upload`;

  const startedAt = Date.now();
  const report = (
    totalLoaded: number,
    phase: 'uploading' | 'processing' = 'uploading'
  ) => {
    const clampedLoaded = Math.min(file.size, Math.max(0, totalLoaded));
    const isAllSent = clampedLoaded >= file.size;
    const effectivePhase: 'uploading' | 'processing' =
      phase === 'processing' || isAllSent ? 'processing' : 'uploading';
    const pct =
      effectivePhase === 'processing'
        ? 99
        : Math.min(98, Math.max(1, Math.round((clampedLoaded / file.size) * 100)));
    const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
    const speedBytesPerSec = clampedLoaded / elapsedSec;
    const remainingBytes = Math.max(0, file.size - clampedLoaded);
    const etaSeconds =
      effectivePhase === 'processing'
        ? null
        : speedBytesPerSec > 10_000
        ? Math.ceil(remainingBytes / speedBytesPerSec)
        : null;
    if (onProgress) onProgress(pct);
    if (options?.onDetailedProgress) {
      options.onDetailedProgress({
        percent: pct,
        loadedBytes: clampedLoaded,
        totalBytes: file.size,
        speedBytesPerSec,
        etaSeconds,
        phase: effectivePhase,
      });
    }
  };

  let responseText = '';

  // Chunked upload for videos > 6 MB (Cloudinary requires >= 5 MB chunks)
  if (resourceType === 'video' && file.size > CHUNK_SIZE_BYTES + 1024 * 1024) {
    const uploadId = makeUploadId();
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE_BYTES);

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE_BYTES;
      const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
      const chunk = file.slice(start, end);
      const isLastChunk = i === totalChunks - 1;

      let chunkDone = false;
      let lastErr: unknown;
      for (let attempt = 0; attempt < 3 && !chunkDone; attempt++) {
        const formData = new FormData();
        formData.append('file', chunk, file.name);
        formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
        try {
          responseText = await sendSingleXhr(
            endpoint,
            formData,
            600_000,
            {
              'X-Unique-Upload-Id': uploadId,
              'Content-Range': `bytes ${start}-${end - 1}/${file.size}`,
            },
            (chunkLoaded) => report(start + Math.min(chunk.size, chunkLoaded)),
            isLastChunk ? () => report(file.size, 'processing') : undefined,
            options?.signal
          );
          chunkDone = true;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') throw err;
          lastErr = err;
          if (err instanceof Error && /(401|preset|unsigned)/i.test(err.message)) {
            throw err;
          }
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
      }
      if (!chunkDone) {
        throw lastErr instanceof Error ? lastErr : new Error('تعذر رفع جزء من الفيديو.');
      }
      report(end, isLastChunk ? 'processing' : 'uploading');
    }
  } else {
    // Standard single upload with processing-phase detection + fetch fallback
    const buildFormData = () => {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
      return fd;
    };

    try {
      responseText = await sendSingleXhr(
        endpoint,
        buildFormData(),
        resourceType === 'video' ? 90_000 : 60_000,
        {},
        (loaded) => report(loaded),
        () => report(file.size, 'processing'),
        options?.signal
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      if (err instanceof Error && /(401|preset|unsigned|صيغة|حجم)/i.test(err.message)) {
        throw err;
      }
      report(file.size, 'processing');
      responseText = await sendWithFetchFallback(
        endpoint,
        buildFormData(),
        resourceType === 'video' ? 120_000 : 60_000,
        options?.signal
      );
    }
  }

  if (resourceType === 'video') {
    recordDailyVideoUpload(options?.userId);
  }
  if (onProgress) onProgress(100);
  return parseUploadResponse(responseText, resourceType, file.size);
}
