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
