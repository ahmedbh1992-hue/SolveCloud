import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Heart,
  MessageCircle,
  Bookmark,
  Flag,
  Volume2,
  VolumeX,
  Plus,
  Check,
  ShieldCheck,
  Play,
  AlertCircle,
  Globe,
  BadgeCheck,
  User,
  ExternalLink,
} from 'lucide-react';
import { StickerArrow } from './StickerArrow';
import { doc, getDoc } from 'firebase/firestore';
import type { Language, PriceVoteOption, ReelPost, UserProfile } from '../types';
import { db } from '../lib/firebase';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import {
  getDomainName,
  resolveOfferSourcePlatform,
  resolveReelProductName,
  sanitizeExternalUrl,
} from '../lib/linkVerifier';
import { formatPriceDisplay, hasPositiveNumericPrice } from '../lib/price';
import { formatDealCode } from '../lib/dealCode';
import {
  getReelClickLimit,
  hasReachedClickLimit,
  isBannerActive,
  isReelOwner,
  isReelPaused,
} from '../lib/reelStatus';
import {
  buildYouTubeIframeSrc,
  getReelCoverUrl,
  getReelMediaInfo,
  isLegacyDefaultReelCover,
} from '../lib/videoUrl';
import { getCachedAutoThumbnail } from '../lib/autoThumbnail';

interface ReelsFeedProps {
  reels: ReelPost[];
  user: UserProfile | null;
  lang: Language;
  focusedReelId: string | null;
  onClearFocusedReel: () => void;
  onToggleLike: (reel: ReelPost) => void;
  onToggleSave: (reel: ReelPost) => void;
  onToggleFollow: (creatorId: string) => void;
  onOpenComments: (reel: ReelPost) => void;
  onOpenReport: (reel: ReelPost) => void;
  onVisitOffer: (reel: ReelPost, openInNewTab?: boolean, recordClick?: boolean) => void;
  onOpenProduct: (reel: ReelPost) => void;
  onCopyPromo: (code: string) => void;
  onOpenCreatorProfile: (username: string) => void;
  onRecordView: (reel: ReelPost) => void;
  onVideoSwipe?: (reelId: string, reelIndex: number, feedSource?: 'reels' | 'nearby') => void;
  feedSource?: 'reels' | 'nearby';
  onResetCountryFilter: () => void;
  onContactAdminActivation?: (reel: ReelPost) => void;
  userPriceVotes?: Record<string, PriceVoteOption>;
  onPriceVote?: (reel: ReelPost, vote: PriceVoteOption) => void;
  canManageAll?: boolean;
}

