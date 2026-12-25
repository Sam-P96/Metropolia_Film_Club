import { useEffect, useState } from 'react'
import { NOTIFICATIONS_SEEN_EVENT, getUnread } from '../services/feed'
import { getCurrentUser, updateCurrentUser } from '../utils/currentUser'

// How often the nav asks whether anything new has come in. Each ask is
// tiny (the server only checks whether there's at least one), and it's
// skipped while the tab is in the background.
const CHECK_EVERY_MS = 60 * 1000
const NOTHING = { unread: false, games: false }

// Settings changed on another device (Kino Kaverit Extra, push
// notifications, and whether they can use Macro Log Kaverit) come with each
// check, so the nav's Extra tab and the Extra page follow.
function keepSettingsInStep({ extra, push, macro = null }) {
  const user = getCurrentUser()
  if (!user || extra === undefined) return
  if (user.extra !== extra || JSON.stringify(user.push) !== JSON.stringify(push) || (user.macro ?? null) !== macro) updateCurrentUser({ extra, push, macro })
}

// Whether the logged-in member has unread notifications, for the bell in
// the nav: { unread, games } (services/feed.js getUnread). Asked again
// every minute, on every page change, when they come back to the tab, and
// straight after they open Notifications. Always "nothing" when `enabled`
// is false, for logged-out visitors.
export default function useUnread(enabled, page) {
  const [state, setState] = useState(NOTHING)

  useEffect(() => {
    if (!enabled) return

    let stopped = false
    const check = () => {
      if (document.hidden) return
      getUnread()
        .then((data) => {
          if (stopped) return
          setState({ unread: Boolean(data.unread), games: Boolean(data.games) })
          keepSettingsInStep(data)
        })
        .catch(() => {})
    }

    check()
    const timer = setInterval(check, CHECK_EVERY_MS)
    window.addEventListener(NOTIFICATIONS_SEEN_EVENT, check)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)

    return () => {
      stopped = true
      clearInterval(timer)
      window.removeEventListener(NOTIFICATIONS_SEEN_EVENT, check)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [enabled, page])

  return enabled ? state : NOTHING
}
