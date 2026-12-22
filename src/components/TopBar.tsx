import { useState } from 'react';
import { Search, Share2, Globe, ChevronDown, X, Check, ShoppingBag } from 'lucide-react';
import type { Language } from '../types';
import { COUNTRIES, getCountryByCode } from '../lib/countries';
import { getTranslations } from '../lib/i18n';

interface TopBarProps {
  lang: Language;
  selectedCountry: string;
  onSelectCountry: (code: string) => void;
  onOpenSearch: () => void;
  onShareApp: () => void;
  onToggleLang: () => void;
  cartCount: number;
  onOpenCart: () => void;
  floatingOverVideo?: boolean;
}

export function TopBar({
  lang,
  selectedCountry,
  onSelectCountry,
  onOpenSearch,
  onShareApp,
  onToggleLang,
  cartCount,
  onOpenCart,
  floatingOverVideo = true,
}: TopBarProps) {
  const t = getTranslations(lang);
  const [countrySheetOpen, setCountrySheetOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');
  const currentCountry = getCountryByCode(selectedCountry);

  const filteredCountries = COUNTRIES.filter((c) => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.nameAr.toLowerCase().includes(q) ||
      c.nameEn.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q)
    );
  });

  return (
    <>
      <header
        className={`z-30 flex items-center justify-between gap-2 px-3 sm:px-5 h-14 pt-safe transition-colors ${
          floatingOverVideo
            ? 'fixed top-0 left-0 right-0 lg:left-[220px] rtl:lg:left-0 rtl:lg:right-[220px] bg-gradient-to-b from-black/80 via-black/45 to-transparent'
            : 'sticky top-0 bg-[#0B0B0F]/95 backdrop-blur-md border-b border-white/10'
        }`}
      >
        {/* Brand mark (mobile only — desktop shows in side rail) */}
        <div className="flex items-center gap-2 shrink-0 lg:hidden">
          <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
            Solve<span className="text-[#FF3B5C]">Reels</span>
          </span>
        </div>

        {/* Country filter selector */}
        <button
          type="button"
          onClick={() => setCountrySheetOpen(true)}
          aria-label={t.allCountries}
          className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl bg-black/50 hover:bg-black/70 border border-white/15 backdrop-blur-md text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0"
        >
          <Globe className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
          <span className="max-w-[96px] sm:max-w-[140px] truncate">
            {currentCountry.flag} {lang === 'ar' ? currentCountry.nameAr : currentCountry.nameEn}
          </span>
          <ChevronDown className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
        </button>

        {/* Functional utility actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label={t.search}
            title={t.search}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-black/50 hover:bg-black/70 border border-white/15 backdrop-blur-md text-white transition-colors"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={t.cartTitle}
            title={t.cartTitle}
            className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-black/50 hover:bg-black/70 border border-white/15 backdrop-blur-md text-white transition-colors"
          >
            <ShoppingBag className="w-4 h-4" />
            {cartCount > 0 && (
              <span className="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FF3B5C] text-[10px] font-mono font-bold text-white flex items-center justify-center leading-none">
                {cartCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onShareApp}
            aria-label={t.shareApp}
            title={t.shareApp}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-black/50 hover:bg-black/70 border border-white/15 backdrop-blur-md text-white transition-colors"
          >
            <Share2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            aria-label="Toggle language"
            className="min-h-[40px] px-2.5 flex items-center justify-center rounded-xl bg-black/50 hover:bg-black/70 border border-white/15 backdrop-blur-md text-xs font-semibold text-white transition-colors whitespace-nowrap"
          >
            {t.switchLang}
          </button>
        </div>
      </header>

      {/* Country Filter Sheet (30 Countries + Global) */}
      {countrySheetOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fade-in"
          onClick={() => setCountrySheetOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-[#14141B] border border-white/10 rounded-t-3xl sm:rounded-2xl max-h-[82vh] flex flex-col animate-sheet-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <div>
                <h2 className="text-base font-semibold text-white">{t.allCountries}</h2>
                <p className="text-xs text-zinc-400">
                  {lang === 'ar'
                    ? 'عالمي + 30 دولة عربية وعالمية'
                    : 'Global + 30 Arab & international countries'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCountrySheetOpen(false)}
                aria-label={t.close}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl hover:bg-white/10 text-zinc-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-white/10">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={countrySearch}
                  onChange={(e) => setCountrySearch(e.target.value)}
                  placeholder={lang === 'ar' ? 'ابحث عن دولة...' : 'Filter country...'}
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl py-2.5 ps-9 pe-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF3B5C]"
                />
              </div>
            </div>

            <div className="overflow-y-auto p-3 grid grid-cols-1 gap-1">
              {filteredCountries.map((country) => {
                const active = selectedCountry === country.code;
                return (
                  <button
                    key={country.code}
                    type="button"
                    onClick={() => {
                      onSelectCountry(country.code);
                      setCountrySheetOpen(false);
                      setCountrySearch('');
                    }}
                    className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm transition-colors ${
                      active
                        ? 'bg-[#FF3B5C]/15 text-white font-semibold'
                        : 'text-zinc-200 hover:bg-white/5'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="text-lg leading-none">{country.flag}</span>
                      <span>{lang === 'ar' ? country.nameAr : country.nameEn}</span>
                      <span className="text-xs text-zinc-500 font-mono">{country.code}</span>
                    </span>
                    {active && <Check className="w-4 h-4 text-[#FF3B5C]" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
