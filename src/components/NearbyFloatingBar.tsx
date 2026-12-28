import { Crosshair, Globe, LayoutGrid, Loader2, MapPin } from 'lucide-react';
import type { Language } from '../types';

interface NearbyFloatingBarProps {
  lang: Language;
  locationLabel: string | null;
  isLocationFiltered: boolean;
  localCount: number;
  usingFallback: boolean;
  gpsLoading: boolean;
  onResetGlobal: () => void;
  onDetectExactGps: () => void;
  onSwitchToGrid: () => void;
}

/**
 * Compact translucent control strip displayed below the TopBar when Nearby
 * is in its default vertical Reels feed mode.
 * Provides quick location context, one-tap Global reset, optional Exact GPS,
 * and an optional Grid toggle for rapid browsing.
 */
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
  const labelText = isLocationFiltered && locationLabel
    ? lang === 'ar'
      ? `بالقرب منك: ${locationLabel}`
      : `Near you: ${locationLabel}`
    : lang === 'ar'
    ? 'قريب منك · عالمي'
    : 'Nearby · Global';

  return (
    <div className="fixed top-[calc(3.5rem+env(safe-area-inset-top,0px)+0.45rem)] left-0 right-0 lg:left-[220px] rtl:lg:left-0 rtl:lg:right-[220px] z-20 pointer-events-none px-2.5 sm:px-4">
      <div className="max-w-3xl mx-auto flex flex-col items-center gap-1.5">
        <div className="pointer-events-auto max-w-full flex flex-wrap items-center justify-center gap-1.5 rounded-2xl bg-[#09090b]/70 backdrop-blur-md border border-white/15 px-2.5 py-1.5 shadow-lg shadow-black/40">
          {/* Active city / area pill */}
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full max-w-[180px] sm:max-w-[240px] ${
              isLocationFiltered
                ? 'bg-rose-500/20 text-rose-100 border border-rose-400/35'
                : 'bg-white/[0.06] text-zinc-200 border border-white/10'
            }`}
          >
            {isLocationFiltered ? (
              <MapPin className="w-3 h-3 text-rose-400 shrink-0" />
            ) : (
              <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{labelText}</span>
            {isLocationFiltered && !usingFallback && (
              <span className="font-mono tabular-nums text-[10px] text-rose-200/90 shrink-0">
                ({localCount})
              </span>
            )}
          </span>

          {/* Quick Global switch */}
          {isLocationFiltered && (
            <button
              type="button"
              onClick={onResetGlobal}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[11px] font-semibold text-emerald-200 whitespace-nowrap transition-colors"
            >
              <Globe className="w-3 h-3 shrink-0" />
              <span>{lang === 'ar' ? 'عالمي' : 'Global'}</span>
            </button>
          )}

          {/* Optional Exact GPS */}
          <button
            type="button"
            onClick={onDetectExactGps}
            disabled={gpsLoading}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-60 border border-sky-400/35 text-[11px] font-semibold text-sky-200 whitespace-nowrap transition-colors"
          >
            {gpsLoading ? (
              <Loader2 className="w-3 h-3 shrink-0 animate-spin" />
            ) : (
              <Crosshair className="w-3 h-3 shrink-0" />
            )}
            <span>
              {gpsLoading
                ? lang === 'ar'
                  ? 'تحديد...'
                  : 'Locating...'
                : lang === 'ar'
                ? 'GPS دقيق'
                : 'Exact GPS'}
            </span>
          </button>

          {/* Optional Grid Toggle */}
          <button
            type="button"
            onClick={onSwitchToGrid}
            aria-label={lang === 'ar' ? 'عرض الشبكة المصغّر' : 'Switch to Grid view'}
            title={lang === 'ar' ? 'عرض الشبكة المصغّر' : 'Grid view'}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-[11px] font-semibold text-zinc-100 whitespace-nowrap transition-colors"
          >
            <LayoutGrid className="w-3 h-3 text-rose-300 shrink-0" />
            <span>{lang === 'ar' ? 'شبكة' : 'Grid'}</span>
          </button>
        </div>

        {/* Subtle notice when no exact local reels exist for the detected city/area */}
        {usingFallback && isLocationFiltered && locationLabel && (
          <div className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 backdrop-blur-md border border-amber-400/35 text-[10px] font-medium text-amber-100 shadow-md">
            <span>
              {lang === 'ar'
                ? `لا توجد عروض مطابقة تماماً في ${locationLabel} بعد — نعرض لك أقرب العروض المتاحة`
                : `No exact local reels in ${locationLabel} yet — showing nearest available deals`}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
