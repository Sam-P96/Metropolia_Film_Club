import { getPushKey, savePushDevice, forgetPushDevice } from '../services/push'

// Push notifications in this browser (public/sw.js shows them). Turning them
// on asks the browser for permission, subscribes this device with the
// site's key, and gives the server the subscription.

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const fromHomeScreen = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true

// What this browser can do: 'ok', 'blocked' (the member said no, which only
// their browser's settings can undo), 'home-screen' (an iPhone or iPad,
// where they only work for a site added to the Home Screen) or 'unsupported'.
export function pushSupport() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isApple() && !fromHomeScreen() ? 'home-screen' : 'unsupported'
  }
  return Notification.permission === 'denied' ? 'blocked' : 'ok'
}

export const SUPPORT_TEXT = {
  blocked: "Notifications are blocked for this site. Allow them in your browser's settings for Kino Kaverit, then turn this on again.",
  'home-screen': 'On an iPhone or iPad, add Kino Kaverit to your Home Screen first (Share, then Add to Home Screen), open it from there and turn this on.',
  unsupported: "This browser can't get push notifications. Try Chrome, Edge, Firefox or Safari.",
}

function keyBytes(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0))
}

function sameKey(subscription, publicKey) {
  const key = subscription.options?.applicationServerKey
  if (!key) return true
  const mine = keyBytes(publicKey)
  const theirs = new Uint8Array(key)
  return mine.length === theirs.length && mine.every((byte, i) => byte === theirs[i])
}

// A name for this device, so the member can tell them apart: "Android, Chrome".
function deviceName() {
  const ua = navigator.userAgent
  const system = /Android/.test(ua)
    ? 'Android'
    : isApple() && /Mobile|iPad/.test(ua)
      ? 'iPhone or iPad'
      : /Windows/.test(ua)
        ? 'Windows'
        : /Mac/.test(ua)
          ? 'Mac'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Device'
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'a browser'
  return `${system}, ${browser}`
}

let registering = null
function registration() {
  registering ??= navigator.serviceWorker.register('/sw.js', { scope: '/' }).then(() => navigator.serviceWorker.ready)
  return registering
}

// This device's subscription, or null.
export async function pushHere() {
  if (pushSupport() !== 'ok' || Notification.permission !== 'granted') return null
  const found = await navigator.serviceWorker.getRegistration('/')
  return (await found?.pushManager.getSubscription()) ?? null
}

// From a tap (browsers only ask then). Resolves to the subscription;
// throws with what went wrong.
export async function turnOnPushHere() {
  const support = pushSupport()
  if (support !== 'ok') throw new Error(SUPPORT_TEXT[support])
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error(permission === 'denied' ? SUPPORT_TEXT.blocked : 'Allow notifications when your browser asks, to get them.')

  const ready = await registration()
  const { publicKey } = await getPushKey()
  let subscription = await ready.pushManager.getSubscription()
  // One made with another key (the server's changed) can't be sent to.
  if (subscription && !sameKey(subscription, publicKey)) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await ready.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  await savePushDevice(subscription.toJSON(), deviceName())
  return subscription
}

export async function turnOffPushHere() {
  const subscription = await pushHere()
  if (!subscription) return
  await forgetPushDevice(subscription.endpoint).catch(() => {})
  await subscription.unsubscribe().catch(() => {})
}

// On opening the site with push on: the browser can change a subscription
// by itself, so the server gets this device's again.
export async function keepPushInStep() {
  const subscription = await pushHere().catch(() => null)
  if (subscription) await savePushDevice(subscription.toJSON(), deviceName()).catch(() => {})
}
