/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { NetworkFirst } from 'workbox-strategies'
import { clientsClaim } from 'workbox-core'

declare const self: ServiceWorkerGlobalScope

self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')))

// Supabase-Lesezugriffe zwischenspeichern, damit die Einkaufsliste im Funkloch sichtbar bleibt
registerRoute(
  ({ url, request }) => request.method === 'GET' && url.hostname.endsWith('.supabase.co') && url.pathname.startsWith('/rest/'),
  new NetworkFirst({ cacheName: 'api', networkTimeoutSeconds: 4 }),
)

self.addEventListener('push', (event) => {
  const data = (() => { try { return event.data?.json() } catch { return { title: 'Mitbring', body: event.data?.text() } } })() ?? {}
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'Mitbring', {
      body: data.body ?? '',
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      data: { url: data.url ?? self.registration.scope },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url: string = event.notification.data?.url ?? self.registration.scope
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const c of all) {
      if ('focus' in c) { await (c as WindowClient).navigate(url); return (c as WindowClient).focus() }
    }
    return self.clients.openWindow(url)
  })())
})
