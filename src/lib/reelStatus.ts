import type { ReelPost, ReelStatus, UserProfile } from '../types';

export const DEFAULT_BANNER_CLICK_LIMIT = 10;

/**
 * Returns the real click count stored on the post (`reel.clicks ?? 0`),
 * never adding any default free-click allowance.
 */
export function getReelClicks(reel: ReelPost): number {
  const raw = reel.clicks;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.floor(raw));
}

/**
 * Returns the configured click limit for the reel's promo banner (defaults to 10).
 */
export function getReelClickLimit(reel: ReelPost): number {
  const raw = reel.clickLimit;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return DEFAULT_BANNER_CLICK_LIMIT;
  }
  return Math.floor(raw);
}

/**
 * True when the banner is enabled AND has not reached its click limit.
 */
export function isBannerActive(reel: ReelPost): boolean {
  if (reel.bannerActive === false) return false;
  return getReelClicks(reel) < getReelClickLimit(reel);
}

/**
 * True when the reel's banner was turned off or reached its click limit.
 */
export function hasReachedClickLimit(reel: ReelPost): boolean {
  return reel.bannerActive === false || getReelClicks(reel) >= getReelClickLimit(reel);
}

export function getClicksRemaining(reel: ReelPost): number {
  return Math.max(0, getReelClickLimit(reel) - getReelClicks(reel));
}

export function isReelOwner(reel: ReelPost, viewer?: UserProfile | null): boolean {
  if (!viewer) return false;
  return (
    reel.authorId === viewer.uid ||
    reel.authorUsername.toLowerCase() === viewer.username.toLowerCase()
  );
}

export function isReelPending(reel: ReelPost): boolean {
  return reel.status === 'pending' || reel.moderationStatus === 'pending';
}

export function isReelRejected(reel: ReelPost): boolean {
  return reel.status === 'rejected' || reel.moderationStatus === 'rejected';
}

export function reelNeedsReview(reel: ReelPost): boolean {
  return (
    reel.reviewFlag === 'needs_review' ||
    reel.needsReview === true ||
    isReelPending(reel)
  );
}

/**
 * Single source of truth for whether a reel is paused / not publicly active.
 * Pending and rejected posts are never active in public feeds.
 */
export function isReelPaused(reel: ReelPost): boolean {
  if (reel.isHidden) return true;
  if (isReelPending(reel) || isReelRejected(reel)) return true;
  return reel.status === 'paused' || reel.isPaused === true;
}

export function isReelActive(reel: ReelPost): boolean {
  return !isReelPaused(reel);
}

export function getReelStatus(reel: ReelPost): ReelStatus {
  if (isReelPending(reel)) return 'pending';
  if (isReelRejected(reel)) return 'rejected';
  return isReelPaused(reel) ? 'paused' : 'active';
}

/**
 * Unified visibility rule across main feed (Reels), Shop, Search, and public user profiles.
 * Pending and rejected reels NEVER appear in public surfaces until an admin approves them.
 * Active reels are visible to everyone. Paused reels are hidden from other visitors.
 */
export function canViewerSeeReel(
  reel: ReelPost,
  viewer?: UserProfile | null,
  canManageAll = false
): boolean {
  if (isReelPending(reel) || isReelRejected(reel)) return false;
  if (canManageAll) return true;
  if (isReelOwner(reel, viewer)) return true;
  return isReelActive(reel);
}

/**
 * Visibility strictly for public surfaces (main feed & other users' profiles):
 * pending, rejected, and paused reels never appear to other visitors.
 */
export function isVisibleInPublicFeed(
  reel: ReelPost,
  viewer?: UserProfile | null,
  canManageAll = false
): boolean {
  if (isReelPending(reel) || isReelRejected(reel)) return false;
  if (reel.isHidden && !canManageAll) return false;
  return canViewerSeeReel(reel, viewer, canManageAll);
}
