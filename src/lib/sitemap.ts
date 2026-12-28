import type { ReelPost } from '../types';
import { buildDealPath } from './dealSeo';
import { isReelPending, isReelRejected } from './reelStatus';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(timestamp?: number): string {
  if (typeof timestamp === 'number' && Number.isFinite(timestamp) && timestamp > 0) {
    try {
      return new Date(timestamp).toISOString().split('T')[0];
    } catch {
      // Fallback below
    }
  }
  return new Date().toISOString().split('T')[0];
}

export interface SitemapEntry {
  loc: string;
  lastmod: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
}

/**
 * Generates sitemap entries for the home feed plus all publicly published deals.
 */
export function buildDealSitemapEntries(
  reels: ReelPost[],
  baseUrl: string
): SitemapEntry[] {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const entries: SitemapEntry[] = [
    {
      loc: `${cleanBase}/`,
      lastmod: toIsoDate(Date.now()),
      changefreq: 'daily',
      priority: '1.0',
    },
    {
      loc: `${cleanBase}/trends`,
      lastmod: toIsoDate(Date.now()),
      changefreq: 'daily',
      priority: '0.9',
    },
  ];

  const seen = new Set<string>();
  for (const reel of reels) {
    if (!reel || !reel.id || reel.isHidden) continue;
    if (isReelPending(reel) || isReelRejected(reel)) continue;
    const loc = `${cleanBase}${buildDealPath(reel)}`;
    if (seen.has(loc)) continue;
    seen.add(loc);
    entries.push({
      loc,
      lastmod: toIsoDate(reel.createdAt),
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  return entries;
}

/**
 * Generates valid `sitemap.xml` content from published reels.
 */
export function generateSitemapXml(reels: ReelPost[], baseUrl: string): string {
  const entries = buildDealSitemapEntries(reels, baseUrl);
  const urlTags = entries
    .map(
      (entry) =>
        `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>\n    <lastmod>${escapeXml(
          entry.lastmod
        )}</lastmod>\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${
          entry.priority
        }</priority>\n  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlTags}\n</urlset>\n`;
}

/**
 * Generates a clean `robots.txt` pointing crawlers to the sitemap.
 */
export function generateRobotsTxt(baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `User-agent: *\nAllow: /\nAllow: /deal/\nDisallow: /api/\n\nSitemap: ${cleanBase}/sitemap.xml\n`;
}
