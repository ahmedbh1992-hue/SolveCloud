import React, { useEffect, useRef, useState } from 'react';
import { Send, Image as ImageIcon, X } from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  increment,
} from 'firebase/firestore';
import type { ChatMessage, Language, UserProfile } from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { uploadToCloudinary } from '../lib/cloudinary';
import { getTranslations } from '../lib/i18n';

interface SupportChatProps {
  threadUserId: string;
  threadUserName: string;
  threadUserEmail: string;
  threadUserAvatar: string;
  currentUser: UserProfile;
  senderRole: 'user' | 'admin' | 'moderator';
  lang: Language;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function SupportChat({
  threadUserId,
  threadUserName,
  threadUserEmail,
  threadUserAvatar,
  currentUser,
  senderRole,
  lang,
  onToast,
}: SupportChatProps) {
  const t = getTranslations(lang);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!threadUserId) return;
    const path = `chats/${threadUserId}/messages`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<ChatMessage, 'id'>),
          }))
        );
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [threadUserId]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadToCloudinary(file, 'image');
      setImageUrl(res.secureUrl);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Image upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed && !imageUrl) return;
    setSending(true);
    try {
      const msg: Omit<ChatMessage, 'id'> = {
        senderId: currentUser.uid,
        senderName: currentUser.displayName,
        senderRole,
        text: trimmed.slice(0, 1000),
        ...(imageUrl ? { imageUrl } : {}),
        createdAt: Date.now(),
      };
      await addDoc(collection(db, `chats/${threadUserId}/messages`), msg);
      await setDoc(
        doc(db, 'chats', threadUserId),
        {
          userId: threadUserId,
          userName: threadUserName,
          userEmail: threadUserEmail,
          userAvatar: threadUserAvatar,
          lastMessage: trimmed || (lang === 'ar' ? '📷 صورة' : '📷 Image'),
          lastMessageAt: Date.now(),
          unreadByAdmin: senderRole === 'user' ? increment(1) : 0,
          unreadByUser: senderRole !== 'user' ? increment(1) : 0,
        },
        { merge: true }
      );
      setText('');
      setImageUrl('');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `chats/${threadUserId}`);
      onToast(lang === 'ar' ? 'تعذر إرسال الرسالة' : 'Failed to send message', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-[460px] bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl overflow-hidden">
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <p className="text-sm text-zinc-500 text-center py-14">{t.allCaughtUp}</p>
        ) : (
          messages.map((m) => {
            const mine = m.senderId === currentUser.uid;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm space-y-2 ${
                    mine
                      ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
                      : 'bg-white/[0.06] text-zinc-100 border border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-[10px] opacity-80">
                    <span>{m.senderName}</span>
                    {m.senderRole !== 'user' && (
                      <span>· {m.senderRole === 'admin' ? t.superAdminBadge : t.moderatorBadge}</span>
                    )}
                  </div>
                  {m.imageUrl && (
                    <a href={m.imageUrl} target="_blank" rel="noopener noreferrer">
                      <img
                        src={m.imageUrl}
                        alt="Attachment"
                        referrerPolicy="no-referrer"
                        className="rounded-xl max-h-56 object-cover border border-white/15"
                      />
                    </a>
                  )}
                  {m.text && <p className="break-words leading-relaxed">{m.text}</p>}
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {imageUrl && (
        <div className="px-4 py-2 border-t border-white/10 bg-[#09090b]/60 backdrop-blur-md flex items-center gap-3">
          <img
            src={imageUrl}
            alt="Preview"
            className="w-12 h-12 rounded-xl object-cover border border-white/15"
          />
          <button
            type="button"
            onClick={() => setImageUrl('')}
            className="text-xs text-rose-400 hover:underline flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            <span>{t.cancel}</span>
          </button>
        </div>
      )}

      <form
        onSubmit={handleSend}
        className="p-3 border-t border-white/10 bg-[#09090b]/80 backdrop-blur-md flex items-center gap-2"
      >
        <label className="cursor-pointer min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 shrink-0 transition-colors">
          <ImageIcon className="w-4 h-4" />
          <input
            type="file"
            accept="image/*"
            onChange={handleImagePick}
            disabled={uploading}
            className="sr-only"
          />
        </label>
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={uploading ? t.uploading : t.typeMessage}
          maxLength={1000}
          className="flex-1 min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
        />
        <button
          type="submit"
          disabled={sending || uploading || (!text.trim() && !imageUrl)}
          className="min-h-[42px] px-4 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-50 text-white text-sm font-medium flex items-center gap-1.5 shrink-0 shadow-lg shadow-rose-500/20 transition-all"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{t.sendMessage}</span>
        </button>
      </form>
    </div>
  );
}
