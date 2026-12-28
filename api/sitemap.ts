interface SitemapRequest {
  headers?: Record<string, string | string[] | undefined>;
}

interface SitemapResponse {
  statusCode?: number;
  setHeader(name: string, value: string): void;
  end(body: string): void;
}

interface MinimalSitemapDeal {
  id: string;
  dealCode?: string;
  productTitle?: string;
  caption?: string;
  status?: string;
  isHidden?: boolean;
  createdAt?: number;
}

function getHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  key: string
): string {
  if (!headers) return '';
  const val = headers[key] ?? headers[key.toLowerCase()];
  if (Array.isArray(val)) return (val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

function resolveBaseUrl(req: SitemapRequest): string {
  const configured = process.env.APP_URL || process.env.VERCEL_URL || '';
  if (configured) {
    return configured.startsWith('http')
      ? configured.replace(/\/+$/, '')
      : `https://${configured.replace(/\/+$/, '')}`;
  }
  const host = getHeader(req.headers, 'x-forwarded-host') || getHeader(req.headers, 'host');
  const proto = getHeader(req.headers, 'x-forwarded-proto') || 'https';
  if (host) return `${proto}://${host}`.replace(/\/+$/, '');
  return 'https://solvereel.web.app';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeDealCode(raw?: string): string {
  const stripped = (raw || '').trim().replace(/^#/, '').replace(/^deal[-_\s]*/i, '').trim();
  return /^\d+$/.test(stripped) ? String(parseInt(stripped, 10)) : '';
}

function slugifyDealText(input: string, maxLength = 48): string {
  const cleaned = (input || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!cleaned) return '';
  if (cleaned.length <= maxLength) return cleaned;
  const trimmed = cleaned.slice(0, maxLength);
  const lastDash = trimmed.lastIndexOf('-');
  return (lastDash > 12 ? trimmed.slice(0, lastDash) : trimmed).replace(/-+$/g, '');
}

function buildDealSlug(deal: MinimalSitemapDeal): string {
  const code = normalizeDealCode(deal.dealCode);
  const suffix = code || slugifyDealText(deal.id, 32) || deal.id;
  const baseSlug = slugifyDealText((deal.productTitle || deal.caption || '').trim(), 48);
  if (baseSlug) return `${baseSlug}-${suffix}`;
  return code ? `deal-${code}` : suffix;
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

function extractFirestoreString(field: Record<string, unknown> | undefined): string {
  return typeof field?.stringValue === 'string' ? field.stringValue : '';
}

function extractFirestoreNumber(field: Record<string, unknown> | undefined): number {
  if (typeof field?.integerValue === 'string') return Number(field.integerValue) || 0;
  if (typeof field?.doubleValue === 'number') return field.doubleValue;
  return 0;
}

function extractFirestoreBool(field: Record<string, unknown> | undefined): boolean {
  return Boolean(field?.booleanValue);
}

async function fetchPublishedFirestoreDeals(): Promise<MinimalSitemapDeal[]> {
  try {
    const endpoint =
      'https://firestore.googleapis.com/v1/projects/solvereel/databases/(default)/documents/reels?pageSize=200';
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(endpoint, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      documents?: Array<{
        name?: string;
        fields?: Record<string, Record<string, unknown>>;
      }>;
    };
    if (!Array.isArray(json.documents)) return [];

    return json.documents
      .map((docItem): MinimalSitemapDeal | null => {
        const nameParts = (docItem.name || '').split('/');
        const id = nameParts[nameParts.length - 1] || '';
        const f = docItem.fields;
        if (!id || !f) return null;
        return {
          id,
          dealCode: extractFirestoreString(f.dealCode),
          productTitle: extractFirestoreString(f.productTitle),
          caption: extractFirestoreString(f.caption),
          status: extractFirestoreString(f.status) || 'active',
          isHidden: extractFirestoreBool(f.isHidden),
          createdAt: extractFirestoreNumber(f.createdAt) || Date.now(),
        };
      })
      .filter((d): d is MinimalSitemapDeal => Boolean(d));
  } catch {
    return [];
  }
}

export default async function handler(req: SitemapRequest, res: SitemapResponse) {
  const baseUrl = resolveBaseUrl(req);
  const deals = await fetchPublishedFirestoreDeals();

  const seen = new Set<string>();
  const urlTags: string[] = [
    `  <url>\n    <loc>${escapeXml(`${baseUrl}/`)}</loc>\n    <lastmod>${escapeXml(
      toIsoDate(Date.now())
    )}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`,
    `  <url>\n    <loc>${escapeXml(`${baseUrl}/trends`)}</loc>\n    <lastmod>${escapeXml(
      toIsoDate(Date.now())
    )}</lastmod>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`,
  ];

  for (const deal of deals) {
    if (!deal.id || deal.isHidden) continue;
    const status = (deal.status || '').toLowerCase();
    if (status === 'pending' || status === 'rejected') continue;
    const loc = `${baseUrl}/deal/${encodeURIComponent(buildDealSlug(deal))}`;
    if (seen.has(loc)) continue;
    seen.add(loc);
    urlTags.push(
      `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${escapeXml(
        toIsoDate(deal.createdAt)
      )}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`
    );
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlTags.join(
    '\n'
  )}\n</urlset>\n`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.end(xml);
}
