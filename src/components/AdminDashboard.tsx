import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldCheck,
  PackagePlus,
  Wallet,
  MessageSquare,
  Users,
  Flag,
  BarChart3,
  Eye,
  EyeOff,
  Trash2,
  Database,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type {
  ChatThread,
  Language,
  ModeratorEntry,
  ReelPost,
  ReportItem,
  UserProfile,
  WithdrawalRequest,
} from '../types';
import { db, handleFirestoreError, OperationType, SUPER_ADMIN_EMAIL } from '../lib/firebase';
import { formatCompactNumber, getTranslations } from '../lib/i18n';
import { SHOWCASE_REELS, SHOWCASE_SEO_GUIDES } from '../data/showcaseContent';
import { SupportChat } from './SupportChat';

interface AdminDashboardProps {
  open: boolean;
  lang: Language;
  user: UserProfile;
  isSuperAdmin: boolean;
  reels: ReelPost[];
  onClose: () => void;
  onToast: (text: string, tone?: 'success' | 'error' | 'info') => void;
}

type AdminTab = 'overview' | 'packages' | 'withdrawals' | 'chats' | 'moderators' | 'reports';

export function AdminDashboard({
  open,
  lang,
  user,
  isSuperAdmin,
  reels,
  onClose,
  onToast,
}: AdminDashboardProps) {
  const t = getTranslations(lang);
  const [tab, setTab] = useState<AdminTab>('overview');

  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [chatThreads, setChatThreads] = useState<ChatThread[]>([]);
  const [selectedThread, setSelectedThread] = useState<ChatThread | null>(null);
  const [moderators, setModerators] = useState<ModeratorEntry[]>([]);

  // Packages recharge state
  const [selectedReelId, setSelectedReelId] = useState('');
  const [addClicks, setAddClicks] = useState(500);
  const [recharging, setRecharging] = useState(false);

  // Moderator add state
  const [newModEmail, setNewModEmail] = useState('');
  const [newModName, setNewModName] = useState('');
  const [seeding, setSeeding] = useState(false);

  // Lightbox for withdrawal proofs
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    const u1 = onSnapshot(
      query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) =>
        setWithdrawals(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) }))
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
    );

    const u2 = onSnapshot(
      query(collection(db, 'reports'), orderBy('createdAt', 'desc'), limit(50)),
      (snap) =>
        setReports(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportItem, 'id'>) }))
        ),
      (err) => handleFirestoreError(err, OperationType.LIST, 'reports')
    );

    const u3 = onSnapshot(
      query(collection(db, 'chats'), orderBy('lastMessageAt', 'desc'), limit(50)),
      (snap) => setChatThreads(snap.docs.map((d) => d.data() as ChatThread)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'chats')
    );

    const u4 = onSnapshot(
      query(collection(db, 'moderators'), limit(50)),
      (snap) => setModerators(snap.docs.map((d) => d.data() as ModeratorEntry)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'moderators')
    );

    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, [open]);

  if (!open) return null;

  const firestoreReels = reels.filter((r) => !r.isShowcase);
  const totalViews = reels.reduce((sum, r) => sum + (r.viewsCount || 0), 0);
  const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending').length;
  const openReports = reports.filter((r) => r.status === 'open').length;

  const handleRecharge = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = selectedReelId || firestoreReels[0]?.id;
    if (!targetId) {
      onToast(
        lang === 'ar' ? 'لا توجد منشورات حقيقية لشحنها بعد' : 'No published Firestore reels yet',
        'info'
      );
      return;
    }
    setRecharging(true);
    try {
      await updateDoc(doc(db, 'reels', targetId), {
        paidClicksRemaining: increment(Math.max(1, Number(addClicks) || 100)),
        isBannerActive: true,
      });
      onToast(
        lang === 'ar'
          ? `تم شحن +${addClicks} نقرة وتفعيل البانر`
          : `Recharged +${addClicks} clicks and activated banner`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reels/${targetId}`);
      onToast(lang === 'ar' ? 'فشل شحن الباقة' : 'Failed to recharge', 'error');
    } finally {
      setRecharging(false);
    }
  };

  const handleWithdrawalDecision = async (
    w: WithdrawalRequest,
    status: 'approved' | 'rejected'
  ) => {
    const note =
      status === 'approved'
        ? lang === 'ar'
          ? 'تمت الموافقة والتحويل بنجاح'
          : 'Approved and processed'
        : lang === 'ar'
        ? 'تم رفض الطلب — تواصل مع الدعم'
        : 'Rejected — please contact support';
    try {
      await updateDoc(doc(db, 'withdrawals', w.id), {
        status,
        adminNote: note,
        updatedAt: Date.now(),
      });
      onToast(status === 'approved' ? t.statusApproved : t.statusRejected);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `withdrawals/${w.id}`);
    }
  };

  const handleAddModerator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin) return;
    const email = newModEmail.trim().toLowerCase();
    if (!email.includes('@') || email === SUPER_ADMIN_EMAIL) return;
    try {
      await setDoc(doc(db, 'moderators', email), {
        email,
        displayName: newModName.trim() || email.split('@')[0],
        active: true,
        addedBy: SUPER_ADMIN_EMAIL,
        createdAt: Date.now(),
      });
      setNewModEmail('');
      setNewModName('');
      onToast(lang === 'ar' ? 'تم تعيين المشرف بنجاح' : 'Moderator appointed');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `moderators/${email}`);
    }
  };

  const handleToggleModerator = async (mod: ModeratorEntry) => {
    if (!isSuperAdmin) return;
    try {
      await updateDoc(doc(db, 'moderators', mod.email), { active: !mod.active });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `moderators/${mod.email}`);
    }
  };

  const handleDeleteModerator = async (mod: ModeratorEntry) => {
    if (!isSuperAdmin) return;
    try {
      await deleteDoc(doc(db, 'moderators', mod.email));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `moderators/${mod.email}`);
    }
  };

  const handleReportStatus = async (r: ReportItem, status: 'resolved' | 'dismissed') => {
    try {
      await updateDoc(doc(db, 'reports', r.id), { status });
      onToast(lang === 'ar' ? 'تم تحديث البلاغ' : 'Report updated');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reports/${r.id}`);
    }
  };

  const handleToggleHideReel = async (reelId: string, hide: boolean) => {
    try {
      await updateDoc(doc(db, 'reels', reelId), { isHidden: hide });
      onToast(hide ? t.hideReel : t.showReel);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `reels/${reelId}`);
    }
  };

  const handleSeedSamples = async () => {
    if (!isSuperAdmin) return;
    setSeeding(true);
    try {
      for (const reel of SHOWCASE_REELS) {
        const { id: _id, isShowcase: _s, ...data } = reel;
        await addDoc(collection(db, 'reels'), {
          ...data,
          authorId: user.uid,
          createdAt: Date.now(),
        });
      }
      for (const guide of SHOWCASE_SEO_GUIDES) {
        const { id: _id, isShowcase: _s, ...data } = guide;
        await addDoc(collection(db, 'seoGuides'), {
          ...data,
          publishedAt: Date.now(),
        });
      }
      onToast(
        lang === 'ar'
          ? 'تمت إضافة الريلز وشروحات SEO إلى Firestore بنجاح!'
          : 'Sample reels and SEO guides added to Firestore!'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reels');
      onToast(lang === 'ar' ? 'تعذر إضافة البيانات التجريبية' : 'Failed to seed samples', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const tabs: { id: AdminTab; label: string; icon: typeof BarChart3 }[] = [
    { id: 'overview', label: t.adminOverview, icon: BarChart3 },
    { id: 'packages', label: t.adminPackages, icon: PackagePlus },
    { id: 'withdrawals', label: t.adminWithdrawals, icon: Wallet },
    { id: 'chats', label: t.adminChats, icon: MessageSquare },
    ...(isSuperAdmin ? [{ id: 'moderators' as AdminTab, label: t.adminModerators, icon: Users }] : []),
    { id: 'reports', label: t.adminReports, icon: Flag },
  ];

  return (
    <div className="fixed inset-0 z-[100] bg-[#0B0B0F] flex flex-col animate-fade-in">
      {/* Header */}
      <header className="flex items-center justify-between gap-3 px-4 sm:px-6 h-16 border-b border-white/10 bg-[#14141B] shrink-0 pt-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck className="w-5 h-5 text-[#10B981] shrink-0" />
          <h2 className="text-base sm:text-lg font-bold text-white truncate">
            {t.adminPanel} · {isSuperAdmin ? t.superAdminBadge : t.moderatorBadge}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-zinc-200"
        >
          <X className="w-5 h-5" />
        </button>
      </header>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-1.5 px-4 sm:px-6 py-3 border-b border-white/10 overflow-x-auto no-scrollbar bg-[#0B0B0F] shrink-0">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                active ? 'bg-[#FF3B5C] text-white' : 'bg-[#14141B] text-zinc-400 hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Overview */}
          {tab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#14141B] border border-white/10 rounded-2xl p-4 space-y-1">
                  <p className="text-xs text-zinc-400">{t.posts}</p>
                  <p className="text-2xl font-bold text-white font-mono tabular-nums">{reels.length}</p>
                </div>
                <div className="bg-[#14141B] border border-white/10 rounded-2xl p-4 space-y-1">
                  <p className="text-xs text-zinc-400">{t.totalViews}</p>
                  <p className="text-2xl font-bold text-white font-mono tabular-nums">
                    {formatCompactNumber(totalViews)}
                  </p>
                </div>
                <div className="bg-[#14141B] border border-white/10 rounded-2xl p-4 space-y-1">
                  <p className="text-xs text-zinc-400">{t.adminWithdrawals}</p>
                  <p className="text-2xl font-bold text-amber-300 font-mono tabular-nums">
                    {pendingWithdrawals}
                  </p>
                </div>
                <div className="bg-[#14141B] border border-white/10 rounded-2xl p-4 space-y-1">
                  <p className="text-xs text-zinc-400">{t.adminReports}</p>
                  <p className="text-2xl font-bold text-[#FF3B5C] font-mono tabular-nums">
                    {openReports}
                  </p>
                </div>
              </div>

              {isSuperAdmin && firestoreReels.length === 0 && (
                <div className="bg-[#14141B] border border-white/10 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-white">{t.seedSamples}</h3>
                    <p className="text-xs text-zinc-400">
                      {lang === 'ar'
                        ? 'قاعدة البيانات فارغة حالياً؛ يمكنك نسخ المحتوى المعروض إلى Firestore بضغطة واحدة.'
                        : 'Your Firestore collections are currently empty. Seed sample reels and SEO guides with one click.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedSamples}
                    className="min-h-[42px] inline-flex items-center gap-2 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    <Database className="w-4 h-4" />
                    <span>{seeding ? t.loading : t.seedSamples}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Click Package Recharge */}
          {tab === 'packages' && (
            <div className="bg-[#14141B] border border-white/10 rounded-2xl p-5 space-y-5">
              <h3 className="text-base font-semibold text-white">{t.adminPackages}</h3>
              <form onSubmit={handleRecharge} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-zinc-400">{t.selectReelToRecharge}</label>
                  <select
                    value={selectedReelId}
                    onChange={(e) => setSelectedReelId(e.target.value)}
                    className="w-full min-h-[44px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white"
                  >
                    {firestoreReels.length === 0 ? (
                      <option value="">{t.allCaughtUp}</option>
                    ) : (
                      firestoreReels.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.productTitle} — @{r.authorUsername} ({(r.freeClicksRemaining ?? 0) + (r.paidClicksRemaining ?? 0)} {t.freeClicksLeft})
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="space-y-2">
                  <label className="text-xs text-zinc-400">{t.rechargeAmount}</label>
                  <div className="flex flex-wrap gap-2">
                    {[100, 500, 1000, 5000].map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setAddClicks(val)}
                        className={`min-h-[38px] px-4 rounded-xl text-xs font-mono font-semibold border transition-colors ${
                          addClicks === val
                            ? 'bg-[#10B981]/20 border-[#10B981] text-[#10B981]'
                            : 'bg-[#0B0B0F] border-white/10 text-zinc-300'
                        }`}
                      >
                        +{val}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min="1"
                    value={addClicks}
                    onChange={(e) => setAddClicks(Number(e.target.value))}
                    className="w-full sm:w-48 min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm font-mono text-white"
                  />
                </div>

                <button
                  type="submit"
                  disabled={recharging || firestoreReels.length === 0}
                  className="min-h-[44px] px-6 rounded-xl bg-[#10B981] hover:bg-emerald-600 disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {t.rechargeNow}
                </button>
              </form>
            </div>
          )}

          {/* Withdrawals */}
          {tab === 'withdrawals' && (
            <div className="space-y-3">
              {withdrawals.length === 0 ? (
                <p className="text-center text-sm text-zinc-400 py-12">{t.noWithdrawals}</p>
              ) : (
                withdrawals.map((w) => (
                  <div
                    key={w.id}
                    className="bg-[#14141B] border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white">
                        {w.userName} · <span className="text-zinc-400 font-normal">{w.userEmail}</span>
                      </p>
                      <p className="text-sm font-mono tabular-nums text-[#10B981]">
                        ${w.amountUsd.toFixed(2)} · {w.amountMad} MAD · {w.method}
                      </p>
                      <p className="text-xs text-zinc-300">{w.accountDetails}</p>
                      {w.proofImageUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxImg(w.proofImageUrl || null)}
                          className="text-xs text-[#FF3B5C] hover:underline"
                        >
                          {lang === 'ar' ? 'عرض الصورة المرفقة' : 'View Attached Image'}
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {w.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleWithdrawalDecision(w, 'approved')}
                            className="min-h-[38px] px-4 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-xs font-semibold text-white"
                          >
                            {t.approve}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleWithdrawalDecision(w, 'rejected')}
                            className="min-h-[38px] px-4 rounded-xl bg-[#FF3B5C]/20 hover:bg-[#FF3B5C]/30 text-xs font-semibold text-[#FF3B5C]"
                          >
                            {t.reject}
                          </button>
                        </>
                      ) : (
                        <span
                          className={`text-xs font-semibold ${
                            w.status === 'approved' ? 'text-[#10B981]' : 'text-[#FF3B5C]'
                          }`}
                        >
                          {w.status === 'approved' ? t.statusApproved : t.statusRejected}
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Member Chats */}
          {tab === 'chats' && (
            <div className="grid md:grid-cols-3 gap-4">
              <div className="bg-[#14141B] border border-white/10 rounded-2xl p-3 space-y-1.5 max-h-[460px] overflow-y-auto">
                {chatThreads.length === 0 ? (
                  <p className="text-xs text-zinc-500 text-center py-8">{t.allCaughtUp}</p>
                ) : (
                  chatThreads.map((th) => (
                    <button
                      key={th.userId}
                      type="button"
                      onClick={() => setSelectedThread(th)}
                      className={`w-full flex items-center gap-2.5 p-2.5 rounded-xl text-start transition-colors ${
                        selectedThread?.userId === th.userId
                          ? 'bg-[#FF3B5C]/20 text-white'
                          : 'hover:bg-white/5 text-zinc-200'
                      }`}
                    >
                      <img
                        src={th.userAvatar || '/src/assets/images/reel_tech_headphones_1797651175739.jpg'}
                        alt={th.userName}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold truncate">{th.userName}</p>
                        <p className="text-[11px] text-zinc-400 truncate">{th.lastMessage}</p>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="md:col-span-2">
                {selectedThread ? (
                  <SupportChat
                    threadUserId={selectedThread.userId}
                    threadUserName={selectedThread.userName}
                    threadUserEmail={selectedThread.userEmail}
                    threadUserAvatar={selectedThread.userAvatar}
                    currentUser={user}
                    senderRole={isSuperAdmin ? 'admin' : 'moderator'}
                    lang={lang}
                    onToast={onToast}
                  />
                ) : (
                  <div className="h-[460px] bg-[#14141B] border border-white/10 rounded-2xl flex items-center justify-center text-sm text-zinc-400">
                    {lang === 'ar' ? 'اختر محادثة من القائمة للرد' : 'Select a member chat to reply'}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Moderators (Super Admin ONLY) */}
          {tab === 'moderators' && isSuperAdmin && (
            <div className="space-y-5">
              <form
                onSubmit={handleAddModerator}
                className="bg-[#14141B] border border-white/10 rounded-2xl p-5 flex flex-col sm:flex-row gap-3"
              >
                <input
                  type="email"
                  dir="ltr"
                  required
                  value={newModEmail}
                  onChange={(e) => setNewModEmail(e.target.value)}
                  placeholder={t.moderatorEmail}
                  className="flex-1 min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white"
                />
                <input
                  type="text"
                  value={newModName}
                  onChange={(e) => setNewModName(e.target.value)}
                  placeholder={t.displayName}
                  className="sm:w-48 min-h-[42px] bg-[#0B0B0F] border border-white/10 rounded-xl px-3.5 text-sm text-white"
                />
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-sm font-semibold text-white whitespace-nowrap"
                >
                  {t.addModerator}
                </button>
              </form>

              <div className="bg-[#14141B] border border-white/10 rounded-2xl divide-y divide-white/10">
                <div className="p-4 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-white">{SUPER_ADMIN_EMAIL}</p>
                    <p className="text-xs text-[#10B981]">{t.superAdminBadge}</p>
                  </div>
                </div>
                {moderators.map((mod) => (
                  <div
                    key={mod.email}
                    className="p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-white">{mod.displayName || mod.email}</p>
                      <p className="text-xs text-zinc-400 font-mono">{mod.email}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleModerator(mod)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-medium ${
                          mod.active
                            ? 'bg-amber-400/15 text-amber-300'
                            : 'bg-[#10B981]/15 text-[#10B981]'
                        }`}
                      >
                        {mod.active ? t.suspendModerator : t.activateModerator}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteModerator(mod)}
                        aria-label={t.removeModerator}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-[#FF3B5C]/15 text-[#FF3B5C]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reports */}
          {tab === 'reports' && (
            <div className="space-y-3">
              {reports.length === 0 ? (
                <p className="text-center text-sm text-zinc-400 py-12">{t.allCaughtUp}</p>
              ) : (
                reports.map((r) => (
                  <div
                    key={r.id}
                    className="bg-[#14141B] border border-white/10 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-white">{r.reelTitle}</p>
                      <p className="text-xs text-[#FF3B5C]">{r.reason}</p>
                      <p className="text-xs text-zinc-400">
                        {r.reporterName} · {r.details}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleHideReel(r.reelId, true)}
                        className="min-h-[36px] px-3 rounded-lg bg-white/10 text-xs text-white inline-flex items-center gap-1"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>{t.hideReel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleHideReel(r.reelId, false)}
                        className="min-h-[36px] px-3 rounded-lg bg-white/10 text-xs text-zinc-300 inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{t.showReel}</span>
                      </button>
                      {r.status === 'open' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleReportStatus(r, 'resolved')}
                            className="min-h-[36px] px-3 rounded-lg bg-[#10B981] text-xs font-medium text-white"
                          >
                            {t.resolve}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReportStatus(r, 'dismissed')}
                            className="min-h-[36px] px-3 rounded-lg bg-white/10 text-xs text-zinc-300"
                          >
                            {t.dismiss}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Proof Image Lightbox */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-[120] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxImg(null)}
        >
          <img
            src={lightboxImg}
            alt="Proof"
            referrerPolicy="no-referrer"
            className="max-h-[85vh] max-w-[92vw] rounded-2xl border border-white/15 object-contain"
          />
        </div>
      )}
    </div>
  );
}
