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

/**
 * Resolves a reel's cover image with strict priority:
 * 1. Explicit non-default posterUrl (saved coverImage/thumbnail).
 * 2. YouTube / Shorts thumbnail (https://img.youtube.com/vi/<ID>/hqdefault.jpg).
 * 3. Explicit non-default productImage.
 * 4. null (render neutral dark frame with video icon instead of headphones avatar).
 */
export function getReelCoverUrl(reel: {
  posterUrl?: string;
  productImage?: string;
  videoUrl: string;
  embedUrl?: string;
  mediaType?: MediaType;
  isShowcase?: boolean;
}): string | null {
  const poster = (reel.posterUrl || '').trim();
  const productImg = (reel.productImage || '').trim();
  const ytThumb = getYouTubeThumbnailFromReel(reel);

  if (poster && (reel.isShowcase || !isLegacyDefaultReelCover(poster))) {
    return poster;
  }
  if (ytThumb) {
    return ytThumb;
  }
  if (productImg && (reel.isShowcase || !isLegacyDefaultReelCover(productImg))) {
    return productImg;
  }
  return null;
}
