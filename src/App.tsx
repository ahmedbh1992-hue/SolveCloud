import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import type {
  CartItem,
  EscrowChat,
  Language,
  LegalDocType,
  LocationFilter,
  NavTab,
  PriceVoteOption,
  ReelPost,
  SeoGuide,
  ShopOrder,
  TrendItem,
  UserProfile,
} from './types';
import {
  db,
  handleFirestoreError,
  OperationType,
  SHARE_APP_URL,
} from './lib/firebase';
import { sanitizeExternalUrl } from './lib/linkVerifier';
import { SHOWCASE_REELS, SHOWCASE_SEO_GUIDES } from './data/showcaseContent';
import {
  DEFAULT_LOCATION_FILTER,
  formatReelLocation,
  matchesLocationFilter,
} from './data/locations';
import {
  fetchViewerCountryCode,
  inferCountryFromBrowser,
  resolveSafeCountryCode,
} from './lib/countries';
import {
  detectExactGpsLocation,
  detectUserLocation,
  formatDetectedGeoLabel,
  readCachedAutoGeo,
  readSavedManualLocation,
  saveManualLocation,
  type DetectedGeoInfo,
} from './lib/geoDetect';
import {
  initVignetteSession,
  isBioSearchEntry,
  markFirstOfferSheetOpened,
  runVignetteIfAllowed,
  setOfferSheetOpenFlag,
  suppressVignetteBriefly,
} from './lib/monetagVignette';
import { getTranslations } from './lib/i18n';
import { updateDocumentSeo } from './lib/seoHead';
import {
  applyRemoteUserPatch,
  getCurrentSessionUser,
  logoutUser,
  subscribeAuth,
  updateStoredUserProfile,
} from './services/authService';
import {
  hasAdminAccess,
  isOwnerUser,
  isPrimaryOwnerIdentity,
} from './lib/roles';
import {
  canViewerSeeReel,
  getReelClickLimit,
  getReelClicks,
  isBannerActive,
  isReelOwner,
  isReelPaused,
  isReelPending,
  isReelRejected,
} from './lib/reelStatus';
import {
  ensureReelsHaveDealCodes,
  isDealCodeTaken,
  normalizeDealCode,
} from './lib/dealCode';
import {
  buildDealPath,
  buildDealSeoDescription,
  buildDealSeoTitle,
  buildDealShareUrl,
  buildDealSlug,
  buildVideoObjectJsonLd,
  findReelByIdOrSlug,
  parseDealRouteFromPathname,
  resolveDealSeoThumbnail,
} from './lib/dealSeo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Toast, type ToastMessage } from './components/Toast';
import { TopBar } from './components/TopBar';
import { BottomNav } from './components/BottomNav';
import { ReelsFeed } from './components/ReelsFeed';
import { SearchOverlay } from './components/SearchOverlay';
import { CommentsDrawer } from './components/CommentsDrawer';
import { ReportModal } from './components/ReportModal';
import { PublishModal } from './components/PublishModal';
import { SeoGuidesView } from './components/SeoGuidesView';
import { LegalModal } from './components/LegalModal';
import { ProfileView } from './components/ProfileView';
import { AdminPanel } from './components/AdminPanel';
import { ShopView } from './components/ShopView';
import { NearbyFloatingBar } from './components/NearbyFloatingBar';
import { ProductSheet } from './components/ProductSheet';
import { formatPriceDisplay } from './lib/price';
import { OfferDetailsSheet } from './components/OfferDetailsSheet';
import { DealSeoPage } from './components/DealSeoPage';
import { TrendsView } from './components/TrendsView';
import { SEED_TRENDS } from './data/seedTrends';
import {
  deleteTrendItem,
  mergeMissingSeedTrends,
  saveTrendItem,
  seedDefaultTrendsToFirestore,
  sortTrends,
  subscribeTrends,
  trackTrendMetric,
} from './services/trendService';
import { EscrowChatModal } from './components/EscrowChatModal';
import { CartDrawer } from './components/CartDrawer';
import { SettingsModal } from './components/SettingsModal';

const LOCAL_REELS_STORAGE_KEY = 'solvereels_local_reels_v1';
const OFFER_CLICK_COOLDOWN_KEY = 'solvereels_offer_clicks_v1';
const OFFER_CLICK_COOLDOWN_MS = 60_000;
const PRICE_VOTES_STORAGE_KEY = 'solvereels_price_votes_v1';

function readUserPriceVotes(): Record<string, PriceVoteOption> {
  try {
    const raw = localStorage.getItem(PRICE_VOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, PriceVoteOption>)
      : {};
  } catch {
    return {};
  }
}

