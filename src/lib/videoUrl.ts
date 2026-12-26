import type { MediaType } from '../types';
import { sanitizeExternalUrl } from './linkVerifier';

export interface ParsedVideoUrl {
  isValid: boolean;
  mediaType: MediaType;
  videoUrl: string;
  embedUrl: string;
  youtubeId?: string;
  thumbnailUrl?: string;
}

const YOUTUBE_ID_RE = /^[a-zA-Z0-9_-]{6,20}$/;

function extractYouTubeInfo(parsed: URL): { id: string; mediaType: 'youtube' | 'shorts' } | null {
  const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  const parts = parsed.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' && parts[0] && YOUTUBE_ID_RE.test(parts[0])) {
    return { id: parts[0], mediaType: 'youtube' };
  }

  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parts[0] === 'shorts' && parts[1] && YOUTUBE_ID_RE.test(parts[1])) {
      return { id: parts[1], mediaType: 'shorts' };
    }
    if (parts[0] === 'watch') {
      const v = parsed.searchParams.get('v');
      if (v && YOUTUBE_ID_RE.test(v)) {
        return { id: v, mediaType: 'youtube' };
      }
    }
    if ((parts[0] === 'embed' || parts[0] === 'live') && parts[1] && YOUTUBE_ID_RE.test(parts[1])) {
      return { id: parts[1], mediaType: 'youtube' };
    }
  }

  return null;
}

/**
 * Parses YouTube (watch, youtu.be, embed, live), YouTube Shorts,
 * and direct MP4/WebM/Cloudinary video URLs.
 */
export function parseVideoUrl(rawUrl: string): ParsedVideoUrl {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) {
    return {
      isValid: false,
      mediaType: 'video',
      videoUrl: '',
      embedUrl: '',
    };
  }

  try {
    const parsed = new URL(safeUrl);
    const yt = extractYouTubeInfo(parsed);
    if (yt) {
      const embedUrl = `https://www.youtube.com/embed/${yt.id}?rel=0&modestbranding=1&playsinline=1&controls=1&loop=1&playlist=${yt.id}`;
      return {
        isValid: true,
        mediaType: yt.mediaType,
        videoUrl: safeUrl,
        embedUrl,
        youtubeId: yt.id,
        thumbnailUrl: `https://i.ytimg.com/vi/${yt.id}/hqdefault.jpg`,
      };
    }
  } catch {
    // Fall through to direct video
  }

  return {
    isValid: true,
    mediaType: 'video',
    videoUrl: safeUrl,
    embedUrl: '',
  };
}

export function buildYouTubeIframeSrc(embedUrl: string, muted: boolean, autoplay: boolean): string {
  try {
    const url = new URL(embedUrl);
    url.searchParams.set('playsinline', '1');
    url.searchParams.set('rel', '0');
    url.searchParams.set('modestbranding', '1');
    url.searchParams.set('autoplay', autoplay ? '1' : '0');
    url.searchParams.set('mute', muted ? '1' : '0');
    url.searchParams.set('enablejsapi', '1');
    if (typeof window !== 'undefined' && window.location?.origin) {
      url.searchParams.set('origin', window.location.origin);
    }
    return url.toString();
  } catch {
    return embedUrl;
  }
}

export function getReelMediaInfo(reel: {
  mediaType?: MediaType;
  videoUrl: string;
  embedUrl?: string;
}): ParsedVideoUrl {
  if (reel.embedUrl && (reel.mediaType === 'youtube' || reel.mediaType === 'shorts')) {
    return {
      isValid: true,
      mediaType: reel.mediaType,
      videoUrl: reel.videoUrl,
      embedUrl: reel.embedUrl,
    };
  }
  return parseVideoUrl(reel.videoUrl);
}

const LEGACY_DEFAULT_HEADPHONES = 'reel_tech_headphones_1797651175739.jpg';

export function isLegacyDefaultReelCover(url?: string): boolean {
  return Boolean(url && url.includes(LEGACY_DEFAULT_HEADPHONES));
}

export function getYouTubeThumbnailFromReel(reel: {
  videoUrl: string;
  embedUrl?: string;
}): string | null {
  const parsed = parseVideoUrl(reel.videoUrl || '');
  if (parsed.youtubeId) {
    return `https://img.youtube.com/vi/${parsed.youtubeId}/hqdefault.jpg`;
  }
  if (reel.embedUrl) {
    const match = reel.embedUrl.match(/\/embed\/([a-zA-Z0-9_-]{6,20})/);
    if (match?.[1]) {
      return `https://img.youtube.com/vi/${match[1]}/hqdefault.jpg`;
    }
  }
  return null;
}

const CLOUDINARY_VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|mkv|avi|ogv|ogg|flv|3gp|ts)(\?.*)?$/i;
const CLOUDINARY_IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|bmp)(\?.*)?$/i;

