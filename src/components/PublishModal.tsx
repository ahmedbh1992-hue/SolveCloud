import React, { useMemo, useState } from 'react';
import {
  UploadCloud,
  ShieldCheck,
  AlertTriangle,
  Film,
  Image as ImageIcon,
  X,
  CheckCircle2,
  MapPin,
  ChevronDown,
} from 'lucide-react';
import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import type { Language, ReelPost, UserProfile } from '../types';
import { COUNTRIES } from '../lib/countries';
import {
  formatReelLocation,
  getCitiesByCountry,
  getNeighborhoodsByCity,
} from '../data/locations';
import {
  CloudinaryUploadError,
  DAILY_VIDEO_UPLOAD_LIMIT,
  getRemainingDailyVideoUploads,
  uploadToCloudinary,
  type UploadProgressInfo,
} from '../lib/cloudinary';
import {
  extractProductNameFromUrl,
  getPlatformName,
  isTrustedOfferDomain,
  sanitizeExternalUrl,
  verifyOfferLink,
} from '../lib/linkVerifier';
import { hasAdminAccess, isOwnerUser } from '../lib/roles';
import { allocateNextDealCode } from '../lib/dealCode';
import { isPureNumericPrice } from '../lib/price';
import { getCloudinaryVideoThumbnailUrl, parseVideoUrl } from '../lib/videoUrl';
import {
  captureVideoFrameFromFile,
  captureVideoFrameFromUrl,
  saveAutoThumbnailToCache,
} from '../lib/autoThumbnail';
import {
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import { getTranslations } from '../lib/i18n';
import { PasswordAuthForm } from './PasswordAuthForm';

interface PublishModalProps {
  lang: Language;
  user: UserProfile | null;
  editingReel?: ReelPost | null;
  existingDealCodes?: string[];
  onRequireAuth: () => void;
  onPublished: (reel: ReelPost) => void;
  onCancel: () => void;
  onAuthSuccess?: (user: UserProfile) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function PublishModal({
  lang,
  user,
  editingReel,
  existingDealCodes = [],
  onRequireAuth,
  onPublished,
  onCancel,
  onAuthSuccess,
  onToast,
}: PublishModalProps) {
  const t = getTranslations(lang);
  const [caption, setCaption] = useState(editingReel?.caption || '');
  const [videoUrl, setVideoUrl] = useState(editingReel?.videoUrl || '');
  const [coverImageUrl, setCoverImageUrl] = useState(
    editingReel?.posterUrl && !editingReel.posterUrl.includes('reel_tech_headphones_1797651175739.jpg')
      ? editingReel.posterUrl
      : editingReel?.thumbnailUrl &&
        !editingReel.thumbnailUrl.includes('reel_tech_headphones_1797651175739.jpg')
      ? editingReel.thumbnailUrl
      : ''
  );
  const [autoCapturedCover, setAutoCapturedCover] = useState<string>('');
  const [autoPreviewFailed, setAutoPreviewFailed] = useState(false);
  const [productImageUrl, setProductImageUrl] = useState(editingReel?.productImage || '');
  const productTitle = editingReel?.productTitle || '';
  const [productName, setProductName] = useState(editingReel?.productName || '');
  const [productUrl, setProductUrl] = useState(editingReel?.productUrl || '');
  const [sourcePlatform, setSourcePlatform] = useState(editingReel?.sourcePlatform || '');
  const [promoCode, setPromoCode] = useState(editingReel?.promoCode || '');
  const [country, setCountry] = useState(editingReel?.country || 'GLOBAL');
  const [city, setCity] = useState(editingReel?.city || 'ALL');
  const [neighborhood, setNeighborhood] = useState(editingReel?.neighborhood || 'ALL');
  const [priceText, setPriceText] = useState(
    editingReel?.priceLabel
      ? editingReel.priceLabel
      : editingReel?.priceUsd
      ? String(editingReel.priceUsd)
      : ''
  );

  const [videoProgress, setVideoProgress] = useState<number | null>(null);
  const [videoStats, setVideoStats] = useState<UploadProgressInfo | null>(null);
  const [videoFileSizeMb, setVideoFileSizeMb] = useState<number | null>(null);
  const [coverImageProgress, setCoverImageProgress] = useState<number | null>(null);
  const [productImageProgress, setProductImageProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [highlightExternalUrl, setHighlightExternalUrl] = useState(false);
  const [showAdditionalOptions, setShowAdditionalOptions] = useState(false);
  const [remainingUploads, setRemainingUploads] = useState(() =>
    getRemainingDailyVideoUploads(user?.uid)
  );
  const uploadAbortRef = React.useRef<AbortController | null>(null);
  const uploadSeqRef = React.useRef(0);
  const externalUrlInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    setRemainingUploads(getRemainingDailyVideoUploads(user?.uid));
  }, [user?.uid]);

  const focusExternalUrlInput = () => {
    setHighlightExternalUrl(true);
    window.setTimeout(() => {
      externalUrlInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      externalUrlInputRef.current?.focus();
    }, 80);
  };

  const verification = useMemo(() => verifyOfferLink(productUrl), [productUrl]);
  const autoExtractedProductName = useMemo(
    () => extractProductNameFromUrl(productUrl),
    [productUrl]
  );
  const autoDetectedPlatform = useMemo(
    () => getPlatformName(productUrl) || '',
    [productUrl]
  );
  const parsedVideoPreview = useMemo(() => parseVideoUrl(videoUrl), [videoUrl]);
  const derivedAutoCoverUrl = useMemo(() => {
    if (!parsedVideoPreview.isValid) return '';
    if (parsedVideoPreview.youtubeId) {
      return `https://img.youtube.com/vi/${parsedVideoPreview.youtubeId}/hqdefault.jpg`;
    }
    return getCloudinaryVideoThumbnailUrl(parsedVideoPreview.videoUrl, 1) || '';
  }, [parsedVideoPreview]);
  const effectiveAutoCoverPreview = useMemo(
    () => (autoPreviewFailed ? '' : derivedAutoCoverUrl || autoCapturedCover),
    [autoPreviewFailed, derivedAutoCoverUrl, autoCapturedCover]
  );

  React.useEffect(() => {
    setAutoPreviewFailed(false);
  }, [derivedAutoCoverUrl, autoCapturedCover]);
  const availableCities = useMemo(() => getCitiesByCountry(country), [country]);
  const availableNeighborhoods = useMemo(
    () => getNeighborhoodsByCity(country, city),
    [country, city]
  );
  const isAdminPublisher = useMemo(
    () => Boolean(user && (hasAdminAccess(user) || user.role === 'moderator')),
    [user]
  );
  const previewSafeOfferUrl = useMemo(() => sanitizeExternalUrl(productUrl), [productUrl]);
  const previewHasTrustedLink = useMemo(
    () => !previewSafeOfferUrl || isTrustedOfferDomain(previewSafeOfferUrl),
    [previewSafeOfferUrl]
  );
  const willFlagForReview = Boolean(user && (!isAdminPublisher || !previewHasTrustedLink));

  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-[#09090b] flex items-center justify-center p-6 lg:ps-[220px] pb-24">
        <div className="max-w-md w-full bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-6 space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
              <Film className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-semibold text-white">{t.publishTitle}</h2>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
              {lang === 'ar'
                ? 'سجّل الدخول أو أنشئ حساباً باسم المستخدم لنشر إعلان جديد أو تعديل إعلاناتك.'
                : 'Sign in or create an account with your username to publish or manage your ads.'}
            </p>
          </div>
          <PasswordAuthForm
            lang={lang}
            onSuccess={(msg, loggedUser) => {
              onToast(msg);
              onAuthSuccess?.(loggedUser);
            }}
          />
        </div>
      </div>
    );
  }

  const handleCancelVideoUpload = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    uploadSeqRef.current += 1;
    uploadAbortRef.current?.abort();
    uploadAbortRef.current = null;
    setVideoProgress(null);
    setVideoStats(null);
  };

  const handleVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    // Abort any previous in-flight upload so stale timeouts cannot overwrite this upload
    uploadAbortRef.current?.abort();
    const mySeq = ++uploadSeqRef.current;

    setErrorText('');
    setUploadError('');
    setHighlightExternalUrl(false);

    // Quick guard when daily upload quota is already exhausted
    if (getRemainingDailyVideoUploads(user.uid) <= 0) {
      const msg =
        lang === 'ar'
          ? `بلغت الحد اليومي للرفع المباشر إلى Cloudinary (${DAILY_VIDEO_UPLOAD_LIMIT} فيديوهات يومياً) لحماية الرصيد الشهري. تم توجيهك لإدخال رابط فيديو خارجي.`
          : `Daily direct upload limit (${DAILY_VIDEO_UPLOAD_LIMIT}/day) reached to protect monthly credits. Paste an external video URL below.`;
      setUploadError(msg);
      setErrorText(msg);
      onToast(msg, 'info');
      focusExternalUrlInput();
      input.value = '';
      return;
    }

    setVideoFileSizeMb(file.size / (1024 * 1024));
    setVideoStats({
      percent: 1,
      loadedBytes: 0,
      totalBytes: file.size,
      speedBytesPerSec: 0,
      etaSeconds: null,
      phase: 'uploading',
    });
    setVideoProgress(1);

    const controller = new AbortController();
    uploadAbortRef.current = controller;

    // Best-effort local frame capture in parallel so even non-Cloudinary fallback has a cover
    const framePromise = captureVideoFrameFromFile(file, {
      seekSeconds: 1,
      maxWidth: 480,
      quality: 0.72,
    }).catch(() => null);

    try {
      const res = await uploadToCloudinary(
        file,
        'video',
        (pct) => {
          if (uploadSeqRef.current === mySeq) setVideoProgress(pct);
        },
        {
          onDetailedProgress: (info) => {
            if (uploadSeqRef.current === mySeq) setVideoStats(info);
          },
          signal: controller.signal,
          lang,
          userId: user.uid,
        }
      );
      if (uploadSeqRef.current !== mySeq) return;
      setVideoUrl(res.secureUrl);
      const capturedFrame = await framePromise;
      if (uploadSeqRef.current === mySeq && capturedFrame) {
        setAutoCapturedCover(capturedFrame);
        saveAutoThumbnailToCache(res.secureUrl, capturedFrame);
      }
      setRemainingUploads(getRemainingDailyVideoUploads(user.uid));
      onToast(lang === 'ar' ? 'تم رفع الفيديو إلى Cloudinary بنجاح' : 'Video uploaded to Cloudinary');
    } catch (err) {
      if (uploadSeqRef.current !== mySeq) return;
      if (err instanceof DOMException && err.name === 'AbortError') {
        onToast(lang === 'ar' ? 'تم إلغاء رفع الفيديو' : 'Video upload cancelled', 'info');
      } else {
        const msg = err instanceof Error ? err.message : 'Video upload failed';
        setUploadError(msg);
        setErrorText(msg);
        onToast(msg, 'error');
        if (
          err instanceof CloudinaryUploadError &&
          (err.reason === 'DURATION_EXCEEDED' ||
            err.reason === 'QUOTA_EXCEEDED' ||
            err.reason === 'SIZE_EXCEEDED')
        ) {
          focusExternalUrlInput();
        }
      }
    } finally {
      if (uploadSeqRef.current === mySeq) {
        uploadAbortRef.current = null;
        setVideoProgress(null);
        setVideoStats(null);
        setRemainingUploads(getRemainingDailyVideoUploads(user.uid));
      }
      input.value = '';
    }
  };

  const handleCoverImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setErrorText('');
    setUploadError('');
    setCoverImageProgress(1);
    try {
      const res = await uploadToCloudinary(file, 'image', setCoverImageProgress);
      setCoverImageUrl(res.secureUrl);
      onToast(lang === 'ar' ? 'تم رفع صورة الغلاف بنجاح' : 'Cover image uploaded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cover image upload failed';
      setUploadError(msg);
      setErrorText(msg);
      onToast(msg, 'error');
    } finally {
      setCoverImageProgress(null);
      input.value = '';
    }
  };

  const handleProductImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setErrorText('');
    setUploadError('');
    setProductImageProgress(1);
    try {
      const res = await uploadToCloudinary(file, 'image', setProductImageProgress);
      setProductImageUrl(res.secureUrl);
      onToast(lang === 'ar' ? 'تم رفع صورة العرض / المنتج بنجاح' : 'Product image uploaded');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Product image upload failed';
      setUploadError(msg);
      setErrorText(msg);
      onToast(msg, 'error');
    } finally {
      setProductImageProgress(null);
      input.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');

    const rawVideo = videoUrl.trim();
    const parsedVideo = parseVideoUrl(rawVideo);
    if (!rawVideo || !parsedVideo.isValid) {
      setErrorText(
        lang === 'ar'
          ? 'يرجى رفع فيديو أو لصق رابط فيديو صحيح (YouTube / Shorts / MP4 / WebM).'
          : 'Please upload a video or paste a valid URL (YouTube / Shorts / MP4 / WebM).'
      );
      return;
    }

    const rawOffer = productUrl.trim();
    let safeOfferUrl = '';
    if (rawOffer) {
      const checked = sanitizeExternalUrl(rawOffer);
      safeOfferUrl = checked || rawOffer;
    }

    const cleanCaption = caption.trim().slice(0, 400);
    const cleanProductTitle = productTitle.trim().slice(0, 80);
    const cleanProductName = productName.trim().slice(0, 80);
    const cleanSourcePlatform = sourcePlatform.trim().slice(0, 40);
    const hasOffer = Boolean(safeOfferUrl || cleanProductTitle || cleanProductName);
    const hasTrustedLink = !safeOfferUrl || isTrustedOfferDomain(safeOfferUrl);
    const shouldFlagForReview = !isAdminPublisher || !hasTrustedLink;

    const manualCover = coverImageUrl.trim();
    const cloudinaryAutoCover = getCloudinaryVideoThumbnailUrl(parsedVideo.videoUrl, 1) || '';
    const youtubeAutoCover = parsedVideo.youtubeId
      ? `https://img.youtube.com/vi/${parsedVideo.youtubeId}/hqdefault.jpg`
      : '';

    let resolvedCoverUrl = manualCover || youtubeAutoCover || cloudinaryAutoCover || autoCapturedCover || '';
    if (resolvedCoverUrl && autoCapturedCover && resolvedCoverUrl === autoCapturedCover) {
      saveAutoThumbnailToCache(parsedVideo.videoUrl, autoCapturedCover);
    }

    setSubmitting(true);
    try {
      // If still no cover and it's a direct <video> URL, attempt one-shot frame capture (CORS-safe)
      if (
        !resolvedCoverUrl &&
        parsedVideo.mediaType === 'video' &&
        parsedVideo.videoUrl
      ) {
        const liveCaptured = await captureVideoFrameFromUrl(parsedVideo.videoUrl, {
          seekSeconds: 1,
          maxWidth: 480,
          quality: 0.72,
        }).catch(() => null);
        if (liveCaptured) {
          resolvedCoverUrl = liveCaptured;
          saveAutoThumbnailToCache(parsedVideo.videoUrl, liveCaptured);
        }
      }

      if (!resolvedCoverUrl) {
        resolvedCoverUrl = productImageUrl.trim() || '';
      }
      const resolvedProductImageUrl = productImageUrl.trim() || resolvedCoverUrl;

      const cleanPriceText = priceText.trim().slice(0, 48);
      const numericPurePrice = isPureNumericPrice(cleanPriceText) ? Number(cleanPriceText) : 0;

      const shopFields = {
        ...(cleanPriceText || editingReel ? { priceLabel: cleanPriceText } : {}),
        ...(numericPurePrice > 0
          ? { priceUsd: Number(numericPurePrice.toFixed(2)) }
          : editingReel?.priceUsd
          ? { priceUsd: 0 }
          : {}),
      };
      if (editingReel) {
        const isTargetOwnerReel =
          editingReel.authorId === 'admin_admin1' ||
          editingReel.authorUsername.toLowerCase() === 'admin1';
        const isSelfPost =
          editingReel.authorId === user.uid ||
          editingReel.authorUsername.toLowerCase() === user.username.toLowerCase();
        const canEdit =
          isSelfPost ||
          isOwnerUser(user) ||
          (!isTargetOwnerReel && (hasAdminAccess(user) || user.role === 'moderator'));
        if (!canEdit) {
          setErrorText(
            lang === 'ar'
              ? 'لا تملك صلاحية تعديل هذا الإعلان.'
              : 'You do not have permission to edit this ad.'
          );
          return;
        }
        const keepPaused =
          editingReel.status === 'paused' ||
          editingReel.isPaused === true;
        const nextStatus: 'active' | 'paused' = keepPaused ? 'paused' : 'active';
        const updates = {
          caption: cleanCaption,
          videoUrl: parsedVideo.videoUrl,
          mediaType: parsedVideo.mediaType,
          embedUrl: parsedVideo.embedUrl,
          posterUrl: resolvedCoverUrl,
          thumbnailUrl: resolvedCoverUrl,
          productImage: resolvedProductImageUrl,
          productTitle: cleanProductTitle,
          productName: cleanProductName,
          productUrl: safeOfferUrl,
          sourcePlatform: cleanSourcePlatform,
          promoCode: promoCode.trim().toUpperCase().slice(0, 24),
          country,
          city: country !== 'GLOBAL' && city !== 'ALL' ? city : '',
          neighborhood:
            country !== 'GLOBAL' && city !== 'ALL' && neighborhood !== 'ALL' ? neighborhood : '',
          category: editingReel?.category || '',
          linkType: hasOffer ? verification.category : 'unverified',
          isVerifiedLink: hasOffer ? verification.isVerified && hasTrustedLink : false,
          status: nextStatus,
          moderationStatus: 'approved' as const,
          reviewFlag: (shouldFlagForReview ? 'needs_review' : 'approved') as 'needs_review' | 'approved',
          needsReview: shouldFlagForReview,
          isPaused: keepPaused,
          isHidden: false,
          isBannerActive: !keepPaused,
          bannerActive: !keepPaused,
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
        onToast(
          lang === 'ar'
            ? 'تم تحديث الفيديو ونشره فوراً'
            : 'Video updated and published immediately',
          'success'
        );
      } else {
        const autoDealCode = await allocateNextDealCode(existingDealCodes);
        const payload: Omit<ReelPost, 'id'> = {
          authorId: user.uid,
          authorName: user.displayName,
          authorUsername: user.username,
          authorAvatar: user.photoURL,
          authorVerified: Boolean(user.isVerified) || hasAdminAccess(user) || user.role === 'moderator',
          videoUrl: parsedVideo.videoUrl,
          mediaType: parsedVideo.mediaType,
          embedUrl: parsedVideo.embedUrl,
          posterUrl: resolvedCoverUrl,
          thumbnailUrl: resolvedCoverUrl,
          caption: cleanCaption,
          country,
          city: country !== 'GLOBAL' && city !== 'ALL' ? city : '',
          neighborhood:
            country !== 'GLOBAL' && city !== 'ALL' && neighborhood !== 'ALL' ? neighborhood : '',
          category: '',
          productTitle: cleanProductTitle,
          ...(cleanProductName ? { productName: cleanProductName } : {}),
          productImage: resolvedProductImageUrl,
          promoCode: promoCode.trim().toUpperCase().slice(0, 24),
          dealCode: autoDealCode,
          productUrl: safeOfferUrl,
          ...(cleanSourcePlatform ? { sourcePlatform: cleanSourcePlatform } : {}),
          linkType: hasOffer ? verification.category : 'unverified',
          isVerifiedLink: hasOffer ? verification.isVerified && hasTrustedLink : false,
          ...shopFields,
          likesCount: 0,
          likedBy: [],
          commentsCount: 0,
          savesCount: 0,
          viewsCount: 1,
          clicks: 0,
          clicksByCountry: {},
          clickLimit: 10,
          bannerActive: true,
          freeClicksRemaining: 0,
          paidClicksRemaining: 0,
          clicksUsed: 0,
          status: 'active',
          moderationStatus: 'approved',
          reviewFlag: shouldFlagForReview ? 'needs_review' : 'approved',
          needsReview: shouldFlagForReview,
          isPaused: false,
          isBannerActive: true,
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
            ? `تم نشر الفيديو باسم @${user.username} فوراً!`
            : `Video published immediately as @${user.username}!`,
          'success'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#09090b] lg:ps-[220px] pb-20">
      <div className="max-w-2xl mx-auto px-3 sm:px-4 pt-2.5 sm:pt-5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base sm:text-xl font-bold text-white leading-tight truncate">
              {editingReel ? t.editReelTitle : t.publishTitle}
            </h1>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t.close}
            className="h-8 w-8 shrink-0 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-300 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-2 bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-2.5 sm:p-4">
          {/* Media Upload Grid (Cloudinary) — Video & Cover Image side by side */}
          <div className="grid grid-cols-2 gap-2">
            <label
              className={`cursor-pointer min-w-0 flex flex-col items-center justify-center gap-1 rounded-2xl border bg-white/[0.03] hover:bg-white/[0.05] p-2 text-center transition ${
                remainingUploads <= 0
                  ? 'border-amber-500/35 opacity-85 hover:border-amber-400/50'
                  : 'border-white/15 hover:border-rose-500/50'
              }`}
            >
              <UploadCloud className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="text-[10px] sm:text-xs font-semibold text-white leading-tight">
                {t.uploadVideo}
              </span>
              <span className="text-[10px] text-zinc-400 leading-none tabular-nums" dir="ltr">
                MP4/WebM · 60s · 25MB
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium leading-none tabular-nums border ${
                  remainingUploads <= 0
                    ? 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                    : 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                }`}
              >
                {remainingUploads <= 0
                  ? lang === 'ar'
                    ? `انتهت الحصة (${DAILY_VIDEO_UPLOAD_LIMIT}/${DAILY_VIDEO_UPLOAD_LIMIT})`
                    : `Limit hit (${DAILY_VIDEO_UPLOAD_LIMIT}/${DAILY_VIDEO_UPLOAD_LIMIT})`
                  : lang === 'ar'
                  ? `متبقي اليوم: ${remainingUploads}/${DAILY_VIDEO_UPLOAD_LIMIT}`
                  : `Today left: ${remainingUploads}/${DAILY_VIDEO_UPLOAD_LIMIT}`}
              </span>
              {remainingUploads <= 0 ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    focusExternalUrlInput();
                  }}
                  className="mt-0.5 min-h-[30px] px-2.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 text-[10px] font-semibold"
                >
                  {lang === 'ar' ? 'رابط خارجي' : 'External URL'}
                </button>
              ) : (
                <input
                  type="file"
                  accept="video/mp4,video/webm"
                  onChange={handleVideoFile}
                  className="sr-only"
                />
              )}
              {videoProgress !== null && (
                <div className="w-full space-y-1.5 mt-1">
                  <div dir="ltr" className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-rose-500 transition-all duration-150"
                      style={{ width: `${videoProgress}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 text-[10px] text-zinc-300">
                    <span className="font-mono tabular-nums truncate" dir="ltr">
                      {videoProgress}%
                      {videoStats && (
                        <>
                          {' · '}
                          {(videoStats.loadedBytes / (1024 * 1024)).toFixed(1)}/
                          {(videoStats.totalBytes / (1024 * 1024)).toFixed(1)}MB
                        </>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelVideoUpload}
                      className="text-rose-400 hover:underline font-medium shrink-0"
                    >
                      {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                  </div>
                  {videoStats?.phase === 'processing' ? (
                    <p className="text-[10px] text-emerald-400 font-medium leading-tight">
                      {lang === 'ar' ? 'جارٍ الحفظ...' : 'Processing...'}
                    </p>
                  ) : (
                    videoStats &&
                    videoStats.speedBytesPerSec > 0 && (
                      <div className="space-y-0.5">
                        <p className="text-[10px] text-zinc-400 font-mono tabular-nums" dir="ltr">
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
                                    }s`
                                : lang === 'ar'
                                ? `~${videoStats.etaSeconds}ث`
                                : `~${videoStats.etaSeconds}s`}
                            </>
                          )}
                        </p>
                        {videoStats.speedBytesPerSec < 100 * 1024 && (
                          <p className="text-[10px] text-amber-300 leading-tight">
                            {lang === 'ar' ? 'الشبكة بطيئة حالياً' : 'Slow upload speed'}
                          </p>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}
              {videoUrl && videoProgress === null && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] text-emerald-300 tabular-nums">
                  {lang === 'ar' ? 'جاهز ✓' : 'Uploaded ✓'}
                  {videoFileSizeMb ? ` (${videoFileSizeMb.toFixed(1)}MB)` : ''}
                </span>
              )}
            </label>

            <label className="relative cursor-pointer min-w-0 flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/15 hover:border-emerald-400/50 bg-white/[0.03] hover:bg-white/[0.05] p-2 text-center transition">
              {coverImageUrl && coverImageProgress === null && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    setCoverImageUrl('');
                  }}
                  aria-label={lang === 'ar' ? 'إزالة صورة الغلاف' : 'Remove cover image'}
                  className="absolute top-1.5 end-1.5 h-5 w-5 flex items-center justify-center rounded-md bg-black/60 hover:bg-rose-500/80 text-zinc-200 hover:text-white transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
              <ImageIcon className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="text-[10px] sm:text-xs font-semibold text-white leading-tight">
                {lang === 'ar' ? 'رفع صورة الغلاف' : 'Upload Cover Image'}
              </span>
              <span className="text-[10px] text-zinc-400 leading-none tabular-nums" dir="ltr">
                JPG/PNG/WebP · 10MB
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handleCoverImageFile}
                className="sr-only"
              />
              {coverImageProgress !== null && (
                <div className="w-full space-y-0.5 mt-0.5">
                  <div dir="ltr" className="w-full h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{ width: `${coverImageProgress}%` }}
                    />
                  </div>
                  <p className="text-[10px] font-mono text-zinc-300 tabular-nums">
                    {coverImageProgress}%
                  </p>
                </div>
              )}
              {coverImageUrl && coverImageProgress === null ? (
                <img
                  src={coverImageUrl}
                  alt={lang === 'ar' ? 'معاينة الغلاف' : 'Cover preview'}
                  className="w-8 h-8 rounded-lg object-cover border border-white/10"
                />
              ) : (
                effectiveAutoCoverPreview &&
                coverImageProgress === null && (
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <img
                      src={effectiveAutoCoverPreview}
                      alt={lang === 'ar' ? 'معاينة غلاف تلقائي' : 'Auto cover preview'}
                      referrerPolicy="no-referrer"
                      onError={() => setAutoPreviewFailed(true)}
                      className="w-7 h-7 rounded-md object-cover border border-white/15 shrink-0"
                    />
                    <span className="text-[9px] text-emerald-300/90 font-medium leading-tight">
                      {lang === 'ar' ? 'غلاف تلقائي' : 'Auto cover'}
                    </span>
                  </div>
                )
              )}
            </label>
          </div>

          {uploadError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-2.5 py-1.5 text-[11px] text-rose-300 leading-snug">
              {uploadError}
            </div>
          )}

          {/* External Video URL */}
          <div className="space-y-1">
            <label
              className={`text-[10px] font-medium flex items-center justify-between gap-2 leading-tight ${
                highlightExternalUrl ? 'text-amber-300' : 'text-zinc-400'
              }`}
            >
              <span className="truncate">
                {lang === 'ar'
                  ? 'رابط فيديو (YouTube / Shorts / MP4 / WebM)'
                  : 'Video URL (YouTube / Shorts / MP4 / WebM)'}
              </span>
              {highlightExternalUrl && (
                <span className="text-[10px] text-amber-300 font-semibold shrink-0">
                  {lang === 'ar' ? 'استخدم هذا الخيار' : 'Use this option'}
                </span>
              )}
            </label>
            <input
              ref={externalUrlInputRef}
              type="text"
              inputMode="url"
              dir="ltr"
              value={videoUrl}
              onChange={(e) => {
                setVideoUrl(e.target.value);
                if (highlightExternalUrl) setHighlightExternalUrl(false);
              }}
              placeholder={
                lang === 'ar'
                  ? 'https://youtube.com/shorts/... أو youtu.be/... أو MP4'
                  : 'https://youtube.com/shorts/... or youtu.be/... or MP4'
              }
              className={`w-full h-9 bg-white/[0.04] border rounded-xl px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none transition-colors ${
                highlightExternalUrl
                  ? 'border-amber-400 ring-2 ring-amber-400/20'
                  : 'border-white/10 focus:border-white/25'
              }`}
            />
            {videoUrl.trim() && parsedVideoPreview.isValid && (
              <p className="text-[10px] text-emerald-300 font-medium inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 leading-tight">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>
                  {parsedVideoPreview.mediaType === 'shorts'
                    ? lang === 'ar'
                      ? 'تم التعرف على YouTube Shorts'
                      : 'YouTube Shorts detected'
                    : parsedVideoPreview.mediaType === 'youtube'
                    ? lang === 'ar'
                      ? 'تم التعرف على فيديو YouTube'
                      : 'YouTube video detected'
                    : lang === 'ar'
                    ? 'رابط فيديو مباشر (MP4 / WebM)'
                    : 'Direct video link (MP4 / WebM)'}
                </span>
              </p>
            )}
          </div>

          {/* Caption (compact 2 rows) */}
          <div className="space-y-1">
            <label className="text-[10px] font-medium text-zinc-400 leading-tight block">
              {t.captionLabel} ({lang === 'ar' ? 'اختياري' : 'optional'})
            </label>
            <textarea
              rows={2}
              maxLength={400}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'اشرح العرض باختصار واذكر ميزة كود الخصم...'
                  : 'Briefly describe the offer and highlight the promo code...'
              }
              className="w-full h-12 bg-white/[0.04] border border-white/10 rounded-xl px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 resize-none leading-snug transition-colors"
            />
          </div>

          {/* 3-Level Cascading Target Location — compact horizontal row */}
          <div className="rounded-2xl bg-white/[0.03] border border-white/10 p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-white shrink-0 leading-none">
                <MapPin className="w-3 h-3 text-rose-400 shrink-0" />
                <span>{lang === 'ar' ? 'الموقع المستهدف' : 'Target Location'}</span>
              </span>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] text-emerald-300 font-medium truncate leading-none">
                {formatReelLocation({ country, city, neighborhood }, lang)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {/* Level 1: Country */}
              <div className="space-y-0.5 min-w-0">
                <label className="block text-[10px] font-medium text-zinc-400 truncate leading-none">
                  {lang === 'ar' ? 'الدولة' : 'Country'}
                </label>
                <div className="relative min-w-0">
                  <select
                    value={country}
                    aria-label={lang === 'ar' ? 'الدولة' : 'Country'}
                    onChange={(e) => {
                      setCountry(e.target.value);
                      setCity('ALL');
                      setNeighborhood('ALL');
                    }}
                    className="w-full h-9 appearance-none bg-white/[0.04] border border-white/10 rounded-xl ps-2 pe-5 text-[11px] text-zinc-100 truncate focus:outline-none focus:border-white/25 cursor-pointer transition-colors"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code} className="bg-zinc-900 text-zinc-100">
                        {lang === 'ar' ? c.nameAr : c.nameEn}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3 h-3 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-1.5" />
                </div>
              </div>

              {/* Level 2: City */}
              <div className="space-y-0.5 min-w-0">
                <label className="block text-[10px] font-medium text-zinc-400 truncate leading-none">
                  {lang === 'ar' ? 'المدينة' : 'City'}
                </label>
                <div className="relative min-w-0">
                  <select
                    value={country === 'GLOBAL' || availableCities.length === 0 ? 'ALL' : city}
                    disabled={country === 'GLOBAL' || availableCities.length === 0}
                    aria-label={lang === 'ar' ? 'المدينة' : 'City'}
                    onChange={(e) => {
                      setCity(e.target.value);
                      setNeighborhood('ALL');
                    }}
                    className="w-full h-9 appearance-none bg-white/[0.04] border border-white/10 rounded-xl ps-2 pe-5 text-[11px] text-zinc-100 truncate focus:outline-none focus:border-white/25 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    <option value="ALL" className="bg-zinc-900 text-zinc-100">
                      {lang === 'ar' ? 'الكل' : 'All'}
                    </option>
                    {availableCities.map((c) => (
                      <option key={c.id} value={c.id} className="bg-zinc-900 text-zinc-100">
                        {lang === 'ar' ? c.nameAr : c.nameEn}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3 h-3 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-1.5" />
                </div>
              </div>

              {/* Level 3: Neighborhood */}
              <div className="space-y-0.5 min-w-0">
                <label className="block text-[10px] font-medium text-zinc-400 truncate leading-none">
                  {lang === 'ar' ? 'الحي' : 'Area'}
                </label>
                <div className="relative min-w-0">
                  <select
                    value={
                      country === 'GLOBAL' || city === 'ALL' || availableNeighborhoods.length === 0
                        ? 'ALL'
                        : neighborhood
                    }
                    disabled={
                      country === 'GLOBAL' || city === 'ALL' || availableNeighborhoods.length === 0
                    }
                    aria-label={lang === 'ar' ? 'الحي' : 'Neighborhood'}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    className="w-full h-9 appearance-none bg-white/[0.04] border border-white/10 rounded-xl ps-2 pe-5 text-[11px] text-zinc-100 truncate focus:outline-none focus:border-white/25 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    <option value="ALL" className="bg-zinc-900 text-zinc-100">
                      {lang === 'ar' ? 'الكل' : 'All'}
                    </option>
                    {availableNeighborhoods.map((n) => (
                      <option key={n.id} value={n.id} className="bg-zinc-900 text-zinc-100">
                        {lang === 'ar' ? n.nameAr : n.nameEn}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3 h-3 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-1.5" />
                </div>
              </div>
            </div>
          </div>

          {/* Collapsible Additional Options (closed by default, directly below Target Location) */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdditionalOptions((prev) => !prev)}
              aria-expanded={showAdditionalOptions}
              className="w-full h-9 px-3 flex items-center justify-between gap-2 text-start hover:bg-white/[0.05] transition-colors"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-xs font-semibold text-white truncate">
                  {lang === 'ar' ? 'خيارات إضافية' : 'Additional Options'}
                </span>
                <span className="text-[10px] font-medium text-zinc-400 bg-white/[0.06] border border-white/10 rounded-full px-2 py-0.5 shrink-0 leading-none">
                  {lang === 'ar' ? 'اختياري' : 'Optional'}
                </span>
              </div>
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform duration-200 ${
                  showAdditionalOptions ? 'rotate-180 text-rose-400' : ''
                }`}
              />
            </button>

            {showAdditionalOptions && (
              <div className="px-3 pb-3 pt-2.5 border-t border-white/10 space-y-2.5">
                {/* 1. Offer URL (optional) */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">
                    {t.productUrlLabel} ({lang === 'ar' ? 'اختياري' : 'optional'})
                  </label>
                  <input
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    dir="ltr"
                    value={productUrl}
                    onChange={(e) => setProductUrl(e.target.value)}
                    placeholder="https://amazon.com/... or https://cpagrip.com/..."
                    className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                  />
                  {productUrl.trim() && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs pt-0.5">
                      {verification.isVerified && previewHasTrustedLink ? (
                        <>
                          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                          <span className="text-emerald-400 font-medium">
                            {lang === 'ar' ? verification.labelAr : verification.labelEn}
                          </span>
                          <span className="text-zinc-500 font-mono truncate" dir="ltr">
                            ({verification.hostname})
                          </span>
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                          <span className="text-amber-300">
                            {lang === 'ar'
                              ? verification.hostname
                                ? `رابط خارجي أو CPA (${verification.hostname})`
                                : 'رابط خارجي مقبول للمراجعة'
                              : verification.hostname
                              ? `External / CPA link (${verification.hostname})`
                              : 'External link accepted for review'}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                  {willFlagForReview && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-sky-500/10 border border-sky-500/25 text-[11px] text-sky-200 leading-snug">
                      <AlertTriangle className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>
                        {lang === 'ar'
                          ? 'سيُنشر العرض فوراً ويُضاف للمراجعة اللاحقة من طرف الأدمن.'
                          : 'Will publish immediately and appear in post-publish admin review.'}
                      </span>
                    </div>
                  )}
                </div>

                {/* 1b. Product Name (optional override) */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">
                    {lang === 'ar' ? 'اسم المنتج (اختياري)' : 'Product Name (optional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder={
                      autoExtractedProductName ||
                      (lang === 'ar'
                        ? 'يُستخرج تلقائياً من الرابط إن تُرك فارغاً'
                        : 'Auto-extracted from URL if left empty')
                    }
                    className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                  />
                  {!productName.trim() && autoExtractedProductName && (
                    <p className="text-[10px] text-zinc-400 truncate">
                      {lang === 'ar'
                        ? `الاسم المستخرج تلقائياً: ${autoExtractedProductName}`
                        : `Auto-detected: ${autoExtractedProductName}`}
                    </p>
                  )}
                </div>

                {/* 1c. Source Platform (optional override) */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">
                    {lang === 'ar'
                      ? 'مصدر العرض / المنصة (اختياري)'
                      : 'Source Platform (optional)'}
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={sourcePlatform}
                    onChange={(e) => setSourcePlatform(e.target.value)}
                    placeholder={
                      autoDetectedPlatform ||
                      (lang === 'ar' ? 'مثال: Amazon أو AliExpress أو Temu' : 'e.g. Amazon, AliExpress, Temu')
                    }
                    className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                  />
                  {autoDetectedPlatform && !sourcePlatform.trim() && (
                    <p className="text-[10px] text-zinc-400 truncate">
                      {lang === 'ar'
                        ? `المصدر المكتشف تلقائياً: ${autoDetectedPlatform}`
                        : `Auto-detected source: ${autoDetectedPlatform}`}
                    </p>
                  )}
                </div>

                {/* 2. Offer / Product Image (optional) */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">
                    {lang === 'ar'
                      ? 'صورة العرض / المنتج (اختياري)'
                      : 'Offer / Product Image (optional)'}
                  </label>
                  <label className="cursor-pointer w-full flex items-center gap-3 rounded-xl border border-dashed border-white/15 hover:border-emerald-400/50 bg-white/[0.03] hover:bg-white/[0.05] px-3 py-2.5 transition">
                    {productImageUrl && productImageProgress === null ? (
                      <img
                        src={productImageUrl}
                        alt={lang === 'ar' ? 'معاينة صورة المنتج' : 'Product preview'}
                        className="w-10 h-10 rounded-lg object-cover border border-white/10 shrink-0 bg-zinc-950"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                        <ImageIcon className="w-4 h-4 text-emerald-400" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1 text-start">
                      <p className="text-xs font-semibold text-white truncate">
                        {productImageUrl
                          ? lang === 'ar'
                            ? 'تغيير صورة العرض / المنتج'
                            : 'Change offer / product image'
                          : t.uploadProductImage}
                      </p>
                      <p className="text-[10px] text-zinc-400 leading-tight tabular-nums" dir="ltr">
                        JPG/PNG/WebP · 10MB
                      </p>
                      {productImageProgress !== null && (
                        <div className="flex items-center gap-2 mt-1">
                          <div dir="ltr" className="flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 transition-all"
                              style={{ width: `${productImageProgress}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-zinc-300 tabular-nums shrink-0">
                            {productImageProgress}%
                          </span>
                        </div>
                      )}
                    </div>
                    {productImageUrl && productImageProgress === null && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          setProductImageUrl('');
                        }}
                        aria-label={lang === 'ar' ? 'إزالة الصورة' : 'Remove image'}
                        className="h-7 w-7 flex items-center justify-center rounded-lg bg-white/[0.06] hover:bg-rose-500/20 text-zinc-300 hover:text-rose-300 transition-colors shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleProductImageFile}
                      className="sr-only"
                    />
                  </label>
                </div>

                {/* 3. Price (optional, free-text) */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">
                    {lang === 'ar' ? 'السعر (اختياري)' : 'Price (optional)'}
                  </label>
                  <input
                    type="text"
                    value={priceText}
                    onChange={(e) => setPriceText(e.target.value)}
                    maxLength={48}
                    placeholder={
                      lang === 'ar'
                        ? 'مثال: 29، 290 MAD، مجاني، أو حسب الاتفاق'
                        : 'e.g. 29, 290 MAD, Free, or Negotiable'
                    }
                    className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                  />
                </div>

                {/* 4. Promo Code (optional) — last */}
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">
                    {t.promoCodeInputLabel} ({lang === 'ar' ? 'اختياري' : 'optional'})
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={24}
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="SOLVE20"
                    className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm font-mono text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                  />
                </div>
              </div>
            )}
          </div>

          {errorText && (
            <p className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-2.5 py-1.5 leading-snug">
              {errorText}
            </p>
          )}

          <div className="flex gap-2 pt-0.5">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 transition-colors"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                videoProgress !== null ||
                coverImageProgress !== null ||
                productImageProgress !== null
              }
              className="flex-1 h-10 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-rose-500/20 transition-all"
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
