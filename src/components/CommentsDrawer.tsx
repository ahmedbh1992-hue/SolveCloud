import React, { useEffect, useState } from 'react';
import { X, Send, MessageCircle } from 'lucide-react';
import {
  collection,
  addDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  doc,
  updateDoc,
  increment,
} from 'firebase/firestore';
import type { Language, ReelComment, ReelPost, UserProfile } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getTranslations } from '../lib/i18n';

interface CommentsDrawerProps {
  reel: ReelPost | null;
  user: UserProfile | null;
  lang: Language;
  onClose: () => void;
  onRequireAuth: () => void;
  onCommentCountDelta?: (reelId: string, delta: number) => void;
}

export function CommentsDrawer({
  reel,
  user,
  lang,
  onClose,
  onRequireAuth,
  onCommentCountDelta,
}: CommentsDrawerProps) {
  const t = getTranslations(lang);
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!reel || reel.isShowcase) {
      setComments([]);
      return;
    }
    setLoading(true);
    const path = `reels/${reel.id}/comments`;
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: ReelComment[] = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ReelComment, 'id'>),
        }));
        setComments(list);
        setLoading(false);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, path);
        setLoading(false);
      }
    );
    return unsub;
  }, [reel]);

  if (!reel) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!user) {
      onRequireAuth();
      return;
    }

    setSubmitting(true);
    const newComment: Omit<ReelComment, 'id'> = {
      reelId: reel.id,
      authorId: user.uid,
      authorName: user.displayName,
      authorUsername: user.username,
      authorAvatar: user.photoURL,
      text: trimmed.slice(0, 500),
      createdAt: Date.now(),
    };

    try {
      if (reel.isShowcase) {
        setComments((prev) => [{ id: `local-${Date.now()}`, ...newComment }, ...prev]);
        onCommentCountDelta?.(reel.id, 1);
      } else {
        const path = `reels/${reel.id}/comments`;
        await addDoc(collection(db, path), newComment);
        await updateDoc(doc(db, 'reels', reel.id), { commentsCount: increment(1) });
        onCommentCountDelta?.(reel.id, 1);
      }
      setText('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reels/${reel.id}/comments`);
      // Optimistically show comment in UI if rules block guest writes
      setComments((prev) => [{ id: `temp-${Date.now()}`, ...newComment }, ...prev]);
      setText('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/65 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg bg-zinc-900/90 backdrop-blur-md border border-white/10 rounded-t-3xl sm:rounded-2xl h-[70vh] sm:h-[600px] flex flex-col animate-sheet-up overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mt-3 sm:hidden" />
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#09090b]/50 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-rose-400" />
            <h3 className="text-sm font-semibold text-zinc-100 inline-flex items-center gap-2">
              <span>{t.comments}</span>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] text-zinc-300 tabular-nums font-mono">
                {comments.length || reel.commentsCount}
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-300 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading ? (
            <p className="text-sm text-zinc-400 text-center py-8">{t.loading}</p>
          ) : comments.length === 0 ? (
            <p className="text-sm text-zinc-400 text-center py-10">{t.noCommentsYet}</p>
          ) : (
            comments.map((comment) => (
              <div key={comment.id} className="flex items-start gap-3">
                <img
                  src={comment.authorAvatar || '/src/assets/images/reel_tech_headphones_1797651175739.jpg'}
                  alt={comment.authorName}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-white/10 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-semibold text-white truncate">{comment.authorName}</span>
                    <span className="text-zinc-500 font-mono">
                      {new Date(comment.createdAt).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'en-US')}
                    </span>
                  </div>
                  <p className="text-sm text-zinc-200 mt-1 break-words leading-relaxed">{comment.text}</p>
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-white/10 flex items-center gap-2 pb-safe bg-[#09090b]/80 backdrop-blur-md"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? t.addCommentPlaceholder : t.signInPrompt}
            maxLength={500}
            className="flex-1 min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
          />
          <button
            type="submit"
            disabled={submitting || (!text.trim() && !!user)}
            className="min-h-[42px] min-w-[42px] px-4 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-50 text-white text-sm font-medium flex items-center justify-center gap-1.5 shadow-lg shadow-rose-500/20 transition-all"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">{t.postComment}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
