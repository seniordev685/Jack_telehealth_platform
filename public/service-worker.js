// Jack Teletherapy Service Worker
const CACHE_NAME = 'jack-teletherapy-v2'
const RUNTIME_CACHE = 'jack-teletherapy-runtime-v2'

// Assets to cache on install
const PRECACHE_URLS = ['/', '/offline', '/icon-192x192.png', '/icon-512x512.png']

// Install event - precache essential assets
self.addEventListener('install', event => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(cache => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  )
})

// Activate event - clean up old caches
self.addEventListener('activate', event => {
  const currentCaches = [CACHE_NAME, RUNTIME_CACHE]
  event.waitUntil(
    caches
      .keys()
      .then(cacheNames => cacheNames.filter(cacheName => !currentCaches.includes(cacheName)))
      .then(cachesToDelete =>
        Promise.all(cachesToDelete.map(cacheToDelete => caches.delete(cacheToDelete)))
      )
      .then(() => self.clients.claim())
  )
})

// Fetch event - network-first strategy for API calls, cache-first for assets
self.addEventListener('fetch', event => {
  // Skip cross-origin requests and non-GET requests
  if (!event.request.url.startsWith(self.location.origin) || event.request.method !== 'GET') {
    return
  }

  // Handle API requests with network-first strategy
  if (event.request.url.includes('/api/')) {
    event.respondWith(
      fetch(event.request)
        .then(response => {
          // Clone the response before caching
          const responseToCache = response.clone()
          caches.open(RUNTIME_CACHE).then(cache => {
            cache.put(event.request, responseToCache)
          })
          return response
        })
        .catch(() => {
          // If network fails, try to serve from cache
          return caches.match(event.request)
        })
    )
    return
  }

  // Handle assets and pages with cache-first strategy
  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      if (cachedResponse) {
        return cachedResponse
      }

      return fetch(event.request).then(response => {
        // Don't cache non-successful responses
        if (!response || response.status !== 200 || response.type === 'error') {
          return response
        }

        // Clone the response before caching
        const responseToCache = response.clone()

        caches.open(RUNTIME_CACHE).then(cache => {
          cache.put(event.request, responseToCache)
        })

        return response
      })
    })
  )
})

// Handle push notifications
self.addEventListener('push', event => {
  const options = {
    body: event.data ? event.data.text() : 'New notification',
    icon: '/icon-192x192.png',
    badge: '/icon-96x96.png',
    vibrate: [200, 100, 200],
    tag: 'jack-teletherapy-notification',
    requireInteraction: false,
  }

  event.waitUntil(self.registration.showNotification('Jack Teletherapy', options))
})

// Handle notification clicks
self.addEventListener('notificationclick', event => {
  event.notification.close()

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clientList => {
      // If a window is already open, focus it
      for (const client of clientList) {
        if (client.url === '/' && 'focus' in client) {
          return client.focus()
        }
      }
      // Otherwise, open a new window
      if (clients.openWindow) {
        return clients.openWindow('/')
      }
    })
  )
})

// Handle background sync
self.addEventListener('sync', event => {
  if (event.tag === 'sync-appointments') {
    event.waitUntil(syncAppointments())
  }
})

// Sync appointments in background
async function syncAppointments() {
  try {
    // This would sync any pending appointment data
    console.log('Background sync: Syncing appointments...')
    // Implementation would go here
    return Promise.resolve()
  } catch (error) {
    console.error('Background sync failed:', error)
    return Promise.reject(error)
  }
}
