import { api } from './api'

// Push notifications (backend/routes/pushRouter.js). Which kinds a member
// gets is saved with their other settings (updateMe, `push`).

// The site's public key, to subscribe with: { publicKey }.
export function getPushKey() {
  return api('/push/key')
}

// This device: what PushManager.subscribe gave, and a name for it.
export function savePushDevice(subscription, device) {
  return api('/push/subscriptions', { method: 'POST', body: { subscription, device } })
}

export function forgetPushDevice(endpoint) {
  return api('/push/subscriptions', { method: 'DELETE', body: { endpoint } })
}

// A test notification to this device.
export function sendTestPush(endpoint) {
  return api('/push/test', { method: 'POST', body: { endpoint } })
}
