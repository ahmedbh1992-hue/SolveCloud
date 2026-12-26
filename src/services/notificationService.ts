import { addDoc, collection, doc, updateDoc } from 'firebase/firestore';
import type {
  Language,
  NotificationType,
  UserNotification,
  UserProfile,
} from '../types';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { normalizeDealCode } from '../lib/dealCode';

const LOCAL_NOTIFICATIONS_KEY = 'solvereels_notifications_v1';

export interface NotificationTemplate {
  key: NotificationType;
  labelAr: string;
  labelEn: string;
  shortAr: string;
  shortEn: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
}

export const NOTIFICATION_TEMPLATES: NotificationTemplate[] = [
  {
    key: 'missing_video_link',
    labelAr: 'لم تقم برفع فيديو ورابط',
    labelEn: 'Missing video & link',
    shortAr: 'ينقص فيديو ورابط',
    shortEn: 'Missing video & link',
    titleAr: 'لم تقم برفع فيديو ورابط',
    titleEn: 'Missing video & link',
    bodyAr:
      'لم تقم برفع فيديو ورابط صالح لهذا العرض. يرجى التعديل وإضافة الفيديو والرابط حتى يظهر بشكل سليم.',
    bodyEn:
      'You did not upload a video and valid link for this offer. Please edit the post to add both so it displays properly.',
  },
  {
    key: 'missing_cover',
    labelAr: 'الغلاف مفقود',
    labelEn: 'Missing cover',
    shortAr: 'الغلاف مفقود',
    shortEn: 'Missing cover',
    titleAr: 'الغلاف مفقود',
    titleEn: 'Missing cover',
    bodyAr:
      'صورة الغلاف غير متوفرة أو غير واضحة لهذا العرض. يرجى رفع صورة غلاف مناسبة لتحسين ظهور منشورك.',
    bodyEn:
      'The cover image is missing or unavailable for this offer. Please upload a clear cover image to improve visibility.',
  },
  {
    key: 'review_link',
    labelAr: 'الرابط يحتاج مراجعة',
    labelEn: 'Review link',
    shortAr: 'الرابط يحتاج مراجعة',
    shortEn: 'Review link',
    titleAr: 'الرابط يحتاج مراجعة',
    titleEn: 'Review link',
    bodyAr:
      'الرابط المرفق بهذا العرض يحتاج إلى مراجعة أو تحديث لأنه قد يكون معطلاً أو غير واضح. يرجى التأكد من صحته.',
    bodyEn:
      'The link attached to this offer needs review or updating as it may be broken or unclear. Please verify it.',
  },
];

export function getNotificationShortLabel(
  notification: Pick<UserNotification, 'type' | 'title'>,
  lang: Language
): string {
  const tpl = NOTIFICATION_TEMPLATES.find((t) => t.key === notification.type);
  if (tpl) return lang === 'ar' ? tpl.shortAr : tpl.shortEn;
  return notification.title || (lang === 'ar' ? 'يحتاج مراجعة' : 'Action needed');
}

export function buildNotificationActionUrl(reelId: string, dealCode?: string): string {
  const cleanCode = normalizeDealCode(dealCode);
  const params = new URLSearchParams();
  if (cleanCode) params.set('deal', cleanCode);
  if (reelId) params.set('reel', reelId);
  params.set('action', 'edit');
  return `/?${params.toString()}`;
}

/**
 * Normalizes legacy notification records (targetUserId/targetUsername/templateKey)
 * into the canonical schema (recipientUid, recipientHandle, type, actionUrl).
 */
export function normalizeNotificationDoc(
  id: string,
  raw: Record<string, unknown>
): UserNotification {
  const reelId = String(raw.reelId || '');
  const dealCode = String(raw.dealCode || '');
  const recipientUid = String(raw.recipientUid ?? raw.targetUserId ?? '').trim();
  const recipientHandle = String(raw.recipientHandle ?? raw.targetUsername ?? '')
    .trim()
    .toLowerCase()
    .replace(/^@/, '');
  const type = String(raw.type ?? raw.templateKey ?? 'custom').trim() || 'custom';
  const actionUrl =
    String(raw.actionUrl || '').trim() || buildNotificationActionUrl(reelId, dealCode);

  return {
    id,
    recipientUid,
    recipientHandle,
    reelId,
    type,
    title: String(raw.title || ''),
    message: String(raw.message || ''),
    read: Boolean(raw.read),
    createdAt: Number(raw.createdAt || 0),
    actionUrl,
    dealCode,
    reelTitle: String(raw.reelTitle || ''),
    sentById: String(raw.sentById || ''),
    sentByName: String(raw.sentByName || ''),
    isLocal: Boolean(raw.isLocal),
  };
}

export function readLocalNotifications(): UserNotification[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_NOTIFICATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === 'string' && typeof item.message === 'string')
      .map((item) => normalizeNotificationDoc(item.id, item as Record<string, unknown>));
  } catch {
    return [];
  }
}

