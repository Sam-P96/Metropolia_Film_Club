// Kino Kaverit's service worker: push notifications only
// (backend/utils/push.js sends them, src/utils/push.js turns them on). It
// never caches anything, so the site is always the newest.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// Safari stops sending to a site whose pushes don't show anything, so there
// every push shows. Elsewhere, one that arrives while you're looking at the
// site goes to the page instead (Notifications lights up as usual; Gym
// Kaverit rings by itself).
const SAFARI = /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Android|Edg/.test(navigator.userAgent)

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { body: event.data ? event.data.text() : '' }
  }

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const looking = windows.filter((client) => client.visibilityState === 'visible' && client.focused)
      if (looking.length && !SAFARI && data.kind !== 'test') {
        for (const client of looking) client.postMessage({ type: 'push', push: data })
        return
      }
      const rest = data.kind === 'gymRest'
      await self.registration.showNotification(data.title || 'Kino Kaverit', {
        body: data.body || '',
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        tag: data.tag,
        renotify: Boolean(data.tag),
        vibrate: rest ? [300, 120, 300, 120, 300] : undefined,
        data: { url: data.url || '/feed' },
      })
    })()
  )
})

// Tapping one opens its page: in the site's tab if it's open, otherwise a
// new one.
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || '/feed', self.location.origin)

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin)
      if (open) {
        await open.focus()
        open.postMessage({ type: 'push-open', url: url.pathname + url.search })
        return
      }
      await self.clients.openWindow(url.href)
    })()
  )
})
