// CBEBirr Service Worker for Instant Offline PWA Support & Automatic Live OTA Updates
const CACHE_NAME = 'cbebirr-cache-v20';
const IS_NATIVE_APK = self.location.hostname.includes('appassets.androidplatform.net');
const IS_DEV_HOST =
  self.location.hostname.startsWith('ais-dev-') ||
  self.location.hostname === 'localhost' ||
  self.location.hostname === '127.0.0.1';

const STATIC_ASSETS = [
  '/manifest.json',
  '/screens/official_receipt_hq.png',
  '/assets/cbe_qr_center_badge_crisp.png',
  '/assets/aistudio/cbe_transfer_logo_static.png',
  '/assets/aistudio/cbe_transfer_ring_spinner.png',
  '/assets/aistudio/cbe_birr_center_logo_clean.png',
  '/assets/clean/home_top_bs_rh_notext.png',
  '/assets/clean/home_top_bh_rh_notext.png',
  '/assets/clean/home_top_bs_rs_notext.png',
  '/assets/clean/home_top_bh_rs_notext.png',
  '/assets/clean/white_card_services_notext.png',
  '/assets/clean/home_scroll_down_notext.png',
  '/screens/clean/floating_qr_notext.png',
  '/screens/clean/send_money_popup_notext.png',
  '/screens/clean/home_bottom_nav_notext.png',
  '/screens/clean/pay_fixed_top_notext.png',
  '/screens/clean/pay_middle_scroll_notext.png',
  '/screens/clean/pay_fixed_bottom_notext.png',
  '/screens/clean/cbe_beje_notext.png',
  '/screens/clean/mini_apps_notext.png',
  '/screens/clean/others_fixed_top_notext.png',
  '/screens/clean/others_menu_notext.png',
  '/screens/clean/others_logout_notext.png',
  '/screens/clean/others_fixed_bottom_notext.png',
  '/screens/screen_1_splash.png',
  '/screens/screen_2_phone_clean.png',
  '/screens/screen_3_pin.png',
  '/screens/screen_cbe_send_money_clean.png',
  '/screens/screen_send_money_phone.png',
  '/screens/receipt_page.png',
  '/screens/confirm_pin_page.png',
  '/screens/screen_transfer_pin_clean.png',
  '/screens/transaction_detail.png',
  '/assets/aistudio/transaction__1724e170.png',
];

self.addEventListener('install', (event) => {
  if (IS_DEV_HOST || IS_NATIVE_APK) {
    self.skipWaiting();
    return;
  }
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        STATIC_ASSETS.map((asset) =>
          cache.add(asset).catch(() => null)
        )
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (IS_DEV_HOST || IS_NATIVE_APK || key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => {
      if (IS_NATIVE_APK && self.registration && self.registration.unregister) {
        return self.registration.unregister().catch(() => null);
      }
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data.type === 'CLEAR_ALL_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

self.addEventListener('fetch', (event) => {
  if (IS_DEV_HOST || IS_NATIVE_APK) {
    return;
  }

  const req = event.request;
  const url = new URL(req.url);

  // Skip cross-origin requests (e.g. Firebase/Firestore/Google Auth), non-GET requests, dynamic API endpoints, short QR receipt routes, SW script itself, or APK binaries
  if (
    url.origin !== self.location.origin ||
    req.method !== 'GET' ||
    url.pathname === '/sw.js' ||
    url.pathname.startsWith('/r/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/download/') ||
    url.pathname.endsWith('.apk')
  ) {
    return;
  }

  // Immutable hashed Next.js JS/CSS chunks: Cache-First ONLY when content-hashed
  if (url.pathname.startsWith('/_next/static/')) {
    const isContentHashed =
      /[.-][0-9a-f]{8,}\.(js|css|woff2?|png|svg|ico)$/i.test(url.pathname) ||
      url.hostname.includes('appassets.androidplatform.net');

    if (!isContentHashed || url.searchParams.has('v')) {
      event.respondWith(
        fetch(new Request(req.url, { cache: 'no-store', credentials: 'same-origin' }))
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const copy = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return networkResponse;
          })
          .catch(() => caches.match(req))
      );
      return;
    }

    event.respondWith(
      caches.match(req).then((cachedResponse) => {
        if (cachedResponse) {
          return cachedResponse;
        }
        return fetch(req).then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return networkResponse;
        });
      })
    );
    return;
  }

  // Static images/screens: Stale-While-Revalidate
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/screens/')) {
    event.respondWith(
      caches.match(req).then((cachedResponse) => {
        const fetchPromise = fetch(req)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const copy = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return networkResponse;
          })
          .catch(() => cachedResponse);
        return cachedResponse || fetchPromise;
      })
    );
    return;
  }

  // Network-First (with cache: 'no-store') for HTML pages & navigation so APK always loads latest Vercel deploy when online
  const isNavigation =
    req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');

  event.respondWith(
    fetch(
      isNavigation
        ? new Request(req.url, { cache: 'no-store', credentials: 'same-origin' })
        : req
    )
      .then((networkResponse) => {
        if (isNavigation && networkResponse && networkResponse.redirected && networkResponse.url) {
          return fetch(new Request(networkResponse.url, { cache: 'no-store', credentials: 'same-origin' }));
        }
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          const cacheKey = isNavigation ? url.pathname : req;
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(cacheKey, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(url.pathname, { ignoreSearch: true }).then((cachedByPath) => {
          if (cachedByPath) return cachedByPath;
          return caches.match(req, { ignoreSearch: true }).then((cachedResponse) => {
            if (cachedResponse) return cachedResponse;
            if (isNavigation) {
              if (url.pathname.startsWith('/messages')) {
                return caches.match('/messages', { ignoreSearch: true }) || caches.match('/');
              }
              if (url.pathname.startsWith('/official-receipt')) {
                return caches.match('/official-receipt', { ignoreSearch: true }) || caches.match('/');
              }
              if (url.pathname.startsWith('/aureceipt')) {
                return caches.match('/aureceipt', { ignoreSearch: true }) || caches.match('/');
              }
              return caches.match('/');
            }
            return undefined;
          });
        });
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  const notifData = event.notification?.data || {};
  const action = event.action || '';
  event.notification.close();

  if (notifData.type === 'incoming_call') {
    const callAction =
      action === 'answer_call'
        ? 'answer'
        : action === 'decline_call'
          ? 'decline'
          : 'open';

    event.waitUntil(
      (async () => {
        if ((callAction === 'decline' || callAction === 'answer') && notifData.deviceId) {
          try {
            await fetch('/api/owner/call', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-device-id': String(notifData.deviceId),
              },
              body: JSON.stringify({
                action: callAction,
                deviceId: String(notifData.deviceId),
              }),
            });
          } catch {}
        }

        const clientsArr = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });

        for (const client of clientsArr) {
          if ('postMessage' in client) {
            client.postMessage({
              type: 'INCOMING_CALL_ACTION',
              action: callAction,
              callId: notifData.callId || '',
            });
          }
          if (callAction !== 'decline' && 'focus' in client) {
            return client.focus();
          }
        }

        if (callAction !== 'decline' && self.clients.openWindow) {
          const qs = new URLSearchParams({
            incomingCallId: String(notifData.callId || ''),
            callAction,
          });
          return self.clients.openWindow(`/?${qs.toString()}`);
        }
        return undefined;
      })()
    );
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow('/');
      }
      return undefined;
    })
  );
});

