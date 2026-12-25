import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Eye,
  Clock,
  ArrowRight,
  ArrowLeft,
  Plus,
  X,
  Trash2,
  Edit3,
  Globe,
  MapPin,
  ChevronDown,
  BadgeCheck,
  ExternalLink,
} from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, increment, updateDoc } from 'firebase/firestore';
import type { Language, LegalDocType, SeoGuide, UserProfile } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { updateDocumentSeo } from '../lib/seoHead';
import { COUNTRIES, getCountryByCode } from '../lib/countries';
import {
  formatReelLocation,
  getCitiesByCountry,
  getNeighborhoodsByCity,
} from '../data/locations';
import { getDomainName, getPlatformName, sanitizeExternalUrl } from '../lib/linkVerifier';
import {
  extractCoverFromLink,
  getSafeSeoCoverUrl,
  isLegacyDefaultSeoCover,
  resolveSeoCover,
} from '../lib/seoCover';
import { SeoCoverField } from './SeoCoverField';

interface SeoGuidesViewProps {
  guides: SeoGuide[];
  lang: Language;
  user: UserProfile | null;
  canManageGuides: boolean;
  onOpenLegal: (doc: LegalDocType) => void;
  onGuideViewDelta: (guideId: string) => void;
  onGuidesChanged: (guide: SeoGuide, action: 'add' | 'update' | 'delete') => void;
  onRequireAuth?: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SeoGuidesView({
  guides,
  lang,
  user,
  canManageGuides,
  onOpenLegal,
  onGuideViewDelta,
  onGuidesChanged,
  onRequireAuth,
  onToast,
}: SeoGuidesViewProps) {
  const t = getTranslations(lang);
  const [selectedGuide, setSelectedGuide] = useState<SeoGuide | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [failedFavicons, setFailedFavicons] = useState<Record<string, boolean>>({});

  // Composer / Editor form
  const [editingGuide, setEditingGuide] = useState<SeoGuide | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [tagLabel, setTagLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [manualImage, setManualImage] = useState('');
  const [linkImage, setLinkImage] = useState('');
  const [extractingLinkImage, setExtractingLinkImage] = useState(false);
  const [linkExtractFailed, setLinkExtractFailed] = useState(false);
  const lastExtractedLinkRef = useRef('');
  const [country, setCountry] = useState('GLOBAL');
  const [city, setCity] = useState('ALL');
  const [area, setArea] = useState('ALL');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const availableCities = useMemo(() => getCitiesByCountry(country), [country]);
  const availableAreas = useMemo(
    () => getNeighborhoodsByCity(country, city),
    [country, city]
  );

  const previewSafeUrl = useMemo(() => sanitizeExternalUrl(linkUrl), [linkUrl]);
  const previewHost = useMemo(
    () => (previewSafeUrl ? getDomainName(previewSafeUrl) : null),
    [previewSafeUrl]
  );
  const previewPlatform = useMemo(
    () => (previewSafeUrl ? getPlatformName(previewSafeUrl) : null),
    [previewSafeUrl]
  );

  const getGuideTitle = (guide: SeoGuide): string =>
    (lang === 'ar' ? guide.titleAr : guide.titleEn) || guide.title || guide.titleAr || guide.titleEn || '';

  const getGuideBody = (guide: SeoGuide): string =>
    (lang === 'ar' ? guide.contentAr : guide.contentEn) || guide.body || guide.contentAr || guide.contentEn || '';

  const getGuideExcerpt = (guide: SeoGuide): string =>
    (lang === 'ar' ? guide.excerptAr : guide.excerptEn) || guide.body || guide.excerptAr || guide.excerptEn || '';

  // Dynamic Google SEO title, description & Article Schema JSON-LD when reading an article
  useEffect(() => {
    if (selectedGuide) {
      const docTitle = getGuideTitle(selectedGuide);
      const description =
        (lang === 'ar' ? selectedGuide.metaDescriptionAr : selectedGuide.metaDescriptionEn) ||
        getGuideExcerpt(selectedGuide).slice(0, 155);
      updateDocumentSeo({
        title: `${docTitle} | ${t.brand}`,
        description,
        type: 'article',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: docTitle,
          description,
          author: { '@type': 'Person', name: selectedGuide.authorName },
          datePublished: new Date(
            selectedGuide.createdAt || selectedGuide.publishedAt || Date.now()
          ).toISOString(),
        },
      });
    } else {
      updateDocumentSeo({
        title:
          lang === 'ar'
            ? `شروحات SEO ودليل صنّاع المحتوى | ${t.brand}`
            : `SEO Guides & Creator Playbook | ${t.brand}`,
        description: t.seoSubtitle,
        type: 'website',
      });
    }
  }, [selectedGuide, lang, t.seoSubtitle]);

  // Auto-extract cover image when Link changes inside the open composer
  useEffect(() => {
    if (!composerOpen) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      if (lastExtractedLinkRef.current) {
        setLinkImage('');
      }
      lastExtractedLinkRef.current = '';
      setExtractingLinkImage(false);
      setLinkExtractFailed(false);
      return;
    }
    if (trimmed === lastExtractedLinkRef.current) return;
    const safe = sanitizeExternalUrl(trimmed);
    if (!safe) {
      setExtractingLinkImage(false);
      setLinkExtractFailed(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      lastExtractedLinkRef.current = trimmed;
      setExtractingLinkImage(true);
      setLinkExtractFailed(false);
      try {
        const result = await extractCoverFromLink(safe, controller.signal);
        if (!controller.signal.aborted) {
          setLinkImage(result.url || '');
          setLinkExtractFailed(result.failed);
        }
      } finally {
        if (!controller.signal.aborted) {
          setExtractingLinkImage(false);
        }
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [composerOpen, linkUrl]);

  const handleOpenComposer = () => {
    if (!user && onRequireAuth) {
      onRequireAuth();
      return;
    }
    setEditingGuide(null);
    setTitle('');
    setBody('');
    setTagLabel('');
    setLinkUrl('');
    setManualImage('');
    setLinkImage('');
    setExtractingLinkImage(false);
    setLinkExtractFailed(false);
    lastExtractedLinkRef.current = '';
    setCountry('GLOBAL');
    setCity('ALL');
    setArea('ALL');
    setFormError('');
    setComposerOpen(true);
  };

  const handleOpenEditGuide = (guide: SeoGuide) => {
    if (!user && onRequireAuth) {
      onRequireAuth();
      return;
    }
    setEditingGuide(guide);
    setTitle(getGuideTitle(guide));
    setBody(getGuideBody(guide));
    setTagLabel((lang === 'ar' ? guide.categoryAr : guide.categoryEn) || '');
    const existingLink = guide.linkUrl || '';
    setLinkUrl(existingLink);
    lastExtractedLinkRef.current = existingLink.trim();
    setExtractingLinkImage(false);
    setLinkExtractFailed(false);
    const existingCover = getSafeSeoCoverUrl(guide) || '';
    if (guide.coverImageSource === 'link') {
      setManualImage('');
      setLinkImage(existingCover);
    } else if (
      guide.coverImageSource === 'manual' ||
      (existingCover && !isLegacyDefaultSeoCover(existingCover))
    ) {
      setManualImage(existingCover);
      setLinkImage('');
    } else {
      setManualImage('');
      setLinkImage('');
    }
    setCountry(guide.country || 'GLOBAL');
    setCity(guide.city || 'ALL');
    setArea(guide.area || 'ALL');
    setFormError('');
    setComposerOpen(true);
  };

  const handleOpenGuide = async (guide: SeoGuide) => {
    setSelectedGuide({ ...guide, viewsCount: (guide.viewsCount || 0) + 1 });
    onGuideViewDelta(guide.id);
    if (!guide.isShowcase) {
      try {
        await updateDoc(doc(db, 'seoGuides', guide.id), { viewsCount: increment(1) });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `seoGuides/${guide.id}`);
      }
    }
  };

  const handleCreateGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) {
      setFormError(
        lang === 'ar'
          ? 'يرجى إدخال العنوان ونص الشرح.'
          : 'Please enter a title and guide text.'
      );
      return;
    }

    const rawLink = linkUrl.trim();
    let safeLink = '';
    if (rawLink) {
      const checked = sanitizeExternalUrl(rawLink);
      if (!checked) {
        setFormError(
          lang === 'ar'
            ? 'الرابط غير صالح. اتركه فارغًا أو أدخل رابطًا صحيحًا يبدأ بـ https://'
            : 'Invalid URL. Leave it blank or enter a valid https:// link.'
        );
        return;
      }
      safeLink = checked;
    }

    const now = Date.now();
    const cleanCity = country !== 'GLOBAL' && city !== 'ALL' ? city : '';
    const cleanArea =
      country !== 'GLOBAL' && city !== 'ALL' && area !== 'ALL' ? area : '';

    const { coverImage, coverImageSource } = resolveSeoCover(manualImage, linkImage);
    const cleanTag = tagLabel.trim();
    const categoryAr = cleanTag || (lang === 'ar' ? 'شرح' : 'Guide');
    const categoryEn = cleanTag || 'Guide';
    const slug =
      cleanTitle
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .trim()
        .replace(/\s+/g, '-') || `guide-${now}`;
    const readTimeMinutes = Math.max(1, Math.round(cleanBody.split(/\s+/).length / 160));

    setSaving(true);
    try {
      if (editingGuide) {
        const updates: Partial<SeoGuide> = {
          slug: editingGuide.slug || slug,
          title: cleanTitle,
          body: cleanBody,
          linkUrl: safeLink,
          country,
          city: cleanCity,
          area: cleanArea,
          titleAr: cleanTitle,
          titleEn: cleanTitle,
          metaDescriptionAr: cleanBody.slice(0, 155),
          metaDescriptionEn: cleanBody.slice(0, 155),
          excerptAr: cleanBody.slice(0, 140),
          excerptEn: cleanBody.slice(0, 140),
          contentAr: cleanBody,
          contentEn: cleanBody,
          categoryAr,
          categoryEn,
          coverImage,
          coverImageSource,
          readTimeMinutes,
        };
        await updateDoc(doc(db, 'seoGuides', editingGuide.id), updates);
        const updatedGuide: SeoGuide = { ...editingGuide, ...updates };
        onGuidesChanged(updatedGuide, 'update');
        if (selectedGuide?.id === editingGuide.id) {
          setSelectedGuide(updatedGuide);
        }
        setComposerOpen(false);
        setEditingGuide(null);
        setLinkExtractFailed(false);
        onToast(lang === 'ar' ? 'تم حفظ التعديلات بنجاح' : 'Changes saved');
      } else {
        const payload: Omit<SeoGuide, 'id'> = {
          slug,
          title: cleanTitle,
          body: cleanBody,
          linkUrl: safeLink,
          country,
          city: cleanCity,
          area: cleanArea,
          authorId: user?.uid || '',
          authorName: user?.displayName || user?.username || t.brand,
          createdAt: now,
          titleAr: cleanTitle,
          titleEn: cleanTitle,
          metaDescriptionAr: cleanBody.slice(0, 155),
          metaDescriptionEn: cleanBody.slice(0, 155),
          excerptAr: cleanBody.slice(0, 140),
          excerptEn: cleanBody.slice(0, 140),
          contentAr: cleanBody,
          contentEn: cleanBody,
          categoryAr,
          categoryEn,
          coverImage,
          coverImageSource,
          readTimeMinutes,
          viewsCount: 1,
          publishedAt: now,
        };
        const ref = await addDoc(collection(db, 'seoGuides'), payload);
        onGuidesChanged({ id: ref.id, ...payload }, 'add');
        setComposerOpen(false);
        setTitle('');
        setBody('');
        setTagLabel('');
        setLinkUrl('');
        setManualImage('');
        setLinkImage('');
        setLinkExtractFailed(false);
        lastExtractedLinkRef.current = '';
        setCountry('GLOBAL');
        setCity('ALL');
        setArea('ALL');
        onToast(lang === 'ar' ? 'تم نشر الشرح بنجاح' : 'Guide published');
      }
    } catch (err) {
      handleFirestoreError(
        err,
        editingGuide ? OperationType.UPDATE : OperationType.CREATE,
        editingGuide ? `seoGuides/${editingGuide.id}` : 'seoGuides'
      );
      onToast(
        editingGuide
          ? lang === 'ar'
            ? 'تعذر حفظ التعديلات'
            : 'Could not save changes'
          : lang === 'ar'
          ? 'تعذر حفظ الشرح'
          : 'Could not publish guide',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGuide = async (guide: SeoGuide) => {
    if (guide.isShowcase) return;
    try {
      await deleteDoc(doc(db, 'seoGuides', guide.id));
      onGuidesChanged(guide, 'delete');
      if (selectedGuide?.id === guide.id) setSelectedGuide(null);
      onToast(lang === 'ar' ? 'تم حذف الشرح' : 'Guide deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `seoGuides/${guide.id}`);
      onToast(lang === 'ar' ? 'تعذر حذف الشرح' : 'Could not delete guide', 'error');
    }
  };

  const renderLinkBanner = (rawUrl?: string) => {
    if (!rawUrl) return null;
    const safeUrl = sanitizeExternalUrl(rawUrl);
    if (!safeUrl) return null;
    const host = getDomainName(safeUrl);
    const platform = getPlatformName(safeUrl);
    const faviconUrl =
      host && !failedFavicons[host]
        ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`
        : null;

    return (
      <a
        href={safeUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="w-full h-9 flex items-center justify-between gap-2 px-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-white/20 transition-colors whitespace-nowrap"
      >
        <span className="flex items-center gap-1.5 min-w-0">
          {faviconUrl && host ? (
            <img
              src={faviconUrl}
              alt=""
              aria-hidden="true"
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() =>
                setFailedFavicons((prev) => (prev[host] ? prev : { ...prev, [host]: true }))
              }
              className="w-4 h-4 rounded-sm shrink-0 object-contain bg-white/10"
            />
          ) : (
            <Globe className="w-4 h-4 text-zinc-400 shrink-0" />
          )}
          <span className="text-xs font-medium text-zinc-100 truncate">
            {platform || host || (lang === 'ar' ? 'رابط' : 'Link')}
          </span>
          <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        </span>
        <span className="flex items-center gap-1.5 text-[11px] text-zinc-400 shrink-0" dir="ltr">
          {host && <span className="hidden sm:inline truncate max-w-[140px] font-mono">{host}</span>}
          <ExternalLink className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
        </span>
      </a>
    );
  };

  const renderLocationPill = (guide: SeoGuide) => {
    const code = guide.country || 'GLOBAL';
    const isGlobal = code === 'GLOBAL';
    const hasSub = Boolean(guide.city && guide.city !== 'ALL' && !isGlobal);
    const label = formatReelLocation(
      { country: code, city: guide.city, neighborhood: guide.area },
      lang
    );
    const countryObj = getCountryByCode(code);
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-zinc-300 text-[11px]">
        {isGlobal ? (
          <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
        ) : hasSub ? (
          <MapPin className="w-3 h-3 text-rose-400 shrink-0" />
        ) : (
          <span className="leading-none">{countryObj.flag}</span>
        )}
        <span>{label}</span>
      </span>
    );
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-[100dvh] bg-[#09090b] lg:ps-[220px] pb-24">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {selectedGuide ? (
          <article className="space-y-6 animate-fade-in">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedGuide(null)}
                className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
              >
                <BackIcon className="w-4 h-4" />
                <span>{t.backToGuides}</span>
              </button>
              {!selectedGuide.isShowcase &&
                (canManageGuides ||
                  (user && selectedGuide.authorId && selectedGuide.authorId === user.uid)) && (
                  <button
                    type="button"
                    onClick={() => handleOpenEditGuide(selectedGuide)}
                    className="h-9 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                  </button>
                )}
            </div>

            {getSafeSeoCoverUrl(selectedGuide) && (
              <div className="rounded-2xl overflow-hidden aspect-[16/9] max-h-[380px] bg-zinc-900/70 border border-white/10">
                <img
                  src={getSafeSeoCoverUrl(selectedGuide)!}
                  alt={getGuideTitle(selectedGuide)}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="space-y-3 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                {renderLocationPill(selectedGuide)}
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-zinc-300 font-mono tabular-nums">
                  <Eye className="w-3.5 h-3.5" />
                  {formatCompactNumber(selectedGuide.viewsCount || 0)} {t.views}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {selectedGuide.readTimeMinutes} {t.minRead}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-white leading-snug text-balance">
                {getGuideTitle(selectedGuide)}
              </h1>

              <p className="text-sm text-zinc-400">
                {selectedGuide.authorName} ·{' '}
                {new Date(
                  selectedGuide.createdAt || selectedGuide.publishedAt || Date.now()
                ).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'en-US')}
              </p>

              {selectedGuide.linkUrl && (
                <div className="pt-1 max-w-md">{renderLinkBanner(selectedGuide.linkUrl)}</div>
              )}
            </div>

            <div className="max-w-3xl space-y-5 pt-4 border-t border-white/10">
              {getGuideBody(selectedGuide)
                .split('\n\n')
                .map((block, idx) => {
                  if (block.startsWith('## ')) {
                    return (
                      <h2 key={idx} className="text-lg sm:text-xl font-semibold text-white pt-2">
                        {block.replace(/^##\s+/, '')}
                      </h2>
                    );
                  }
                  return (
                    <p key={idx} className="text-[15px] text-zinc-200 leading-8 whitespace-pre-line">
                      {block}
                    </p>
                  );
                })}
            </div>
          </article>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
              <div className="space-y-1 max-w-2xl">
                <h1 className="text-2xl sm:text-3xl font-bold text-white">{t.seoTitle}</h1>
                <p className="text-sm text-zinc-400 leading-relaxed">{t.seoSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={handleOpenComposer}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-white text-sm font-medium shadow-lg shadow-rose-500/20 transition-all whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === 'ar' ? 'نشر شرح' : 'Publish Guide'}</span>
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {guides.map((guide) => {
                const canDelete =
                  !guide.isShowcase &&
                  (canManageGuides || (user && guide.authorId && guide.authorId === user.uid));

                return (
                  <article
                    key={guide.id}
                    className="group bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl overflow-hidden flex flex-col"
                  >
                    {getSafeSeoCoverUrl(guide) && (
                      <button
                        type="button"
                        onClick={() => handleOpenGuide(guide)}
                        className="aspect-[16/10] overflow-hidden bg-zinc-950 text-start"
                      >
                        <img
                          src={getSafeSeoCoverUrl(guide)!}
                          alt={getGuideTitle(guide)}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      </button>
                    )}
                    <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-3.5">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-400">
                          {renderLocationPill(guide)}
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-zinc-300 font-mono tabular-nums text-[11px]">
                            {formatCompactNumber(guide.viewsCount || 0)} {t.views}
                          </span>
                          <span className="text-[11px] tabular-nums">
                            {guide.readTimeMinutes} {t.minRead}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleOpenGuide(guide)}
                          className="text-start block w-full"
                        >
                          <h2 className="text-base sm:text-lg font-semibold text-white group-hover:text-rose-400 transition-colors leading-snug">
                            {getGuideTitle(guide)}
                          </h2>
                        </button>
                        <p className="text-sm text-zinc-400 leading-relaxed line-clamp-2">
                          {getGuideExcerpt(guide)}
                        </p>
                        {guide.linkUrl && renderLinkBanner(guide.linkUrl)}
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => handleOpenGuide(guide)}
                          className="text-sm font-medium text-white hover:text-rose-400 transition-colors"
                        >
                          {t.readGuide}
                        </button>
                        {canDelete && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditGuide(guide)}
                              aria-label={lang === 'ar' ? 'تعديل المقال' : 'Edit guide'}
                              title={lang === 'ar' ? 'تعديل' : 'Edit'}
                              className="p-2 rounded-xl text-zinc-400 hover:text-sky-300 hover:bg-white/[0.06] transition-colors"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteGuide(guide)}
                              aria-label={t.deleteReel}
                              title={t.deleteReel}
                              className="p-2 rounded-xl text-zinc-400 hover:text-rose-400 hover:bg-white/[0.06] transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {/* Legal Footer Links */}
        <footer className="pt-8 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
          <span>© 2026 {t.brand}</span>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="hover:text-white transition-colors"
            >
              {t.legalPrivacy}
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('terms')}
              className="hover:text-white transition-colors"
            >
              {t.legalTerms}
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('disclaimer')}
              className="hover:text-white transition-colors"
            >
              {t.legalDisclaimer}
            </button>
          </div>
        </footer>
      </div>

      {/* Add SEO Guide Modal */}
      {composerOpen && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setComposerOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-zinc-900/95 backdrop-blur-md border border-white/10 rounded-2xl p-4 sm:p-5 max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-semibold text-white">
                {editingGuide
                  ? lang === 'ar'
                    ? 'تعديل المقال'
                    : 'Edit Guide'
                  : lang === 'ar'
                  ? 'نشر شرح جديد'
                  : 'Publish New Guide'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setComposerOpen(false);
                  setEditingGuide(null);
                }}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="p-2 rounded-xl hover:bg-white/[0.08] text-zinc-300 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateGuide} className="space-y-3">
              {/* Title */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-400">
                  {lang === 'ar' ? 'العنوان *' : 'Title *'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={lang === 'ar' ? 'أدخل عنوان الشرح...' : 'Enter guide title...'}
                  className="w-full min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                />
              </div>

              {/* Description / Body */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-400">
                  {lang === 'ar' ? 'الوصف أو نص الشرح *' : 'Description / Guide Text *'}
                </label>
                <textarea
                  required
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'اكتب تفاصيل الشرح هنا (يمكنك استخدام ## للعناوين الفرعية)...'
                      : 'Write your guide here (use ## for subheadings)...'
                  }
                  className="w-full bg-white/[0.04] border border-white/10 rounded-xl p-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 resize-none transition-colors"
                />
              </div>

              {/* Tag / Category */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-400">
                  {lang === 'ar' ? 'الوسم / التصنيف (اختياري)' : 'Tag / Category (optional)'}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={tagLabel}
                  onChange={(e) => setTagLabel(e.target.value)}
                  placeholder={lang === 'ar' ? 'مثال: عروض، دليل...' : 'e.g. Deals, Guide...'}
                  className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                />
              </div>

              {/* Target Location: Country / City / Area (Global default) */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-400">
                  {lang === 'ar' ? 'موقع النشر' : 'Target Location'}
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <div className="relative">
                    <select
                      value={country}
                      onChange={(e) => {
                        setCountry(e.target.value);
                        setCity('ALL');
                        setArea('ALL');
                      }}
                      aria-label={lang === 'ar' ? 'الدولة' : 'Country'}
                      className="w-full h-9 appearance-none bg-white/[0.04] border border-white/10 rounded-xl ps-2.5 pe-6 text-xs text-zinc-100 focus:outline-none focus:border-white/25 transition-colors"
                    >
                      {COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code} className="bg-zinc-900 text-zinc-100">
                          {c.flag} {lang === 'ar' ? c.nameAr : c.nameEn}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-2" />
                  </div>

                  <div className="relative">
                    <select
                      value={city}
                      disabled={country === 'GLOBAL' || availableCities.length === 0}
                      onChange={(e) => {
                        setCity(e.target.value);
                        setArea('ALL');
                      }}
                      aria-label={lang === 'ar' ? 'المدينة' : 'City'}
                      className="w-full h-9 appearance-none bg-white/[0.04] border border-white/10 rounded-xl ps-2.5 pe-6 text-xs text-zinc-100 disabled:opacity-45 focus:outline-none focus:border-white/25 transition-colors"
                    >
                      <option value="ALL" className="bg-zinc-900 text-zinc-100">
                        {lang === 'ar' ? 'المدينة' : 'City'}
                      </option>
                      {availableCities.map((c) => (
                        <option key={c.id} value={c.id} className="bg-zinc-900 text-zinc-100">
                          {lang === 'ar' ? c.nameAr : c.nameEn}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-2" />
                  </div>

                  <div className="relative">
                    <select
                      value={area}
                      disabled={country === 'GLOBAL' || city === 'ALL' || availableAreas.length === 0}
                      onChange={(e) => setArea(e.target.value)}
                      aria-label={lang === 'ar' ? 'الحي' : 'Area'}
                      className="w-full h-9 appearance-none bg-white/[0.04] border border-white/10 rounded-xl ps-2.5 pe-6 text-xs text-zinc-100 disabled:opacity-45 focus:outline-none focus:border-white/25 transition-colors"
                    >
                      <option value="ALL" className="bg-zinc-900 text-zinc-100">
                        {lang === 'ar' ? 'الحي' : 'Area'}
                      </option>
                      {availableAreas.map((n) => (
                        <option key={n.id} value={n.id} className="bg-zinc-900 text-zinc-100">
                          {lang === 'ar' ? n.nameAr : n.nameEn}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute top-1/2 -translate-y-1/2 end-2" />
                  </div>
                </div>
              </div>

              {/* Optional Link */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-400">
                  {lang === 'ar' ? 'رابط (اختياري)' : 'Link (optional)'}
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  placeholder="https://example.com/..."
                  className="w-full min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                />
                {previewHost && (
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-200">
                    {!failedFavicons[previewHost] ? (
                      <img
                        src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(previewHost)}&sz=64`}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedFavicons((prev) =>
                            prev[previewHost] ? prev : { ...prev, [previewHost]: true }
                          )
                        }
                        className="w-3.5 h-3.5 rounded-sm shrink-0 object-contain"
                      />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    )}
                    <span className="font-medium">{previewPlatform || previewHost}</span>
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  </div>
                )}
              </div>

              {/* Single Cover Image (Manual upload/URL > Auto Link > None) */}
              <SeoCoverField
                lang={lang}
                manualImage={manualImage}
                linkImage={linkImage}
                extracting={extractingLinkImage}
                extractFailed={linkExtractFailed}
                onManualImageChange={setManualImage}
                onLinkImageChange={setLinkImage}
                onToast={onToast}
              />

              {formError && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setComposerOpen(false);
                    setEditingGuide(null);
                  }}
                  className="flex-1 min-h-[42px] rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-sm font-medium text-zinc-100 transition-colors"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[42px] rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-50 text-white text-sm font-semibold shadow-lg shadow-rose-500/20 transition-all"
                >
                  {saving
                    ? lang === 'ar'
                      ? 'جارٍ الحفظ...'
                      : 'Saving...'
                    : editingGuide
                    ? lang === 'ar'
                      ? 'حفظ التعديلات'
                      : 'Save Changes'
                    : t.publishBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
