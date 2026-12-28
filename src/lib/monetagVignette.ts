export const VIGNETTE_EVERY = 10;
export const VIGNETTE_COOLDOWN_SECONDS = 90;
export const VIGNETTE_FIRST_AD_DELAY_SECONDS = 0;

const MONETAG_META_CONTENT = '68d423ecb00fd8b9cc12550c15c42dcd';

export const vignetteConfig = {
  zoneId: '12564007',
  scriptSrc: 'https://n6wxm.com/vignette.min.js',
  enabled: true,
  swipeInterval: VIGNETTE_EVERY,
  cooldownSeconds: VIGNETTE_COOLDOWN_SECONDS,
  firstAdDelaySeconds: VIGNETTE_FIRST_AD_DELAY_SECONDS,
} as const;

const VIGNETTE_STORAGE_KEYS = {
  sessionStart: 'hd_vignette_session_start',
  lastShown: 'hd_vignette_last_shown',
  scrollCount: 'hd_vignette_scroll_count',
  lastAdAtVideoIndex: 'hd_vignette_last_ad_video_index',
  lastCountedReelId: 'hd_vignette_last_counted_reel_id',
  offerOpened: 'hd_vignette_offer_opened',
  suppressUntil: 'hd_vignette_suppress_until',
} as const;

let lastAdAtVideoIndexRef = 0;
let lastAdShownAtRef = 0;
let lastCountedReelIdRef = '';
// Per-load cycle set (clears on refresh & after each ad milestone so users aren't permanently blocked)
const seenReelIdsInCycle = new Set<string>();
const MAX_TRACKED_SEEN_IDS = 300;

declare global {
  interface Window {
    __HD_BLOCK_VIGNETTE__?: boolean;
    __HD_BLOCK_VIGNETTE_TIMER__?: number;
    __HD_OFFER_SHEET_OPEN__?: boolean;
  }
}

const VIGNETTE_SCRIPT_ID = 'monetag-vignette-script';
const VIGNETTE_SCRIPT_ATTR = 'data-monetag-vignette';
const DEFAULT_BYPASS_BLOCK_MS = 2500;

const bypassActions = new WeakMap<Element, () => void>();
let bypassGuardInstalled = false;

export function registerAdBypassAction(el: Element | null, action: (() => void) | null): void {
  if (!el) return;
  if (action) {
    bypassActions.set(el, action);
  } else {
    bypassActions.delete(el);
  }
}

export function blockVignetteTemporarily(durationMs: number = DEFAULT_BYPASS_BLOCK_MS): void {
  if (typeof window === 'undefined') return;
  window.__HD_BLOCK_VIGNETTE__ = true;
  if (typeof window.__HD_BLOCK_VIGNETTE_TIMER__ === 'number') {
    window.clearTimeout(window.__HD_BLOCK_VIGNETTE_TIMER__);
  }
  window.__HD_BLOCK_VIGNETTE_TIMER__ = window.setTimeout(() => {
    window.__HD_BLOCK_VIGNETTE__ = false;
    window.__HD_BLOCK_VIGNETTE_TIMER__ = undefined;
  }, Math.max(0, durationMs));
}

export function setOfferSheetOpenFlag(open: boolean): void {
  if (typeof window === 'undefined') return;
  window.__HD_OFFER_SHEET_OPEN__ = open;
}

export function isVignetteBlocked(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.__HD_BLOCK_VIGNETTE__ || window.__HD_OFFER_SHEET_OPEN__);
}

/**
 * Installs early capture-phase listeners on window BEFORE any third-party ad script
 * can intercept clicks on offer actions ([data-ad-bypass="true"]), bottom navigation,
 * promo banners ([data-offer-banner="true"]), or open dialogs ([role="dialog"]).
 * - On [data-ad-bypass="true"]: blocks for 2.5s, calls stopImmediatePropagation() so Monetag
 *   never sees the click, and executes the element's registered handler directly.
 * - On nav / offer banner / dialog: raises window.__HD_BLOCK_VIGNETTE__ = true for 2.5s
 *   on both pointerdown and click so no automatic Vignette can fire during interaction.
 */
