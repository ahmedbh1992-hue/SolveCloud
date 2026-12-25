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

const VIDEO_SWIPES_KEY = 'videoSwipesCount';
const LAST_VIGNETTE_AT_KEY = 'lastVignetteShownAt';
const LAST_VIGNETTE_SWIPE_KEY = 'lastVignetteSwipeCount';
const SESSION_STARTED_AT_KEY = 'vignetteSessionStartedAt';
const FIRST_OFFER_OPENED_KEY = 'vignetteFirstOfferOpened';
const INTERACTION_SUPPRESS_UNTIL_KEY = 'vignetteSuppressUntil';
const VIGNETTE_SCRIPT_ID = 'monetag-vignette-script';
const VIGNETTE_SCRIPT_ATTR = 'data-monetag-vignette';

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
    const existing = Number(sessionStorage.getItem(SESSION_STARTED_AT_KEY));
    if (Number.isFinite(existing) && existing > 0) return existing;
    sessionStorage.setItem(SESSION_STARTED_AT_KEY, String(Math.floor(now)));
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
    sessionStorage.setItem(FIRST_OFFER_OPENED_KEY, '1');
  } catch {
    // Ignore sessionStorage failures
  }
}

export function hasOpenedFirstOfferSheet(): boolean {
  try {
    return sessionStorage.getItem(FIRST_OFFER_OPENED_KEY) === '1';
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
    sessionStorage.setItem(INTERACTION_SUPPRESS_UNTIL_KEY, String(Math.floor(until)));
  } catch {
    // Ignore sessionStorage failures
  }
}

function readSuppressUntil(): number {
  try {
    const raw = Number(sessionStorage.getItem(INTERACTION_SUPPRESS_UNTIL_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

export function readVideoSwipesCount(): number {
  try {
    const raw = sessionStorage.getItem(VIDEO_SWIPES_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

export function incrementVideoSwipesCount(): number {
  const next = readVideoSwipesCount() + 1;
  try {
    sessionStorage.setItem(VIDEO_SWIPES_KEY, String(next));
  } catch {
    // Ignore sessionStorage failures
  }
  return next;
}

function readLastVignetteSwipeCount(): number {
  try {
    const raw = sessionStorage.getItem(LAST_VIGNETTE_SWIPE_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeLastVignetteSwipeCount(count: number): void {
  try {
    sessionStorage.setItem(LAST_VIGNETTE_SWIPE_KEY, String(Math.floor(count)));
  } catch {
    // Ignore sessionStorage failures
  }
}

export function readLastVignetteShownAt(): number {
  try {
    const rawLocal = localStorage.getItem(LAST_VIGNETTE_AT_KEY);
    const parsedLocal = Number(rawLocal);
    if (Number.isFinite(parsedLocal) && parsedLocal > 0) return parsedLocal;
  } catch {
    // Fall through to sessionStorage
  }

  try {
    const rawSession = sessionStorage.getItem(LAST_VIGNETTE_AT_KEY);
    const parsedSession = Number(rawSession);
    if (Number.isFinite(parsedSession) && parsedSession > 0) return parsedSession;
  } catch {
    // Ignore sessionStorage failures
  }

  return 0;
}

export function writeLastVignetteShownAt(timestampMs: number): void {
  const val = String(Math.floor(timestampMs));
  try {
    localStorage.setItem(LAST_VIGNETTE_AT_KEY, val);
  } catch {
    // Ignore localStorage failures
  }
  try {
    sessionStorage.setItem(LAST_VIGNETTE_AT_KEY, val);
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
  swipesCount: number,
  ctx: VignetteGuardContext
): boolean {
  if (!vignetteConfig.enabled) return false;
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

  // Require at least VIGNETTE_EVERY (12) swipes overall and since the last ad
  const lastSwipeCount = readLastVignetteSwipeCount();
  if (swipesCount < vignetteConfig.swipeInterval) {
    return false;
  }
  if (lastSwipeCount > 0 && swipesCount - lastSwipeCount < vignetteConfig.swipeInterval) {
    return false;
  }

  // Enforce minimum 90s cooldown persisted in localStorage / sessionStorage
  const lastShownAt = readLastVignetteShownAt();
  if (lastShownAt > 0 && now - lastShownAt < vignetteConfig.cooldownSeconds * 1000) {
    return false;
  }

  // Defer the very first ad until 90s of session elapsed OR first offer sheet opened
  if (lastShownAt === 0) {
    const sessionStartedAt = readSessionStartedAt(now);
    const elapsedMs = now - sessionStartedAt;
    if (
      !hasOpenedFirstOfferSheet() &&
      elapsedMs < vignetteConfig.firstAdDelaySeconds * 1000
    ) {
      return false;
    }
  }

  if (hasActiveVignetteScript()) {
    return false;
  }

  return true;
}

export function injectVignetteScript(swipesCount?: number): boolean {
  if (typeof document === 'undefined') return false;
  if (hasActiveVignetteScript()) return false;

  const mountTarget = document.head || document.body || document.documentElement;
  if (!mountTarget) return false;

  const script = document.createElement('script');
  script.id = VIGNETTE_SCRIPT_ID;
  script.src = vignetteConfig.scriptSrc;
  script.async = true;
  script.dataset.zone = vignetteConfig.zoneId;
  script.setAttribute(VIGNETTE_SCRIPT_ATTR, '1');

  mountTarget.appendChild(script);
  writeLastVignetteShownAt(Date.now());
  if (typeof swipesCount === 'number' && swipesCount > 0) {
    writeLastVignetteSwipeCount(swipesCount);
  }
  return true;
}

export function recordVideoSwipeAndMaybeShowVignette(ctx: VignetteGuardContext): boolean {
  const swipesCount = incrementVideoSwipesCount();
  if (!shouldTriggerVignette(swipesCount, ctx)) {
    return false;
  }
  return injectVignetteScript(swipesCount);
}
