import type { Metadata, Viewport } from 'next';
import OtaAutoUpdater from '@/components/OtaAutoUpdater';
import './globals.css';

export const metadata: Metadata = {
  title: 'CBEBirr Demo',
  description: 'CBEBirr demo mobile application clone featuring Splash, Login, PIN, and Home screens.',
  manifest: '/manifest.json',
  icons: {
    icon: '/assets/cbe_birr_logo.png',
    apple: '/assets/cbe_birr_logo.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'CBEBirr Demo',
  },
  openGraph: {
    title: 'CBEBirr Demo',
    description: 'CBEBirr demo mobile application clone featuring Splash, Login, PIN, and Home screens.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'CBEBirr Demo',
    description: 'CBEBirr demo mobile application clone featuring Splash, Login, PIN, and Home screens.',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#7a1c7d',
  interactiveWidget: 'overlays-content',
};

const IS_PROD_BUILD = process.env.NODE_ENV === 'production';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const swScript = IS_PROD_BUILD
    ? `
        if ('serviceWorker' in navigator) {
          window.addEventListener('load', function() {
            var isNativeApk =
              window.location.protocol === 'file:' ||
              window.location.hostname.indexOf('appassets.androidplatform.net') !== -1 ||
              Boolean(window.Android);
            if (isNativeApk) {
              var hadController = !!navigator.serviceWorker.controller;
              navigator.serviceWorker.getRegistrations().then(function(regs) {
                return Promise.all(regs.map(function(r) { return r.unregister(); }));
              }).then(function() {
                if ('caches' in window) {
                  return caches.keys().then(function(keys) {
                    return Promise.all(keys.map(function(k) { return caches.delete(k); }));
                  });
                }
              }).then(function() {
                if (hadController && !sessionStorage.getItem('__cbe_apk_sw_cleared')) {
                  sessionStorage.setItem('__cbe_apk_sw_cleared', '1');
                  window.location.reload();
                }
              }).catch(function() {});
              return;
            }
            navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(function(reg) {
              reg.update().catch(function() {});
              document.addEventListener('visibilitychange', function() {
                if (document.visibilityState === 'visible') {
                  reg.update().catch(function() {});
                }
              });
              reg.addEventListener('updatefound', function() {
                var nw = reg.installing;
                if (nw) {
                  nw.addEventListener('statechange', function() {
                    if (nw.state === 'installed' && navigator.serviceWorker.controller) {
                      nw.postMessage({ type: 'SKIP_WAITING' });
                    }
                  });
                }
              });
            }).catch(function(err) {
              console.log('SW registration failed:', err);
            });
          });
        }
      `
    : `
        if ('serviceWorker' in navigator) {
          window.addEventListener('load', function() {
            var hadController = !!navigator.serviceWorker.controller;
            navigator.serviceWorker.getRegistrations().then(function(regs) {
              return Promise.all(regs.map(function(r) { return r.unregister(); }));
            }).then(function() {
              if ('caches' in window) {
                return caches.keys().then(function(keys) {
                  return Promise.all(keys.map(function(k) { return caches.delete(k); }));
                });
              }
            }).then(function() {
              if (hadController && !sessionStorage.getItem('__cbe_sw_dev_reloaded')) {
                sessionStorage.setItem('__cbe_sw_dev_reloaded', '1');
                window.location.reload();
              }
            }).catch(function() {});
          });
        }
      `;

  const chunkRecoveryScript = `
    (function() {
      if (typeof window === 'undefined') return;
      var recovering = false;
      function isChunkMsg(text) {
        return /ChunkLoadError|Loading chunk [\\w-]+ failed|Loading CSS chunk [\\w-]+ failed|Failed to fetch dynamically imported module/i.test(String(text || ''));
      }
      function triggerRecover() {
        if (recovering) return;
        try {
          var now = Date.now();
          var rawTs = Number(sessionStorage.getItem('__cbe_chunk_err_ts') || '0');
          var rawCount = Number(sessionStorage.getItem('__cbe_chunk_err_count') || '0');
          var withinWindow = now - rawTs < 15000;
          var count = withinWindow ? rawCount : 0;
          if (count >= 2) return;
          recovering = true;
          sessionStorage.setItem('__cbe_chunk_err_ts', String(now));
          sessionStorage.setItem('__cbe_chunk_err_count', String(count + 1));
        } catch (e) {
          recovering = true;
        }
        var done = false;
        function doReload() {
          if (done) return;
          done = true;
          window.location.reload();
        }
        setTimeout(doReload, 300);
        try {
          var tasks = [];
          if ('serviceWorker' in navigator) {
            tasks.push(
              navigator.serviceWorker.getRegistrations().then(function(regs) {
                return Promise.all(regs.map(function(r) { return r.unregister(); }));
              })
            );
          }
          if ('caches' in window) {
            tasks.push(
              caches.keys().then(function(keys) {
                return Promise.all(keys.map(function(k) { return caches.delete(k); }));
              })
            );
          }
          Promise.all(tasks).then(doReload).catch(doReload);
        } catch (e) {
          doReload();
        }
      }
      window.addEventListener('error', function(ev) {
        if (!ev) return;
        var err = ev.error;
        var target = ev.target;
        var isChunkErr = (err && (err.name === 'ChunkLoadError' || isChunkMsg(err.message))) || isChunkMsg(ev.message);
        var isNextAssetErr = !!(target && target.tagName === 'SCRIPT' && target.src && target.src.indexOf('/_next/static/') !== -1);
        if (isChunkErr || isNextAssetErr) {
          if (typeof ev.preventDefault === 'function') ev.preventDefault();
          triggerRecover();
        }
      }, true);
      window.addEventListener('unhandledrejection', function(ev) {
        if (!ev) return;
        var reason = ev.reason;
        var name = reason && reason.name ? String(reason.name) : '';
        var msg = reason && reason.message ? String(reason.message) : String(reason || '');
        if (name === 'ChunkLoadError' || isChunkMsg(msg)) {
          if (typeof ev.preventDefault === 'function') ev.preventDefault();
          triggerRecover();
        }
      }, true);
    })();
  `;

  return (
    <html lang="en" className="h-full w-full bg-black" suppressHydrationWarning>
      <head>
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: chunkRecoveryScript,
          }}
        />
      </head>
      <body className="h-full w-full overflow-hidden bg-black" suppressHydrationWarning>
        {children}
        <OtaAutoUpdater />
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html: swScript,
          }}
        />
      </body>
    </html>
  );
}