export function installVignetteBypassClickGuard(): void {
  if (bypassGuardInstalled || typeof window === 'undefined') return;
  bypassGuardInstalled = true;

  const isProtectedRegion = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest(
        '[data-ad-bypass="true"], [data-offer-banner="true"], [role="dialog"], nav'
      )
    );
  };

  const handleCapturePointerDown = (event: PointerEvent) => {
    if (isProtectedRegion(event.target)) {
      blockVignetteTemporarily(DEFAULT_BYPASS_BLOCK_MS);
    }
  };

  const handleCaptureClick = (event: MouseEvent) => {
    const rawTarget = event.target;
    if (!(rawTarget instanceof Element)) return;

    const bypassEl = rawTarget.closest('[data-ad-bypass="true"]');
    if (bypassEl) {
      blockVignetteTemporarily(DEFAULT_BYPASS_BLOCK_MS);
      suppressVignetteBriefly(15000);
      event.stopPropagation();
      event.stopImmediatePropagation();

      const action = bypassActions.get(bypassEl);
      if (action) {
        action();
      }
      return;
    }

    if (isProtectedRegion(rawTarget)) {
      blockVignetteTemporarily(DEFAULT_BYPASS_BLOCK_MS);
      if (rawTarget.closest('[data-offer-banner="true"]')) {
        suppressVignetteBriefly(15000);
      }
    }
  };

  window.addEventListener('pointerdown', handleCapturePointerDown, true);
  window.addEventListener('click', handleCaptureClick, true);
}

export function isBioSearchEntry(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get('search') === '1' ||
      params.get('search') === 'true' ||
      params.get('bio') === '1' ||
      params.get('bio') === 'true'
    );
  } catch {
    return false;
  }
}

export function initVignetteSession(now: number = Date.now()): number {
  try {
    const existing = Number(sessionStorage.getItem(VIGNETTE_STORAGE_KEYS.sessionStart));
    if (Number.isFinite(existing) && existing > 0) return existing;
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.sessionStart, String(Math.floor(now)));
  } catch {
    // Ignore sessionStorage failures
  }
  return Math.floor(now);
}

export function readSessionStartedAt(now: number = Date.now()): number {
  return initVignetteSession(now);
}

export function markFirstOfferSheetOpened(): void {
  try {
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.offerOpened, '1');
  } catch {
    // Ignore sessionStorage failures
  }
}

export function hasOpenedFirstOfferSheet(): boolean {
  try {
    return sessionStorage.getItem(VIGNETTE_STORAGE_KEYS.offerOpened) === '1';
  } catch {
    return false;
  }
}

/**
 * Briefly suppresses Vignette injection right after high-intent offer actions
 * (Visit Link / Copy Code) so ads never intercept user conversions.
 */
export function suppressVignetteBriefly(durationMs = 15000): void {
  try {
    const until = Date.now() + Math.max(0, durationMs);
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.suppressUntil, String(Math.floor(until)));
  } catch {
    // Ignore sessionStorage failures
  }
}