export function ReelsFeed({
  reels,
  user,
  lang,
  focusedReelId,
  onClearFocusedReel,
  onToggleLike,
  onToggleSave,
  onToggleFollow,
  onOpenComments,
  onOpenReport,
  onOpenProduct,
  onOpenCreatorProfile,
  onRecordView,
  onVideoSwipe,
  feedSource = 'reels',
  onResetCountryFilter,
  onContactAdminActivation,
  userPriceVotes = {},
  onPriceVote,
  canManageAll = false,
}: ReelsFeedProps) {
  const t = getTranslations(lang);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const iframeRefs = useRef<Record<string, HTMLIFrameElement | null>>({});
  const ytInitialMuteRef = useRef<Record<string, boolean>>({});
  const ytUnstartedTimerRef = useRef<number | null>(null);
  const viewedIdsRef = useRef<Set<string>>(new Set());
  const prevActiveReelIdRef = useRef<string | null>(null);
  const skipNextSwipeCountRef = useRef(false);

  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedMap, setPausedMap] = useState<Record<string, boolean>>({});
  const [autoplayFailedMap, setAutoplayFailedMap] = useState<Record<string, boolean>>({});
  const [videoErrorMap, setVideoErrorMap] = useState<Record<string, boolean>>({});
  const [landscapeVideoMap, setLandscapeVideoMap] = useState<Record<string, boolean>>({});
  const [heartPopId, setHeartPopId] = useState<string | null>(null);
  const [failedFavicons, setFailedFavicons] = useState<Record<string, boolean>>({});
  const [authorAvatars, setAuthorAvatars] = useState<Record<string, string>>({});
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});
  const fetchedAuthorIdsRef = useRef<Set<string>>(new Set());
  const [voteBannerVisible, setVoteBannerVisible] = useState(false);
  const voteTimerRef = useRef<number | null>(null);
  const [tabHidden, setTabHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden
  );
  const lastTapRef = useRef<Record<string, number>>({});

  const sendYouTubeCommand = useCallback((reelId: string, func: string, args: unknown[] = []) => {
    const iframe = iframeRefs.current[reelId];
    if (!iframe?.contentWindow) return;
    try {
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func, args }),
        '*'
      );
    } catch {
      // Ignore cross-origin messaging errors
    }
  }, []);

  const playVideoWithFallback = useCallback(async (reelId: string, el: HTMLVideoElement) => {
    try {
      await el.play();
      setAutoplayFailedMap((prev) => (prev[reelId] ? { ...prev, [reelId]: false } : prev));
    } catch (err) {
      const errName = (err as { name?: string } | null)?.name;
      // Retry muted if the browser blocked unmuted autoplay
      if (!el.muted) {
        el.muted = true;
        setMuted(true);
        try {
          await el.play();
          setAutoplayFailedMap((prev) => (prev[reelId] ? { ...prev, [reelId]: false } : prev));
          return;
        } catch {
          // Fall through to show direct play button
        }
      }
      if (errName !== 'AbortError') {
        setAutoplayFailedMap((prev) => (prev[reelId] ? prev : { ...prev, [reelId]: true }));
      }
    }
  }, []);

  // Fetch latest creator photoURL from Firestore users/{uid} (never using video thumbnails)
  useEffect(() => {
    const missingIds = Array.from(
      new Set(
        reels
          .filter((r) => !r.isShowcase && r.authorId && (!user || r.authorId !== user.uid))
          .map((r) => r.authorId)
      )
    ).filter((uid) => !fetchedAuthorIdsRef.current.has(uid));

    if (missingIds.length === 0) return;

    missingIds.forEach((uid) => fetchedAuthorIdsRef.current.add(uid));

    let cancelled = false;
    Promise.all(
      missingIds.map(async (uid) => {
        try {
          const snap = await getDoc(doc(db, 'users', uid));
          if (!snap.exists()) return null;
          const data = snap.data() as { photoURL?: unknown };
          return {
            uid,
            photoURL: typeof data.photoURL === 'string' ? data.photoURL.trim() : '',
          };
        } catch {
          return null;
        }
      })
    ).then((results) => {
      if (cancelled) return;
      const updates: Record<string, string> = {};
      results.forEach((item) => {
        if (item) updates[item.uid] = item.photoURL;
      });
      if (Object.keys(updates).length > 0) {
        setAuthorAvatars((prev) => ({ ...prev, ...updates }));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [reels, user]);

  const activeReel = reels[activeIndex];
  const activeReelId = activeReel?.id || null;
  const activeReelHasPrice = hasPositiveNumericPrice(activeReel);

  // Show temporary price voting bar for 4 seconds only when switching to a new active reel with price > 0
  useEffect(() => {
    if (voteTimerRef.current !== null) {
      window.clearTimeout(voteTimerRef.current);
      voteTimerRef.current = null;
    }
    if (!activeReelId || !activeReelHasPrice) {
      setVoteBannerVisible(false);
      return;
    }
    setVoteBannerVisible(true);
    voteTimerRef.current = window.setTimeout(() => {
      setVoteBannerVisible(false);
      voteTimerRef.current = null;
    }, 4000);
    return () => {
      if (voteTimerRef.current !== null) {
        window.clearTimeout(voteTimerRef.current);
        voteTimerRef.current = null;
      }
    };
  }, [activeReelId, activeReelHasPrice]);

  // Report unique viewed/scrolled reels (including initial reel #1; deduplicated in sessionStorage)
  useEffect(() => {
    if (!activeReelId) return;
    if (skipNextSwipeCountRef.current) {
      skipNextSwipeCountRef.current = false;
      prevActiveReelIdRef.current = activeReelId;
      return;
    }
    if (prevActiveReelIdRef.current !== activeReelId) {
      prevActiveReelIdRef.current = activeReelId;
      onVideoSwipe?.(activeReelId, activeIndex, feedSource);
    }
  }, [activeReelId, activeIndex, feedSource, onVideoSwipe]);

  // Jump immediately to focused reel (from search by code, deep link ?deal=ID/?code=105, or profile)
  useEffect(() => {
    if (!focusedReelId || !containerRef.current) return;
    const idx = reels.findIndex((r) => r.id === focusedReelId);
    if (idx >= 0) {
      const targetReel = reels[idx];
      const container = containerRef.current;
      const target = container.children[idx] as HTMLElement | undefined;

      // Clear manual pause & previous failure states so playback begins immediately
      setPausedMap((prev) => (prev[focusedReelId] ? { ...prev, [focusedReelId]: false } : prev));
      setAutoplayFailedMap((prev) =>
        prev[focusedReelId] ? { ...prev, [focusedReelId]: false } : prev
      );
      setVideoErrorMap((prev) => (prev[focusedReelId] ? { ...prev, [focusedReelId]: false } : prev));
      // Start YouTube embeds muted on jump so browsers permit immediate autoplay
      ytInitialMuteRef.current[focusedReelId] = true;

      if (target) {
        container.scrollTop = target.offsetTop;
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
      skipNextSwipeCountRef.current = true;
      prevActiveReelIdRef.current = focusedReelId;
      setActiveIndex(idx);

      if (targetReel && !viewedIdsRef.current.has(targetReel.id)) {
        viewedIdsRef.current.add(targetReel.id);
        onRecordView(targetReel);
      }

      const videoEl = videoRefs.current[focusedReelId];
      if (videoEl) {
        playVideoWithFallback(focusedReelId, videoEl);
      }

      onClearFocusedReel();
    }
  }, [focusedReelId, reels, onClearFocusedReel, onRecordView, playVideoWithFallback]);

  // Track visible active reel with IntersectionObserver
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
            const idxAttr = entry.target.getAttribute('data-index');
            const idx = idxAttr ? Number(idxAttr) : 0;
            setActiveIndex(idx);
            const reel = reels[idx];
            if (reel && !viewedIdsRef.current.has(reel.id)) {
              viewedIdsRef.current.add(reel.id);
              onRecordView(reel);
            }
          }
        });
      },
      { root: container, threshold: [0.65] }
    );

    Array.from(container.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [reels, onRecordView]);

  // Sync play/pause across active HTML5 video and pause when tab is hidden
  useEffect(() => {
    const syncPlayback = () => {
      const hidden = typeof document !== 'undefined' && document.hidden;
      setTabHidden(hidden);
      reels.forEach((reel, idx) => {
        const el = videoRefs.current[reel.id];
        if (!el) return;
        if (!hidden && idx === activeIndex && !pausedMap[reel.id]) {
          playVideoWithFallback(reel.id, el);
        } else {
          el.pause();
        }
      });
    };
    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => document.removeEventListener('visibilitychange', syncPlayback);
  }, [activeIndex, pausedMap, reels, playVideoWithFallback]);

  // Keep YouTube iframe mute state synced via postMessage without reloading the iframe
  useEffect(() => {
    if (!activeReelId) return;
    if (!iframeRefs.current[activeReelId]) return;
    sendYouTubeCommand(activeReelId, muted ? 'mute' : 'unMute');
  }, [muted, activeReelId, sendYouTubeCommand]);

  // Listen to YouTube player state/errors to surface a clear direct Play button if autoplay is blocked
  useEffect(() => {
    if (!activeReelId) return;

    const clearUnstartedTimer = () => {
      if (ytUnstartedTimerRef.current !== null) {
        window.clearTimeout(ytUnstartedTimerRef.current);
        ytUnstartedTimerRef.current = null;
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (
        typeof event.origin === 'string' &&
        !event.origin.includes('youtube.com') &&
        !event.origin.includes('youtube-nocookie.com')
      ) {
        return;
      }
      let payload: Record<string, unknown> | null = null;
      if (typeof event.data === 'string') {
        try {
          payload = JSON.parse(event.data) as Record<string, unknown>;
        } catch {
          return;
        }
      } else if (event.data && typeof event.data === 'object') {
        payload = event.data as Record<string, unknown>;
      }
      if (!payload) return;

      const iframe = iframeRefs.current[activeReelId];
      if (!iframe || (event.source && event.source !== iframe.contentWindow)) return;

      if (payload.event === 'onError') {
        clearUnstartedTimer();
        setVideoErrorMap((prev) => ({ ...prev, [activeReelId]: true }));
        setAutoplayFailedMap((prev) => ({ ...prev, [activeReelId]: true }));
        return;
      }

      if (payload.event === 'onReady') {
        sendYouTubeCommand(activeReelId, muted ? 'mute' : 'unMute');
        sendYouTubeCommand(activeReelId, 'playVideo');
        return;
      }

      const info = payload.info as { playerState?: number } | undefined;
      if (info && typeof info.playerState === 'number') {
        const state = info.playerState;
        // 1 = playing, 3 = buffering
        if (state === 1 || state === 3) {
          clearUnstartedTimer();
          setAutoplayFailedMap((prev) =>
            prev[activeReelId] ? { ...prev, [activeReelId]: false } : prev
          );
          setVideoErrorMap((prev) =>
            prev[activeReelId] ? { ...prev, [activeReelId]: false } : prev
          );
        } else if (state === 5) {
          // 5 = cued (autoplay prevented)
          clearUnstartedTimer();
          setAutoplayFailedMap((prev) =>
            prev[activeReelId] ? prev : { ...prev, [activeReelId]: true }
          );
        } else if (state === -1) {
          // -1 = unstarted: wait briefly before showing direct play button
          clearUnstartedTimer();
          ytUnstartedTimerRef.current = window.setTimeout(() => {
            setAutoplayFailedMap((prev) =>
              prev[activeReelId] ? prev : { ...prev, [activeReelId]: true }
            );
            ytUnstartedTimerRef.current = null;
          }, 1600);
        }
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      clearUnstartedTimer();
      window.removeEventListener('message', onMessage);
    };
  }, [activeReelId, muted, sendYouTubeCommand]);

  if (reels.length === 0) {
    return (
      <div className="h-[100dvh] flex flex-col items-center justify-center p-6 text-center bg-[#09090b]">
        <p className="text-base text-zinc-300 mb-4">{t.noReelsMatch}</p>
        <button
          type="button"
          onClick={onResetCountryFilter}
          className="min-h-[44px] px-5 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-sm font-medium shadow-lg shadow-rose-500/20 transition-all"
        >
          {t.resetFilters}
        </button>
      </div>
    );
  }

  const handleSurfaceTap = (reel: ReelPost) => {
    const now = Date.now();
    const last = lastTapRef.current[reel.id] || 0;
    lastTapRef.current[reel.id] = now;

    if (now - last < 260) {
      // Double-tap likes the reel
      const alreadyLiked = user && reel.likedBy?.includes(user.uid);
      if (!alreadyLiked) {
        onToggleLike(reel);
      }
      setHeartPopId(reel.id);
      setTimeout(() => setHeartPopId((cur) => (cur === reel.id ? null : cur)), 650);
      return;
    }

    if (reel.videoUrl) {
      const nextPaused = !pausedMap[reel.id];
      setPausedMap((prev) => ({ ...prev, [reel.id]: nextPaused }));
      if (!nextPaused) {
        const el = videoRefs.current[reel.id];
        if (el) playVideoWithFallback(reel.id, el);
      }
    }
  };

  const handleDirectPlay = (reel: ReelPost, isYouTube: boolean) => {
    setPausedMap((prev) => ({ ...prev, [reel.id]: false }));
    setAutoplayFailedMap((prev) => ({ ...prev, [reel.id]: false }));

    if (isYouTube) {
      sendYouTubeCommand(reel.id, muted ? 'mute' : 'unMute');
      sendYouTubeCommand(reel.id, 'playVideo');
      return;
    }

    const el = videoRefs.current[reel.id];
    if (!el) return;
    if (videoErrorMap[reel.id]) {
      setVideoErrorMap((prev) => ({ ...prev, [reel.id]: false }));
      el.load();
    }
    playVideoWithFallback(reel.id, el);
  };

  return (
    <div
      ref={containerRef}
      className="h-[100dvh] overflow-y-scroll reel-snap-container no-scrollbar bg-[#09090b]"
    >
      {reels.map((reel, index) => {
        const isActive = index === activeIndex;
        const isPaused = !!pausedMap[reel.id];
        const isLiked = !!(user && reel.likedBy?.includes(user.uid));
        const isSaved = !!(user && user.savedReelIds?.includes(reel.id));
        const isFollowing = !!(user && user.followingIds?.includes(reel.authorId));
        const isOwner = isReelOwner(reel, user);
        const totalRemainingClicks = Math.max(0, Number(reel.clicks ?? 0) || 0);
        const reelPaused = isReelPaused(reel);
        const safeOfferUrl = sanitizeExternalUrl(reel.productUrl || '');
        const offerHostname = safeOfferUrl ? getDomainName(safeOfferUrl) : null;
        const offerSource = resolveOfferSourcePlatform(reel);
        const platformName = offerSource.label;
        const isAmazonSource = offerSource.isAmazon;
        const faviconUrl =
          offerHostname && !failedFavicons[offerHostname]
            ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(offerHostname)}&sz=64`
            : null;
        const hasExplicitPrice = hasPositiveNumericPrice(reel);
        const priceDisplay = formatPriceDisplay(reel);
        const hasOffer = Boolean(safeOfferUrl || reel.productTitle || priceDisplay);
        const showPromoCard = hasOffer && !reelPaused;
        const showVoteBanner = isActive && showPromoCard && hasExplicitPrice && Boolean(onPriceVote);
        const currentUserVote = userPriceVotes[reel.id] || null;
        const mediaInfo = getReelMediaInfo(reel);
        const isYouTubeEmbed =
          (mediaInfo.mediaType === 'youtube' || mediaInfo.mediaType === 'shorts') &&
          Boolean(mediaInfo.embedUrl);
        const fallbackPoster =
          getReelCoverUrl(reel) || getCachedAutoThumbnail(reel.videoUrl) || '';
        const isLandscape = Boolean(landscapeVideoMap[reel.id]);

        const safeVideoUrl = sanitizeExternalUrl(reel.videoUrl || '');
        const initialYtMute = Object.prototype.hasOwnProperty.call(ytInitialMuteRef.current, reel.id)
          ? ytInitialMuteRef.current[reel.id]
          : true;
        if (isActive && !Object.prototype.hasOwnProperty.call(ytInitialMuteRef.current, reel.id)) {
          ytInitialMuteRef.current[reel.id] = initialYtMute;
        }
        const autoplayFailed = Boolean(autoplayFailedMap[reel.id]);
        const hasVideoError = Boolean(videoErrorMap[reel.id]);

        return (
          <section
            key={reel.id}
            data-index={index}
            className="reel-snap-item relative h-[100dvh] w-full flex items-center justify-center overflow-hidden bg-[#09090b]"
          >
            {/* Ambient blurred background for desktop widescreen theater */}
            <div
              aria-hidden="true"
              className="hidden lg:block absolute inset-0 overflow-hidden pointer-events-none"
            >
              {fallbackPoster && (
                <img
                  src={fallbackPoster}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover scale-110 blur-3xl opacity-25"
                />
              )}
              <div className="absolute inset-0 bg-[#09090b]/70" />
            </div>

            {/* 9:16 Vertical Stage */}
            <div className="relative w-full h-full lg:h-[calc(100dvh-2rem)] lg:w-auto lg:aspect-[9/16] lg:max-w-[520px] lg:rounded-3xl lg:overflow-hidden lg:border lg:border-white/10 lg:shadow-2xl bg-black">
              {/* Video, YouTube/Shorts iframe, or Poster Stage */}
              {isYouTubeEmbed ? (
                <div className="absolute inset-0 bg-black">
                  {isActive && !tabHidden ? (
                    <iframe
                      ref={(el) => {
                        iframeRefs.current[reel.id] = el;
                      }}
                      src={buildYouTubeIframeSrc(mediaInfo.embedUrl, initialYtMute, true)}
                      title={reel.productTitle || reel.caption || 'Video'}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      onLoad={(e) => {
                        const win = e.currentTarget.contentWindow;
                        if (!win) return;
                        try {
                          win.postMessage(
                            JSON.stringify({ event: 'listening', id: reel.id }),
                            '*'
                          );
                          win.postMessage(
                            JSON.stringify({
                              event: 'command',
                              func: initialYtMute ? 'mute' : 'unMute',
                              args: [],
                            }),
                            '*'
                          );
                          win.postMessage(
                            JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
                            '*'
                          );
                        } catch {
                          // Ignore cross-origin errors
                        }
                      }}
                      onError={() => {
                        setVideoErrorMap((prev) => ({ ...prev, [reel.id]: true }));
                        setAutoplayFailedMap((prev) => ({ ...prev, [reel.id]: true }));
                      }}
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <div
                      className={`relative w-full h-full ${
                        isLandscape
                          ? 'bg-gradient-to-b from-zinc-950 via-[#09090b] to-zinc-950'
                          : ''
                      }`}
                    >
                      {fallbackPoster && isLandscape && (
                        <img
                          src={fallbackPoster}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-30 pointer-events-none"
                        />
                      )}
                      {fallbackPoster && (
                        <img
                          src={fallbackPoster}
                          alt={reel.productTitle || reel.caption}
                          referrerPolicy="no-referrer"
                          onLoad={(e) => {
                            const img = e.currentTarget;
                            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                              const nextLandscape = img.naturalWidth > img.naturalHeight;
                              setLandscapeVideoMap((prev) =>
                                prev[reel.id] === nextLandscape
                                  ? prev
                                  : { ...prev, [reel.id]: nextLandscape }
                              );
                            }
                          }}
                          className={`relative w-full h-full ${
                            isLandscape ? 'object-contain' : 'object-cover'
                          }`}
                        />
                      )}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center text-white">
                          <Play className="w-7 h-7 fill-white ms-0.5" />
                        </div>
                      </div>
                    </div>
                  )}
                  {/* Bottom-only scrim keeps top of video clear after load */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent pointer-events-none" />

                  {/* Direct Play fallback when YouTube autoplay is blocked or fails */}
                  {isActive && (autoplayFailed || hasVideoError) && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 pointer-events-none">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDirectPlay(reel, true);
                        }}
                        className="pointer-events-auto inline-flex items-center gap-2.5 h-12 px-6 rounded-full bg-rose-500 hover:bg-rose-400 active:scale-95 text-white text-sm font-bold shadow-2xl shadow-black/60 border border-white/20 transition-all"
                      >
                        <Play className="w-5 h-5 fill-white" />
                        <span>{lang === 'ar' ? 'تشغيل الفيديو' : 'Play video'}</span>
                      </button>
                      {hasVideoError && safeVideoUrl && (
                        <a
                          href={safeVideoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="pointer-events-auto inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-black/75 hover:bg-black/90 text-zinc-100 text-xs font-medium border border-white/15 backdrop-blur-md transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'فتح رابط الفيديو' : 'Open video link'}</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  onClick={() => handleSurfaceTap(reel)}
                  className={`absolute inset-0 cursor-pointer select-none ${
                    isLandscape
                      ? 'bg-gradient-to-b from-zinc-950 via-[#09090b] to-zinc-950'
                      : ''
                  }`}
                >
                  {isLandscape && fallbackPoster && (
                    <img
                      src={fallbackPoster}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-30 pointer-events-none"
                    />
                  )}
                  {reel.videoUrl ? (
                    <video
                      ref={(el) => {
                        videoRefs.current[reel.id] = el;
                      }}
                      src={reel.videoUrl}
                      poster={fallbackPoster}
                      autoPlay={isActive && !isPaused && !tabHidden}
                      loop
                      playsInline
                      muted={muted}
                      preload={isActive ? 'auto' : 'metadata'}
                      onLoadedMetadata={(e) => {
                        const v = e.currentTarget;
                        if (v.videoWidth > 0 && v.videoHeight > 0) {
                          const nextLandscape = v.videoWidth > v.videoHeight;
                          setLandscapeVideoMap((prev) =>
                            prev[reel.id] === nextLandscape
                              ? prev
                              : { ...prev, [reel.id]: nextLandscape }
                          );
                        }
                      }}
                      onCanPlay={(e) => {
                        if (isActive && !tabHidden && !pausedMap[reel.id]) {
                          playVideoWithFallback(reel.id, e.currentTarget);
                        }
                      }}
                      onPlaying={() => {
                        setAutoplayFailedMap((prev) =>
                          prev[reel.id] ? { ...prev, [reel.id]: false } : prev
                        );
                        setVideoErrorMap((prev) =>
                          prev[reel.id] ? { ...prev, [reel.id]: false } : prev
                        );
                      }}
                      onError={() => {
                        setVideoErrorMap((prev) => ({ ...prev, [reel.id]: true }));
                        setAutoplayFailedMap((prev) => ({ ...prev, [reel.id]: true }));
                      }}
                      className={`relative w-full h-full ${
                        isLandscape ? 'object-contain' : 'object-cover'
                      }`}
                    />
                  ) : (
                    <img
                      src={fallbackPoster}
                      alt={reel.productTitle || reel.caption}
                      referrerPolicy="no-referrer"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                          const nextLandscape = img.naturalWidth > img.naturalHeight;
                          setLandscapeVideoMap((prev) =>
                            prev[reel.id] === nextLandscape
                              ? prev
                              : { ...prev, [reel.id]: nextLandscape }
                          );
                        }
                      }}
                      className={`relative w-full h-full ${
                        isLandscape ? 'object-contain' : 'object-cover'
                      }`}
                    />
                  )}

                  {/* Bottom-only scrim keeps top of video clear after load */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent pointer-events-none" />

                  {isActive && reel.videoUrl && (autoplayFailed || hasVideoError) ? (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 pointer-events-none">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDirectPlay(reel, false);
                        }}
                        className="pointer-events-auto inline-flex items-center gap-2.5 h-12 px-6 rounded-full bg-rose-500 hover:bg-rose-400 active:scale-95 text-white text-sm font-bold shadow-2xl shadow-black/60 border border-white/20 transition-all"
                      >
                        <Play className="w-5 h-5 fill-white" />
                        <span>{lang === 'ar' ? 'تشغيل الفيديو' : 'Play video'}</span>
                      </button>
                      {hasVideoError && safeVideoUrl && (
                        <a
                          href={safeVideoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="pointer-events-auto inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-black/75 hover:bg-black/90 text-zinc-100 text-xs font-medium border border-white/15 backdrop-blur-md transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'فتح رابط الفيديو' : 'Open video link'}</span>
                        </a>
                      )}
                    </div>
                  ) : isPaused && reel.videoUrl ? (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDirectPlay(reel, false);
                        }}
                        aria-label={lang === 'ar' ? 'تشغيل الفيديو' : 'Play video'}
                        className="pointer-events-auto w-16 h-16 rounded-full bg-black/60 hover:bg-black/75 backdrop-blur-sm flex items-center justify-center text-white border border-white/15 transition-colors"
                      >
                        <Play className="w-7 h-7 fill-white ms-0.5" />
                      </button>
                    </div>
                  ) : null}

                  {heartPopId === reel.id && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <Heart className="w-24 h-24 text-rose-500 fill-rose-500 animate-heart-pop drop-shadow-2xl" />
                    </div>
                  )}
                </div>
              )}

              {/* Side Action Rail */}
              <div className="absolute end-3 bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+72px)] lg:bottom-[78px] z-20 flex flex-col items-center gap-4">
                {/* Creator Avatar + Follow */}
                <div className="relative mb-1">
                  {(() => {
                    const hasFetchedProfile = Object.prototype.hasOwnProperty.call(
                      authorAvatars,
                      reel.authorId
                    );
                    const rawAvatar =
                      user && reel.authorId === user.uid
                        ? (user.photoURL || '').trim()
                        : hasFetchedProfile
                        ? authorAvatars[reel.authorId]
                        : (reel.authorAvatar || '').trim();
                    const avatarSrc =
                      rawAvatar &&
                      !failedAvatars[rawAvatar] &&
                      (reel.isShowcase || !isLegacyDefaultReelCover(rawAvatar))
                        ? rawAvatar
                        : '';
                    const displayLabel = (reel.authorName || reel.authorUsername || '').trim();
                    const initialChar = displayLabel ? Array.from(displayLabel)[0].toUpperCase() : '';

                    return (
                      <button
                        type="button"
                        onClick={() => onOpenCreatorProfile(reel.authorUsername)}
                        aria-label={reel.authorName || reel.authorUsername}
                        className="w-11 h-11 rounded-full overflow-hidden border-2 border-white shadow-lg flex items-center justify-center bg-gradient-to-br from-zinc-700 to-zinc-900"
                      >
                        {avatarSrc ? (
                          <img
                            src={avatarSrc}
                            alt={reel.authorName || reel.authorUsername}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setFailedAvatars((prev) =>
                                prev[avatarSrc] ? prev : { ...prev, [avatarSrc]: true }
                              )
                            }
                            className="w-full h-full object-cover"
                          />
                        ) : initialChar ? (
                          <span className="text-sm font-bold text-white leading-none select-none">
                            {initialChar}
                          </span>
                        ) : (
                          <User className="w-5 h-5 text-zinc-200" />
                        )}
                      </button>
                    );
                  })()}
                  {!isOwner && (
                    <button
                      type="button"
                      onClick={() => onToggleFollow(reel.authorId)}
                      aria-label={isFollowing ? t.following : t.follow}
                      className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full flex items-center justify-center border border-[#09090b] transition-colors ${
                        isFollowing ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'
                      }`}
                    >
                      {isFollowing ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                    </button>
                  )}
                </div>

                {/* Like */}
                <button
                  type="button"
                  onClick={() => onToggleLike(reel)}
                  aria-label={t.like}
                  className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center group"
                >
                  <Heart
                    className={`w-7 h-7 transition-transform group-active:scale-90 drop-shadow ${
                      isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'
                    }`}
                  />
                  <span className="text-[11px] font-medium text-white tabular-nums font-mono drop-shadow">
                    {formatCompactNumber(reel.likesCount)}
                  </span>
                </button>

                {/* Comments */}
                <button
                  type="button"
                  onClick={() => onOpenComments(reel)}
                  aria-label={t.comments}
                  className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center group"
                >
                  <MessageCircle className="w-7 h-7 text-white group-active:scale-90 transition-transform drop-shadow" />
                  <span className="text-[11px] font-medium text-white tabular-nums font-mono drop-shadow">
                    {formatCompactNumber(reel.commentsCount)}
                  </span>
                </button>

                {/* Save */}
                <button
                  type="button"
                  onClick={() => onToggleSave(reel)}
                  aria-label={isSaved ? t.saved : t.save}
                  className="flex flex-col items-center gap-1 min-w-[44px] min-h-[44px] justify-center group"
                >
                  <Bookmark
                    className={`w-7 h-7 transition-transform group-active:scale-90 drop-shadow ${
                      isSaved ? 'text-rose-500 fill-rose-500' : 'text-white'
                    }`}
                  />
                  <span className="text-[11px] font-medium text-white tabular-nums font-mono drop-shadow">
                    {formatCompactNumber(reel.savesCount)}
                  </span>
                </button>

                {/* Report */}
                <button
                  type="button"
                  onClick={() => onOpenReport(reel)}
                  aria-label={t.report}
                  title={t.report}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-black/40 hover:bg-black/60 text-white/90 transition-colors"
                >
                  <Flag className="w-4 h-4" />
                </button>

                {/* Mute / Unmute */}
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? t.unmute : t.mute}
                  title={muted ? t.unmute : t.mute}
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full bg-black/40 hover:bg-black/60 text-white/90 transition-colors"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </div>

              {/* Lower Metadata (sits cleanly above the widened promo banner and clears the side action rail) */}
              <div
                className={`absolute start-3 end-[72px] z-20 flex flex-col gap-2 ${
                  showPromoCard
                    ? 'bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+92px)] lg:bottom-[98px]'
                    : reelPaused && (isOwner || canManageAll)
                    ? 'bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+58px)] lg:bottom-[64px]'
                    : 'bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+8px)] lg:bottom-4'
                }`}
              >
                {/* Temporary Translucent Price Voting Banner (4s auto fade-out, price > 0 only) */}
                {showVoteBanner && (
                  <div
                    role="group"
                    dir={lang === 'ar' ? 'rtl' : 'ltr'}
                    aria-label={lang === 'ar' ? 'رأيك في الثمن؟' : 'Price fair?'}
                    onClick={(e) => e.stopPropagation()}
                    className={`w-fit max-w-full overflow-hidden mb-1.5 me-2 sm:me-0 flex flex-col sm:flex-row sm:items-center gap-1.5 rounded-2xl bg-[#09090b]/85 backdrop-blur-md border border-white/20 px-2.5 py-1.5 shadow-lg shadow-black/50 transition-opacity duration-500 ${
                      voteBannerVisible
                        ? 'opacity-100'
                        : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    <span className="text-[11px] sm:text-xs text-white font-semibold leading-none whitespace-nowrap shrink-0 text-start">
                      {lang === 'ar' ? 'رأيك في الثمن؟' : 'Price fair?'}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          {
                            key: 'deal' as const,
                            emoji: '🔥',
                            label: lang === 'ar' ? 'لقطة' : 'Deal',
                            activeClass: 'bg-emerald-500/35 border-emerald-400/70 text-emerald-100',
                          },
                          {
                            key: 'fair' as const,
                            emoji: '👌',
                            label: lang === 'ar' ? 'مناسب' : 'Fair',
                            activeClass: 'bg-amber-500/35 border-amber-400/70 text-amber-100',
                          },
                          {
                            key: 'high' as const,
                            emoji: '💸',
                            label: lang === 'ar' ? 'غالي' : 'High',
                            activeClass: 'bg-rose-500/35 border-rose-400/70 text-rose-100',
                          },
                        ]
                      ).map((opt) => {
                        const isSelected = currentUserVote === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPriceVote?.(reel, opt.key);
                              if (voteTimerRef.current !== null) {
                                window.clearTimeout(voteTimerRef.current);
                                voteTimerRef.current = null;
                              }
                              setVoteBannerVisible(false);
                            }}
                            aria-pressed={isSelected}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] sm:text-xs font-semibold leading-none whitespace-nowrap transition-colors ${
                              isSelected
                                ? opt.activeClass
                                : 'bg-white/[0.12] hover:bg-white/[0.22] border-white/20 text-white'
                            }`}
                          >
                            <span aria-hidden="true">{opt.emoji}</span>
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Owner Banner Click-Limit Warning */}
                {isOwner && hasReachedClickLimit(reel) && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="rounded-2xl bg-amber-500/15 backdrop-blur-md border border-amber-400/35 px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-100"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="leading-snug">
                        {lang === 'ar'
                          ? `لقد وصلت إلى ${getReelClickLimit(reel)} نقرات مجانية، تواصل مع الأدمن للتفعيل`
                          : `You reached ${getReelClickLimit(reel)} free clicks, contact Admin to reactivate`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onContactAdminActivation?.(reel);
                      }}
                      className="h-7 px-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors"
                    >
                      {lang === 'ar' ? 'تواصل مع الأدمن للتفعيل' : 'Contact Admin'}
                    </button>
                  </div>
                )}

                {/* Creator Info & Caption */}
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenCreatorProfile(reel.authorUsername)}
                      className="font-semibold text-white hover:underline inline-flex items-center gap-1"
                    >
                      <span>@{reel.authorUsername}</span>
                      {reel.authorVerified && <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />}
                    </button>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-sm border border-white/10 text-[10px] text-zinc-200 font-mono tabular-nums leading-none">
                      {formatCompactNumber(reel.viewsCount)} {t.views}
                    </span>
                  </div>
                  {reel.caption && (
                    <p className="text-xs sm:text-sm text-zinc-100 leading-snug line-clamp-2 drop-shadow">
                      {reel.caption}
                    </p>
                  )}
                </div>
              </div>

              {/* Wide Low-Profile Bottom Promo Banner (independent from caption & side rail) */}
              {showPromoCard ? (
                <div className="absolute bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+8px)] lg:bottom-3 inset-x-2.5 sm:inset-x-3.5 z-20">
                  {/* Floating white downward sticker arrow anchored above the banner top edge */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute -top-6 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center"
                  >
                    <StickerArrow direction="down" variant="white" className="w-7 h-7" />
                  </div>
                  <div
                    role="button"
                    tabIndex={0}
                    data-offer-banner="true"
                    onClick={() => onOpenProduct(reel)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenProduct(reel);
                      }
                    }}
                    className="w-full flex flex-col gap-1 rounded-2xl bg-black/35 backdrop-blur-md border border-white/20 hover:border-white/35 active:scale-[0.99] px-2 sm:px-2.5 py-1.5 shadow-2xl shadow-black/45 cursor-pointer transition whitespace-nowrap"
                  >
                    {/* Row 1: Thumbnail -> Code (#105) -> Green Verified Badge + Full Platform Name | Price -> Clicks */}
                    <div className="w-full flex items-center justify-between gap-1.5 sm:gap-2">
                    {/* Start group: Thumbnail -> Code (#105) -> Green Verified Badge + Full Platform Name */}
                    <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 overflow-hidden">
                      {fallbackPoster ? (
                        <img
                          src={fallbackPoster}
                          alt={reel.productTitle}
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded-lg object-cover border border-white/10 shrink-0 bg-zinc-950"
                        />
                      ) : (
                        <div className="w-7 h-7 rounded-lg border border-white/10 shrink-0 bg-zinc-900 flex items-center justify-center text-zinc-400">
                          <Play className="w-3.5 h-3.5" />
                        </div>
                      )}

                      {formatDealCode(reel.dealCode) && (
                        <span
                          dir="ltr"
                          className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-gradient-to-b from-sky-500 to-blue-600 border border-sky-300/90 text-[11px] font-black text-white font-mono tabular-nums leading-none shrink-0 shadow-md shadow-sky-500/50"
                        >
                          {formatDealCode(reel.dealCode)}
                        </span>
                      )}

                      <div className="inline-flex items-center gap-1 min-w-0">
                        <span
                          className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-emerald-500/15 border border-emerald-400/30 shrink-0"
                          title={offerHostname || platformName || (lang === 'ar' ? 'عرض موثّق' : 'Verified offer')}
                          aria-label={lang === 'ar' ? 'عرض موثّق' : 'Verified offer'}
                        >
                          <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        </span>

                        {platformName &&
                          (isAmazonSource ? (
                            <span
                              dir="ltr"
                              title={offerHostname || 'Amazon'}
                              className="inline-flex items-center gap-1 min-w-0 px-1.5 py-0.5 rounded-md bg-[#FF9900]/15 border border-[#FF9900]/40 text-[11px] font-bold text-[#FFB84D] whitespace-nowrap leading-none shrink-0"
                            >
                              <svg
                                viewBox="0 0 24 24"
                                aria-hidden="true"
                                className="w-3 h-3 shrink-0 fill-none stroke-[#FF9900]"
                                strokeWidth="2.4"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              >
                                <path d="M4 15.5c4.5 3.5 11.5 3.5 16 0" />
                                <path d="M17.5 14.5l3 .7-.8 3" />
                              </svg>
                              <span className="truncate">Amazon</span>
                            </span>
                          ) : (
                            <span
                              dir="ltr"
                              title={offerHostname || platformName}
                              className="inline-flex items-center gap-1 min-w-0 text-[11px] sm:text-xs font-medium text-zinc-200 whitespace-nowrap leading-none"
                            >
                              {faviconUrl && offerHostname ? (
                                <img
                                  src={faviconUrl}
                                  alt=""
                                  aria-hidden="true"
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setFailedFavicons((prev) =>
                                      prev[offerHostname] ? prev : { ...prev, [offerHostname]: true }
                                    )
                                  }
                                  className="hidden sm:block w-3.5 h-3.5 rounded-sm shrink-0 object-contain bg-white/10"
                                />
                              ) : (
                                <Globe className="hidden sm:block w-3.5 h-3.5 text-zinc-400 shrink-0" />
                              )}
                              <span className="truncate">{platformName}</span>
                            </span>
                          ))}
                      </div>
                    </div>

                    {/* End group: Price (300 DH) -> Clicks */}
                    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 whitespace-nowrap">
                      {priceDisplay && (
                        <span
                          dir="ltr"
                          className="inline-flex items-center px-2.5 py-1 rounded-full bg-gradient-to-b from-rose-500 to-rose-600 border border-rose-300/45 text-xs sm:text-[13px] font-black text-white font-mono tabular-nums leading-none no-underline whitespace-nowrap shrink-0 shadow-md shadow-rose-500/35"
                          title={priceDisplay}
                        >
                          {priceDisplay}
                        </span>
                      )}
                      {!isBannerActive(reel) && !isOwner && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/35 text-rose-200 text-[10px] font-semibold leading-none shrink-0 whitespace-nowrap">
                          {lang === 'ar' ? 'متوقف' : 'Paused'}
                        </span>
                      )}
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-zinc-200 text-[11px] font-mono tabular-nums leading-none shrink-0 whitespace-nowrap"
                        title={`${totalRemainingClicks} / ${getReelClickLimit(reel)} ${lang === 'ar' ? 'نقرة' : 'clicks'}`}
                        aria-label={`${totalRemainingClicks} ${lang === 'ar' ? 'نقرة' : 'clicks'}`}
                      >
                        {totalRemainingClicks} {lang === 'ar' ? 'نقرة' : 'clicks'}
                      </span>
                    </div>
                    </div>

                    {/* Row 2: Crisp White Product Name + tiny promo badge when promoCode exists */}
                    {(() => {
                      const bannerProductName = resolveReelProductName(reel);
                      const hasPromo = Boolean((reel.promoCode || '').trim());
                      if (!bannerProductName && !hasPromo) return null;
                      return (
                        <div className="w-full min-w-0 flex items-center justify-between gap-1.5 text-start">
                          <p
                            title={bannerProductName}
                            className="text-[11px] sm:text-xs font-semibold text-white leading-tight truncate whitespace-nowrap min-w-0 flex-1"
                          >
                            {bannerProductName}
                          </p>
                          {hasPromo && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-bold leading-none shrink-0 whitespace-nowrap bg-emerald-500/20 border border-emerald-400/40 text-emerald-200">
                              {lang === 'ar' ? 'كود' : 'Code'}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ) : reelPaused && (isOwner || canManageAll) ? (
                <div className="absolute bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+8px)] lg:bottom-3 inset-x-2.5 sm:inset-x-3.5 z-20">
                  <div className="rounded-2xl bg-zinc-900/85 backdrop-blur-md border border-amber-500/30 px-3 py-2 flex items-center gap-1.5 text-[11px] text-amber-200">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    <span className="truncate">
                      {totalRemainingClicks <= 0
                        ? t.bannerPausedOwner
                        : lang === 'ar'
                        ? 'هذا المنشور متوقف مؤقتاً ولا يظهر للزوار الآخرين.'
                        : 'This post is paused and hidden from other visitors.'}
                    </span>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        );
      })}
    </div>
  );
}
