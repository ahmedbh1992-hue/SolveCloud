import { useMemo } from 'react';
import { Search, ChevronDown } from 'lucide-react';
import type { Language, LocationFilter } from '../types';
import { COUNTRIES } from '../lib/countries';
import { getCitiesByCountry, getNeighborhoodsByCity } from '../data/locations';
import { getTranslations } from '../lib/i18n';

interface TopBarProps {
  lang: Language;
  locationFilter: LocationFilter;
  onChangeLocation: (next: LocationFilter) => void;
  onOpenSearch: () => void;
  floatingOverVideo?: boolean;
}

export function TopBar({
  lang,
  locationFilter,
  onChangeLocation,
  onOpenSearch,
  floatingOverVideo = true,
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
          Solve<span className="text-rose-500">Reels</span>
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

      {/* Search button only */}
      <button
        type="button"
        onClick={onOpenSearch}
        aria-label={t.search}
        title={t.search}
        className="h-9 w-9 sm:h-10 sm:w-10 shrink-0 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 backdrop-blur-md text-zinc-100 transition-colors focus:outline-none focus:border-white/25"
      >
        <Search className="w-4 h-4" />
      </button>
    </header>
  );
}
