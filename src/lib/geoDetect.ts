import type { Language, LocationFilter } from '../types';
import { getCitiesByCountry, getCountryLocation } from '../data/locations';
import {
  findCountryByCode,
  inferCountryFromBrowser,
  resolveSafeCountryCode,
} from './countries';

const AUTO_GEO_CACHE_KEY = 'solvereels_auto_geo_v1';
const MANUAL_LOCATION_KEY = 'solvereels_location_filter_v1';
const AUTO_GEO_TTL_MS = 24 * 60 * 60 * 1000;

export interface DetectedGeoInfo {
  country: string;
  city: string;
  neighborhood: string;
  cityLabel: string;
  countryLabel: string;
  source: 'edge-header' | 'ip-lookup' | 'browser' | 'gps' | 'fallback';
  ts: number;
}

function normalizePlaceName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

export function matchCityAndNeighborhood(
  countryCode: string,
  rawCity?: string,
  rawNeighborhood?: string
): { cityId: string; neighborhoodId: string } {
  if (!countryCode || countryCode === 'GLOBAL') {
    return { cityId: 'ALL', neighborhoodId: 'ALL' };
  }
  const cities = getCitiesByCountry(countryCode);
  if (cities.length === 0) {
    return { cityId: 'ALL', neighborhoodId: 'ALL' };
  }

  const cityNeedle = normalizePlaceName(rawCity || '');
  const nbNeedle = normalizePlaceName(rawNeighborhood || '');

  let matchedCity = cityNeedle
    ? cities.find((c) => {
        const en = normalizePlaceName(c.nameEn);
        const ar = normalizePlaceName(c.nameAr);
        const id = normalizePlaceName(c.id.replace(/_/g, ' '));
        return (
          en === cityNeedle ||
          ar === cityNeedle ||
          id === cityNeedle ||
          en.includes(cityNeedle) ||
          cityNeedle.includes(en) ||
          (ar.length > 1 && (ar.includes(cityNeedle) || cityNeedle.includes(ar)))
        );
      })
    : undefined;

  // Try finding city from neighborhood/locality name if city wasn't directly matched
  if (!matchedCity && nbNeedle) {
    matchedCity = cities.find((c) =>
      c.neighborhoods.some((nb) => {
        const en = normalizePlaceName(nb.nameEn);
        const ar = normalizePlaceName(nb.nameAr);
        return (
          en === nbNeedle ||
          ar === nbNeedle ||
          en.includes(nbNeedle) ||
          nbNeedle.includes(en)
        );
      })
    );
  }

  if (!matchedCity) {
    return { cityId: 'ALL', neighborhoodId: 'ALL' };
  }

  const matchedNb = nbNeedle
    ? matchedCity.neighborhoods.find((nb) => {
        const en = normalizePlaceName(nb.nameEn);
        const ar = normalizePlaceName(nb.nameAr);
        const id = normalizePlaceName(nb.id.replace(/_/g, ' '));
        return (
          en === nbNeedle ||
          ar === nbNeedle ||
          id === nbNeedle ||
          en.includes(nbNeedle) ||
          nbNeedle.includes(en) ||
          (ar.length > 1 && (ar.includes(nbNeedle) || nbNeedle.includes(ar)))
        );
      })
    : undefined;

  return {
    cityId: matchedCity.id,
    neighborhoodId: matchedNb?.id || 'ALL',
  };
}

