import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  Share2,
  Edit3,
  Trash2,
  Wallet,
  MessageSquare,
  ShieldCheck,
  LogOut,
  Bookmark,
  Film,
  Image as ImageIcon,
  Play,
  Pause,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Check,
  X,
  AlertCircle,
  Smartphone,
  Tablet,
  Monitor,
  Globe,
  Settings,
  Handshake,
  BadgeCheck,
  Crown,
  UserPlus,
  UserMinus,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
  limit,
} from 'firebase/firestore';
import type {
  EscrowChat,
  Language,
  LegalDocType,
  ReelPost,
  UserProfile,
  WithdrawalMethod,
  WithdrawalRequest,
} from '../types';
import {
  db,
  handleFirestoreError,
  OperationType,
  USD_PER_1000_VIEWS,
  USD_TO_MAD_RATE,
} from '../lib/firebase';
import { uploadToCloudinary } from '../lib/cloudinary';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { SupportChat } from './SupportChat';
import { EscrowChatModal, getEscrowStatusMeta } from './EscrowChatModal';
import { PasswordAuthForm } from './PasswordAuthForm';
import { normalizeUsername } from '../services/authService';
import {
  canViewerSeeReel,
  getReelClickLimit,
  hasReachedClickLimit,
  isReelPaused,
} from '../lib/reelStatus';
import {
  OWNER_UID,
  OWNER_USERNAME,
  canManageAdminRole,
  hasAdminAccess,
  isOwnerUser,
  isSecondaryAdmin,
  normalizeUserRole,
} from '../lib/roles';
import { updateStoredUserAdminFields } from '../services/authService';
import { formatDealCode, normalizeDealCode } from '../lib/dealCode';

