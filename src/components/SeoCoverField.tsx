import React, { useEffect, useRef, useState } from 'react';
import {
  Image as ImageIcon,
  Upload,
  X,
  Link2,
  Loader2,
  RefreshCw,
  Check,
  AlertCircle,
} from 'lucide-react';
import type { Language } from '../types';
import { uploadToCloudinary } from '../lib/cloudinary';
import { sanitizeExternalUrl } from '../lib/linkVerifier';
import { compressImageFileToDataUrl, resolveSeoCover } from '../lib/seoCover';

interface SeoCoverFieldProps {
  lang: Language;
  manualImage: string;
  linkImage: string;
  extracting: boolean;
  extractFailed?: boolean;
  onManualImageChange: (url: string) => void;
  onLinkImageChange: (url: string) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SeoCoverField({
  lang,
  manualImage,
  linkImage,
  extracting,
  extractFailed = false,
  onManualImageChange,
  onLinkImageChange,
  onToast,
}: SeoCoverFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [directUrlDraft, setDirectUrlDraft] = useState('');
  const [manualBroken, setManualBroken] = useState(false);
  const [linkBroken, setLinkBroken] = useState(false);

  useEffect(() => {
    setManualBroken(false);
  }, [manualImage]);

  useEffect(() => {
    setLinkBroken(false);
  }, [linkImage]);

  const active = resolveSeoCover(manualImage, linkImage);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast(
        lang === 'ar' ? 'اختر ملف صورة صالحاً فقط.' : 'Please choose a valid image file.',
        'error'
      );
      return;
    }
    setUploading(true);
    try {
      // Try Cloudinary first, then gracefully fall back to compact compressed Base64
      let finalUrl = '';
      try {
        const res = await uploadToCloudinary(file, 'image', undefined, { lang });
        finalUrl = res.secureUrl;
      } catch {
        finalUrl = await compressImageFileToDataUrl(file);
      }
      if (!finalUrl) {
        throw new Error('Empty image');
      }
      onManualImageChange(finalUrl);
      setDirectUrlDraft('');
      onToast(lang === 'ar' ? 'تمت إضافة صورة الغلاف' : 'Cover image added');
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'تعذر رفع الصورة'
          : 'Could not upload image',
        'error'
      );
    } finally {
      setUploading(false);
    }
  };

  const handleApplyDirectUrl = () => {
    const safe = sanitizeExternalUrl(directUrlDraft.trim());
    if (!safe) {
      onToast(
        lang === 'ar'
          ? 'أدخل رابط صورة صحيحاً يبدأ بـ https://'
          : 'Enter a valid https:// image URL',
        'error'
      );
      return;
    }
    onManualImageChange(safe);
    setDirectUrlDraft('');
  };

  const activeBadgeLabel =
    active.coverImageSource === 'manual'
      ? lang === 'ar'
        ? 'المستخدمة: يدوية'
        : 'Active: Manual'
      : active.coverImageSource === 'link'
      ? lang === 'ar'
        ? 'المستخدمة: من الرابط'
        : 'Active: Link'
      : lang === 'ar'
      ? 'المستخدمة: بدون صورة'
      : 'Active: None';

  const showExtractionFailedNotice =
    !extracting && extractFailed && !linkImage && !manualImage;

  return (
    <div className="space-y-2.5 rounded-xl bg-white/[0.03] border border-white/10 p-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5">
          <ImageIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
          <span>{lang === 'ar' ? 'صورة الغلاف (صورة واحدة فقط)' : 'Cover Image (single)'}</span>
        </label>
        <span
          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border leading-none whitespace-nowrap ${
            active.coverImageSource === 'manual'
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : active.coverImageSource === 'link'
              ? 'bg-sky-500/10 border-sky-400/30 text-sky-200'
              : 'bg-white/[0.04] border-white/10 text-zinc-400'
          }`}
        >
          {activeBadgeLabel}
        </span>
      </div>

      {/* Hidden single image file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Extracting state */}
      {extracting && (
        <div className="flex items-center gap-2 text-[11px] text-zinc-400 px-2.5 py-2 rounded-xl bg-black/30 border border-white/10">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400 shrink-0" />
          <span>
            {lang === 'ar'
              ? 'جارٍ استخراج صورة الغلاف من الرابط...'
              : 'Extracting cover image from link...'}
          </span>
        </div>
      )}

      {/* Clear message when auto-extraction fails (e.g. AliExpress / CORS blocked) */}
      {showExtractionFailedNotice && (
        <div className="flex items-start gap-2 text-[11px] text-amber-200 px-2.5 py-2 rounded-xl bg-amber-500/10 border border-amber-400/25 leading-relaxed">
          <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
          <span>
            {lang === 'ar'
              ? 'لم نتمكن من سحب الصورة تلقائياً، أضف صورة واحدة يدوياً'
              : "Couldn't fetch an image automatically — please add a single image manually."}
          </span>
        </div>
      )}

      {/* Extracted image preview from Link */}
      {!extracting && linkImage && !linkBroken && (
        <div className="flex items-center gap-2.5 rounded-xl bg-sky-500/[0.07] border border-sky-400/25 p-2">
          <img
            src={linkImage}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setLinkBroken(true)}
            className="w-16 h-12 rounded-lg object-cover bg-zinc-950 border border-white/10 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-[11px] font-medium text-sky-200 truncate">
              {lang === 'ar' ? 'صورة مستخرجة من الرابط' : 'Extracted from Link'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onManualImageChange('');
                  onToast(
                    lang === 'ar' ? 'سيتم استخدام صورة الرابط' : 'Using extracted link image',
                    'info'
                  );
                }}
                className={`h-6 px-2 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 border transition-colors ${
                  active.coverImageSource === 'link'
                    ? 'bg-sky-500/30 border-sky-400/50 text-white'
                    : 'bg-white/[0.06] hover:bg-sky-500/20 border-white/15 text-sky-200'
                }`}
              >
                <Check className="w-3 h-3 shrink-0" />
                <span>{lang === 'ar' ? 'استخدام صورة الرابط' : 'Use Link Image'}</span>
              </button>
              <button
                type="button"
                onClick={() => onLinkImageChange('')}
                className="h-6 px-2 rounded-lg bg-white/[0.06] hover:bg-rose-500/20 border border-white/10 text-[10px] font-medium text-zinc-300 hover:text-rose-200 inline-flex items-center gap-1 transition-colors"
              >
                <X className="w-3 h-3 shrink-0" />
                <span>{lang === 'ar' ? 'مسح' : 'Clear'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual single image picker / preview */}
      {manualImage && !manualBroken ? (
        <div className="flex items-center gap-2.5 rounded-xl bg-black/35 border border-emerald-500/25 p-2">
          <img
            src={manualImage}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setManualBroken(true)}
            className="w-16 h-12 rounded-lg object-cover bg-zinc-950 border border-white/10 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1.5">
            <p className="text-[11px] font-medium text-emerald-200 truncate">
              {lang === 'ar'
                ? 'صورة مضافة يدوياً (الأولوية الأعلى)'
                : 'Manual cover (highest priority)'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="h-6 px-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-[10px] font-medium text-zinc-100 inline-flex items-center gap-1 disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3 shrink-0" />
                <span>{lang === 'ar' ? 'استبدال' : 'Replace'}</span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={() => onManualImageChange('')}
                className="h-6 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[10px] font-medium text-rose-200 inline-flex items-center gap-1 disabled:opacity-50"
              >
                <X className="w-3 h-3 shrink-0" />
                <span>{lang === 'ar' ? 'إزالة' : 'Remove'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {manualBroken && manualImage && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-amber-200 bg-amber-500/10 border border-amber-400/25 rounded-lg px-2.5 py-1.5">
              <span>
                {lang === 'ar'
                  ? 'تعذر تحميل رابط الصورة اليدوية.'
                  : 'Could not load the manual image URL.'}
              </span>
              <button
                type="button"
                onClick={() => onManualImageChange('')}
                className="text-amber-100 underline shrink-0"
              >
                {lang === 'ar' ? 'إزالة' : 'Remove'}
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Upload className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>
                {uploading
                  ? lang === 'ar'
                    ? 'جارٍ المعالجة...'
                    : 'Processing...'
                  : lang === 'ar'
                  ? 'رفع صورة'
                  : 'Upload Image'}
              </span>
            </button>

            <div className="flex-1 min-w-0 flex items-center gap-1.5">
              <div className="relative flex-1 min-w-0">
                <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-2.5 pointer-events-none" />
                <input
                  type="url"
                  dir="ltr"
                  value={directUrlDraft}
                  onChange={(e) => setDirectUrlDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleApplyDirectUrl();
                    }
                  }}
                  placeholder={
                    lang === 'ar' ? 'أو الصق رابط صورة مباشر...' : 'Or paste direct image URL...'
                  }
                  className="w-full h-9 bg-black/35 border border-white/10 rounded-xl ps-8 pe-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
              </div>
              {directUrlDraft.trim() && (
                <button
                  type="button"
                  onClick={handleApplyDirectUrl}
                  className="h-9 px-2.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/35 text-xs font-medium text-emerald-200 whitespace-nowrap shrink-0"
                >
                  {lang === 'ar' ? 'تطبيق' : 'Use'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
