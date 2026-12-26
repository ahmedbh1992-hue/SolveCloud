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
  Globe,
  Settings,
  Handshake,
  BadgeCheck,
  Crown,
  UserPlus,
  UserMinus,
  MoreVertical,
  Eye,
  MousePointerClick,
  Newspaper,
  Copy,
  ExternalLink,
  Tag,
  Search,
  Bell,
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
  SeoGuide,
  UserNotification,
  UserProfile,
  WithdrawalMethod,
  WithdrawalRequest,
} from '../types';
import {
  getNotificationShortLabel,
  markAllNotificationsAsRead,
  markNotificationAsRead,
  matchesUserNotification,
  mergeNotifications,
  normalizeNotificationDoc,
  readLocalNotifications,
} from '../services/notificationService';
import { NotificationsModal } from './NotificationsModal';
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
import { MySeoTab } from './MySeoTab';
import { UserAvatar } from './UserAvatar';
import { normalizeUsername } from '../services/authService';
import {
  canViewerSeeReel,
  getReelClickLimit,
  hasReachedClickLimit,
  isReelPaused,
  isReelPending,
  isReelRejected,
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
import { formatDealCode, normalizeDealCode, parseDealSearchQuery } from '../lib/dealCode';
import { getDomainName, sanitizeExternalUrl } from '../lib/linkVerifier';
import { getSafeSeoCoverUrl } from '../lib/seoCover';
import { getReelCoverUrl } from '../lib/videoUrl';
import { ReelCoverImage } from './ReelCoverImage';

interface ProfileViewProps {
  lang: Language;
  user: UserProfile | null;
  reels: ReelPost[];
  guides?: SeoGuide[];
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
  onToggleFollow?: (creatorId: string) => void;
  onGuideSaved?: (guide: SeoGuide, isEdit: boolean) => void;
  onDeleteGuide?: (guideId: string) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

type ProfileTab = 'reels' | 'seo' | 'saved' | 'wallet' | 'escrow' | 'chat';

export function ProfileView({
  lang,
  user,
  reels,
  guides = [],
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
  onAuthSuccess,
  onContactAdminActivation,
  onToggleFollow,
  onGuideSaved,
  onDeleteGuide,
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
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [publicTab, setPublicTab] = useState<'reels' | 'seo'>('reels');
  const [myReelsQuery, setMyReelsQuery] = useState('');
  const [publicReelsQuery, setPublicReelsQuery] = useState('');
  const [resolvedCoverMap, setResolvedCoverMap] = useState<Record<string, boolean>>({});
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [remoteNotifsByUid, setRemoteNotifsByUid] = useState<UserNotification[]>([]);
  const [remoteNotifsByHandle, setRemoteNotifsByHandle] = useState<UserNotification[]>([]);
  const [localNotifs, setLocalNotifs] = useState<UserNotification[]>([]);

  useEffect(() => {
    setPublicTab('reels');
    setPublicReelsQuery('');
    setOpenMenuId(null);
    setConfirmDeleteId(null);
  }, [publicUsername]);

  useEffect(() => {
    if (!openMenuId) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-reel-menu-root]') || target?.closest('[data-public-seo-menu-root]')) return;
      setOpenMenuId(null);
      setConfirmDeleteId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null);
        setConfirmDeleteId(null);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuId]);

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
    if (!user) {
      setRemoteNotifsByUid([]);
      setRemoteNotifsByHandle([]);
      setLocalNotifs([]);
      return;
    }
    setLocalNotifs(readLocalNotifications());
    const userHandle = (user.username || '').trim().toLowerCase().replace(/^@/, '');

    const unsubByUid = onSnapshot(
      query(collection(db, 'notifications'), where('recipientUid', '==', user.uid), limit(100)),
      (snap) => {
        setRemoteNotifsByUid(
          snap.docs.map((d) =>
            normalizeNotificationDoc(d.id, d.data() as Record<string, unknown>)
          )
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubByHandle = userHandle
      ? onSnapshot(
          query(
            collection(db, 'notifications'),
            where('recipientHandle', '==', userHandle),
            limit(100)
          ),
          (snap) => {
            setRemoteNotifsByHandle(
              snap.docs.map((d) =>
                normalizeNotificationDoc(d.id, d.data() as Record<string, unknown>)
              )
            );
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
        )
      : () => {};

    return () => {
      unsubByUid();
      unsubByHandle();
    };
  }, [user?.uid, user?.username]);

  const userNotifications = useMemo(() => {
    if (!user) return [];
    const merged = mergeNotifications(
      [...remoteNotifsByUid, ...remoteNotifsByHandle],
      localNotifs
    );
    return merged.filter((n) => matchesUserNotification(n, user));
  }, [user, remoteNotifsByUid, remoteNotifsByHandle, localNotifs]);

  const unreadNotificationsCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const unresolvedNotifByReelId = useMemo(() => {
    const map: Record<string, UserNotification> = {};
    for (const n of userNotifications) {
      if (n.read || !n.reelId) continue;
      if (!map[n.reelId] || (n.createdAt || 0) > (map[n.reelId].createdAt || 0)) {
        map[n.reelId] = n;
      }
    }
    return map;
  }, [userNotifications]);

  const handleEditReelById = (reelId: string) => {
    const target = reels.find((item) => item.id === reelId);
    if (target) {
      onEditReel(target);
    } else {
      onOpenReelInFeed(reelId);
    }
  };

  const handleMarkNotificationRead = async (item: UserNotification) => {
    const updated = await markNotificationAsRead(item);
    setLocalNotifs((prev) => [updated, ...prev.filter((n) => n.id !== updated.id)]);
    setRemoteNotifsByUid((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
    setRemoteNotifsByHandle((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
  };

  const handleMarkAllNotificationsRead = async () => {
    const updatedList = await markAllNotificationsAsRead(userNotifications);
    const byId = new Map(updatedList.map((n) => [n.id, n]));
    setLocalNotifs((prev) =>
      mergeNotifications(
        prev,
        updatedList.filter((n) => n.read)
      )
    );
    setRemoteNotifsByUid((prev) => prev.map((n) => byId.get(n.id) || n));
    setRemoteNotifsByHandle((prev) => prev.map((n) => byId.get(n.id) || n));
    onToast(
      lang === 'ar' ? 'تم تعليم جميع الإشعارات كمقروءة' : 'All notifications marked as read',
      'success'
    );
  };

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

  const parsedMyReelsCode = useMemo(
    () => parseDealSearchQuery(myReelsQuery),
    [myReelsQuery]
  );

  const exactCodeMyReels = useMemo(() => {
    if (!parsedMyReelsCode) return [];
    return myReels.filter(
      (r) => normalizeDealCode(r.dealCode) === parsedMyReelsCode
    );
  }, [myReels, parsedMyReelsCode]);

  const filteredMyReels = useMemo(() => {
    const q = myReelsQuery.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!q) return myReels;
    if (parsedMyReelsCode) {
      return myReels.filter((r) => {
        const clean = normalizeDealCode(r.dealCode);
        const promo = (r.promoCode || '').toLowerCase();
        return clean.includes(parsedMyReelsCode) || promo.includes(parsedMyReelsCode);
      });
    }
    const codeQ = q.replace(/^#+/, '').trim();
    return myReels.filter((r) => {
      const dealCodeRaw = normalizeDealCode(r.dealCode).toLowerCase();
      const dealCodeFormatted = formatDealCode(r.dealCode).toLowerCase();
      const promoCode = (r.promoCode || '').toLowerCase();
      const title = (r.productTitle || '').replace(/\s+/g, ' ').toLowerCase();
      const caption = (r.caption || '').replace(/\s+/g, ' ').toLowerCase();
      const category = (r.category || '').toLowerCase();
      const linkType = (r.linkType || '').toLowerCase();
      return (
        (codeQ.length > 0 &&
          (dealCodeRaw.includes(codeQ) || dealCodeFormatted.includes(codeQ))) ||
        dealCodeFormatted.includes(q) ||
        promoCode.includes(q) ||
        title.includes(q) ||
        caption.includes(q) ||
        category.includes(q) ||
        linkType.includes(q)
      );
    });
  }, [myReels, myReelsQuery, parsedMyReelsCode]);

  useEffect(() => {
    if (activeTab !== 'reels') return;
    if (!parsedMyReelsCode || exactCodeMyReels.length !== 1) return;
    const targetId = exactCodeMyReels[0].id;
    const timer = window.setTimeout(() => {
      setMyReelsQuery('');
      onOpenReelInFeed(targetId);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [activeTab, parsedMyReelsCode, exactCodeMyReels, onOpenReelInFeed]);

  const handleMyReelsSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myReelsQuery.trim()) return;
    if (exactCodeMyReels.length === 1) {
      const targetId = exactCodeMyReels[0].id;
      setMyReelsQuery('');
      onOpenReelInFeed(targetId);
      return;
    }
    if (filteredMyReels.length === 1) {
      const targetId = filteredMyReels[0].id;
      setMyReelsQuery('');
      onOpenReelInFeed(targetId);
    }
  };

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

  const parsedPublicReelsCode = useMemo(
    () => parseDealSearchQuery(publicReelsQuery),
    [publicReelsQuery]
  );

  const filteredPublicReels = useMemo(() => {
    const q = publicReelsQuery.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!q) return publicReels;
    if (parsedPublicReelsCode) {
      return publicReels.filter((r) => {
        const clean = normalizeDealCode(r.dealCode);
        const promo = (r.promoCode || '').toLowerCase();
        return clean.includes(parsedPublicReelsCode) || promo.includes(parsedPublicReelsCode);
      });
    }
    const codeQ = q.replace(/^#+/, '').trim();
    return publicReels.filter((r) => {
      const dealCodeRaw = normalizeDealCode(r.dealCode).toLowerCase();
      const dealCodeFormatted = formatDealCode(r.dealCode).toLowerCase();
      const promoCode = (r.promoCode || '').toLowerCase();
      const title = (r.productTitle || '').replace(/\s+/g, ' ').toLowerCase();
      const productName = (r.productName || '').replace(/\s+/g, ' ').toLowerCase();
      const caption = (r.caption || '').replace(/\s+/g, ' ').toLowerCase();
      const category = (r.category || '').toLowerCase();
      const linkType = (r.linkType || '').toLowerCase();
      return (
        (codeQ.length > 0 &&
          (dealCodeRaw.includes(codeQ) || dealCodeFormatted.includes(codeQ))) ||
        dealCodeFormatted.includes(q) ||
        promoCode.includes(q) ||
        title.includes(q) ||
        productName.includes(q) ||
        caption.includes(q) ||
        category.includes(q) ||
        linkType.includes(q)
      );
    });
  }, [publicReels, publicReelsQuery, parsedPublicReelsCode]);

  const handlePublicReelsSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicReelsQuery.trim()) return;
    if (parsedPublicReelsCode) {
      const exactMatches = publicReels.filter(
        (r) => normalizeDealCode(r.dealCode) === parsedPublicReelsCode
      );
      if (exactMatches.length === 1) {
        const targetId = exactMatches[0].id;
        setPublicReelsQuery('');
        onOpenReelInFeed(targetId);
        return;
      }
    }
    if (filteredPublicReels.length === 1) {
      const targetId = filteredPublicReels[0].id;
      setPublicReelsQuery('');
      onOpenReelInFeed(targetId);
    }
  };

  const publicSeoGuides = useMemo(() => {
    if (!publicUsername) return [];
    const targetUsername = normalizeUsername(publicUsername);
    const targetUid = publicProfile?.uid || publicReels[0]?.authorId || '';
    const targetDisplay = normalizeUsername(
      publicProfile?.displayName || publicReels[0]?.authorName || ''
    );
    return guides.filter((g) => {
      if (g.isShowcase) return false;
      if (g.authorId && targetUid) {
        return g.authorId === targetUid;
      }
      const gAuthor = normalizeUsername(g.authorName || '');
      if (!gAuthor) return false;
      return gAuthor === targetUsername || (Boolean(targetDisplay) && gAuthor === targetDisplay);
    });
  }, [guides, publicUsername, publicProfile, publicReels]);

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
    const avatar = publicProfile?.photoURL || sampleAuthor?.authorAvatar || '';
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
              <UserAvatar
                src={avatar}
                name={displayName}
                username={publicUsername}
                allowLegacyDefault={Boolean(sampleAuthor?.isShowcase && !publicProfile?.photoURL)}
                className="w-16 h-16"
                textClassName="text-xl"
                iconClassName="w-7 h-7"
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
                {/* Public Followers / Following counts (always visible, default 0) */}
                {(() => {
                  const rawFollowers =
                    typeof publicProfile?.followersCount === 'number'
                      ? publicProfile.followersCount
                      : 0;
                  const rawFollowing = Array.isArray(publicProfile?.followingIds)
                    ? publicProfile.followingIds.length
                    : typeof publicProfile?.followingCount === 'number'
                    ? publicProfile.followingCount
                    : 0;
                  return (
                    <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs text-zinc-300">
                      <span className="inline-flex items-center gap-1">
                        <strong className="text-white font-mono tabular-nums font-bold">
                          {formatCompactNumber(Math.max(0, rawFollowers))}
                        </strong>
                        <span className="text-zinc-400">
                          {lang === 'ar' ? 'متابع' : 'Followers'}
                        </span>
                      </span>
                      <span className="text-white/15" aria-hidden="true">•</span>
                      <span className="inline-flex items-center gap-1">
                        <strong className="text-white font-mono tabular-nums font-bold">
                          {formatCompactNumber(Math.max(0, rawFollowing))}
                        </strong>
                        <span className="text-zinc-400">
                          {lang === 'ar' ? 'يتابع' : 'Following'}
                        </span>
                      </span>
                    </div>
                  );
                })()}
                {bio && <p className="text-sm text-zinc-300 mt-1.5">{bio}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {(() => {
                const targetCreatorUid = publicProfile?.uid || sampleAuthor?.authorId || '';
                const canShowFollow = Boolean(
                  targetCreatorUid &&
                    onToggleFollow &&
                    (!user || user.uid !== targetCreatorUid)
                );
                if (!canShowFollow) return null;
                const isFollowingTarget = Boolean(
                  user?.followingIds?.includes(targetCreatorUid)
                );
                return (
                  <button
                    type="button"
                    onClick={() => {
                      const nextDelta = isFollowingTarget ? -1 : 1;
                      if (publicProfile && user) {
                        setPublicProfile((prev) =>
                          prev
                            ? {
                                ...prev,
                                followersCount: Math.max(
                                  0,
                                  (prev.followersCount || 0) + nextDelta
                                ),
                              }
                            : prev
                        );
                      }
                      onToggleFollow?.(targetCreatorUid);
                    }}
                    className={`min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl border text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
                      isFollowingTarget
                        ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-200'
                        : 'bg-gradient-to-b from-rose-500 to-rose-600 hover:from-rose-400 hover:to-rose-500 border-rose-400/40 text-white shadow-md shadow-rose-500/20'
                    }`}
                  >
                    {isFollowingTarget ? (
                      <>
                        <Check className="w-4 h-4 shrink-0" />
                        <span>{t.following}</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-4 h-4 shrink-0" />
                        <span>{t.follow}</span>
                      </>
                    )}
                  </button>
                );
              })()}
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

          {/* Public Profile Tabs: Reels & SEO */}
          <div className="grid grid-cols-2 gap-1 p-1.5 bg-zinc-900/70 backdrop-blur-md border border-white/10 rounded-2xl">
            <button
              type="button"
              onClick={() => {
                setPublicTab('reels');
                setOpenMenuId(null);
                setConfirmDeleteId(null);
              }}
              className={`min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all ${
                publicTab === 'reels'
                  ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              }`}
            >
              <Film className="w-4 h-4 shrink-0" />
              <span>{lang === 'ar' ? 'الفيديوهات' : 'Reels'}</span>
              <span className="text-[11px] font-mono tabular-nums opacity-80">
                ({publicReels.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setPublicTab('seo');
                setOpenMenuId(null);
                setConfirmDeleteId(null);
              }}
              className={`min-h-[44px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all ${
                publicTab === 'seo'
                  ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              }`}
            >
              <Newspaper className="w-4 h-4 shrink-0" />
              <span>SEO</span>
              <span className="text-[11px] font-mono tabular-nums opacity-80">
                ({publicSeoGuides.length})
              </span>
            </button>
          </div>

          {/* Public Tab: Reels (TikTok-style 2-col vertical grid matching My Reels) */}
          {publicTab === 'reels' && (
            <div className="space-y-2.5">
              {publicReels.length > 0 && (
                <form
                  onSubmit={handlePublicReelsSearchSubmit}
                  className="relative w-full"
                >
                  <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 w-4 h-4 text-zinc-400" />
                  <input
                    type="text"
                    enterKeyHint="go"
                    value={publicReelsQuery}
                    onChange={(e) => setPublicReelsQuery(e.target.value)}
                    placeholder={
                      lang === 'ar'
                        ? 'ابحث برقم الكود (مثل #107) أو العنوان أو الكلمات المفتاحية...'
                        : 'Search by code (e.g. #107), title, or keywords...'
                    }
                    aria-label={
                      lang === 'ar'
                        ? 'بحث في فيديوهات الحساب'
                        : 'Search profile videos'
                    }
                    className="w-full h-9 rounded-full bg-zinc-900/70 border border-white/10 ps-9 pe-8 text-xs sm:text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 focus:bg-zinc-900 transition-colors"
                  />
                  {publicReelsQuery && (
                    <button
                      type="button"
                      onClick={() => setPublicReelsQuery('')}
                      aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                      title={lang === 'ar' ? 'مسح' : 'Clear'}
                      className="absolute top-1/2 -translate-y-1/2 end-2 w-5 h-5 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </form>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
                {filteredPublicReels.map((r) => {
                  const formattedCode = formatDealCode(r.dealCode);
                  const cleanCode = normalizeDealCode(r.dealCode);
                  const clicksCount = Math.max(0, Number(r.clicks ?? 0) || 0);
                  const clickLimit = getReelClickLimit(r);
                  const paused = isReelPaused(r);
                  const menuKey = `pub_reel_${r.id}`;
                  const menuOpen = openMenuId === menuKey;
                  const isOwnerOrAdmin = Boolean(
                    user && (isOwnerUser(user) || hasAdminAccess(user) || user.role === 'moderator')
                  );
                  const isOwnerReel =
                    r.authorId === OWNER_UID ||
                    normalizeUsername(r.authorUsername || '') === OWNER_USERNAME;
                  const canDeleteThis = Boolean(
                    user && (isOwnerUser(user) || (!isOwnerReel && isOwnerOrAdmin))
                  );
                  const canEditThis = Boolean(
                    user && (isOwnerUser(user) || (!isOwnerReel && isOwnerOrAdmin))
                  );
                  const isSaved = Boolean(user?.savedReelIds?.includes(r.id));

                  const handleCopyReelLink = async () => {
                    setOpenMenuId(null);
                    const url = `${window.location.origin}/?reel=${encodeURIComponent(r.id)}${
                      cleanCode ? `&code=${encodeURIComponent(cleanCode)}` : ''
                    }`;
                    try {
                      await navigator.clipboard.writeText(url);
                      onToast(lang === 'ar' ? 'تم نسخ رابط العرض' : 'Deal link copied');
                    } catch {
                      onToast(lang === 'ar' ? 'تعذر نسخ الرابط' : 'Could not copy link', 'error');
                    }
                  };

                  const handleToggleSaveReel = async () => {
                    if (!user) return;
                    setOpenMenuId(null);
                    const current = user.savedReelIds || [];
                    const next = isSaved
                      ? current.filter((id) => id !== r.id)
                      : [...current, r.id];
                    await onUpdateUserProfile({ savedReelIds: next });
                    onToast(
                      isSaved
                        ? lang === 'ar'
                          ? 'تمت الإزالة من المحفوظات'
                          : 'Removed from saved'
                        : lang === 'ar'
                        ? 'تم حفظ الفيديو'
                        : 'Saved to your account'
                    );
                  };

                  return (
                    <div
                      key={r.id}
                      className={`relative flex flex-col ${menuOpen ? 'z-30' : 'z-0'}`}
                    >
                      <div className="relative aspect-[3/4] w-full">
                        {/* Clickable cover + bottom stats (locked to uniform 3:4 frame) */}
                        <button
                          type="button"
                          onClick={() => onOpenReelInFeed(r.id)}
                          className="group absolute inset-0 w-full h-full rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 hover:border-white/25 transition-colors text-start"
                        >
                          <ReelCoverImage
                            reel={r}
                            alt={r.productTitle || r.caption || 'Video'}
                            className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                            fallbackClassName="absolute inset-0 bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center"
                          />
                          {/* Top readability vignette + strong bottom gradient behind counters */}
                          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/55 to-transparent" />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/95 via-black/60 to-transparent" />

                          <div className="absolute inset-x-2.5 bottom-2.5 z-10 flex flex-col gap-1 text-start">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white drop-shadow font-mono tabular-nums leading-tight">
                              <Eye className="w-3.5 h-3.5 text-white/90 shrink-0" />
                              <span className="truncate">
                                {formatCompactNumber(r.viewsCount)} {t.views}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-100 drop-shadow font-mono tabular-nums leading-tight">
                              <MousePointerClick className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                              <span className="truncate">
                                {isOwnerOrAdmin
                                  ? `${clicksCount} / ${clickLimit}`
                                  : clicksCount}{' '}
                                {lang === 'ar' ? 'نقرة' : 'clicks'}
                              </span>
                            </span>
                          </div>
                        </button>

                        {/* Top-left: Deal Code badge + Active/Paused status */}
                        <div className="pointer-events-none absolute top-2 left-2 right-10 flex flex-wrap items-center gap-1">
                          {formattedCode && (
                            <span
                              dir="ltr"
                              className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-gradient-to-b from-sky-500 to-blue-600 border border-sky-300/90 text-[10px] font-black text-white font-mono tabular-nums leading-none shadow-md shadow-sky-500/40 shrink-0"
                            >
                              {formattedCode}
                            </span>
                          )}
                          {isOwnerOrAdmin &&
                            (paused ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur-md border border-amber-400/50 text-[9px] font-bold text-amber-200 leading-none shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                                <span>{lang === 'ar' ? 'متوقف' : 'Paused'}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur-md border border-emerald-400/50 text-[9px] font-bold text-emerald-200 leading-none shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                                <span>{lang === 'ar' ? 'نشط' : 'Active'}</span>
                              </span>
                            ))}
                        </div>

                        {/* Top-right: Three-dot action menu */}
                        <div
                          data-reel-menu-root
                          className="absolute top-2 right-2 z-20"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            aria-label={lang === 'ar' ? 'خيارات الفيديو' : 'Video options'}
                            aria-expanded={menuOpen}
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setOpenMenuId((prev) => (prev === menuKey ? null : menuKey));
                            }}
                            className={`w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
                              menuOpen
                                ? 'bg-zinc-900/95 border-white/35 text-white'
                                : 'bg-black/55 hover:bg-black/75 border-white/20 text-white'
                            }`}
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {menuOpen && (
                            <div
                              role="menu"
                              className="absolute top-8 right-0 w-[148px] sm:w-44 max-w-[calc(100vw-2rem)] rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-1"
                            >
                              {/* View */}
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onOpenReelInFeed(r.id);
                                }}
                                className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-zinc-100 flex items-center gap-2 transition-colors"
                              >
                                <Play className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                                <span className="truncate">{lang === 'ar' ? 'عرض' : 'View'}</span>
                              </button>

                              {/* Copy Link */}
                              <button
                                type="button"
                                role="menuitem"
                                onClick={handleCopyReelLink}
                                className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-sky-200 flex items-center gap-2 transition-colors"
                              >
                                <Copy className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">
                                  {lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}
                                </span>
                              </button>

                              {/* Owner / Admin only actions */}
                              {isOwnerOrAdmin && (
                                <>
                                  <button
                                    type="button"
                                    role="menuitem"
                                    onClick={handleToggleSaveReel}
                                    className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-zinc-100 flex items-center gap-2 transition-colors"
                                  >
                                    <Bookmark className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                                    <span className="truncate">
                                      {isSaved
                                        ? lang === 'ar'
                                          ? 'إزالة الحفظ'
                                          : 'Unsave'
                                        : lang === 'ar'
                                        ? 'حفظ'
                                        : 'Save'}
                                    </span>
                                  </button>

                                  {canEditThis && (
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        onEditReel(r);
                                      }}
                                      className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-zinc-100 flex items-center gap-2 transition-colors"
                                    >
                                      <Edit3 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                                      <span className="truncate">{t.editReel}</span>
                                    </button>
                                  )}

                                  {canDeleteThis && (
                                    <>
                                      <div className="h-px bg-white/10 my-1" />
                                      {confirmDeleteId === r.id ? (
                                        <div className="grid grid-cols-2 gap-1">
                                          <button
                                            type="button"
                                            onClick={async () => {
                                              await handleDeleteReel(r);
                                              setOpenMenuId(null);
                                            }}
                                            className="h-7 px-1.5 rounded-lg bg-gradient-to-b from-rose-500 to-rose-600 text-[10px] font-semibold text-white inline-flex items-center justify-center gap-1"
                                          >
                                            <Check className="w-3 h-3 shrink-0" />
                                            <span>{lang === 'ar' ? 'تأكيد' : 'Confirm'}</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteId(null)}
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
                                          onClick={() => setConfirmDeleteId(r.id)}
                                          className="w-full h-8 px-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2 transition-colors"
                                        >
                                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                          <span className="truncate">{t.deleteReel}</span>
                                        </button>
                                      )}
                                    </>
                                  )}
                                </>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              {publicReels.length === 0 ? (
                <p className="text-center text-sm text-zinc-400 py-12">{t.allCaughtUp}</p>
              ) : filteredPublicReels.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2.5 py-10 px-4 text-center rounded-2xl bg-zinc-900/40 border border-white/10">
                  <p className="text-sm text-zinc-300 font-medium">
                    {lang === 'ar' ? 'لا يوجد فيديو مطابق' : 'No matching video'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setPublicReelsQuery('')}
                    className="px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-medium text-white transition-colors"
                  >
                    {lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {/* Public Tab: SEO Posts */}
          {publicTab === 'seo' && (
            <>
              {publicSeoGuides.length === 0 ? (
                <div className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-8 text-center space-y-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center mx-auto text-zinc-400">
                    <Newspaper className="w-5 h-5" />
                  </div>
                  <p className="text-sm text-zinc-400">
                    {lang === 'ar'
                      ? 'لا توجد منشورات SEO لهذا الحساب بعد.'
                      : 'No SEO posts from this user yet.'}
                  </p>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {publicSeoGuides.map((g) => {
                    const guideTitle =
                      (lang === 'ar' ? g.titleAr : g.titleEn) ||
                      g.title ||
                      g.titleAr ||
                      g.titleEn ||
                      (lang === 'ar' ? 'منشور بدون عنوان' : 'Untitled post');
                    const guideExcerpt =
                      (lang === 'ar' ? g.excerptAr : g.excerptEn) || g.body || '';
                    const safeLink = sanitizeExternalUrl(g.linkUrl || '');
                    const domain = safeLink ? getDomainName(safeLink) : null;
                    const tag =
                      (lang === 'ar' ? g.categoryAr : g.categoryEn) || g.categoryEn || g.slug || '';
                    const coverUrl = getSafeSeoCoverUrl(g);
                    const menuKey = `pub_seo_${g.id}`;
                    const menuOpen = openMenuId === menuKey;
                    const canDeleteSeo = Boolean(
                      user && (isOwnerUser(user) || hasAdminAccess(user))
                    );

                    return (
                      <article
                        key={g.id}
                        className={`relative bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-3.5 flex flex-col justify-between gap-3 ${
                          menuOpen ? 'z-30' : 'z-0'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5 min-w-0">
                          {coverUrl && (
                            <img
                              src={coverUrl}
                              alt={guideTitle}
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 rounded-xl object-cover bg-zinc-950 border border-white/10 shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-1 text-start">
                            <h3 className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                              {guideTitle}
                            </h3>
                            {safeLink && domain ? (
                              <a
                                href={safeLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                dir="ltr"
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
                            {guideExcerpt && (
                              <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                                {guideExcerpt}
                              </p>
                            )}
                          </div>

                          {/* Three-dot menu */}
                          <div data-public-seo-menu-root className="relative shrink-0">
                            <button
                              type="button"
                              aria-label={lang === 'ar' ? 'خيارات المنشور' : 'Post options'}
                              aria-expanded={menuOpen}
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setOpenMenuId((prev) => (prev === menuKey ? null : menuKey));
                              }}
                              className={`w-7 h-7 rounded-full border flex items-center justify-center transition-colors ${
                                menuOpen
                                  ? 'bg-zinc-800 border-white/30 text-white'
                                  : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/10 text-zinc-300'
                              }`}
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {menuOpen && (
                              <div
                                role="menu"
                                className="absolute top-8 end-0 w-40 rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-1 z-40"
                              >
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={async () => {
                                    setOpenMenuId(null);
                                    const copyTarget =
                                      safeLink ||
                                      `${window.location.origin}/?tab=seo&guide=${encodeURIComponent(
                                        g.slug || g.id
                                      )}`;
                                    try {
                                      await navigator.clipboard.writeText(copyTarget);
                                      onToast(lang === 'ar' ? 'تم نسخ الرابط' : 'Link copied');
                                    } catch {
                                      onToast(
                                        lang === 'ar' ? 'تعذر نسخ الرابط' : 'Could not copy link',
                                        'error'
                                      );
                                    }
                                  }}
                                  className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-sky-200 flex items-center gap-2 transition-colors"
                                >
                                  <Copy className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">
                                    {lang === 'ar' ? 'نسخ الرابط' : 'Copy Link'}
                                  </span>
                                </button>

                                {canDeleteSeo && (
                                  <>
                                    <div className="h-px bg-white/10 my-1" />
                                    {confirmDeleteId === g.id ? (
                                      <div className="grid grid-cols-2 gap-1">
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            try {
                                              await deleteDoc(doc(db, 'seoGuides', g.id));
                                              onDeleteGuide?.(g.id);
                                              setConfirmDeleteId(null);
                                              setOpenMenuId(null);
                                              onToast(
                                                lang === 'ar'
                                                  ? 'تم حذف منشور SEO'
                                                  : 'SEO post deleted'
                                              );
                                            } catch (err) {
                                              handleFirestoreError(
                                                err,
                                                OperationType.DELETE,
                                                `seoGuides/${g.id}`
                                              );
                                              onToast(
                                                lang === 'ar'
                                                  ? 'تعذر حذف المنشور'
                                                  : 'Could not delete post',
                                                'error'
                                              );
                                            }
                                          }}
                                          className="h-7 px-1.5 rounded-lg bg-gradient-to-b from-rose-500 to-rose-600 text-[10px] font-semibold text-white inline-flex items-center justify-center gap-1"
                                        >
                                          <Check className="w-3 h-3 shrink-0" />
                                          <span>{lang === 'ar' ? 'تأكيد' : 'Confirm'}</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteId(null)}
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
                                        onClick={() => setConfirmDeleteId(g.id)}
                                        className="w-full h-8 px-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2 transition-colors"
                                      >
                                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate">
                                          {lang === 'ar' ? 'حذف' : 'Delete'}
                                        </span>
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </div>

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
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // Guest View — Password sign-in with Remember Me
  if (!user) {
    return (
      <div className="min-h-[100dvh] bg-[#09090b] lg:ps-[220px] pb-24 flex flex-col">
        <header className="sticky top-0 z-20 h-12 px-4 sm:px-6 flex items-center justify-between gap-2 bg-[#09090b]/80 backdrop-blur-md border-b border-white/10">
          <h1 className="text-base sm:text-lg font-bold text-white truncate">
            {lang === 'ar' ? 'حسابي' : 'My Account'}
          </h1>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              title={lang === 'ar' ? 'English (EN)' : 'العربية (AR)'}
              className="h-8 px-2.5 inline-flex items-center justify-center gap-1 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-mono leading-none">{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={lang === 'ar' ? 'الإعدادات' : 'Settings'}
              title={lang === 'ar' ? 'الإعدادات' : 'Settings'}
              className="h-8 w-8 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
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
      {/* Sticky Profile Header: Title + AR/Settings, with 4 compact action buttons attached right underneath */}
      <header className="sticky top-0 z-20 bg-[#09090b]/90 backdrop-blur-md border-b border-white/10">
        <div className="h-10 px-3 sm:px-6 flex items-center justify-between gap-2">
          <h1 className="text-base font-bold text-white truncate">
            {lang === 'ar' ? 'حسابي' : 'My Account'}
          </h1>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setLocalNotifs(readLocalNotifications());
                setNotificationsOpen(true);
              }}
              aria-label={lang === 'ar' ? 'الإشعارات' : 'Notifications'}
              title={lang === 'ar' ? 'الإشعارات' : 'Notifications'}
              className="relative h-7 w-7 flex items-center justify-center rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
            >
              <Bell className="w-3.5 h-3.5" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold font-mono tabular-nums flex items-center justify-center leading-none shadow-md shadow-rose-500/40">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              aria-label={lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
              title={lang === 'ar' ? 'English (EN)' : 'العربية (AR)'}
              className="h-7 px-2 inline-flex items-center justify-center gap-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-[11px] font-medium text-zinc-200 transition-colors whitespace-nowrap"
            >
              <Globe className="w-3 h-3 text-emerald-400 shrink-0" />
              <span className="font-mono leading-none">{lang === 'ar' ? 'EN' : 'AR'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label={lang === 'ar' ? 'الإعدادات' : 'Settings'}
              title={lang === 'ar' ? 'الإعدادات' : 'Settings'}
              className="h-7 w-7 flex items-center justify-center rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-zinc-200 transition-colors"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Attached ultra-compact action bar (Edit, Share, Admin, Sign Out) */}
        <div className="max-w-4xl mx-auto px-2.5 sm:px-6 pb-1.5">
          <div className={`grid gap-1 ${hasAdminAccess(user) ? 'grid-cols-4' : 'grid-cols-3'}`}>
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={t.editProfile}
              title={t.editProfile}
              className="py-1.5 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-[10.5px] sm:text-xs font-medium text-zinc-100 leading-none transition-colors whitespace-nowrap min-w-0"
            >
              <Edit3 className="w-3 h-3 shrink-0" />
              <span className="truncate sm:hidden">{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
              <span className="truncate hidden sm:inline">{t.editProfile}</span>
            </button>
            <button
              type="button"
              onClick={() => handleShareProfile(user.username)}
              aria-label={t.shareProfile}
              title={t.shareProfile}
              className="py-1.5 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-[10.5px] sm:text-xs font-medium text-zinc-100 leading-none transition-colors whitespace-nowrap min-w-0"
            >
              <Share2 className="w-3 h-3 shrink-0" />
              <span className="truncate sm:hidden">{lang === 'ar' ? 'مشاركة' : 'Share'}</span>
              <span className="truncate hidden sm:inline">{t.shareProfile}</span>
            </button>
            {hasAdminAccess(user) && (
              <button
                type="button"
                onClick={onOpenAdmin}
                aria-label={t.adminPanel}
                title={t.adminPanel}
                className="py-1.5 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/25 text-[10.5px] sm:text-xs font-semibold text-emerald-300 leading-none transition-colors whitespace-nowrap min-w-0"
              >
                <ShieldCheck className="w-3 h-3 shrink-0" />
                <span className="truncate sm:hidden">{lang === 'ar' ? 'أدمن' : 'Admin'}</span>
                <span className="truncate hidden sm:inline">{t.adminPanel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              aria-label={t.signOut}
              title={t.signOut}
              className="py-1.5 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-[10.5px] sm:text-xs font-semibold text-rose-300 leading-none transition-colors whitespace-nowrap min-w-0"
            >
              <LogOut className="w-3 h-3 shrink-0" />
              <span className="truncate sm:hidden">{lang === 'ar' ? 'خروج' : 'Out'}</span>
              <span className="truncate hidden sm:inline">{t.signOut}</span>
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-2.5 sm:px-6 pt-1.5 space-y-1.5">
        {/* Ultra-Compact Identity + Single-Row Stats Card (buttons moved to top bar) */}
        <section className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-2 sm:p-2.5 space-y-1.5">
          {/* Identity */}
          <div className="flex items-center gap-2.5 min-w-0">
            <UserAvatar
              src={user.photoURL}
              name={user.displayName}
              username={user.username}
              className="w-9 h-9 sm:w-10 sm:h-10"
              textClassName="text-sm"
              iconClassName="w-4 h-4"
            />
            <div className="min-w-0 flex-1 text-start">
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <h2 className="text-sm sm:text-base font-bold text-white truncate leading-tight">
                  {user.displayName}
                </h2>
                {user.isVerified && (
                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                )}
                {isOwnerUser(user) && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[9px] text-amber-300 font-bold leading-none">
                    <Crown className="w-2.5 h-2.5" />
                    {lang === 'ar' ? 'مالك' : 'Owner'}
                  </span>
                )}
                {isSecondaryAdmin(user) && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[9px] text-emerald-300 font-medium leading-none">
                    <ShieldCheck className="w-2.5 h-2.5" />
                    {lang === 'ar' ? 'أدمن' : 'Admin'}
                  </span>
                )}
                <span className="text-[11px] text-zinc-400 font-mono truncate leading-tight">
                  @{user.username}
                </span>
              </div>
              {user.bio && (
                <p className="text-[11px] text-zinc-300 leading-tight mt-0.5 line-clamp-1">
                  {user.bio}
                </p>
              )}
            </div>
          </div>

          {/* Single-Row Compact Stats Strip */}
          <div className="pt-1.5 border-t border-white/10">
            <div className="grid grid-cols-5 divide-x rtl:divide-x-reverse divide-white/10 text-center">
              <div className="flex flex-col items-center justify-center gap-0.5 px-1">
                <p className="text-sm sm:text-base font-bold text-white font-mono tabular-nums leading-none">
                  {myReels.length}
                </p>
                <p className="text-[9.5px] sm:text-[11px] text-zinc-400 leading-tight truncate max-w-full">
                  {t.posts}
                </p>
              </div>
              <div className="flex flex-col items-center justify-center gap-0.5 px-1">
                <p className="text-sm sm:text-base font-bold text-white font-mono tabular-nums leading-none">
                  {formatCompactNumber(totalViews)}
                </p>
                <p className="text-[9.5px] sm:text-[11px] text-zinc-400 leading-tight truncate max-w-full">
                  <span className="sm:hidden">{lang === 'ar' ? 'مشاهدات' : 'Views'}</span>
                  <span className="hidden sm:inline">{t.totalViews}</span>
                </p>
              </div>
              <div className="flex flex-col items-center justify-center gap-0.5 px-1">
                <p className="text-sm sm:text-base font-bold text-emerald-400 font-mono tabular-nums leading-none">
                  ${totalEarnedUsd.toFixed(2)}
                </p>
                <p className="text-[9.5px] sm:text-[11px] text-zinc-400 leading-tight truncate max-w-full">
                  <span className="sm:hidden">{lang === 'ar' ? 'الأرباح' : 'Earned'}</span>
                  <span className="hidden sm:inline">{t.totalEarnings}</span>
                </p>
              </div>
              <div className="flex flex-col items-center justify-center gap-0.5 px-1">
                <p className="text-sm sm:text-base font-bold text-white font-mono tabular-nums leading-none">
                  {formatCompactNumber(Math.max(0, Number(user.followersCount || 0)))}
                </p>
                <p className="text-[9.5px] sm:text-[11px] text-zinc-400 leading-tight truncate max-w-full">
                  {lang === 'ar' ? 'متابعون' : 'Followers'}
                </p>
              </div>
              <div className="flex flex-col items-center justify-center gap-0.5 px-1">
                <p className="text-sm sm:text-base font-bold text-white font-mono tabular-nums leading-none">
                  {formatCompactNumber(
                    Math.max(
                      0,
                      Array.isArray(user.followingIds)
                        ? user.followingIds.length
                        : Number(user.followingCount || 0)
                    )
                  )}
                </p>
                <p className="text-[9.5px] sm:text-[11px] text-zinc-400 leading-tight truncate max-w-full">
                  {lang === 'ar' ? 'يتابع' : 'Following'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Compact Balanced Tabs Bar */}
        <div className="grid grid-cols-6 gap-1 p-1 bg-zinc-900/70 backdrop-blur-md border border-white/10 rounded-2xl">
          {[
            { id: 'reels' as ProfileTab, label: t.myReels, icon: Film },
            { id: 'seo' as ProfileTab, label: 'SEO', icon: Newspaper },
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
                className={`relative min-h-[38px] sm:min-h-[36px] flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 px-1 sm:px-2 py-1 rounded-xl text-[9.5px] sm:text-xs font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-md shadow-rose-500/20'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-full leading-tight">{tab.label}</span>
                {'badge' in tab && (tab.badge ?? 0) > 0 && (
                  <span className="absolute top-0.5 end-0.5 min-w-[14px] h-3.5 px-1 rounded-full bg-emerald-500 text-zinc-950 text-[9px] font-bold flex items-center justify-center leading-none">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab: My SEO */}
        {activeTab === 'seo' && (
          <MySeoTab
            lang={lang}
            user={user}
            guides={guides}
            onGuideSaved={(guide, isEdit) => onGuideSaved?.(guide, isEdit)}
            onDeleteGuide={(guideId) => onDeleteGuide?.(guideId)}
            onToast={onToast}
          />
        )}

        {/* Tab: My Reels */}
        {activeTab === 'reels' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/10 text-[11px] sm:text-xs font-medium text-zinc-300 font-mono tabular-nums shrink-0 whitespace-nowrap">
                {lang === 'ar'
                  ? `الفيديوهات: ${myReels.length} / 3`
                  : `Videos: ${myReels.length} / 3`}
              </span>
              <form
                onSubmit={handleMyReelsSearchSubmit}
                className="relative flex-1 max-w-[240px] min-w-0"
              >
                <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-2.5 w-3.5 h-3.5 text-zinc-400" />
                <input
                  type="text"
                  enterKeyHint="go"
                  value={myReelsQuery}
                  onChange={(e) => setMyReelsQuery(e.target.value)}
                  placeholder={lang === 'ar' ? '#106 أو العنوان...' : '#106 or title...'}
                  aria-label={lang === 'ar' ? 'بحث في فيديوهاتي' : 'Search my videos'}
                  className="w-full h-8 rounded-full bg-white/[0.05] border border-white/10 ps-8 pe-7 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 focus:bg-white/[0.08] transition-colors"
                />
                {myReelsQuery && (
                  <button
                    type="button"
                    onClick={() => setMyReelsQuery('')}
                    aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                    title={lang === 'ar' ? 'مسح' : 'Clear'}
                    className="absolute top-1/2 -translate-y-1/2 end-1.5 w-5 h-5 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </form>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {myReels.length === 0 ? (
                <p className="col-span-full text-center text-sm text-zinc-400 py-12">
                  {t.allCaughtUp}
                </p>
              ) : filteredMyReels.length === 0 ? (
                <div className="col-span-full flex flex-col items-center justify-center gap-2.5 py-10 px-4 text-center rounded-2xl bg-zinc-900/40 border border-white/10">
                  <p className="text-sm text-zinc-300 font-medium">
                    {lang === 'ar' ? 'لا يوجد فيديو مطابق' : 'No matching video'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setMyReelsQuery('')}
                    className="px-3.5 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-xs font-medium text-white transition-colors"
                  >
                    {lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                  </button>
                </div>
              ) : (
                filteredMyReels.map((r) => {
                  const clicksCount = Math.max(0, Number(r.clicks ?? 0) || 0);
                  const clickLimit = getReelClickLimit(r);
                  const limitReached = hasReachedClickLimit(r);
                  const pending = isReelPending(r);
                  const rejected = isReelRejected(r);
                  const paused = isReelPaused(r);
                  const formattedCode = formatDealCode(r.dealCode);
                  const menuOpen = openMenuId === r.id;
                  const unresolvedNotif = unresolvedNotifByReelId[r.id];
                  return (
                    <div
                      key={r.id}
                      className={`relative flex flex-col gap-1.5 ${menuOpen ? 'z-30' : 'z-0'}`}
                    >
                      {unresolvedNotif && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditReel(r);
                          }}
                          title={unresolvedNotif.message}
                          className="w-full px-2 py-1 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-[10px] font-semibold text-amber-200 flex items-center gap-1.5 text-start transition-colors"
                        >
                          <AlertCircle className="w-3 h-3 text-amber-300 shrink-0" />
                          <span className="truncate flex-1">
                            {getNotificationShortLabel(unresolvedNotif, lang)}
                          </span>
                        </button>
                      )}
                      <div className="relative aspect-[3/4] w-full">
                        {/* Clickable poster & overlays layer (locked to uniform 3:4 frame) */}
                        <button
                          type="button"
                          onClick={() => onOpenReelInFeed(r.id)}
                          className="group absolute inset-0 w-full h-full rounded-2xl overflow-hidden bg-zinc-900 border border-white/10 hover:border-white/25 transition-colors text-start"
                        >
                          <ReelCoverImage
                            reel={r}
                            alt={r.productTitle || r.caption || 'Video'}
                            className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                            fallbackClassName="absolute inset-0 bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center pb-8"
                            onHasCoverChange={(hasCover) => {
                              setResolvedCoverMap((prev) =>
                                prev[r.id] === hasCover ? prev : { ...prev, [r.id]: hasCover }
                              );
                            }}
                          />
                          {/* Top readability vignette + strong bottom gradient behind counters */}
                          <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/55 to-transparent" />
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/95 via-black/60 to-transparent" />

                          {/* Bottom stats overlay: Views & Clicks */}
                          <div className="absolute inset-x-2.5 bottom-2.5 z-10 flex flex-col gap-1 text-start">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white drop-shadow font-mono tabular-nums leading-tight">
                              <Eye className="w-3.5 h-3.5 text-white/90 shrink-0" />
                              <span className="truncate">
                                {formatCompactNumber(r.viewsCount)} {t.views}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-100 drop-shadow font-mono tabular-nums leading-tight">
                              <MousePointerClick className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                              <span className="truncate">
                                {clicksCount} / {clickLimit}{' '}
                                {lang === 'ar' ? 'نقرة' : 'clicks'}
                              </span>
                            </span>
                          </div>
                        </button>

                        {!(resolvedCoverMap[r.id] ?? Boolean(getReelCoverUrl(r))) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEditReel(r);
                            }}
                            className="absolute top-[56%] left-1/2 -translate-x-1/2 z-10 px-2.5 py-1 rounded-lg bg-white/[0.1] hover:bg-white/[0.18] border border-white/20 text-[10px] font-medium text-zinc-100 whitespace-nowrap transition-colors"
                          >
                            {lang === 'ar' ? 'تغيير الغلاف' : 'Set Cover'}
                          </button>
                        )}

                        {/* Top-left: Deal code badge + compact Active/Paused status */}
                        <div className="pointer-events-none absolute top-2 left-2 right-10 flex flex-wrap items-center gap-1">
                          {formattedCode && (
                            <span
                              dir="ltr"
                              className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-gradient-to-b from-sky-500 to-blue-600 border border-sky-300/90 text-[10px] font-black text-white font-mono tabular-nums leading-none shadow-md shadow-sky-500/40 shrink-0"
                            >
                              {formattedCode}
                            </span>
                          )}
                          {pending ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md border border-amber-400/60 text-[9px] font-bold text-amber-200 leading-none shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                              <span>{lang === 'ar' ? 'قيد المراجعة' : 'Pending'}</span>
                            </span>
                          ) : rejected ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md border border-rose-400/60 text-[9px] font-bold text-rose-200 leading-none shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                              <span>{lang === 'ar' ? 'مرفوض' : 'Rejected'}</span>
                            </span>
                          ) : paused ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur-md border border-amber-400/50 text-[9px] font-bold text-amber-200 leading-none shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                              <span>{lang === 'ar' ? 'متوقف' : 'Paused'}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur-md border border-emerald-400/50 text-[9px] font-bold text-emerald-200 leading-none shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                              <span>{lang === 'ar' ? 'نشط' : 'Active'}</span>
                            </span>
                          )}
                        </div>

                        {/* Top-right: Three-dot action menu (⋮) */}
                        <div
                          data-reel-menu-root
                          className="absolute top-2 right-2 z-20"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            aria-label={lang === 'ar' ? 'خيارات الفيديو' : 'Video options'}
                            aria-expanded={menuOpen}
                            onClick={() => {
                              setConfirmDeleteId(null);
                              setOpenMenuId((prev) => (prev === r.id ? null : r.id));
                            }}
                            className={`w-7 h-7 rounded-full backdrop-blur-md border flex items-center justify-center transition-colors ${
                              menuOpen
                                ? 'bg-zinc-900/95 border-white/35 text-white'
                                : 'bg-black/55 hover:bg-black/75 border-white/20 text-white'
                            }`}
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {menuOpen && (
                            <div
                              role="menu"
                              className="absolute top-8 right-0 w-[148px] sm:w-44 max-w-[calc(100vw-2rem)] rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-1"
                            >
                              {/* Edit */}
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setConfirmDeleteId(null);
                                  onEditReel(r);
                                }}
                                className="w-full h-8 px-2.5 rounded-xl hover:bg-white/[0.08] text-xs font-medium text-zinc-100 flex items-center gap-2 transition-colors"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
                                <span className="truncate">{t.editReel}</span>
                              </button>

                              {/* Change Cover (always accessible to override auto-generated cover) */}
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setConfirmDeleteId(null);
                                  onEditReel(r);
                                }}
                                className="w-full h-8 px-2.5 rounded-xl hover:bg-emerald-500/15 text-xs font-medium text-emerald-200 flex items-center gap-2 transition-colors"
                              >
                                <Film className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                                <span className="truncate">
                                  {lang === 'ar' ? 'تغيير الغلاف' : 'Change Cover'}
                                </span>
                              </button>

                              {/* Pause / Resume (hidden for pending/rejected so authors cannot self-approve) */}
                              {!pending && !rejected && (
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setConfirmDeleteId(null);
                                    onToggleReelStatus(r);
                                  }}
                                  className={`w-full h-8 px-2.5 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors ${
                                    paused
                                      ? 'hover:bg-emerald-500/15 text-emerald-300'
                                      : 'hover:bg-amber-500/15 text-amber-300'
                                  }`}
                                >
                                  {paused ? (
                                    <>
                                      <Play className="w-3.5 h-3.5 shrink-0" />
                                      <span className="truncate">
                                        {lang === 'ar' ? 'تشغيل' : 'Resume'}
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
                              )}

                              {/* Edit Code: numeric input + Save */}
                              {onUpdateDealCode && (
                                <div className="px-2 py-1.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-1.5">
                                  <span className="block text-[10px] font-medium text-zinc-400">
                                    {lang === 'ar' ? 'تعديل الكود' : 'Edit Code'}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      dir="ltr"
                                      value={
                                        dealCodeDrafts[r.id] ?? normalizeDealCode(r.dealCode)
                                      }
                                      onChange={(e) =>
                                        setDealCodeDrafts((prev) => ({
                                          ...prev,
                                          [r.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="101"
                                      className="flex-1 min-w-0 h-7 bg-black/40 border border-white/15 rounded-lg px-2 text-[11px] text-sky-200 font-mono tabular-nums focus:outline-none focus:border-sky-400/60"
                                    />
                                    <button
                                      type="button"
                                      disabled={savingCodeId === r.id}
                                      onClick={async () => {
                                        const raw =
                                          dealCodeDrafts[r.id] ??
                                          normalizeDealCode(r.dealCode);
                                        setSavingCodeId(r.id);
                                        try {
                                          const ok = await onUpdateDealCode(r, raw);
                                          if (ok) {
                                            setDealCodeDrafts((prev) => ({
                                              ...prev,
                                              [r.id]: normalizeDealCode(raw),
                                            }));
                                            setOpenMenuId(null);
                                          }
                                        } finally {
                                          setSavingCodeId(null);
                                        }
                                      }}
                                      className="h-7 px-2 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/40 text-[10px] font-semibold text-sky-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                                    >
                                      {lang === 'ar' ? 'حفظ' : 'Save'}
                                    </button>
                                  </div>
                                </div>
                              )}

                              <div className="h-px bg-white/10 my-1" />

                              {/* Delete / Inline Confirm */}
                              {confirmDeleteId === r.id ? (
                                <div className="grid grid-cols-2 gap-1">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await handleDeleteReel(r);
                                      setOpenMenuId(null);
                                    }}
                                    className="h-7 px-1.5 rounded-lg bg-gradient-to-b from-rose-500 to-rose-600 text-[10px] font-semibold text-white inline-flex items-center justify-center gap-1"
                                  >
                                    <Check className="w-3 h-3 shrink-0" />
                                    <span>{lang === 'ar' ? 'تأكيد' : 'Confirm'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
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
                                  onClick={() => setConfirmDeleteId(r.id)}
                                  className="w-full h-8 px-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                  <span className="truncate">{t.deleteReel}</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {limitReached && (
                        <button
                          type="button"
                          onClick={() => onContactAdminActivation?.(r)}
                          className="w-full h-8 inline-flex items-center justify-center gap-1 px-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[10px] font-semibold transition-colors"
                        >
                          <MessageSquare className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {lang === 'ar' ? 'تواصل للتفعيل' : 'Activate'}
                          </span>
                        </button>
                      )}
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
                  <ReelCoverImage
                    reel={r}
                    alt={r.productTitle || r.caption || 'Video'}
                    className="w-full h-full object-cover object-center"
                    fallbackClassName="w-full h-full bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-400"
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
              <div className="bg-zinc-900/70 backdrop-blur-sm border border-white/10 rounded-2xl p-4 space-y-2 flex flex-col justify-center">
                <p className="text-xs text-zinc-300 leading-relaxed">{t.rateInfo}</p>
                <button
                  type="button"
                  onClick={() => onOpenLegal('earning_terms')}
                  className="self-start inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 underline underline-offset-4 decoration-emerald-400/50 transition-colors"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? 'شروط الربح والسياسات (الرصيد تقديري وخاضع للتحقق)'
                      : 'Earning Terms & Policies (estimates subject to review)'}
                  </span>
                </button>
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
            <button type="button" onClick={() => onOpenLegal('earning_terms')} className="hover:text-zinc-300">
              {lang === 'ar' ? 'شروط الربح' : 'Earning Terms'}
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
                <UserAvatar
                  src={editPhoto}
                  name={editName || user.displayName}
                  username={editUsername || user.username}
                  className="w-16 h-16"
                  textClassName="text-xl"
                  iconClassName="w-7 h-7"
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
      {/* User Notifications Modal */}
      <NotificationsModal
        open={notificationsOpen}
        lang={lang}
        notifications={userNotifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkRead={handleMarkNotificationRead}
        onMarkAllRead={handleMarkAllNotificationsRead}
        onOpenReel={onOpenReelInFeed}
        onEditReelById={handleEditReelById}
      />
    </div>
  );
}
