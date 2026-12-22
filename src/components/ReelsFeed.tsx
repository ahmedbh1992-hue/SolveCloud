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
  Copy,
  ExternalLink,
  ShieldCheck,
  Play,
  AlertCircle,
  ShoppingBag,
} from 'lucide-react';
import type { Language, ReelPost, UserProfile } from '../types';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { getCountryByCode } from '../lib/countries';
import { getLinkCategoryLabel } from '../lib/linkVerifier';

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
  onVisitOffer: (reel: ReelPost) => void;
  onOpenProduct: (reel: ReelPost) => void;
  onCopyPromo: (code: string) => void;
  onOpenCreatorProfile: (username: string) => void;
  onRecordView: (reel: ReelPost) => void;
  onResetCountryFilter: () => void;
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
  onVisitOffer,
  onOpenProduct,
  onCopyPromo,
  onOpenCreatorProfile,
  onRecordView,
  onResetCountryFilter,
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
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const lastTapRef = useRef<Record<string, number>>({});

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

  // Sync play/pause across active HTML5 video
  useEffect(() => {
    reels.forEach((reel, idx) => {
      const el = videoRefs.current[reel.id];
      if (!el) return;
      if (idx === activeIndex && !pausedMap[reel.id]) {
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    });
  }, [activeIndex, pausedMap, reels]);

  if (reels.length === 0) {
    return (
      <div className="h-[100dvh] flex flex-col items-center justify-center p-6 text-center bg-[#0B0B0F]">
        <p className="text-base text-zinc-300 mb-4">{t.noReelsMatch}</p>
        <button
          type="button"
          onClick={onResetCountryFilter}
          className="min-h-[44px] px-5 rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] text-white text-sm font-medium transition-colors"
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

  const handleCopyPromoClick = (reel: ReelPost) => {
    if (!reel.promoCode) return;
    onCopyPromo(reel.promoCode);
    setCopiedId(reel.id);
    setTimeout(() => setCopiedId((cur) => (cur === reel.id ? null : cur)), 1600);
  };

  return (
    <div
      ref={containerRef}
      className="h-[100dvh] overflow-y-scroll reel-snap-container no-scrollbar bg-[#0B0B0F]"
    >
      {reels.map((reel, index) => {
        const isActive = index === activeIndex;
        const isPaused = !!pausedMap[reel.id];
        const isLiked = !!(user && reel.likedBy?.includes(user.uid));
        const isSaved = !!(user && user.savedReelIds?.includes(reel.id));
        const isFollowing = !!(user && user.followingIds?.includes(reel.authorId));
        const isOwner = !!(user && user.uid === reel.authorId);
        const totalRemainingClicks =
          (reel.freeClicksRemaining ?? 0) + (reel.paidClicksRemaining ?? 0);
        const hasOffer = Boolean(reel.productUrl || reel.productTitle || (reel.priceUsd && reel.priceUsd > 0));
        const showPromoCard = hasOffer && reel.isBannerActive !== false && totalRemainingClicks > 0;
        const country = getCountryByCode(reel.country);

        return (
          <section
            key={reel.id}
            data-index={index}
            className="reel-snap-item relative h-[100dvh] w-full flex items-center justify-center overflow-hidden bg-[#0B0B0F]"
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
              <div className="absolute inset-0 bg-[#0B0B0F]/65" />
            </div>

            {/* 9:16 Vertical Stage */}
            <div className="relative w-full h-full lg:h-[calc(100dvh-2rem)] lg:w-auto lg:aspect-[9/16] lg:max-w-[520px] lg:rounded-3xl lg:overflow-hidden lg:border lg:border-white/10 lg:shadow-2xl bg-black">
              {/* Video or Poster Stage */}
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
                    poster={reel.posterUrl || reel.productImage}
                    loop
                    playsInline
                    muted={muted}
                    preload={isActive ? 'auto' : 'metadata'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={reel.posterUrl || reel.productImage}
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
                    <Heart className="w-24 h-24 text-[#FF3B5C] fill-[#FF3B5C] animate-heart-pop drop-shadow-2xl" />
                  </div>
                )}
              </div>

              {/* Side Action Rail */}
              <div className="absolute end-3 bottom-24 lg:bottom-8 z-20 flex flex-col items-center gap-4">
                {/* Creator Avatar + Follow */}
                <div className="relative mb-1">
                  <button
                    type="button"
                    onClick={() => onOpenCreatorProfile(reel.authorUsername)}
                    aria-label={reel.authorName}
                    className="w-11 h-11 rounded-full overflow-hidden border-2 border-white shadow-lg block bg-[#1C1C26]"
                  >
                    <img
                      src={reel.authorAvatar || reel.productImage}
                      alt={reel.authorName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                  {!isOwner && (
                    <button
                      type="button"
                      onClick={() => onToggleFollow(reel.authorId)}
                      aria-label={isFollowing ? t.following : t.follow}
                      className={`absolute -bottom-2 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full flex items-center justify-center border border-[#0B0B0F] transition-colors ${
                        isFollowing ? 'bg-[#10B981] text-white' : 'bg-[#FF3B5C] text-white'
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
                      isLiked ? 'text-[#FF3B5C] fill-[#FF3B5C]' : 'text-white'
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
                      isSaved ? 'text-[#FF3B5C] fill-[#FF3B5C]' : 'text-white'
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
              <div className="absolute bottom-[74px] lg:bottom-4 start-3 end-[72px] z-20 space-y-2.5">
                {/* Floating Shoppable Promo Card — ultra-compact single-row layout */}
                {showPromoCard ? (
                  <div className="rounded-xl bg-[#14141B]/90 backdrop-blur-md border border-white/15 px-2 py-1.5 shadow-xl">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenProduct(reel)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-start"
                      >
                        <img
                          src={reel.productImage || reel.posterUrl}
                          alt={reel.productTitle}
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 rounded-lg object-cover border border-white/10 shrink-0 bg-[#1C1C26]"
                        />

                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <h3 className="text-[11px] sm:text-xs font-semibold text-white truncate">
                              {reel.productTitle}
                            </h3>
                            <span className="text-[11px] font-bold text-[#FF3B5C] font-mono tabular-nums shrink-0">
                              ${(reel.priceUsd && reel.priceUsd > 0 ? reel.priceUsd : 29).toFixed(0)}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] min-w-0">
                            <span className="inline-flex items-center gap-0.5 text-[#10B981] font-medium truncate">
                              <ShieldCheck className="w-3 h-3 shrink-0" />
                              <span className="truncate">
                                {getLinkCategoryLabel(reel.linkType, lang)}
                              </span>
                            </span>
                            <span className="text-zinc-500 shrink-0" aria-hidden="true">·</span>
                            <span className="text-zinc-300 font-mono tabular-nums shrink-0">
                              {totalRemainingClicks}
                            </span>
                            {reel.promoCode && (
                              <>
                                <span className="text-zinc-500 shrink-0" aria-hidden="true">·</span>
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCopyPromoClick(reel);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.stopPropagation();
                                      handleCopyPromoClick(reel);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 text-white hover:text-[#FF3B5C] font-mono font-semibold shrink-0 transition-colors"
                                  title={t.copyCode}
                                >
                                  <span>{reel.promoCode}</span>
                                  {copiedId === reel.id ? (
                                    <Check className="w-2.5 h-2.5 text-[#10B981]" />
                                  ) : (
                                    <Copy className="w-2.5 h-2.5 text-zinc-400" />
                                  )}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenProduct(reel)}
                          aria-label={t.buyNow}
                          className="h-8 inline-flex items-center justify-center gap-1 px-2.5 rounded-lg bg-[#FF3B5C] hover:bg-[#E62E4D] text-white text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0"
                        >
                          <ShoppingBag className="w-3 h-3 shrink-0" />
                          <span>{lang === 'ar' ? 'شراء' : 'Shop'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onVisitOffer(reel)}
                          aria-label={t.visitOffer}
                          title={t.visitOffer}
                          className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : hasOffer && (isOwner || canManageAll) ? (
                  <div className="rounded-lg bg-black/75 border border-amber-400/35 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] text-amber-200">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    <span className="truncate">{t.bannerPausedOwner}</span>
                  </div>
                ) : null}

                {/* Creator Info & Caption */}
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap text-xs">
                    <button
                      type="button"
                      onClick={() => onOpenCreatorProfile(reel.authorUsername)}
                      className="font-semibold text-white hover:underline inline-flex items-center gap-1"
                    >
                      <span>@{reel.authorUsername}</span>
                      {reel.authorVerified && <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />}
                    </button>
                    <span className="text-zinc-400" aria-hidden="true">·</span>
                    <span className="text-zinc-300">
                      {country.flag} {lang === 'ar' ? country.nameAr : country.nameEn}
                    </span>
                    <span className="text-zinc-400" aria-hidden="true">·</span>
                    <span className="text-zinc-300 font-mono tabular-nums">
                      {formatCompactNumber(reel.viewsCount)} {t.views}
                    </span>
                  </div>
                  {reel.caption && (
                    <p className="text-xs sm:text-sm text-zinc-100 leading-relaxed line-clamp-2 drop-shadow">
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
