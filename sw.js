'use strict';

// Cache only the current Flywooki Studio application shell.
// API traffic (including Supabase REST/Auth/Storage) is intentionally never cached.
const CACHE_NAME = 'flywooki-studio-static-v3';
const APP_BASE = new URL(self.registration.scope);

const APP_SHELL_URLS = [
  new URL('./', APP_BASE).href,
  new URL('./index.html', APP_BASE).href,
  new URL('./logo-flywooki.png', APP_BASE).href,
  new URL('./icon-512.png', APP_BASE).href,
  new URL('./manifest.webmanifest', APP_BASE).href
];

// Old standalone prototypes are no longer entry points.
// Bookmarks to these filenames are redirected to the current application.
const LEGACY_ENTRY_PATHS = new Set([
  new URL('./index-v03-backup.html', APP_BASE).pathname,
  new URL('./index0.5.5_backup.html', APP_BASE).pathname
]);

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
  if (!response || !response.ok || response.type !== 'basic') return response;
  const cache = await caches.open(CACHE_NAME);
  await cache.put(request, response.clone());
  return response;
}

async function fetchAppShellResource(request) {
  try {
    const response = await fetch(request, { cache: 'no-cache' });
    return await updateCachedAsset(request, response);
  } catch (error) {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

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
  if (!isInsideAppScope(requestUrl)) return;

  if (request.mode === 'navigate' && LEGACY_ENTRY_PATHS.has(requestUrl.pathname)) {
    event.respondWith(Response.redirect(new URL('./index.html', APP_BASE).href, 302));
    return;
  }

  // FSM CLIENT is a separate application under /client/. Let its HTML and
  // navigation pass through unchanged; the ADMIN shell must never answer its route.
  const clientEntryPath = new URL('./client', APP_BASE).pathname;
  const clientBasePath = new URL('./client/', APP_BASE).pathname;
  if (request.mode === 'navigate' &&
      (requestUrl.pathname === clientEntryPath || requestUrl.pathname.startsWith(clientBasePath))) return;

  // The ADMIN shell handles only its own root entry point, not every route on the origin.
  const adminEntryPaths = new Set([
    new URL('./', APP_BASE).pathname,
    new URL('./index.html', APP_BASE).pathname
  ]);
  if (request.mode === 'navigate' && adminEntryPaths.has(requestUrl.pathname)) {
    event.respondWith(fetchAppShellResource(request));
    return;
  }

  if (isAppShellRequest(request)) {
    event.respondWith(fetchAppShellResource(request));
  }
});
