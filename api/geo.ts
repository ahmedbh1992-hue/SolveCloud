// Serverless geo endpoint (Vercel / Node compatible)
// Reads edge geo headers when available (Vercel, Cloudflare, App Engine),
// falling back to a lightweight HTTPS IP lookup with strict timeout.

interface GeoResponsePayload {
  country: string;
  city: string;
  region: string;
  source: 'edge-header' | 'ip-lookup' | 'fallback';
}

function readHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string {
  const raw = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(raw)) return String(raw[0] || '').trim();
  return String(raw || '').trim();
}

function safeDecode(value: string): string {
  if (!value) return '';
  try {
    return decodeURIComponent(value).trim();
  } catch {
    return value.trim();
  }
}

export async function resolveRequestGeo(
  headers: Record<string, string | string[] | undefined>
): Promise<GeoResponsePayload> {
  const edgeCountry = (
    readHeader(headers, 'x-vercel-ip-country') ||
    readHeader(headers, 'cf-ipcountry') ||
    readHeader(headers, 'x-appengine-country') ||
    ''
  ).toUpperCase();

  const edgeCity = safeDecode(
    readHeader(headers, 'x-vercel-ip-city') ||
      readHeader(headers, 'cf-ipcity') ||
      readHeader(headers, 'x-appengine-city') ||
      ''
  );

  const edgeRegion = safeDecode(
    readHeader(headers, 'x-vercel-ip-country-region') ||
      readHeader(headers, 'x-appengine-region') ||
      ''
  );

  if (/^[A-Z]{2}$/.test(edgeCountry) && edgeCountry !== 'ZZ' && edgeCountry !== 'XX') {
    return {
      country: edgeCountry,
      city: edgeCity,
      region: edgeRegion,
      source: 'edge-header',
    };
  }

  // Fallback HTTPS lookup using requester IP if present
  const forwarded = readHeader(headers, 'x-forwarded-for');
  const clientIp = forwarded.split(',')[0]?.trim() || '';
  const isPrivateIp =
    !clientIp ||
    clientIp === '127.0.0.1' ||
    clientIp === '::1' ||
    clientIp.startsWith('10.') ||
    clientIp.startsWith('192.168.') ||
    clientIp.startsWith('172.16.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const endpoint = isPrivateIp
      ? 'https://ipapi.co/json/'
      : `https://ipapi.co/${encodeURIComponent(clientIp)}/json/`;
    const resp = await fetch(endpoint, { signal: controller.signal });
    if (resp.ok) {
      const data = (await resp.json()) as {
        country_code?: string;
        city?: string;
        region?: string;
      };
      const country = String(data?.country_code || '').toUpperCase().trim();
      if (/^[A-Z]{2}$/.test(country)) {
        return {
          country,
          city: String(data?.city || '').trim(),
          region: String(data?.region || '').trim(),
          source: 'ip-lookup',
        };
      }
    }
  } catch {
    // Fall through to safe GLOBAL fallback
  } finally {
    clearTimeout(timer);
  }

  return {
    country: 'GLOBAL',
    city: '',
    region: '',
    source: 'fallback',
  };
}

interface MinimalReq {
  headers: Record<string, string | string[] | undefined>;
}

interface MinimalRes {
  setHeader: (name: string, value: string) => void;
  statusCode: number;
  end: (body: string) => void;
}

export default async function handler(req: MinimalReq, res: MinimalRes): Promise<void> {
  try {
    const geo = await resolveRequestGeo(req.headers || {});
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.statusCode = 200;
    res.end(JSON.stringify(geo));
  } catch {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.statusCode = 200;
    res.end(JSON.stringify({ country: 'GLOBAL', city: '', region: '', source: 'fallback' }));
  }
}
