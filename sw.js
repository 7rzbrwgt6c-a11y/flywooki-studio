'use strict';

// Cache only the static Flywooki Studio application shell.
// API traffic (including Supabase REST/Auth/Storage) is intentionally never cached.
const CACHE_NAME = 'flywooki-studio-static-v2';
const APP_BASE = new URL(self.registration.scope);

const APP_SHELL_URLS = [
  new URL('./', APP_BASE).href,
  new URL('./index.html', APP_BASE).href,
  new URL('./logo-flywooki.png', APP_BASE).href,
  new URL('./icon-512.png', APP_BASE).href,
  new URL('./manifest.webmanifest', APP_BASE).href
];

const APP_SHELL_PATHS = new Set(
  APP_SHELL_URLS.map((assetUrl) => new URL(assetUrl).pathname)
);

function isInsideAppScope(url) {
  return url.origin === APP_BASE.origin && url.pathname.startsWith(APP_BASE.pathname);
}

function isAppShellRequest(request) {
  const url = new URL(request.url);
  return isInsideAppScope(url) && APP_SHELL_PATHS.has(url.pathname);
}

async function updateCachedAsset(request, response) {
  // Only cache successful same-origin responses for the explicit shell allowlist.
  if (!response || !response.ok || response.type !== 'basic') return response;

  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
  return response;
}

async function fetchAppShellResource(request) {
  try {
    // Revalidate the app shell with the network instead of trusting the browser HTTP cache.
    const response = await fetch(request, { cache: 'no-cache' });
    return await updateCachedAsset(request, response);
  } catch (error) {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

    // Navigation fallback is the known application entry point, never an API response.
    if (request.mode === 'navigate') {
      const appEntry = await cache.match(new URL('./index.html', APP_BASE).href);
      if (appEntry) return appEntry;
    }

    return new Response('Flywooki Studio jest obecnie offline.', {
      status: 503,
      statusText: 'Service Unavailable',
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
      }
    });
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);

    // A failed optional asset must not prevent the new worker from installing.
    await Promise.all(APP_SHELL_URLS.map(async (assetUrl) => {
      try {
        const response = await fetch(assetUrl, { cache: 'reload' });
        if (response.ok && response.type === 'basic') {
          await cache.put(assetUrl, response);
        }
      } catch (error) {
        // Keep installing; online requests can still load the asset later.
      }
    }));

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();

    // Remove only caches owned by this application; leave unrelated origin caches alone.
    await Promise.all(cacheNames
      .filter((name) => name.startsWith('flywooki-studio-') && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));

    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);

  // Navigation is network-first so users receive the current deployed app.
  // Offline fallback is the locally cached index.html application shell.
  if (request.mode === 'navigate' && isInsideAppScope(requestUrl)) {
    event.respondWith(fetchAppShellResource(request));
    return;
  }

  // Cache only explicitly listed static shell files. All other requests pass through
  // directly to the network without Cache API lookup or storage.
  if (isAppShellRequest(request)) {
    event.respondWith(fetchAppShellResource(request));
  }
});