export function readSavedManualLocation(): LocationFilter | null {
  try {
    const raw = localStorage.getItem(MANUAL_LOCATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocationFilter>;
    if (!parsed || typeof parsed.country !== 'string') return null;
    return {
      country: resolveSafeCountryCode(parsed.country),
      city: typeof parsed.city === 'string' && parsed.city ? parsed.city : 'ALL',
      neighborhood:
        typeof parsed.neighborhood === 'string' && parsed.neighborhood
          ? parsed.neighborhood
          : 'ALL',
    };
  } catch {
    return null;
  }
}

export function saveManualLocation(filter: LocationFilter): void {
  try {
    localStorage.setItem(MANUAL_LOCATION_KEY, JSON.stringify(filter));
  } catch {
    // Ignore storage errors
  }
}

export function readCachedAutoGeo(): DetectedGeoInfo | null {
  try {
    const raw = localStorage.getItem(AUTO_GEO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DetectedGeoInfo;
    if (!parsed || !parsed.country || !parsed.ts) return null;
    if (Date.now() - parsed.ts > AUTO_GEO_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedAutoGeo(info: DetectedGeoInfo): void {
  try {
    localStorage.setItem(AUTO_GEO_CACHE_KEY, JSON.stringify(info));
  } catch {
    // Ignore storage errors
  }
}

function buildDetectedGeo(
  rawCountry: string,
  rawCity: string,
  rawNeighborhood: string,
  source: DetectedGeoInfo['source']
): DetectedGeoInfo {
  const safeCountry = resolveSafeCountryCode(rawCountry);
  const supported = getCountryLocation(safeCountry);
  const countryOption = findCountryByCode(safeCountry);
  const { cityId, neighborhoodId } = supported
    ? matchCityAndNeighborhood(safeCountry, rawCity, rawNeighborhood)
    : { cityId: 'ALL', neighborhoodId: 'ALL' };

  const cityObj =
    supported && cityId !== 'ALL'
      ? supported.cities.find((c) => c.id === cityId)
      : undefined;

  return {
    country: safeCountry,
    city: cityId,
    neighborhood: neighborhoodId,
    cityLabel: cityObj?.nameEn || rawCity.trim() || '',
    countryLabel: countryOption?.nameEn || (safeCountry === 'GLOBAL' ? 'Global' : safeCountry),
    source,
    ts: Date.now(),
  };
}

export function formatDetectedGeoLabel(geo: DetectedGeoInfo | null, lang: Language): string {
  if (!geo || geo.country === 'GLOBAL') {
    return lang === 'ar' ? 'عالمي' : 'Global';
  }
  const countryOpt = findCountryByCode(geo.country);
  const countryName = countryOpt
    ? lang === 'ar'
      ? countryOpt.nameAr
      : countryOpt.nameEn
    : geo.countryLabel || geo.country;

  const cities = getCitiesByCountry(geo.country);
  const cityOpt = geo.city !== 'ALL' ? cities.find((c) => c.id === geo.city) : undefined;
  const cityName = cityOpt ? (lang === 'ar' ? cityOpt.nameAr : cityOpt.nameEn) : geo.cityLabel;

  if (cityName) {
    return `${cityName}, ${countryName}`;
  }
  return countryName;
}

/**
 * Auto-detects visitor country & city without forcing GPS permission:
 * 1. Cached localStorage value (24h TTL)
 * 2. /api/geo (Vercel/Cloudflare/App Engine headers or server IP fallback)
 * 3. Client HTTPS fallback (ipapi.co)
 * 4. Browser timezone / locale inference
 */
export async function detectUserLocation(forceRefresh = false): Promise<DetectedGeoInfo> {
  if (!forceRefresh) {
    const cached = readCachedAutoGeo();
    if (cached && cached.country !== 'GLOBAL') return cached;
  }

  // 1. Try /api/geo first
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch('/api/geo', { signal: controller.signal, cache: 'no-store' });
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        country?: string;
        city?: string;
        region?: string;
        source?: string;
      };
      const code = resolveSafeCountryCode(data?.country);
      if (code !== 'GLOBAL') {
        const geo = buildDetectedGeo(
          code,
          String(data?.city || ''),
          '',
          data?.source === 'edge-header' ? 'edge-header' : 'ip-lookup'
        );
        saveCachedAutoGeo(geo);
        return geo;
      }
    }
  } catch {
    // Continue to client HTTPS fallback
  }

  // 2. Client HTTPS fallback (ipapi.co)
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch('https://ipapi.co/json/', { signal: controller.signal });
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as { country_code?: string; city?: string };
      const code = resolveSafeCountryCode(data?.country_code);
      if (code !== 'GLOBAL') {
        const geo = buildDetectedGeo(code, String(data?.city || ''), '', 'ip-lookup');
        saveCachedAutoGeo(geo);
        return geo;
      }
    }
  } catch {
    // Continue to timezone/locale fallback
  }

  // 3. Browser timezone / locale inference (zero network dependency)
  const inferred = inferCountryFromBrowser();
  const geo = buildDetectedGeo(inferred, '', '', inferred !== 'GLOBAL' ? 'browser' : 'fallback');
  if (geo.country !== 'GLOBAL') {
    saveCachedAutoGeo(geo);
  }
  return geo;
}

/**
 * Optional user-triggered exact GPS lookup to refine City and Area/Neighborhood.
 */
export async function detectExactGpsLocation(): Promise<DetectedGeoInfo> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Geolocation unavailable');
  }

  const position = await new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000,
    });
  });

  const { latitude, longitude } = position.coords;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      String(latitude)
    )}&longitude=${encodeURIComponent(String(longitude))}&localityLanguage=en`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error('Reverse geocode failed');
    }
    const data = (await res.json()) as {
      countryCode?: string;
      city?: string;
      locality?: string;
      principalSubdivision?: string;
    };
    const countryCode = resolveSafeCountryCode(data?.countryCode);
    const cityRaw = data?.city || data?.principalSubdivision || '';
    const localityRaw =
      data?.locality && data.locality !== data.city ? data.locality : '';

    const geo = buildDetectedGeo(countryCode, cityRaw, localityRaw, 'gps');
    if (geo.country !== 'GLOBAL') {
      saveCachedAutoGeo(geo);
    }
    return geo;
  } finally {
    window.clearTimeout(timer);
  }
}
