import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  MoreVertical,
  Edit3,
  Copy,
  Trash2,
  Check,
  X,
  Eye,
  Clock,
  Globe,
  MapPin,
  ExternalLink,
  Newspaper,
  ChevronDown,
  Tag,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  updateDoc,
} from 'firebase/firestore';
import type { Language, SeoGuide, UserProfile } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { getDomainName, sanitizeExternalUrl } from '../lib/linkVerifier';
import {
  extractCoverFromLink,
  getDisplaySeoCoverUrl,
  getSafeSeoCoverUrl,
  isLegacyDefaultSeoCover,
  resolveSeoCover,
} from '../lib/seoCover';
import { COUNTRIES, getCountryByCode } from '../lib/countries';
import {
  formatReelLocation,
  getCitiesByCountry,
  getNeighborhoodsByCity,
} from '../data/locations';
import { normalizeUsername } from '../services/authService';
import { SeoCoverField } from './SeoCoverField';

interface MySeoTabProps {
  lang: Language;
  user: UserProfile;
  guides: SeoGuide[];
  onGuideSaved: (guide: SeoGuide, isEdit: boolean) => void;
  onDeleteGuide: (guideId: string) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function MySeoTab({
  lang,
  user,
  guides,
  onGuideSaved,
  onDeleteGuide,
  onToast,
}: MySeoTabProps) {
  const t = getTranslations(lang);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [readingGuide, setReadingGuide] = useState<SeoGuide | null>(null);

  // Composer / Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingGuide, setEditingGuide] = useState<SeoGuide | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [manualImage, setManualImage] = useState('');
  const [linkImage, setLinkImage] = useState('');
  const [extractingLinkImage, setExtractingLinkImage] = useState(false);
  const [linkExtractFailed, setLinkExtractFailed] = useState(false);
  const lastExtractedLinkRef = useRef('');
  const [tagLabel, setTagLabel] = useState('');
  const [country, setCountry] = useState('GLOBAL');
  const [city, setCity] = useState('ALL');
  const [area, setArea] = useState('ALL');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const myGuides = useMemo(() => {
    const normalizedUser = normalizeUsername(user.username || '');
    return guides.filter((g) => {
      if (g.isShowcase) return false;
      if (g.authorId) return g.authorId === user.uid;
      if (!normalizedUser) return false;
      return normalizeUsername(g.authorName || '') === normalizedUser;
    });
  }, [guides, user.uid, user.username]);

  const availableCities = useMemo(() => getCitiesByCountry(country), [country]);
  const availableAreas = useMemo(
    () => getNeighborhoodsByCity(country, city),
    [country, city]
  );

  useEffect(() => {
    if (!openMenuId && !readingGuide) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (!openMenuId) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-seo-menu-root]')) return;
      setOpenMenuId(null);
      setConfirmDeleteId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (openMenuId) {
          setOpenMenuId(null);
          setConfirmDeleteId(null);
        } else if (readingGuide) {
          setReadingGuide(null);
        }
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId, readingGuide]);

  // Auto-extract cover image when Link changes inside the open editor
  useEffect(() => {
    if (!editorOpen) return;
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
  }, [editorOpen, linkUrl]);

  const getGuideTitle = (guide: SeoGuide): string =>
    (lang === 'ar' ? guide.titleAr : guide.titleEn) ||
    guide.title ||
    guide.titleAr ||
    guide.titleEn ||
    (lang === 'ar' ? 'منشور بدون عنوان' : 'Untitled post');

  const getGuideBody = (guide: SeoGuide): string =>
    (lang === 'ar' ? guide.contentAr : guide.contentEn) ||
    guide.body ||
    guide.contentAr ||
    guide.contentEn ||
    '';

  const getGuideTag = (guide: SeoGuide): string => {
    const cat = (lang === 'ar' ? guide.categoryAr : guide.categoryEn) || guide.categoryEn || '';
    if (cat) return cat;
    return guide.slug || '';
  };

