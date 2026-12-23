import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Send,
  ShieldCheck,
  ExternalLink,
  Users,
  Clock,
  CheckCircle2,
  CircleDot,
  AlertTriangle,
  ImagePlus,
  Loader2,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import type {
  EscrowChat,
  EscrowMessage,
  EscrowSenderRole,
  EscrowStatus,
  Language,
  UserProfile,
} from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { uploadToCloudinary } from '../lib/cloudinary';
import { sanitizeExternalUrl } from '../lib/linkVerifier';

export function getEscrowStatusMeta(status: EscrowStatus, lang: Language) {
  switch (status) {
    case 'in_review':
      return {
        label: lang === 'ar' ? 'قيد المراجعة' : 'In Review',
        className: 'bg-amber-500/15 border-amber-500/30 text-amber-300',
        activeBtn: 'bg-amber-500 text-zinc-950 border-amber-400',
        icon: Clock,
      };
    case 'completed':
      return {
        label: lang === 'ar' ? 'مكتمل' : 'Completed',
        className: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
        activeBtn: 'bg-emerald-500 text-zinc-950 border-emerald-400',
        icon: CheckCircle2,
      };
    case 'disputed':
      return {
        label: lang === 'ar' ? 'متنازع عليه' : 'Disputed',
        className: 'bg-rose-500/15 border-rose-500/35 text-rose-300',
        activeBtn: 'bg-rose-500 text-white border-rose-400',
        icon: AlertTriangle,
      };
    case 'open':
    default:
      return {
        label: lang === 'ar' ? 'مفتوح' : 'Open',
        className: 'bg-sky-500/15 border-sky-500/30 text-sky-300',
        activeBtn: 'bg-sky-500 text-zinc-950 border-sky-400',
        icon: CircleDot,
      };
  }
}

interface EscrowChatModalProps {
  chat: EscrowChat | null;
  currentUser: UserProfile;
  isAdmin: boolean;
  isSuperAdmin?: boolean;
  lang: Language;
  onClose: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function EscrowChatModal({
  chat,
  currentUser,
  isAdmin,
  isSuperAdmin = false,
  lang,
  onClose,
  onToast,
}: EscrowChatModalProps) {
  const [liveChat, setLiveChat] = useState<EscrowChat | null>(chat);
  const [messages, setMessages] = useState<EscrowMessage[]>([]);
  const [text, setText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const endRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadSeqRef = useRef(0);

  useEffect(() => {
    setLiveChat(chat);
  }, [chat]);

  // Close lightbox first, then modal on Escape
  useEffect(() => {
    if (!chat) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxImage) {
          setLightboxImage(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chat, lightboxImage, onClose]);

  // Revoke object URL preview when changed or unmounted
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Live sync parent escrow chat document (status, title, etc.)
  useEffect(() => {
    if (!chat?.id) return;
    const unsub = onSnapshot(
      doc(db, 'escrowChats', chat.id),
      (snap) => {
        if (snap.exists()) {
          setLiveChat({
            id: snap.id,
            ...(snap.data() as Omit<EscrowChat, 'id'>),
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `escrowChats/${chat.id}`)
    );
    return unsub;
  }, [chat?.id]);

  // Live sync chronological messages
  useEffect(() => {
    if (!chat?.id) {
      setMessages([]);
      return;
    }
    const path = `escrowChats/${chat.id}/messages`;
    const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(200));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EscrowMessage, 'id'>),
          }))
        );
        setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return unsub;
  }, [chat?.id]);

  if (!chat || !liveChat) return null;

  const statusMeta = getEscrowStatusMeta(liveChat.status || 'open', lang);
  const StatusIcon = statusMeta.icon;
  const safeOfferUrl = sanitizeExternalUrl(liveChat.offerUrl);

  const getMySenderRole = (): EscrowSenderRole => {
    if (isAdmin && currentUser.uid !== liveChat.buyerId && currentUser.uid !== liveChat.sellerId) {
      return isSuperAdmin ? 'admin' : 'moderator';
    }
    if (isSuperAdmin) return 'admin';
    if (isAdmin) return 'moderator';
    if (currentUser.uid === liveChat.sellerId) return 'seller';
    return 'buyer';
  };

