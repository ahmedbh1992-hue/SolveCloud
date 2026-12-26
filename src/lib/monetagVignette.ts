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

export function recordVideoSwipeAndMaybeShowVignette(ctx: VignetteGuardContext): boolean {
  const swipesCount = incrementVideoSwipesCount();
  if (!shouldTriggerVignette(swipesCount, ctx)) {
    return false;
  }
  return injectVignetteScript();
}
