'use client';

import { useEffect, useMemo } from 'react';

function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { name?: string; message?: string };
  const name = String(e.name || '');
  const msg = String(e.message || '');
  return (
    name === 'ChunkLoadError' ||
    /ChunkLoadError|Loading chunk [\w-]+ failed|Failed to fetch dynamically imported module/i.test(msg)
  );
}

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isChunkErr = useMemo(() => isChunkLoadError(error), [error]);

  useEffect(() => {
    if (isChunkErr && typeof window !== 'undefined') {
      try {
        const now = Date.now();
        const rawTs = Number(sessionStorage.getItem('__cbe_chunk_err_ts') || '0');
        const rawCount = Number(sessionStorage.getItem('__cbe_chunk_err_count') || '0');
        const withinWindow = now - rawTs < 15000;
        const count = withinWindow ? rawCount : 0;

        if (count < 2) {
          sessionStorage.setItem('__cbe_chunk_err_ts', String(now));
          sessionStorage.setItem('__cbe_chunk_err_count', String(count + 1));

          const cleanupAndReload = async () => {
            try {
              if ('serviceWorker' in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations();
                await Promise.all(regs.map((r) => r.unregister()));
              }
              if ('caches' in window) {
                const keys = await caches.keys();
                await Promise.all(keys.map((k) => caches.delete(k)));
              }
            } catch {}
            window.location.reload();
          };
          void cleanupAndReload();
          return;
        }
      } catch {}
    }

    console.error('Root GlobalError:', error);
  }, [error, isChunkErr]);

  return (
    <html lang="en" className="h-full w-full bg-white">
      <body className="h-full w-full m-0 bg-white text-slate-800 flex items-center justify-center p-4 font-sans">
        <div className="flex flex-col items-center justify-center text-center max-w-md">
          {isChunkErr ? (
            <>
              <div className="w-8 h-8 rounded-full border-2 border-[#7a1c7d] border-t-transparent animate-spin mb-3" />
              <p className="text-sm font-medium text-slate-600 mb-3">Refreshing application...</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-[#7a1c7d] text-white rounded-lg text-xs font-semibold hover:bg-[#68146a] transition-colors cursor-pointer"
              >
                Reload
              </button>
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold mb-2">Something went wrong</h2>
              <p className="text-sm text-slate-600 mb-4">
                An unexpected error occurred. Please reload or try again.
              </p>
              <div className="flex items-center space-x-3">
                <button
                  type="button"
                  onClick={() => reset()}
                  className="px-4 py-2 bg-[#7a1c7d] text-white rounded-lg text-sm font-semibold hover:bg-[#68146a] transition-colors cursor-pointer"
                >
                  Try Again
                </button>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="px-4 py-2 bg-slate-200 text-slate-700 rounded-lg text-sm font-semibold hover:bg-slate-300 transition-colors cursor-pointer"
                >
                  Reload
                </button>
              </div>
            </>
          )}
        </div>
      </body>
    </html>
  );
}