  const clearAttachment = () => {
    uploadSeqRef.current += 1;
    setUploadingImage(false);
    setImageUrl('');
    setPreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return '';
    });
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onToast(lang === 'ar' ? 'يرجى اختيار ملف صورة فقط' : 'Please select an image file', 'error');
      e.target.value = '';
      return;
    }
    const seq = uploadSeqRef.current + 1;
    uploadSeqRef.current = seq;
    const localPreview = URL.createObjectURL(file);
    setPreviewUrl((prev) => {
      if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return localPreview;
    });
    setImageUrl('');
    setUploadingImage(true);
    try {
      const res = await uploadToCloudinary(file, 'image');
      if (uploadSeqRef.current !== seq) return;
      setImageUrl(res.secureUrl);
    } catch (err) {
      if (uploadSeqRef.current !== seq) return;
      clearAttachment();
      onToast(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'تعذر رفع الصورة'
          : 'Failed to upload image',
        'error'
      );
    } finally {
      if (uploadSeqRef.current === seq) {
        setUploadingImage(false);
      }
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if ((!trimmed && !imageUrl) || sending || uploadingImage) return;
    setSending(true);
    try {
      const now = Date.now();
      const senderRole = getMySenderRole();
      const newMsg: Omit<EscrowMessage, 'id'> = {
        senderId: currentUser.uid,
        senderName:
          currentUser.displayName || currentUser.username || (lang === 'ar' ? 'مستخدم' : 'User'),
        senderRole,
        text: trimmed.slice(0, 1200),
        ...(imageUrl ? { imageUrl } : {}),
        createdAt: now,
      };
      await addDoc(collection(db, `escrowChats/${liveChat.id}/messages`), newMsg);
      await updateDoc(doc(db, 'escrowChats', liveChat.id), {
        lastMessage: trimmed
          ? trimmed.slice(0, 160)
          : lang === 'ar'
          ? '📷 صورة'
          : '📷 Image',
        updatedAt: now,
      });
      setText('');
      clearAttachment();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `escrowChats/${liveChat.id}/messages`);
      onToast(
        lang === 'ar' ? 'تعذر إرسال الرسالة، حاول مجددًا' : 'Failed to send message',
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  const handleStatusChange = async (nextStatus: EscrowStatus) => {
    if (!isAdmin || updatingStatus || liveChat.status === nextStatus) return;
    setUpdatingStatus(true);
    try {
      await updateDoc(doc(db, 'escrowChats', liveChat.id), {
        status: nextStatus,
        updatedAt: Date.now(),
      });
      const label = getEscrowStatusMeta(nextStatus, lang).label;
      onToast(
        lang === 'ar' ? `تم تحديث حالة الصفقة إلى: ${label}` : `Deal status updated to: ${label}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `escrowChats/${liveChat.id}`);
      onToast(lang === 'ar' ? 'تعذر تحديث الحالة' : 'Failed to update status', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const getRoleBadge = (role: EscrowSenderRole) => {
    if (role === 'admin' || role === 'moderator') {
      return {
        label: lang === 'ar' ? 'أدمن / وسيط' : 'Admin / Escrow',
        isEscrowAdmin: true,
        className: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
      };
    }
    if (role === 'seller') {
      return {
        label: lang === 'ar' ? 'بائع' : 'Seller',
        isEscrowAdmin: false,
        className: 'bg-white/[0.08] border-white/10 text-zinc-300',
      };
    }
    return {
      label: lang === 'ar' ? 'مشتري' : 'Buyer',
      isEscrowAdmin: false,
      className: 'bg-sky-500/15 border-sky-400/25 text-sky-200',
    };
  };

  const statusOptions: EscrowStatus[] = ['open', 'in_review', 'completed', 'disputed'];

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl h-[92dvh] sm:h-[680px] sm:max-h-[88vh] bg-[#0c0c0f] border border-white/10 sm:rounded-3xl rounded-t-3xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <header className="shrink-0 bg-zinc-900/90 border-b border-white/10 px-4 pt-3.5 pb-3 space-y-2.5 pt-safe">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4.5 h-4.5 text-emerald-400 shrink-0" />
                <h3 className="text-sm sm:text-base font-bold text-white truncate">
                  {liveChat.reelTitle ||
                    (liveChat.type === 'banner_activation'
                      ? lang === 'ar'
                        ? 'طلب تفعيل بانر'
                        : 'Banner Activation'
                      : lang === 'ar'
                      ? 'وساطة صفقة'
                      : 'Escrow Deal')}
                </h3>
                {liveChat.type === 'banner_activation' && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200 whitespace-nowrap shrink-0">
                    {lang === 'ar' ? 'تفعيل بانر' : 'Activation'}
                  </span>
                )}
                {liveChat.priceText && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[11px] font-bold text-rose-200 whitespace-nowrap shrink-0">
                    {liveChat.priceText}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-zinc-400">
                <span className="inline-flex items-center gap-1 font-medium text-zinc-300">
                  <Users className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>
                    {liveChat.type === 'banner_activation'
                      ? lang === 'ar'
                        ? 'صاحب الفيديو • أدمن'
                        : 'Creator • Admin'
                      : lang === 'ar'
                      ? 'مشتري • بائع • أدمن'
                      : 'Buyer • Seller • Admin'}
                  </span>
                </span>
                <span className="text-zinc-600">|</span>
                <span className="truncate max-w-[200px]">
                  {liveChat.type === 'banner_activation'
                    ? liveChat.buyerName
                    : `${liveChat.buyerName} · ${liveChat.sellerName}`}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {safeOfferUrl && (
                <a
                  href={safeOfferUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={lang === 'ar' ? 'فتح رابط العرض' : 'Open offer link'}
                  aria-label={lang === 'ar' ? 'فتح رابط العرض' : 'Open offer link'}
                  className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                </a>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Status badge + Admin-only status controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${statusMeta.className}`}
            >
              <StatusIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{statusMeta.label}</span>
            </span>

            {isAdmin && (
              <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-xl p-0.5">
                {statusOptions.map((opt) => {
                  const meta = getEscrowStatusMeta(opt, lang);
                  const active = (liveChat.status || 'open') === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => handleStatusChange(opt)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap border transition-all disabled:opacity-50 ${
                        active
                          ? meta.activeBtn
                          : 'border-transparent text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
                      }`}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </header>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {/* Safety intro notice */}
          <div className="rounded-2xl bg-emerald-500/[0.07] border border-emerald-500/20 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-200/90 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <p>
              {liveChat.type === 'banner_activation'
                ? lang === 'ar'
                  ? 'أرسل طلب إعادة تفعيل البانر هنا. يمكنك إرفاق صورة إيصال التحويل عبر زر الصورة بالأسفل لتفعيل البانر ورفع الحد فورًا من طرف الأدمن.'
                  : 'Send your banner reactivation request here. Attach a payment receipt image using the image button below for Admin review.'
                : lang === 'ar'
                ? 'هذه محادثة وساطة ثلاثية آمنة تضم المشتري والبائع ووسيط الإدارة. لا تحوّل أي مبلغ قبل تأكيد الأدمن هنا.'
                : 'This is a 3-party escrow chat connecting Buyer, Seller, and Admin. Do not send funds before admin confirmation here.'}
            </p>
          </div>

          {messages.length === 0 ? (
            <p className="text-center text-xs text-zinc-500 py-10">
              {lang === 'ar'
                ? 'ابدأ المحادثة بكتابة تفاصيل الصفقة أو استفسارك لوسيط الأدمن.'
                : 'Start by writing the deal details or your question for the admin escrow.'}
            </p>
          ) : (
            messages.map((m) => {
              const mine = m.senderId === currentUser.uid;
              const badge = getRoleBadge(m.senderRole);
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed space-y-1.5 ${
                      badge.isEscrowAdmin
                        ? 'bg-emerald-500/15 border border-emerald-400/35 text-emerald-50'
                        : mine
                        ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white'
                        : 'bg-white/[0.06] border border-white/10 text-zinc-100'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[11px] font-semibold ${
                          badge.isEscrowAdmin
                            ? 'text-emerald-200'
                            : mine
                            ? 'text-rose-100'
                            : 'text-zinc-300'
                        }`}
                      >
                        {m.senderName}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-semibold leading-none ${badge.className}`}
                      >
                        {badge.isEscrowAdmin && <ShieldCheck className="w-2.5 h-2.5 shrink-0" />}
                        <span>{badge.label}</span>
                      </span>
                    </div>
                    {m.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setLightboxImage(m.imageUrl || null)}
                        className="block w-full overflow-hidden rounded-xl border border-white/15 bg-black/30 focus:outline-none focus:ring-2 focus:ring-emerald-400/50"
                        aria-label={lang === 'ar' ? 'عرض الصورة بحجم كامل' : 'View full image'}
                      >
                        <img
                          src={m.imageUrl}
                          alt={m.text || (lang === 'ar' ? 'صورة مرفقة' : 'Attached image')}
                          referrerPolicy="no-referrer"
                          className="max-h-56 w-auto max-w-full rounded-xl object-cover cursor-zoom-in transition-transform hover:scale-[1.02]"
                        />
                      </button>
                    )}
                    {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
                    <p
                      className={`text-[10px] font-mono tabular-nums ${
                        badge.isEscrowAdmin
                          ? 'text-emerald-300/70'
                          : mine
                          ? 'text-white/75'
                          : 'text-zinc-500'
                      }`}
                    >
                      {new Date(m.createdAt).toLocaleTimeString(
                        lang === 'ar' ? 'ar-MA' : 'en-US',
                        { hour: '2-digit', minute: '2-digit' }
                      )}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={endRef} />
        </div>

        {/* Message Composer with Image Attachment */}
        <div className="shrink-0 bg-zinc-900/90 border-t border-white/10 pb-safe">
          {(previewUrl || imageUrl) && (
            <div className="px-3 pt-2.5 flex items-center gap-2.5">
              <div className="relative inline-block">
                <img
                  src={previewUrl || imageUrl}
                  alt={lang === 'ar' ? 'معاينة الصورة' : 'Image preview'}
                  referrerPolicy="no-referrer"
                  className="h-16 w-16 rounded-xl object-cover border border-white/15 bg-black/40"
                />
                {uploadingImage && (
                  <div className="absolute inset-0 rounded-xl bg-black/60 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 text-emerald-400 animate-spin" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={clearAttachment}
                  aria-label={lang === 'ar' ? 'إلغاء الصورة' : 'Remove image'}
                  className="absolute -top-1.5 -end-1.5 w-5 h-5 rounded-full bg-zinc-950 border border-white/25 text-zinc-100 hover:bg-rose-600 hover:border-rose-500 flex items-center justify-center transition-colors shadow-md"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <span className="text-[11px] text-zinc-400">
                {uploadingImage
                  ? lang === 'ar'
                    ? 'جارٍ رفع الصورة...'
                    : 'Uploading image...'
                  : lang === 'ar'
                  ? 'الصورة جاهزة للإرسال'
                  : 'Image ready to send'}
              </span>
            </div>
          )}

          <form onSubmit={handleSend} className="p-3 flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImagePick}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingImage || sending}
              title={lang === 'ar' ? 'إرفاق صورة' : 'Attach image'}
              aria-label={lang === 'ar' ? 'إرفاق صورة' : 'Attach image'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 disabled:opacity-40 transition-colors shrink-0"
            >
              {uploadingImage ? (
                <Loader2 className="w-4.5 h-4.5 text-emerald-400 animate-spin" />
              ) : (
                <ImagePlus className="w-4.5 h-4.5" />
              )}
            </button>
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                lang === 'ar'
                  ? 'اكتب رسالتك للمشتري والبائع والأدمن...'
                  : 'Write a message to buyer, seller & admin...'
              }
              className="flex-1 min-h-[44px] bg-white/[0.05] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-400/50 transition-colors"
            />
            <button
              type="submit"
              disabled={sending || uploadingImage || (!text.trim() && !imageUrl)}
              aria-label={lang === 'ar' ? 'إرسال' : 'Send'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-zinc-950 font-semibold shadow-lg shadow-emerald-500/20 disabled:opacity-40 transition-all shrink-0"
            >
              <Send className="w-4.5 h-4.5" />
            </button>
          </form>
        </div>
      </div>

      {/* Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[150] bg-black/92 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxImage(null);
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxImage(null);
            }}
            aria-label={lang === 'ar' ? 'إغلاق الصورة' : 'Close image'}
            className="absolute top-4 end-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt={lang === 'ar' ? 'صورة بالحجم الكامل' : 'Full size image'}
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[94vw] rounded-2xl border border-white/15 object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