/**
 * Checks whether a URL looks like a Cloudinary video delivery URL containing `/upload/`.
 */
export function isCloudinaryVideoUrl(url?: string): boolean {
  const clean = (url || '').trim();
  if (!clean || !clean.includes('/upload/')) return false;
  if (clean.includes('/video/upload/')) return true;
  if (clean.includes('cloudinary.com') && !CLOUDINARY_IMAGE_EXT_RE.test(clean)) {
    return CLOUDINARY_VIDEO_EXT_RE.test(clean) || !clean.includes('/image/upload/');
  }
  return false;
}

/**
 * Derives a JPG thumbnail URL from a Cloudinary video URL by inserting a frame offset
 * transform (e.g. `so_1`) and swapping the file extension to `.jpg`.
 * Preserves the version segment (`v123456/...`) and public ID cleanly.
 */
export function getCloudinaryVideoThumbnailUrl(
  videoUrl?: string,
  offsetSeconds = 1
): string | null {
  const clean = (videoUrl || '').trim();
  if (!isCloudinaryVideoUrl(clean)) return null;

  try {
    const parsed = new URL(clean);
    const marker = parsed.pathname.includes('/video/upload/')
      ? '/video/upload/'
      : '/upload/';
    const idx = parsed.pathname.indexOf(marker);
    if (idx === -1) return null;

    const prefix = parsed.pathname.slice(0, idx + marker.length);
    const rest = parsed.pathname.slice(idx + marker.length);
    if (!rest) return null;

    const segments = rest.split('/').filter(Boolean);
    if (segments.length === 0) return null;

    // Strip any existing delivery transforms before the version segment (`v123...`)
    const versionIdx = segments.findIndex((seg) => /^v\d+$/.test(seg));
    const tailSegments =
      versionIdx !== -1
        ? segments.slice(versionIdx)
        : segments.filter((seg, i) => i === segments.length - 1 || !seg.includes(','));

    if (tailSegments.length === 0) return null;

    const lastIdx = tailSegments.length - 1;
    tailSegments[lastIdx] = tailSegments[lastIdx]
      .replace(CLOUDINARY_VIDEO_EXT_RE, '')
      .replace(/\.jpg$/i, '') + '.jpg';

    const safeOffset = Math.max(0, Math.round(offsetSeconds * 10) / 10);
    const transform = `so_${safeOffset},f_jpg,q_auto:good,w_720,c_limit`;
    const newPath = `${prefix}${transform}/${tailSegments.join('/')}`;
    return `${parsed.origin}${newPath}`;
  } catch {
    return null;
  }
}

export interface ReelCoverInput {
  posterUrl?: string;
  thumbnailUrl?: string;
  productImage?: string;
  videoUrl: string;
  embedUrl?: string;
  mediaType?: MediaType;
  isShowcase?: boolean;
}

/**
 * Returns ordered, deduplicated cover image candidates for a reel:
 * 1. Explicit non-default posterUrl (saved cover image).
 * 2. Explicit non-default thumbnailUrl.
 * 3. YouTube / Shorts thumbnail (https://img.youtube.com/vi/<ID>/hqdefault.jpg).
 * 4. Cloudinary auto-derived JPG frame (so_1, then so_0 first frame).
 * 5. Explicit non-default productImage.
 */
export function getVideoThumbnailCandidates(reel: ReelCoverInput): string[] {
  const candidates: string[] = [];
  const push = (url?: string | null) => {
    const clean = (url || '').trim();
    if (!clean) return;
    if (!reel.isShowcase && isLegacyDefaultReelCover(clean)) return;
    if (!candidates.includes(clean)) candidates.push(clean);
  };

  push(reel.posterUrl);
  push(reel.thumbnailUrl);
  push(getYouTubeThumbnailFromReel(reel));
  push(getCloudinaryVideoThumbnailUrl(reel.videoUrl, 1));
  push(getCloudinaryVideoThumbnailUrl(reel.videoUrl, 0));
  push(reel.productImage);

  return candidates;
}

/**
 * Resolves a reel's primary cover image with strict priority:
 * 1. Explicit non-default posterUrl (saved coverImage).
 * 2. Explicit non-default thumbnailUrl.
 * 3. YouTube / Shorts thumbnail (https://img.youtube.com/vi/<ID>/hqdefault.jpg).
 * 4. Cloudinary auto-derived JPG frame (so_1).
 * 5. Explicit non-default productImage.
 * 6. null (triggers runtime video frame capture or neutral fallback).
 */
export function getReelCoverUrl(reel: ReelCoverInput): string | null {
  const list = getVideoThumbnailCandidates(reel);
  return list.length > 0 ? list[0] : null;
}