function writeLocalNotifications(list: UserNotification[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_NOTIFICATIONS_KEY, JSON.stringify(list.slice(0, 150)));
  } catch {
    // Storage unavailable
  }
}

export function mergeNotifications(
  remote: UserNotification[],
  local: UserNotification[]
): UserNotification[] {
  const map = new Map<string, UserNotification>();
  for (const item of local) {
    map.set(item.id, item);
  }
  for (const item of remote) {
    const existing = map.get(item.id);
    if (existing && existing.read && !item.read) {
      map.set(item.id, { ...item, read: true });
    } else {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

export function matchesUserNotification(
  notification: UserNotification,
  user: Pick<UserProfile, 'uid' | 'username'> | null
): boolean {
  if (!user) return false;
  if (notification.recipientUid && notification.recipientUid === user.uid) return true;
  const targetHandle = (notification.recipientHandle || '').trim().toLowerCase().replace(/^@/, '');
  const userHandle = (user.username || '').trim().toLowerCase().replace(/^@/, '');
  return Boolean(targetHandle && userHandle && targetHandle === userHandle);
}

export interface CreateNotificationInput {
  recipientUid: string;
  recipientHandle: string;
  reelId: string;
  type: NotificationType | string;
  title: string;
  message: string;
  actionUrl?: string;
  dealCode?: string;
  reelTitle?: string;
  sentById?: string;
  sentByName?: string;
}

export async function createUserNotification(
  input: CreateNotificationInput
): Promise<UserNotification> {
  const now = Date.now();
  const payload: Omit<UserNotification, 'id'> = {
    recipientUid: (input.recipientUid || '').trim(),
    recipientHandle: (input.recipientHandle || '').trim().toLowerCase().replace(/^@/, ''),
    reelId: input.reelId,
    type: (input.type || 'custom').trim(),
    title: input.title.trim().slice(0, 120),
    message: input.message.trim().slice(0, 600),
    read: false,
    createdAt: now,
    actionUrl:
      (input.actionUrl || '').trim() ||
      buildNotificationActionUrl(input.reelId, input.dealCode),
    dealCode: (input.dealCode || '').trim(),
    reelTitle: (input.reelTitle || '').trim().slice(0, 120),
    sentById: input.sentById || '',
    sentByName: input.sentByName || 'Admin',
  };

  try {
    const ref = await addDoc(collection(db, 'notifications'), payload);
    const created: UserNotification = { id: ref.id, ...payload };
    const prev = readLocalNotifications().filter((n) => n.id !== created.id);
    writeLocalNotifications([created, ...prev]);
    return created;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'notifications');
    const localItem: UserNotification = {
      id: `notif_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      ...payload,
      isLocal: true,
    };
    const prev = readLocalNotifications();
    writeLocalNotifications([localItem, ...prev]);
    return localItem;
  }
}

/**
 * Updates ONLY the `read` field in Firestore to comply with strict security rules:
 * users may only update `read` on their own notifications.
 */
export async function markNotificationAsRead(
  notification: UserNotification
): Promise<UserNotification> {
  const updated: UserNotification = { ...notification, read: true };

  const localList = readLocalNotifications();
  const existsLocally = localList.some((n) => n.id === notification.id);
  const nextLocal = existsLocally
    ? localList.map((n) => (n.id === notification.id ? updated : n))
    : [updated, ...localList];
  writeLocalNotifications(nextLocal);

  if (!notification.isLocal) {
    try {
      await updateDoc(doc(db, 'notifications', notification.id), {
        read: true,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notification.id}`);
    }
  }
  return updated;
}

export async function markAllNotificationsAsRead(
  items: UserNotification[]
): Promise<UserNotification[]> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return items;
  const unreadIds = new Set(unread.map((n) => n.id));

  const nextLocal = mergeNotifications(
    readLocalNotifications(),
    unread.map((n) => ({ ...n, read: true }))
  );
  writeLocalNotifications(nextLocal);

  await Promise.all(
    unread
      .filter((n) => !n.isLocal)
      .map((n) =>
        updateDoc(doc(db, 'notifications', n.id), { read: true }).catch((err) =>
          handleFirestoreError(err, OperationType.UPDATE, `notifications/${n.id}`)
        )
      )
  );

  return items.map((n) => (unreadIds.has(n.id) ? { ...n, read: true } : n));
}

export function formatNotificationTime(ts: number, lang: Language): string {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return lang === 'ar' ? 'الآن' : 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return lang === 'ar' ? `منذ ${diffMin} د` : `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return lang === 'ar' ? `منذ ${diffHr} س` : `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return lang === 'ar' ? `منذ ${diffDay} ي` : `${diffDay}d ago`;
  try {
    return new Date(ts).toLocaleDateString(lang === 'ar' ? 'ar' : 'en', {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}
