import React, { useEffect, useMemo, useState } from 'react';
import { Film } from 'lucide-react';
import type { ReelCoverInput } from '../lib/videoUrl';
import { getVideoThumbnailCandidates, parseVideoUrl } from '../lib/videoUrl';
import {
  captureVideoFrameFromUrl,
  getCachedAutoThumbnail,
  hasAutoThumbnailFailed,
} from '../lib/autoThumbnail';

interface ReelCoverImageProps {
  reel: ReelCoverInput;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  iconClassName?: string;
  onHasCoverChange?: (hasCover: boolean) => void;
}

/**
 * Renders a reel's cover image with automatic fallback order:
 * 1. Explicit posterUrl / thumbnailUrl / YouTube thumb / Cloudinary JPG (so_1 -> so_0) / productImage.
 * 2. Cached runtime-captured <video> frame (localStorage / memory).
 * 3. One-time runtime <video> frame capture (skipped if CORS failed before).
 * 4. Neutral dark frame with a Film icon (never shows a broken image).
 */
export function ReelCoverImage({
  reel,
  alt,
  className = 'w-full h-full object-cover object-center',
  fallbackClassName = 'w-full h-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-400',
  iconClassName = 'w-5 h-5',
  onHasCoverChange,
}: ReelCoverImageProps) {
  const candidates = useMemo(
    () => getVideoThumbnailCandidates(reel),
    [
      reel.posterUrl,
      reel.thumbnailUrl,
      reel.productImage,
      reel.videoUrl,
      reel.embedUrl,
      reel.mediaType,
      reel.isShowcase,
    ]
  );

  const candidatesKey = candidates.join('|');
  const videoUrl = (reel.videoUrl || '').trim();

  const [candidateIdx, setCandidateIdx] = useState(0);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(() =>
    videoUrl ? getCachedAutoThumbnail(videoUrl) : null
  );
  const [captureAttempted, setCaptureAttempted] = useState(false);

  // Reset candidate index and sync cached frame whenever source fields change
  useEffect(() => {
    setCandidateIdx(0);
    setCapturedUrl(videoUrl ? getCachedAutoThumbnail(videoUrl) : null);
    setCaptureAttempted(false);
  }, [candidatesKey, videoUrl]);

  const staticSrc = candidateIdx < candidates.length ? candidates[candidateIdx] : null;
  const activeSrc = staticSrc || capturedUrl || null;

  // Trigger a single runtime frame capture only when no static cover URL worked
  useEffect(() => {
    if (staticSrc || capturedUrl || captureAttempted || !videoUrl) return;
    if (hasAutoThumbnailFailed(videoUrl)) {
      setCaptureAttempted(true);
      return;
    }

    const parsed = parseVideoUrl(videoUrl);
    if (parsed.mediaType === 'youtube' || parsed.mediaType === 'shorts') {
      setCaptureAttempted(true);
      return;
    }

    let cancelled = false;
    setCaptureAttempted(true);
    captureVideoFrameFromUrl(videoUrl, { seekSeconds: 1, maxWidth: 480, quality: 0.72 }).then(
      (dataUrl) => {
        if (cancelled) return;
        if (dataUrl) {
          setCapturedUrl(dataUrl);
        }
      }
    );

    return () => {
      cancelled = true;
    };
  }, [staticSrc, capturedUrl, captureAttempted, videoUrl]);

  useEffect(() => {
    onHasCoverChange?.(Boolean(activeSrc));
  }, [activeSrc, onHasCoverChange]);

  if (!activeSrc) {
    return (
      <div className={fallbackClassName}>
        <div className="w-11 h-11 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center text-zinc-400">
          <Film className={iconClassName} />
        </div>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (staticSrc) {
          setCandidateIdx((prev) => prev + 1);
        } else {
          setCapturedUrl(null);
        }
      }}
      className={className}
    />
  );
}
