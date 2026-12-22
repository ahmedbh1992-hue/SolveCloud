import React, { useEffect, useState } from 'react';
import { Eye, Clock, ArrowRight, ArrowLeft, Plus, X, Trash2 } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, increment, updateDoc } from 'firebase/firestore';
import type { Language, LegalDocType, SeoGuide, UserProfile } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { updateDocumentSeo } from '../lib/seoHead';

interface SeoGuidesViewProps {
  guides: SeoGuide[];
  lang: Language;
  user: UserProfile | null;
  canManageGuides: boolean;
  onOpenLegal: (doc: LegalDocType) => void;
  onGuideViewDelta: (guideId: string) => void;
  onGuidesChanged: (guide: SeoGuide, action: 'add' | 'delete') => void;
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
  onToast,
}: SeoGuidesViewProps) {
  const t = getTranslations(lang);
  const [selectedGuide, setSelectedGuide] = useState<SeoGuide | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);

  // Composer form
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [categoryAr, setCategoryAr] = useState('تحسين محركات البحث');
  const [categoryEn, setCategoryEn] = useState('SEO Strategy');
  const [contentAr, setContentAr] = useState('');
  const [contentEn, setContentEn] = useState('');
  const [saving, setSaving] = useState(false);

  // Dynamic Google SEO title, description & Article Schema JSON-LD when reading an article
  useEffect(() => {
    if (selectedGuide) {
      const title = lang === 'ar' ? selectedGuide.titleAr : selectedGuide.titleEn;
      const description =
        lang === 'ar' ? selectedGuide.metaDescriptionAr : selectedGuide.metaDescriptionEn;
      updateDocumentSeo({
        title: `${title} | SolveReels`,
        description,
        type: 'article',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'Article',
          headline: title,
          description,
          author: { '@type': 'Organization', name: selectedGuide.authorName },
          datePublished: new Date(selectedGuide.publishedAt).toISOString(),
        },
      });
    } else {
      updateDocumentSeo({
        title:
          lang === 'ar'
            ? 'شروحات SEO ودليل صنّاع المحتوى | SolveReels'
            : 'SEO Guides & Creator Playbook | SolveReels',
        description: t.seoSubtitle,
        type: 'website',
      });
    }
  }, [selectedGuide, lang, t.seoSubtitle]);

  const handleOpenGuide = async (guide: SeoGuide) => {
    setSelectedGuide({ ...guide, viewsCount: guide.viewsCount + 1 });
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
    if (!titleAr.trim() || !contentAr.trim()) return;
    setSaving(true);
    try {
      const payload: Omit<SeoGuide, 'id'> = {
        slug: (titleEn || titleAr)
          .toLowerCase()
          .replace(/[^\w\s-]/g, '')
          .trim()
          .replace(/\s+/g, '-') || `guide-${Date.now()}`,
        titleAr: titleAr.trim(),
        titleEn: (titleEn || titleAr).trim(),
        metaDescriptionAr: contentAr.trim().slice(0, 155),
        metaDescriptionEn: (contentEn || contentAr).trim().slice(0, 155),
        excerptAr: contentAr.trim().slice(0, 140),
        excerptEn: (contentEn || contentAr).trim().slice(0, 140),
        contentAr: contentAr.trim(),
        contentEn: (contentEn || contentAr).trim(),
        categoryAr: categoryAr.trim(),
        categoryEn: categoryEn.trim(),
        coverImage: '/src/assets/images/seo_guide_creator_1797651174331.jpg',
        authorName: user?.displayName || 'SolveReels Admin',
        readTimeMinutes: Math.max(2, Math.round(contentAr.trim().split(/\s+/).length / 160)),
        viewsCount: 1,
        publishedAt: Date.now(),
      };
      const ref = await addDoc(collection(db, 'seoGuides'), payload);
      onGuidesChanged({ id: ref.id, ...payload }, 'add');
      setComposerOpen(false);
      setTitleAr('');
      setTitleEn('');
      setContentAr('');
      setContentEn('');
      onToast(lang === 'ar' ? 'تم نشر مقال SEO بنجاح' : 'SEO Guide published');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'seoGuides');
      onToast(lang === 'ar' ? 'تعذر حفظ المقال' : 'Could not publish guide', 'error');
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
      onToast(lang === 'ar' ? 'تم حذف المقال' : 'Guide deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `seoGuides/${guide.id}`);
      onToast(lang === 'ar' ? 'تعذر حذف المقال' : 'Could not delete guide', 'error');
    }
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  return (
    <div className="min-h-[100dvh] bg-[#0B0B0F] lg:ps-[220px] pb-24">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 space-y-8">
        {selectedGuide ? (
          <article className="space-y-6 animate-fade-in">
            <button
              type="button"
              onClick={() => setSelectedGuide(null)}
              className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
            >
              <BackIcon className="w-4 h-4" />
              <span>{t.backToGuides}</span>
            </button>

            <div className="rounded-2xl overflow-hidden aspect-[16/9] max-h-[380px] bg-[#14141B] border border-white/10">
              <img
                src={selectedGuide.coverImage}
                alt={lang === 'ar' ? selectedGuide.titleAr : selectedGuide.titleEn}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-3 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                <span className="text-[#FF3B5C] font-medium">
                  {lang === 'ar' ? selectedGuide.categoryAr : selectedGuide.categoryEn}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <Eye className="w-3.5 h-3.5" />
                  {formatCompactNumber(selectedGuide.viewsCount)} {t.views}
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {selectedGuide.readTimeMinutes} {t.minRead}
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-white leading-snug text-balance">
                {lang === 'ar' ? selectedGuide.titleAr : selectedGuide.titleEn}
              </h1>

              <p className="text-sm text-zinc-400">
                {selectedGuide.authorName} ·{' '}
                {new Date(selectedGuide.publishedAt).toLocaleDateString(
                  lang === 'ar' ? 'ar-MA' : 'en-US'
                )}
              </p>
            </div>

            <div className="max-w-3xl space-y-5 pt-4 border-t border-white/10">
              {(lang === 'ar' ? selectedGuide.contentAr : selectedGuide.contentEn)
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
                    <p key={idx} className="text-[15px] text-zinc-200 leading-8">
                      {block}
                    </p>
                  );
                })}
            </div>
          </article>
        ) : (
          <>
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-5">
              <div className="space-y-1.5 max-w-2xl">
                <h1 className="text-2xl sm:text-3xl font-bold text-white">{t.seoTitle}</h1>
                <p className="text-sm text-zinc-400 leading-relaxed">{t.seoSubtitle}</p>
              </div>
              {canManageGuides && (
                <button
                  type="button"
                  onClick={() => setComposerOpen(true)}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] text-white text-sm font-medium transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.newGuide}</span>
                </button>
              )}
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {guides.map((guide) => (
                <article
                  key={guide.id}
                  className="group bg-[#14141B] border border-white/10 rounded-2xl overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => handleOpenGuide(guide)}
                    className="aspect-[16/10] overflow-hidden bg-[#1C1C26] text-start"
                  >
                    <img
                      src={guide.coverImage}
                      alt={lang === 'ar' ? guide.titleAr : guide.titleEn}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </button>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs text-zinc-400">
                        <span className="text-[#FF3B5C] font-medium">
                          {lang === 'ar' ? guide.categoryAr : guide.categoryEn}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatCompactNumber(guide.viewsCount)} {t.views}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {guide.readTimeMinutes} {t.minRead}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenGuide(guide)}
                        className="text-start"
                      >
                        <h2 className="text-lg font-semibold text-white group-hover:text-[#FF3B5C] transition-colors leading-snug">
                          {lang === 'ar' ? guide.titleAr : guide.titleEn}
                        </h2>
                      </button>
                      <p className="text-sm text-zinc-400 leading-relaxed line-clamp-2">
                        {lang === 'ar' ? guide.excerptAr : guide.excerptEn}
                      </p>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-white/5">
                      <button
                        type="button"
                        onClick={() => handleOpenGuide(guide)}
                        className="text-sm font-medium text-white hover:text-[#FF3B5C] transition-colors"
                      >
                        {t.readGuide}
                      </button>
                      {canManageGuides && !guide.isShowcase && (
                        <button
                          type="button"
                          onClick={() => handleDeleteGuide(guide)}
                          aria-label={t.deleteReel}
                          className="p-2 rounded-lg text-zinc-400 hover:text-[#FF3B5C] hover:bg-white/5"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {/* Legal Footer Links */}
        <footer className="pt-8 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-400">
          <span>© 2026 SolveReels</span>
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
            className="w-full max-w-xl bg-[#14141B] border border-white/10 rounded-2xl p-5 max-h-[90vh] overflow-y-auto space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-semibold text-white">{t.newGuide}</h3>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateGuide} className="space-y-3">
              <input
                type="text"
                required
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                placeholder="عنوان المقال بالعربية *"
                className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white"
              />
              <input
                type="text"
                dir="ltr"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                placeholder="Article Title (English)"
                className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={categoryAr}
                  onChange={(e) => setCategoryAr(e.target.value)}
                  placeholder="التصنيف بالعربية"
                  className="w-full min-h-[40px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-xs text-white"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={categoryEn}
                  onChange={(e) => setCategoryEn(e.target.value)}
                  placeholder="Category (EN)"
                  className="w-full min-h-[40px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-xs text-white"
                />
              </div>
              <textarea
                required
                rows={5}
                value={contentAr}
                onChange={(e) => setContentAr(e.target.value)}
                placeholder="محتوى المقال بالعربية (استخدم ## للعناوين الفرعية)"
                className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl p-3 text-sm text-white resize-none"
              />
              <textarea
                rows={4}
                dir="ltr"
                value={contentEn}
                onChange={(e) => setContentEn(e.target.value)}
                placeholder="English article content (optional)"
                className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl p-3 text-sm text-white resize-none"
              />
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] disabled:opacity-50 text-white text-sm font-semibold"
              >
                {saving ? t.loading : t.publishBtn}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
