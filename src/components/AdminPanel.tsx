import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ShieldCheck,
  Handshake,
  Film,
  Newspaper,
  Users,
  Trash2,
  Eye,
  EyeOff,
  MousePointerClick,
  BadgeCheck,
  Ban,
  Search,
  User as UserIcon,
  ExternalLink,
  RotateCcw,
  Save,
  Power,
  Play,
  Crown,
  Lock,
  UserPlus,
  UserMinus,
  Clock,
  CheckCircle2,
  Copy,
  Bell,
  BellRing,
  Send,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  EscrowChat,
  EscrowStatus,
  Language,
  ReelPost,
  SeoGuide,
  UserNotification,
  UserProfile,
} from '../types';
import {
  NOTIFICATION_TEMPLATES,
  buildNotificationActionUrl,
  createUserNotification,
  formatNotificationTime,
  mergeNotifications,
  normalizeNotificationDoc,
  readLocalNotifications,
} from '../services/notificationService';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatCompactNumber } from '../lib/i18n';
import { sanitizeExternalUrl } from '../lib/linkVerifier';
import {
  listStoredUsers,
  normalizeUsername,
  updateStoredUserAdminFields,
} from '../services/authService';
import {
  getReelClickLimit,
  getReelClicks,
  isBannerActive,
  isReelRejected,
  reelNeedsReview,
} from '../lib/reelStatus';
import {
  formatDealCode,
  isDealCodeTaken,
  normalizeDealCode,
  parseDealSearchQuery,
} from '../lib/dealCode';
import { buildYouTubeIframeSrc, getReelCoverUrl, getReelMediaInfo } from '../lib/videoUrl';
import { ReelCoverImage } from './ReelCoverImage';
import { formatPriceDisplay } from '../lib/price';
import {
  OWNER_UID,
  OWNER_USERNAME,
  canBanTarget,
  canManageAdminRole,
  hasAdminAccess,
  isOwnerUser,
  isSecondaryAdmin,
  normalizeUserRole,
} from '../lib/roles';
import { EscrowChatModal, getEscrowStatusMeta } from './EscrowChatModal';

type AdminPanelTab = 'pending' | 'escrow' | 'reels' | 'seo' | 'users';

