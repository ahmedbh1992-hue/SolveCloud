const CACHE_NAME = 'hotdeals-pwa-shell-v1';

const SHELL_ASSETS = [
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

const BYPASS_KEYWORDS = [
  'monetag',
  'n6wxm',
  'vignette',
  'cpagrip',
  'cpalead',
  'ogads',
  'adblue',
  'adworkmedia',
  'amazon',
  'amzn.to',
  'aliexpress',
  'alibaba',
  'temu',
  'shein',
  'ebay',
  'noon.com',
  'jumia',
  'walmart',
  'firestore',
  'firebase',
  'googleapis',
  'cloudinary',
  'youtube',
  'youtu.be',
  '/api/',
  'trkapp',
  'fasttrk',
  'mobverify',
  'locker',
];

function shouldBypassRequest(request) {
  if (request.method !== 'GET') return true;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return true;
  }

  // Always bypass non-HTTP(S) schemes (e.g. chrome-extension)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return true;
  }

  // Strictly bypass all cross-origin requests (ads, Monetag, CPA, Amazon, APIs, videos)
  if (url.origin !== self.location.origin) {
    return true;
  }

  const lower = url.href.toLowerCase();
  if (BYPASS_KEYWORDS.some((kw) => lower.includes(kw))) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .catch(() => undefined)
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept or cache ads, external links, offers, or API mutations
  if (shouldBypassRequest(request)) {
    return;
  }

  const url = new URL(request.url);

  // Only cache static manifest & icon files from same origin
  const isStaticIconOrManifest =
    url.pathname === '/manifest.json' || url.pathname.startsWith('/icons/');

  if (isStaticIconOrManifest) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response && response.ok && response.type === 'basic') {
              const copy = response.clone();
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, copy))
                .catch(() => undefined);
            }
            return response;
          })
      )
    );
    return;
  }

  // Network-only pass-through for app routes and offer content to avoid stale data
  event.respondWith(fetch(request));
});
