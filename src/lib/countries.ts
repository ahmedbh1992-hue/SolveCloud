import type { CountryOption } from '../types';

// Global + 30 Arab & international countries (31 total)
export const COUNTRIES: CountryOption[] = [
  { code: 'GLOBAL', flag: '🌍', nameAr: 'عالمي', nameEn: 'Global' },
  { code: 'MA', flag: '🇲🇦', nameAr: 'المغرب', nameEn: 'Morocco' },
  { code: 'SA', flag: '🇸🇦', nameAr: 'السعودية', nameEn: 'Saudi Arabia' },
  { code: 'AE', flag: '🇦🇪', nameAr: 'الإمارات', nameEn: 'UAE' },
  { code: 'EG', flag: '🇪🇬', nameAr: 'مصر', nameEn: 'Egypt' },
  { code: 'DZ', flag: '🇩🇿', nameAr: 'الجزائر', nameEn: 'Algeria' },
  { code: 'TN', flag: '🇹🇳', nameAr: 'تونس', nameEn: 'Tunisia' },
  { code: 'KW', flag: '🇰🇼', nameAr: 'الكويت', nameEn: 'Kuwait' },
  { code: 'QA', flag: '🇶🇦', nameAr: 'قطر', nameEn: 'Qatar' },
  { code: 'BH', flag: '🇧🇭', nameAr: 'البحرين', nameEn: 'Bahrain' },
  { code: 'OM', flag: '🇴🇲', nameAr: 'عُمان', nameEn: 'Oman' },
  { code: 'JO', flag: '🇯🇴', nameAr: 'الأردن', nameEn: 'Jordan' },
  { code: 'IQ', flag: '🇮🇶', nameAr: 'العراق', nameEn: 'Iraq' },
  { code: 'LB', flag: '🇱🇧', nameAr: 'لبنان', nameEn: 'Lebanon' },
  { code: 'PS', flag: '🇵🇸', nameAr: 'فلسطين', nameEn: 'Palestine' },
  { code: 'LY', flag: '🇱🇾', nameAr: 'ليبيا', nameEn: 'Libya' },
  { code: 'YE', flag: '🇾🇪', nameAr: 'اليمن', nameEn: 'Yemen' },
  { code: 'SD', flag: '🇸🇩', nameAr: 'السودان', nameEn: 'Sudan' },
  { code: 'SY', flag: '🇸🇾', nameAr: 'سوريا', nameEn: 'Syria' },
  { code: 'MR', flag: '🇲🇷', nameAr: 'موريتانيا', nameEn: 'Mauritania' },
  { code: 'US', flag: '🇺🇸', nameAr: 'الولايات المتحدة', nameEn: 'United States' },
  { code: 'GB', flag: '🇬🇧', nameAr: 'المملكة المتحدة', nameEn: 'United Kingdom' },
  { code: 'FR', flag: '🇫🇷', nameAr: 'فرنسا', nameEn: 'France' },
  { code: 'DE', flag: '🇩🇪', nameAr: 'ألمانيا', nameEn: 'Germany' },
  { code: 'ES', flag: '🇪🇸', nameAr: 'إسبانيا', nameEn: 'Spain' },
  { code: 'IT', flag: '🇮🇹', nameAr: 'إيطاليا', nameEn: 'Italy' },
  { code: 'CA', flag: '🇨🇦', nameAr: 'كندا', nameEn: 'Canada' },
  { code: 'AU', flag: '🇦🇺', nameAr: 'أستراليا', nameEn: 'Australia' },
  { code: 'NL', flag: '🇳🇱', nameAr: 'هولندا', nameEn: 'Netherlands' },
  { code: 'CH', flag: '🇨🇭', nameAr: 'سويسرا', nameEn: 'Switzerland' },
  { code: 'SE', flag: '🇸🇪', nameAr: 'السويد', nameEn: 'Sweden' },
  { code: 'NO', flag: '🇳🇴', nameAr: 'النرويج', nameEn: 'Norway' },
  { code: 'TR', flag: '🇹🇷', nameAr: 'تركيا', nameEn: 'Turkey' },
  { code: 'BR', flag: '🇧🇷', nameAr: 'البرازيل', nameEn: 'Brazil' },
  { code: 'IN', flag: '🇮🇳', nameAr: 'الهند', nameEn: 'India' },
  { code: 'JP', flag: '🇯🇵', nameAr: 'اليابان', nameEn: 'Japan' },
];

