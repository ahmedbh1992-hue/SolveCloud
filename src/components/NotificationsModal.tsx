import React, { useEffect } from 'react';
import { Bell, Check, CheckCheck, Edit3, ExternalLink, X } from 'lucide-react';
import type { Language, UserNotification } from '../types';
import { formatDealCode } from '../lib/dealCode';
import { formatNotificationTime } from '../services/notificationService';

interface NotificationsModalProps {
  open: boolean;
  lang: Language;
  notifications: UserNotification[];
  onClose: () => void;
  onMarkRead: (notification: UserNotification) => void;
  onMarkAllRead: () => void;
  onOpenReel?: (reelId: string) => void;
  onEditReelById?: (reelId: string) => void;
}

export function NotificationsModal({
  open,
  lang,
  notifications,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onOpenReel,
  onEditReelById,
}: NotificationsModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleOpenTarget = (item: UserNotification, preferEdit: boolean) => {
    if (!item.read) {
      onMarkRead(item);
    }
    onClose();
    if (preferEdit && onEditReelById && item.reelId) {
      onEditReelById(item.reelId);
    } else if (onOpenReel && item.reelId) {
      onOpenReel(item.reelId);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'ar' ? 'الإشعارات' : 'Notifications'}
    >
      <div
        className="w-full sm:max-w-lg max-h-[82dvh] bg-zinc-950 border-t sm:border border-white/10 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-400 flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <h2 className="text-sm sm:text-base font-bold text-white truncate">
              {lang === 'ar' ? 'الإشعارات' : 'Notifications'}
            </h2>
            {unreadCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-rose-500 text-white text-[10px] font-bold font-mono tabular-nums leading-none shrink-0">
                {unreadCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="h-8 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-200 inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === 'ar' ? 'تعليم الكل كمقروء' : 'Mark all as read'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
              className="h-8 w-8 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 flex items-center justify-center transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Notifications List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <div className="w-11 h-11 rounded-2xl bg-white/[0.04] border border-white/10 text-zinc-500 flex items-center justify-center mx-auto">
                <Bell className="w-5 h-5" />
              </div>
              <p className="text-sm font-medium text-zinc-300">
                {lang === 'ar' ? 'لا توجد إشعارات حالياً' : 'No notifications yet'}
              </p>
              <p className="text-xs text-zinc-500">
                {lang === 'ar'
                  ? 'ستظهر هنا تنبيهات الإدارة الخاصة بمنشوراتك.'
                  : 'Admin notices about your posts will appear here.'}
              </p>
            </div>
          ) : (
            notifications.map((item) => {
              const codeLabel = formatDealCode(item.dealCode);
              return (
                <article
                  key={item.id}
                  onClick={() => handleOpenTarget(item, Boolean(onEditReelById))}
                  className={`cursor-pointer rounded-2xl border p-3.5 space-y-2 transition-colors ${
                    item.read
                      ? 'bg-zinc-900/45 border-white/10 hover:border-white/20'
                      : 'bg-rose-500/[0.07] border-rose-400/35 hover:border-rose-400/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {!item.read && (
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full bg-rose-400 shrink-0"
                        />
                      )}
                      {codeLabel && (
                        <span
                          dir="ltr"
                          className="inline-flex items-center px-2 py-0.5 rounded-full bg-sky-500/20 border border-sky-400/35 text-[10px] font-bold text-sky-200 font-mono tabular-nums leading-none shrink-0"
                        >
                          {codeLabel}
                        </span>
                      )}
                      <h3 className="text-xs sm:text-sm font-semibold text-white truncate">
                        {item.title}
                      </h3>
                    </div>
                    <span className="text-[10px] text-zinc-400 shrink-0 whitespace-nowrap font-mono tabular-nums">
                      {formatNotificationTime(item.createdAt, lang)}
                    </span>
                  </div>

                  {item.reelTitle && (
                    <p className="text-[11px] text-zinc-400 truncate">
                      {lang === 'ar' ? 'المنشور:' : 'Post:'}{' '}
                      <span className="text-zinc-200">{item.reelTitle}</span>
                    </p>
                  )}

                  <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">
                    {item.message}
                  </p>

                  <div
                    className="pt-1 flex items-center justify-between gap-2 flex-wrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center gap-2">
                      {!item.read ? (
                        <button
                          type="button"
                          onClick={() => onMarkRead(item)}
                          className="h-7 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-[11px] font-semibold text-emerald-200 inline-flex items-center gap-1 transition-colors"
                        >
                          <Check className="w-3 h-3 shrink-0" />
                          <span>{lang === 'ar' ? 'تعليم كمقروء' : 'Mark as read'}</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-500">
                          <CheckCheck className="w-3 h-3 shrink-0" />
                          <span>{lang === 'ar' ? 'مقروء' : 'Read'}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {onEditReelById && item.reelId && (
                        <button
                          type="button"
                          onClick={() => handleOpenTarget(item, true)}
                          className="h-7 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1 transition-colors"
                        >
                          <Edit3 className="w-3 h-3 shrink-0" />
                          <span>{lang === 'ar' ? 'تعديل المنشور' : 'Edit Post'}</span>
                        </button>
                      )}
                      {onOpenReel && item.reelId && (
                        <button
                          type="button"
                          onClick={() => handleOpenTarget(item, false)}
                          className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-zinc-200 inline-flex items-center gap-1 transition-colors"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span>{lang === 'ar' ? 'عرض' : 'View'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
