import { useEffect, useState } from 'react';
import { X, Save, Loader2 } from 'lucide-react';
import type { Language, ReelPost, TrendItem } from '../types';
import { formatDealCode } from '../lib/dealCode';

interface TrendEditorModalProps {
  open: boolean;
  lang: Language;
  editingTrend: TrendItem | null;
  availableReels: ReelPost[];
  nextOrder: number;
  onClose: () => void;
  onSave: (item: TrendItem) => Promise<void>;
}

const DEFAULT_CATEGORIES: Array<{ value: string; ar: string; en: string }> = [
  { value: 'Tech', ar: 'تقنية', en: 'Tech' },
  { value: 'Home', ar: 'منزل', en: 'Home' },
  { value: 'Beauty', ar: 'جمال', en: 'Beauty' },
  { value: 'Pets', ar: 'حيوانات أليفة', en: 'Pets' },
  { value: 'Office', ar: 'مكتب', en: 'Office' },
  { value: 'Fitness', ar: 'رياضة', en: 'Fitness' },
  { value: 'Auto', ar: 'سيارة', en: 'Auto' },
  { value: 'Creator', ar: 'تصوير', en: 'Creator' },
  { value: 'General', ar: 'عام', en: 'General' },
];

export function TrendEditorModal({
  open,
  lang,
  editingTrend,
  availableReels,
  nextOrder,
  onClose,
  onSave,
}: TrendEditorModalProps) {
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [descriptionEn, setDescriptionEn] = useState('');
  const [category, setCategory] = useState('Tech');
  const [estimatedPrice, setEstimatedPrice] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [linkedDealId, setLinkedDealId] = useState('');
  const [amazonUrl, setAmazonUrl] = useState('');
  const [aliexpressUrl, setAliexpressUrl] = useState('');
  const [jumiaUrl, setJumiaUrl] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [isFeatured, setIsFeatured] = useState(false);
  const [order, setOrder] = useState(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingTrend) {
      setTitleAr(editingTrend.titleAr || '');
      setTitleEn(editingTrend.titleEn || '');
      setDescriptionAr(
        editingTrend.descriptionAr ||
          (/[\u0600-\u06FF]/.test(editingTrend.description || '')
            ? editingTrend.description || ''
            : '')
      );
      setDescriptionEn(
        editingTrend.descriptionEn ||
          (!/[\u0600-\u06FF]/.test(editingTrend.description || '')
            ? editingTrend.description || ''
            : '')
      );
      setCategory(editingTrend.category || 'Tech');
      setEstimatedPrice(editingTrend.estimatedPrice || '');
      setImageUrl(editingTrend.imageUrl || '');
      setLinkedDealId(editingTrend.linkedDealId || '');
      setAmazonUrl(editingTrend.amazonUrl || '');
      setAliexpressUrl(editingTrend.aliexpressUrl || '');
      setJumiaUrl(editingTrend.jumiaUrl || '');
      setIsActive(editingTrend.isActive !== false);
      setIsFeatured(Boolean(editingTrend.isFeatured));
      setOrder(typeof editingTrend.order === 'number' ? editingTrend.order : 1);
    } else {
      setTitleAr('');
      setTitleEn('');
      setDescriptionAr('');
      setDescriptionEn('');
      setCategory('Tech');
      setEstimatedPrice('');
      setImageUrl('');
      setLinkedDealId('');
      setAmazonUrl('');
      setAliexpressUrl('');
      setJumiaUrl('');
      setIsActive(true);
      setIsFeatured(false);
      setOrder(nextOrder);
    }
    setError('');
    setSaving(false);
  }, [open, editingTrend, nextOrder]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleAr.trim() && !titleEn.trim()) {
      setError(
        lang === 'ar'
          ? 'يرجى إدخال اسم المنتج بالعربية أو الإنجليزية.'
          : 'Please enter a product title in Arabic or English.'
      );
      return;
    }
    setSaving(true);
    setError('');
    try {
      const cleanDescAr = descriptionAr.trim();
      const cleanDescEn = descriptionEn.trim();
      await onSave({
        id: editingTrend?.id || '',
        titleAr: titleAr.trim() || titleEn.trim(),
        titleEn: titleEn.trim() || titleAr.trim(),
        description: cleanDescAr || cleanDescEn,
        descriptionAr: cleanDescAr,
        descriptionEn: cleanDescEn,
        category: category.trim() || 'General',
        estimatedPrice: estimatedPrice.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
        linkedDealId: linkedDealId.trim() || undefined,
        amazonUrl: amazonUrl.trim() || undefined,
        aliexpressUrl: aliexpressUrl.trim() || undefined,
        jumiaUrl: jumiaUrl.trim() || undefined,
        isActive,
        isFeatured,
        order: Number.isFinite(Number(order)) ? Number(order) : 99,
        views: editingTrend?.views ?? 0,
        clicks: editingTrend?.clicks ?? 0,
        createdAt: editingTrend?.createdAt,
      });
      onClose();
    } catch {
      setError(
        lang === 'ar' ? 'تعذر حفظ العنصر، حاول مجدداً.' : 'Could not save trend item.'
      );
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[40px] rounded-xl bg-white/[0.04] border border-white/10 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-400/60 transition-colors';

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        aria-label={
          editingTrend
            ? lang === 'ar'
              ? 'تعديل الترند'
              : 'Edit Trend'
            : lang === 'ar'
            ? 'إضافة ترند جديد'
            : 'Add Trend'
        }
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl bg-zinc-900 border border-white/15 shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <h2 className="text-base font-bold text-white">
            {editingTrend
              ? lang === 'ar'
                ? 'تعديل عنصر الترند'
                : 'Edit Trend Item'
              : lang === 'ar'
              ? 'إضافة ترند جديد'
              : 'Add New Trend'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-zinc-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-4 space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'الاسم بالعربية' : 'Title (Arabic)'}
              </span>
              <input
                type="text"
                dir="rtl"
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                placeholder="مثال: سماعات بلوتوث لاسلكية"
                className={inputClass}
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'الاسم بالإنجليزية' : 'Title (English)'}
              </span>
              <input
                type="text"
                dir="ltr"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="e.g. Wireless Bluetooth Earbuds"
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'الوصف بالعربية (سطران)' : 'Description (Arabic)'}
              </span>
              <textarea
                rows={3}
                dir="rtl"
                value={descriptionAr}
                onChange={(e) => setDescriptionAr(e.target.value)}
                placeholder="وصف مختصر يوضح فائدة المنتج بالعربية..."
                className="w-full rounded-xl bg-white/[0.04] border border-white/10 p-3 text-sm text-zinc-100 placeholder:text-zinc-500 text-start focus:outline-none focus:border-rose-400/60"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'الوصف بالإنجليزية (سطران)' : 'Description (English)'}
              </span>
              <textarea
                rows={3}
                dir="ltr"
                value={descriptionEn}
                onChange={(e) => setDescriptionEn(e.target.value)}
                placeholder="Short 2-line summary in English..."
                className="w-full rounded-xl bg-white/[0.04] border border-white/10 p-3 text-sm text-zinc-100 placeholder:text-zinc-500 text-start focus:outline-none focus:border-rose-400/60"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'الفئة' : 'Category'}
              </span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {DEFAULT_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value} className="bg-zinc-900">
                    {lang === 'ar' ? cat.ar : cat.en}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'السعر التقريبي' : 'Estimated Price'}
              </span>
              <input
                type="text"
                value={estimatedPrice}
                onChange={(e) => setEstimatedPrice(e.target.value)}
                placeholder="$15 – $39"
                className={inputClass}
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'الترتيب' : 'Order'}
              </span>
              <input
                type="number"
                min={0}
                value={order}
                onChange={(e) => setOrder(Number(e.target.value) || 0)}
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'رابط الصورة (اختياري)' : 'Image URL (optional)'}
              </span>
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                dir="ltr"
                className={inputClass}
              />
            </label>
            <label className="space-y-1">
              <span className="text-zinc-300 font-medium">
                {lang === 'ar' ? 'ربط بفيديو/عرض من التطبيق' : 'Link to App Video Deal'}
              </span>
              <select
                value={linkedDealId}
                onChange={(e) => setLinkedDealId(e.target.value)}
                className={inputClass}
              >
                <option value="" className="bg-zinc-900">
                  {lang === 'ar' ? '— بدون ربط —' : '— None —'}
                </option>
                {availableReels.map((r) => {
                  const code = formatDealCode(r.dealCode);
                  const title = (r.productTitle || r.caption || r.id).slice(0, 42);
                  return (
                    <option key={r.id} value={r.id} className="bg-zinc-900">
                      {code ? `${code} · ` : ''}
                      {title}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>

          <div className="space-y-2 pt-1 border-t border-white/10">
            <p className="text-[11px] text-zinc-400">
              {lang === 'ar'
                ? 'روابط المتاجر المخصصة (اختياري — إذا تُركت فارغة يُولَّد رابط بحث تلقائي باسم المنتج):'
                : 'Custom store URLs (optional — empty fields auto-generate search links):'}
            </p>
            <input
              type="url"
              value={amazonUrl}
              onChange={(e) => setAmazonUrl(e.target.value)}
              placeholder="Amazon URL (https://...)"
              dir="ltr"
              className={inputClass}
            />
            <input
              type="url"
              value={aliexpressUrl}
              onChange={(e) => setAliexpressUrl(e.target.value)}
              placeholder="AliExpress URL (https://...)"
              dir="ltr"
              className={inputClass}
            />
            <input
              type="url"
              value={jumiaUrl}
              onChange={(e) => setJumiaUrl(e.target.value)}
              placeholder="Jumia URL (https://...)"
              dir="ltr"
              className={inputClass}
            />
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-200">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="accent-rose-500 w-4 h-4 rounded"
              />
              <span>{lang === 'ar' ? 'مفعّل وظاهر للزوار' : 'Active (visible)'}</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-200">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
                className="accent-amber-400 w-4 h-4 rounded"
              />
              <span>{lang === 'ar' ? 'مميز (في المقدمة)' : 'Featured (pinned first)'}</span>
            </label>
          </div>

          {error && <p className="text-xs text-rose-400 font-medium">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 font-semibold"
            >
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] px-4 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-60 text-white font-semibold inline-flex items-center gap-1.5 shadow-md shadow-rose-500/20"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{lang === 'ar' ? 'حفظ' : 'Save'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
