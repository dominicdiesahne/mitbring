// Web-Push-Abo. Am iPhone nur, wenn die App zum Home-Bildschirm hinzugefügt wurde (ab iOS 16.4).
import { api } from '../api'


export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on'

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

export async function getPushState(): Promise<PushState> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIos() && !isStandalone() ? 'needs-install' : 'unsupported'
  }
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  return sub ? 'on' : 'off'
}

export async function enablePush(): Promise<PushState> {
  // Öffentlicher Schlüssel kommt vom Server (dort einmalig erzeugt), Build-Variable optional
  const VAPID = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || (await api.vapidPublicKey())
  if (!VAPID) throw new Error(api.mode === 'demo' ? 'Im Demo-Modus gibt es keine Benachrichtigungen.' : 'Push ist gerade nicht erreichbar.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'denied'
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID) })
  await api.savePushSubscription(sub.toJSON())
  return 'on'
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  await sub?.unsubscribe()
  await api.savePushSubscription(null)
  return 'off'
}
