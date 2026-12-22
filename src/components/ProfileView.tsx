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
  ArrowRight,
  ArrowLeft,
  Check,
  X,
  AlertCircle,
  Smartphone,
  Tablet,
  Monitor,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  where,
  limit,
} from 'firebase/firestore';
import type {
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
import { PasswordAuthForm } from './PasswordAuthForm';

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
  onDeleteReelLocal: (reelId: string) => void;
  onOpenReelInFeed: (reelId: string) => void;
  onClearPublicProfile: () => void;
  onOpenAdmin: () => void;
  onOpenLegal: (doc: LegalDocType) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

type ProfileTab = 'reels' | 'saved' | 'wallet' | 'chat';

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
  onDeleteReelLocal,
  onOpenReelInFeed,
  onClearPublicProfile,
  onOpenAdmin,
  onOpenLegal,
  onToast,
}: ProfileViewProps) {
  const t = getTranslations(lang);
  const [activeTab, setActiveTab] = useState<ProfileTab>('reels');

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
    const q = query(
      collection(db, 'users'),
      where('username', '==', publicUsername.toLowerCase()),
      limit(1)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (!snap.empty) {
          setPublicProfile(snap.docs[0].data() as UserProfile);
        } else {
          setPublicProfile(null);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );
    return unsub;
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

  const myReels = useMemo(
    () =>
      user
        ? reels.filter(
            (r) =>
              r.authorId === user.uid ||
              r.authorUsername.toLowerCase() === user.username.toLowerCase()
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
    const target = publicUsername.toLowerCase();
    return reels.filter((r) => r.authorUsername.toLowerCase() === target);
  }, [reels, publicUsername]);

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
        await navigator.share({ title: `SolveReels · @${username}`, url: shareUrl });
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
    const cleanUsername = editUsername
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 24) || user.username;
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
    const canDelete =
      reel.authorId === user.uid ||
      reel.authorUsername.toLowerCase() === user.username.toLowerCase() ||
      user.role === 'admin' ||
      user.role === 'moderator';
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
      <div className="min-h-[100dvh] bg-[#0B0B0F] lg:ps-[220px] pb-24">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
          <button
            type="button"
            onClick={onClearPublicProfile}
            className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white"
          >
            <BackIcon className="w-4 h-4" />
            <span>{t.back}</span>
          </button>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#14141B] border border-white/10 rounded-2xl p-5">
            <div className="flex items-center gap-4">
              <img
                src={avatar}
                alt={displayName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover border border-white/15 shrink-0"
              />
              <div>
                <h1 className="text-xl font-bold text-white flex items-center gap-1.5">
                  <span>{displayName}</span>
                  {(publicProfile?.role === 'admin' ||
                    publicProfile?.role === 'moderator' ||
                    sampleAuthor?.authorVerified) && (
                    <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                  )}
                </h1>
                <p className="text-xs text-zinc-400 font-mono">@{publicUsername}</p>
                {bio && <p className="text-sm text-zinc-300 mt-1.5">{bio}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleShareProfile(publicUsername)}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-white/10 hover:bg-white/15 text-sm text-white font-medium whitespace-nowrap"
            >
              <Share2 className="w-4 h-4" />
              <span>{t.shareProfile}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {publicReels.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onOpenReelInFeed(r.id)}
                className="relative aspect-[9/15] rounded-2xl overflow-hidden bg-[#14141B] border border-white/10 text-start group"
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
      <div className="min-h-[100dvh] bg-[#0B0B0F] lg:ps-[220px] pb-24 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#14141B] border border-white/10 rounded-2xl p-6 space-y-5">
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#FF3B5C]/15 text-[#FF3B5C] flex items-center justify-center mx-auto">
              <User className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-white">{t.guestWelcomeTitle}</h1>
            <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">{t.guestWelcomeDesc}</p>
          </div>

          <PasswordAuthForm lang={lang} onSuccess={(msg) => onToast(msg)} />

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
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#0B0B0F] lg:ps-[220px] pb-24">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Profile Header */}
        <section className="bg-[#14141B] border border-white/10 rounded-2xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <img
                src={user.photoURL || '/src/assets/images/reel_tech_headphones_1797651175739.jpg'}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-white/15 shrink-0"
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-bold text-white truncate">{user.displayName}</h1>
                  {isSuperAdmin && (
                    <span className="inline-flex items-center gap-1 text-xs text-[#10B981] font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {t.superAdminBadge}
                    </span>
                  )}
                  {!isSuperAdmin && user.role === 'moderator' && (
                    <span className="inline-flex items-center gap-1 text-xs text-[#10B981] font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {t.moderatorBadge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-400 font-mono">@{user.username}</p>
                {user.deviceInfo && (
                  <p className="inline-flex items-center gap-1.5 text-[11px] text-[#10B981]">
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
                {user.bio && <p className="text-sm text-zinc-300 leading-relaxed">{user.bio}</p>}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{t.editProfile}</span>
              </button>
              <button
                type="button"
                onClick={() => handleShareProfile(user.username)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{t.shareProfile}</span>
              </button>
              {canAccessAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-xs font-semibold text-white whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{t.adminPanel}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 rounded-xl bg-[#FF3B5C]/15 hover:bg-[#FF3B5C]/25 text-[#FF3B5C] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{t.signOut}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10 text-center">
            <div>
              <p className="text-lg font-bold text-white font-mono tabular-nums">{myReels.length}</p>
              <p className="text-xs text-zinc-400">{t.posts}</p>
            </div>
            <div>
              <p className="text-lg font-bold text-white font-mono tabular-nums">
                {formatCompactNumber(totalViews)}
              </p>
              <p className="text-xs text-zinc-400">{t.totalViews}</p>
            </div>
            <div>
              <p className="text-lg font-bold text-[#10B981] font-mono tabular-nums">
                ${totalEarnedUsd.toFixed(2)}
              </p>
              <p className="text-xs text-zinc-400">{t.totalEarnings}</p>
            </div>
          </div>
        </section>

        {/* Tabs */}
        <div className="flex items-center gap-1 p-1 bg-[#14141B] border border-white/10 rounded-xl overflow-x-auto no-scrollbar">
          {[
            { id: 'reels' as ProfileTab, label: t.myReels, icon: Film },
            { id: 'saved' as ProfileTab, label: t.savedReels, icon: Bookmark },
            { id: 'wallet' as ProfileTab, label: t.wallet, icon: Wallet },
            { id: 'chat' as ProfileTab, label: t.supportChat, icon: MessageSquare },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-h-[40px] inline-flex items-center justify-center gap-2 px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active ? 'bg-[#FF3B5C] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab: My Reels */}
        {activeTab === 'reels' && (
          <div className="grid sm:grid-cols-2 gap-4">
            {myReels.length === 0 ? (
              <p className="col-span-full text-center text-sm text-zinc-400 py-12">
                {t.allCaughtUp}
              </p>
            ) : (
              myReels.map((r) => {
                const left = (r.freeClicksRemaining ?? 0) + (r.paidClicksRemaining ?? 0);
                const paused = r.isBannerActive === false || left <= 0;
                return (
                  <div
                    key={r.id}
                    className="bg-[#14141B] border border-white/10 rounded-2xl p-3 flex gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenReelInFeed(r.id)}
                      className="w-20 h-28 rounded-xl overflow-hidden bg-black shrink-0"
                    >
                      <img
                        src={r.posterUrl || r.productImage}
                        alt={r.productTitle}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <div className="min-w-0 flex-1 flex flex-col justify-between">
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-white truncate">
                          {r.productTitle || r.caption}
                        </h3>
                        <p className="text-xs text-zinc-400 font-mono tabular-nums">
                          {formatCompactNumber(r.viewsCount)} {t.views} · {left} {t.freeClicksLeft}
                        </p>
                        {paused && (
                          <p className="text-[11px] text-amber-300 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 shrink-0" />
                            <span>{t.bannerPausedBadge}</span>
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        {confirmDeleteId === r.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDeleteReel(r)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#FF3B5C] hover:bg-[#E62E4D] text-xs font-semibold text-white inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{lang === 'ar' ? 'تأكيد الحذف' : 'Confirm'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-zinc-200 inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>{t.cancel}</span>
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => onEditReel(r)}
                              className="min-h-[34px] px-3 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>{t.editReel}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(r.id)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#FF3B5C]/15 hover:bg-[#FF3B5C]/25 text-xs text-[#FF3B5C] inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{t.deleteReel}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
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
                  className="relative aspect-[9/15] rounded-2xl overflow-hidden bg-[#14141B] border border-white/10 text-start"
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
              <div className="bg-[#14141B] border border-white/10 rounded-2xl p-4 space-y-1">
                <p className="text-xs text-zinc-400">{t.totalEarnings}</p>
                <p className="text-2xl font-bold text-white font-mono tabular-nums">
                  ${totalEarnedUsd.toFixed(2)}
                </p>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  ≈ {(totalEarnedUsd * USD_TO_MAD_RATE).toFixed(0)} MAD
                </p>
              </div>
              <div className="bg-[#14141B] border border-white/10 rounded-2xl p-4 space-y-1">
                <p className="text-xs text-zinc-400">{t.availableBalance}</p>
                <p className="text-2xl font-bold text-[#10B981] font-mono tabular-nums">
                  ${availableUsd.toFixed(2)}
                </p>
                <p className="text-[11px] text-zinc-500 font-mono tabular-nums">
                  ≈ {(availableUsd * USD_TO_MAD_RATE).toFixed(0)} MAD
                </p>
              </div>
              <div className="bg-[#14141B] border border-white/10 rounded-2xl p-4 space-y-1 flex flex-col justify-center">
                <p className="text-xs text-zinc-300 leading-relaxed">{t.rateInfo}</p>
              </div>
            </div>

            <form
              onSubmit={handleSubmitWithdrawal}
              className="bg-[#14141B] border border-white/10 rounded-2xl p-5 space-y-4"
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
                    className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm font-mono text-white"
                  />
                  <p className="text-[11px] text-zinc-500 font-mono">
                    ≈ {((Number(wAmount) || 0) * USD_TO_MAD_RATE).toFixed(0)} MAD
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">{t.withdrawMethod}</label>
                  <select
                    value={wMethod}
                    onChange={(e) => setWMethod(e.target.value as WithdrawalMethod)}
                    className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3 text-sm text-white"
                  >
                    <option value="MAD_CASHPLUS">MAD · CashPlus</option>
                    <option value="MAD_WAFACASH">MAD · Wafacash</option>
                    <option value="MAD_BANK">MAD · Bank Transfer (CIH / Attijari)</option>
                    <option value="USDT_TRC20">USDT (TRC20)</option>
                    <option value="USDT_BEP20">USDT (BEP20)</option>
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
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl p-3 text-sm text-white resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white">
                  <ImageIcon className="w-4 h-4 text-[#10B981]" />
                  <span>{wUploading ? t.uploading : t.attachProof}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleWithdrawProof}
                    className="sr-only"
                  />
                </label>
                {wProofUrl && (
                  <span className="text-xs text-[#10B981] inline-flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>{lang === 'ar' ? 'تم الإرفاق' : 'Attached'}</span>
                  </span>
                )}
              </div>

              <button
                type="submit"
                disabled={wSubmitting || wUploading}
                className="min-h-[44px] px-6 rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] disabled:opacity-50 text-sm font-semibold text-white transition-colors"
              >
                {t.submitWithdrawal}
              </button>
            </form>

            <div className="bg-[#14141B] border border-white/10 rounded-2xl p-5 space-y-3">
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
                          <p className="text-xs text-[#10B981]">{w.adminNote}</p>
                        )}
                      </div>
                      <span
                        className={`text-xs font-medium ${
                          w.status === 'approved'
                            ? 'text-[#10B981]'
                            : w.status === 'rejected'
                            ? 'text-[#FF3B5C]'
                            : 'text-amber-300'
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

        {/* Tab: Support Chat with Admin */}
        {activeTab === 'chat' && (
          <SupportChat
            threadUserId={user.uid}
            threadUserName={user.displayName}
            threadUserEmail={user.email}
            threadUserAvatar={user.photoURL}
            currentUser={user}
            senderRole={isSuperAdmin ? 'admin' : user.role === 'moderator' ? 'moderator' : 'user'}
            lang={lang}
            onToast={onToast}
          />
        )}

        {/* Legal Links */}
        <footer className="pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
          <span>© 2026 SolveReels</span>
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
            className="w-full max-w-md bg-[#14141B] border border-white/10 rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-semibold text-white">{t.editProfile}</h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="p-2 rounded-lg hover:bg-white/10 text-zinc-300"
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
                <label className="cursor-pointer px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white">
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
                  className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white"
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
                  className="w-full min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm font-mono text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">{t.bio}</label>
                <textarea
                  rows={2}
                  maxLength={180}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="w-full bg-[#0B0B0F] border border-white/10 rounded-xl p-3 text-sm text-white resize-none"
                />
              </div>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="flex-1 min-h-[42px] rounded-xl bg-white/10 text-sm text-white"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingProfile || uploadingAvatar}
                  className="flex-1 min-h-[42px] rounded-xl bg-[#FF3B5C] hover:bg-[#E62E4D] disabled:opacity-50 text-sm font-semibold text-white"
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
