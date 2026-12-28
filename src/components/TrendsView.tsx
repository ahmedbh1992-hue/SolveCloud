import { useMemo, useState } from 'react';
import {
  TrendingUp,
  Search,
  ExternalLink,
  Play,
  Plus,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Sparkles,
  Database,
  Tag,
  MousePointerClick,
  Flame,
} from 'lucide-react';
import type { Language, ReelPost, TrendItem } from '../types';
import {
  mergeMissingSeedTrends,
  resolveTrendStoreLinks,
  resolveTrendText,
  sortTrendsByMode,
  type TrendMetric,
  type TrendSortMode,
} from '../services/trendService';
import { formatCompactNumber } from '../lib/i18n';
import { suppressVignetteBriefly } from '../lib/monetagVignette';
import { formatDealCode } from '../lib/dealCode';
import { getReelCoverUrl } from '../lib/videoUrl';
import { TrendEditorModal } from './TrendEditorModal';

interface TrendsViewProps {
  trends: TrendItem[];
  reels: ReelPost[];
  lang: Language;
  isAdmin: boolean;
  trendsSource: 'firestore' | 'seed' | 'local';
  onSaveTrend: (item: TrendItem) => Promise<void>;
  onDeleteTrend: (id: string) => Promise<void>;
  onSeedTrends: () => Promise<void>;
  onWatchDeal: (dealId: string) => void;
  onToggleLang?: () => void;
  onTrackMetric?: (id: string, metric: TrendMetric) => void;
}

const CATEGORY_LABELS: Record<string, { ar: string; en: string }> = {
  ALL: { ar: 'الكل', en: 'All' },
  Tech: { ar: 'تقنية', en: 'Tech' },
  Home: { ar: 'منزل', en: 'Home' },
  Beauty: { ar: 'جمال', en: 'Beauty' },
  Pets: { ar: 'حيوانات أليفة', en: 'Pets' },
  Office: { ar: 'مكتب', en: 'Office' },
  Fitness: { ar: 'رياضة', en: 'Fitness' },
  Auto: { ar: 'سيارة', en: 'Auto' },
  Creator: { ar: 'تصوير', en: 'Creator' },
  General: { ar: 'عام', en: 'General' },
};

const QUICK_KEYWORDS_AR = [
  'الكل',
  'سماعات بلوتوث',
  'مقلاة هوائية',
  'ساعة ذكية',
  'قطط',
  'شاحن سريع',
  'LED',
];
const QUICK_KEYWORDS_EN = [
  'All',
  'Earbuds',
  'Air Fryer',
  'Smart Watch',
  'Cat House',
  'Charger',
  'LED',
];

