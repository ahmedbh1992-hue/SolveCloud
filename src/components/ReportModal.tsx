import React, { useState } from 'react';
import { X, Flag } from 'lucide-react';
import { addDoc, collection } from 'firebase/firestore';
import type { Language, ReelPost, UserProfile } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getTranslations } from '../lib/i18n';

interface ReportModalProps {
  reel: ReelPost | null;
  user: UserProfile | null;
  lang: Language;
  onClose: () => void;
  onSubmitted: (msg: string) => void;
}

const REASONS = {
  ar: [
    'رابط مضلل أو غير آمن',
    'كود خصم غير شغال',
    'محتوى غير لائق أو مخالف',
    'انتحال شخصية أو حقوق ملكية',
    'احتيال أو سبام',
  ],
  en: [
    'Misleading or unsafe link',
    'Expired / fake promo code',
    'Inappropriate content',
    'Impersonation or copyright',
    'Scam or spam',
  ],
};

export function ReportModal({ reel, user, lang, onClose, onSubmitted }: ReportModalProps) {
  const t = getTranslations(lang);
  const [reason, setReason] = useState(REASONS[lang][0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!reel) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await addDoc(collection(db, 'reports'), {
        reelId: reel.id,
        reelTitle: reel.productTitle || reel.caption.slice(0, 60),
        reelAuthorName: reel.authorName,
        reporterId: user?.uid || 'guest',
        reporterName: user?.displayName || 'Guest',
        reason,
        details: details.trim().slice(0, 500),
        status: 'open',
        createdAt: Date.now(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reports');
    } finally {
      setSubmitting(false);
      onSubmitted(t.reportSent);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[#14141B] border border-white/10 rounded-t-3xl sm:rounded-2xl p-5 animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-[#FF3B5C]" />
            <h3 className="text-base font-semibold text-white">{t.reportTitle}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl hover:bg-white/10 text-zinc-300"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-400">{t.reportReason}</label>
            <div className="grid gap-1.5">
              {REASONS[lang].map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setReason(item)}
                  className={`w-full text-start px-3.5 py-2.5 rounded-xl text-sm border transition-colors ${
                    reason === item
                      ? 'bg-[#FF3B5C]/15 border-[#FF3B5C] text-white'
                      : 'bg-[#0B0B0F] border-white/10 text-zinc-300 hover:bg-white/5'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">{t.reportDetails}</label>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              rows={3}
              maxLength={500}
              className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl p-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#FF3B5C] resize-none"
            />
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-sm font-medium text-white transition-colors"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[44px] rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] disabled:opacity-50 text-sm font-medium text-white transition-colors"
            >
              {t.submitReport}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