interface ProfileViewProps {
  lang: Language;
  user: UserProfile | null;
  reels: ReelPost[];
  publicUsername: string | null;
  canAccessAdmin: boolean;
  isSuperAdmin: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onUpdateUserProfile: (updates: Partial<UserProfile>) => Promise<void>;
  onEditReel: (reel: ReelPost) => void;
  onToggleReelStatus: (reel: ReelPost) => void;
  onUpdateDealCode?: (reel: ReelPost, rawCode: string) => Promise<boolean>;
  onDeleteReelLocal: (reelId: string) => void;
  onOpenReelInFeed: (reelId: string) => void;
  onClearPublicProfile: () => void;
  onOpenAdmin: () => void;
  onOpenLegal: (doc: LegalDocType) => void;
  onOpenSettings: () => void;
  onToggleLang: () => void;
  onShareApp: () => void;
  onAuthSuccess?: (user: UserProfile) => void;
  onContactAdminActivation?: (reel: ReelPost) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

type ProfileTab = 'reels' | 'saved' | 'wallet' | 'escrow' | 'chat';

export function ProfileView({
  lang,
  user,
  reels,
  publicUsername,
  canAccessAdmin,
  isSuperAdmin,
  onSignIn,
  onSignOut,
  onUpdateUserProfile,
  onEditReel,
  onToggleReelStatus,
  onUpdateDealCode,
  onDeleteReelLocal,
  onOpenReelInFeed,
  onClearPublicProfile,
  onOpenAdmin,
  onOpenLegal,
  onOpenSettings,
  onToggleLang,
  onShareApp,
  onAuthSuccess,
  onContactAdminActivation,
  onToast,
}: ProfileViewProps) {
  const t = getTranslations(lang);
  const [activeTab, setActiveTab] = useState<ProfileTab>('reels');
  const [buyerEscrows, setBuyerEscrows] = useState<EscrowChat[]>([]);
  const [sellerEscrows, setSellerEscrows] = useState<EscrowChat[]>([]);
  const [selectedEscrowChat, setSelectedEscrowChat] = useState<EscrowChat | null>(null);

  // Edit profile state
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(user?.displayName || '');
  const [editUsername, setEditUsername] = useState(user?.username || '');
  const [editBio, setEditBio] = useState(user?.bio || '');
  const [editPhoto, setEditPhoto] = useState(user?.photoURL || '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Public profile lookup (?profile=username)
  const [publicProfile, setPublicProfile] = useState<UserProfile | null>(null);
  const [busyRoleUid, setBusyRoleUid] = useState<string | null>(null);
  const [dealCodeDrafts, setDealCodeDrafts] = useState<Record<string, string>>({});
  const [savingCodeId, setSavingCodeId] = useState<string | null>(null);

  // Wallet withdrawal state
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [wAmount, setWAmount] = useState('5');
  const [wMethod, setWMethod] = useState<WithdrawalMethod>('MAD_CASHPLUS');
  const [wDetails, setWDetails] = useState('');
  const [wProofUrl, setWProofUrl] = useState('');
  const [wUploading, setWUploading] = useState(false);
  const [wSubmitting, setWSubmitting] = useState(false);

  const isViewingOtherPublic = !!(
    publicUsername && (!user || publicUsername.toLowerCase() !== user.username.toLowerCase())
  );

  useEffect(() => {
    if (user) {
      setEditName(user.displayName);
      setEditUsername(user.username);
      setEditBio(user.bio || '');
      setEditPhoto(user.photoURL || '');
    }
  }, [user]);

  useEffect(() => {
    if (!isViewingOtherPublic || !publicUsername) {
      setPublicProfile(null);
      return;
    }
    const lower = normalizeUsername(publicUsername);
    if (!lower) {
      setPublicProfile(null);
      return;
    }
    if (lower === OWNER_USERNAME) {
      const unsubOwner = onSnapshot(
        doc(db, 'users', OWNER_UID),
        (snap) => {
          if (snap.exists()) {
            const data = snap.data() as UserProfile;
            setPublicProfile(normalizeUserRole({ ...data, uid: data.uid || snap.id }));
          } else {
            setPublicProfile(null);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, `users/${OWNER_UID}`)
      );
      return unsubOwner;
    }
    let cancelled = false;
    const q = query(
      collection(db, 'users'),
      where('username', '==', lower),
      limit(1)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (!snap.empty) {
          const data = snap.docs[0].data() as UserProfile;
          setPublicProfile(normalizeUserRole({ ...data, uid: data.uid || snap.docs[0].id }));
        } else {
          // Fallback scan for legacy unnormalized usernames (e.g. "@modi" or "Modi")
          getDocs(query(collection(db, 'users'), limit(200)))
            .then((scanSnap) => {
              if (cancelled) return;
              const matchedDoc = scanSnap.docs.find((d) => {
                const data = d.data() as Partial<UserProfile>;
                return normalizeUsername(data.username || '') === lower;
              });
              if (matchedDoc) {
                const data = matchedDoc.data() as UserProfile;
                setPublicProfile(
                  normalizeUserRole({ ...data, uid: data.uid || matchedDoc.id })
                );
              } else {
                setPublicProfile(null);
              }
            })
            .catch(() => {
              if (!cancelled) setPublicProfile(null);
            });
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [isViewingOtherPublic, publicUsername]);

  // Listen to own withdrawal requests
  useEffect(() => {
    if (!user) {
      setWithdrawals([]);
      return;
    }
    const q = query(
      collection(db, 'withdrawals'),
      where('userId', '==', user.uid),
      limit(30)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<WithdrawalRequest, 'id'>),
          }))
          .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setWithdrawals(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
    );
    return unsub;
  }, [user]);

  // Listen to 3-party escrow chats where user is buyer or seller (single-field queries to avoid composite indexes)
  useEffect(() => {
    if (!user) {
      setBuyerEscrows([]);
      setSellerEscrows([]);
      return;
    }
    const qBuyer = query(
      collection(db, 'escrowChats'),
      where('buyerId', '==', user.uid),
      limit(50)
    );
    const qSeller = query(
      collection(db, 'escrowChats'),
      where('sellerId', '==', user.uid),
      limit(50)
    );
    const uBuyer = onSnapshot(
      qBuyer,
      (snap) =>
        setBuyerEscrows(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EscrowChat, 'id'>) }))
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, 'escrowChats')
    );
    const uSeller = onSnapshot(
      qSeller,
      (snap) =>
        setSellerEscrows(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EscrowChat, 'id'>) }))
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, 'escrowChats')
    );
    return () => {
      uBuyer();
      uSeller();
    };
  }, [user]);

  const myEscrowChats = useMemo(() => {
    const map = new Map<string, EscrowChat>();
    for (const c of buyerEscrows) map.set(c.id, c);
    for (const c of sellerEscrows) map.set(c.id, c);
    return Array.from(map.values()).sort(
      (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)
    );
  }, [buyerEscrows, sellerEscrows]);

  const myReels = useMemo(
    () =>
      user
        ? reels.filter(
            (r) =>
              r.authorId === user.uid ||
              normalizeUsername(r.authorUsername || '') ===
                normalizeUsername(user.username || '')
          )
        : [],
    [reels, user]
  );

  const savedReels = useMemo(
    () => (user ? reels.filter((r) => user.savedReelIds?.includes(r.id)) : []),
    [reels, user]
  );

  const publicReels = useMemo(() => {
    if (!publicUsername) return [];
    const target = normalizeUsername(publicUsername);
    if (!target) return [];
    return reels.filter(
      (r) =>
        normalizeUsername(r.authorUsername || '') === target &&
        canViewerSeeReel(r, user, canAccessAdmin)
    );
  }, [reels, publicUsername, user, canAccessAdmin]);

  const totalViews = useMemo(
    () => myReels.reduce((acc, r) => acc + (r.viewsCount || 0), 0),
    [myReels]
  );
  const totalEarnedUsd = (totalViews / 1000) * USD_PER_1000_VIEWS;
  const committedUsd = withdrawals
    .filter((w) => w.status === 'pending' || w.status === 'approved')
    .reduce((acc, w) => acc + (w.amountUsd || 0), 0);
  const availableUsd = Math.max(0, totalEarnedUsd - committedUsd);

  const handleShareProfile = async (username: string) => {
    const shareUrl = `${window.location.origin}/?profile=${encodeURIComponent(username)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${t.brand} · @${username}`, url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
      }
      onToast(t.profileLinkCopied);
    } catch {
      try {
        await navigator.clipboard.writeText(shareUrl);
        onToast(t.profileLinkCopied);
      } catch {
        // Ignored safely
      }
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    try {
      const res = await uploadToCloudinary(file, 'image');
      setEditPhoto(res.secureUrl);
      onToast(lang === 'ar' ? 'تم رفع الصورة الجديدة' : 'Avatar uploaded');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingProfile(true);
    const cleanUsername = normalizeUsername(editUsername) || user.username;
    try {
      await onUpdateUserProfile({
        displayName: editName.trim().slice(0, 50) || user.displayName,
        username: cleanUsername,
        bio: editBio.trim().slice(0, 180),
        photoURL: editPhoto || user.photoURL,
        updatedAt: Date.now(),
      });
      setEditing(false);
      onToast(lang === 'ar' ? 'تم تحديث الملف الشخصي' : 'Profile updated');
    } catch (err) {
      onToast(
        err instanceof Error
          ? err.message
          : lang === 'ar'
          ? 'تعذر تحديث الملف الشخصي'
          : 'Could not update profile',
        'error'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleDeleteReel = async (reel: ReelPost) => {
    if (!user) return;
    const isSelfPost =
      reel.authorId === user.uid ||
      normalizeUsername(reel.authorUsername || '') === normalizeUsername(user.username || '');
    const isOwnerReel =
      reel.authorId === OWNER_UID ||
      normalizeUsername(reel.authorUsername || '') === OWNER_USERNAME;
    const canDelete =
      isSelfPost ||
      isOwnerUser(user) ||
      (!isOwnerReel && (hasAdminAccess(user) || user.role === 'moderator'));
    if (!canDelete) {
      onToast(
        lang === 'ar' ? 'لا تملك صلاحية حذف هذا الإعلان.' : 'Not allowed to delete this ad.',
        'error'
      );
      return;
    }
    try {
      if (!reel.isShowcase && !reel.isLocal) {
        await deleteDoc(doc(db, 'reels', reel.id)).catch((err) => {
          handleFirestoreError(err, OperationType.DELETE, `reels/${reel.id}`);
        });
      }
      onDeleteReelLocal(reel.id);
      setConfirmDeleteId(null);
      onToast(lang === 'ar' ? 'تم حذف الإعلان' : 'Ad deleted');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `reels/${reel.id}`);
      onToast(lang === 'ar' ? 'تعذر حذف الإعلان' : 'Could not delete ad', 'error');
    }
  };

  const handleWithdrawProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setWUploading(true);
    try {
      const res = await uploadToCloudinary(file, 'image');
      setWProofUrl(res.secureUrl);
      onToast(lang === 'ar' ? 'تم إرفاق الصورة بنجاح' : 'Proof image attached');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setWUploading(false);
    }
  };

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amount = Number(wAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      onToast(lang === 'ar' ? 'أدخل مبلغاً صحيحاً' : 'Enter a valid amount', 'error');
      return;
    }
    if (amount > availableUsd) {
      onToast(
        lang === 'ar'
          ? 'المبلغ المطلوب يتجاوز الرصيد القابل للسحب'
          : 'Amount exceeds your available balance',
        'error'
      );
      return;
    }
    if (!wDetails.trim()) {
      onToast(lang === 'ar' ? 'أدخل بيانات الحساب أو المحفظة' : 'Enter payout details', 'error');
      return;
    }

    setWSubmitting(true);
    try {
      await addDoc(collection(db, 'withdrawals'), {
        userId: user.uid,
        userName: user.displayName,
        userEmail: user.email,
        amountUsd: Number(amount.toFixed(2)),
        amountMad: Number((amount * USD_TO_MAD_RATE).toFixed(2)),
        method: wMethod,
        accountDetails: wDetails.trim().slice(0, 300),
        ...(wProofUrl ? { proofImageUrl: wProofUrl } : {}),
        status: 'pending',
        createdAt: Date.now(),
      });
      setWDetails('');
      setWProofUrl('');
      onToast(
        lang === 'ar'
          ? 'تم إرسال طلب السحب للمراجعة بنجاح'
          : 'Withdrawal request submitted for review'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'withdrawals');
      onToast(lang === 'ar' ? 'تعذر إرسال الطلب' : 'Failed to submit withdrawal', 'error');
    } finally {
      setWSubmitting(false);
    }
  };

  const BackIcon = lang === 'ar' ? ArrowRight : ArrowLeft;

  // Viewing another creator's public profile (?profile=username)
  if (isViewingOtherPublic && publicUsername) {
    const sampleAuthor = publicReels[0];
    const displayName = publicProfile?.displayName || sampleAuthor?.authorName || `@${publicUsername}`;
    const avatar =
      publicProfile?.photoURL ||
      sampleAuthor?.authorAvatar ||
      '/src/assets/images/reel_tech_headphones_1797651175739.jpg';
    const bio = publicProfile?.bio || '';

    return (
      <div className="min-h-[100dvh] bg-[#09090b] lg:ps-[220px] pb-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
          <button
            type="button"
            onClick={onClearPublicProfile}
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
          >
            <BackIcon className="w-4 h-4" />
            <span>{t.back}</span>
          </button>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-5">
            <div className="flex items-center gap-4">
              <img
                src={avatar}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border border-white/15 shrink-0"
              />
              <div>
                <h1 className="text-xl font-bold text-white flex flex-wrap items-center gap-1.5">
                  <span>{displayName}</span>
                  {(publicProfile?.isVerified ||
                    isOwnerUser(publicProfile) ||
                    sampleAuthor?.authorVerified) && (
                    <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  {(isOwnerUser(publicProfile) ||
                    publicUsername.toLowerCase() === OWNER_USERNAME) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[11px] font-bold text-amber-300">
                      <Crown className="w-3 h-3 shrink-0" />
                      {lang === 'ar' ? 'مالك' : 'Owner'}
                    </span>
                  )}
                  {isSecondaryAdmin(publicProfile) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300">
                      <ShieldCheck className="w-3 h-3 shrink-0" />
                      {lang === 'ar' ? 'أدمن' : 'Admin'}
                    </span>
                  )}
                </h1>
                <p className="text-xs text-zinc-400 font-mono">@{publicUsername}</p>
                {bio && <p className="text-sm text-zinc-300 mt-1.5">{bio}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {publicProfile && canManageAdminRole(user, publicProfile) && (
                <button
                  type="button"
                  disabled={busyRoleUid === publicProfile.uid}
                  onClick={async () => {
                    const nextRole: UserProfile['role'] =
                      publicProfile.role === 'admin' ? 'user' : 'admin';
                    setBusyRoleUid(publicProfile.uid);
                    try {
                      updateStoredUserAdminFields(publicProfile.uid, {
                        role: nextRole,
                        isSuperAdmin: false,
                      });
                      await setDoc(
                        doc(db, 'users', publicProfile.uid),
                        {
                          uid: publicProfile.uid,
                          username: publicProfile.username,
                          role: nextRole,
                          isSuperAdmin: false,
                          updatedAt: Date.now(),
                        },
                        { merge: true }
                      ).catch((err) =>
                        handleFirestoreError(err, OperationType.UPDATE, `users/${publicProfile.uid}`)
                      );
                      setPublicProfile((prev) =>
                        prev ? { ...prev, role: nextRole, isSuperAdmin: false } : prev
                      );
                      onToast(
                        nextRole === 'admin'
                          ? lang === 'ar'
                            ? `تمت ترقية @${publicProfile.username} إلى أدمن`
                            : `Promoted @${publicProfile.username} to Admin`
                          : lang === 'ar'
                          ? `تمت إزالة صلاحية الأدمن عن @${publicProfile.username}`
                          : `Removed Admin role from @${publicProfile.username}`
                      );
                    } finally {
                      setBusyRoleUid(null);
                    }
                  }}
                  className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl border text-xs sm:text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50 ${
                    publicProfile.role === 'admin'
                      ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/35 text-amber-200'
                      : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-200'
                  }`}
                >
                  {publicProfile.role === 'admin' ? (
                    <>
                      <UserMinus className="w-4 h-4 shrink-0" />
                      <span>{lang === 'ar' ? 'إزالة الأدمن' : 'Remove Admin'}</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 shrink-0" />
                      <span>{lang === 'ar' ? 'ترقية إلى أدمن' : 'Promote to Admin'}</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleShareProfile(publicUsername)}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-sm text-zinc-100 font-medium whitespace-nowrap transition-colors"
              >
                <Share2 className="w-4 h-4" />
                <span>{t.shareProfile}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {publicReels.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onOpenReelInFeed(r.id)}
                className="relative aspect-[9/15] rounded-2xl overflow-hidden bg-zinc-900/70 border border-white/10 text-start group"
              >
                <img
                  src={r.posterUrl || r.productImage}
                  alt={r.productTitle}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                <div className="absolute bottom-2.5 inset-x-2.5 space-y-0.5">
                  <p className="text-xs font-semibold text-white line-clamp-1">{r.productTitle}</p>
                  <p className="text-[11px] text-zinc-300 font-mono tabular-nums inline-flex items-center gap-1">
                    <Play className="w-3 h-3" />
                    {formatCompactNumber(r.viewsCount)}
                  </p>
                </div>
              </button>
            ))}
          </div>
          {publicReels.length === 0 && (
            <p className="text-center text-sm text-zinc-400 py-12">{t.allCaughtUp}</p>
          )}
        </div>
      </div>
    );
  }

  // Guest View — Password sign-in with Remember Me
  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-[#09090b] lg:ps-[220px] pb-24 flex flex-col">
        <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 flex items-center justify-between gap-2 bg-[#09090b]/80 backdrop-blur-md border-b border-white/10">
          <h1 className="text-base sm:text-lg font-bold text-white truncate">
            {lang === 'ar' ? 'حسابي' : 'My Account'}
          </h1>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              title={lang === 'ar' ? 'English (EN)' : 'العربية (AR)'}
              className="h-9 px-2.5 inline-flex items-center justify-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-mono leading-none">{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>
            <button
              type="button"
              onClick={onShareApp}
              aria-label={t.shareApp}
              title={t.shareApp}
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={lang === 'ar' ? 'الإعدادات' : 'Settings'}
              title={lang === 'ar' ? 'الإعدادات' : 'Settings'}
              className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>
        <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="max-w-md w-full bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-6 space-y-5">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
                <User className="w-6 h-6" />
              </div>
              <h2 className="text-xl font-bold text-white">{t.guestWelcomeTitle}</h2>
              <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{t.guestWelcomeDesc}</p>
            </div>

          <PasswordAuthForm
            lang={lang}
            onSuccess={(msg, loggedUser) => {
              onToast(msg);
              onAuthSuccess?.(loggedUser);
            }}
          />

          <div className="pt-4 border-t border-white/10 flex flex-wrap justify-center gap-4 text-xs text-zinc-500">
            <button type="button" onClick={() => onOpenLegal('privacy')} className="hover:text-zinc-300">
              {t.legalPrivacy}
            </button>
            <button type="button" onClick={() => onOpenLegal('terms')} className="hover:text-zinc-300">
              {t.legalTerms}
            </button>
            <button type="button" onClick={() => onOpenLegal('disclaimer')} className="hover:text-zinc-300">
              {t.legalDisclaimer}
            </button>
          </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#09090b] lg:ps-[220px] pb-24">
      {/* Simple Profile Header (no location filters or search) */}
      <header className="sticky top-0 z-20 h-14 px-4 sm:px-6 flex items-center justify-between gap-2 bg-[#09090b]/80 backdrop-blur-md border-b border-white/10">
        <h1 className="text-base sm:text-lg font-bold text-white truncate">
          {lang === 'ar' ? 'حسابي' : 'My Account'}
        </h1>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onToggleLang}
            aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
            title={lang === 'ar' ? 'English (EN)' : 'العربية (AR)'}
            className="h-9 px-2.5 inline-flex items-center justify-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="font-mono leading-none">{lang === 'ar' ? 'EN' : 'AR'}</span>
          </button>
          <button
            type="button"
            onClick={onShareApp}
            aria-label={t.shareApp}
            title={t.shareApp}
            className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label={lang === 'ar' ? 'الإعدادات' : 'Settings'}
            title={lang === 'ar' ? 'الإعدادات' : 'Settings'}
            className="h-9 w-9 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-5 space-y-5">
        {/* Profile Card */}
        <section className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-4 sm:p-6 space-y-5">
          {/* Identity */}
          <div className="flex items-center gap-4 min-w-0">
            <img
              src={user.photoURL || '/src/assets/images/reel_tech_headphones_1797651175739.jpg'}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-white/15 shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-1 text-start">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-white truncate">
                  {user.displayName}
                </h2>
                {user.isVerified && (
                  <BadgeCheck className="w-5 h-5 text-emerald-400 shrink-0" />
                )}
                {isOwnerUser(user) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[11px] text-amber-300 font-bold">
                    <Crown className="w-3 h-3" />
                    {lang === 'ar' ? 'مالك' : 'Owner'}
                  </span>
                )}
                {isSecondaryAdmin(user) && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 font-medium">
                    <ShieldCheck className="w-3 h-3" />
                    {lang === 'ar' ? 'أدمن' : 'Admin'}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 font-mono truncate">@{user.username}</p>
              {user.deviceInfo && (
                <p className="inline-flex items-center gap-1.5 text-[11px] text-emerald-400 max-w-full">
                  {user.deviceInfo.deviceType === 'mobile' ? (
                    <Smartphone className="w-3.5 h-3.5 shrink-0" />
                  ) : user.deviceInfo.deviceType === 'tablet' ? (
                    <Tablet className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Monitor className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{user.deviceInfo.label}</span>
                </p>
              )}
              {user.bio && (
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed pt-0.5">
                  {user.bio}
                </p>
              )}
            </div>
          </div>

          {/* Balanced Action Buttons Grid */}
          <div className="grid grid-cols-2 gap-2">
            {/* Row 1: Edit Profile | Share Profile */}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="h-11 inline-flex items-center justify-center gap-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 transition-colors whitespace-nowrap"
            >
              <Edit3 className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.editProfile}</span>
            </button>
            <button
              type="button"
              onClick={() => handleShareProfile(user.username)}
              className="h-11 inline-flex items-center justify-center gap-2 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs sm:text-sm font-medium text-zinc-100 transition-colors whitespace-nowrap"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.shareProfile}</span>
            </button>

            {/* Optional Admin Panel (visible for Owner and added Admins) */}
            {hasAdminAccess(user) && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="col-span-2 h-11 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-xs sm:text-sm font-semibold text-emerald-300 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{t.adminPanel}</span>
              </button>
            )}

            {/* Sign Out (full width, calm clear style) */}
            <button
              type="button"
              onClick={onSignOut}
              className="col-span-2 h-11 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-xs sm:text-sm font-semibold text-rose-300 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>{t.signOut}</span>
            </button>
          </div>

          {/* Stats Row */}
          <div className="grid grid-cols-3 divide-x rtl:divide-x-reverse divide-white/10 pt-5 border-t border-white/10 text-center">
            <div className="flex flex-col items-center justify-center gap-1 px-2">
              <p className="text-lg sm:text-xl font-bold text-white font-mono tabular-nums leading-none">
                {myReels.length}
              </p>
              <p className="text-[11px] sm:text-xs text-zinc-400 leading-tight">{t.posts}</p>
            </div>
            <div className="flex flex-col items-center justify-center gap-1 px-2">
              <p className="text-lg sm:text-xl font-bold text-white font-mono tabular-nums leading-none">
                {formatCompactNumber(totalViews)}
              </p>
              <p className="text-[11px] sm:text-xs text-zinc-400 leading-tight">{t.totalViews}</p>
            </div>
            <div className="flex flex-col items-center justify-center gap-1 px-2">
              <p className="text-lg sm:text-xl font-bold text-emerald-400 font-mono tabular-nums leading-none">
                ${totalEarnedUsd.toFixed(2)}
              </p>
              <p className="text-[11px] sm:text-xs text-zinc-400 leading-tight">
                {t.totalEarnings}
              </p>
            </div>
          </div>
        </section>

        {/* Balanced Tabs Bar */}
        <div className="grid grid-cols-5 gap-1 p-1.5 bg-zinc-900/70 backdrop-blur-md border border-white/10 rounded-2xl">
          {[
            { id: 'reels' as ProfileTab, label: t.myReels, icon: Film },
            { id: 'saved' as ProfileTab, label: t.savedReels, icon: Bookmark },
            { id: 'wallet' as ProfileTab, label: t.wallet, icon: Wallet },
            {
              id: 'escrow' as ProfileTab,
              label: lang === 'ar' ? 'وساطاتي' : 'Escrow',
              icon: Handshake,
              badge: myEscrowChats.filter((c) => c.status !== 'completed').length,
            },
            { id: 'chat' as ProfileTab, label: t.supportChat, icon: MessageSquare },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative min-h-[52px] sm:min-h-[44px] flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 px-1 sm:px-2.5 py-2 rounded-xl text-[10px] sm:text-xs font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full leading-tight">{tab.label}</span>
                {'badge' in tab && (tab.badge ?? 0) > 0 && (
                  <span className="absolute top-1 end-1 min-w-[16px] h-4 px-1 rounded-full bg-emerald-500 text-zinc-950 text-[10px] font-bold flex items-center justify-center leading-none">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab: My Reels */}
        {activeTab === 'reels' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between px-0.5">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/[0.05] border border-white/10 text-xs font-medium text-zinc-300 font-mono tabular-nums">
                {lang === 'ar'
                  ? `الفيديوهات: ${myReels.length} / 3`
                  : `Videos: ${myReels.length} / 3`}
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {myReels.length === 0 ? (
                <p className="col-span-full text-center text-sm text-zinc-400 py-12">
                  {t.allCaughtUp}
                </p>
              ) : (
                myReels.map((r) => {
                  const clicksCount = Math.max(0, Number(r.clicks ?? 0) || 0);
                  const clickLimit = getReelClickLimit(r);
                  const limitReached = hasReachedClickLimit(r);
                  const paused = isReelPaused(r);
                  return (
                    <div
                      key={r.id}
                      className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-3 space-y-2.5"
                    >
                      {/* Top row: Thumbnail + Info */}
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenReelInFeed(r.id)}
                          className="w-16 h-20 rounded-xl overflow-hidden bg-zinc-950 border border-white/10 shrink-0"
                        >
                          <img
                            src={r.posterUrl || r.productImage}
                            alt={r.productTitle || r.caption || 'Video'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                        <div className="min-w-0 flex-1 space-y-1.5 text-start">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {formatDealCode(r.dealCode) && (
                              <span
                                dir="ltr"
                                className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-rose-500/15 border border-rose-400/35 text-[10px] font-bold text-rose-200 font-mono tabular-nums leading-none shrink-0"
                              >
                                {formatDealCode(r.dealCode)}
                              </span>
                            )}
                            <h3 className="text-sm font-semibold text-white truncate">
                              {r.productTitle ||
                                r.caption ||
                                (lang === 'ar' ? 'فيديو بدون عنوان' : 'Untitled video')}
                            </h3>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[10px] text-zinc-300 font-mono tabular-nums leading-none">
                              {formatCompactNumber(r.viewsCount)} {t.views}
                            </span>
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-[10px] text-zinc-300 font-mono tabular-nums leading-none">
                              {clicksCount} / {clickLimit} {lang === 'ar' ? 'نقرة' : 'clicks'}
                            </span>
                          </div>
                          {onUpdateDealCode && (
                            <div className="flex items-center gap-1.5 pt-0.5">
                              <span className="text-[10px] text-zinc-400 whitespace-nowrap">
                                {lang === 'ar' ? 'كود العرض:' : 'Code:'}
                              </span>
                              <input
                                type="text"
                                inputMode="numeric"
                                dir="ltr"
                                value={dealCodeDrafts[r.id] ?? normalizeDealCode(r.dealCode)}
                                onChange={(e) =>
                                  setDealCodeDrafts((prev) => ({
                                    ...prev,
                                    [r.id]: e.target.value,
                                  }))
                                }
                                placeholder="101"
                                className="w-16 h-7 bg-white/[0.05] border border-white/10 rounded-lg px-2 text-[11px] text-rose-200 font-mono tabular-nums focus:outline-none focus:border-rose-400/50"
                              />
                              <button
                                type="button"
                                disabled={savingCodeId === r.id}
                                onClick={async () => {
                                  const raw = dealCodeDrafts[r.id] ?? normalizeDealCode(r.dealCode);
                                  setSavingCodeId(r.id);
                                  try {
                                    const ok = await onUpdateDealCode(r, raw);
                                    if (ok) {
                                      setDealCodeDrafts((prev) => ({
                                        ...prev,
                                        [r.id]: normalizeDealCode(raw),
                                      }));
                                    }
                                  } finally {
                                    setSavingCodeId(null);
                                  }
                                }}
                                className="h-7 px-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-[10px] font-medium text-zinc-100 disabled:opacity-50 whitespace-nowrap"
                              >
                                {lang === 'ar' ? 'حفظ' : 'Save'}
                              </button>
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {paused ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-[11px] text-amber-300 font-medium leading-none tabular-nums">
                                <AlertCircle className="w-3 h-3 shrink-0" />
                                <span>{lang === 'ar' ? 'متوقف' : 'Paused'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 font-medium leading-none">
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>{lang === 'ar' ? 'نشط' : 'Active'}</span>
                              </span>
                            )}
                            {limitReached && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/12 border border-rose-500/30 text-[10px] text-rose-200 font-medium leading-none">
                                {lang === 'ar' ? 'البانر متوقف' : 'Banner paused'}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {limitReached && (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-2.5 space-y-2">
                          <div className="flex items-start gap-1.5 text-[11px] text-amber-200 leading-relaxed">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                            <span>
                              {lang === 'ar'
                                ? `لقد وصلت إلى ${clickLimit} نقرات مجانية، تواصل مع الأدمن للتفعيل`
                                : `You reached ${clickLimit} free clicks, contact Admin to reactivate`}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onContactAdminActivation?.(r)}
                            className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-zinc-950 text-xs font-bold transition-all"
                          >
                            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {lang === 'ar'
                                ? 'تواصل مع الأدمن للتفعيل'
                                : 'Contact Admin to Activate'}
                            </span>
                          </button>
                        </div>
                      )}

                      {/* Bottom row: 3 equal-width buttons */}
                      <div className="pt-2 border-t border-white/10">
                        {confirmDeleteId === r.id ? (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handleDeleteReel(r)}
                              className="h-9 px-2 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 text-xs font-semibold text-white inline-flex items-center justify-center gap-1 whitespace-nowrap shadow-md shadow-rose-500/20 transition-all"
                            >
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>{lang === 'ar' ? 'تأكيد الحذف' : 'Confirm'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-9 px-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs text-zinc-200 inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
                            >
                              <X className="w-3.5 h-3.5 shrink-0" />
                              <span>{t.cancel}</span>
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 gap-2">
                            <button
                              type="button"
                              onClick={() => onEditReel(r)}
                              className="h-9 px-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-100 inline-flex items-center justify-center gap-1 min-w-0 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{t.editReel}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onToggleReelStatus(r)}
                              className={`h-9 px-2 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1 min-w-0 transition-colors ${
                                paused
                                  ? 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/25 text-emerald-300'
                                  : 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/25 text-amber-300'
                              }`}
                            >
                              {paused ? (
                                <>
                                  <Play className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {lang === 'ar' ? 'تفعيل' : 'Active'}
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Pause className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {lang === 'ar' ? 'إيقاف مؤقت' : 'Pause'}
                                  </span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(r.id)}
                              className="h-9 px-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 inline-flex items-center justify-center gap-1 min-w-0 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">{t.deleteReel}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Tab: Saved Reels */}
        {activeTab === 'saved' && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {savedReels.length === 0 ? (
              <p className="col-span-full text-center text-sm text-zinc-400 py-12">
                {t.allCaughtUp}
              </p>
            ) : (
              savedReels.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onOpenReelInFeed(r.id)}
                  className="relative aspect-[9/15] rounded-2xl overflow-hidden bg-zinc-900/70 border border-white/10 text-start"
                >
                  <img
                    src={r.posterUrl || r.productImage}
                    alt={r.productTitle}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
                  <p className="absolute bottom-2.5 inset-x-2.5 text-xs font-semibold text-white line-clamp-2">
                    {r.productTitle}
                  </p>
                </button>
              ))
            )}
          </div>
        )}

        {/* Tab: Earnings Wallet & Withdrawals */}
        {activeTab === 'wallet' && (
          <div className="space-y-6">
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-4 space-y-1">
                <p className="text-xs text-zinc-400">{t.totalEarnings}</p>
                <p className="text-2xl font-bold text-white font-mono tabular-nums">
                  ${totalEarnedUsd.toFixed(2)}
                </p>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  ≈ {(totalEarnedUsd * USD_TO_MAD_RATE).toFixed(0)} MAD
                </p>
              </div>
              <div className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-4 space-y-1">
                <p className="text-xs text-zinc-400">{t.availableBalance}</p>
                <p className="text-2xl font-bold text-emerald-400 font-mono tabular-nums">
                  ${availableUsd.toFixed(2)}
                </p>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  ≈ {(availableUsd * USD_TO_MAD_RATE).toFixed(0)} MAD
                </p>
              </div>
              <div className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-4 space-y-1 flex flex-col justify-center">
                <p className="text-xs text-zinc-300 leading-relaxed">{t.rateInfo}</p>
              </div>
            </div>

            <form
              onSubmit={handleSubmitWithdrawal}
              className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-5 space-y-4"
            >
              <h2 className="text-base font-semibold text-white">{t.requestWithdrawal}</h2>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">{t.withdrawAmountUsd}</label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={wAmount}
                    onChange={(e) => setWAmount(e.target.value)}
                    className="w-full min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm font-mono tabular-nums text-zinc-100 focus:outline-none focus:border-white/25 transition-colors"
                  />
                  <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                    ≈ {((Number(wAmount) || 0) * USD_TO_MAD_RATE).toFixed(0)} MAD
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">{t.withdrawMethod}</label>
                  <select
                    value={wMethod}
                    onChange={(e) => setWMethod(e.target.value as WithdrawalMethod)}
                    className="w-full min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3 text-sm text-zinc-100 focus:outline-none focus:border-white/25 transition-colors"
                  >
                    <option value="MAD_CASHPLUS" className="bg-zinc-900 text-zinc-100">MAD · CashPlus</option>
                    <option value="MAD_WAFACASH" className="bg-zinc-900 text-zinc-100">MAD · Wafacash</option>
                    <option value="MAD_BANK" className="bg-zinc-900 text-zinc-100">MAD · Bank Transfer (CIH / Attijari)</option>
                    <option value="USDT_TRC20" className="bg-zinc-900 text-zinc-100">USDT (TRC20)</option>
                    <option value="USDT_BEP20" className="bg-zinc-900 text-zinc-100">USDT (BEP20)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs text-zinc-400">{t.accountDetails}</label>
                <textarea
                  required
                  rows={2}
                  value={wDetails}
                  onChange={(e) => setWDetails(e.target.value)}
                  className="w-full bg-white/[0.04] border border-white/10 rounded-xl p-3 text-sm text-zinc-100 resize-none focus:outline-none focus:border-white/25 transition-colors"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-100 transition-colors">
                  <ImageIcon className="w-4 h-4 text-emerald-400" />
                  <span>{wUploading ? t.uploading : t.attachProof}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleWithdrawProof}
                    className="sr-only"
                  />
                </label>
                {wProofUrl && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
                    <Check className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'تم الإرفاق' : 'Attached'}</span>
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={wSubmitting || wUploading}
                className="min-h-[44px] px-6 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-50 text-sm font-semibold text-white shadow-lg shadow-rose-500/20 transition-all"
              >
                {t.submitWithdrawal}
              </button>
            </form>

            <div className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">{t.withdrawalHistory}</h3>
              {withdrawals.length === 0 ? (
                <p className="text-sm text-zinc-500">{t.noWithdrawals}</p>
              ) : (
                <div className="divide-y divide-white/10">
                  {withdrawals.map((w) => (
                    <div
                      key={w.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-white font-mono tabular-nums">
                          ${w.amountUsd.toFixed(2)} · {w.amountMad} MAD · {w.method}
                        </p>
                        <p className="text-xs text-zinc-400">{w.accountDetails}</p>
                        {w.adminNote && (
                          <p className="text-xs text-emerald-400">{w.adminNote}</p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${
                          w.status === 'approved'
                            ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                            : w.status === 'rejected'
                            ? 'bg-rose-500/10 border-rose-500/25 text-rose-300'
                            : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                        }`}
                      >
                        {w.status === 'approved'
                          ? t.statusApproved
                          : w.status === 'rejected'
                          ? t.statusRejected
                          : t.statusPending}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: 3-Party Admin Escrow Chats */}
        {activeTab === 'escrow' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2">
                <Handshake className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="text-sm font-bold text-white">
                  {lang === 'ar' ? 'وساطاتي / المحادثات' : 'Escrow Chats'}
                </h3>
              </div>
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-mono tabular-nums text-zinc-300">
                {myEscrowChats.length}
              </span>
            </div>

            {myEscrowChats.length === 0 ? (
              <div className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-8 text-center space-y-2">
                <ShieldCheck className="w-8 h-8 text-emerald-400 mx-auto" />
                <p className="text-sm font-medium text-zinc-200">
                  {lang === 'ar'
                    ? 'لا توجد صفقات وساطة بعد'
                    : 'No escrow deals yet'}
                </p>
                <p className="text-xs text-zinc-400">
                  {lang === 'ar'
                    ? 'اضغط على زر "وسيط الأدمن" داخل أي عرض لبدء محادثة ثلاثية آمنة.'
                    : 'Tap "Admin Escrow" inside any offer to start a safe 3-party chat.'}
                </p>
              </div>
            ) : (
              myEscrowChats.map((ec) => {
                const meta = getEscrowStatusMeta(ec.status || 'open', lang);
                const StatusIcon = meta.icon;
                const amBuyer = ec.buyerId === user.uid;
                const updatedTs = ec.updatedAt || ec.createdAt || Date.now();
                return (
                  <button
                    key={ec.id}
                    type="button"
                    onClick={() => setSelectedEscrowChat(ec)}
                    className="w-full text-start bg-zinc-900/70 hover:bg-zinc-900 backdrop-blur-sm border border-white/10 hover:border-emerald-500/35 rounded-2xl p-4 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white truncate max-w-[200px] sm:max-w-[300px]">
                          {ec.reelTitle || (lang === 'ar' ? 'صفقة وساطة' : 'Escrow Deal')}
                        </span>
                        {ec.type === 'banner_activation' && (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                            {lang === 'ar' ? 'تفعيل بانر' : 'Activation'}
                          </span>
                        )}
                        {ec.priceText && (
                          <span className="inline-flex px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[11px] font-bold text-rose-200 whitespace-nowrap">
                            {ec.priceText}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-zinc-400 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex px-1.5 py-0.5 rounded-md border text-[10px] font-semibold ${
                            amBuyer
                              ? 'bg-sky-500/15 border-sky-500/25 text-sky-200'
                              : 'bg-amber-500/15 border-amber-500/25 text-amber-200'
                          }`}
                        >
                          {amBuyer
                            ? lang === 'ar'
                              ? 'مشتري'
                              : 'Buyer'
                            : lang === 'ar'
                            ? 'بائع'
                            : 'Seller'}
                        </span>
                        <span className="text-zinc-200 truncate max-w-[160px]">
                          {amBuyer ? ec.sellerName : ec.buyerName}
                        </span>
                        <span className="text-zinc-600">•</span>
                        <span>{lang === 'ar' ? 'مع وسيط الأدمن' : 'with Admin'}</span>
                      </p>
                      <p className="text-xs text-zinc-500 truncate">
                        {ec.lastMessage
                          ? ec.lastMessage
                          : lang === 'ar'
                          ? 'اضغط لبدء المحادثة مع الطرف الآخر والأدمن'
                          : 'Tap to start chatting with the other party and Admin'}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${meta.className}`}
                      >
                        <StatusIcon className="w-3 h-3 shrink-0" />
                        <span>{meta.label}</span>
                      </span>
                      <span className="text-[10px] text-zinc-500 font-mono tabular-nums whitespace-nowrap">
                        {new Date(updatedTs).toLocaleDateString(
                          lang === 'ar' ? 'ar-MA' : 'en-US'
                        )}{' '}
                        ·{' '}
                        {new Date(updatedTs).toLocaleTimeString(
                          lang === 'ar' ? 'ar-MA' : 'en-US',
                          { hour: '2-digit', minute: '2-digit' }
                        )}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* Tab: Support Chat with Admin */}
        {activeTab === 'chat' && (
          <SupportChat
            threadUserId={user.uid}
            threadUserName={user.displayName}
            threadUserEmail={user.email}
            threadUserAvatar={user.photoURL}
            currentUser={user}
            senderRole={
              hasAdminAccess(user) ? 'admin' : user.role === 'moderator' ? 'moderator' : 'user'
            }
            lang={lang}
            onToast={onToast}
          />
        )}

        <EscrowChatModal
          chat={selectedEscrowChat}
          currentUser={user}
          isAdmin={canAccessAdmin}
          isSuperAdmin={isSuperAdmin}
          lang={lang}
          onClose={() => setSelectedEscrowChat(null)}
          onToast={onToast}
        />

        {/* Legal Links */}
        <footer className="pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
          <span>© 2026 {t.brand}</span>
          <div className="flex flex-wrap gap-4">
            <button type="button" onClick={() => onOpenLegal('privacy')} className="hover:text-zinc-300">
              {t.legalPrivacy}
            </button>
            <button type="button" onClick={() => onOpenLegal('terms')} className="hover:text-zinc-300">
              {t.legalTerms}
            </button>
            <button type="button" onClick={() => onOpenLegal('disclaimer')} className="hover:text-zinc-300">
              {t.legalDisclaimer}
            </button>
          </div>
        </footer>
      </div>

      {/* Edit Profile Modal */}
      {editing && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditing(false)}
        >
          <div
            className="w-full max-w-md bg-zinc-900/90 backdrop-blur-md border border-white/10 rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-semibold text-white">{t.editProfile}</h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="p-2 rounded-xl hover:bg-white/[0.08] text-zinc-300 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center gap-4">
                <img
                  src={editPhoto || '/src/assets/images/reel_tech_headphones_1797651175739.jpg'}
                  alt="Avatar"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-full object-cover border border-white/15"
                />
                <label className="cursor-pointer px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-100 transition-colors">
                  {uploadingAvatar
                    ? t.uploading
                    : lang === 'ar'
                    ? 'تغيير الصورة'
                    : 'Change Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">{t.displayName}</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm text-zinc-100 focus:outline-none focus:border-white/25 transition-colors"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">{t.username}</label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full min-h-[42px] bg-white/[0.04] border border-white/10 rounded-xl px-3.5 text-sm font-mono text-zinc-100 focus:outline-none focus:border-white/25 transition-colors"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">{t.bio}</label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full bg-white/[0.04] border border-white/10 rounded-xl p-3 text-sm text-zinc-100 resize-none focus:outline-none focus:border-white/25 transition-colors"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="flex-1 min-h-[42px] rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-sm text-zinc-100 transition-colors"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingProfile || uploadingAvatar}
                  className="flex-1 min-h-[42px] rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 disabled:opacity-50 text-sm font-semibold text-white shadow-lg shadow-rose-500/20 transition-all"
                >
                  {t.saveChanges}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
