import { useEffect, useRef, useState } from 'react';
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
  MapPin,
  Globe,
  ChevronUp,
  BadgeCheck,
  User,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import type { Language, PriceVoteOption, ReelPost, UserProfile } from '../types';
import { db } from '../lib/firebase';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { getCountryByCode } from '../lib/countries';
import { formatReelLocation } from '../data/locations';
import { getDomainName, getPlatformName, sanitizeExternalUrl } from '../lib/linkVerifier';
import { formatPriceDisplay, hasPositiveNumericPrice } from '../lib/price';
import {
  getReelClickLimit,
  hasReachedClickLimit,
  isBannerActive,
  isReelOwner,
  isReelPaused,
} from '../lib/reelStatus';
import { buildYouTubeIframeSrc, getReelMediaInfo } from '../lib/videoUrl';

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
  onVisitOffer: (reel: ReelPost, openInNewTab?: boolean) => void;
  onOpenProduct: (reel: ReelPost) => void;
  onCopyPromo: (code: string) => void;
  onOpenCreatorProfile: (username: string) => void;
  onRecordView: (reel: ReelPost) => void;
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
  onResetCountryFilter,
  onContactAdminActivation,
  userPriceVotes = {},
  onPriceVote,
  canManageAll = false,
}: ReelsFeedProps) {
  const t = getTranslations(lang);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const viewedIdsRef = useRef<Set<string>>(new Set());

  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedMap, setPausedMap] = useState<Record<string, boolean>>({});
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

  // Scroll to focused reel when picked from search or profile
  useEffect(() => {
    if (!focusedReelId || !containerRef.current) return;
    const idx = reels.findIndex((r) => r.id === focusedReelId);
    if (idx >= 0) {
      const target = containerRef.current.children[idx] as HTMLElement | undefined;
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActiveIndex(idx);
      }
      onClearFocusedReel();
    }
  }, [focusedReelId, reels, onClearFocusedReel]);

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
          el.play().catch(() => {});
        } else {
          el.pause();
        }
      });
    };
    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    return () => document.removeEventListener('visibilitychange', syncPlayback);
  }, [activeIndex, pausedMap, reels]);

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
      setPausedMap((prev) => ({ ...prev, [reel.id]: !prev[reel.id] }));
    }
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
        const platformName = safeOfferUrl ? getPlatformName(safeOfferUrl) : null;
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
        const country = getCountryByCode(reel.country);
        const locationLabel = formatReelLocation(
          { country: reel.country, city: reel.city, neighborhood: reel.neighborhood },
          lang
        );
        const hasSubLocation = Boolean(reel.city && reel.city !== 'ALL' && reel.country !== 'GLOBAL');
        const mediaInfo = getReelMediaInfo(reel);
        const isYouTubeEmbed =
          (mediaInfo.mediaType === 'youtube' || mediaInfo.mediaType === 'shorts') &&
          Boolean(mediaInfo.embedUrl);
        const fallbackPoster = reel.posterUrl || reel.productImage || mediaInfo.thumbnailUrl || '';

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
              <img
                src={reel.posterUrl || reel.productImage}
                alt=""
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-110 blur-3xl opacity-25"
              />
              <div className="absolute inset-0 bg-[#09090b]/70" />
            </div>

            {/* 9:16 Vertical Stage */}
            <div className="relative w-full h-full lg:h-[calc(100dvh-2rem)] lg:w-auto lg:aspect-[9/16] lg:max-w-[520px] lg:rounded-3xl lg:overflow-hidden lg:border lg:border-white/10 lg:shadow-2xl bg-black">
              {/* Video, YouTube/Shorts iframe, or Poster Stage */}
              {isYouTubeEmbed ? (
                <div className="absolute inset-0 bg-black">
                  {isActive && !tabHidden ? (
                    <iframe
                      src={buildYouTubeIframeSrc(mediaInfo.embedUrl, muted, true)}
                      title={reel.productTitle || reel.caption || 'Video'}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                      referrerPolicy="strict-origin-when-cross-origin"
                      className="w-full h-full border-0"
                    />
                  ) : (
                    <div className="relative w-full h-full">
                      {fallbackPoster && (
                        <img
                          src={fallbackPoster}
                          alt={reel.productTitle || reel.caption}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center text-white">
                          <Play className="w-7 h-7 fill-white ms-0.5" />
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/85 pointer-events-none" />
                </div>
              ) : (
                <div
                  onClick={() => handleSurfaceTap(reel)}
                  className="absolute inset-0 cursor-pointer select-none"
                >
                  {reel.videoUrl ? (
                    <video
                      ref={(el) => {
                        videoRefs.current[reel.id] = el;
                      }}
                      src={reel.videoUrl}
                      poster={fallbackPoster}
                      loop
                      playsInline
                      muted={muted}
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={fallbackPoster}
                      alt={reel.productTitle || reel.caption}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}

                  {/* Subtle top & bottom measured scrims for WCAG AA legibility */}
                  <div className="absolute inset-0 bg-gradient-to-b from-black/50 via-transparent to-black/90 pointer-events-none" />

                  {isPaused && reel.videoUrl && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-16 h-16 rounded-full bg-black/55 backdrop-blur-sm flex items-center justify-center text-white">
                        <Play className="w-7 h-7 fill-white ms-0.5" />
                      </div>
                    </div>
                  )}

                  {heartPopId === reel.id && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <Heart className="w-24 h-24 text-rose-500 fill-rose-500 animate-heart-pop drop-shadow-2xl" />
                    </div>
                  )}
                </div>
              )}

              {/* Side Action Rail */}
              <div className="absolute end-3 bottom-24 lg:bottom-8 z-20 flex flex-col items-center gap-4">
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
                      rawAvatar && !failedAvatars[rawAvatar] ? rawAvatar : '';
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

              {/* Lower Metadata + Floating Promotional Card */}
              <div className="absolute bottom-[calc(4rem+env(safe-area-inset-bottom,0px)+6px)] lg:bottom-3 start-3 end-[72px] z-20 flex flex-col gap-2">
                {/* Temporary Translucent Price Voting Banner (4s auto fade-out, price > 0 only) */}
                {showVoteBanner && (
                  <div
                    role="group"
                    aria-label={lang === 'ar' ? 'رأيك في الثمن؟' : 'Price fair?'}
                    onClick={(e) => e.stopPropagation()}
                    className={`w-fit max-w-full mb-1.5 flex items-center gap-1 sm:gap-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10 py-1 px-2.5 text-xs whitespace-nowrap transition-opacity duration-500 ${
                      voteBannerVisible
                        ? 'opacity-100'
                        : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    <span className="text-zinc-200 font-medium whitespace-nowrap shrink-0">
                      {lang === 'ar' ? 'رأيك في الثمن؟' : 'Price fair?'}
                    </span>
                    {(
                      [
                        {
                          key: 'deal' as const,
                          emoji: '🔥',
                          label: lang === 'ar' ? 'لقطة' : 'Deal',
                          activeClass: 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200',
                        },
                        {
                          key: 'fair' as const,
                          emoji: '👌',
                          label: lang === 'ar' ? 'مناسب' : 'Fair',
                          activeClass: 'bg-amber-500/25 border-amber-400/50 text-amber-200',
                        },
                        {
                          key: 'high' as const,
                          emoji: '💸',
                          label: lang === 'ar' ? 'غالي' : 'High',
                          activeClass: 'bg-rose-500/25 border-rose-400/50 text-rose-200',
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
                          className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border text-xs leading-none whitespace-nowrap shrink-0 transition-colors ${
                            isSelected
                              ? opt.activeClass
                              : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/10 text-zinc-100'
                          }`}
                        >
                          <span aria-hidden="true">{opt.emoji}</span>
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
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

                {/* Floating Shoppable Promo Card — clicking banner body opens details sheet */}
                {showPromoCard ? (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => onOpenProduct(reel)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenProduct(reel);
                      }
                    }}
                    className="relative w-full h-11 max-h-12 flex items-center justify-between gap-1.5 rounded-2xl bg-zinc-900/80 backdrop-blur-md border border-white/10 hover:border-white/25 active:scale-[0.98] px-2.5 py-1.5 shadow-xl cursor-pointer transition whitespace-nowrap"
                  >
                    {/* Subtle top handle bar hinting the card opens upward */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0.5 left-1/2 -translate-x-1/2 w-7 h-0.5 rounded-full bg-white/25"
                    />

                    <div className="flex items-center gap-1.5 min-w-0 flex-1 text-start">
                      <img
                        src={reel.productImage || reel.posterUrl}
                        alt={reel.productTitle}
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 rounded-md object-cover border border-white/10 shrink-0 bg-zinc-950"
                      />

                      <div className="flex items-center gap-1.5 min-w-0 whitespace-nowrap">
                        {offerHostname &&
                          (faviconUrl ? (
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
                              className="w-4 h-4 rounded-sm shrink-0 object-contain bg-white/10"
                            />
                          ) : (
                            <Globe className="w-4 h-4 text-zinc-400 shrink-0" />
                          ))}
                        {platformName && (
                          <span
                            className="inline-flex items-center gap-1.5 min-w-0 text-xs font-medium text-zinc-100 whitespace-nowrap leading-none"
                            title={offerHostname || platformName}
                          >
                            <span className="truncate">{platformName}</span>
                            <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                      {priceDisplay && (
                        <span
                          className="text-xs font-bold text-rose-400 font-mono tabular-nums leading-none whitespace-nowrap truncate max-w-[92px]"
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
                        className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-zinc-200 text-xs font-mono tabular-nums leading-none shrink-0 whitespace-nowrap"
                        title={`${totalRemainingClicks} / ${getReelClickLimit(reel)} ${lang === 'ar' ? 'نقرة' : 'clicks'}`}
                        aria-label={`${totalRemainingClicks} ${lang === 'ar' ? 'نقرة' : 'clicks'}`}
                      >
                        {totalRemainingClicks} {lang === 'ar' ? 'نقرة' : 'clicks'}
                      </span>
                      <span
                        aria-label={lang === 'ar' ? 'التفاصيل' : 'Details'}
                        title={lang === 'ar' ? 'التفاصيل' : 'Details'}
                        className="shrink-0 inline-flex items-center justify-center bg-white/10 hover:bg-white/15 rounded-full p-1 text-zinc-200 transition-colors"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                ) : reelPaused && (isOwner || canManageAll) ? (
                  <div className="rounded-xl bg-zinc-900/85 backdrop-blur-md border border-amber-500/30 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] text-amber-200">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    <span className="truncate">
                      {totalRemainingClicks <= 0
                        ? t.bannerPausedOwner
                        : lang === 'ar'
                        ? 'هذا المنشور متوقف مؤقتاً ولا يظهر للزوار الآخرين.'
                        : 'This post is paused and hidden from other visitors.'}
                    </span>
                  </div>
                ) : null}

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
                    <span className="text-zinc-400" aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-zinc-200">
                      {reel.country === 'GLOBAL' || !reel.country ? (
                        <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
                      ) : hasSubLocation ? (
                        <MapPin className="w-3 h-3 text-rose-400 shrink-0" />
                      ) : (
                        <span className="leading-none">{country.flag}</span>
                      )}
                      <span>{locationLabel}</span>
                    </span>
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
            </div>
          </section>
        );
      })}
    </div>
  );
}