export function TrendsView({
  trends,
  reels,
  lang,
  isAdmin,
  trendsSource,
  onSaveTrend,
  onDeleteTrend,
  onSeedTrends,
  onWatchDeal,
  onToggleLang,
  onTrackMetric,
}: TrendsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [sortMode, setSortMode] = useState<TrendSortMode>('featured');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTrend, setEditingTrend] = useState<TrendItem | null>(null);
  const [seeding, setSeeding] = useState(false);

  const pageDir: 'rtl' | 'ltr' = lang === 'ar' ? 'rtl' : 'ltr';

  const visibleTrends = useMemo(
    () => (isAdmin ? trends : trends.filter((item) => item.isActive !== false)),
    [trends, isAdmin]
  );

  const missingSeedCount = useMemo(
    () => (isAdmin ? mergeMissingSeedTrends(trends).added.length : 0),
    [trends, isAdmin]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of visibleTrends) {
      if (item.category) set.add(item.category);
    }
    return ['ALL', ...Array.from(set)];
  }, [visibleTrends]);

  const filteredTrends = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = visibleTrends.filter((item) => {
      if (selectedCategory !== 'ALL' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        item.titleAr.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        (item.descriptionAr || '').toLowerCase().includes(q) ||
        (item.descriptionEn || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
    return sortTrendsByMode(matched, sortMode);
  }, [visibleTrends, selectedCategory, searchQuery, sortMode]);

  const quickKeywords = lang === 'ar' ? QUICK_KEYWORDS_AR : QUICK_KEYWORDS_EN;

  const handleQuickKeyword = (kw: string) => {
    if (kw === 'الكل' || kw === 'All') {
      setSearchQuery('');
      setSelectedCategory('ALL');
      return;
    }
    setSelectedCategory('ALL');
    setSearchQuery((prev) => (prev === kw ? '' : kw));
  };

  const handleSeedClick = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      await onSeedTrends();
    } finally {
      setSeeding(false);
    }
  };

  const getCategoryLabel = (cat: string) =>
    CATEGORY_LABELS[cat]?.[lang] || cat;

  return (
    <div
      dir={pageDir}
      className="min-h-[100dvh] bg-[#09090b] text-zinc-100 lg:ps-[220px] pb-24"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-5 space-y-6">
        {/* Header */}
        <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
          <div className="space-y-1.5 text-start">
            <h1 className="text-2xl sm:text-3xl font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-6 h-6 text-rose-500 shrink-0" />
              <span>{lang === 'ar' ? 'المنتجات الرائجة' : 'Trending Products'}</span>
            </h1>
            <p className="text-sm text-zinc-400 max-w-xl">
              {lang === 'ar'
                ? 'أكثر المنتجات طلباً وبحثاً باستمرار مع روابط مقارنة سريعة عبر Amazon وAliExpress وJumia ومقاطع فيديو حقيقية.'
                : 'Evergreen high-demand products with quick shopping links across Amazon, AliExpress, and Jumia plus linked deal reels.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-zinc-400 absolute top-1/2 -translate-y-1/2 start-3.5" />
              <input
                type="text"
                dir={pageDir}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  lang === 'ar' ? 'ابحث في الترندات...' : 'Search trends...'
                }
                className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl ps-10 pe-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 text-start focus:outline-none focus:border-white/25 transition-colors"
              />
            </div>

            {onToggleLang && (
              <button
                type="button"
                onClick={onToggleLang}
                aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
                className="min-h-[40px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-bold tracking-wide text-zinc-100 transition-colors whitespace-nowrap"
              >
                {lang === 'ar' ? 'EN' : 'AR'}
              </button>
            )}

            {isAdmin && (
              <>
                {(trendsSource !== 'firestore' || missingSeedCount > 0) && (
                  <button
                    type="button"
                    onClick={handleSeedClick}
                    disabled={seeding}
                    className="min-h-[40px] px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-60 border border-sky-400/35 text-xs font-semibold text-sky-200 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Database className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {seeding
                        ? lang === 'ar'
                          ? 'جاري الحفظ...'
                          : 'Seeding...'
                        : missingSeedCount > 0 && trendsSource === 'firestore'
                        ? lang === 'ar'
                          ? `إضافة الجديد (${missingSeedCount})`
                          : `Sync New (${missingSeedCount})`
                        : lang === 'ar'
                        ? 'رفع للقاعدة'
                        : 'Seed DB'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingTrend(null);
                    setEditorOpen(true);
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap shadow-md shadow-rose-500/20 transition-all"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>{lang === 'ar' ? 'إضافة ترند' : 'Add Trend'}</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Quick Keywords Bar */}
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            {quickKeywords.map((kw) => {
              const isAll = kw === 'الكل' || kw === 'All';
              const active = isAll
                ? !searchQuery && selectedCategory === 'ALL'
                : searchQuery.toLowerCase() === kw.toLowerCase();
              return (
                <button
                  key={kw}
                  type="button"
                  onClick={() => handleQuickKeyword(kw)}
                  className={`min-h-[34px] px-3 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                    active
                      ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                      : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-zinc-300'
                  }`}
                >
                  {kw}
                </button>
              );
            })}
          </div>

          {/* Category Filter Chips + Sort Control */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 flex-1 min-w-0">
              {categories.map((cat) => {
                const active = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[34px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                      active
                        ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-sm shadow-rose-500/20'
                        : 'bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-300'
                    }`}
                  >
                    {getCategoryLabel(cat)}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 ms-auto">
              <div
                role="group"
                aria-label={lang === 'ar' ? 'ترتيب الترندات' : 'Sort trends'}
                className="inline-flex items-center rounded-xl bg-white/[0.04] border border-white/10 p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setSortMode('featured')}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                    sortMode === 'featured'
                      ? 'bg-rose-500/25 text-rose-100 border border-rose-400/40'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span>{lang === 'ar' ? 'مميز' : 'Featured'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSortMode('most_viewed')}
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                    sortMode === 'most_viewed'
                      ? 'bg-sky-500/25 text-sky-100 border border-sky-400/40'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <Flame className="w-3 h-3 shrink-0" />
                  <span>{lang === 'ar' ? 'الأكثر رواجاً' : 'Most Viewed'}</span>
                </button>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 text-[11px] text-zinc-400 font-mono tabular-nums shrink-0">
                {filteredTrends.length}
              </span>
            </div>
          </div>
        </div>

        {/* Trends Grid */}
        {filteredTrends.length === 0 ? (
          <div className="text-center py-16 space-y-3">
            <p className="text-sm text-zinc-400">
              {lang === 'ar'
                ? 'لا توجد منتجات مطابقة لبحثك حالياً.'
                : 'No trending products match your search.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('ALL');
              }}
              className="min-h-[38px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-semibold text-white"
            >
              {lang === 'ar' ? 'عرض جميع الترندات' : 'Show all trends'}
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {filteredTrends.map((item) => {
              const { title, titleDir, description, descriptionDir } = resolveTrendText(
                item,
                lang
              );
              const links = resolveTrendStoreLinks(item, lang);
              const linkedReel = item.linkedDealId
                ? reels.find((r) => r.id === item.linkedDealId) || null
                : null;
              const displayImage =
                item.imageUrl || (linkedReel ? getReelCoverUrl(linkedReel) || '' : '');

              return (
                <article
                  key={item.id}
                  dir={pageDir}
                  onClick={() => onTrackMetric?.(item.id, 'views')}
                  className={`rounded-2xl border bg-zinc-900/70 backdrop-blur-sm overflow-hidden flex flex-col cursor-pointer transition-colors ${
                    item.isActive === false
                      ? 'border-amber-400/35 opacity-75'
                      : item.isFeatured
                      ? 'border-rose-400/30 hover:border-rose-400/50'
                      : 'border-white/10 hover:border-white/20'
                  }`}
                >
                  {/* Optional image banner (never broken or blank) */}
                  {displayImage ? (
                    <div className="relative h-40 bg-zinc-950 overflow-hidden">
                      <img
                        src={displayImage}
                        alt={title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-zinc-900/90 via-transparent to-black/30" />
                      <div className="absolute top-2.5 start-2.5 flex items-center gap-1.5">
                        {item.isFeatured && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>{lang === 'ar' ? 'مميز' : 'Featured'}</span>
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full bg-black/70 border border-white/15 text-[10px] font-medium text-zinc-100">
                          {getCategoryLabel(item.category)}
                        </span>
                        {isAdmin && item.isActive === false && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/80 text-[10px] font-semibold text-black">
                            {lang === 'ar' ? 'مخفي' : 'Hidden'}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="px-4 pt-4 flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.isFeatured && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/35 text-rose-200 text-[10px] font-bold">
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>{lang === 'ar' ? 'مميز' : 'Featured'}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[10px] font-medium text-zinc-300">
                          <Tag className="w-2.5 h-2.5 text-zinc-400" />
                          <span>{getCategoryLabel(item.category)}</span>
                        </span>
                        {isAdmin && item.isActive === false && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/40 text-[10px] font-semibold text-amber-200">
                            {lang === 'ar' ? 'مخفي' : 'Hidden'}
                          </span>
                        )}
                      </div>

                      {item.estimatedPrice && (
                        <span
                          dir="ltr"
                          className="text-xs font-mono font-bold text-emerald-300 shrink-0"
                        >
                          {item.estimatedPrice}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Body */}
                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <h2
                          dir={titleDir}
                          className="text-base font-bold text-white leading-snug text-start flex-1"
                        >
                          {title}
                        </h2>
                        {displayImage && item.estimatedPrice && (
                          <span
                            dir="ltr"
                            className="text-xs font-mono font-bold text-emerald-300 shrink-0 pt-0.5"
                          >
                            {item.estimatedPrice}
                          </span>
                        )}
                      </div>
                      <p
                        dir={descriptionDir}
                        className="text-xs text-zinc-400 leading-relaxed line-clamp-2 text-start"
                      >
                        {description}
                      </p>
                    </div>

                    {/* Store Comparison Links + Linked Video */}
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <div className="grid grid-cols-3 gap-1.5" dir="ltr">
                        <a
                          href={links.amazonUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            e.stopPropagation();
                            suppressVignetteBriefly(15000);
                            onTrackMetric?.(item.id, 'clicks');
                          }}
                          className="min-h-[36px] px-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <span>Amazon</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                        <a
                          href={links.aliexpressUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            e.stopPropagation();
                            suppressVignetteBriefly(15000);
                            onTrackMetric?.(item.id, 'clicks');
                          }}
                          className="min-h-[36px] px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <span>AliExpress</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                        <a
                          href={links.jumiaUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => {
                            e.stopPropagation();
                            suppressVignetteBriefly(15000);
                            onTrackMetric?.(item.id, 'clicks');
                          }}
                          className="min-h-[36px] px-2 rounded-xl bg-orange-500/15 hover:bg-orange-500/25 border border-orange-400/35 text-orange-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap"
                        >
                          <span>Jumia</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>

                      {linkedReel && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTrackMetric?.(item.id, 'views');
                            onWatchDeal(linkedReel.id);
                          }}
                          className="w-full min-h-[38px] px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Play className="w-3.5 h-3.5 fill-rose-400 text-rose-400 shrink-0" />
                          <span>
                            {lang === 'ar' ? 'مشاهدة الفيديو' : 'Watch Reel'}
                          </span>
                          {formatDealCode(linkedReel.dealCode) && (
                            <span
                              dir="ltr"
                              className="text-[10px] font-mono text-sky-300"
                            >
                              {formatDealCode(linkedReel.dealCode)}
                            </span>
                          )}
                        </button>
                      )}

                      {/* Admin-only metrics & quick management strip */}
                      {isAdmin && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex flex-wrap items-center justify-between gap-1.5 pt-1"
                        >
                          <div className="flex items-center gap-2 text-[10px] font-mono tabular-nums text-zinc-400">
                            <span
                              title={lang === 'ar' ? 'المشاهدات' : 'Views'}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/10"
                            >
                              <Eye className="w-3 h-3 text-sky-300 shrink-0" />
                              <span>{formatCompactNumber(item.views || 0)}</span>
                            </span>
                            <span
                              title={lang === 'ar' ? 'نقرات المتاجر' : 'Store clicks'}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/10"
                            >
                              <MousePointerClick className="w-3 h-3 text-emerald-300 shrink-0" />
                              <span>{formatCompactNumber(item.clicks || 0)}</span>
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTrend(item);
                                setEditorOpen(true);
                              }}
                              title={lang === 'ar' ? 'تعديل' : 'Edit'}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[10px] text-zinc-200"
                            >
                              <Pencil className="w-3 h-3 shrink-0" />
                              <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void onSaveTrend({
                                  ...item,
                                  isActive: item.isActive === false,
                                })
                              }
                              title={
                                item.isActive === false
                                  ? lang === 'ar'
                                    ? 'إظهار'
                                    : 'Show'
                                  : lang === 'ar'
                                  ? 'إخفاء'
                                  : 'Hide'
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[10px] text-zinc-200"
                            >
                              {item.isActive === false ? (
                                <>
                                  <Eye className="w-3 h-3 text-emerald-400 shrink-0" />
                                  <span>{lang === 'ar' ? 'إظهار' : 'Show'}</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3 h-3 text-amber-400 shrink-0" />
                                  <span>{lang === 'ar' ? 'إخفاء' : 'Hide'}</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteTrend(item.id)}
                              title={lang === 'ar' ? 'حذف' : 'Delete'}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-[10px] text-rose-200"
                            >
                              <Trash2 className="w-3 h-3 shrink-0" />
                              <span>{lang === 'ar' ? 'حذف' : 'Delete'}</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {isAdmin && (
        <TrendEditorModal
          open={editorOpen}
          lang={lang}
          editingTrend={editingTrend}
          availableReels={reels}
          nextOrder={trends.length + 1}
          onClose={() => {
            setEditorOpen(false);
            setEditingTrend(null);
          }}
          onSave={onSaveTrend}
        />
      )}
    </div>
  );
}
