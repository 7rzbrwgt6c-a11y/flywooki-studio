'use strict';
// FSM ADMIN no longer uses a service worker. This compatibility worker retires old
// registrations and deletes only static-shell caches; localStorage/IndexedDB are untouched.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('flywooki-studio-')).map(key=>caches.delete(key)));
  await self.registration.unregister();
  await self.clients.claim();
})()));
