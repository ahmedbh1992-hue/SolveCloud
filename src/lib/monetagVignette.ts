export const vignetteConfig = {
  zoneId: '12564007',
  scriptSrc: 'https://n6wxm.com/vignette.min.js',
  enabled: true,
  swipeInterval: 5,
  cooldownSeconds: 120,
} as const;

const VIDEO_SWIPES_KEY = 'videoSwipesCount';
const LAST_VIGNETTE_AT_KEY = 'lastVignetteShownAt';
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

  if (swipesCount <= 0 || swipesCount % vignetteConfig.swipeInterval !== 0) {
    return false;
  }

  const now = ctx.now ?? Date.now();
  const lastShownAt = readLastVignetteShownAt();
  if (lastShownAt > 0 && now - lastShownAt < vignetteConfig.cooldownSeconds * 1000) {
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

  const script = document.createElement('script');
  script.id = VIGNETTE_SCRIPT_ID;
  script.src = vignetteConfig.scriptSrc;
  script.async = true;
  script.dataset.zone = vignetteConfig.zoneId;
  script.setAttribute(VIGNETTE_SCRIPT_ATTR, '1');

  mountTarget.appendChild(script);
  writeLastVignetteShownAt(Date.now());
  return true;
}

export function recordVideoSwipeAndMaybeShowVignette(ctx: VignetteGuardContext): boolean {
  const swipesCount = incrementVideoSwipesCount();
  if (!shouldTriggerVignette(swipesCount, ctx)) {
    return false;
  }
  return injectVignetteScript();
}
