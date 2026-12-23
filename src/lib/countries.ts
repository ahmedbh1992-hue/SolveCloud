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
