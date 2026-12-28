import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReelPost } from '../types';
import { getReelMediaInfo } from '../lib/videoUrl';
import { ReelCoverImage } from './ReelCoverImage';

interface NearbyVideoPreviewProps {
  reel: ReelPost;
  alt: string;
  isActivePreview: boolean;
  onHasCoverChange?: (hasCover: boolean) => void;
  onPlayingChange?: (isPlaying: boolean) => void;
}

/**
 * Lightweight video preview for Nearby cards:
 * - Always renders ReelCoverImage (auto-captures a frame when cover is missing).
 * - Only mounts/plays an active muted looping <video> when `isActivePreview` is true,
 *   ensuring at most one active decoder across the grid to save memory and data.
 * - If no static cover/canvas capture is available for a direct video (e.g. CORS),
 *   falls back to a paused `preload="metadata"` video frame so cards never look blank.
 * - Automatically switches horizontal videos (videoWidth > videoHeight) to object-contain
 *   on a dark gradient background so they are never zoomed or cropped.
 */
export function NearbyVideoPreview({
  reel,
  alt,
  isActivePreview,
  onHasCoverChange,
  onPlayingChange,
}: NearbyVideoPreviewProps) {
  const mediaInfo = useMemo(
    () =>
      getReelMediaInfo({
        mediaType: reel.mediaType,
        videoUrl: reel.videoUrl,
        embedUrl: reel.embedUrl,
      }),
    [reel.mediaType, reel.videoUrl, reel.embedUrl]
  );

  const isDirectVideo = mediaInfo.isValid && mediaInfo.mediaType === 'video' && Boolean(mediaInfo.videoUrl);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [hasCover, setHasCover] = useState(true);
  const [videoFailed, setVideoFailed] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [isHorizontal, setIsHorizontal] = useState(false);
  const [nativeFrameAvailable, setNativeFrameAvailable] = useState(false);

  // Reset per-video state when source URL changes
  useEffect(() => {
    setVideoFailed(false);
    setVideoReady(false);
    setIsHorizontal(false);
    setNativeFrameAvailable(false);
  }, [mediaInfo.videoUrl]);

  // Mount video when either:
  // 1. This card is the single active preview card in the grid, OR
  // 2. Cover image is completely missing/failed and we need a native browser video frame fallback.
  const shouldMountVideo =
    isDirectVideo && !videoFailed && (isActivePreview || !hasCover);

  useEffect(() => {
    if (!shouldMountVideo) {
      setVideoReady(false);
    }
  }, [shouldMountVideo]);

  // Play/pause cleanly based on `isActivePreview`
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !shouldMountVideo) {
      onPlayingChange?.(false);
      return;
    }

    if (isActivePreview) {
      el.muted = true;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            onPlayingChange?.(true);
          })
          .catch(() => {
            // Autoplay might be deferred on low-power devices — frame still displays cleanly
            onPlayingChange?.(false);
          });
      } else {
        onPlayingChange?.(true);
      }
    } else {
      try {
        el.pause();
      } catch {
        // Ignore pause error
      }
      onPlayingChange?.(false);
    }

    return () => {
      try {
        el.pause();
      } catch {
        // Ignore cleanup error
      }
    };
  }, [isActivePreview, shouldMountVideo, onPlayingChange]);

  // Report cover availability upward (native decoded frame also avoids empty placeholder)
  const effectiveHasCover = hasCover || nativeFrameAvailable;
  useEffect(() => {
    onHasCoverChange?.(effectiveHasCover);
  }, [effectiveHasCover, onHasCoverChange]);

  const handleCoverState = (present: boolean) => {
    setHasCover(present);
  };

  const videoSrcWithTime = useMemo(() => {
    if (!isDirectVideo) return '';
    // Keep clean URL when active so looping starts from 0; otherwise add #t=0.5 hint
    // only for metadata fallback so browsers avoid a blank black frame at t=0.
    if (isActivePreview || mediaInfo.videoUrl.includes('#')) {
      return mediaInfo.videoUrl;
    }
    return `${mediaInfo.videoUrl}#t=0.5`;
  }, [isActivePreview, isDirectVideo, mediaInfo.videoUrl]);

  return (
    <div className="relative w-full h-full bg-gradient-to-br from-zinc-900 via-zinc-950 to-black overflow-hidden">
      {/* Underlying cover / auto-captured thumbnail */}
      <ReelCoverImage
        reel={reel}
        alt={alt}
        className={`w-full h-full object-cover transition-transform duration-300 ${
          isActivePreview && !isDirectVideo ? 'scale-[1.04]' : 'group-hover:scale-105'
        }`}
        fallbackClassName="w-full h-full bg-gradient-to-br from-zinc-800/90 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-400"
        iconClassName="w-6 h-6"
        onHasCoverChange={handleCoverState}
      />

      {/* Single active muted preview OR metadata-only fallback frame when cover is missing */}
      {shouldMountVideo && (
        <video
          ref={videoRef}
          src={videoSrcWithTime}
          muted
          loop={isActivePreview}
          playsInline
          autoPlay={isActivePreview}
          preload="metadata"
          aria-hidden="true"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) {
              setIsHorizontal(v.videoWidth > v.videoHeight);
              setNativeFrameAvailable(true);
            }
          }}
          onLoadedData={() => {
            setNativeFrameAvailable(true);
            setVideoReady(true);
          }}
          onCanPlay={() => {
            setNativeFrameAvailable(true);
            setVideoReady(true);
          }}
          onError={() => {
            setVideoFailed(true);
            setVideoReady(false);
            onPlayingChange?.(false);
          }}
          className={`absolute inset-0 w-full h-full transition-opacity duration-300 pointer-events-none ${
            isHorizontal
              ? 'object-contain bg-gradient-to-b from-zinc-900 via-black to-zinc-950'
              : 'object-cover'
          } ${videoReady ? 'opacity-100' : 'opacity-0'}`}
        />
      )}
    </div>
  );
}