  const openCreateModal = () => {
    setEditingGuide(null);
    setTitle('');
    setBody('');
    setLinkUrl('');
    setManualImage('');
    setLinkImage('');
    setExtractingLinkImage(false);
    setLinkExtractFailed(false);
    lastExtractedLinkRef.current = '';
    setTagLabel('');
    setCountry('GLOBAL');
    setCity('ALL');
    setArea('ALL');
    setFormError('');
    setEditorOpen(true);
  };

  const handleOpenReader = async (guide: SeoGuide) => {
    setOpenMenuId(null);
    setConfirmDeleteId(null);
    const optimistic: SeoGuide = {
      ...guide,
      viewsCount: (guide.viewsCount || 0) + 1,
    };
    setReadingGuide(optimistic);
    onGuideSaved(optimistic, true);
    if (!guide.isShowcase) {
      try {
        await updateDoc(doc(db, 'seoGuides', guide.id), {
          viewsCount: increment(1),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `seoGuides/${guide.id}`);
      }
    }
  };

  const openEditModal = (guide: SeoGuide) => {
    setOpenMenuId(null);
    setConfirmDeleteId(null);
    setReadingGuide(null);
    setEditingGuide(guide);
    setTitle(getGuideTitle(guide));
    setBody(getGuideBody(guide));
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
    setTagLabel((lang === 'ar' ? guide.categoryAr : guide.categoryEn) || '');
    setCountry(guide.country || 'GLOBAL');
    setCity(guide.city || 'ALL');
    setArea(guide.area || 'ALL');
    setFormError('');
    setEditorOpen(true);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditorOpen(false);
    setEditingGuide(null);
    setFormError('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanTitle = title.trim();
    const cleanBody = body.trim();
    if (!cleanTitle || !cleanBody) {
      setFormError(
        lang === 'ar'
          ? 'يرجى إدخال العنوان ونص المنشور.'
          : 'Please enter a title and post content.'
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
            ? 'الرابط غير صالح. اتركه فارغاً أو أدخل رابطاً يبدأ بـ https://'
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
    const { coverImage, coverImageSource } = resolveSeoCover(manualImage, linkImage);

    setSaving(true);
    try {
      if (editingGuide) {
        const updates: Partial<SeoGuide> = {
          slug: editingGuide.slug || slug,
          title: cleanTitle,
          body: cleanBody,
          linkUrl: safeLink,
          coverImage,
          coverImageSource,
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
          readTimeMinutes,
        };
        await updateDoc(doc(db, 'seoGuides', editingGuide.id), updates);
        const updatedGuide: SeoGuide = { ...editingGuide, ...updates };
        onGuideSaved(updatedGuide, true);
        if (readingGuide?.id === editingGuide.id) {
          setReadingGuide(updatedGuide);
        }
        setEditorOpen(false);
        setEditingGuide(null);
        onToast(lang === 'ar' ? 'تم تحديث منشور SEO بنجاح' : 'SEO post updated');
      } else {
        const payload: Omit<SeoGuide, 'id'> = {
          slug,
          title: cleanTitle,
          body: cleanBody,
          linkUrl: safeLink,
          country,
          city: cleanCity,
          area: cleanArea,
          authorId: user.uid,
          authorName: user.displayName || user.username || t.brand,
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
        onGuideSaved({ id: ref.id, ...payload }, false);
        setEditorOpen(false);
        onToast(lang === 'ar' ? 'تم نشر مقال SEO بنجاح' : 'SEO post published');
      }
    } catch (err) {
      handleFirestoreError(
        err,
        editingGuide ? OperationType.UPDATE : OperationType.CREATE,
        editingGuide ? `seoGuides/${editingGuide.id}` : 'seoGuides'
      );
      onToast(
        lang === 'ar' ? 'تعذر حفظ منشور SEO' : 'Could not save SEO post',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async (guide: SeoGuide) => {
    setOpenMenuId(null);
    setConfirmDeleteId(null);
    const external = sanitizeExternalUrl(guide.linkUrl || '');
    const urlToCopy =
      external ||
      `${window.location.origin}/?tab=seo&guide=${encodeURIComponent(guide.slug || guide.id)}`;
    try {
      await navigator.clipboard.writeText(urlToCopy);
      onToast(lang === 'ar' ? 'تم نسخ الرابط' : 'Link copied');
    } catch {
      onToast(lang === 'ar' ? 'تعذر نسخ الرابط' : 'Could not copy link', 'error');
    }
  };

  const handleDelete = async (guide: SeoGuide) => {
    setDeletingId(guide.id);
    try {
      await deleteDoc(doc(db, 'seoGuides', guide.id));
      onDeleteGuide(guide.id);
      setConfirmDeleteId(null);
      setOpenMenuId(null);
      onToast(lang === 'ar' ? 'تم حذف منشور SEO' : 'SEO post deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `seoGuides/${guide.id}`);
      onToast(
        lang === 'ar' ? 'تعذر حذف منشور SEO' : 'Could not delete SEO post',
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Top bar: Counter + Quick Create Button */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/[0.05] border border-white/10 text-xs font-medium text-zinc-300 font-mono tabular-nums">
          {lang === 'ar'
            ? `المنشورات: ${myGuides.length}`
            : `Posts: ${myGuides.length}`}
        </span>
        <button
          type="button"
          onClick={openCreateModal}
          className="h-9 px-3.5 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-md shadow-rose-500/20 transition-all whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          <span>{lang === 'ar' ? 'SEO جديد' : 'New SEO'}</span>
        </button>
      </div>

      {/* Posts list */}
      {myGuides.length === 0 ? (
        <div className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-8 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mx-auto text-zinc-400">
            <Newspaper className="w-5 h-5" />
          </div>
          <p className="text-sm text-zinc-400">
            {lang === 'ar'
              ? 'لا توجد منشورات SEO مرتبطة بحسابك بعد.'
              : 'No SEO posts linked to your account yet.'}
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {myGuides.map((g) => {
            const safeLink = sanitizeExternalUrl(g.linkUrl || '');
            const domain = safeLink ? getDomainName(safeLink) : null;
            const tag = getGuideTag(g);
            const coverUrl = getDisplaySeoCoverUrl(g);
            const menuOpen = openMenuId === g.id;
            const busyDelete = deletingId === g.id;

            return (
              <div
                key={g.id}
                role="button"
                tabIndex={0}
                onClick={() => handleOpenReader(g)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenReader(g);
                  }
                }}
                className={`relative cursor-pointer bg-zinc-900/70 hover:bg-zinc-900/90 backdrop-blur-sm border border-white/10 hover:border-white/25 rounded-2xl p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                  menuOpen ? 'z-50' : 'z-0'
                }`}
              >
                {/* Header: Thumbnail + Title + 3-dot menu */}
                <div className="flex items-start justify-between gap-2.5 min-w-0">
                  {coverUrl && (
                    <img
                      src={coverUrl}
                      alt={getGuideTitle(g)}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-xl object-cover object-center bg-zinc-950 border border-white/10 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1 text-start">
                    <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                      {getGuideTitle(g)}
                    </h3>
                    {safeLink && domain ? (
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        dir="ltr"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200 max-w-full truncate"
                      >
                        <Globe className="w-3 h-3 shrink-0" />
                        <span className="truncate">{domain}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                      </a>
                    ) : tag ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 max-w-full truncate">
                        <Tag className="w-3 h-3 shrink-0" />
                        <span className="truncate">{tag}</span>
                      </span>
                    ) : null}
                  </div>

                  {/* Three-dot action menu */}
                  <div
                    data-seo-menu-root
                    className="relative shrink-0"
                    onClick={(e) => e.stopPropagation()}
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      aria-label={lang === 'ar' ? 'خيارات المنشور' : 'Post options'}
                      aria-expanded={menuOpen}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteId(null);
                        setOpenMenuId((prev) => (prev === g.id ? null : g.id));
                      }}
                      className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${
                        menuOpen
                          ? 'bg-zinc-800 border-white/35 text-white'
                          : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/15 text-zinc-200'
                      }`}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {menuOpen && (
                      <div
                        role="menu"
                        onClick={(e) => e.stopPropagation()}
                        className="absolute top-9 end-0 w-44 rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-1 z-50"
                      >
                        {/* View / Read */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenReader(g);
                          }}
                          className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-emerald-200 flex items-center gap-2 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {lang === 'ar' ? 'عرض / قراءة' : 'View / Read'}
                          </span>
                        </button>

                        {/* Edit */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditModal(g);
                          }}
                          className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-zinc-100 flex items-center gap-2 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                          <span className="truncate">{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                        </button>

                        {/* Copy Link */}
                        <button
                          type="button"
                          role="menuitem"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCopyLink(g);
                          }}
                          className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-sky-200 flex items-center gap-2 transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}
                          </span>
                        </button>

                        <div className="h-px bg-white/10 my-1" />

                        {confirmDeleteId === g.id ? (
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              disabled={busyDelete}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDelete(g);
                              }}
                              className="h-7 px-1.5 rounded-lg bg-gradient-to-b from-rose-500 to-rose-600 text-[10px] font-semibold text-white inline-flex items-center justify-center gap-1 disabled:opacity-50"
                            >
                              <Check className="w-3 h-3 shrink-0" />
                              <span>{lang === 'ar' ? 'تأكيد' : 'Confirm'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyDelete}
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(null);
                              }}
                              className="h-7 px-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[10px] text-zinc-200 inline-flex items-center justify-center gap-1"
                            >
                              <X className="w-3 h-3 shrink-0" />
                              <span>{t.cancel}</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(g.id);
                            }}
                            className="w-full h-8 px-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{lang === 'ar' ? 'حذف' : 'Delete'}</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Footer: Status + Views counter */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-semibold text-emerald-300 leading-none">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                    <span>{lang === 'ar' ? 'منشور' : 'Published'}</span>
                  </span>

                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300 font-mono tabular-nums">
                    <Eye className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span>
                      {formatCompactNumber(g.viewsCount || 0)} {t.views}
                    </span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full SEO Post Reader Modal */}
      {readingGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setReadingGuide(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 rounded-2xl max-h-[90vh] overflow-y-auto shadow-2xl"
            >
              {/* Sticky header inside reader */}
              <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 sm:px-5 py-3 bg-zinc-900/95 backdrop-blur-md border-b border-white/10">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
                  <Newspaper className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{lang === 'ar' ? 'معاينة مقال SEO' : 'SEO Post'}</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(readingGuide)}
                    className="h-8 px-3 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyLink(readingGuide)}
                    className="h-8 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-xs font-medium text-sky-200 inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadingGuide(null)}
                    aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                    className="w-8 h-8 rounded-xl hover:bg-white/[0.1] text-zinc-300 flex items-center justify-center transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-6 space-y-4">
                {getDisplaySeoCoverUrl(readingGuide) && (
                  <div className="rounded-2xl overflow-hidden aspect-[16/9] max-h-[320px] bg-zinc-950 border border-white/10">
                    <img
                      src={getDisplaySeoCoverUrl(readingGuide)!}
                      alt={getGuideTitle(readingGuide)}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                )}

                {/* Meta pills: Location, Views, Read time, Status */}
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  {(() => {
                    const code = readingGuide.country || 'GLOBAL';
                    const isGlobal = code === 'GLOBAL';
                    const hasSub = Boolean(readingGuide.city && readingGuide.city !== 'ALL' && !isGlobal);
                    const locLabel = formatReelLocation(
                      { country: code, city: readingGuide.city, neighborhood: readingGuide.area },
                      lang
                    );
                    const cObj = getCountryByCode(code);
                    return (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-zinc-300 text-[11px]">
                        {isGlobal ? (
                          <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
                        ) : hasSub ? (
                          <MapPin className="w-3 h-3 text-rose-400 shrink-0" />
                        ) : (
                          <span className="leading-none">{cObj.flag}</span>
                        )}
                        <span>{locLabel}</span>
                      </span>
                    );
                  })()}
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>{lang === 'ar' ? 'منشور' : 'Published'}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-zinc-300 font-mono tabular-nums text-[11px]">
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {formatCompactNumber(readingGuide.viewsCount || 0)} {t.views}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px]">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {readingGuide.readTimeMinutes} {t.minRead}
                    </span>
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug text-start">
                  {getGuideTitle(readingGuide)}
                </h2>

                {(() => {
                  const safeReaderLink = sanitizeExternalUrl(readingGuide.linkUrl || '');
                  const readerDomain = safeReaderLink ? getDomainName(safeReaderLink) : null;
                  if (!safeReaderLink || !readerDomain) return null;
                  return (
                    <a
                      href={safeReaderLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      dir="ltr"
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/15 border border-sky-400/25 text-xs text-sky-200 transition-colors"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0 truncate">
                        <Globe className="w-4 h-4 text-sky-300 shrink-0" />
                        <span className="truncate font-medium">{safeReaderLink}</span>
                      </span>
                      <ExternalLink className="w-4 h-4 text-sky-300 shrink-0" />
                    </a>
                  );
                })()}

                <div className="space-y-4 pt-3 border-t border-white/10 text-start">
                  {getGuideBody(readingGuide)
                    .split('\n\n')
                    .map((block, idx) =>
                      block.startsWith('## ') ? (
                        <h3 key={idx} className="text-base sm:text-lg font-semibold text-white pt-1">
                          {block.replace(/^##\s+/, '')}
                        </h3>
                      ) : (
                        <p
                          key={idx}
                          className="text-sm sm:text-[15px] text-zinc-200 leading-8 whitespace-pre-line"
                        >
                          {block}
                        </p>
                      )
                    )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Create / Edit SEO Modal */}
      {editorOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[130] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={closeEditor}
          >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-zinc-900/95 backdrop-blur-md border border-white/15 rounded-2xl p-4 sm:p-5 max-h-[90vh] overflow-y-auto space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-semibold text-white">
                {editingGuide
                  ? lang === 'ar'
                    ? 'تعديل منشور SEO'
                    : 'Edit SEO Post'
                  : lang === 'ar'
                  ? 'إنشاء منشور SEO جديد'
                  : 'New SEO Post'}
              </h3>
              <button
                type="button"
                onClick={closeEditor}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="p-2 rounded-xl hover:bg-white/[0.08] text-zinc-300 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3">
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
                  placeholder={lang === 'ar' ? 'أدخل عنوان المقال أو الشرح...' : 'Enter SEO post title...'}
                  className="w-full min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                />
              </div>

              {/* Body */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-zinc-400">
                  {lang === 'ar' ? 'النص أو المحتوى *' : 'Content *'}
                </label>
                <textarea
                  required
                  rows={5}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'اكتب محتوى المقال أو الشرح هنا...'
                      : 'Write your SEO article or guide here...'
                  }
                  className="w-full bg-white/[0.04] border border-white/10 rounded-xl p-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 resize-none transition-colors"
                />
              </div>

              {/* Tag / Category + Optional Link */}
              <div className="grid sm:grid-cols-2 gap-3">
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
                    className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">
                    {lang === 'ar' ? 'الرابط (اختياري)' : 'Link (optional)'}
                  </label>
                  <input
                    type="url"
                    dir="ltr"
                    value={linkUrl}
                    onChange={(e) => setLinkUrl(e.target.value)}
                    placeholder="https://example.com/..."
                    className="w-full min-h-[40px] bg-white/[0.04] border border-white/10 rounded-xl px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                  />
                </div>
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

              {/* Target Location */}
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

              {formError && (
                <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={closeEditor}
                  disabled={saving}
                  className="flex-1 h-10 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-sm font-medium text-zinc-200 transition-colors disabled:opacity-50"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 h-10 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-sm font-semibold text-white shadow-md shadow-rose-500/20 transition-all disabled:opacity-50"
                >
                  {saving
                    ? lang === 'ar'
                      ? 'جارٍ الحفظ...'
                      : 'Saving...'
                    : editingGuide
                    ? lang === 'ar'
                      ? 'حفظ التعديلات'
                      : 'Save Changes'
                    : lang === 'ar'
                    ? 'نشر المنشور'
                    : 'Publish Post'}
                </button>
              </div>
            </form>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
