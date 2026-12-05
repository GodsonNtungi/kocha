// Network first for pages. The offline page shows only when the device really is offline;
// other failures (a bad link, a server error) are left to the browser. API calls are never cached.
const CACHE = 'kocha-v2'
const OFFLINE = '/offline.html'

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, '/icon-192.png'])))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    fetch(event.request).catch(async (err) => {
      if (self.navigator.onLine) throw err
      return (await caches.match(OFFLINE)) ?? Response.error()
    }),
  )
})
