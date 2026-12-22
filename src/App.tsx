import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
} from 'firebase/firestore';
import type {
  CartItem,
  Language,
  LegalDocType,
  NavTab,
  ReelPost,
  SeoGuide,
  ShopOrder,
  UserProfile,
} from './types';
import {
  db,
  handleFirestoreError,
  isSuperAdminEmail,
  OperationType,
  SHARE_APP_URL,
  testFirestoreConnection,
} from './lib/firebase';
import { SHOWCASE_REELS, SHOWCASE_SEO_GUIDES } from './data/showcaseContent';
import { getTranslations } from './lib/i18n';
import { updateDocumentSeo } from './lib/seoHead';
import {
  getCurrentSessionUser,
  logoutUser,
  subscribeAuth,
  updateStoredUserProfile,
} from './services/authService';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Toast, type ToastMessage } from './components/Toast';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { ReelsFeed } from './components/ReelsFeed';
import { SearchOverlay } from './components/SearchOverlay';
import { InAppBrowserModal } from './components/InAppBrowserModal';
import { CommentsDrawer } from './components/CommentsDrawer';
import { ReportModal } from './components/ReportModal';
import { PublishModal } from './components/PublishModal';
import { SeoGuidesView } from './components/SeoGuidesView';
import { LegalModal } from './components/LegalModal';
import { ProfileView } from './components/ProfileView';
import { AdminDashboard } from './components/AdminDashboard';
import { ShopView } from './components/ShopView';
import { ProductSheet } from './components/ProductSheet';
import { CartDrawer } from './components/CartDrawer';

const LOCAL_REELS_STORAGE_KEY = 'solvereels_local_reels_v1';

function readLocalReels(): ReelPost[] {
  try {
    const raw = localStorage.getItem(LOCAL_REELS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ReelPost[]) : [];
  } catch {
    return [];
  }
}