export function getCountryByCode(code: string): CountryOption {
  return COUNTRIES.find((c) => c.code === code) || COUNTRIES[0];
}

export function findCountryByCode(code: string): CountryOption | undefined {
  const normalized = String(code || '').toUpperCase().trim();
  return COUNTRIES.find((c) => c.code === normalized);
}

export function resolveSafeCountryCode(raw?: string | null): string {
  const normalized = String(raw || '').toUpperCase().trim();
  if (/^[A-Z]{2}$/.test(normalized)) return normalized;
  return 'GLOBAL';
}

const TIMEZONE_TO_COUNTRY: Record<string, string> = {
  'Africa/Casablanca': 'MA',
  'Africa/El_Aaiun': 'MA',
  'Asia/Riyadh': 'SA',
  'Asia/Dubai': 'AE',
  'Africa/Cairo': 'EG',
  'Africa/Algiers': 'DZ',
  'Africa/Tunis': 'TN',
  'Asia/Kuwait': 'KW',
  'Asia/Qatar': 'QA',
  'Asia/Bahrain': 'BH',
  'Asia/Muscat': 'OM',
  'Asia/Amman': 'JO',
  'Asia/Baghdad': 'IQ',
  'Asia/Beirut': 'LB',
  'Asia/Gaza': 'PS',
  'Asia/Hebron': 'PS',
  'Africa/Tripoli': 'LY',
  'Asia/Aden': 'YE',
  'Africa/Khartoum': 'SD',
  'Asia/Damascus': 'SY',
  'Africa/Nouakchott': 'MR',
  'Europe/London': 'GB',
  'Europe/Paris': 'FR',
  'Europe/Berlin': 'DE',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Zurich': 'CH',
  'Europe/Stockholm': 'SE',
  'Europe/Oslo': 'NO',
  'Europe/Istanbul': 'TR',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Los_Angeles': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Sao_Paulo': 'BR',
  'Australia/Sydney': 'AU',
  'Asia/Kolkata': 'IN',
  'Asia/Tokyo': 'JP',
};

const VIEWER_COUNTRY_STORAGE_KEY = 'solvereels_viewer_country_v1';
const VIEWER_COUNTRY_TTL_MS = 24 * 60 * 60 * 1000;

export function inferCountryFromBrowser(): string {
  try {
    const cachedRaw = localStorage.getItem(VIEWER_COUNTRY_STORAGE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as { code?: string; ts?: number };
      if (parsed?.code && parsed?.ts && Date.now() - parsed.ts < VIEWER_COUNTRY_TTL_MS) {
        return resolveSafeCountryCode(parsed.code);
      }
    }
  } catch {
    // Ignore storage errors
  }

  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_TO_COUNTRY[tz]) {
      return TIMEZONE_TO_COUNTRY[tz];
    }
  } catch {
    // Ignore Intl errors
  }

  try {
    const lang = navigator.language || '';
    const parts = lang.split(/[-_]/);
    if (parts.length >= 2) {
      const region = parts[1].toUpperCase();
      if (/^[A-Z]{2}$/.test(region)) return region;
    }
  } catch {
    // Ignore navigator errors
  }

  return 'GLOBAL';
}

export async function fetchViewerCountryCode(): Promise<string> {
  try {
    const cachedRaw = localStorage.getItem(VIEWER_COUNTRY_STORAGE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as { code?: string; ts?: number };
      if (parsed?.code && parsed?.ts && Date.now() - parsed.ts < VIEWER_COUNTRY_TTL_MS) {
        return resolveSafeCountryCode(parsed.code);
      }
    }
  } catch {
    // Ignore storage errors
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch('https://api.country.is/', {
      method: 'GET',
      signal: controller.signal,
    });
    if (res.ok) {
      const data = (await res.json()) as { country?: string };
      const code = resolveSafeCountryCode(data?.country);
      if (code !== 'GLOBAL') {
        try {
          localStorage.setItem(
            VIEWER_COUNTRY_STORAGE_KEY,
            JSON.stringify({ code, ts: Date.now() })
          );
        } catch {
          // Ignore storage errors
        }
        return code;
      }
    }
  } catch {
    // Network/CORS blocked: fall back to browser timezone/locale
  } finally {
    window.clearTimeout(timeoutId);
  }

  return inferCountryFromBrowser();
}