function readSuppressUntil(): number {
  try {
    const raw = Number(sessionStorage.getItem(VIGNETTE_STORAGE_KEYS.suppressUntil));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function readVideoSwipesCount(): number {
  try {
    const raw = sessionStorage.getItem(VIGNETTE_STORAGE_KEYS.scrollCount);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function incrementVideoSwipesCount(): number {
  initVignetteSession();
  const next = readVideoSwipesCount() + 1;
  try {
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.scrollCount, String(next));
  } catch {
    // Ignore sessionStorage failures
  }
  return next;
}

function readLastCountedReelId(): string {
  if (lastCountedReelIdRef) return lastCountedReelIdRef;
  try {
    const raw = sessionStorage.getItem(VIGNETTE_STORAGE_KEYS.lastCountedReelId) || '';
    if (raw) lastCountedReelIdRef = raw;
  } catch {
    // Ignore sessionStorage failures
  }
  return lastCountedReelIdRef;
}

function writeLastCountedReelId(reelId: string): void {
  const cleanId = (reelId || '').trim();
  if (!cleanId) return;
  lastCountedReelIdRef = cleanId;
  try {
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.lastCountedReelId, cleanId);
  } catch {
    // Ignore sessionStorage failures
  }
}

function recordSeenReelId(reelId: string): boolean {
  const cleanId = (reelId || '').trim();
  if (!cleanId) return true;
  // Never double-count the exact same active video after EN/AR toggle or tab switch
  if (readLastCountedReelId() === cleanId) {
    return false;
  }
  if (seenReelIdsInCycle.has(cleanId)) {
    writeLastCountedReelId(cleanId);
    return false;
  }
  if (seenReelIdsInCycle.size >= MAX_TRACKED_SEEN_IDS) {
    seenReelIdsInCycle.clear();
  }
  seenReelIdsInCycle.add(cleanId);
  writeLastCountedReelId(cleanId);
  return true;
}

function resetSeenCycleForNextMilestone(): void {
  const currentId = readLastCountedReelId();
  seenReelIdsInCycle.clear();
  // Keep only the current reel ID so staying on it never double-counts
  if (currentId) seenReelIdsInCycle.add(currentId);
}

export function readLastAdAtVideoIndex(): number {
  let fromSession = 0;
  try {
    const parsed = Number(sessionStorage.getItem(VIGNETTE_STORAGE_KEYS.lastAdAtVideoIndex) || 0);
    if (Number.isFinite(parsed) && parsed > 0) fromSession = Math.floor(parsed);
  } catch {
    // Ignore sessionStorage failures
  }
  return Math.max(lastAdAtVideoIndexRef, fromSession);
}

export function writeLastAdAtVideoIndex(videoCount: number): void {
  const safe = Math.max(0, Math.floor(videoCount));
  lastAdAtVideoIndexRef = safe;
  try {
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.lastAdAtVideoIndex, String(safe));
  } catch {
    // Ignore sessionStorage failures
  }
}

export function hasMonetagMetaTag(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector(
      `meta[name="monetag"][content="${MONETAG_META_CONTENT}"]`
    )
  );
}

function logVignetteDev(
  message: string,
  meta: {
    reelIndex?: number;
    videosViewedCount: number;
    lastAdAtVideoIndex: number;
    feedSource?: string;
    status: string;
  }
): void {
  if (!import.meta.env.DEV) return;
  console.info(
    `[Monetag Vignette ${vignetteConfig.zoneId}] ${message}`,
    meta
  );
}

export function readLastVignetteShownAt(): number {
  let fromSession = 0;
  try {
    const parsedSession = Number(sessionStorage.getItem(VIGNETTE_STORAGE_KEYS.lastShown) || 0);
    if (Number.isFinite(parsedSession) && parsedSession > 0) fromSession = parsedSession;
  } catch {
    // Ignore sessionStorage failures
  }
  return Math.max(lastAdShownAtRef, fromSession);
}

export function writeLastVignetteShownAt(timestampMs: number): void {
  const safe = Math.floor(timestampMs);
  lastAdShownAtRef = safe;
  const val = String(safe);
  try {
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.lastShown, val);
  } catch {
    // Ignore sessionStorage failures
  }
}

export function hasActiveVignetteScript(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.getElementById(VIGNETTE_SCRIPT_ID)) return true;
  if (document.querySelector(`script[${VIGNETTE_SCRIPT_ATTR}="1"]`)) return true;
  if (document.querySelector(`script[data-zone="${vignetteConfig.zoneId}"]`)) return true;
  return false;
}

export interface VignetteGuardContext {
  isBioEntry: boolean;
  isSearching: boolean;
  isOfferSheetOpen: boolean;
  isOtherModalOpen?: boolean;
  now?: number;
}