function writeLocalReels(list: ReelPost[]): void {
  try {
    localStorage.setItem(LOCAL_REELS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage unavailable
  }
}

function mergeReels(localList: ReelPost[], remoteList: ReelPost[]): ReelPost[] {
  const seen = new Set<string>();
  const merged: ReelPost[] = [];
  for (const r of [...localList, ...remoteList]) {
    if (!seen.has(r.id)) {
      seen.add(r.id);
      merged.push(r);
    }
  }
  return merged;
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('solvereels_lang');
      return saved === 'en' ? 'en' : 'ar';
    } catch {
      return 'ar';
    }
  });
  const t = getTranslations(lang);

  const [activeTab, setActiveTab] = useState<NavTab>('reels');
  const [selectedCountry, setSelectedCountry] = useState<string>('GLOBAL');
  const [searchOpen, setSearchOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);
  const [focusedReelId, setFocusedReelId] = useState<string | null>(null);
  const [publicUsername, setPublicUsername] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('profile');
    } catch {
      return null;
    }
  });

  // Auth & Role state (persisted in localStorage via authService)
  const [user, setUser] = useState<UserProfile | null>(() => getCurrentSessionUser());
  const isModeratorActive = user?.role === 'moderator';

  // Content state (local published reels merged with Firestore/showcase reels)
  const [localReels, setLocalReels] = useState<ReelPost[]>(() => readLocalReels());
  const [remoteReels, setRemoteReels] = useState<ReelPost[]>(SHOWCASE_REELS);
  const reels = useMemo(
    () => mergeReels(localReels, remoteReels),
    [localReels, remoteReels]
  );
  const [guides, setGuides] = useState<SeoGuide[]>(SHOWCASE_SEO_GUIDES);

  // Active modals
  const [browserOffer, setBrowserOffer] = useState<ReelPost | null>(null);
  const [commentsReel, setCommentsReel] = useState<ReelPost | null>(null);
  const [reportReel, setReportReel] = useState<ReelPost | null>(null);
  const [editingReel, setEditingReel] = useState<ReelPost | null>(null);
  const [productSheetReel, setProductSheetReel] = useState<ReelPost | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  // Shopping Cart & Orders (persisted in localStorage + Firestore orders)
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('solvereels_cart');
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [orders, setOrders] = useState<ShopOrder[]>(() => {
    try {
      const saved = localStorage.getItem('solvereels_orders');
      return saved ? (JSON.parse(saved) as ShopOrder[]) : [];
    } catch {
      return [];
    }
  });

  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    writeLocalReels(localReels);
  }, [localReels]);

  useEffect(() => {
    try {
      localStorage.setItem('solvereels_cart', JSON.stringify(cart));
    } catch {
      // Storage unavailable
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem('solvereels_orders', JSON.stringify(orders));
    } catch {
      // Storage unavailable
    }
  }, [orders]);

  const showToast = useCallback((text: string, tone: 'success' | 'error' | 'info' = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: Date.now(), text, tone });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Sync RTL/LTR direction & language
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('solvereels_lang', lang);
    } catch {
      // Storage unavailable
    }
    if (activeTab === 'reels') {
      updateDocumentSeo({
        title:
          lang === 'ar'
            ? 'SolveReels – فيديوهات قصيرة وعروض موثقة لصنّاع المحتوى'
            : 'SolveReels – Short Reels & Verified Creator Offers',
        description:
          lang === 'ar'
            ? 'اكتشف أفضل العروض والمنتجات الموثقة وأكواد الخصم الحصرية عبر فيديوهات قصيرة، وتعلم SEO واربح 1$ لكل 1000 مشاهدة.'
            : 'Discover verified offers, promo codes, SEO guides, and earn $1 per 1,000 views with SolveReels.',
      });
    }
  }, [lang, activeTab]);

  // If URL contains ?profile=username on initial load, jump to Profile view
  useEffect(() => {
    if (publicUsername) {
      setActiveTab('profile');
    }
  }, [publicUsername]);

  // Initial Firestore connectivity validation
  useEffect(() => {
    testFirestoreConnection();
  }, []);

  // Subscribe to authService session updates (keeps user signed in across refreshes & tabs)
  useEffect(() => {
    setUser(getCurrentSessionUser());
    return subscribeAuth((nextUser) => {
      setUser(nextUser);
    });
  }, []);

  // Load Reels from Firestore (with showcase fallback when DB is empty)
  useEffect(() => {
    const q = query(collection(db, 'reels'), orderBy('createdAt', 'desc'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setRemoteReels(SHOWCASE_REELS);
        } else {
          const live = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ReelPost, 'id'>) }))
            .filter((r) => !r.isHidden);
          setRemoteReels(live.length > 0 ? live : SHOWCASE_REELS);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reels');
        setRemoteReels(SHOWCASE_REELS);
      }
    );
    return unsub;
  }, []);

  // Load SEO Guides from Firestore
  useEffect(() => {
    const q = query(collection(db, 'seoGuides'), orderBy('publishedAt', 'desc'), limit(40));
    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setGuides(SHOWCASE_SEO_GUIDES);
        } else {
          setGuides(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SeoGuide, 'id'>) })));
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'seoGuides');
        setGuides(SHOWCASE_SEO_GUIDES);
      }
    );
    return unsub;
  }, []);

  const isSuperAdmin = isSuperAdminEmail(user?.email);
  const canAccessAdmin = isSuperAdmin || isModeratorActive;

  const filteredReels = useMemo(() => {
    if (selectedCountry === 'GLOBAL') return reels;
    return reels.filter((r) => r.country === selectedCountry || r.country === 'GLOBAL');
  }, [reels, selectedCountry]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const validPromoCodes = useMemo(
    () => reels.map((r) => r.promoCode || '').filter(Boolean),
    [reels]
  );

  const handleAddToCart = useCallback(
    (reel: ReelPost, variant?: string, quantity = 1) => {
      const resolvedVariant = variant ?? reel.variants?.[0];
      const key = `${reel.id}::${resolvedVariant || 'default'}`;
      const priceUsd = typeof reel.priceUsd === 'number' && reel.priceUsd > 0 ? reel.priceUsd : 29;
      setCart((prev) => {
        const existing = prev.find((it) => it.key === key);
        if (existing) {
          return prev.map((it) =>
            it.key === key
              ? { ...it, quantity: Math.min(99, it.quantity + quantity) }
              : it
          );
        }
        return [
          ...prev,
          {
            key,
            reelId: reel.id,
            title: reel.productTitle || reel.caption.slice(0, 50),
            image: reel.productImage || reel.posterUrl || '',
            priceUsd,
            originalPriceUsd: reel.originalPriceUsd,
            variant: resolvedVariant,
            quantity: Math.max(1, quantity),
            sellerName: reel.authorName,
            sellerUsername: reel.authorUsername,
            promoCode: reel.promoCode,
          },
        ];
      });
      showToast(t.addedToCart);
    },
    [showToast, t.addedToCart]
  );

  const handleUpdateCartQuantity = useCallback((key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => (it.key === key ? { ...it, quantity: it.quantity + delta } : it))
        .filter((it) => it.quantity > 0)
    );
  }, []);

  const handleRemoveCartItem = useCallback((key: string) => {
    setCart((prev) => prev.filter((it) => it.key !== key));
  }, []);

  const handleOrderPlaced = useCallback((order: ShopOrder) => {
    setOrders((prev) => [order, ...prev]);
    setCart([]);
  }, []);

  const handleSignIn = () => {
    setActiveTab('profile');
  };

  const handleSignOut = () => {
    logoutUser();
    setAdminOpen(false);
    setActiveTab('reels');
    showToast(lang === 'ar' ? 'تم تسجيل الخروج بنجاح' : 'Signed out', 'info');
  };

  const handleShareApp = async () => {
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'SolveReels',
          text:
            lang === 'ar'
              ? 'اكتشف تطبيق SolveReels للفيديوهات القصيرة والعروض الموثقة'
              : 'Check out SolveReels — short reels and verified offers',
          url: SHARE_APP_URL,
        });
      } else {
        await navigator.clipboard.writeText(SHARE_APP_URL);
      }
      showToast(t.appLinkCopied);
    } catch {
      try {
        await navigator.clipboard.writeText(SHARE_APP_URL);
        showToast(t.appLinkCopied);
      } catch {
        // Ignored safely
      }
    }
  };

  const handleCopyPromo = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // Clipboard fallback ignored safely
    }
    showToast(`${t.copied}: ${code}`);
  };

  const updateReelInState = useCallback(
    (reelId: string, updater: (r: ReelPost) => ReelPost) => {
      setLocalReels((prev) => prev.map((r) => (r.id === reelId ? updater(r) : r)));
      setRemoteReels((prev) => prev.map((r) => (r.id === reelId ? updater(r) : r)));
    },
    []
  );

  const handleToggleLike = async (reel: ReelPost) => {
    if (!user) {
      showToast(t.signInPrompt, 'info');
      setActiveTab('profile');
      return;
    }
    const alreadyLiked = reel.likedBy?.includes(user.uid);
    updateReelInState(reel.id, (r) => {
      const current = r.likedBy || [];
      return {
        ...r,
        likedBy: alreadyLiked ? current.filter((id) => id !== user.uid) : [...current, user.uid],
        likesCount: Math.max(0, r.likesCount + (alreadyLiked ? -1 : 1)),
      };
    });
    if (!reel.isShowcase && !reel.isLocal) {
      try {
        await updateDoc(doc(db, 'reels', reel.id), {
          likedBy: alreadyLiked ? arrayRemove(user.uid) : arrayUnion(user.uid),
          likesCount: increment(alreadyLiked ? -1 : 1),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`);
      }
    }
  };

  const handleToggleSave = async (reel: ReelPost) => {
    if (!user) {
      showToast(t.signInPrompt, 'info');
      setActiveTab('profile');
      return;
    }
    const alreadySaved = user.savedReelIds?.includes(reel.id);
    const updatedSaved = alreadySaved
      ? user.savedReelIds.filter((id) => id !== reel.id)
      : [...(user.savedReelIds || []), reel.id];

    updateStoredUserProfile(user.uid, { savedReelIds: updatedSaved }, lang);
    updateReelInState(reel.id, (r) => ({
      ...r,
      savesCount: Math.max(0, r.savesCount + (alreadySaved ? -1 : 1)),
    }));
    showToast(
      alreadySaved ? (lang === 'ar' ? 'تمت الإزالة من المحفوظات' : 'Removed from saved') : t.saved
    );

    if (!reel.isShowcase && !reel.isLocal) {
      try {
        await updateDoc(doc(db, 'reels', reel.id), {
          savesCount: increment(alreadySaved ? -1 : 1),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`);
      }
    }
  };

  const handleToggleFollow = async (creatorId: string) => {
    if (!user) {
      showToast(t.signInPrompt, 'info');
      setActiveTab('profile');
      return;
    }
    if (creatorId === user.uid) return;
    const isFollowing = user.followingIds?.includes(creatorId);
    const updated = isFollowing
      ? user.followingIds.filter((id) => id !== creatorId)
      : [...(user.followingIds || []), creatorId];

    updateStoredUserProfile(user.uid, { followingIds: updated }, lang);
    showToast(isFollowing ? (lang === 'ar' ? 'تم إلغاء المتابعة' : 'Unfollowed') : t.following);
  };

  // Guests and signed-in users can click links and increment clicks freely!
  const handleVisitOffer = async (reel: ReelPost) => {
    setBrowserOffer(reel);
    const freeLeft = Math.max(0, reel.freeClicksRemaining ?? 0);
    const paidLeft = Math.max(0, reel.paidClicksRemaining ?? 0);
    if (freeLeft + paidLeft <= 0) return;

    const nextFree = freeLeft > 0 ? freeLeft - 1 : 0;
    const nextPaid = freeLeft > 0 ? paidLeft : Math.max(0, paidLeft - 1);
    const shouldStayActive = nextFree + nextPaid > 0;

    updateReelInState(reel.id, (r) => ({
      ...r,
      freeClicksRemaining: nextFree,
      paidClicksRemaining: nextPaid,
      clicksUsed: (r.clicksUsed || 0) + 1,
      isBannerActive: shouldStayActive,
    }));

    if (!reel.isShowcase && !reel.isLocal) {
      try {
        await updateDoc(doc(db, 'reels', reel.id), {
          freeClicksRemaining: nextFree,
          paidClicksRemaining: nextPaid,
          clicksUsed: increment(1),
          isBannerActive: shouldStayActive,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`);
      }
    }
  };

  const handleRecordView = useCallback(
    async (reel: ReelPost) => {
      updateReelInState(reel.id, (r) => ({ ...r, viewsCount: (r.viewsCount || 0) + 1 }));
      if (!reel.isShowcase && !reel.isLocal) {
        try {
          await updateDoc(doc(db, 'reels', reel.id), { viewsCount: increment(1) });
        } catch {
          // Non-blocking view metric
        }
      }
    },
    [updateReelInState]
  );

  const handleUpdateUserProfile = async (updates: Partial<UserProfile>) => {
    if (!user) return;
    const res = updateStoredUserProfile(user.uid, updates, lang);
    if (!res.ok) {
      throw new Error(res.error || (lang === 'ar' ? 'تعذر تحديث الحساب.' : 'Could not update profile.'));
    }
    if (res.user) {
      setUser(res.user);
      // Keep author display name / username synced on user's local ads
      setLocalReels((prev) =>
        prev.map((r) =>
          r.authorId === res.user!.uid
            ? {
                ...r,
                authorName: res.user!.displayName,
                authorUsername: res.user!.username,
                authorAvatar: res.user!.photoURL,
              }
            : r
        )
      );
    }
  };

  const handleOpenCreatorProfile = (username: string) => {
    setPublicUsername(username);
    setActiveTab('profile');
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('profile', username);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // History update ignored safely
    }
  };

  const handleClearPublicProfile = () => {
    setPublicUsername(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('profile');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // History update ignored safely
    }
  };

  return (
    <ErrorBoundary>
      <div className="min-h-[100dvh] bg-[#0B0B0F] text-[#F5F5F7]">
        {/* Top Bar (Floating over Reels, sticky on other pages) */}
        {activeTab !== 'publish' && (
          <TopBar
            lang={lang}
            selectedCountry={selectedCountry}
            onSelectCountry={setSelectedCountry}
            onOpenSearch={() => setSearchOpen(true)}
            onShareApp={handleShareApp}
            onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
            cartCount={cartCount}
            onOpenCart={() => setCartOpen(true)}
            floatingOverVideo={activeTab === 'reels'}
          />
        )}

        {/* Active View */}
        <main>
          {activeTab === 'reels' && (
            <div className="lg:ps-[220px]">
              <ReelsFeed
                reels={filteredReels}
                user={user}
                lang={lang}
                focusedReelId={focusedReelId}
                onClearFocusedReel={() => setFocusedReelId(null)}
                onToggleLike={handleToggleLike}
                onToggleSave={handleToggleSave}
                onToggleFollow={handleToggleFollow}
                onOpenComments={setCommentsReel}
                onOpenReport={setReportReel}
                onVisitOffer={handleVisitOffer}
                onOpenProduct={setProductSheetReel}
                onCopyPromo={handleCopyPromo}
                onOpenCreatorProfile={handleOpenCreatorProfile}
                onRecordView={handleRecordView}
                onResetCountryFilter={() => setSelectedCountry('GLOBAL')}
                canManageAll={canAccessAdmin}
              />
            </div>
          )}

          {activeTab === 'shop' && (
            <ShopView
              reels={filteredReels}
              lang={lang}
              cartCount={cartCount}
              onSelectProduct={setProductSheetReel}
              onQuickAddToCart={(reel) => handleAddToCart(reel)}
              onWatchReel={(id) => {
                setFocusedReelId(id);
                setActiveTab('reels');
              }}
              onOpenCart={() => setCartOpen(true)}
            />
          )}

          {activeTab === 'seo' && (
            <SeoGuidesView
              guides={guides}
              lang={lang}
              user={user}
              canManageGuides={canAccessAdmin}
              onOpenLegal={setLegalDoc}
              onGuideViewDelta={(id) =>
                setGuides((prev) =>
                  prev.map((g) => (g.id === id ? { ...g, viewsCount: g.viewsCount + 1 } : g))
                )
              }
              onGuidesChanged={(guide, action) => {
                setGuides((prev) =>
                  action === 'add'
                    ? [guide, ...prev.filter((g) => !g.isShowcase)]
                    : prev.filter((g) => g.id !== guide.id)
                );
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'publish' && (
            <PublishModal
              lang={lang}
              user={user}
              editingReel={editingReel}
              onRequireAuth={handleSignIn}
              onPublished={(saved) => {
                if (saved.isLocal) {
                  setLocalReels((prev) => {
                    const exists = prev.some((r) => r.id === saved.id);
                    return exists
                      ? prev.map((r) => (r.id === saved.id ? saved : r))
                      : [saved, ...prev];
                  });
                } else {
                  setRemoteReels((prev) => {
                    const withoutShowcase = prev.filter((r) => !r.isShowcase);
                    const exists = withoutShowcase.some((r) => r.id === saved.id);
                    return exists
                      ? withoutShowcase.map((r) => (r.id === saved.id ? saved : r))
                      : [saved, ...withoutShowcase];
                  });
                }
                setEditingReel(null);
                setFocusedReelId(saved.id);
                setActiveTab('reels');
              }}
              onCancel={() => {
                setEditingReel(null);
                setActiveTab('reels');
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              lang={lang}
              user={user}
              reels={reels}
              publicUsername={publicUsername}
              canAccessAdmin={canAccessAdmin}
              isSuperAdmin={isSuperAdmin}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onUpdateUserProfile={handleUpdateUserProfile}
              onEditReel={(reel) => {
                setEditingReel(reel);
                setActiveTab('publish');
              }}
              onDeleteReelLocal={(id) => {
                setLocalReels((prev) => prev.filter((r) => r.id !== id));
                setRemoteReels((prev) => prev.filter((r) => r.id !== id));
              }}
              onOpenReelInFeed={(id) => {
                handleClearPublicProfile();
                setFocusedReelId(id);
                setActiveTab('reels');
              }}
              onClearPublicProfile={handleClearPublicProfile}
              onOpenAdmin={() => setAdminOpen(true)}
              onOpenLegal={setLegalDoc}
              onToast={showToast}
            />
          )}
        </main>

        {/* Bottom Nav (mobile) / Side Rail (desktop) */}
        <BottomNav
          lang={lang}
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (tab !== 'profile') handleClearPublicProfile();
            if (tab !== 'publish') setEditingReel(null);
            setActiveTab(tab);
          }}
          user={user}
          canAccessAdmin={canAccessAdmin}
          onOpenAdmin={() => setAdminOpen(true)}
          onOpenLegal={setLegalDoc}
        />

        {/* Overlays & Modals */}
        <SearchOverlay
          open={searchOpen}
          reels={reels}
          lang={lang}
          onClose={() => setSearchOpen(false)}
          onSelectReel={(id) => {
            setSelectedCountry('GLOBAL');
            setFocusedReelId(id);
            setActiveTab('reels');
          }}
        />

        <InAppBrowserModal
          url={browserOffer?.productUrl || null}
          title={browserOffer?.productTitle}
          promoCode={browserOffer?.promoCode}
          lang={lang}
          onClose={() => setBrowserOffer(null)}
          onCopyPromo={handleCopyPromo}
        />

        <CommentsDrawer
          reel={commentsReel}
          user={user}
          lang={lang}
          onClose={() => setCommentsReel(null)}
          onRequireAuth={() => {
            setCommentsReel(null);
            setActiveTab('profile');
          }}
          onCommentCountDelta={(reelId, delta) =>
            updateReelInState(reelId, (r) => ({
              ...r,
              commentsCount: Math.max(0, r.commentsCount + delta),
            }))
          }
        />

        <ReportModal
          reel={reportReel}
          user={user}
          lang={lang}
          onClose={() => setReportReel(null)}
          onSubmitted={(msg) => showToast(msg)}
        />

        <LegalModal docType={legalDoc} lang={lang} onClose={() => setLegalDoc(null)} />

        {user && canAccessAdmin && (
          <AdminDashboard
            open={adminOpen}
            lang={lang}
            user={user}
            isSuperAdmin={isSuperAdmin}
            reels={reels}
            onClose={() => setAdminOpen(false)}
            onToast={showToast}
          />
        )}

        <ProductSheet
          reel={productSheetReel}
          lang={lang}
          onClose={() => setProductSheetReel(null)}
          onAddToCart={(reel, variant, qty) => {
            handleAddToCart(reel, variant, qty);
            setProductSheetReel(null);
          }}
          onBuyNow={(reel, variant, qty) => {
            handleAddToCart(reel, variant, qty);
            setProductSheetReel(null);
            setCartOpen(true);
          }}
          onVisitExternalOffer={handleVisitOffer}
          onWatchReel={(id) => {
            setFocusedReelId(id);
            setActiveTab('reels');
          }}
          onCopyPromo={handleCopyPromo}
        />

        <CartDrawer
          open={cartOpen}
          lang={lang}
          user={user}
          items={cart}
          orders={orders}
          validPromoCodes={validPromoCodes}
          onClose={() => setCartOpen(false)}
          onUpdateQuantity={handleUpdateCartQuantity}
          onRemoveItem={handleRemoveCartItem}
          onOrderPlaced={handleOrderPlaced}
          onBrowseShop={() => setActiveTab('shop')}
          onToast={showToast}
        />

        <Toast toast={toast} />
      </div>
    </ErrorBoundary>
  );
}
