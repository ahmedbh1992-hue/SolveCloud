import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { Language, TrendItem } from '../types';
import { db } from '../lib/firebase';
import { sanitizeExternalUrl } from '../lib/linkVerifier';
import { SEED_TRENDS } from '../data/seedTrends';

const LOCAL_TRENDS_KEY = 'solvereels_trends_v1';
const LOCAL_TRENDS_SEED_VERSION_KEY = 'solvereels_trends_seed_version';
const SESSION_TRACK_PREFIX = 'solvereels_trend_metric_v1:';
const CURRENT_SEED_VERSION = 'v3';
const COLLECTION_NAME = 'trends';

export type TrendSortMode = 'featured' | 'most_viewed';
export type TrendMetric = 'views' | 'clicks';

function toSafeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function getEngagementScore(item: Pick<TrendItem, 'views' | 'clicks'>): number {
  return toSafeCount(item.views) + toSafeCount(item.clicks);
}

export interface ResolvedStoreLinks {
  amazonUrl: string;
  aliexpressUrl: string;
  jumiaUrl: string;
}

/**
 * Resolves custom store URLs or falls back to clean auto-generated search URLs
 * using the trend's product name (always including Amazon affiliate tag 646u7-20).
 */
export function resolveTrendStoreLinks(
  trend: Pick<TrendItem, 'titleAr' | 'titleEn' | 'amazonUrl' | 'aliexpressUrl' | 'jumiaUrl'>,
  _lang?: Language
): ResolvedStoreLinks {
  const keywordRaw = (trend.titleEn || trend.titleAr || '').trim();
  const encoded = encodeURIComponent(keywordRaw || 'hot deals');

  const customAmazon = sanitizeExternalUrl(trend.amazonUrl || '');
  const customAli = sanitizeExternalUrl(trend.aliexpressUrl || '');
  const customJumia = sanitizeExternalUrl(trend.jumiaUrl || '');

  return {
    amazonUrl: customAmazon || `https://www.amazon.com/s?k=${encoded}&tag=646u7-20`,
    aliexpressUrl: customAli || `https://www.aliexpress.com/wholesale?SearchText=${encoded}`,
    jumiaUrl: customJumia || `https://www.jumia.ma/catalog/?q=${encoded}`,
  };
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
const LATIN_CHAR_RE = /[A-Za-z]/;

/**
 * Detects natural reading direction ('rtl' | 'ltr') from the actual text content
 * so fallback strings in the opposite language render punctuation and ellipses properly.
 */
export function detectTextDir(text: string, fallback: 'rtl' | 'ltr'): 'rtl' | 'ltr' {
  const value = (text || '').trim();
  if (!value) return fallback;
  if (ARABIC_CHAR_RE.test(value)) return 'rtl';
  if (LATIN_CHAR_RE.test(value)) return 'ltr';
  return fallback;
}

export interface ResolvedTrendText {
  title: string;
  titleDir: 'rtl' | 'ltr';
  description: string;
  descriptionDir: 'rtl' | 'ltr';
}

/**
 * Picks localized title and description for a trend item, falling back to the
 * other language when one is empty and returning the accurate direction per field.
 */
export function resolveTrendText(
  item: Pick<TrendItem, 'titleAr' | 'titleEn' | 'description' | 'descriptionAr' | 'descriptionEn'>,
  lang: Language
): ResolvedTrendText {
  const fallbackDir: 'rtl' | 'ltr' = lang === 'ar' ? 'rtl' : 'ltr';
  const legacyDesc = (item.description || '').trim();
  const legacyIsArabic = ARABIC_CHAR_RE.test(legacyDesc);

  const rawTitleAr = (item.titleAr || '').trim();
  const rawTitleEn = (item.titleEn || '').trim();
  const title = lang === 'ar' ? rawTitleAr || rawTitleEn : rawTitleEn || rawTitleAr;

  const rawDescAr = (item.descriptionAr || '').trim();
  const rawDescEn = (item.descriptionEn || '').trim();

  let description = '';
  if (lang === 'ar') {
    description =
      rawDescAr ||
      (legacyDesc && legacyIsArabic ? legacyDesc : '') ||
      rawDescEn ||
      legacyDesc;
  } else {
    description =
      rawDescEn ||
      (legacyDesc && !legacyIsArabic ? legacyDesc : '') ||
      rawDescAr ||
      legacyDesc;
  }

  return {
    title,
    titleDir: detectTextDir(title, fallbackDir),
    description,
    descriptionDir: detectTextDir(description, fallbackDir),
  };
}

const SEED_BY_ID = new Map(SEED_TRENDS.map((t) => [t.id, t]));

function upgradeLegacyLocalTrend(raw: Partial<TrendItem> & { id: string }): TrendItem {
  const seed = SEED_BY_ID.get(raw.id);
  const legacyDesc = typeof raw.description === 'string' ? raw.description : '';
  const hasExplicitBilingual =
    typeof raw.descriptionAr === 'string' || typeof raw.descriptionEn === 'string';

  const descriptionAr = hasExplicitBilingual
    ? raw.descriptionAr || ''
    : seed?.descriptionAr || (ARABIC_CHAR_RE.test(legacyDesc) ? legacyDesc : '');
  const descriptionEn = hasExplicitBilingual
    ? raw.descriptionEn || ''
    : seed?.descriptionEn || (!ARABIC_CHAR_RE.test(legacyDesc) ? legacyDesc : '');

  return {
    id: raw.id,
    titleAr: typeof raw.titleAr === 'string' ? raw.titleAr : seed?.titleAr || '',
    titleEn: typeof raw.titleEn === 'string' ? raw.titleEn : seed?.titleEn || '',
    description: legacyDesc || descriptionAr || descriptionEn,
    descriptionAr,
    descriptionEn,
    category: typeof raw.category === 'string' && raw.category ? raw.category : 'General',
    estimatedPrice: typeof raw.estimatedPrice === 'string' ? raw.estimatedPrice : undefined,
    imageUrl: typeof raw.imageUrl === 'string' ? raw.imageUrl : undefined,
    linkedDealId: typeof raw.linkedDealId === 'string' ? raw.linkedDealId : undefined,
    amazonUrl: typeof raw.amazonUrl === 'string' ? raw.amazonUrl : undefined,
    aliexpressUrl: typeof raw.aliexpressUrl === 'string' ? raw.aliexpressUrl : undefined,
    jumiaUrl: typeof raw.jumiaUrl === 'string' ? raw.jumiaUrl : undefined,
    isActive: raw.isActive !== false,
    isFeatured: Boolean(raw.isFeatured),
    order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : 99,
    views: toSafeCount(raw.views),
    clicks: toSafeCount(raw.clicks),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : undefined,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : undefined,
    isSeed: raw.isSeed,
    isLocal: raw.isLocal,
  };
}

function normalizeKey(title: string): string {
  return (title || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Merges missing seed trends into an existing list without deleting existing
 * items or duplicating entries that share the same id or English title.
 */
export function mergeMissingSeedTrends(existing: TrendItem[]): {
  merged: TrendItem[];
  added: TrendItem[];
} {
  const seenIds = new Set(existing.map((item) => item.id));
  const seenTitles = new Set(
    existing.map((item) => normalizeKey(item.titleEn)).filter(Boolean)
  );
  const added: TrendItem[] = [];
  for (const seed of SEED_TRENDS) {
    const titleKey = normalizeKey(seed.titleEn);
    if (seenIds.has(seed.id) || (titleKey && seenTitles.has(titleKey))) {
      continue;
    }
    added.push(seed);
    seenIds.add(seed.id);
    if (titleKey) seenTitles.add(titleKey);
  }
  return {
    merged: added.length > 0 ? sortTrends([...existing, ...added]) : sortTrends(existing),
    added,
  };
}

function readLocalTrends(): TrendItem[] | null {
  try {
    const raw = localStorage.getItem(LOCAL_TRENDS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const normalized = parsed
      .filter((entry): entry is TrendItem => Boolean(entry && typeof entry.id === 'string'))
      .map((entry) => upgradeLegacyLocalTrend(entry));

    const appliedVersion = localStorage.getItem(LOCAL_TRENDS_SEED_VERSION_KEY);
    if (appliedVersion !== CURRENT_SEED_VERSION) {
      const { merged, added } = mergeMissingSeedTrends(normalized);
      localStorage.setItem(LOCAL_TRENDS_SEED_VERSION_KEY, CURRENT_SEED_VERSION);
      if (added.length > 0) {
        writeLocalTrends(merged);
      }
      return merged;
    }
    return normalized;
  } catch {
    return null;
  }
}

function writeLocalTrends(items: TrendItem[]): void {
  try {
    localStorage.setItem(LOCAL_TRENDS_KEY, JSON.stringify(items));
    localStorage.setItem(LOCAL_TRENDS_SEED_VERSION_KEY, CURRENT_SEED_VERSION);
  } catch {
    // Storage unavailable
  }
}

export function sortTrendsByMode(items: TrendItem[], mode: TrendSortMode): TrendItem[] {
  return [...items].sort((a, b) => {
    const scoreA = getEngagementScore(a);
    const scoreB = getEngagementScore(b);
    const viewsA = toSafeCount(a.views);
    const viewsB = toSafeCount(b.views);
    const orderA = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : 999;
    const orderB = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : 999;

    if (mode === 'most_viewed') {
      if (scoreB !== scoreA) return scoreB - scoreA;
      if (viewsB !== viewsA) return viewsB - viewsA;
      const featuredDelta = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
      if (featuredDelta !== 0) return featuredDelta;
      if (orderA !== orderB) return orderA - orderB;
      return (a.createdAt || 0) - (b.createdAt || 0);
    }

    // Default 'featured' mode: featured first, then engagement (views + clicks), then manual order
    const featuredDelta = Number(Boolean(b.isFeatured)) - Number(Boolean(a.isFeatured));
    if (featuredDelta !== 0) return featuredDelta;
    if (scoreB !== scoreA) return scoreB - scoreA;
    if (viewsB !== viewsA) return viewsB - viewsA;
    if (orderA !== orderB) return orderA - orderB;
    return (a.createdAt || 0) - (b.createdAt || 0);
  });
}

export function sortTrends(items: TrendItem[]): TrendItem[] {
  return sortTrendsByMode(items, 'featured');
}

function normalizeTrendDoc(id: string, data: Record<string, unknown>): TrendItem {
  const seed = SEED_BY_ID.get(id);
  const legacyDesc = typeof data.description === 'string' ? data.description : '';
  const hasExplicitBilingual =
    typeof data.descriptionAr === 'string' || typeof data.descriptionEn === 'string';
  const descriptionAr = hasExplicitBilingual
    ? typeof data.descriptionAr === 'string'
      ? data.descriptionAr
      : ''
    : seed?.descriptionAr || (ARABIC_CHAR_RE.test(legacyDesc) ? legacyDesc : '');
  const descriptionEn = hasExplicitBilingual
    ? typeof data.descriptionEn === 'string'
      ? data.descriptionEn
      : ''
    : seed?.descriptionEn || (!ARABIC_CHAR_RE.test(legacyDesc) ? legacyDesc : '');

  return {
    id,
    titleAr: typeof data.titleAr === 'string' ? data.titleAr : '',
    titleEn: typeof data.titleEn === 'string' ? data.titleEn : '',
    description: legacyDesc || descriptionAr || descriptionEn,
    descriptionAr,
    descriptionEn,
    category: typeof data.category === 'string' && data.category ? data.category : 'General',
    estimatedPrice: typeof data.estimatedPrice === 'string' ? data.estimatedPrice : undefined,
    imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
    linkedDealId: typeof data.linkedDealId === 'string' ? data.linkedDealId : undefined,
    amazonUrl: typeof data.amazonUrl === 'string' ? data.amazonUrl : undefined,
    aliexpressUrl: typeof data.aliexpressUrl === 'string' ? data.aliexpressUrl : undefined,
    jumiaUrl: typeof data.jumiaUrl === 'string' ? data.jumiaUrl : undefined,
    isActive: data.isActive !== false,
    isFeatured: Boolean(data.isFeatured),
    order: typeof data.order === 'number' && Number.isFinite(data.order) ? data.order : 99,
    views: toSafeCount(data.views),
    clicks: toSafeCount(data.clicks),
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
  };
}

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/**
 * Subscribes to Firestore `trends` collection in real time.
 * Hydrates immediately from localStorage cache and falls back cleanly to
 * local edits or SEED_TRENDS if DB is empty, offline, or restricted.
 */
export function subscribeTrends(
  onUpdate: (items: TrendItem[], source: 'firestore' | 'seed' | 'local') => void
): () => void {
  const initialLocal = readLocalTrends();
  if (initialLocal && initialLocal.length > 0) {
    onUpdate(sortTrends(initialLocal), 'local');
  }

  const q = query(collection(db, COLLECTION_NAME), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        const local = readLocalTrends();
        if (local && local.length > 0) {
          onUpdate(sortTrends(local), 'local');
        } else {
          onUpdate(sortTrends(SEED_TRENDS), 'seed');
        }
        return;
      }
      const remote = snap.docs.map((d) =>
        normalizeTrendDoc(d.id, d.data() as Record<string, unknown>)
      );
      onUpdate(sortTrends(remote), 'firestore');
    },
    () => {
      const local = readLocalTrends();
      if (local && local.length > 0) {
        onUpdate(sortTrends(local), 'local');
      } else {
        onUpdate(sortTrends(SEED_TRENDS), 'seed');
      }
    }
  );
}

function buildTrendPayload(input: Partial<TrendItem> & { id: string }): Record<string, unknown> {
  const now = Date.now();
  const descriptionAr = (input.descriptionAr || '').trim();
  const descriptionEn = (input.descriptionEn || '').trim();
  const legacyDescription = (input.description || '').trim() || descriptionAr || descriptionEn;
  const payload: Record<string, unknown> = {
    titleAr: (input.titleAr || '').trim(),
    titleEn: (input.titleEn || '').trim(),
    description: legacyDescription,
    descriptionAr,
    descriptionEn,
    category: (input.category || 'General').trim() || 'General',
    isActive: input.isActive !== false,
    isFeatured: Boolean(input.isFeatured),
    order: typeof input.order === 'number' && Number.isFinite(input.order) ? input.order : 99,
    views: toSafeCount(input.views),
    clicks: toSafeCount(input.clicks),
    createdAt: typeof input.createdAt === 'number' ? input.createdAt : now,
    updatedAt: now,
  };
  if (input.estimatedPrice?.trim()) payload.estimatedPrice = input.estimatedPrice.trim();
  if (input.imageUrl?.trim()) payload.imageUrl = input.imageUrl.trim();
  if (input.linkedDealId?.trim()) payload.linkedDealId = input.linkedDealId.trim();
  if (input.amazonUrl?.trim()) payload.amazonUrl = input.amazonUrl.trim();
  if (input.aliexpressUrl?.trim()) payload.aliexpressUrl = input.aliexpressUrl.trim();
  if (input.jumiaUrl?.trim()) payload.jumiaUrl = input.jumiaUrl.trim();
  return payload;
}

/**
 * Saves (creates or updates) a TrendItem in Firestore with localStorage fallback.
 */
export async function saveTrendItem(
  item: TrendItem,
  currentList: TrendItem[]
): Promise<{ saved: TrendItem; syncedRemote: boolean }> {
  const cleanId =
    (item.id || '').trim() ||
    `trend_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const normalized: TrendItem = {
    ...item,
    id: cleanId,
    updatedAt: Date.now(),
    createdAt: item.createdAt || Date.now(),
    isSeed: false,
  };

  let syncedRemote = false;
  if (isBrowserOnline()) {
    try {
      await setDoc(doc(db, COLLECTION_NAME, cleanId), buildTrendPayload(normalized));
      syncedRemote = true;
    } catch {
      // Keep local fallback when Firestore write rules restrict client auth
    }
  }

  const withoutExisting = currentList.filter((t) => t.id !== cleanId);
  const nextLocal = sortTrends([{ ...normalized, isLocal: !syncedRemote }, ...withoutExisting]);
  writeLocalTrends(nextLocal);

  return { saved: { ...normalized, isLocal: !syncedRemote }, syncedRemote };
}

/**
 * Deletes a TrendItem from Firestore and localStorage cache.
 */
export async function deleteTrendItem(
  id: string,
  currentList: TrendItem[]
): Promise<{ syncedRemote: boolean }> {
  let syncedRemote = false;
  if (isBrowserOnline()) {
    try {
      await deleteDoc(doc(db, COLLECTION_NAME, id));
      syncedRemote = true;
    } catch {
      // Fallback to local list removal
    }
  }
  const nextLocal = currentList.filter((t) => t.id !== id);
  writeLocalTrends(nextLocal);
  return { syncedRemote };
}

/**
 * Seeds missing default evergreen trends into Firestore `trends` collection
 * without deleting existing items or creating duplicates by id or titleEn.
 */
export async function seedDefaultTrendsToFirestore(): Promise<boolean> {
  if (!isBrowserOnline()) {
    const local = readLocalTrends() || [];
    const { merged } = mergeMissingSeedTrends(local);
    writeLocalTrends(merged);
    return false;
  }
  try {
    const existingSnap = await getDocs(query(collection(db, COLLECTION_NAME), limit(200)));
    const existingItems = existingSnap.docs.map((d) =>
      normalizeTrendDoc(d.id, d.data() as Record<string, unknown>)
    );
    const { added } = mergeMissingSeedTrends(existingItems);
    if (added.length === 0) {
      return true;
    }
    const batch = writeBatch(db);
    const now = Date.now();
    for (const item of added) {
      batch.set(
        doc(db, COLLECTION_NAME, item.id),
        buildTrendPayload({ ...item, createdAt: now, isSeed: false })
      );
    }
    await batch.commit();
    return true;
  } catch {
    const local = readLocalTrends() || [];
    const { merged } = mergeMissingSeedTrends(local);
    writeLocalTrends(merged);
    return false;
  }
}

/**
 * Increments `views` or `clicks` by 1 in Firestore using `increment(1)` with
 * per-session deduplication via `sessionStorage` so repeated clicks in the
 * same tab/session aren't over-counted.
 */
export async function trackTrendMetric(
  id: string,
  metric: TrendMetric,
  currentList: TrendItem[]
): Promise<{ tracked: boolean; syncedRemote: boolean }> {
  const cleanId = (id || '').trim();
  if (!cleanId) return { tracked: false, syncedRemote: false };

  const sessionKey = `${SESSION_TRACK_PREFIX}${metric}:${cleanId}`;
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(sessionKey) === '1') {
      return { tracked: false, syncedRemote: false };
    }
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(sessionKey, '1');
    }
  } catch {
    // Continue gracefully if sessionStorage is restricted
  }

  const nextLocal = currentList.map((item) => {
    if (item.id !== cleanId) return item;
    return {
      ...item,
      [metric]: toSafeCount(item[metric]) + 1,
    };
  });
  writeLocalTrends(nextLocal);

  let syncedRemote = false;
  if (isBrowserOnline()) {
    try {
      await updateDoc(doc(db, COLLECTION_NAME, cleanId), {
        [metric]: increment(1),
      });
      syncedRemote = true;
    } catch {
      // Keep local fallback when Firestore rules or offline mode prevent updates
    }
  }

  return { tracked: true, syncedRemote };
}
