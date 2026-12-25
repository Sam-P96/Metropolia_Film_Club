// Kino Kaverit's service worker: push notifications only
// (backend/utils/push.js sends them, src/utils/push.js turns them on). It
// never caches anything, so the site is always the newest.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

// Safari stops sending to a site whose pushes don't show anything, so there
// every push shows. Elsewhere, one that arrives while you're looking at the
// site goes to the page instead (Notifications lights up as usual).
//
// Gym Kaverit's rest timer is the one that has to be heard: it only goes to
// the page if the page in front says it rang for that rest itself
// (src/utils/gym/sound.js). Otherwise, with Gym Kaverit in another tab,
// another app in front (YouTube) or the phone locked, it shows, and the
// phone buzzes and sounds as its settings for this site's notifications say.
const SAFARI = /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Android|Edg/.test(navigator.userAgent)

// How long the pages in front get to say they have it.
const ASK_MS = 1000

// Gives `data` to the pages in front; resolves to whether one said it has
// it covered.
function askPages(pages, data) {
  return new Promise((resolve) => {
    let left = pages.length
    const done = (covered) => {
      clearTimeout(timer)
      resolve(covered)
    }
    const timer = setTimeout(() => resolve(false), ASK_MS)
    for (const page of pages) {
      const channel = new MessageChannel()
      channel.port1.onmessage = (event) => {
        if (event.data?.covered) done(true)
        else if (--left === 0) done(false)
      }
      page.postMessage({ type: 'push', push: data }, [channel.port2])
    }
  })
}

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
      const rest = data.kind === 'gymRest'
      if (looking.length && !SAFARI && data.kind !== 'test') {
        if (!rest) {
          for (const client of looking) client.postMessage({ type: 'push', push: data })
          return
        }
        if (await askPages(looking, data)) return
      }
      await self.registration.showNotification(data.title || 'Kino Kaverit', {
        body: data.body || '',
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-96.png',
        tag: data.tag,
        renotify: Boolean(data.tag),
        // Android 8 on goes by the phone's settings for the site's
        // notifications instead; older ones, and some browsers, by this.
        vibrate: rest ? [300, 120, 300, 120, 300] : undefined,
        silent: false,
        timestamp: Number.isFinite(data.at) ? data.at : undefined,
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
