import { Crosshair, Globe, LayoutGrid, Loader2, MapPin } from 'lucide-react';
import type { Language } from '../types';

interface NearbyFloatingBarProps {
  lang: Language;
  locationLabel: string;
  isLocationFiltered: boolean;
  localCount: number;
  usingFallback: boolean;
  gpsLoading: boolean;
  onResetGlobal: () => void;
  onDetectExactGps: () => void;
  onSwitchToGrid: () => void;
}

export function NearbyFloatingBar({
  lang,
  locationLabel,
  isLocationFiltered,
  localCount,
  usingFallback,
  gpsLoading,
  onResetGlobal,
  onDetectExactGps,
  onSwitchToGrid,
}: NearbyFloatingBarProps) {
  return (
    <div className="pointer-events-none fixed top-[58px] inset-x-0 z-30 lg:ps-[220px] px-3 sm:px-4">
      <div className="pointer-events-auto max-w-md mx-auto flex items-center justify-between gap-1.5 rounded-full bg-[#09090b]/75 backdrop-blur-md border border-white/15 px-2.5 py-1.5 shadow-lg shadow-black/40">
        {/* Active location badge */}
        <div className="flex items-center gap-1.5 min-w-0 text-[11px] font-medium text-zinc-100">
          {isLocationFiltered ? (
            <MapPin className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          <span className="truncate">
            {isLocationFiltered
              ? `${locationLabel}${
                  localCount > 0
                    ? ` (${localCount})`
                    : usingFallback
                    ? lang === 'ar'
                      ? ' · الكل'
                      : ' · All'
                    : ''
                }`
              : lang === 'ar'
              ? 'قريب مني · عالمي'
              : 'Nearby · Global'}
          </span>
        </div>

        {/* Quick actions: Global, Exact GPS, optional Grid toggle */}
        <div className="flex items-center gap-1 shrink-0">
          {isLocationFiltered && (
            <button
              type="button"
              onClick={onResetGlobal}
              className="inline-flex items-center gap-1 h-7 px-2 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-[10px] font-semibold text-emerald-200 transition-colors"
              title={lang === 'ar' ? 'التبديل إلى Global' : 'Switch to Global'}
            >
              <Globe className="w-3 h-3 shrink-0" />
              <span>{lang === 'ar' ? 'عالمي' : 'Global'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onDetectExactGps}
            disabled={gpsLoading}
            className="inline-flex items-center gap-1 h-7 px-2 rounded-full bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-60 border border-sky-400/35 text-[10px] font-semibold text-sky-200 transition-colors"
            title={lang === 'ar' ? 'تحديد الموقع بدقة GPS' : 'Refine with exact GPS'}
          >
            {gpsLoading ? (
              <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
            ) : (
              <Crosshair className="w-3 h-3 shrink-0" />
            )}
            <span className="hidden sm:inline">
              {gpsLoading
                ? lang === 'ar'
                  ? 'تحديد...'
                  : 'Locating...'
                : 'GPS'}
            </span>
          </button>

          <button
            type="button"
            onClick={onSwitchToGrid}
            aria-label={lang === 'ar' ? 'عرض الشبكة' : 'Grid View'}
            title={lang === 'ar' ? 'عرض الشبكة' : 'Grid View'}
            className="inline-flex items-center gap-1 h-7 px-2 rounded-full bg-white/[0.1] hover:bg-white/[0.18] border border-white/15 text-[10px] font-semibold text-white transition-colors"
          >
            <LayoutGrid className="w-3 h-3 shrink-0" />
            <span>{lang === 'ar' ? 'شبكة' : 'Grid'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
