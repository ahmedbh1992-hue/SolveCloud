export const VIGNETTE_EVERY = 12;
export const VIGNETTE_COOLDOWN_SECONDS = 90;
export const VIGNETTE_FIRST_AD_DELAY_SECONDS = 90;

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
  offerOpened: 'hd_vignette_offer_opened',
  suppressUntil: 'hd_vignette_suppress_until',
} as const;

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
  suppressVignetteBriefly(Math.max(durationMs, 15000));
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

function resetVideoSwipesCount(): void {
  try {
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.scrollCount, '0');
  } catch {
    // Ignore sessionStorage failures
  }
}

export function readLastVignetteShownAt(): number {
  let fromSession = 0;
  let fromLocal = 0;
  try {
    const parsedSession = Number(sessionStorage.getItem(VIGNETTE_STORAGE_KEYS.lastShown) || 0);
    if (Number.isFinite(parsedSession) && parsedSession > 0) fromSession = parsedSession;
  } catch {
    // Ignore sessionStorage failures
  }
  try {
    const parsedLocal = Number(localStorage.getItem(VIGNETTE_STORAGE_KEYS.lastShown) || 0);
    if (Number.isFinite(parsedLocal) && parsedLocal > 0) fromLocal = parsedLocal;
  } catch {
    // Ignore localStorage failures
  }
  return Math.max(fromSession, fromLocal);
}

export function writeLastVignetteShownAt(timestampMs: number): void {
  const val = String(Math.floor(timestampMs));
  try {
    sessionStorage.setItem(VIGNETTE_STORAGE_KEYS.lastShown, val);
  } catch {
    // Ignore sessionStorage failures
  }
  try {
    localStorage.setItem(VIGNETTE_STORAGE_KEYS.lastShown, val);
  } catch {
    // Ignore localStorage failures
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
  swipesCount: number,
  ctx: VignetteGuardContext
): boolean {
  if (!vignetteConfig.enabled) return false;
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

  // Defer until 90s of session elapsed OR first offer sheet opened
  const sessionStartedAt = readSessionStartedAt(now);
  const elapsedMs = now - sessionStartedAt;
  if (elapsedMs < vignetteConfig.firstAdDelaySeconds * 1000 && !hasOpenedFirstOfferSheet()) {
    return false;
  }

  // Enforce minimum 90s cooldown across sessionStorage and localStorage (most recent wins)
  const lastShownAt = readLastVignetteShownAt();
  if (lastShownAt > 0 && now - lastShownAt < vignetteConfig.cooldownSeconds * 1000) {
    return false;
  }

  // Require at least VIGNETTE_EVERY (12) scrolled videos since last reset
  if (swipesCount < vignetteConfig.swipeInterval) {
    return false;
  }

  if (hasActiveVignetteScript()) {
    return false;
  }

  return true;
}

export function injectVignetteScript(): boolean {
  if (typeof document === 'undefined') return false;
  if (isVignetteBlocked()) return false;
  if (hasActiveVignetteScript()) return false;

  const mountTarget = document.head || document.body || document.documentElement;
  if (!mountTarget) return false;

  resetVideoSwipesCount();
  writeLastVignetteShownAt(Date.now());

  const script = document.createElement('script');
  script.id = VIGNETTE_SCRIPT_ID;
  script.src = vignetteConfig.scriptSrc;
  script.async = true;
  script.dataset.zone = vignetteConfig.zoneId;
  script.setAttribute(VIGNETTE_SCRIPT_ATTR, '1');

  mountTarget.appendChild(script);
  return true;
}

/**
 * Single authoritative entry point for running Monetag Vignette (zone 12564007).
 * Enforces window.__HD_BLOCK_VIGNETTE__, window.__HD_OFFER_SHEET_OPEN__, modal/search/bio guards,
 * 90s initial delay (or first offer opened), 90s cooldown across storages, and 12-video swipe count.
 */
export function runVignetteIfAllowed(
  ctx: VignetteGuardContext,
  options: { countSwipe?: boolean } = {}
): boolean {
  if (!vignetteConfig.enabled) return false;
  if (isVignetteBlocked()) return false;
  if (ctx.isBioEntry || ctx.isSearching || ctx.isOfferSheetOpen || ctx.isOtherModalOpen) {
    return false;
  }

  const now = ctx.now ?? Date.now();
  const suppressUntil = readSuppressUntil();
  if (suppressUntil > now) {
    return false;
  }

  const swipesCount = options.countSwipe
    ? incrementVideoSwipesCount()
    : readVideoSwipesCount();

  if (!shouldTriggerVignette(swipesCount, { ...ctx, now })) {
    return false;
  }

  return injectVignetteScript();
}

export function recordVideoSwipeAndMaybeShowVignette(ctx: VignetteGuardContext): boolean {
  return runVignetteIfAllowed(ctx, { countSwipe: true });
}