export function shouldTriggerVignette(
  videosViewedCount: number,
  ctx: VignetteGuardContext
): boolean {
  if (!vignetteConfig.enabled) return false;
  if (!hasMonetagMetaTag()) return false;
  if (isVignetteBlocked()) return false;
  if (ctx.isBioEntry) return false;
  if (ctx.isSearching) return false;
  if (ctx.isOfferSheetOpen) return false;
  if (ctx.isOtherModalOpen) return false;

  const now = ctx.now ?? Date.now();

  // Never trigger right after Visit Link or Copy Code actions
  const suppressUntil = readSuppressUntil();
  if (suppressUntil > now) {
    return false;
  }

  // Enforce optional initial delay only when configured > 0
  if (vignetteConfig.firstAdDelaySeconds > 0) {
    const sessionStartedAt = readSessionStartedAt(now);
    const elapsedMs = now - sessionStartedAt;
    if (elapsedMs < vignetteConfig.firstAdDelaySeconds * 1000 && !hasOpenedFirstOfferSheet()) {
      return false;
    }
  }

  // Enforce minimum cooldown between separate Vignette invocations
  const lastShownAt = readLastVignetteShownAt();
  if (lastShownAt > 0 && now - lastShownAt < vignetteConfig.cooldownSeconds * 1000) {
    return false;
  }

  // Self-heal stale lastAdAtVideoIndex if storage was partially cleared
  let lastAdIndex = readLastAdAtVideoIndex();
  if (lastAdIndex > videosViewedCount) {
    lastAdIndex = 0;
    writeLastAdAtVideoIndex(0);
  }

  // Fire after every 10 videos since the last shown milestone (10, 20, 30...);
  // using >= delta ensures a cooldown/modal at video 20 doesn't skip until video 30.
  if (videosViewedCount - lastAdIndex < vignetteConfig.swipeInterval) {
    return false;
  }

  return true;
}

export function injectVignetteScript(meta?: {
  reelIndex?: number;
  videosViewedCount?: number;
  feedSource?: string;
}): boolean {
  if (typeof document === 'undefined') return false;
  if (!hasMonetagMetaTag()) return false;
  if (isVignetteBlocked()) return false;

  const mountTarget = document.head || document.body || document.documentElement;
  if (!mountTarget) return false;

  const videosViewedCount = meta?.videosViewedCount ?? readVideoSwipesCount();

  // Remove any previous Vignette script tag so subsequent milestones (20, 30...) can trigger cleanly
  const existing = document.getElementById(VIGNETTE_SCRIPT_ID);
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }

  resetSeenCycleForNextMilestone();
  writeLastAdAtVideoIndex(videosViewedCount);
  writeLastVignetteShownAt(Date.now());

  const script = document.createElement('script');
  script.id = VIGNETTE_SCRIPT_ID;
  script.src = vignetteConfig.scriptSrc;
  script.async = true;
  script.dataset.zone = vignetteConfig.zoneId;
  script.setAttribute(VIGNETTE_SCRIPT_ATTR, '1');

  if (import.meta.env.DEV) {
    script.onload = () => {
      logVignetteDev('Script loaded successfully', {
        reelIndex: meta?.reelIndex,
        videosViewedCount,
        lastAdAtVideoIndex: readLastAdAtVideoIndex(),
        feedSource: meta?.feedSource,
        status: 'loaded',
      });
    };
    script.onerror = () => {
      console.warn(
        `[Monetag Vignette ${vignetteConfig.zoneId}] Blocked by browser/ad-blocker or failed to load`,
        {
          reelIndex: meta?.reelIndex,
          videosViewedCount,
          lastAdAtVideoIndex: readLastAdAtVideoIndex(),
          feedSource: meta?.feedSource,
          status: 'blocked_or_error',
        }
      );
    };
  }

  mountTarget.appendChild(script);
  return true;
}

export interface RunVignetteOptions {
  countSwipe?: boolean;
  reelId?: string;
  reelIndex?: number;
  feedSource?: string;
}

/**
 * Single authoritative entry point for running Monetag Vignette (zone 12564007).
 * Counts unique videos across Reels & Nearby, triggers strictly every 10 videos (10, 20, 30...),
 * prevents duplicates via lastAdAtVideoIndex + seenReelIds in sessionStorage/refs,
 * verifies the Monetag meta tag, and keeps cooldown & high-intent bypass guards intact.
 */