function writeUserPriceVotes(map: Record<string, PriceVoteOption>): void {
  try {
    localStorage.setItem(PRICE_VOTES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Storage unavailable
  }
}

function readClickTimestamps(): Record<string, number> {
  try {
    const raw = localStorage.getItem(OFFER_CLICK_COOLDOWN_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeClickTimestamps(map: Record<string, number>): void {
  try {
    localStorage.setItem(OFFER_CLICK_COOLDOWN_KEY, JSON.stringify(map));
  } catch {
    // Storage unavailable
  }
}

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
      return saved === 'ar' ? 'ar' : 'en';
    } catch {
      return 'en';
    }
  });
  const t = getTranslations(lang);

  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    try {
      if (/^\/trends\/?$/i.test(window.location.pathname)) return 'trends';
    } catch {
      // Ignore location read errors
    }
    return 'reels';
  });
  const [trends, setTrends] = useState<TrendItem[]>(SEED_TRENDS);
  const [trendsSource, setTrendsSource] = useState<'firestore' | 'seed' | 'local'>('seed');
  const [nearbyViewMode, setNearbyViewMode] = useState<'reels' | 'grid'>('reels');
  const [locationFilter, setLocationFilter] = useState<LocationFilter>(
    () => readSavedManualLocation() ?? DEFAULT_LOCATION_FILTER
  );
  const [detectedGeo, setDetectedGeo] = useState<DetectedGeoInfo | null>(
    () => readCachedAutoGeo()
  );
  const [gpsLoading, setGpsLoading] = useState(false);
  const hasManualLocationRef = useRef<boolean>(readSavedManualLocation() !== null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [lastSearchCode, setLastSearchCode] = useState<string | null>(null);
  const bioEntryRef = useRef<boolean>(isBioSearchEntry());
  const [bioSearchPulse, setBioSearchPulse] = useState<boolean>(() => bioEntryRef.current);
  const [bioSearchHintVisible, setBioSearchHintVisible] = useState<boolean>(
    () => bioEntryRef.current
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [activeEscrowChat, setActiveEscrowChat] = useState<EscrowChat | null>(null);
  const escrowOpeningRef = useRef(false);
  const viewerCountryRef = useRef<string>(inferCountryFromBrowser());
  const [legalDoc, setLegalDoc] = useState<LegalDocType | null>(null);

  const handleChangeLocation = useCallback((next: LocationFilter) => {
    hasManualLocationRef.current = true;
    setLocationFilter(next);
    saveManualLocation(next);
  }, []);

  useEffect(() => {
    let active = true;
    fetchViewerCountryCode().then((code) => {
      if (active && code) viewerCountryRef.current = code;
    });

    detectUserLocation().then((geo) => {
      if (!active) return;
      setDetectedGeo(geo);
      if (geo.country && geo.country !== 'GLOBAL') {
        viewerCountryRef.current = geo.country;
        // Auto-apply detected country/city on first visit only if no manual override is saved
        if (!hasManualLocationRef.current && !readSavedManualLocation()) {
          setLocationFilter({
            country: geo.country,
            city: geo.city,
            neighborhood: geo.neighborhood,
          });
        }
      }
    });

    return () => {
      active = false;
    };
  }, []);

  // Auto-stop the bio-link search pulse after 3 seconds
  useEffect(() => {
    if (!bioSearchPulse) return;
    const timer = window.setTimeout(() => setBioSearchPulse(false), 3000);
    return () => window.clearTimeout(timer);
  }, [bioSearchPulse]);

  // Dismiss bio-link search tooltip & pulse immediately when user starts typing
  useEffect(() => {
    if (!bioSearchHintVisible && !bioSearchPulse) return;
    const dismissOnType = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter') {
        setBioSearchPulse(false);
        setBioSearchHintVisible(false);
      }
    };
    window.addEventListener('keydown', dismissOnType);
    return () => window.removeEventListener('keydown', dismissOnType);
  }, [bioSearchHintVisible, bioSearchPulse]);
  const [focusedReelId, setFocusedReelId] = useState<string | null>(null);
  const [dealRouteParam, setDealRouteParam] = useState<string | null>(() => {
    try {
      return parseDealRouteFromPathname(window.location.pathname);
    } catch {
      return null;
    }
  });
  const [publicUsername, setPublicUsername] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('profile');
    } catch {
      return null;
    }
  });

  // Sync /deal/:idOrSlug and /trends with browser Back / Forward navigation
  useEffect(() => {
    const onPopState = () => {
      try {
        const path = window.location.pathname;
        setDealRouteParam(parseDealRouteFromPathname(path));
        if (/^\/trends\/?$/i.test(path)) {
          setActiveTab('trends');
        } else if (path === '/' || path === '') {
          setActiveTab((prev) => (prev === 'trends' ? 'reels' : prev));
        }
      } catch {
        setDealRouteParam(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Subscribe to Firestore `trends` collection (falls back cleanly to local/seed data)
  useEffect(() => {
    return subscribeTrends((items, source) => {
      setTrends(items);
      setTrendsSource(source);
    });
  }, []);

  // Auth & Role state (persisted in localStorage via authService)
  const [user, setUser] = useState<UserProfile | null>(() => getCurrentSessionUser());

  // Content state (local published reels merged with Firestore/showcase reels)
  const [localReels, setLocalReels] = useState<ReelPost[]>(() => readLocalReels());
  const [remoteReels, setRemoteReels] = useState<ReelPost[]>(SHOWCASE_REELS);
  const [reelsLoaded, setReelsLoaded] = useState(false);
  const deepLinkDoneRef = useRef(false);
  const reels = useMemo(
    () => ensureReelsHaveDealCodes(mergeReels(localReels, remoteReels)),
    [localReels, remoteReels]
  );
  const existingDealCodes = useMemo(
    () => reels.map((r) => r.dealCode || '').filter(Boolean),
    [reels]
  );
  const [guides, setGuides] = useState<SeoGuide[]>(SHOWCASE_SEO_GUIDES);

  // Active modals
  const [commentsReel, setCommentsReel] = useState<ReelPost | null>(null);
  const [reportReel, setReportReel] = useState<ReelPost | null>(null);
  const [editingReel, setEditingReel] = useState<ReelPost | null>(null);
  const [offerSheetReelId, setOfferSheetReelId] = useState<string | null>(null);
  const [productSheetReel, setProductSheetReel] = useState<ReelPost | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const clickCooldownRef = useRef<Record<string, number>>(readClickTimestamps());
  const sessionClickRef = useRef<Record<string, number>>({});
  const vignetteGuardsRef = useRef({
    isSearching: false,
    isOfferSheetOpen: false,
    isOtherModalOpen: false,
  });
  const [userPriceVotes, setUserPriceVotes] = useState<Record<string, PriceVoteOption>>(
    () => readUserPriceVotes()
  );
  const userPriceVotesRef = useRef<Record<string, PriceVoteOption>>(userPriceVotes);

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

  const handleDetectExactGps = useCallback(async () => {
    if (gpsLoading) return;
    setGpsLoading(true);
    try {
      const geo = await detectExactGpsLocation();
      setDetectedGeo(geo);
      if (geo.country && geo.country !== 'GLOBAL') {
        viewerCountryRef.current = geo.country;
        handleChangeLocation({
          country: geo.country,
          city: geo.city,
          neighborhood: geo.neighborhood,
        });
        const label = formatDetectedGeoLabel(geo, lang);
        showToast(
          lang === 'ar'
            ? `تم تحديث موقعك بدقة: ${label}`
            : `Location refined: ${label}`,
          'success'
        );
      } else {
        showToast(
          lang === 'ar'
            ? 'تعذر تحديد مدينتك بدقة حالياً.'
            : 'Could not determine your exact city right now.',
          'info'
        );
      }
    } catch {
      showToast(
        lang === 'ar'
          ? 'لم يتم السماح بالوصول إلى GPS أو تعذر تحديد الموقع.'
          : 'GPS access was denied or location could not be detected.',
        'error'
      );
    } finally {
      setGpsLoading(false);
    }
  }, [gpsLoading, handleChangeLocation, lang, showToast]);

  // Sync RTL/LTR direction & language (also restores Home WebApplication JSON-LD when leaving deal pages)
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('solvereels_lang', lang);
    } catch {
      // Storage unavailable
    }
    if (!dealRouteParam && !offerSheetReelId && activeTab === 'trends') {
      const trendsUrl =
        typeof window !== 'undefined' && window.location?.origin
          ? `${window.location.origin}/trends`
          : undefined;
      updateDocumentSeo({
        title:
          lang === 'ar'
            ? 'المنتجات الرائجة | همزات وصفقات – HotDeals'
            : 'Trending Products & Evergreen Deals | HotDeals',
        description:
          lang === 'ar'
            ? 'استكشف أكثر المنتجات طلباً وبحثاً بشكل مستمر مع روابط مقارنة سريعة عبر Amazon وAliExpress وJumia ومقاطع فيديو حقيقية على همزات وصفقات.'
            : 'Discover evergreen trending products with quick price comparison links across Amazon, AliExpress, and Jumia plus linked deal videos on HotDeals.',
        type: 'website',
        canonicalUrl: trendsUrl,
      });
    } else if (!dealRouteParam && !offerSheetReelId && activeTab === 'reels') {
      const homeUrl =
        typeof window !== 'undefined' && window.location?.origin
          ? `${window.location.origin}/`
          : undefined;
      updateDocumentSeo({
        title:
          lang === 'ar'
            ? 'همزات وصفقات – HotDeals | فيديوهات قصيرة وعروض موثقة'
            : 'HotDeals – Short Reels & Verified Creator Offers',
        description:
          lang === 'ar'
            ? 'اكتشف أفضل العروض والمنتجات الموثقة وأكواد الخصم الحصرية عبر فيديوهات قصيرة، وتعلم SEO واربح 1$ لكل 1000 مشاهدة على همزات وصفقات.'
            : 'Discover verified offers, promo codes, SEO guides, and earn $1 per 1,000 views with HotDeals.',
        type: 'website',
        canonicalUrl: homeUrl,
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: 'همزات وصفقات | HotDeals',
          applicationCategory: 'MultimediaApplication',
          operatingSystem: 'All',
          description:
            'Short-form vertical video platform featuring verified offer links, promo codes, SEO guides, and creator earnings.',
          offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
          },
        },
      });
    }
  }, [lang, activeTab, dealRouteParam, offerSheetReelId]);

  // If URL contains ?profile=username on initial load, jump to Profile view
  useEffect(() => {
    if (publicUsername) {
      setActiveTab('profile');
    }
  }, [publicUsername]);

  // Subscribe to authService session updates (keeps user signed in across refreshes & tabs)
  useEffect(() => {
    setUser(getCurrentSessionUser());
    return subscribeAuth((nextUser) => {
      setUser(nextUser);
    });
  }, []);

  // Real-time role/status sync for the currently signed-in user via Firestore onSnapshot
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) return;
        const remote = snap.data() as Partial<UserProfile>;
        const targetIsOwner =
          isPrimaryOwnerIdentity(user) || isPrimaryOwnerIdentity({ ...remote, uid });

        const effectiveRole: UserProfile['role'] = targetIsOwner
          ? 'owner'
          : remote.role && remote.role !== 'owner'
          ? remote.role
          : user.role === 'owner'
          ? 'owner'
          : remote.role || 'user';
        const effectiveSuperAdmin = targetIsOwner ? true : false;
        const effectiveBanned = targetIsOwner ? false : Boolean(remote.isBanned);
        const effectiveVerified = targetIsOwner
          ? true
          : remote.isVerified !== undefined
          ? Boolean(remote.isVerified)
          : Boolean(user.isVerified);

        const patched = applyRemoteUserPatch(uid, {
          role: effectiveRole,
          isSuperAdmin: effectiveSuperAdmin,
          isBanned: effectiveBanned,
          isVerified: effectiveVerified,
          email: remote.email,
        });

        setUser((prev) => {
          if (!prev || prev.uid !== uid) return prev;
          const prevHadAdmin = hasAdminAccess(prev);
          const nextUser: UserProfile = {
            ...prev,
            ...(patched || {}),
            role: effectiveRole,
            isSuperAdmin: effectiveSuperAdmin,
            isBanned: effectiveBanned,
            isVerified: effectiveVerified,
          };
          const nextHasAdmin = hasAdminAccess(nextUser);

          if (!targetIsOwner && effectiveBanned && !prev.isBanned) {
            setAdminOpen(false);
            window.setTimeout(() => {
              logoutUser();
              showToast(
                lang === 'ar'
                  ? 'تم حظر هذا الحساب من قبل الإدارة.'
                  : 'This account has been banned by an administrator.',
                'error'
              );
            }, 0);
            return prev;
          }

          if (
            prev.role !== nextUser.role ||
            Boolean(prev.isSuperAdmin) !== Boolean(nextUser.isSuperAdmin) ||
            Boolean(prev.isVerified) !== Boolean(nextUser.isVerified) ||
            Boolean(prev.isBanned) !== Boolean(nextUser.isBanned)
          ) {
            if (prevHadAdmin && !nextHasAdmin) {
              setAdminOpen(false);
              window.setTimeout(() => {
                showToast(
                  lang === 'ar'
                    ? 'تمت إزالة صلاحية الأدمن من حسابك.'
                    : 'Admin access has been removed from your account.',
                  'info'
                );
              }, 0);
            } else if (!prevHadAdmin && nextHasAdmin) {
              window.setTimeout(() => {
                showToast(
                  lang === 'ar'
                    ? 'تمت ترقية حسابك إلى أدمن! يمكنك الآن فتح لوحة التحكم.'
                    : 'Your account was promoted to Admin! You can now open the Admin Panel.',
                  'success'
                );
              }, 0);
            }
            return nextUser;
          }
          return prev;
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, lang, showToast]);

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
        setReelsLoaded(true);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'reels');
        setRemoteReels(SHOWCASE_REELS);
        setReelsLoaded(true);
      }
    );
    return unsub;
  }, []);

  // Support deep links (?deal=ID or ?code=101) — jumps directly to matching offer card
  useEffect(() => {
    if (deepLinkDoneRef.current) return;
    if (dealRouteParam) {
      deepLinkDoneRef.current = true;
      return;
    }
    let dealIdParam = '';
    let codeParam = '';
    try {
      const params = new URLSearchParams(window.location.search);
      dealIdParam = (params.get('deal') || '').trim();
      codeParam = normalizeDealCode(params.get('code') || '');
    } catch {
      return;
    }
    if (!dealIdParam && !codeParam) {
      deepLinkDoneRef.current = true;
      return;
    }
    const target = reels.find((r) => {
      if (dealIdParam && r.id === dealIdParam) return true;
      if (codeParam && normalizeDealCode(r.dealCode) === codeParam) return true;
      return false;
    });
    if (target) {
      deepLinkDoneRef.current = true;
      setPublicUsername(null);
      setLocationFilter(DEFAULT_LOCATION_FILTER);
      setActiveTab('reels');
      setOfferSheetReelId(null);
      setLastSearchCode(null);
      setFocusedReelId(target.id);
    } else if (reelsLoaded) {
      deepLinkDoneRef.current = true;
    }
  }, [reels, reelsLoaded, dealRouteParam]);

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

  const isSuperAdmin = isOwnerUser(user);
  const canAccessAdmin = hasAdminAccess(user);

  const visibleReels = useMemo(
    () => reels.filter((r) => canViewerSeeReel(r, user, canAccessAdmin)),
    [reels, user, canAccessAdmin]
  );

  const filteredReels = useMemo(() => {
    const strict = visibleReels.filter((r) => matchesLocationFilter(r, locationFilter));
    // Avoid a blank Reels landing screen when auto-detected city has no reels yet
    if (strict.length === 0 && !hasManualLocationRef.current && locationFilter.country !== 'GLOBAL') {
      return visibleReels;
    }
    return strict;
  }, [visibleReels, locationFilter]);

  const isLocationFiltered = locationFilter.country !== 'GLOBAL';
  const activeLocationLabel = formatReelLocation(locationFilter, lang);

  // Nearby vertical Reels feed data: strictly filtered by detected/selected city or area
  // when matches exist, with a graceful nearest-first fallback so the feed is never blank.
  const nearbyFeedData = useMemo(() => {
    if (!isLocationFiltered || locationFilter.country === 'GLOBAL') {
      return {
        reels: visibleReels,
        localCount: visibleReels.length,
        usingFallback: false,
      };
    }

    const activeCountry = locationFilter.country;
    const activeCity = locationFilter.city || 'ALL';
    const activeNeighborhood = locationFilter.neighborhood || 'ALL';
    const localThreshold = activeCity !== 'ALL' ? 2 : 1;

    const scored = visibleReels.map((reel, idx) => {
      const rc = reel.country || 'GLOBAL';
      let score = 0;
      if (rc === activeCountry) {
        if (
          activeCity !== 'ALL' &&
          activeNeighborhood !== 'ALL' &&
          reel.city === activeCity &&
          reel.neighborhood === activeNeighborhood
        ) {
          score = 3;
        } else if (activeCity !== 'ALL' && reel.city === activeCity) {
          score = 2;
        } else {
          score = 1;
        }
      }
      return { reel, score, idx };
    });

    scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
    const localMatches = scored.filter((item) => item.score >= localThreshold).map((item) => item.reel);

    if (localMatches.length > 0) {
      return {
        reels: localMatches,
        localCount: localMatches.length,
        usingFallback: false,
      };
    }

    return {
      reels: scored.map((item) => item.reel),
      localCount: 0,
      usingFallback: true,
    };
  }, [visibleReels, locationFilter, isLocationFiltered]);

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const validPromoCodes = useMemo(
    () => reels.map((r) => r.promoCode || '').filter(Boolean),
    [reels]
  );

  const offerSheetReel = useMemo(
    () => (offerSheetReelId ? reels.find((r) => r.id === offerSheetReelId) || null : null),
    [reels, offerSheetReelId]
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
          title: t.brand,
          text:
            lang === 'ar'
              ? 'اكتشف تطبيق همزات وصفقات للفيديوهات القصيرة والعروض الموثقة'
              : 'Check out HotDeals — short reels and verified offers',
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
    suppressVignetteBriefly(15000);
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

  const handlePriceVote = useCallback(
    async (reel: ReelPost, vote: PriceVoteOption) => {
      const prevVote = userPriceVotesRef.current[reel.id] || null;
      if (prevVote === vote) return;

      const nextMap: Record<string, PriceVoteOption> = {
        ...userPriceVotesRef.current,
        [reel.id]: vote,
      };
      userPriceVotesRef.current = nextMap;
      setUserPriceVotes(nextMap);
      writeUserPriceVotes(nextMap);

      updateReelInState(reel.id, (r) => {
        const cur = r.priceVotes || { deal: 0, fair: 0, high: 0 };
        const updated = {
          deal: Math.max(0, Number(cur.deal) || 0),
          fair: Math.max(0, Number(cur.fair) || 0),
          high: Math.max(0, Number(cur.high) || 0),
        };
        if (prevVote) updated[prevVote] = Math.max(0, updated[prevVote] - 1);
        updated[vote] += 1;
        return { ...r, priceVotes: updated };
      });

      if (!reel.isShowcase && !reel.isLocal) {
        try {
          const payload: Record<string, unknown> = {
            [`priceVotes.${vote}`]: increment(1),
          };
          if (prevVote) {
            payload[`priceVotes.${prevVote}`] = increment(-1);
          }
          await updateDoc(doc(db, 'reels', reel.id), payload);
        } catch {
          // Keep optimistic local vote if guest writes are restricted
        }
      }
    },
    [updateReelInState]
  );

  const handleToggleFollow = async (creatorId: string) => {
    if (!user) {
      showToast(t.signInPrompt, 'info');
      setActiveTab('profile');
      return;
    }
    if (!creatorId || creatorId === user.uid) return;
    const currentFollowing = Array.isArray(user.followingIds) ? user.followingIds : [];
    const isFollowing = currentFollowing.includes(creatorId);
    const updated = isFollowing
      ? currentFollowing.filter((id) => id !== creatorId)
      : [...currentFollowing, creatorId];

    // Optimistically update React state + localStorage
    setUser((prev) =>
      prev
        ? {
            ...prev,
            followingIds: updated,
            followingCount: updated.length,
          }
        : prev
    );
    updateStoredUserProfile(
      user.uid,
      { followingIds: updated, followingCount: updated.length },
      lang
    );

    // Sync follower/following counts in Firestore
    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          followingIds: updated,
          followingCount: updated.length,
          updatedAt: Date.now(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }

    if (!creatorId.startsWith('orphan_')) {
      try {
        await setDoc(
          doc(db, 'users', creatorId),
          {
            followersCount: increment(isFollowing ? -1 : 1),
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${creatorId}`);
      }
    }

    showToast(isFollowing ? (lang === 'ar' ? 'تم إلغاء المتابعة' : 'Unfollowed') : t.following);
  };

  // Enforce bannerActive + clickLimit (auto-deactivating when clicks reach clickLimit),
  // increment clicks & clicksByCountry[countryCode] ONLY when triggered from Visit Link
  // with rapid-duplicate prevention in the same session, then open external URL.
  const handleVisitOffer = (
    reel: ReelPost,
    openInNewTab = true,
    recordClick = false
  ) => {
    suppressVignetteBriefly(15000);
    const safeUrl = sanitizeExternalUrl(reel.productUrl || '');
    if (!safeUrl) {
      showToast(
        lang === 'ar' ? 'هذا الرابط غير صالح أو غير آمن.' : 'This offer link is invalid or unsafe.',
        'error'
      );
      return;
    }

    const clickLimit = getReelClickLimit(reel);
    const currentClicks = getReelClicks(reel);
    if (!isBannerActive(reel)) {
      const owner = isReelOwner(reel, user);
      showToast(
        owner
          ? lang === 'ar'
            ? `لقد وصلت إلى ${clickLimit} نقرات مجانية، تواصل مع الأدمن للتفعيل`
            : `You reached ${clickLimit} free clicks, contact Admin to reactivate`
          : lang === 'ar'
          ? 'هذا العرض متوقف مؤقتاً'
          : 'This offer link is temporarily paused',
        'info'
      );
      return;
    }

    const viewerKey = user?.uid || 'guest';
    const cooldownKey = `${viewerKey}:${reel.id}`;
    const now = Date.now();
    const lastClickAt = clickCooldownRef.current[cooldownKey] || 0;
    const lastSessionClickAt = sessionClickRef.current[reel.id] || 0;
    const isRapidDuplicate =
      now - lastClickAt < OFFER_CLICK_COOLDOWN_MS ||
      now - lastSessionClickAt < OFFER_CLICK_COOLDOWN_MS;

    if (recordClick && !isRapidDuplicate) {
      sessionClickRef.current[reel.id] = now;
      const nextMap: Record<string, number> = { ...clickCooldownRef.current, [cooldownKey]: now };
      for (const k of Object.keys(nextMap)) {
        if (now - nextMap[k] > 86_400_000) delete nextMap[k];
      }
      clickCooldownRef.current = nextMap;
      writeClickTimestamps(nextMap);

      const rawCountry =
        locationFilter.country && locationFilter.country !== 'GLOBAL'
          ? locationFilter.country
          : viewerCountryRef.current && viewerCountryRef.current !== 'GLOBAL'
          ? viewerCountryRef.current
          : reel.country && reel.country !== 'GLOBAL'
          ? reel.country
          : 'GLOBAL';
      const countryCode = resolveSafeCountryCode(rawCountry);
      const nextClicks = currentClicks + 1;
      const nextBannerActive = nextClicks < clickLimit;

      // 1) Update real click counter, country breakdown & auto-deactivate if limit reached
      updateReelInState(reel.id, (r) => {
        const prevMap = r.clicksByCountry || {};
        return {
          ...r,
          clicks: nextClicks,
          clicksUsed: (r.clicksUsed || 0) + 1,
          clicksByCountry: {
            ...prevMap,
            [countryCode]: Math.max(0, Number(prevMap[countryCode]) || 0) + 1,
          },
          bannerActive: nextBannerActive,
          isBannerActive: nextBannerActive,
        };
      });

      // 2) Persist atomic click increments & bannerActive state to Firestore immediately
      if (!reel.isShowcase && !reel.isLocal) {
        updateDoc(doc(db, 'reels', reel.id), {
          clicks: increment(1),
          clicksUsed: increment(1),
          [`clicksByCountry.${countryCode}`]: increment(1),
          bannerActive: nextBannerActive,
          isBannerActive: nextBannerActive,
        }).catch((err) => {
          handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`);
        });
      }
    }

    // 3) Open synchronously in external browser/tab unless caller is already a native target="_blank" link
    if (openInNewTab) {
      window.open(safeUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleToggleReelStatus = async (reel: ReelPost) => {
    if (!canAccessAdmin && (isReelPending(reel) || isReelRejected(reel))) {
      showToast(
        lang === 'ar'
          ? 'هذا العرض بانتظار موافقة الأدمن قبل النشر'
          : 'This offer requires admin approval before publishing',
        'info'
      );
      return;
    }
    const currentlyPaused = isReelPaused(reel);
    const nextActive = currentlyPaused;
    const statusUpdates = {
      status: (nextActive ? 'active' : 'paused') as 'active' | 'paused',
      isPaused: !nextActive,
      isBannerActive: nextActive,
    };
    updateReelInState(reel.id, (r) => ({ ...r, ...statusUpdates }));
    showToast(
      nextActive
        ? lang === 'ar'
          ? 'تم تفعيل المنشور ويظهر الآن للجميع'
          : 'Post activated and visible to everyone'
        : lang === 'ar'
        ? 'تم إيقاف المنشور مؤقتاً ولن يظهر للزوار'
        : 'Post paused and hidden from visitors',
      'info'
    );
    if (!reel.isShowcase && !reel.isLocal) {
      try {
        await updateDoc(doc(db, 'reels', reel.id), statusUpdates);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`);
      }
    }
  };

  // Start Vignette session timer once on mount
  useEffect(() => {
    initVignetteSession();
  }, []);

  // Keep Monetag Vignette guard flags fresh without recreating observer callbacks
  useEffect(() => {
    const isOfferOpen = Boolean(offerSheetReelId);
    setOfferSheetOpenFlag(isOfferOpen);
    if (offerSheetReelId) {
      markFirstOfferSheetOpened();
    }
    vignetteGuardsRef.current = {
      isSearching: searchOpen,
      isOfferSheetOpen: isOfferOpen,
      isOtherModalOpen: Boolean(
        commentsReel ||
          reportReel ||
          adminOpen ||
          activeEscrowChat ||
          settingsOpen ||
          legalDoc ||
          productSheetReel ||
          cartOpen
      ),
    };
  }, [
    searchOpen,
    offerSheetReelId,
    commentsReel,
    reportReel,
    adminOpen,
    activeEscrowChat,
    settingsOpen,
    legalDoc,
    productSheetReel,
    cartOpen,
  ]);

  const handleVideoSwipe = useCallback(
    (reelId: string, reelIndex: number, feedSource?: 'reels' | 'nearby') => {
      runVignetteIfAllowed(
        {
          isBioEntry: bioEntryRef.current,
          isSearching: vignetteGuardsRef.current.isSearching,
          isOfferSheetOpen: vignetteGuardsRef.current.isOfferSheetOpen,
          isOtherModalOpen: vignetteGuardsRef.current.isOtherModalOpen,
        },
        { countSwipe: true, reelId, reelIndex, feedSource }
      );
    },
    []
  );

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

  const handleClearPublicProfile = useCallback(() => {
    setPublicUsername(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('profile');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // History update ignored safely
    }
  }, []);

  // Open or create a direct chat between the creator and Admin for banner reactivation (supports image receipts)
  const handleContactAdminActivation = useCallback(
    async (reel: ReelPost) => {
      if (!user) {
        handleClearPublicProfile();
        setActiveTab('profile');
        showToast(t.signInPrompt, 'info');
        return;
      }
      if (escrowOpeningRef.current) return;
      escrowOpeningRef.current = true;
      try {
        const q = query(collection(db, 'escrowChats'), where('buyerId', '==', user.uid));
        const snap = await getDocs(q);
        const existingDoc = snap.docs.find((d) => {
          const data = d.data() as Omit<EscrowChat, 'id'>;
          return (
            data.reelId === reel.id &&
            data.type === 'banner_activation' &&
            data.status !== 'completed'
          );
        });
        if (existingDoc) {
          setActiveEscrowChat({
            id: existingDoc.id,
            ...(existingDoc.data() as Omit<EscrowChat, 'id'>),
          });
          return;
        }

        const clicks = getReelClicks(reel);
        const limitVal = getReelClickLimit(reel);
        const now = Date.now();
        const newChatData: Omit<EscrowChat, 'id'> = {
          type: 'banner_activation',
          reelId: reel.id,
          reelTitle:
            reel.productTitle || reel.caption?.slice(0, 60) || `@${reel.authorUsername}`,
          priceText: `${clicks}/${limitVal} ${lang === 'ar' ? 'نقرة' : 'clicks'}`,
          offerUrl: reel.productUrl || '',
          buyerId: user.uid,
          buyerName: user.displayName || user.username || (lang === 'ar' ? 'صاحب الفيديو' : 'Creator'),
          sellerId: 'admin_admin1',
          sellerName: lang === 'ar' ? 'إدارة همزات وصفقات' : 'HotDeals Admin',
          status: 'open',
          lastMessage:
            lang === 'ar'
              ? `طلب إعادة تفعيل البانر (${clicks}/${limitVal} نقرة)`
              : `Banner reactivation request (${clicks}/${limitVal} clicks)`,
          createdAt: now,
          updatedAt: now,
        };
        const docRef = await addDoc(collection(db, 'escrowChats'), newChatData);
        setActiveEscrowChat({ id: docRef.id, ...newChatData });
        showToast(
          lang === 'ar'
            ? 'تم فتح محادثة الأدمن لتفعيل البانر، يمكنك إرفاق صورة الإيصال'
            : 'Opened Admin chat to reactivate banner — you can attach a receipt image',
          'success'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'escrowChats');
        showToast(
          lang === 'ar'
            ? 'تعذر فتح محادثة التفعيل، حاول مجددًا'
            : 'Could not open activation chat',
          'error'
        );
      } finally {
        escrowOpeningRef.current = false;
      }
    },
    [user, lang, t.signInPrompt, handleClearPublicProfile, showToast]
  );

  const handleCloseSearch = useCallback(() => setSearchOpen(false), []);

  const handleSelectSearchReel = useCallback(
    (id: string, matchedCode?: string) => {
      setPublicUsername(null);
      setOfferSheetReelId(null);
      setLocationFilter(DEFAULT_LOCATION_FILTER);
      setLastSearchCode(matchedCode || null);
      setFocusedReelId(id);
      setActiveTab('reels');
    },
    []
  );

  const handleClearSearchCode = useCallback(() => setLastSearchCode(null), []);

  const activeDealPageReel = useMemo(
    () =>
      dealRouteParam
        ? findReelByIdOrSlug(visibleReels, dealRouteParam) ??
          findReelByIdOrSlug(reels, dealRouteParam)
        : null,
    [dealRouteParam, visibleReels, reels]
  );

  const relatedDealPageReels = useMemo(() => {
    if (!activeDealPageReel) return [];
    const sameCategory = visibleReels.filter(
      (r) =>
        r.id !== activeDealPageReel.id &&
        activeDealPageReel.category &&
        r.category === activeDealPageReel.category
    );
    const others = visibleReels.filter(
      (r) =>
        r.id !== activeDealPageReel.id &&
        (!activeDealPageReel.category || r.category !== activeDealPageReel.category)
    );
    return [...sameCategory, ...others].slice(0, 6);
  }, [activeDealPageReel, visibleReels]);

  const handleOpenDealPage = useCallback((reel: ReelPost) => {
    const slug = buildDealSlug(reel);
    const nextPath = buildDealPath(reel);
    setPublicUsername(null);
    setOfferSheetReelId(null);
    setDealRouteParam(slug);
    try {
      if (window.location.pathname !== nextPath) {
        window.history.pushState({}, '', nextPath);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // History API ignored safely
    }
  }, []);

  const handleCloseDealPage = useCallback(() => {
    setDealRouteParam(null);
    try {
      if (parseDealRouteFromPathname(window.location.pathname)) {
        window.history.pushState({}, '', '/');
      }
    } catch {
      // History API ignored safely
    }
  }, []);

  // Dynamically inject VideoObject JSON-LD, <title>, meta description & OpenGraph for /deal/:idOrSlug or open offer sheet
  useEffect(() => {
    const seoTarget = activeDealPageReel || offerSheetReel;
    if (!seoTarget) return;

    const canonicalUrl = buildDealShareUrl(seoTarget);
    const title = buildDealSeoTitle(seoTarget, lang);
    const description = buildDealSeoDescription(seoTarget, lang);
    const ogImage = resolveDealSeoThumbnail(seoTarget);
    const jsonLd = buildVideoObjectJsonLd(seoTarget, canonicalUrl, lang);

    updateDocumentSeo({
      title,
      description,
      type: 'video.other',
      canonicalUrl,
      ogImage,
      jsonLd,
    });

    // Normalize non-canonical deal URLs (e.g. /deal/111 -> /deal/product-slug-111)
    if (activeDealPageReel) {
      const canonicalPath = buildDealPath(activeDealPageReel);
      try {
        if (window.location.pathname !== canonicalPath) {
          window.history.replaceState({}, '', canonicalPath);
        }
      } catch {
        // Ignore history errors
      }
    }
  }, [activeDealPageReel, offerSheetReel, lang]);

  return (
    <ErrorBoundary>
      <div className="min-h-[100dvh] bg-[#09090b] text-zinc-100">
        {/* Top Bar (Floating over Reels, sticky on Shop — hidden on Deal SEO Page, Trends, SEO Guides, Publish & Profile) */}
        {!activeDealPageReel &&
          activeTab !== 'trends' &&
          activeTab !== 'publish' &&
          activeTab !== 'profile' &&
          activeTab !== 'seo' && (
          <TopBar
            lang={lang}
            locationFilter={locationFilter}
            onChangeLocation={handleChangeLocation}
            onOpenSearch={() => {
              setBioSearchPulse(false);
              setBioSearchHintVisible(false);
              setSearchOpen(true);
            }}
            onActivateNearby={() => {
              if (activeTab === 'shop') {
                setActiveTab('reels');
              } else {
                setNearbyViewMode('reels');
                setActiveTab('shop');
              }
            }}
            isNearbyActive={activeTab === 'shop'}
            floatingOverVideo={
              activeTab === 'reels' || (activeTab === 'shop' && nearbyViewMode === 'reels')
            }
            backToSearchCode={activeTab === 'reels' ? lastSearchCode : null}
            highlightSearch={bioSearchPulse}
            showSearchHint={bioSearchHintVisible}
            onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
          />
        )}

        {/* Active View */}
        <main>
          {activeDealPageReel ? (
            <DealSeoPage
              reel={activeDealPageReel}
              relatedReels={relatedDealPageReels}
              lang={lang}
              onBackToFeed={() => {
                handleCloseDealPage();
                setActiveTab('reels');
              }}
              onWatchInReels={(reelId) => {
                handleCloseDealPage();
                setLocationFilter(DEFAULT_LOCATION_FILTER);
                setFocusedReelId(reelId);
                setActiveTab('reels');
              }}
              onOpenDeal={handleOpenDealPage}
              onVisitOffer={handleVisitOffer}
              onAddToCart={(reel) => handleAddToCart(reel)}
              onCopyPromo={handleCopyPromo}
              onCopyLinkToast={() =>
                showToast(
                  lang === 'ar'
                    ? 'تم نسخ رابط العرض المباشر'
                    : 'Direct deal link copied'
                )
              }
            />
          ) : (
          <>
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
                onOpenProduct={(reel) => setOfferSheetReelId(reel.id)}
                onCopyPromo={handleCopyPromo}
                onOpenCreatorProfile={handleOpenCreatorProfile}
                onRecordView={handleRecordView}
                onVideoSwipe={handleVideoSwipe}
                feedSource="reels"
                onResetCountryFilter={() => handleChangeLocation(DEFAULT_LOCATION_FILTER)}
                onContactAdminActivation={handleContactAdminActivation}
                userPriceVotes={userPriceVotes}
                onPriceVote={handlePriceVote}
                canManageAll={canAccessAdmin}
              />
            </div>
          )}

          {activeTab === 'trends' && (
            <TrendsView
              trends={trends}
              reels={visibleReels}
              lang={lang}
              isAdmin={canAccessAdmin}
              trendsSource={trendsSource}
              onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              onTrackMetric={(id, metric) => {
                void trackTrendMetric(id, metric, trends).then(({ tracked }) => {
                  if (!tracked) return;
                  setTrends((prev) =>
                    prev.map((t) =>
                      t.id === id ? { ...t, [metric]: (t[metric] || 0) + 1 } : t
                    )
                  );
                });
              }}
              onSaveTrend={async (item) => {
                const { saved, syncedRemote } = await saveTrendItem(item, trends);
                setTrends((prev) =>
                  sortTrends([saved, ...prev.filter((t) => t.id !== saved.id)])
                );
                if (!syncedRemote) setTrendsSource('local');
                showToast(
                  syncedRemote
                    ? lang === 'ar'
                      ? 'تم حفظ الترند في Firebase بنجاح'
                      : 'Trend saved to Firestore'
                    : lang === 'ar'
                    ? 'تم حفظ الترند محلياً (تحقق من صلاحيات Firestore)'
                    : 'Trend saved locally',
                  'success'
                );
              }}
              onDeleteTrend={async (id) => {
                await deleteTrendItem(id, trends);
                setTrends((prev) => prev.filter((t) => t.id !== id));
                showToast(lang === 'ar' ? 'تم حذف الترند' : 'Trend deleted', 'info');
              }}
              onSeedTrends={async () => {
                const ok = await seedDefaultTrendsToFirestore();
                if (ok) {
                  setTrendsSource('firestore');
                } else {
                  setTrends((prev) => mergeMissingSeedTrends(prev).merged);
                }
                showToast(
                  ok
                    ? lang === 'ar'
                      ? 'تم رفع قائمة الترندات إلى Firebase بنجاح'
                      : 'Default trends seeded to Firestore'
                    : lang === 'ar'
                    ? 'تعذر الرفع إلى Firestore، تم الحفظ محلياً'
                    : 'Saved default trends locally',
                  ok ? 'success' : 'info'
                );
              }}
              onWatchDeal={(dealId) => {
                try {
                  if (/^\/trends\/?$/i.test(window.location.pathname)) {
                    window.history.pushState({}, '', '/');
                  }
                } catch {
                  // Ignore history errors
                }
                setLocationFilter(DEFAULT_LOCATION_FILTER);
                setFocusedReelId(dealId);
                setActiveTab('reels');
              }}
            />
          )}

          {activeTab === 'shop' &&
            (nearbyViewMode === 'reels' ? (
              <div className="lg:ps-[220px]">
                <NearbyFloatingBar
                  lang={lang}
                  locationLabel={activeLocationLabel}
                  isLocationFiltered={isLocationFiltered}
                  localCount={nearbyFeedData.localCount}
                  usingFallback={nearbyFeedData.usingFallback}
                  gpsLoading={gpsLoading}
                  onResetGlobal={() => handleChangeLocation(DEFAULT_LOCATION_FILTER)}
                  onDetectExactGps={handleDetectExactGps}
                  onSwitchToGrid={() => setNearbyViewMode('grid')}
                />
                <ReelsFeed
                  reels={nearbyFeedData.reels}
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
                  onOpenProduct={(reel) => setOfferSheetReelId(reel.id)}
                  onCopyPromo={handleCopyPromo}
                  onOpenCreatorProfile={handleOpenCreatorProfile}
                  onRecordView={handleRecordView}
                  onVideoSwipe={handleVideoSwipe}
                  feedSource="nearby"
                  onResetCountryFilter={() => handleChangeLocation(DEFAULT_LOCATION_FILTER)}
                  onContactAdminActivation={handleContactAdminActivation}
                  userPriceVotes={userPriceVotes}
                  onPriceVote={handlePriceVote}
                  canManageAll={canAccessAdmin}
                />
              </div>
            ) : (
              <ShopView
                reels={visibleReels}
                lang={lang}
                currentUser={user}
                canManageAll={canAccessAdmin}
                locationFilter={locationFilter}
                locationLabel={activeLocationLabel}
                isLocationFiltered={isLocationFiltered}
                detectedGeo={detectedGeo}
                gpsLoading={gpsLoading}
                onResetLocation={() => handleChangeLocation(DEFAULT_LOCATION_FILTER)}
                onDetectExactGps={handleDetectExactGps}
                onSwitchToReels={() => setNearbyViewMode('reels')}
                onEditReel={(reel) => {
                  setEditingReel(reel);
                  setActiveTab('publish');
                }}
                cartCount={cartCount}
                onSelectProduct={setProductSheetReel}
                onQuickAddToCart={(reel) => handleAddToCart(reel)}
                onWatchReel={(id) => {
                  const existsInNearby = nearbyFeedData.reels.some((r) => r.id === id);
                  if (!existsInNearby) {
                    setLocationFilter(DEFAULT_LOCATION_FILTER);
                  }
                  setFocusedReelId(id);
                  setNearbyViewMode('reels');
                }}
                onOpenCart={() => setCartOpen(true)}
              />
            ))}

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
                    ? [guide, ...prev.filter((g) => g.id !== guide.id && !g.isShowcase)]
                    : action === 'update'
                    ? prev.map((g) => (g.id === guide.id ? guide : g))
                    : prev.filter((g) => g.id !== guide.id)
                );
              }}
              onRequireAuth={() => {
                showToast(t.signInPrompt, 'info');
                setActiveTab('profile');
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'publish' && (
            <PublishModal
              lang={lang}
              user={user}
              editingReel={editingReel}
              existingDealCodes={existingDealCodes}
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
              onAuthSuccess={(loggedUser) => {
                if (hasAdminAccess(loggedUser)) {
                  setActiveTab('profile');
                  setAdminOpen(true);
                }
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
              onToggleReelStatus={handleToggleReelStatus}
              onUpdateDealCode={async (reel, rawCode) => {
                const clean = normalizeDealCode(rawCode);
                if (!clean) {
                  showToast(
                    lang === 'ar'
                      ? 'أدخل رقماً صحيحاً لكود العرض (مثال: 101)'
                      : 'Enter a valid numeric deal code (e.g. 101)',
                    'error'
                  );
                  return false;
                }
                if (isDealCodeTaken(clean, reels, reel.id)) {
                  showToast(
                    lang === 'ar'
                      ? `الكود #${clean} مستخدم بالفعل في عرض آخر`
                      : `Code #${clean} is already used by another deal`,
                    'error'
                  );
                  return false;
                }
                updateReelInState(reel.id, (r) => ({ ...r, dealCode: clean }));
                if (!reel.isLocal && !reel.isShowcase) {
                  await updateDoc(doc(db, 'reels', reel.id), { dealCode: clean }).catch((err) =>
                    handleFirestoreError(err, OperationType.UPDATE, `reels/${reel.id}`)
                  );
                }
                showToast(
                  lang === 'ar'
                    ? `تم تحديث رقم العرض إلى #${clean}`
                    : `Deal code updated to #${clean}`
                );
                return true;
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
              onOpenSettings={() => setSettingsOpen(true)}
              onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              onShareApp={handleShareApp}
              onAuthSuccess={(loggedUser) => {
                if (hasAdminAccess(loggedUser)) {
                  setAdminOpen(true);
                }
              }}
              onContactAdminActivation={handleContactAdminActivation}
              onToggleFollow={handleToggleFollow}
              guides={guides}
              onGuideSaved={(guide, isEdit) => {
                setGuides((prev) =>
                  isEdit
                    ? prev.map((g) => (g.id === guide.id ? guide : g))
                    : [guide, ...prev.filter((g) => g.id !== guide.id && !g.isShowcase)]
                );
              }}
              onDeleteGuide={(id) => {
                setGuides((prev) => prev.filter((g) => g.id !== id));
              }}
              onToast={showToast}
            />
          )}
          </>
          )}
        </main>

        {/* Bottom Nav (mobile) / Side Rail (desktop) */}
        <BottomNav
          lang={lang}
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (dealRouteParam) handleCloseDealPage();
            try {
              if (tab === 'trends' && !/^\/trends\/?$/i.test(window.location.pathname)) {
                window.history.pushState({}, '', '/trends');
              } else if (tab !== 'trends' && /^\/trends\/?$/i.test(window.location.pathname)) {
                window.history.pushState({}, '', '/');
              }
            } catch {
              // Ignore history errors
            }
            if (tab !== 'profile') handleClearPublicProfile();
            if (tab !== 'publish') setEditingReel(null);
            setActiveTab(tab);
          }}
          user={user}
          canAccessAdmin={canAccessAdmin}
          onOpenAdmin={() => setAdminOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenLegal={setLegalDoc}
        />

        {/* Overlays & Modals */}
        <SearchOverlay
          open={searchOpen}
          reels={visibleReels}
          lang={lang}
          onClose={handleCloseSearch}
          onSelectReel={handleSelectSearchReel}
          onClearSearchCode={handleClearSearchCode}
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

        <SettingsModal
          open={settingsOpen}
          lang={lang}
          onSetLang={(next) => setLang(next)}
          onShareApp={handleShareApp}
          onOpenLegal={setLegalDoc}
          onClose={() => setSettingsOpen(false)}
        />

        {user && canAccessAdmin && (
          <AdminPanel
            open={adminOpen}
            lang={lang}
            user={user}
            reels={reels}
            guides={guides}
            onClose={() => setAdminOpen(false)}
            onUpdateReel={(reelId, updates) => {
              updateReelInState(reelId, (r) => ({ ...r, ...updates }));
            }}
            onDeleteReel={(id) => {
              setLocalReels((prev) => prev.filter((r) => r.id !== id));
              setRemoteReels((prev) => prev.filter((r) => r.id !== id));
            }}
            onDeleteGuide={(id) => {
              setGuides((prev) => prev.filter((g) => g.id !== id));
            }}
            onToast={showToast}
          />
        )}

        <OfferDetailsSheet
          reel={offerSheetReel}
          currentUser={user}
          lang={lang}
          userPriceVote={offerSheetReel ? userPriceVotes[offerSheetReel.id] || null : null}
          onPriceVote={handlePriceVote}
          onClose={() => setOfferSheetReelId(null)}
          onVisitOffer={handleVisitOffer}
          onContactAdminActivation={handleContactAdminActivation}
          onOpenLegal={setLegalDoc}
          onRequestEscrow={async (reel) => {
            if (!user) {
              setOfferSheetReelId(null);
              handleClearPublicProfile();
              setActiveTab('profile');
              showToast(t.signInPrompt, 'info');
              return;
            }
            if (user.uid === reel.authorId) {
              showToast(
                lang === 'ar'
                  ? 'لا يمكنك فتح محادثة وساطة على عرضك الخاص'
                  : 'You cannot open an escrow chat on your own offer',
                'info'
              );
              return;
            }
            if (escrowOpeningRef.current) return;
            escrowOpeningRef.current = true;
            try {
              const q = query(
                collection(db, 'escrowChats'),
                where('buyerId', '==', user.uid)
              );
              const snap = await getDocs(q);
              const existingDoc = snap.docs.find((d) => {
                const data = d.data() as Omit<EscrowChat, 'id'>;
                return data.reelId === reel.id && data.status !== 'completed';
              });

              if (existingDoc) {
                setOfferSheetReelId(null);
                setActiveEscrowChat({
                  id: existingDoc.id,
                  ...(existingDoc.data() as Omit<EscrowChat, 'id'>),
                });
                return;
              }

              const now = Date.now();
              const newChatData: Omit<EscrowChat, 'id'> = {
                reelId: reel.id,
                reelTitle:
                  reel.productTitle ||
                  reel.caption?.slice(0, 60) ||
                  `@${reel.authorUsername}`,
                priceText: formatPriceDisplay(reel),
                offerUrl: reel.productUrl || '',
                buyerId: user.uid,
                buyerName: user.displayName || user.username || (lang === 'ar' ? 'مشتري' : 'Buyer'),
                sellerId: reel.authorId || reel.authorUsername,
                sellerName:
                  reel.authorName || reel.authorUsername || (lang === 'ar' ? 'بائع' : 'Seller'),
                status: 'open',
                createdAt: now,
                updatedAt: now,
              };

              const docRef = await addDoc(collection(db, 'escrowChats'), newChatData);
              setOfferSheetReelId(null);
              setActiveEscrowChat({ id: docRef.id, ...newChatData });
              showToast(
                lang === 'ar'
                  ? 'تم فتح محادثة الوساطة الثلاثية مع الأدمن'
                  : '3-party Admin Escrow chat opened',
                'success'
              );
            } catch (err) {
              handleFirestoreError(err, OperationType.WRITE, 'escrowChats');
              showToast(
                lang === 'ar'
                  ? 'تعذر فتح محادثة الوساطة، حاول مجددًا'
                  : 'Could not open escrow chat, please try again',
                'error'
              );
            } finally {
              escrowOpeningRef.current = false;
            }
          }}
          onCopyPromo={handleCopyPromo}
          onCopyDealCode={(code) => {
            suppressVignetteBriefly(15000);
            showToast(
              lang === 'ar'
                ? `تم نسخ كود العرض #${code}`
                : `Copied deal code #${code}`
            );
          }}
          onCopyDealLink={() =>
            showToast(
              lang === 'ar'
                ? 'تم نسخ رابط العرض المباشر'
                : 'Direct deal link copied'
            )
          }
          onOpenShopProduct={(reel) => setProductSheetReel(reel)}
          onOpenDealPage={handleOpenDealPage}
        />

        {user && (
          <EscrowChatModal
            chat={activeEscrowChat}
            currentUser={user}
            isAdmin={canAccessAdmin}
            isSuperAdmin={isSuperAdmin}
            lang={lang}
            onClose={() => setActiveEscrowChat(null)}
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
          onVisitExternalOffer={(reel) => handleVisitOffer(reel, true, false)}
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