interface AdminPanelProps {
  open: boolean;
  lang: Language;
  user: UserProfile;
  reels: ReelPost[];
  guides: SeoGuide[];
  onClose: () => void;
  onUpdateReel: (reelId: string, updates: Partial<ReelPost>) => void;
  onDeleteReel: (reelId: string) => void;
  onDeleteGuide: (guideId: string) => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

export function AdminPanel({
  open,
  lang,
  user,
  reels,
  guides,
  onClose,
  onUpdateReel,
  onDeleteReel,
  onDeleteGuide,
  onToast,
}: AdminPanelProps) {
  const [tab, setTab] = useState<AdminPanelTab>('escrow');
  const [escrowChats, setEscrowChats] = useState<EscrowChat[]>([]);
  const [escrowFilter, setEscrowFilter] = useState<'all' | EscrowStatus>('all');
  const [selectedEscrow, setSelectedEscrow] = useState<EscrowChat | null>(null);

  const [remoteUsers, setRemoteUsers] = useState<UserProfile[]>([]);
  const [localUsers, setLocalUsers] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [limitDrafts, setLimitDrafts] = useState<Record<string, string>>({});
  const [dealCodeDrafts, setDealCodeDrafts] = useState<Record<string, string>>({});
  const [busyReelId, setBusyReelId] = useState<string | null>(null);
  const [reelSearch, setReelSearch] = useState('');
  const [previewReelId, setPreviewReelId] = useState<string | null>(null);

  const [confirmDeleteReelId, setConfirmDeleteReelId] = useState<string | null>(null);
  const [confirmDeleteGuideId, setConfirmDeleteGuideId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [remoteNotifications, setRemoteNotifications] = useState<UserNotification[]>([]);
  const [localNotifications, setLocalNotifications] = useState<UserNotification[]>([]);
  const [notifyReel, setNotifyReel] = useState<ReelPost | null>(null);
  const [notifyTemplateKey, setNotifyTemplateKey] = useState<string>('missing_video_link');
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');
  const [sendingNotify, setSendingNotify] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLocalUsers(listStoredUsers());
    setLocalNotifications(readLocalNotifications());

    const unsubEscrow = onSnapshot(
      query(collection(db, 'escrowChats'), orderBy('updatedAt', 'desc'), limit(100)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<EscrowChat, 'id'>),
          }))
          .sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
        setEscrowChats(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'escrowChats')
    );

    const unsubUsers = onSnapshot(
      query(collection(db, 'users'), limit(150)),
      (snap) => {
        setRemoteUsers(
          snap.docs.map((d) => {
            const data = d.data() as Partial<UserProfile>;
            return normalizeUserRole({
              uid: data.uid || d.id,
              email: data.email || '',
              displayName: data.displayName || data.username || (lang === 'ar' ? 'مستخدم' : 'User'),
              username: data.username || d.id,
              photoURL: data.photoURL || '',
              bio: data.bio || '',
              role: data.role || 'user',
              isSuperAdmin: Boolean(data.isSuperAdmin),
              isVerified: Boolean(data.isVerified),
              isBanned: Boolean(data.isBanned),
              followersCount: data.followersCount || 0,
              followingIds: data.followingIds || [],
              savedReelIds: data.savedReelIds || [],
              extraClickCredits: data.extraClickCredits || 0,
              totalWithdrawnUsd: data.totalWithdrawnUsd || 0,
              createdAt: data.createdAt || 0,
              lastLoginAt: data.lastLoginAt,
              updatedAt: data.updatedAt,
            });
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'users')
    );

    const unsubNotifications = onSnapshot(
      query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(200)),
      (snap) => {
        setRemoteNotifications(
          snap.docs.map((d) =>
            normalizeNotificationDoc(d.id, d.data() as Record<string, unknown>)
          )
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    return () => {
      unsubEscrow();
      unsubUsers();
      unsubNotifications();
    };
  }, [open, lang]);

  // Close notify/preview modal first, then AdminPanel on Escape
  useEffect(() => {
    if (!open || selectedEscrow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (notifyReel) {
          setNotifyReel(null);
        } else if (previewReelId) {
          setPreviewReelId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, selectedEscrow, notifyReel, previewReelId, onClose]);

  const allNotifications = useMemo(
    () => mergeNotifications(remoteNotifications, localNotifications),
    [remoteNotifications, localNotifications]
  );

  const notifiedByReelId = useMemo(() => {
    const map: Record<string, { count: number; lastAt: number }> = {};
    for (const n of allNotifications) {
      if (!n.reelId) continue;
      const prev = map[n.reelId];
      if (!prev) {
        map[n.reelId] = { count: 1, lastAt: n.createdAt || 0 };
      } else {
        map[n.reelId] = {
          count: prev.count + 1,
          lastAt: Math.max(prev.lastAt, n.createdAt || 0),
        };
      }
    }
    return map;
  }, [allNotifications]);

  const openNotifyModal = (reel: ReelPost) => {
    const first = NOTIFICATION_TEMPLATES[0];
    setNotifyReel(reel);
    setNotifyTemplateKey(first.key);
    setNotifyTitle(lang === 'ar' ? first.titleAr : first.titleEn);
    setNotifyMessage(lang === 'ar' ? first.bodyAr : first.bodyEn);
  };

  const handleSelectNotifyTemplate = (key: string) => {
    setNotifyTemplateKey(key);
    if (key === 'custom') {
      setNotifyTitle(lang === 'ar' ? 'تنبيه من الإدارة' : 'Admin Notice');
      setNotifyMessage('');
      return;
    }
    const tpl = NOTIFICATION_TEMPLATES.find((t) => t.key === key);
    if (!tpl) return;
    setNotifyTitle(lang === 'ar' ? tpl.titleAr : tpl.titleEn);
    setNotifyMessage(lang === 'ar' ? tpl.bodyAr : tpl.bodyEn);
  };

  const handleSendNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifyReel || !user) return;
    const cleanMsg = notifyMessage.trim();
    const cleanTitle =
      notifyTitle.trim() || (lang === 'ar' ? 'تنبيه من الإدارة' : 'Admin Notice');
    if (!cleanMsg) {
      onToast(
        lang === 'ar' ? 'يرجى كتابة رسالة الإشعار أولاً' : 'Please enter a notification message',
        'error'
      );
      return;
    }
    setSendingNotify(true);
    try {
      const codeText = formatDealCode(notifyReel.dealCode) || '';
      const created = await createUserNotification({
        recipientUid: notifyReel.authorId || '',
        recipientHandle: notifyReel.authorUsername || '',
        reelId: notifyReel.id,
        type: notifyTemplateKey,
        title: cleanTitle,
        message: cleanMsg,
        actionUrl: buildNotificationActionUrl(notifyReel.id, codeText),
        dealCode: codeText,
        reelTitle: notifyReel.productTitle || notifyReel.caption || '',
        sentById: user.uid,
        sentByName: user.displayName || user.username || 'Admin',
      });
      setLocalNotifications((prev) => [created, ...prev.filter((x) => x.id !== created.id)]);
      if (!created.isLocal) {
        setRemoteNotifications((prev) => [created, ...prev.filter((x) => x.id !== created.id)]);
      }
      setNotifyReel(null);
      onToast(
        lang === 'ar'
          ? `تم إرسال الإشعار إلى @${notifyReel.authorUsername}`
          : `Notification sent to @${notifyReel.authorUsername}`,
        'success'
      );
    } finally {
      setSendingNotify(false);
    }
  };

  const { mergedUsers, orphanKeys, reelCountByUser } = useMemo(() => {
    const map = new Map<string, UserProfile>();
    const knownUsernames = new Set<string>();
    const orphans = new Set<string>();
    const counts = new Map<string, number>();

    for (const u of localUsers) {
      const normalized = normalizeUserRole(u);
      map.set(normalized.uid, normalized);
      const un = normalizeUsername(normalized.username || '');
      if (un) knownUsernames.add(un);
    }
    for (const u of remoteUsers) {
      const existing = map.get(u.uid);
      const normalized = normalizeUserRole(existing ? { ...existing, ...u } : u);
      map.set(normalized.uid, normalized);
      const un = normalizeUsername(normalized.username || '');
      if (un) knownUsernames.add(un);
    }

    // Count posts & surface orphaned public author profiles (e.g. @modi created on another device)
    for (const r of reels) {
      if (r.isShowcase) continue;
      const authorNorm = normalizeUsername(r.authorUsername || '');
      if (r.authorId) {
        counts.set(r.authorId, (counts.get(r.authorId) || 0) + 1);
      }
      if (authorNorm) {
        counts.set(`@${authorNorm}`, (counts.get(`@${authorNorm}`) || 0) + 1);
      }
      if (!authorNorm || authorNorm === OWNER_USERNAME) continue;
      const hasUserDoc = (r.authorId && map.has(r.authorId)) || knownUsernames.has(authorNorm);
      if (!hasUserDoc) {
        const orphanUid = r.authorId || `orphan_${authorNorm}`;
        orphans.add(orphanUid);
        knownUsernames.add(authorNorm);
        map.set(orphanUid, {
          uid: orphanUid,
          email: '',
          displayName: r.authorName || `@${authorNorm}`,
          username: authorNorm,
          photoURL: r.authorAvatar || '',
          bio: '',
          role: 'user',
          followersCount: 0,
          followingIds: [],
          savedReelIds: [],
          extraClickCredits: 0,
          totalWithdrawnUsd: 0,
          createdAt: r.createdAt || 0,
          lastLoginAt: r.createdAt || 0,
        });
      }
    }

    const q = normalizeUsername(userSearch) || userSearch.trim().toLowerCase();
    const list = Array.from(map.values())
      .filter((u) => {
        if (!q) return true;
        const rawQ = userSearch.trim().toLowerCase();
        return (
          u.displayName?.toLowerCase().includes(rawQ) ||
          normalizeUsername(u.username || '').includes(q) ||
          u.email?.toLowerCase().includes(rawQ)
        );
      })
      .sort((a, b) => (b.lastLoginAt || b.createdAt || 0) - (a.lastLoginAt || a.createdAt || 0));

    return { mergedUsers: list, orphanKeys: orphans, reelCountByUser: counts };
  }, [localUsers, remoteUsers, reels, userSearch]);

  const filteredEscrows = useMemo(
    () =>
      escrowFilter === 'all'
        ? escrowChats
        : escrowChats.filter((c) => (c.status || 'open') === escrowFilter),
    [escrowChats, escrowFilter]
  );

  const userEmailByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of localUsers) if (u.email) map.set(u.uid, u.email.toLowerCase());
    for (const u of remoteUsers) if (u.email) map.set(u.uid, u.email.toLowerCase());
    return map;
  }, [localUsers, remoteUsers]);

  const pendingReels = useMemo(
    () =>
      reels
        .filter((r) => reelNeedsReview(r))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [reels]
  );

  const publishedReels = useMemo(
    () =>
      reels
        .filter((r) => !isReelRejected(r))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)),
    [reels]
  );

  const filteredReels = useMemo(() => {
    const q = reelSearch.trim().toLowerCase();
    if (!q) return publishedReels;
    const parsedCode = parseDealSearchQuery(reelSearch);
    return publishedReels.filter((r) => {
      const cleanCode = normalizeDealCode(r.dealCode);
      if (parsedCode && cleanCode && (cleanCode === parsedCode || cleanCode.includes(parsedCode))) {
        return true;
      }
      const docEmail =
        typeof (r as { authorEmail?: string }).authorEmail === 'string'
          ? (r as { authorEmail?: string }).authorEmail!.toLowerCase()
          : '';
      const mappedEmail = userEmailByUid.get(r.authorId) || '';
      return (
        r.id.toLowerCase().includes(q) ||
        (cleanCode && `#${cleanCode}`.includes(q)) ||
        (cleanCode && `deal-${cleanCode}`.includes(q)) ||
        (r.productTitle || '').toLowerCase().includes(q) ||
        (r.caption || '').toLowerCase().includes(q) ||
        (r.productUrl || '').toLowerCase().includes(q) ||
        (r.videoUrl || '').toLowerCase().includes(q) ||
        (r.authorUsername || '').toLowerCase().includes(q) ||
        (r.authorName || '').toLowerCase().includes(q) ||
        docEmail.includes(q) ||
        mappedEmail.includes(q)
      );
    });
  }, [publishedReels, reelSearch, userEmailByUid]);

  const previewReel = useMemo(
    () => (previewReelId ? reels.find((r) => r.id === previewReelId) || null : null),
    [previewReelId, reels]
  );

  const publishedGuides = useMemo(
    () =>
      [...guides].sort(
        (a, b) => (b.createdAt || b.publishedAt || 0) - (a.createdAt || a.publishedAt || 0)
      ),
    [guides]
  );

  if (!open) return null;

  const handleSaveDealCode = async (reel: ReelPost) => {
    const raw = dealCodeDrafts[reel.id] ?? normalizeDealCode(reel.dealCode);
    const clean = normalizeDealCode(raw);
    if (!clean) {
      onToast(
        lang === 'ar'
          ? 'أدخل رقماً صحيحاً لكود العرض (مثال: 101)'
          : 'Enter a valid numeric deal code (e.g. 101)',
        'error'
      );
      return;
    }
    if (isDealCodeTaken(clean, reels, reel.id)) {
      onToast(
        lang === 'ar'
          ? `الكود #${clean} مستخدم بالفعل في عرض آخر`
          : `Code #${clean} is already used by another deal`,
        'error'
      );
      return;
    }
    setBusyReelId(reel.id);
    try {
      onUpdateReel(reel.id, { dealCode: clean });
      if (!reel.isShowcase && !reel.isLocal) {
        await updateDoc(doc(db, 'reels', reel.id), { dealCode: clean }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`)
        );
      }
      setDealCodeDrafts((prev) => ({ ...prev, [reel.id]: clean }));
      onToast(
        lang === 'ar'
          ? `تم تحديث رقم العرض إلى #${clean}`
          : `Deal code updated to #${clean}`
      );
    } finally {
      setBusyReelId(null);
    }
  };

  const handleSaveClickLimit = async (reel: ReelPost) => {
    const raw = limitDrafts[reel.id] ?? String(getReelClickLimit(reel));
    const parsed = Math.max(0, Math.floor(Number(raw)));
    if (!Number.isFinite(parsed)) {
      onToast(lang === 'ar' ? 'أدخل رقماً صحيحاً للحد' : 'Enter a valid click limit', 'error');
      return;
    }
    const clicks = getReelClicks(reel);
    const shouldActivate = clicks < parsed;
    const updates: Partial<ReelPost> = {
      clickLimit: parsed,
      bannerActive: shouldActivate,
      isBannerActive: shouldActivate,
    };
    setBusyReelId(reel.id);
    try {
      onUpdateReel(reel.id, updates);
      if (!reel.isShowcase && !reel.isLocal) {
        await updateDoc(doc(db, 'reels', reel.id), updates).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`)
        );
      }
      onToast(
        lang === 'ar'
          ? `تم تحديث الحد إلى ${parsed} نقرة`
          : `Click limit updated to ${parsed}`
      );
    } finally {
      setBusyReelId(null);
    }
  };

  const handleToggleBannerActive = async (reel: ReelPost) => {
    const nextActive = !isBannerActive(reel);
    const clicks = getReelClicks(reel);
    const currentLimit = getReelClickLimit(reel);
    // If reactivating a reel that already reached its limit, auto-bump limit by +10 so it immediately works
    const nextLimit = nextActive && clicks >= currentLimit ? clicks + 10 : currentLimit;
    const updates: Partial<ReelPost> = {
      bannerActive: nextActive,
      isBannerActive: nextActive,
      clickLimit: nextLimit,
    };
    setBusyReelId(reel.id);
    try {
      onUpdateReel(reel.id, updates);
      setLimitDrafts((prev) => ({ ...prev, [reel.id]: String(nextLimit) }));
      if (!reel.isShowcase && !reel.isLocal) {
        await updateDoc(doc(db, 'reels', reel.id), updates).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`)
        );
      }
      onToast(
        nextActive
          ? lang === 'ar'
            ? `تم تفعيل البانر (الحد: ${nextLimit})`
            : `Banner enabled (limit: ${nextLimit})`
          : lang === 'ar'
          ? 'تم إيقاف البانر مؤقتاً'
          : 'Banner paused',
        'info'
      );
    } finally {
      setBusyReelId(null);
    }
  };

  const handleResetReelClicks = async (reel: ReelPost) => {
    const currentLimit = Math.max(10, getReelClickLimit(reel));
    const updates: Partial<ReelPost> = {
      clicks: 0,
      clicksUsed: 0,
      clickLimit: currentLimit,
      bannerActive: true,
      isBannerActive: true,
    };
    setBusyReelId(reel.id);
    try {
      onUpdateReel(reel.id, updates);
      setLimitDrafts((prev) => ({ ...prev, [reel.id]: String(currentLimit) }));
      if (!reel.isShowcase && !reel.isLocal) {
        await updateDoc(doc(db, 'reels', reel.id), updates).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`)
        );
      }
      onToast(
        lang === 'ar' ? 'تم تصفير العداد وإعادة تفعيل البانر' : 'Clicks reset & banner enabled'
      );
    } finally {
      setBusyReelId(null);
    }
  };

  const handleApprovePendingReel = async (reel: ReelPost) => {
    const updates: Partial<ReelPost> = {
      status: 'active',
      moderationStatus: 'approved',
      reviewFlag: 'approved',
      needsReview: false,
      isHidden: false,
      isPaused: false,
      isBannerActive: true,
      bannerActive: true,
    };
    setBusyReelId(reel.id);
    try {
      onUpdateReel(reel.id, updates);
      if (!reel.isShowcase && !reel.isLocal) {
        await updateDoc(doc(db, 'reels', reel.id), updates).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`)
        );
      }
      onToast(
        lang === 'ar'
          ? 'تم اعتماد العرض وإزالة علامة المراجعة'
          : 'Approved and review flag cleared',
        'success'
      );
    } finally {
      setBusyReelId(null);
    }
  };

  const handleRejectPendingReel = async (reel: ReelPost) => {
    const updates: Partial<ReelPost> = {
      status: 'paused',
      isHidden: true,
      isPaused: true,
      isBannerActive: false,
      bannerActive: false,
    };
    setBusyReelId(reel.id);
    try {
      onUpdateReel(reel.id, updates);
      if (!reel.isShowcase && !reel.isLocal) {
        await updateDoc(doc(db, 'reels', reel.id), updates).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`)
        );
      }
      onToast(
        lang === 'ar' ? 'تم إخفاء العرض عن الخلاصة العامة' : 'Offer hidden from public feed',
        'info'
      );
    } finally {
      setBusyReelId(null);
    }
  };

  const handleCopyFullUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      onToast(lang === 'ar' ? 'تم نسخ الرابط' : 'Link copied', 'info');
    } catch {
      onToast(lang === 'ar' ? 'تعذر نسخ الرابط' : 'Failed to copy link', 'error');
    }
  };

  const isActorOwner = isOwnerUser(user);

  const isOwnerAuthoredItem = (authorId?: string, authorUsername?: string) =>
    authorId === OWNER_UID || (authorUsername || '').trim().toLowerCase() === OWNER_USERNAME;

  const handleDeleteReelConfirm = async (reel: ReelPost) => {
    if (!isActorOwner && isOwnerAuthoredItem(reel.authorId, reel.authorUsername)) {
      setConfirmDeleteReelId(null);
      onToast(
        lang === 'ar' ? 'لا يمكن حذف منشورات المالك الأساسي' : 'Cannot delete Owner content',
        'error'
      );
      return;
    }
    setDeletingId(reel.id);
    try {
      if (!reel.isShowcase && !reel.isLocal) {
        await deleteDoc(doc(db, 'reels', reel.id)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `reels/${reel.id}`)
        );
      }
      onDeleteReel(reel.id);
      setConfirmDeleteReelId(null);
      onToast(lang === 'ar' ? 'تم حذف الريل نهائياً' : 'Reel deleted');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteGuideConfirm = async (guide: SeoGuide) => {
    if (!isActorOwner && isOwnerAuthoredItem(guide.authorId, guide.authorName)) {
      setConfirmDeleteGuideId(null);
      onToast(
        lang === 'ar' ? 'لا يمكن حذف شروحات المالك الأساسي' : 'Cannot delete Owner guides',
        'error'
      );
      return;
    }
    setDeletingId(guide.id);
    try {
      if (!guide.isShowcase) {
        await deleteDoc(doc(db, 'seoGuides', guide.id)).catch((err) =>
          handleFirestoreError(err, OperationType.DELETE, `seoGuides/${guide.id}`)
        );
      }
      onDeleteGuide(guide.id);
      setConfirmDeleteGuideId(null);
      onToast(lang === 'ar' ? 'تم حذف الشرح نهائياً' : 'Guide deleted');
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleAdminRole = async (target: UserProfile) => {
    if (!canManageAdminRole(user, target)) {
      onToast(
        lang === 'ar'
          ? 'فقط المالك الأساسي يمكنه تعديل صلاحيات الأدمن'
          : 'Only the Owner can manage admin roles',
        'error'
      );
      return;
    }
    const nextRole: UserProfile['role'] = target.role === 'admin' ? 'user' : 'admin';
    setBusyUserId(target.uid);
    try {
      updateStoredUserAdminFields(target.uid, { role: nextRole, isSuperAdmin: false });
      setLocalUsers(listStoredUsers());
      setRemoteUsers((prev) =>
        prev.map((u) =>
          u.uid === target.uid ? { ...u, role: nextRole, isSuperAdmin: false } : u
        )
      );
      await setDoc(
        doc(db, 'users', target.uid),
        {
          uid: target.uid,
          username: target.username,
          role: nextRole,
          isSuperAdmin: false,
          updatedAt: Date.now(),
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`));
      onToast(
        nextRole === 'admin'
          ? lang === 'ar'
            ? `تمت ترقية @${target.username} إلى أدمن`
            : `Promoted @${target.username} to Admin`
          : lang === 'ar'
          ? `تمت إزالة صلاحية الأدمن عن @${target.username}`
          : `Removed Admin role from @${target.username}`
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleBan = async (target: UserProfile) => {
    if (!canBanTarget(user, target)) {
      onToast(
        isOwnerUser(target)
          ? lang === 'ar'
            ? 'لا يمكن حظر حساب المالك الأساسي'
            : 'Cannot ban the Owner account'
          : lang === 'ar'
          ? 'لا تملك صلاحية حظر هذا الحساب'
          : 'You cannot ban this account',
        'info'
      );
      return;
    }
    const nextBanned = !target.isBanned;
    setBusyUserId(target.uid);
    try {
      updateStoredUserAdminFields(target.uid, { isBanned: nextBanned });
      setLocalUsers(listStoredUsers());
      setRemoteUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, isBanned: nextBanned } : u))
      );
      await setDoc(
        doc(db, 'users', target.uid),
        { uid: target.uid, username: target.username, isBanned: nextBanned, updatedAt: Date.now() },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`));
      onToast(
        nextBanned
          ? lang === 'ar'
            ? `تم حظر @${target.username}`
            : `Banned @${target.username}`
          : lang === 'ar'
          ? `تم فك الحظر عن @${target.username}`
          : `Unbanned @${target.username}`
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleVerify = async (target: UserProfile) => {
    if (isOwnerUser(target) && !isActorOwner) {
      onToast(
        lang === 'ar'
          ? 'لا يمكن تعديل حساب المالك الأساسي'
          : 'Cannot modify the Owner account',
        'info'
      );
      return;
    }
    const nextVerified = isOwnerUser(target) ? true : !target.isVerified;
    setBusyUserId(target.uid);
    try {
      updateStoredUserAdminFields(target.uid, { isVerified: nextVerified });
      setLocalUsers(listStoredUsers());
      setRemoteUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, isVerified: nextVerified } : u))
      );
      await setDoc(
        doc(db, 'users', target.uid),
        {
          uid: target.uid,
          username: target.username,
          isVerified: nextVerified,
          updatedAt: Date.now(),
        },
        { merge: true }
      ).catch((err) => handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`));
      onToast(
        nextVerified
          ? lang === 'ar'
            ? `تم توثيق @${target.username}`
            : `Verified @${target.username}`
          : lang === 'ar'
          ? `تم إلغاء توثيق @${target.username}`
          : `Unverified @${target.username}`
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const tabs: { id: AdminPanelTab; label: string; count: number; icon: typeof Handshake; highlight?: boolean }[] = [
    {
      id: 'pending',
      label: lang === 'ar' ? 'للمراجعة بعد النشر' : 'Post-Publish Review',
      count: pendingReels.length,
      icon: Clock,
      highlight: pendingReels.length > 0,
    },
    {
      id: 'escrow',
      label: lang === 'ar' ? 'الوساطات (Escrow)' : 'Escrow',
      count: escrowChats.length,
      icon: Handshake,
    },
    {
      id: 'reels',
      label: lang === 'ar' ? 'الريلز' : 'Reels',
      count: publishedReels.length,
      icon: Film,
    },
    {
      id: 'seo',
      label: lang === 'ar' ? 'شروحات SEO' : 'SEO Guides',
      count: publishedGuides.length,
      icon: Newspaper,
    },
    {
      id: 'users',
      label: lang === 'ar' ? 'المستخدمون' : 'Users',
      count: mergedUsers.length,
      icon: Users,
    },
  ];

  const escrowStatusFilters: ('all' | EscrowStatus)[] = [
    'all',
    'open',
    'in_review',
    'completed',
    'disputed',
  ];

  return (
    <div className="fixed inset-0 z-[100] bg-[#09090b] flex flex-col animate-fade-in">
      {/* Header */}
      <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 h-16 border-b border-white/10 bg-[#09090b]/90 backdrop-blur-md pt-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                {lang === 'ar' ? 'لوحة تحكم الأدمن' : 'Admin Panel'}
              </h2>
              <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300 shrink-0">
                Admin
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 truncate font-mono">@{user.username}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
          className="h-10 w-10 flex items-center justify-center rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 transition-colors shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Tabs */}
      <nav className="shrink-0 flex items-center gap-2 px-4 sm:px-6 py-3 border-b border-white/10 overflow-x-auto no-scrollbar bg-[#09090b]/80 backdrop-blur-md">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setConfirmDeleteReelId(null);
                setConfirmDeleteGuideId(null);
              }}
              className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-all border ${
                active
                  ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white border-rose-400/30 shadow-md shadow-rose-500/20'
                  : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-zinc-300'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums leading-none ${
                  active
                    ? 'bg-black/25 text-white'
                    : item.highlight
                    ? 'bg-amber-500/25 text-amber-200 border border-amber-400/40'
                    : 'bg-white/[0.08] text-zinc-300'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Body */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-4">
          {/* Quick stats row */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <button
              type="button"
              onClick={() => setTab('pending')}
              className="text-start bg-zinc-900/70 hover:bg-zinc-900 border border-amber-500/25 rounded-2xl p-3.5 transition-colors"
            >
              <p className="text-[11px] text-amber-300/90">
                {lang === 'ar' ? 'للمراجعة بعد النشر' : 'Post-Publish'}
              </p>
              <p className="text-xl font-bold text-amber-400 font-mono tabular-nums mt-0.5">
                {pendingReels.length}
              </p>
            </button>
            <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5">
              <p className="text-[11px] text-zinc-400">
                {lang === 'ar' ? 'الوساطات المفتوحة' : 'Open Escrows'}
              </p>
              <p className="text-xl font-bold text-sky-400 font-mono tabular-nums mt-0.5">
                {escrowChats.filter((c) => (c.status || 'open') === 'open').length}
              </p>
            </div>
            <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5">
              <p className="text-[11px] text-zinc-400">
                {lang === 'ar' ? 'الريلز المنشورة' : 'Published Reels'}
              </p>
              <p className="text-xl font-bold text-white font-mono tabular-nums mt-0.5">
                {publishedReels.length}
              </p>
            </div>
            <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5">
              <p className="text-[11px] text-zinc-400">
                {lang === 'ar' ? 'شروحات SEO' : 'SEO Guides'}
              </p>
              <p className="text-xl font-bold text-white font-mono tabular-nums mt-0.5">
                {publishedGuides.length}
              </p>
            </div>
            <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5">
              <p className="text-[11px] text-zinc-400">
                {lang === 'ar' ? 'المستخدمون' : 'Users'}
              </p>
              <p className="text-xl font-bold text-emerald-400 font-mono tabular-nums mt-0.5">
                {mergedUsers.length}
              </p>
            </div>
          </div>

          {/* Tab 0: Pending Reviews */}
          {tab === 'pending' && (
            <div className="space-y-3">
              {pendingReels.length === 0 ? (
                <div className="bg-zinc-900/50 border border-white/10 rounded-2xl p-10 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
                  <p className="text-sm text-zinc-300 font-medium">
                    {lang === 'ar'
                      ? 'لا توجد منشورات معلّمة للمراجعة بعد النشر حالياً'
                      : 'No posts flagged for post-publish review'}
                  </p>
                </div>
              ) : (
                pendingReels.map((r) => {
                  const codeLabel = formatDealCode(r.dealCode) || '—';
                  const priceText = formatPriceDisplay(r) || '—';
                  const fullUrl = (r.productUrl || '').trim();
                  const safeHref = fullUrl ? sanitizeExternalUrl(fullUrl) : null;
                  const busy = busyReelId === r.id;
                  const confirming = confirmDeleteReelId === r.id;

                  return (
                    <div
                      key={r.id}
                      className="bg-zinc-900/75 border border-amber-500/25 rounded-2xl p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row gap-3.5">
                        {/* Cover image */}
                        <div className="relative w-24 h-32 sm:w-20 sm:h-28 rounded-xl overflow-hidden bg-zinc-950 border border-white/10 shrink-0">
                          <ReelCoverImage
                            reel={r}
                            alt={r.productTitle || r.caption || 'Cover'}
                            className="w-full h-full object-cover"
                            fallbackClassName="w-full h-full flex items-center justify-center text-zinc-500"
                            iconClassName="w-6 h-6"
                          />
                          <span
                            dir="ltr"
                            className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded-md bg-sky-600/95 border border-sky-300/60 text-[10px] font-black text-white font-mono tabular-nums leading-none"
                          >
                            {codeLabel}
                          </span>
                        </div>

                        {/* Meta info */}
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-semibold text-amber-200">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{lang === 'ar' ? 'للمراجعة بعد النشر' : 'Needs Review'}</span>
                            </span>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                r.isHidden || r.isPaused || r.status === 'paused' || r.status === 'pending'
                                  ? 'bg-zinc-800 border-white/15 text-zinc-300'
                                  : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                              }`}
                            >
                              {r.isHidden || r.isPaused || r.status === 'paused' || r.status === 'pending'
                                ? lang === 'ar'
                                  ? 'مخفي'
                                  : 'Hidden'
                                : lang === 'ar'
                                ? 'منشور الآن'
                                : 'Live'}
                            </span>
                            <span
                              dir="ltr"
                              className="inline-flex items-center px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-[11px] font-mono font-bold text-sky-200"
                            >
                              {codeLabel}
                            </span>
                            <span className="text-xs text-zinc-200 font-semibold truncate">
                              {r.authorName || r.authorUsername}
                            </span>
                            <span dir="ltr" className="text-xs text-zinc-400 font-mono truncate">
                              @{r.authorUsername}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                            <div className="inline-flex items-center gap-1.5 text-zinc-300">
                              <span className="text-zinc-500">
                                {lang === 'ar' ? 'السعر:' : 'Price:'}
                              </span>
                              <span className="font-semibold text-emerald-300 font-mono tabular-nums">
                                {priceText}
                              </span>
                            </div>
                            {(r.productTitle || r.productName || r.caption) && (
                              <span className="text-zinc-300 truncate max-w-full">
                                {r.productTitle || r.productName || r.caption}
                              </span>
                            )}
                          </div>

                          {/* Full link */}
                          <div className="rounded-xl bg-black/35 border border-white/10 px-2.5 py-2 flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-[10px] text-zinc-500">
                                {lang === 'ar' ? 'الرابط الكامل:' : 'Full Link:'}
                              </p>
                              {fullUrl ? (
                                safeHref ? (
                                  <a
                                    href={safeHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    dir="ltr"
                                    className="text-xs text-sky-300 hover:text-sky-200 underline break-all font-mono inline-flex items-start gap-1"
                                  >
                                    <span className="break-all">{fullUrl}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                                  </a>
                                ) : (
                                  <p dir="ltr" className="text-xs text-amber-200 break-all font-mono">
                                    {fullUrl}
                                  </p>
                                )
                              ) : (
                                <p className="text-xs text-zinc-500">
                                  {lang === 'ar' ? 'بدون رابط خارجي' : 'No external link'}
                                </p>
                              )}
                            </div>
                            {fullUrl && (
                              <button
                                type="button"
                                onClick={() => handleCopyFullUrl(fullUrl)}
                                aria-label={lang === 'ar' ? 'نسخ الرابط' : 'Copy link'}
                                className="h-7 w-7 shrink-0 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-300 flex items-center justify-center transition-colors"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleApprovePendingReel(r)}
                          className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>{lang === 'ar' ? 'اعتماد (إزالة العلامة)' : 'Approve (Clear Flag)'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleRejectPendingReel(r)}
                          className="min-h-[36px] px-3.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 disabled:opacity-50 text-amber-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                        >
                          <EyeOff className="w-4 h-4 shrink-0" />
                          <span>{lang === 'ar' ? 'إخفاء' : 'Hide'}</span>
                        </button>

                        {confirming ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === r.id}
                              onClick={() => handleDeleteReelConfirm(r)}
                              className="min-h-[36px] px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors"
                            >
                              {lang === 'ar' ? 'تأكيد الحذف' : 'Confirm Delete'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteReelId(null)}
                              className="min-h-[36px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-xs transition-colors"
                            >
                              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteReelId(r.id)}
                            className="min-h-[36px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 disabled:opacity-50 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Trash2 className="w-4 h-4 shrink-0" />
                            <span>{lang === 'ar' ? 'حذف (Delete)' : 'Delete'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 1: Escrow */}
          {tab === 'escrow' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {escrowStatusFilters.map((st) => {
                  const active = escrowFilter === st;
                  const count =
                    st === 'all'
                      ? escrowChats.length
                      : escrowChats.filter((c) => (c.status || 'open') === st).length;
                  const label =
                    st === 'all'
                      ? lang === 'ar'
                        ? 'الكل'
                        : 'All'
                      : getEscrowStatusMeta(st, lang).label;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setEscrowFilter(st)}
                      className={`min-h-[34px] px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'bg-white/[0.04] border-white/10 text-zinc-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      <span>{label}</span>
                      <span className="font-mono tabular-nums text-[11px] opacity-80">{count}</span>
                    </button>
                  );
                })}
              </div>

              {filteredEscrows.length === 0 ? (
                <div className="bg-zinc-900/50 border border-white/10 rounded-2xl p-10 text-center space-y-2">
                  <Handshake className="w-8 h-8 text-zinc-500 mx-auto" />
                  <p className="text-sm text-zinc-400">
                    {lang === 'ar' ? 'لا توجد محادثات وساطة حالياً' : 'No escrow chats found'}
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredEscrows.map((ec) => {
                    const meta = getEscrowStatusMeta(ec.status || 'open', lang);
                    const StatusIcon = meta.icon;
                    return (
                      <button
                        key={ec.id}
                        type="button"
                        onClick={() => setSelectedEscrow(ec)}
                        className="w-full text-start bg-zinc-900/70 hover:bg-zinc-900 border border-white/10 hover:border-emerald-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors"
                      >
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-white truncate max-w-[260px]">
                              {ec.reelTitle || (lang === 'ar' ? 'صفقة وساطة' : 'Escrow Deal')}
                            </span>
                            {ec.type === 'banner_activation' && (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-200 whitespace-nowrap">
                                {lang === 'ar' ? 'تفعيل بانر' : 'Banner Activation'}
                              </span>
                            )}
                            {ec.priceText && (
                              <span className="inline-flex px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[11px] font-bold text-rose-200 whitespace-nowrap">
                                {ec.priceText}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-400">
                            {lang === 'ar' ? 'مشتري:' : 'Buyer:'}{' '}
                            <span className="text-zinc-200">{ec.buyerName}</span>
                            <span className="mx-1.5 text-zinc-600">•</span>
                            {lang === 'ar' ? 'بائع:' : 'Seller:'}{' '}
                            <span className="text-zinc-200">{ec.sellerName}</span>
                          </p>
                          {ec.lastMessage && (
                            <p className="text-xs text-zinc-500 truncate max-w-lg">
                              {ec.lastMessage}
                            </p>
                          )}
                        </div>
                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${meta.className}`}
                          >
                            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                            <span>{meta.label}</span>
                          </span>
                          <span className="text-[11px] text-zinc-500 font-mono tabular-nums">
                            {new Date(ec.updatedAt || ec.createdAt || Date.now()).toLocaleDateString(
                              lang === 'ar' ? 'ar-MA' : 'en-US'
                            )}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Reels */}
          {tab === 'reels' && (
            <div className="space-y-3">
              {/* Instant Review Search Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none" />
                  <input
                    type="text"
                    value={reelSearch}
                    onChange={(e) => setReelSearch(e.target.value)}
                    placeholder={
                      lang === 'ar'
                        ? 'ابحث بعنوان الفيديو، الرابط، @المستخدم، البريد، أو reelId...'
                        : 'Search by title, URL, @username, email, or reelId...'
                    }
                    className="w-full min-h-[42px] bg-zinc-900/70 border border-white/10 rounded-xl ps-10 pe-10 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-400/45 transition-colors"
                  />
                  {reelSearch && (
                    <button
                      type="button"
                      onClick={() => setReelSearch('')}
                      aria-label={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                      title={lang === 'ar' ? 'مسح البحث' : 'Clear search'}
                      className="absolute top-1/2 -translate-y-1/2 end-2.5 w-7 h-7 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 flex items-center justify-center transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {reelSearch.trim() && (
                  <span className="inline-flex items-center self-start sm:self-center px-3 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-mono tabular-nums text-zinc-300 whitespace-nowrap shrink-0">
                    {filteredReels.length} / {publishedReels.length}
                  </span>
                )}
              </div>

              {filteredReels.length === 0 ? (
                <p className="text-center text-sm text-zinc-400 py-12">
                  {reelSearch.trim()
                    ? lang === 'ar'
                      ? 'لا توجد نتائج مطابقة للبحث'
                      : 'No matching reels found'
                    : lang === 'ar'
                    ? 'لا توجد فيديوهات منشورة'
                    : 'No reels published yet'}
                </p>
              ) : (
                filteredReels.map((r) => {
                  const clicks = getReelClicks(r);
                  const clickLimit = getReelClickLimit(r);
                  const bannerEnabled = isBannerActive(r);
                  const views = Math.max(0, Number(r.viewsCount ?? 0) || 0);
                  const confirming = confirmDeleteReelId === r.id;
                  const draftVal = limitDrafts[r.id] ?? String(clickLimit);
                  const busy = busyReelId === r.id;
                  return (
                    <div
                      key={r.id}
                      className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3 sm:p-4 space-y-3"
                    >
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setPreviewReelId(r.id)}
                          aria-label={lang === 'ar' ? 'مشاهدة الفيديو' : 'Watch video'}
                          className="relative group w-12 h-16 rounded-xl overflow-hidden bg-zinc-950 border border-white/10 hover:border-emerald-400/50 shrink-0 transition-colors"
                        >
                          <ReelCoverImage
                            reel={r}
                            alt={r.productTitle || r.caption || 'Reel'}
                            className="w-full h-full object-cover"
                            fallbackClassName="w-full h-full flex items-center justify-center text-zinc-600"
                            iconClassName="w-5 h-5"
                          />
                          <span className="absolute inset-0 bg-black/35 group-hover:bg-black/50 flex items-center justify-center transition-colors">
                            <Play className="w-4 h-4 text-white fill-white/90" />
                          </span>
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {formatDealCode(r.dealCode) && (
                              <span
                                dir="ltr"
                                className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/35 text-[10px] font-bold text-rose-200 font-mono tabular-nums leading-none"
                              >
                                {formatDealCode(r.dealCode)}
                              </span>
                            )}
                            <p className="text-sm font-semibold text-white truncate max-w-[240px]">
                              {r.productTitle ||
                                r.caption ||
                                (lang === 'ar' ? 'ريل بدون عنوان' : 'Untitled reel')}
                            </p>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full border text-[10px] font-semibold leading-none ${
                                bannerEnabled
                                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                  : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                              }`}
                            >
                              {bannerEnabled
                                ? lang === 'ar'
                                  ? 'بانر نشط'
                                  : 'Banner Active'
                                : lang === 'ar'
                                ? 'بانر متوقف'
                                : 'Banner Paused'}
                            </span>
                            {notifiedByReelId[r.id] && (
                              <span
                                title={
                                  lang === 'ar'
                                    ? `تم إرسال إشعار (${notifiedByReelId[r.id].count}) - ${formatNotificationTime(notifiedByReelId[r.id].lastAt, lang)}`
                                    : `Notified (${notifiedByReelId[r.id].count}) - ${formatNotificationTime(notifiedByReelId[r.id].lastAt, lang)}`
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-sky-400/35 bg-sky-500/15 text-[10px] font-semibold text-sky-200 leading-none"
                              >
                                <BellRing className="w-3 h-3 shrink-0" />
                                <span>
                                  {lang === 'ar' ? 'تم الإشعار' : 'Notified'}
                                  {notifiedByReelId[r.id].count > 1
                                    ? ` (${notifiedByReelId[r.id].count})`
                                    : ''}
                                </span>
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-zinc-400 truncate font-mono">
                            @{r.authorUsername}
                          </p>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300 font-mono tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <Eye className="w-3.5 h-3.5 text-zinc-500" />
                              <span>{formatCompactNumber(views)}</span>
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 ${
                                bannerEnabled ? 'text-emerald-300' : 'text-amber-300'
                              }`}
                            >
                              <MousePointerClick className="w-3.5 h-3.5" />
                              <span>
                                {clicks} / {clickLimit} {lang === 'ar' ? 'نقرة' : 'clicks'}
                              </span>
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {confirming ? (
                            <>
                              <button
                                type="button"
                                disabled={deletingId === r.id}
                                onClick={() => handleDeleteReelConfirm(r)}
                                className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors disabled:opacity-50"
                              >
                                {lang === 'ar' ? 'تأكيد' : 'Confirm'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteReelId(null)}
                                className="h-9 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-zinc-300 transition-colors"
                              >
                                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setPreviewReelId(r.id)}
                                aria-label={lang === 'ar' ? 'مشاهدة' : 'Watch'}
                                title={lang === 'ar' ? 'مشاهدة ومعاينة الفيديو' : 'Watch & preview video'}
                                className="h-9 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-medium text-sky-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                              >
                                <Play className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden sm:inline">
                                  {lang === 'ar' ? 'مشاهدة' : 'Watch'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openNotifyModal(r)}
                                aria-label={lang === 'ar' ? 'إشعار المستخدم' : 'Notify User'}
                                title={lang === 'ar' ? 'إرسال إشعار لصاحب المنشور' : 'Notify post author'}
                                className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                                  notifiedByReelId[r.id]
                                    ? 'bg-sky-500/10 hover:bg-sky-500/20 border-sky-400/35 text-sky-200'
                                    : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/35 text-amber-200'
                                }`}
                              >
                                {notifiedByReelId[r.id] ? (
                                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Bell className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span className="hidden sm:inline">
                                  {lang === 'ar' ? 'إشعار' : 'Notify'}
                                </span>
                              </button>
                              {(isActorOwner || !isOwnerAuthoredItem(r.authorId, r.authorUsername)) && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteReelId(r.id)}
                                  aria-label={lang === 'ar' ? 'حذف الريل' : 'Delete reel'}
                                  className="h-9 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 inline-flex items-center gap-1.5 transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span className="hidden sm:inline">
                                    {lang === 'ar' ? 'حذف' : 'Delete'}
                                  </span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>

                      {/* Admin Deal Code & Banner Click Limit Controls */}
                      <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="flex items-center gap-1.5">
                            <label className="text-[11px] text-zinc-400 whitespace-nowrap">
                              {lang === 'ar' ? 'رقم العرض:' : 'Code:'}
                            </label>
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
                              className="w-16 h-9 bg-white/[0.05] border border-white/10 rounded-xl px-2 text-xs text-rose-200 font-mono tabular-nums focus:outline-none focus:border-rose-400/50"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveDealCode(r)}
                              title={lang === 'ar' ? 'حفظ رقم العرض' : 'Save deal code'}
                              className="h-9 px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-xs font-semibold text-rose-200 inline-flex items-center gap-1 transition-colors disabled:opacity-50 whitespace-nowrap"
                            >
                              <Save className="w-3.5 h-3.5 shrink-0" />
                            </button>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <label className="text-[11px] text-zinc-400 whitespace-nowrap">
                              {lang === 'ar' ? 'حد النقرات:' : 'Click limit:'}
                            </label>
                            <input
                              type="number"
                              min={0}
                              dir="ltr"
                              value={draftVal}
                              onChange={(e) =>
                                setLimitDrafts((prev) => ({ ...prev, [r.id]: e.target.value }))
                              }
                              className="w-20 h-9 bg-white/[0.05] border border-white/10 rounded-xl px-2.5 text-xs text-white font-mono tabular-nums focus:outline-none focus:border-emerald-400/50"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSaveClickLimit(r)}
                              className="h-9 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-semibold text-emerald-200 inline-flex items-center gap-1 transition-colors disabled:opacity-50 whitespace-nowrap"
                            >
                              <Save className="w-3.5 h-3.5 shrink-0" />
                              <span>{lang === 'ar' ? 'حفظ' : 'Save'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleBannerActive(r)}
                            className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap ${
                              bannerEnabled
                                ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/30 text-amber-200'
                                : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-200'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {bannerEnabled
                                ? lang === 'ar'
                                  ? 'إيقاف البانر'
                                  : 'Pause Banner'
                                : lang === 'ar'
                                ? 'تفعيل البانر'
                                : 'Enable Banner'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleResetReelClicks(r)}
                            title={lang === 'ar' ? 'تصفير العداد' : 'Reset clicks'}
                            className="h-9 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-zinc-300 inline-flex items-center gap-1 transition-colors disabled:opacity-50 whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                            <span className="hidden sm:inline">
                              {lang === 'ar' ? 'تصفير' : 'Reset'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 3: SEO Guides */}
          {tab === 'seo' && (
            <div className="space-y-2.5">
              {publishedGuides.length === 0 ? (
                <p className="text-center text-sm text-zinc-400 py-12">
                  {lang === 'ar' ? 'لا توجد شروحات SEO منشورة' : 'No SEO guides published yet'}
                </p>
              ) : (
                publishedGuides.map((g) => {
                  const title =
                    g.title || (lang === 'ar' ? g.titleAr : g.titleEn) || g.titleAr || g.titleEn;
                  const safeLink = sanitizeExternalUrl(g.linkUrl || '');
                  const confirming = confirmDeleteGuideId === g.id;
                  return (
                    <div
                      key={g.id}
                      className="bg-zinc-900/70 border border-white/10 rounded-2xl p-4 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-semibold text-white truncate">{title}</p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                          <span className="truncate">
                            {g.authorName || (lang === 'ar' ? 'همزات وصفقات' : 'HotDeals')}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px]">
                            <Eye className="w-3.5 h-3.5 text-zinc-500" />
                            {formatCompactNumber(g.viewsCount || 0)}
                          </span>
                          {safeLink && (
                            <a
                              href={safeLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-emerald-400 hover:text-emerald-300"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>{lang === 'ar' ? 'رابط مرفق' : 'Link'}</span>
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {confirming ? (
                          <>
                            <button
                              type="button"
                              disabled={deletingId === g.id}
                              onClick={() => handleDeleteGuideConfirm(g)}
                              className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white transition-colors disabled:opacity-50"
                            >
                              {lang === 'ar' ? 'تأكيد' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteGuideId(null)}
                              className="h-9 px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-zinc-300 transition-colors"
                            >
                              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                            </button>
                          </>
                        ) : isActorOwner || !isOwnerAuthoredItem(g.authorId, g.authorName) ? (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteGuideId(g.id)}
                            aria-label={lang === 'ar' ? 'حذف الشرح' : 'Delete guide'}
                            className="h-9 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-medium text-rose-300 inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{lang === 'ar' ? 'حذف' : 'Delete'}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-500/10 border border-amber-500/25 text-[11px] font-medium text-amber-300">
                            <Lock className="w-3 h-3" />
                            {lang === 'ar' ? 'محمي' : 'Protected'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Tab 4: Users */}
          {tab === 'users' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute top-1/2 -translate-y-1/2 start-3.5" />
                <input
                  type="text"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'ابحث بالاسم أو @اسم_المستخدم...'
                      : 'Search by name or @username...'
                  }
                  className="w-full min-h-[42px] bg-zinc-900/70 border border-white/10 rounded-xl ps-10 pe-3.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25 transition-colors"
                />
              </div>

              {mergedUsers.length === 0 ? (
                <p className="text-center text-sm text-zinc-400 py-12">
                  {lang === 'ar' ? 'لا يوجد مستخدمون مطابقون' : 'No matching users found'}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {mergedUsers.map((u) => {
                    const targetIsOwner = isOwnerUser(u);
                    const targetIsAdmin = isSecondaryAdmin(u);
                    const showAdminRoleBtn = canManageAdminRole(user, u);
                    const showBanBtn = canBanTarget(user, u);
                    const showVerifyBtn = !targetIsOwner || isActorOwner;
                    const isOrphan = orphanKeys.has(u.uid);
                    const authorPosts =
                      reelCountByUser.get(u.uid) ||
                      reelCountByUser.get(`@${normalizeUsername(u.username || '')}`) ||
                      0;
                    const busy = busyUserId === u.uid;
                    return (
                      <div
                        key={u.uid}
                        className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {u.photoURL ? (
                            <img
                              src={u.photoURL}
                              alt={u.displayName}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
                            />
                          ) : (
                            <div className="w-11 h-11 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-zinc-300 shrink-0">
                              <UserIcon className="w-5 h-5" />
                            </div>
                          )}
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-white truncate max-w-[180px]">
                                {u.displayName}
                              </span>
                              {u.isVerified && (
                                <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                              )}
                              {isOrphan && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-semibold text-amber-300">
                                  {lang === 'ar' ? 'ملف يتيم' : 'Orphan'}
                                </span>
                              )}
                              {targetIsOwner && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold text-amber-300">
                                  <Crown className="w-3 h-3 shrink-0" />
                                  {lang === 'ar' ? 'مالك' : 'Owner'}
                                </span>
                              )}
                              {targetIsAdmin && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300">
                                  <ShieldCheck className="w-3 h-3 shrink-0" />
                                  {lang === 'ar' ? 'أدمن' : 'Admin'}
                                </span>
                              )}
                              {u.isBanned && !targetIsOwner && (
                                <span className="px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/30 text-[10px] font-semibold text-rose-300">
                                  {lang === 'ar' ? 'محظور' : 'Banned'}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-zinc-400 font-mono truncate">
                              @{u.username}
                              {authorPosts > 0
                                ? ` • ${authorPosts} ${lang === 'ar' ? 'منشور' : authorPosts === 1 ? 'post' : 'posts'}`
                                : ''}
                              {u.email ? ` • ${u.email}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {targetIsOwner && !isActorOwner && (
                            <span className="inline-flex items-center gap-1 px-2.5 h-9 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs font-medium text-amber-300">
                              <Lock className="w-3.5 h-3.5 shrink-0" />
                              {lang === 'ar' ? 'حساب محمي' : 'Protected'}
                            </span>
                          )}

                          {showAdminRoleBtn && !isOrphan && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleAdminRole(u)}
                              className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap ${
                                targetIsAdmin
                                  ? 'bg-amber-500/15 border-amber-400/35 text-amber-200 hover:bg-amber-500/25'
                                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200 hover:bg-emerald-500/25'
                              }`}
                            >
                              {targetIsAdmin ? (
                                <>
                                  <UserMinus className="w-3.5 h-3.5 shrink-0" />
                                  <span>{lang === 'ar' ? 'إزالة الأدمن' : 'Remove Admin'}</span>
                                </>
                              ) : (
                                <>
                                  <UserPlus className="w-3.5 h-3.5 shrink-0" />
                                  <span>{lang === 'ar' ? 'ترقية إلى أدمن' : 'Promote to Admin'}</span>
                                </>
                              )}
                            </button>
                          )}

                          {showVerifyBtn && !targetIsOwner && !isOrphan && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleVerify(u)}
                              className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                                u.isVerified
                                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                                  : 'bg-white/[0.05] border-white/10 text-zinc-300 hover:bg-white/[0.1]'
                              }`}
                            >
                              <BadgeCheck className="w-3.5 h-3.5" />
                              <span>
                                {u.isVerified
                                  ? lang === 'ar'
                                    ? 'إلغاء التوثيق'
                                    : 'Unverify'
                                  : lang === 'ar'
                                  ? 'توثيق'
                                  : 'Verify'}
                              </span>
                            </button>
                          )}

                          {showBanBtn && !isOrphan && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggleBan(u)}
                              className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                                u.isBanned
                                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25'
                                  : 'bg-rose-500/10 border-rose-500/25 text-rose-300 hover:bg-rose-500/20'
                              }`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              <span>
                                {u.isBanned
                                  ? lang === 'ar'
                                    ? 'فك الحظر'
                                    : 'Unban'
                                  : lang === 'ar'
                                  ? 'حظر'
                                  : 'Ban'}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Live Video Review Preview Modal */}
      {previewReel && (() => {
        const media = getReelMediaInfo(previewReel);
        const isYT = media.mediaType === 'youtube' || media.mediaType === 'shorts';
        const safeOffer = sanitizeExternalUrl(previewReel.productUrl || '');
        const safeVideo = sanitizeExternalUrl(previewReel.videoUrl || '');
        const clicks = getReelClicks(previewReel);
        const limitVal = getReelClickLimit(previewReel);
        const bannerEnabled = isBannerActive(previewReel);
        const confirming = confirmDeleteReelId === previewReel.id;
        const busy = busyReelId === previewReel.id;

        return (
          <div
            className="fixed inset-0 z-[130] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 animate-fade-in"
            onClick={() => setPreviewReelId(null)}
          >
            <div
              className="w-full max-w-2xl max-h-[92dvh] bg-[#0c0c0f] border border-white/10 rounded-3xl flex flex-col overflow-hidden shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header */}
              <header className="shrink-0 flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-zinc-900/90">
                <div className="min-w-0 flex items-center gap-2">
                  <Play className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h3 className="text-sm sm:text-base font-bold text-white truncate">
                    {previewReel.productTitle ||
                      previewReel.caption ||
                      (lang === 'ar' ? 'معاينة الفيديو' : 'Video Preview')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewReelId(null)}
                  aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                  className="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors shrink-0"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </header>

              {/* Video Player & Details */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                <div className="w-full aspect-[9/16] max-h-[52vh] mx-auto rounded-2xl overflow-hidden bg-black border border-white/10 flex items-center justify-center">
                  {isYT && media.embedUrl ? (
                    <iframe
                      src={buildYouTubeIframeSrc(media.embedUrl, false, false)}
                      title={previewReel.productTitle || 'YouTube Preview'}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                      allowFullScreen
                      className="w-full h-full border-0"
                    />
                  ) : safeVideo ? (
                    <video
                      src={safeVideo}
                      poster={getReelCoverUrl(previewReel) || undefined}
                      controls
                      autoPlay
                      playsInline
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <p className="text-xs text-zinc-500">
                      {lang === 'ar' ? 'تعذر تشغيل هذا الفيديو' : 'Unable to play this video'}
                    </p>
                  )}
                </div>

                {/* Metadata Grid */}
                <div className="bg-zinc-900/70 border border-white/10 rounded-2xl p-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {previewReel.authorName || previewReel.authorUsername}
                      </p>
                      <p className="text-xs text-zinc-400 font-mono">
                        @{previewReel.authorUsername} · ID: {previewReel.id}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[11px] font-semibold ${
                          bannerEnabled
                            ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                            : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                        }`}
                      >
                        {bannerEnabled
                          ? lang === 'ar'
                            ? 'بانر نشط'
                            : 'Banner Active'
                          : lang === 'ar'
                          ? 'بانر متوقف'
                          : 'Banner Paused'}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-mono tabular-nums text-zinc-200">
                        <MousePointerClick className="w-3.5 h-3.5 text-emerald-400" />
                        {clicks} / {limitVal}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 text-[11px] font-mono tabular-nums text-zinc-300">
                        <Eye className="w-3.5 h-3.5 text-zinc-400" />
                        {formatCompactNumber(previewReel.viewsCount || 0)}
                      </span>
                    </div>
                  </div>

                  {previewReel.caption && (
                    <p className="text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap break-words">
                      {previewReel.caption}
                    </p>
                  )}

                  {(safeOffer || safeVideo) && (
                    <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                      {safeOffer && (
                        <a
                          href={safeOffer}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-emerald-300 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[240px]" dir="ltr">
                            {safeOffer}
                          </span>
                        </a>
                      )}
                      {safeVideo && safeVideo !== safeOffer && (
                        <a
                          href={safeVideo}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-300 transition-colors"
                        >
                          <Film className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === 'ar' ? 'فتح رابط الفيديو' : 'Open Video URL'}</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Quick Review Footer Actions */}
              <footer className="shrink-0 p-3.5 border-t border-white/10 bg-zinc-900/90 flex flex-wrap items-center justify-between gap-2 pb-safe">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleBannerActive(previewReel)}
                  className={`h-10 px-4 rounded-xl border text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                    bannerEnabled
                      ? 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/30 text-amber-200'
                      : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/30 text-emerald-200'
                  }`}
                >
                  <Power className="w-4 h-4 shrink-0" />
                  <span>
                    {bannerEnabled
                      ? lang === 'ar'
                        ? 'إيقاف البانر'
                        : 'Pause Banner'
                      : lang === 'ar'
                      ? 'تفعيل البانر'
                      : 'Enable Banner'}
                  </span>
                </button>

                <div className="flex items-center gap-2">
                  {confirming ? (
                    <>
                      <button
                        type="button"
                        disabled={deletingId === previewReel.id}
                        onClick={async () => {
                          await handleDeleteReelConfirm(previewReel);
                          setPreviewReelId(null);
                        }}
                        className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs sm:text-sm font-semibold text-white transition-colors disabled:opacity-50"
                      >
                        {lang === 'ar' ? 'تأكيد الحذف' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteReelId(null)}
                        className="h-10 px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-zinc-300 transition-colors"
                      >
                        {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                      </button>
                    </>
                  ) : isActorOwner ||
                    !isOwnerAuthoredItem(previewReel.authorId, previewReel.authorUsername) ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteReelId(previewReel.id)}
                      className="h-10 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs sm:text-sm font-semibold text-rose-200 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                      <span>{lang === 'ar' ? 'حذف الريل' : 'Delete Reel'}</span>
                    </button>
                  ) : null}
                </div>
              </footer>
            </div>
          </div>
        );
      })()}

      {/* Notify User Modal (Admin -> Post Author) */}
      {notifyReel && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => !sendingNotify && setNotifyReel(null)}
          role="dialog"
          aria-modal="true"
          aria-label={lang === 'ar' ? 'إشعار المستخدم' : 'Notify User'}
        >
          <form
            onSubmit={handleSendNotification}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-zinc-950 border border-white/15 rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90dvh]"
          >
            <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center shrink-0">
                  <Bell className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate">
                    {lang === 'ar' ? 'إشعار صاحب المنشور' : 'Notify Post Owner'}
                  </h3>
                  <p className="text-[11px] text-zinc-400 font-mono truncate">
                    @{notifyReel.authorUsername}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setNotifyReel(null)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="h-8 w-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              {/* Attached deal code & title */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-3 py-2 flex items-center gap-2">
                {formatDealCode(notifyReel.dealCode) && (
                  <span
                    dir="ltr"
                    className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/35 text-[10px] font-bold text-rose-200 font-mono tabular-nums shrink-0"
                  >
                    {formatDealCode(notifyReel.dealCode)}
                  </span>
                )}
                <p className="text-xs font-medium text-zinc-200 truncate">
                  {notifyReel.productTitle ||
                    notifyReel.caption ||
                    (lang === 'ar' ? 'ريل بدون عنوان' : 'Untitled reel')}
                </p>
              </div>

              {notifiedByReelId[notifyReel.id] && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-sky-500/10 border border-sky-400/30 text-[11px] text-sky-200">
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? `تم إرسال إشعار لهذا المنشور مسبقاً (${notifiedByReelId[notifyReel.id].count}) — ${formatNotificationTime(notifiedByReelId[notifyReel.id].lastAt, lang)}.`
                      : `Already notified (${notifiedByReelId[notifyReel.id].count}x) — ${formatNotificationTime(notifiedByReelId[notifyReel.id].lastAt, lang)}.`}
                  </span>
                </div>
              )}

              {/* Ready-made templates */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-zinc-400">
                  {lang === 'ar' ? 'قوالب جاهزة:' : 'Quick templates:'}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {NOTIFICATION_TEMPLATES.map((tpl) => {
                    const active = notifyTemplateKey === tpl.key;
                    return (
                      <button
                        key={tpl.key}
                        type="button"
                        onClick={() => handleSelectNotifyTemplate(tpl.key)}
                        className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-amber-500/20 border-amber-400/50 text-amber-100'
                            : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-zinc-300'
                        }`}
                      >
                        {lang === 'ar' ? tpl.labelAr : tpl.labelEn}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => handleSelectNotifyTemplate('custom')}
                    className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-colors ${
                      notifyTemplateKey === 'custom'
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-100'
                        : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-zinc-300'
                    }`}
                  >
                    {lang === 'ar' ? 'رسالة مخصصة' : 'Custom'}
                  </button>
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-400">
                  {lang === 'ar' ? 'عنوان الإشعار' : 'Notification title'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={notifyTitle}
                  onChange={(e) => setNotifyTitle(e.target.value)}
                  placeholder={lang === 'ar' ? 'عنوان مختصر' : 'Short title'}
                  className="w-full h-9 bg-white/[0.05] border border-white/10 rounded-xl px-3 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/50"
                />
              </div>

              {/* Message body */}
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-zinc-400">
                  {lang === 'ar' ? 'نص الرسالة' : 'Message'}
                </label>
                <textarea
                  rows={4}
                  maxLength={600}
                  value={notifyMessage}
                  onChange={(e) => setNotifyMessage(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'اكتب رسالة التنبيه لصاحب المنشور...'
                      : 'Write a message for the post owner...'
                  }
                  className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/50 resize-none leading-relaxed"
                />
              </div>
            </div>

            <div className="px-4 py-3 border-t border-white/10 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={sendingNotify}
                onClick={() => setNotifyReel(null)}
                className="h-9 px-3.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-zinc-200 transition-colors disabled:opacity-50"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={sendingNotify}
                className="h-9 px-4 rounded-xl bg-gradient-to-b from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5 transition-all disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {sendingNotify
                    ? lang === 'ar'
                      ? 'جارٍ الإرسال...'
                      : 'Sending...'
                    : lang === 'ar'
                    ? 'إرسال الإشعار'
                    : 'Send Notification'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Live 3-Party Escrow Chat Modal (Admin mode) */}
      <EscrowChatModal
        chat={selectedEscrow}
        currentUser={user}
        isAdmin={hasAdminAccess(user)}
        isSuperAdmin={isActorOwner}
        lang={lang}
        onClose={() => setSelectedEscrow(null)}
        onToast={onToast}
      />
    </div>
  );
}
