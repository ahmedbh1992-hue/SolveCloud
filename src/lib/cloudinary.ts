export const CLOUDINARY_CLOUD_NAME =
  import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || 'cp5ha2oq';
export const CLOUDINARY_UPLOAD_PRESET =
  import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || 'solvereels_preset';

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
}

export interface CloudinaryUploadOptions {
  onDetailedProgress?: (info: UploadProgressInfo) => void;
  signal?: AbortSignal;
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_VIDEO_BYTES = 100 * 1024 * 1024; // 100 MB
const CHUNK_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB chunks for reliable mobile video uploads
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|heic|heif)$/i;
const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|mkv|3gp)$/i;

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
 * without altering the stored original asset.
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
  onLoadedBytes: (loaded: number) => void,
  signal?: AbortSignal
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Upload cancelled', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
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
        onLoadedBytes(event.loaded);
      }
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
      reject(new Error('انتهت مهلة رفع الملف. جرّب فيديو أصغر أو تحقق من سرعة الإنترنت.'));
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error('خطأ في الاتصال أثناء الرفع إلى Cloudinary. تحقق من الإنترنت ثم أعد المحاولة.'));
    };

    xhr.send(formData);
  });
}

export async function uploadToCloudinary(
  file: File,
  resourceType: 'image' | 'video',
  onProgress?: (percent: number) => void,
  options?: CloudinaryUploadOptions
): Promise<CloudinaryUploadResult> {
  const isValidImage =
    file.type.startsWith('image/') || (!file.type && IMAGE_EXT_RE.test(file.name));
  const isValidVideo =
    file.type.startsWith('video/') || (!file.type && VIDEO_EXT_RE.test(file.name));

  if (resourceType === 'image' && !isValidImage) {
    throw new Error('صيغة الصورة غير مدعومة (JPG / PNG / WebP).');
  }
  if (resourceType === 'video' && !isValidVideo) {
    throw new Error('صيغة الفيديو غير مدعومة (MP4 / WebM / MOV).');
  }

  const maxBytes = resourceType === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > maxBytes) {
    throw new Error(
      resourceType === 'video'
        ? 'حجم الفيديو أكبر من الحد المسموح (100 MB).'
        : 'حجم الصورة أكبر من الحد المسموح (10 MB).'
    );
  }

  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(
    CLOUDINARY_CLOUD_NAME
  )}/${resourceType}/upload`;

  const startedAt = Date.now();
  const report = (totalLoaded: number) => {
    const clampedLoaded = Math.min(file.size, Math.max(0, totalLoaded));
    const pct = Math.min(99, Math.max(1, Math.round((clampedLoaded / file.size) * 100)));
    const elapsedSec = Math.max(0.2, (Date.now() - startedAt) / 1000);
    const speedBytesPerSec = clampedLoaded / elapsedSec;
    const remainingBytes = Math.max(0, file.size - clampedLoaded);
    const etaSeconds =
      speedBytesPerSec > 10_000 ? Math.ceil(remainingBytes / speedBytesPerSec) : null;
    if (onProgress) onProgress(pct);
    if (options?.onDetailedProgress) {
      options.onDetailedProgress({
        percent: pct,
        loadedBytes: clampedLoaded,
        totalBytes: file.size,
        speedBytesPerSec,
        etaSeconds,
      });
    }
  };

  // Use chunked upload for videos larger than 6 MB (Cloudinary requires >= 5 MB chunks)
  if (resourceType === 'video' && file.size > CHUNK_SIZE_BYTES + 1024 * 1024) {
    const uploadId = makeUploadId();
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE_BYTES);
    let lastResponse = '';

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE_BYTES;
      const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
      const chunk = file.slice(start, end);

      let chunkDone = false;
      let lastErr: unknown;
      for (let attempt = 0; attempt < 3 && !chunkDone; attempt++) {
        const formData = new FormData();
        formData.append('file', chunk, file.name);
        formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
        try {
          lastResponse = await sendSingleXhr(
            endpoint,
            formData,
            600_000, // 10 min per chunk for slow mobile/ADSL upload speeds
            {
              'X-Unique-Upload-Id': uploadId,
              'Content-Range': `bytes ${start}-${end - 1}/${file.size}`,
            },
            (chunkLoaded) => report(start + Math.min(chunk.size, chunkLoaded)),
            options?.signal
          );
          chunkDone = true;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') throw err;
          lastErr = err;
          // Do not retry client configuration errors (401/400 preset issues)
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
      report(end);
    }

    if (onProgress) onProgress(100);
    return parseUploadResponse(lastResponse, resourceType, file.size);
  }

  // Standard single upload for images and small videos
  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);

  const responseText = await sendSingleXhr(
    endpoint,
    formData,
    resourceType === 'video' ? 180_000 : 60_000,
    {},
    (loaded) => report(loaded),
    options?.signal
  );

  if (onProgress) onProgress(100);
  return parseUploadResponse(responseText, resourceType, file.size);
}
