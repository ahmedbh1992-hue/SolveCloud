import type { DeviceInfo, DeviceType, Language } from '../types';

const DEVICE_ID_KEY = 'solvereels_device_id';
const DEVICE_REGISTERED_KEY = 'solvereels_device_registered';

function generateDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID().replace(/-/g, '').toLowerCase();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch {
    // Fallback below
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^[a-z0-9]{12,64}$/.test(existing)) {
      return existing;
    }
    const created = generateDeviceId();
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return generateDeviceId();
  }
}

export function getDeviceAuthEmail(deviceId?: string): string {
  const id = (deviceId || getOrCreateDeviceId()).replace(/[^a-z0-9]/gi, '').slice(0, 20).toLowerCase();
  return `dev-${id}@device.solvereels.app`;
}

export function isDeviceEmail(email?: string | null): boolean {
  return !!email && email.toLowerCase().endsWith('@device.solvereels.app');
}

export function isDeviceRegistered(): boolean {
  try {
    return localStorage.getItem(DEVICE_REGISTERED_KEY) === '1';
  } catch {
    return false;
  }
}

export function markDeviceRegistered(registered = true): void {
  try {
    if (registered) {
      localStorage.setItem(DEVICE_REGISTERED_KEY, '1');
    } else {
      localStorage.removeItem(DEVICE_REGISTERED_KEY);
    }
  } catch {
    // Storage unavailable
  }
}

function detectOS(ua: string, maxTouchPoints: number): string {
  if (/iPhone|iPod/i.test(ua)) return 'iOS';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return 'iPadOS';
  if (/Android/i.test(ua)) return 'Android';
  if (/Windows NT/i.test(ua)) return 'Windows';
  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Unknown OS';
}

function detectBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\/|Opera/i.test(ua)) return 'Opera';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/Firefox|FxiOS/i.test(ua)) return 'Firefox';
  if (/Chrome|CriOS/i.test(ua) && !/Edg\//i.test(ua)) return 'Chrome';
  if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) return 'Safari';
  return 'Browser';
}

function detectDeviceType(ua: string, maxTouchPoints: number): DeviceType {
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return 'tablet';
  if (/Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    return 'tablet';
  }
  if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone|BlackBerry|IEMobile/i.test(ua)) {
    return 'mobile';
  }
  if (typeof window !== 'undefined' && window.innerWidth > 0 && window.innerWidth <= 640 && maxTouchPoints > 0) {
    return 'mobile';
  }
  return 'desktop';
}

function buildDeviceModelLabel(
  ua: string,
  deviceType: DeviceType,
  os: string,
  lang: Language
): string {
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua) || os === 'iPadOS') return 'iPad';
  if (/Pixel/i.test(ua)) return 'Google Pixel';
  if (/SM-[A-Z0-9]+/i.test(ua)) return 'Samsung Galaxy';
  if (os === 'Android') {
    if (deviceType === 'tablet') return lang === 'ar' ? 'جهاز لوحي أندرويد' : 'Android Tablet';
    return lang === 'ar' ? 'هاتف أندرويد' : 'Android Phone';
  }
  if (os === 'Windows') return lang === 'ar' ? 'حاسوب Windows' : 'Windows PC';
  if (os === 'macOS') return 'Mac';
  if (os === 'ChromeOS') return 'Chromebook';
  if (os === 'Linux') return lang === 'ar' ? 'حاسوب Linux' : 'Linux PC';
  if (deviceType === 'mobile') return lang === 'ar' ? 'هاتف ذكي' : 'Mobile Phone';
  if (deviceType === 'tablet') return lang === 'ar' ? 'جهاز لوحي' : 'Tablet';
  return lang === 'ar' ? 'حاسوب مكتبي' : 'Desktop';
}

export function detectDevice(lang: Language = 'ar'): DeviceInfo {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0;
  const deviceId = getOrCreateDeviceId();
  const deviceType = detectDeviceType(ua, maxTouchPoints);
  const os = detectOS(ua, maxTouchPoints);
  const browser = detectBrowser(ua);
  const model = buildDeviceModelLabel(ua, deviceType, os, lang);
  const screen =
    typeof window !== 'undefined' && window.screen
      ? `${window.screen.width}×${window.screen.height}`
      : '';

  return {
    deviceId,
    shortId: deviceId.slice(0, 6).toUpperCase(),
    deviceType,
    os,
    browser,
    model,
    label: `${model} • ${os} • ${browser}`,
    screen,
    isTouch: maxTouchPoints > 0,
  };
}
