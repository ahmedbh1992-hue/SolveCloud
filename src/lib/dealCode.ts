import { doc, runTransaction } from 'firebase/firestore';
import type { ReelPost } from '../types';
import { db } from './firebase';

export const DEAL_CODE_START = 100; // First allocated code is 101

/**
 * Extracts only the numeric digits from a deal code string (e.g. "#101", "deal-101", "101" -> "101").
 */
export function normalizeDealCode(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  const str = String(raw).trim();
  if (!str) return '';
  const stripped = str.replace(/^#/, '').replace(/^deal[-_\s]*/i, '').trim();
  if (/^\d+$/.test(stripped)) {
    // Keep as clean integer string without pointless leading zeros
    return String(parseInt(stripped, 10));
  }
  return '';
}

/**
 * Formats a reel's dealCode as "#101", or "" if absent/invalid.
 */
export function formatDealCode(raw: unknown): string {
  const clean = normalizeDealCode(raw);
  return clean ? `#${clean}` : '';
}

/**
 * Detects whether a search query is looking up a numeric deal code
 * (supports "101", "#101", "deal-101", "deal 101", "DEAL101").
 */
export function parseDealSearchQuery(query: string): string | null {
  const trimmed = query.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(?:#\s*|deal[-_\s]*)?(\d+)$/i);
  if (!match) return null;
  return String(parseInt(match[1], 10));
}

/**
 * Computes the highest numeric dealCode present in a list of reels.
 */
export function getMaxDealCode(reels: Pick<ReelPost, 'dealCode'>[]): number {
  let max = DEAL_CODE_START;
  for (const r of reels) {
    const clean = normalizeDealCode(r.dealCode);
    if (clean) {
      const n = parseInt(clean, 10);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max;
}

/**
 * Deterministically ensures every reel has a unique numeric dealCode (starting from 101)
 * without mutating the source array. Existing stored dealCodes are always preserved.
 */
export function ensureReelsHaveDealCodes(reels: ReelPost[]): ReelPost[] {
  const used = new Set<string>();
  for (const r of reels) {
    const clean = normalizeDealCode(r.dealCode);
    if (clean) used.add(clean);
  }

  // Assign fallback codes oldest-first so existing reels keep stable codes when new ones arrive
  const missingByAge = reels
    .filter((r) => !normalizeDealCode(r.dealCode))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.id.localeCompare(b.id));

  const assigned = new Map<string, string>();
  let cursor = DEAL_CODE_START + 1;
  for (const r of missingByAge) {
    while (used.has(String(cursor))) {
      cursor += 1;
    }
    const code = String(cursor);
    used.add(code);
    assigned.set(r.id, code);
    cursor += 1;
  }

  return reels.map((r) => {
    const existing = normalizeDealCode(r.dealCode);
    if (existing) {
      return existing === r.dealCode ? r : { ...r, dealCode: existing };
    }
    return { ...r, dealCode: assigned.get(r.id) || String(DEAL_CODE_START + 1) };
  });
}

/**
 * Allocates the next unique sequential dealCode using a Firestore counter transaction
 * (`counters/deals`), safely respecting any already-used codes and falling back offline.
 */
export async function allocateNextDealCode(existingCodes: string[] = []): Promise<string> {
  let maxLocal = DEAL_CODE_START;
  for (const raw of existingCodes) {
    const clean = normalizeDealCode(raw);
    if (clean) {
      const n = parseInt(clean, 10);
      if (Number.isFinite(n) && n > maxLocal) maxLocal = n;
    }
  }

  try {
    const counterRef = doc(db, 'counters', 'deals');
    const nextCode = await runTransaction(db, async (tx) => {
      const snap = await tx.get(counterRef);
      const storedLast = snap.exists() ? Number(snap.data()?.lastCode ?? DEAL_CODE_START) : DEAL_CODE_START;
      const safeStored = Number.isFinite(storedLast) ? Math.floor(storedLast) : DEAL_CODE_START;
      const next = Math.max(safeStored, maxLocal) + 1;
      tx.set(counterRef, { lastCode: next, updatedAt: Date.now() }, { merge: true });
      return String(next);
    });
    return nextCode;
  } catch {
    return String(maxLocal + 1);
  }
}

/**
 * Builds a shareable deep link that opens the exact deal card immediately.
 * Uses `?code=101` when a numeric dealCode is available, otherwise `?deal=ID`.
 */
export function buildDealDeepLink(reel: Pick<ReelPost, 'id' | 'dealCode'>): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://solvereel.web.app';
  const code = normalizeDealCode(reel.dealCode);
  if (code) {
    return `${origin}/?code=${encodeURIComponent(code)}`;
  }
  return `${origin}/?deal=${encodeURIComponent(reel.id)}`;
}

/**
 * Returns true if the given dealCode is already used by another reel.
 */
export function isDealCodeTaken(
  code: string,
  reels: Pick<ReelPost, 'id' | 'dealCode'>[],
  excludeReelId?: string
): boolean {
  const clean = normalizeDealCode(code);
  if (!clean) return false;
  return reels.some(
    (r) => r.id !== excludeReelId && normalizeDealCode(r.dealCode) === clean
  );
}
