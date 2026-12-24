import { useMemo, useSyncExternalStore } from 'react'
import { CURRENT_USER_EVENT, LOGIN_EXPIRED_EVENT } from '../utils/currentUser'

// The logged-in member as the stored login has them (utils/currentUser.js),
// kept up to date: a setting they save (updateCurrentUser), logging in or
// out in another tab, a login that expired. null when logged out.

function subscribe(onChange) {
  window.addEventListener(CURRENT_USER_EVENT, onChange)
  window.addEventListener(LOGIN_EXPIRED_EVENT, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(CURRENT_USER_EVENT, onChange)
    window.removeEventListener(LOGIN_EXPIRED_EVENT, onChange)
    window.removeEventListener('storage', onChange)
  }
}

// The stored string, which stays the same until it changes, so React only
// renders again when it does. Logging in on this page is caught too, since
// the page renders again then anyway.
const stored = () => localStorage.getItem('user')

export default function useCurrentUser() {
  const text = useSyncExternalStore(subscribe, stored)
  return useMemo(() => {
    try {
      return text ? JSON.parse(text) : null
    } catch {
      return null
    }
  }, [text])
}
