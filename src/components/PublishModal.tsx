import React, { useMemo, useState } from 'react';
import {
  UploadCloud,
  ShieldCheck,
  AlertTriangle,
  Film,
  Image as ImageIcon,
  X,
  CheckCircle2,
} from 'lucide-react';
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import type { Language, ReelPost, UserProfile } from '../types';
import { COUNTRIES } from '../lib/countries';
import { uploadToCloudinary, type UploadProgressInfo } from '../lib/cloudinary';
import { sanitizeExternalUrl, verifyOfferLink } from '../lib/linkVerifier';
import {
  db,
  FREE_CLICKS_PER_POST,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { getTranslations } from '../lib/i18n';
import { PasswordAuthForm } from './PasswordAuthForm';

interface PublishModalProps {
  lang: Language;
  user: UserProfile | null;
  editingReel?: ReelPost | null;
  onRequireAuth: () => void;
  onPublished: (reel: ReelPost) => void;
  onCancel: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

const CATEGORIES = ['Tech', 'Beauty', 'Fashion', 'Apps', 'Finance', 'Lifestyle', 'Gaming', 'Education'];

export function PublishModal({
  lang,
  user,
  editingReel,
  onRequireAuth,
  onPublished,
  onCancel,
  onToast,
}: PublishModalProps) {
  const t = getTranslations(lang);
  const [caption, setCaption] = useState(editingReel?.caption || '');
  const [videoUrl, setVideoUrl] = useState(editingReel?.videoUrl || '');
  const [posterUrl, setPosterUrl] = useState(editingReel?.posterUrl || '');
  const [productImage, setProductImage] = useState(editingReel?.productImage || '');
  const [productTitle, setProductTitle] = useState(editingReel?.productTitle || '');
  const [productUrl, setProductUrl] = useState(editingReel?.productUrl || '');
  const [promoCode, setPromoCode] = useState(editingReel?.promoCode || '');
  const [country, setCountry] = useState(editingReel?.country || 'GLOBAL');
  const [category, setCategory] = useState(editingReel?.category || 'Tech');
  const [priceUsd, setPriceUsd] = useState(
    editingReel?.priceUsd ? String(editingReel.priceUsd) : ''
  );
  const [originalPriceUsd, setOriginalPriceUsd] = useState(
    editingReel?.originalPriceUsd ? String(editingReel.originalPriceUsd) : ''
  );
  const [stock, setStock] = useState(editingReel?.stock ? String(editingReel.stock) : '25');
  const [variantsText, setVariantsText] = useState(editingReel?.variants?.join(', ') || '');

  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [videoStats, setVideoStats] = useState<UploadProgressInfo | null>(null);
  const [videoFileSizeMb, setVideoFileSizeMb] = useState<number | null>(null);
  const [imageProgress, setImageProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const uploadAbortRef = React.useRef<AbortController | null>(null);

  const verification = useMemo(() => verifyOfferLink(productUrl), [productUrl]);

  if (!user) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-6 lg:ps-[220px] pb-24">
        <div className="max-w-md w-full bg-[#14141B] border border-white/10 rounded-2xl p-6 space-y-5">
          <div className="text-center space-y-2">
            <Film className="w-9 h-9 text-[#FF3B5C] mx-auto" />
            <h2 className="text-lg font-semibold text-white">{t.publishTitle}</h2>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              {lang === 'ar'
                ? 'سجّل الدخول أو أنشئ حساباً باسم المستخدم لنشر إعلان جديد أو تعديل إعلاناتك.'
                : 'Sign in or create an account with your username to publish or manage your ads.'}
            </p>
          </div>
          <PasswordAuthForm lang={lang} onSuccess={(msg) => onToast(msg)} />
        </div>
      </div>
    );
  }

  const handleCancelVideoUpload = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    uploadAbortRef.current?.abort();
  };

  const handleVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setErrorText('');
    setUploadError('');
    setVideoFileSizeMb(file.size / (1024 * 1024));
    setVideoStats({
      percent: 1,
      loadedBytes: 0,
      totalBytes: file.size,
      speedBytesPerSec: 0,
      etaSeconds: null,
    });
    setVideoProgress(1);

    const controller = new AbortController();
    uploadAbortRef.current = controller;

    try {
      const res = await uploadToCloudinary(file, 'video', setVideoProgress, {
        onDetailedProgress: setVideoStats,
        signal: controller.signal,
      });
      setVideoUrl(res.secureUrl);
      onToast(lang === 'ar' ? 'تم رفع الفيديو إلى Cloudinary بنجاح' : 'Video uploaded to Cloudinary');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onToast(lang === 'ar' ? 'تم إلغاء رفع الفيديو' : 'Video upload cancelled', 'info');
      } else {
        const msg = err instanceof Error ? err.message : 'Video upload failed';
        setUploadError(msg);
        setErrorText(msg);
        onToast(msg, 'error');
      }
    } finally {
      uploadAbortRef.current = null;
      setVideoProgress(null);
      setVideoStats(null);
      input.value = '';
    }
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setErrorText('');
    setUploadError('');
    setImageProgress(1);
    try {
      const res = await uploadToCloudinary(file, 'image', setImageProgress);
      setProductImage(res.secureUrl);
      if (!posterUrl) setPosterUrl(res.secureUrl);
      onToast(lang === 'ar' ? 'تم رفع صورة المنتج بنجاح' : 'Product image uploaded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image upload failed';
      setUploadError(msg);
      setErrorText(msg);
      onToast(msg, 'error');
    } finally {
      setImageProgress(null);
      input.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');

    const rawVideo = videoUrl.trim();
    const safeVideoUrl = sanitizeExternalUrl(rawVideo);
    if (!rawVideo || !safeVideoUrl) {
      setErrorText(
        lang === 'ar'
          ? 'يرجى رفع فيديو أو لصق رابط فيديو صحيح (https://...).'
          : 'Please upload a video or paste a valid video URL (https://...).'
      );
      return;
    }

    const rawOffer = productUrl.trim();
    let safeOfferUrl = '';
    if (rawOffer) {
      const checked = sanitizeExternalUrl(rawOffer);
      if (!checked) {
        setErrorText(
          lang === 'ar'
            ? 'رابط العرض غير صالح. اتركه فارغاً أو أدخل رابطاً يبدأ بـ https://'
            : 'Invalid offer URL. Leave it blank or enter a valid https:// URL.'
        );
        return;
      }
      safeOfferUrl = checked;
    }

    const cleanCaption = caption.trim().slice(0, 400);
    const cleanProductTitle = productTitle.trim().slice(0, 80);
    const hasOffer = Boolean(safeOfferUrl || cleanProductTitle);

    const fallbackImg =
      productImage.trim() || posterUrl.trim() || '/src/assets/images/reel_tech_headphones_1797651175739.jpg';

    const parsedPrice = Number(priceUsd);
    const parsedOriginal = Number(originalPriceUsd);
    const parsedStock = Number(stock);
    const parsedVariants = variantsText
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
      .slice(0, 8);

    const shopFields = {
      ...(Number.isFinite(parsedPrice) && parsedPrice > 0 ? { priceUsd: Number(parsedPrice.toFixed(2)) } : {}),
      ...(Number.isFinite(parsedOriginal) && parsedOriginal > 0
        ? { originalPriceUsd: Number(parsedOriginal.toFixed(2)) }
        : {}),
      ...(Number.isFinite(parsedStock) && parsedStock > 0
        ? { stock: Math.floor(parsedStock) }
        : {}),
      ...(parsedVariants.length > 0 ? { variants: parsedVariants } : {}),
    };

    setSubmitting(true);
    try {
      if (editingReel) {
        const canEdit =
          editingReel.authorId === user.uid ||
          editingReel.authorUsername.toLowerCase() === user.username.toLowerCase() ||
          user.role === 'admin' ||
          user.role === 'moderator';
        if (!canEdit) {
          setErrorText(
            lang === 'ar'
              ? 'لا تملك صلاحية تعديل هذا الإعلان.'
              : 'You do not have permission to edit this ad.'
          );
          return;
        }
        const updates = {
          caption: cleanCaption,
          videoUrl: safeVideoUrl,
          posterUrl: fallbackImg,
          productImage: fallbackImg,
          productTitle: cleanProductTitle,
          productUrl: safeOfferUrl,
          promoCode: promoCode.trim().toUpperCase().slice(0, 24),
          country,
          category,
          linkType: hasOffer ? verification.category : 'unverified',
          isVerifiedLink: hasOffer ? verification.isVerified : false,
          isBannerActive: hasOffer,
          ...shopFields,
        };
        if (editingReel.isLocal || editingReel.isShowcase) {
          onPublished({ ...editingReel, ...updates, isLocal: true });
        } else {
          try {
            await updateDoc(doc(db, 'reels', editingReel.id), updates);
            onPublished({ ...editingReel, ...updates });
          } catch (err) {
            handleFirestoreError(err, OperationType.UPDATE, `reels/${editingReel.id}`);
            onPublished({ ...editingReel, ...updates, isLocal: true });
          }
        }
        onToast(lang === 'ar' ? 'تم تحديث الفيديو بنجاح' : 'Video updated successfully');
      } else {
        const payload: Omit<ReelPost, 'id'> = {
          authorId: user.uid,
          authorName: user.displayName,
          authorUsername: user.username,
          authorAvatar: user.photoURL,
          authorVerified: user.role === 'admin' || user.role === 'moderator',
          videoUrl: safeVideoUrl,
          posterUrl: fallbackImg,
          caption: cleanCaption,
          country,
          category,
          productTitle: cleanProductTitle,
          productImage: fallbackImg,
          promoCode: promoCode.trim().toUpperCase().slice(0, 24),
          productUrl: safeOfferUrl,
          linkType: hasOffer ? verification.category : 'unverified',
          isVerifiedLink: hasOffer ? verification.isVerified : false,
          ...shopFields,
          likesCount: 0,
          likedBy: [],
          commentsCount: 0,
          savesCount: 0,
          viewsCount: 1,
          freeClicksRemaining: FREE_CLICKS_PER_POST,
          paidClicksRemaining: 0,
          clicksUsed: 0,
          isBannerActive: hasOffer,
          isHidden: false,
          createdAt: Date.now(),
        };
        try {
          const ref = await addDoc(collection(db, 'reels'), payload);
          onPublished({ id: ref.id, ...payload });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, 'reels');
          const localId = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
          onPublished({ id: localId, ...payload, isLocal: true });
        }
        onToast(
          lang === 'ar'
            ? `تم نشر إعلانك باسم @${user.username} مع 25 نقرة مجانية!`
            : `Ad published as @${user.username} with 25 free clicks!`
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#0B0B0F] lg:ps-[220px] pb-24">
      <div className="max-w-2xl mx-auto px-4 pt-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white">
              {editingReel ? t.editReelTitle : t.publishTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#10B981] mt-1 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{t.publishNotice}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.close}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 bg-[#14141B] border border-white/10 rounded-2xl p-5">
          {/* Media Upload Grid (Cloudinary) */}
          <div className="grid sm:grid-cols-2 gap-4">
            <label className="cursor-pointer flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 hover:border-[#FF3B5C] bg-[#0B0B0F] p-5 text-center transition-colors">
              <UploadCloud className="w-7 h-7 text-[#FF3B5C]" />
              <span className="text-xs font-medium text-white">{t.uploadVideo}</span>
              <span className="text-[11px] text-zinc-500">MP4 / WebM · max 100 MB</span>
              <input
                type="file"
                accept="video/*"
                onChange={handleVideoFile}
                className="sr-only"
              />
              {videoProgress !== null && (
                <div className="w-full space-y-2 mt-1">
                  <div dir="ltr" className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#FF3B5C] transition-all duration-150"
                      style={{ width: `${videoProgress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-300">
                    <span className="font-mono tabular-nums" dir="ltr">
                      {videoProgress}%
                      {videoStats && (
                        <>
                          {' · '}
                          {(videoStats.loadedBytes / (1024 * 1024)).toFixed(1)}/
                          {(videoStats.totalBytes / (1024 * 1024)).toFixed(1)} MB
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelVideoUpload}
                      className="text-[#FF3B5C] hover:underline font-medium shrink-0"
                    >
                      {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                  </div>
                  {videoStats && videoStats.speedBytesPerSec > 0 && (
                    <div className="space-y-1">
                      <p className="text-[11px] text-zinc-400 font-mono tabular-nums" dir="ltr">
                        {(videoStats.speedBytesPerSec / (1024 * 1024)).toFixed(2)} MB/s
                        {videoStats.etaSeconds !== null && (
                          <>
                            {' · '}
                            {videoStats.etaSeconds >= 60
                              ? lang === 'ar'
                                ? `~${Math.floor(videoStats.etaSeconds / 60)}د ${
                                    videoStats.etaSeconds % 60
                                  }ث`
                                : `~${Math.floor(videoStats.etaSeconds / 60)}m ${
                                    videoStats.etaSeconds % 60
                                  }s left`
                              : lang === 'ar'
                              ? `~${videoStats.etaSeconds}ث`
                              : `~${videoStats.etaSeconds}s left`}
                          </>
                        )}
                      </p>
                      {videoStats.speedBytesPerSec < 100 * 1024 && (
                        <p className="text-[11px] text-amber-300 leading-relaxed">
                          {lang === 'ar'
                            ? 'سرعة الرفع من شبكتك بطيئة حالياً؛ جرّب 4G/5G أو فيديو مضغوط (720p).'
                            : 'Your network upload speed is slow; try 4G/5G or a smaller 720p video.'}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              {videoUrl && videoProgress === null && (
                <span className="text-[11px] text-[#10B981]">
                  {lang === 'ar' ? 'جاهز ✓' : 'Uploaded ✓'}
                  {videoFileSizeMb ? ` (${videoFileSizeMb.toFixed(1)} MB)` : ''}
                </span>
              )}
            </label>

            <label className="cursor-pointer flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/20 hover:border-[#10B981] bg-[#0B0B0F] p-5 text-center transition-colors">
              <ImageIcon className="w-7 h-7 text-[#10B981]" />
              <span className="text-xs font-medium text-white">{t.uploadProductImage}</span>
              <span className="text-[11px] text-zinc-500">JPG / PNG / WebP · max 10 MB</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageFile}
                className="sr-only"
              />
              {imageProgress !== null && (
                <div className="w-full space-y-1 mt-1">
                  <div dir="ltr" className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#10B981] transition-all"
                      style={{ width: `${imageProgress}%` }}
                    />
                  </div>
                  <p className="text-[11px] font-mono text-zinc-300 tabular-nums">
                    {imageProgress}%
                  </p>
                </div>
              )}
              {productImage && imageProgress === null && (
                <img
                  src={productImage}
                  alt="Preview"
                  className="w-12 h-12 rounded-lg object-cover border border-white/10 mt-1"
                />
              )}
            </label>
          </div>

          {uploadError && (
            <div className="rounded-xl bg-[#FF3B5C]/10 border border-[#FF3B5C]/30 px-3.5 py-2.5 text-xs text-[#FF3B5C] leading-relaxed">
              {uploadError}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">
              {t.videoUrlLabel} ({t.orPasteUrl})
            </label>
            <input
              type="url"
              dir="ltr"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://res.cloudinary.com/cp5ha2oq/video/upload/..."
              className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">
              {t.captionLabel} ({lang === 'ar' ? 'اختياري' : 'optional'})
            </label>
            <textarea
              rows={3}
              maxLength={400}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'اشرح العرض باختصار واذكر ميزة كود الخصم...'
                  : 'Briefly describe the offer and highlight the promo code...'
              }
              className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl p-3 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C] resize-none"
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400">{t.countryLabel}</label>
              <select
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-sm text-white focus:outline-none focus:border-[#FF3B5C]"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {lang === 'ar' ? c.nameAr : c.nameEn}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400">{t.categoryLabel}</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-sm text-white focus:outline-none focus:border-[#FF3B5C]"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-400">
                  {t.productTitleLabel} ({lang === 'ar' ? 'اختياري' : 'optional'})
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={productTitle}
                  onChange={(e) => setProductTitle(e.target.value)}
                  className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white focus:outline-none focus:border-[#FF3B5C]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-400">{t.promoCodeInputLabel}</label>
                <input
                  type="text"
                  dir="ltr"
                  maxLength={24}
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="SOLVE20"
                  className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-400">
                {t.productUrlLabel} ({lang === 'ar' ? 'اختياري' : 'optional'})
              </label>
              <input
                type="url"
                dir="ltr"
                value={productUrl}
                onChange={(e) => setProductUrl(e.target.value)}
                placeholder="https://amazon.com/... or https://cpagrip.com/..."
                className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
              />
              {productUrl.trim() && (
                <div className="flex items-center gap-1.5 text-xs pt-1">
                  {verification.isVerified ? (
                    <>
                      <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                      <span className="text-[#10B981] font-medium">
                        {lang === 'ar' ? verification.labelAr : verification.labelEn}
                      </span>
                      <span className="text-zinc-500 font-mono" dir="ltr">
                        ({verification.hostname})
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                      <span className="text-amber-300">
                        {lang === 'ar' ? verification.labelAr : verification.labelEn}
                      </span>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Optional TikTok Shop Details */}
            <div className="pt-3 border-t border-white/10 space-y-3">
              <p className="text-xs font-semibold text-white">{t.navShop}</p>
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">{t.priceUsdLabel}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    dir="ltr"
                    value={priceUsd}
                    onChange={(e) => setPriceUsd(e.target.value)}
                    placeholder="29"
                    className="w-full min-h-[40px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-sm font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">{t.originalPriceLabel}</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    dir="ltr"
                    value={originalPriceUsd}
                    onChange={(e) => setOriginalPriceUsd(e.target.value)}
                    placeholder="49"
                    className="w-full min-h-[40px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-sm font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">{t.stockLabel}</label>
                  <input
                    type="number"
                    min="1"
                    dir="ltr"
                    value={stock}
                    onChange={(e) => setStock(e.target.value)}
                    className="w-full min-h-[40px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-sm font-mono text-white focus:outline-none focus:border-[#FF3B5C]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">{t.variantsLabel}</label>
                <input
                  type="text"
                  value={variantsText}
                  onChange={(e) => setVariantsText(e.target.value)}
                  placeholder={lang === 'ar' ? 'أسود, أبيض, M, L' : 'Black, White, M, L'}
                  className="w-full min-h-[40px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-[#FF3B5C]"
                />
              </div>
            </div>
          </div>

          {errorText && (
            <p className="text-xs text-[#FF3B5C] bg-[#FF3B5C]/10 border border-[#FF3B5C]/25 rounded-xl px-3.5 py-2.5">
              {errorText}
            </p>
          )}

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 min-h-[46px] rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-white transition-colors"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting || videoProgress !== null || imageProgress !== null}
              className="flex-1 min-h-[46px] rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] disabled:opacity-50 text-sm font-semibold text-white transition-colors"
            >
              {submitting
                ? t.uploading
                : editingReel
                ? t.updateReelBtn
                : t.publishBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
