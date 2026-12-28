import { useMemo } from 'react';
import { Search, ChevronDown, MapPin } from 'lucide-react';
import type { Language, LocationFilter } from '../types';
import { COUNTRIES } from '../lib/countries';
import { getCitiesByCountry, getNeighborhoodsByCity } from '../data/locations';
import { getTranslations } from '../lib/i18n';

interface TopBarProps {
  lang: Language;
  locationFilter: LocationFilter;
  onChangeLocation: (next: LocationFilter) => void;
  onOpenSearch: () => void;
  onActivateNearby?: () => void;
  isNearbyActive?: boolean;
  floatingOverVideo?: boolean;
  backToSearchCode?: string | null;
  highlightSearch?: boolean;
  showSearchHint?: boolean;
  onToggleLang?: () => void;
}

export function TopBar({
  lang,
  locationFilter,
  onChangeLocation,
  onOpenSearch,
  onActivateNearby,
  isNearbyActive = false,
  floatingOverVideo = true,
  backToSearchCode = null,
  highlightSearch = false,
  showSearchHint = false,
  onToggleLang,
}: TopBarProps) {
  const t = getTranslations(lang);

  const cities = useMemo(
    () => (locationFilter.country !== 'GLOBAL' ? getCitiesByCountry(locationFilter.country) : []),
    [locationFilter.country]
  );

  const neighborhoods = useMemo(
    () =>
      locationFilter.country !== 'GLOBAL' && locationFilter.city !== 'ALL'
        ? getNeighborhoodsByCity(locationFilter.country, locationFilter.city)
        : [],
    [locationFilter.country, locationFilter.city]
  );

  const cityDisabled = cities.length === 0;
  const neighborhoodDisabled = neighborhoods.length === 0;

  const selectBase =
    'w-full h-9 sm:h-10 appearance-none rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.07] backdrop-blur-md text-[11px] sm:text-xs font-medium ps-2 sm:ps-2.5 pe-5 sm:pe-6 truncate transition-colors focus:outline-none focus:border-white/25';

  return (
    <header
      className={`z-30 flex items-center gap-1.5 sm:gap-2 px-2 sm:px-5 h-14 pt-safe transition-colors max-w-full ${
        floatingOverVideo
          ? 'fixed top-0 left-0 right-0 lg:left-[220px] rtl:lg:left-0 rtl:lg:right-[220px] bg-[#09090b]/55 backdrop-blur-md border-b border-white/10'
          : 'sticky top-0 bg-[#09090b]/80 backdrop-blur-md border-b border-white/10'
      }`}
    >
      {/* Brand mark on wider screens (hidden on narrow mobile so 3 selects never clip) */}
      <div className="hidden md:flex lg:hidden items-center shrink-0 me-1">
        <span className="text-base font-bold tracking-tight text-white whitespace-nowrap">
          {lang === 'ar' ? (
            <>
              همزات <span className="text-rose-500">وصفقات</span>
            </>
          ) : (
            <>
              Hot<span className="text-rose-500">Deals</span>
            </>
          )}
        </span>
      </div>

      {/* 3 separate horizontal location selects: Country | City | Neighborhood */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2 flex-1 min-w-0 max-w-2xl">
        {/* Country */}
        <div className="relative min-w-0">
          <select
            value={locationFilter.country}
            aria-label={lang === 'ar' ? 'الدولة' : 'Country'}
            onChange={(e) => {
              onChangeLocation({
                country: e.target.value,
                city: 'ALL',
                neighborhood: 'ALL',
              });
            }}
            className={`${selectBase} text-zinc-100 cursor-pointer`}
          >
            <option value="GLOBAL" className="bg-zinc-900 text-zinc-100">
              {lang === 'ar' ? 'عالمي' : 'Global'}
            </option>
            {COUNTRIES.filter((c) => c.code !== 'GLOBAL').map((c) => (
              <option key={c.code} value={c.code} className="bg-zinc-900 text-zinc-100">
                {lang === 'ar' ? c.nameAr : c.nameEn}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-1.5" />
        </div>

        {/* City */}
        <div className="relative min-w-0">
          <select
            value={cityDisabled ? 'ALL' : locationFilter.city}
            disabled={cityDisabled}
            aria-label={lang === 'ar' ? 'المدينة' : 'City'}
            onChange={(e) => {
              onChangeLocation({
                country: locationFilter.country,
                city: e.target.value,
                neighborhood: 'ALL',
              });
            }}
            className={`${selectBase} ${
              cityDisabled
                ? 'text-zinc-500 cursor-not-allowed opacity-70 hover:bg-white/[0.04]'
                : 'text-zinc-100 cursor-pointer'
            }`}
          >
            <option value="ALL" className="bg-zinc-900 text-zinc-100">
              {lang === 'ar' ? 'المدينة' : 'City'}
            </option>
            {cities.map((city) => (
              <option key={city.id} value={city.id} className="bg-zinc-900 text-zinc-100">
                {lang === 'ar' ? city.nameAr : city.nameEn}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-1.5" />
        </div>

        {/* Neighborhood */}
        <div className="relative min-w-0">
          <select
            value={neighborhoodDisabled ? 'ALL' : locationFilter.neighborhood}
            disabled={neighborhoodDisabled}
            aria-label={lang === 'ar' ? 'الحي' : 'Neighborhood'}
            onChange={(e) => {
              onChangeLocation({
                country: locationFilter.country,
                city: locationFilter.city,
                neighborhood: e.target.value,
              });
            }}
            className={`${selectBase} ${
              neighborhoodDisabled
                ? 'text-zinc-500 cursor-not-allowed opacity-70 hover:bg-white/[0.04]'
                : 'text-zinc-100 cursor-pointer'
            }`}
          >
            <option value="ALL" className="bg-zinc-900 text-zinc-100">
              {lang === 'ar' ? 'الحي' : 'Area'}
            </option>
            {neighborhoods.map((nb) => (
              <option key={nb.id} value={nb.id} className="bg-zinc-900 text-zinc-100">
                {lang === 'ar' ? nb.nameAr : nb.nameEn}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-1.5" />
        </div>
      </div>

      {/* Quick Nearby button (preserves Nearby / location feed access from TopBar) */}
      {onActivateNearby && (
        <button
          type="button"
          onClick={onActivateNearby}
          aria-pressed={isNearbyActive}
          aria-label={lang === 'ar' ? 'قريب مني' : 'Nearby'}
          title={lang === 'ar' ? 'عروض قريبة من موقعك' : 'Filter offers near you'}
          className={`h-9 sm:h-10 px-2 sm:px-2.5 shrink-0 inline-flex items-center justify-center gap-1 rounded-xl border backdrop-blur-md text-[11px] sm:text-xs font-semibold transition-colors focus:outline-none ${
            isNearbyActive
              ? 'bg-rose-500/25 border-rose-400/60 text-rose-100'
              : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/10 text-zinc-200'
          }`}
        >
          <MapPin className={`w-3.5 h-3.5 shrink-0 ${isNearbyActive ? 'text-rose-300' : 'text-rose-400'}`} />
          <span className="hidden sm:inline whitespace-nowrap">
            {lang === 'ar' ? 'قريب مني' : 'Nearby'}
          </span>
        </button>
      )}

      {/* Compact EN / AR language toggle button directly beside Search */}
      {onToggleLang && (
        <button
          type="button"
          onClick={onToggleLang}
          aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
          title={lang === 'ar' ? 'Switch to English (EN)' : 'التبديل إلى العربية (AR)'}
          className="h-9 sm:h-10 px-2 sm:px-2.5 shrink-0 inline-flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 backdrop-blur-md text-[11px] sm:text-xs font-bold font-mono tracking-wide text-zinc-100 transition-colors focus:outline-none focus:border-white/25"
        >
          {lang === 'ar' ? 'EN' : 'AR'}
        </button>
      )}

      {/* Search / Back to search button */}
      <div className="relative shrink-0">
        {backToSearchCode && floatingOverVideo ? (
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label={lang === 'ar' ? 'العودة للبحث' : 'Back to search'}
            title={lang === 'ar' ? 'العودة للبحث' : 'Back to search'}
            className="h-9 sm:h-10 px-2.5 sm:px-3 shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 backdrop-blur-md text-rose-100 text-[11px] sm:text-xs font-semibold transition-colors focus:outline-none focus:border-rose-300/60"
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline whitespace-nowrap">
              {lang === 'ar' ? 'عودة للبحث' : 'Search'}
            </span>
            <span dir="ltr" className="font-mono tabular-nums text-[10px] sm:text-[11px] text-rose-200">
              #{backToSearchCode}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label={t.search}
            title={t.search}
            className={`h-9 w-9 sm:h-10 sm:w-10 shrink-0 flex items-center justify-center rounded-xl border backdrop-blur-md text-zinc-100 transition-colors focus:outline-none focus:border-white/25 ${
              highlightSearch
                ? 'bg-rose-500/20 border-rose-400/80 animate-search-hint'
                : 'bg-white/[0.06] hover:bg-white/[0.1] border-white/10'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
        )}

        {showSearchHint && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none select-none absolute top-full mt-1.5 end-0 z-40 px-2 py-1 rounded-lg bg-zinc-900/95 backdrop-blur-md border border-rose-400/40 text-[11px] font-semibold text-white whitespace-nowrap shadow-xl shadow-black/50"
          >
            <span
              aria-hidden="true"
              className="absolute -top-1 end-3 w-2 h-2 rotate-45 bg-zinc-900/95 border-l border-t border-rose-400/40"
            />
            <span>{lang === 'ar' ? 'اكتب الكود' : 'Enter code'}</span>
          </div>
        )}
      </div>
    </header>
  );
}
