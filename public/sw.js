/*
 * GeoWrisX AD — service worker
 * Offline shell + hashed-asset caching. Never caches /api/* (auth-scoped).
 *
 * Strategy
 *   navigation  -> network first (always a fresh build), cached shell offline
 *   /assets/*   -> cache first (content-hashed, immutable)
 *   icons/manifest/theme-init -> stale-while-revalidate
 */
const VERSION = 'gx-pwa-v3';
const SHELL_CACHE = `${VERSION}-shell`;
const ASSET_CACHE = `${VERSION}-assets`;
const MAX_ASSETS = 120;

const SHELL = [
  '/offline',
  '/manifest.webmanifest',
  '/theme-init.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
];

const ASSET_PATTERN = /\/assets\/[A-Za-z0-9._-]+\.(?:js|css)/g;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await Promise.all(SHELL.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.ok) await cache.put(url, res);
      } catch {
        /* offline during install — keep whatever we have */
      }
    }));
    // Store the current build's HTML with its hashed JS/CSS so a cold offline
    // launch still boots the real app instead of a blank screen.
    try {
      const res = await fetch(new Request('/', { cache: 'reload' }));
      if (res && res.ok) await rememberBuild(res);
    } catch {
      /* offline during install */
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Same-origin only; API responses depend on the Clerk session.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(handleNavigate(req, url));
    return;
  }
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(req));
    return;
  }
  if (
    url.pathname.startsWith('/icons/')
    || url.pathname === '/manifest.webmanifest'
    || url.pathname === '/theme-init.js'
  ) {
    event.respondWith(staleWhileRevalidate(req));
  }
});

async function handleNavigate(req, url) {
  try {
    const res = await fetch(req);
    if (res && res.ok && url.pathname === '/' && (res.headers.get('content-type') || '').includes('text/html')) {
      // Refresh the offline copy in the background; never delay the response.
      rememberBuild(res.clone()).catch(() => {});
    }
    return res;
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (await cache.match('/')) || (await cache.match('/offline')) || Response.error();
  }
}

/** Cache the SPA shell and every hashed asset it references. */
async function rememberBuild(res) {
  const html = await res.text();
  const shell = await caches.open(SHELL_CACHE);
  await shell.put('/', new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  }));

  const urls = [...new Set(html.match(ASSET_PATTERN) || [])];
  if (!urls.length) return;
  const assets = await caches.open(ASSET_CACHE);
  await Promise.all(urls.map(async (url) => {
    try {
      if (await assets.match(url)) return;
      const asset = await fetch(url, { cache: 'no-cache' });
      if (asset && asset.ok) await assets.put(url, asset);
    } catch {
      /* retry on the next online navigation */
    }
  }));
  await trimCache(assets);
}

async function cacheFirst(req) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      cache.put(req, res.clone()).then(() => trimCache(cache)).catch(() => {});
    }
    return res;
  } catch {
    return hit || Response.error();
  }
}

async function staleWhileRevalidate(req) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(req);
  const network = fetch(req)
    .then((res) => {
      if (res && res.ok) {
        cache.put(req, res.clone()).then(() => trimCache(cache)).catch(() => {});
      }
      return res;
    })
    .catch(() => null);
  if (hit) return hit;
  const fresh = await network;
  return fresh || Response.error();
}

async function trimCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_ASSETS) return;
  const extra = keys.length - MAX_ASSETS;
  for (let i = 0; i < extra; i += 1) {
    await cache.delete(keys[i]);
  }
}