export function runVignetteIfAllowed(
  ctx: VignetteGuardContext,
  options: RunVignetteOptions = {}
): boolean {
  const isNewUniqueVideo = options.countSwipe
    ? options.reelId
      ? recordSeenReelId(options.reelId)
      : true
    : false;

  const videosViewedCount =
    options.countSwipe && isNewUniqueVideo
      ? incrementVideoSwipesCount()
      : readVideoSwipesCount();

  const lastAdAtVideoIndex = readLastAdAtVideoIndex();

  if (!vignetteConfig.enabled) return false;

  if (!hasMonetagMetaTag()) {
    logVignetteDev('Skipped: monetag meta tag missing', {
      reelIndex: options.reelIndex,
      videosViewedCount,
      lastAdAtVideoIndex,
      feedSource: options.feedSource,
      status: 'missing_meta',
    });
    return false;
  }

  if (isVignetteBlocked()) {
    logVignetteDev('Skipped: blocked by offer/nav bypass guard', {
      reelIndex: options.reelIndex,
      videosViewedCount,
      lastAdAtVideoIndex,
      feedSource: options.feedSource,
      status: 'guard_blocked',
    });
    return false;
  }

  if (ctx.isBioEntry || ctx.isSearching || ctx.isOfferSheetOpen || ctx.isOtherModalOpen) {
    logVignetteDev('Skipped: modal/search/bio guard active', {
      reelIndex: options.reelIndex,
      videosViewedCount,
      lastAdAtVideoIndex,
      feedSource: options.feedSource,
      status: 'context_blocked',
    });
    return false;
  }

  const now = ctx.now ?? Date.now();
  const suppressUntil = readSuppressUntil();
  if (suppressUntil > now) {
    logVignetteDev('Skipped: temporary post-action suppression active', {
      reelIndex: options.reelIndex,
      videosViewedCount,
      lastAdAtVideoIndex,
      feedSource: options.feedSource,
      status: 'suppressed',
    });
    return false;
  }

  if (options.countSwipe && !isNewUniqueVideo) {
    logVignetteDev('Video already counted in session (deduplicated)', {
      reelIndex: options.reelIndex,
      videosViewedCount,
      lastAdAtVideoIndex,
      feedSource: options.feedSource,
      status: 'already_seen',
    });
    return false;
  }

  const effectiveLastAdIndex =
    lastAdAtVideoIndex > videosViewedCount ? 0 : lastAdAtVideoIndex;
  const videosSinceLastAd = videosViewedCount - effectiveLastAdIndex;
  const isMilestoneDue = videosSinceLastAd >= vignetteConfig.swipeInterval;

  if (!shouldTriggerVignette(videosViewedCount, { ...ctx, now })) {
    const lastShownAt = readLastVignetteShownAt();
    const inCooldown =
      lastShownAt > 0 && now - lastShownAt < vignetteConfig.cooldownSeconds * 1000;
    const status =
      effectiveLastAdIndex === videosViewedCount
        ? 'already_shown_for_milestone'
        : isMilestoneDue && inCooldown
        ? 'cooldown_active'
        : 'waiting_for_milestone';

    logVignetteDev('Not triggered yet', {
      reelIndex: options.reelIndex,
      videosViewedCount,
      lastAdAtVideoIndex: effectiveLastAdIndex,
      feedSource: options.feedSource,
      status,
    });
    return false;
  }

  const injected = injectVignetteScript({
    reelIndex: options.reelIndex,
    videosViewedCount,
    feedSource: options.feedSource,
  });

  logVignetteDev(injected ? 'Triggered Vignette script' : 'Injection skipped', {
    reelIndex: options.reelIndex,
    videosViewedCount,
    lastAdAtVideoIndex: readLastAdAtVideoIndex(),
    feedSource: options.feedSource,
    status: injected ? 'invoked' : 'skipped',
  });

  return injected;
}

export function recordVideoSwipeAndMaybeShowVignette(ctx: VignetteGuardContext): boolean {
  return runVignetteIfAllowed(ctx, { countSwipe: true });
}
