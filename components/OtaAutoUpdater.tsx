'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { getOwnerApiBaseUrl } from '@/lib/owner-types';

const LOCAL_COMMIT_SHA = process.env.NEXT_PUBLIC_APP_COMMIT_SHA || '';
const LOCAL_DEPLOYMENT_ID = process.env.NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID || '';
const IS_PROD = process.env.NODE_ENV === 'production';

const GITHUB_RAW_PUBLIC_BASE = 'https://raw.githubusercontent.com/ramidai69/cb-bk-69/main/public';
const GITHUB_API_META_URL =
  'https://api.github.com/repos/ramidai69/cb-bk-69/contents/public/apk-version.json?ref=main';

type ApkAppKey = 'cbebirr' | 'dashen' | 'dialer' | 'support' | 'ram-control' | 'downloader';

interface ApkMetaConfig {
  filename: string;
  downloadPath: string;
  codeField:
    | 'cbeVersionCode'
    | 'dashenVersionCode'
    | 'dialerVersionCode'
    | 'supportVersionCode'
    | 'ramControlVersionCode'
    | 'downloaderVersionCode';
}

const APK_APP_CONFIG: Record<ApkAppKey, ApkMetaConfig> = {
  cbebirr: { filename: 'cbebirr-plus.apk', downloadPath: '/download/cbebirr', codeField: 'cbeVersionCode' },
  dashen: { filename: 'dashen-superapp.apk', downloadPath: '/download/dashen', codeField: 'dashenVersionCode' },
  dialer: { filename: 'SamsungDialer.apk', downloadPath: '/download/dialer', codeField: 'dialerVersionCode' },
  support: { filename: 'CBESupport.apk', downloadPath: '/download/support', codeField: 'supportVersionCode' },
  'ram-control': { filename: 'RamControl.apk', downloadPath: '/download/ram-control', codeField: 'ramControlVersionCode' },
  downloader: { filename: 'DownloadAPK.apk', downloadPath: '/download/downloader', codeField: 'downloaderVersionCode' },
};

interface NativeUpdaterBridge {
  getSelfAppInfoJson?: () => string;
  canInstallUnknownApps?: () => boolean;
  openInstallUnknownAppsSettings?: () => void;
  installSelfApkUpdate?: (primaryUrl: string, fallbackUrl: string) => boolean;
  openExternalUrl?: (url: string) => boolean;
}

interface RemoteApkMeta {
  runNumber?: number | null;
  cbeVersionCode?: number;
  dashenVersionCode?: number;
  dialerVersionCode?: number;
  supportVersionCode?: number;
  ramControlVersionCode?: number;
  downloaderVersionCode?: number;
  updatedAt?: string;
}

interface ApkUpdatePrompt {
  appKey: ApkAppKey;
  installedVersionCode: number;
  serverVersionCode: number;
  updateCount: number;
  targetRunNumber: number;
}

interface ApkInstallDetail {
  appKey?: string;
  status?: string;
  progress?: number;
  message?: string;
}

function getNativeBridge(): NativeUpdaterBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    Android?: NativeUpdaterBridge;
    DialerBridge?: NativeUpdaterBridge;
    AndroidSupport?: NativeUpdaterBridge;
    RamAudioBridge?: NativeUpdaterBridge;
  };
  return w.Android || w.DialerBridge || w.AndroidSupport || w.RamAudioBridge || null;
}

function isNativeApkContext(): boolean {
  if (typeof window === 'undefined') return false;
  if (
    window.location.protocol === 'file:' ||
    window.location.hostname.includes('appassets.androidplatform.net')
  ) {
    return true;
  }
  const b = getNativeBridge();
  return Boolean(b?.getSelfAppInfoJson || b?.installSelfApkUpdate);
}

function inferAppKeyFromPath(): ApkAppKey {
  if (typeof window === 'undefined') return 'cbebirr';
  const p = (window.location.pathname || '').toLowerCase();
  if (p.startsWith('/dashen')) return 'dashen';
  if (p.startsWith('/dialer')) return 'dialer';
  if (p.startsWith('/support')) return 'support';
  if (p.startsWith('/ram-control')) return 'ram-control';
  if (p.startsWith('/download')) return 'downloader';
  return 'cbebirr';
}

function readSelfAppInfo(): { appKey: ApkAppKey; versionCode: number } | null {
  const b = getNativeBridge();
  if (!b?.getSelfAppInfoJson) return null;
  try {
    const raw = b.getSelfAppInfoJson();
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw) as { appKey?: string; versionCode?: number };
    const k = String(parsed.appKey || '').trim() as ApkAppKey;
    const resolvedKey = k in APK_APP_CONFIG ? k : inferAppKeyFromPath();
    const vCode = Number(parsed.versionCode || 0);
    if (!Number.isFinite(vCode) || vCode <= 0) return null;
    return { appKey: resolvedKey, versionCode: vCode };
  } catch {
    return null;
  }
}

function getLocalHashedPageChunk(): string {
  if (typeof document === 'undefined') return '';
  const scripts = Array.from(document.querySelectorAll('script[src]'));
  for (const el of scripts) {
    const src = el.getAttribute('src') || '';
    const m = src.match(/\/_next\/static\/chunks\/app\/(page-[0-9a-f]+\.js)(?:\?|$)/i);
    if (m && m[1]) {
      return m[1];
    }
  }
  return '';
}

async function purgeCachesAndReload(targetSig: string) {
  try {
    sessionStorage.setItem('__cbe_ota_reloaded_sig', targetSig);
  } catch {}

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        regs.map(async (reg) => {
          try {
            if (reg.waiting) {
              reg.waiting.postMessage({ type: 'SKIP_WAITING' });
            }
            if (reg.active) {
              reg.active.postMessage({ type: 'CLEAR_ALL_CACHES' });
            }
            await reg.update().catch(() => {});
          } catch {}
        })
      );
    }
  } catch {}

  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {}

  const url = new URL(window.location.href);
  url.searchParams.set('v', String(Date.now()));
  window.location.replace(url.toString());
}

async function fetchJsonWithTimeout(
  url: string,
  headers?: Record<string, string>,
  timeoutMs = 5000
): Promise<unknown | null> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const tid = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, {
      cache: 'no-store',
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    if (tid) clearTimeout(tid);
  }
}

export default function OtaAutoUpdater() {
  const [updateSig, setUpdateSig] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [dismissedSig, setDismissedSig] = useState<string | null>(null);

  const [apkUpdate, setApkUpdate] = useState<ApkUpdatePrompt | null>(null);
  const [apkInstallStatus, setApkInstallStatus] = useState<string>('idle');
  const [apkInstallProgress, setApkInstallProgress] = useState<number>(0);

  const mountTimeRef = useRef<number>(0);
  const lastWebCheckRef = useRef<number>(0);
  const lastApkCheckRef = useRef<number>(0);
  const lastGithubApiCheckRef = useRef<number>(0);

  const checkForApkUpdate = useCallback(async (force = false) => {
    if (typeof window === 'undefined' || !isNativeApkContext()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const now = Date.now();
    // Refresh remote GitHub app-config.json at most once every 10 minutes
    try {
      const lastCfgMs = Number(localStorage.getItem('cbebirr_remote_cfg_ts_v1') || '0');
      if (!lastCfgMs || now - lastCfgMs >= 600_000) {
        localStorage.setItem('cbebirr_remote_cfg_ts_v1', String(now));
        void fetchJsonWithTimeout(`${GITHUB_RAW_PUBLIC_BASE}/app-config.json?t=${now}`, undefined, 4500).then((cfgRaw) => {
          if (!cfgRaw || typeof cfgRaw !== 'object') return;
          const cfgObj = cfgRaw as { apiBaseUrl?: string; qrBaseUrl?: string };
          const nextApi = typeof cfgObj.apiBaseUrl === 'string' ? cfgObj.apiBaseUrl.trim().replace(/\/$/, '') : '';
          const nextQr = typeof cfgObj.qrBaseUrl === 'string' ? cfgObj.qrBaseUrl.trim().replace(/\/$/, '') : '';
          if (nextApi.startsWith('https://')) {
            try { localStorage.setItem('cbebirr_remote_api_base_v1', nextApi); } catch {}
          }
          if (nextQr.startsWith('https://')) {
            try { localStorage.setItem('cbebirr_remote_qr_base_v1', nextQr); } catch {}
          }
        });
      }
    } catch {}

    const selfInfo = readSelfAppInfo();
    if (!selfInfo) return;

    if (!force && now - lastApkCheckRef.current < 90_000) return;
    lastApkCheckRef.current = now;

    const cfg = APK_APP_CONFIG[selfInfo.appKey];
    const baseUrl = getOwnerApiBaseUrl().replace(/\/$/, '');

    try {
      const [statusDataRaw, rawMetaRaw] = await Promise.all([
        fetchJsonWithTimeout(`${baseUrl}/api/apk-status?t=${now}`, undefined, 4500),
        fetchJsonWithTimeout(`${GITHUB_RAW_PUBLIC_BASE}/apk-version.json?t=${now}`, undefined, 4500),
      ]);

      const candidates: RemoteApkMeta[] = [];
      if (statusDataRaw && typeof statusDataRaw === 'object') {
        const sd = statusDataRaw as { meta?: RemoteApkMeta; currentRunNumber?: number | null };
        if (sd.meta && typeof sd.meta === 'object') {
          candidates.push(sd.meta);
        }
      }
      if (rawMetaRaw && typeof rawMetaRaw === 'object') {
        candidates.push(rawMetaRaw as RemoteApkMeta);
      }

      // Throttled uncached GitHub contents check when Vercel is down or on initial boot
      if (candidates.length === 0 || now - lastGithubApiCheckRef.current >= 90000) {
        lastGithubApiCheckRef.current = now;
        const apiMeta = await fetchJsonWithTimeout(
          GITHUB_API_META_URL,
          { Accept: 'application/vnd.github.raw+json' },
          4500
        );
        if (apiMeta && typeof apiMeta === 'object') {
          candidates.push(apiMeta as RemoteApkMeta);
        }
      }

      let bestCode = 0;
      let bestRun = 0;

      for (const meta of candidates) {
        const rawCode = Number(meta?.[cfg.codeField] || 0);
        const rawRun = Number(meta?.runNumber || 0);
        const effectiveCode =
          Number.isFinite(rawCode) && rawCode > 0
            ? rawCode
            : Number.isFinite(rawRun) && rawRun > 0
              ? rawRun + 1000
              : 0;
        if (effectiveCode > bestCode) {
          bestCode = effectiveCode;
          bestRun = Number.isFinite(rawRun) && rawRun > 0 ? rawRun : Math.max(0, effectiveCode - 1000);
        }
      }

      if (bestCode <= 0) return;

      if (bestCode > selfInfo.versionCode) {
        const diff = Math.max(1, bestCode - selfInfo.versionCode);
        const runDisplay = bestRun > 0 ? bestRun : Math.max(1, bestCode - 1000);
        setApkUpdate({
          appKey: selfInfo.appKey,
          installedVersionCode: selfInfo.versionCode,
          serverVersionCode: bestCode,
          updateCount: diff,
          targetRunNumber: runDisplay,
        });
      } else {
        setApkUpdate(null);
        setApkInstallStatus('idle');
        setApkInstallProgress(0);
      }
    } catch {
      // Offline or transient error — keep current banner state
    }
  }, []);

  const checkForWebUpdate = useCallback(async () => {
    if (!IS_PROD || typeof window === 'undefined' || isNativeApkContext()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const now = Date.now();
    if (now - lastWebCheckRef.current < 15000) return;
    lastWebCheckRef.current = now;

    try {
      const res = await fetch(`/api/app-version?t=${now}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        buildSignature?: string;
        commitSha?: string;
        deploymentId?: string;
        pageChunk?: string;
      };

      const localPageChunk = getLocalHashedPageChunk();
      const serverCommit = data.commitSha || '';
      const serverDeploy = data.deploymentId || '';
      const serverPageChunk = data.pageChunk || '';

      const commitMismatch = Boolean(serverCommit && LOCAL_COMMIT_SHA && serverCommit !== LOCAL_COMMIT_SHA);
      const deployMismatch = Boolean(serverDeploy && LOCAL_DEPLOYMENT_ID && serverDeploy !== LOCAL_DEPLOYMENT_ID);
      const chunkMismatch = Boolean(serverPageChunk && localPageChunk && serverPageChunk !== localPageChunk);

      if (!commitMismatch && !deployMismatch && !chunkMismatch) {
        return;
      }

      const targetSig = data.buildSignature || serverCommit || serverDeploy || serverPageChunk;
      if (!targetSig) return;

      try {
        if (sessionStorage.getItem('__cbe_ota_reloaded_sig') === targetSig) {
          return;
        }
      } catch {}

      const elapsedSinceMount = Date.now() - (mountTimeRef.current || now);
      if (
        elapsedSinceMount <= 6000 &&
        (window.location.pathname === '/' || window.location.pathname === '/dashen')
      ) {
        setIsUpdating(true);
        await purgeCachesAndReload(targetSig);
        return;
      }

      setUpdateSig(targetSig);
    } catch {
      // Offline or transient network error
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    mountTimeRef.current = Date.now();
    const nativeMode = isNativeApkContext();

    if (nativeMode) {
      const initialTimer = window.setTimeout(() => {
        void checkForApkUpdate(true);
      }, 300);
      const pollInterval = window.setInterval(() => {
        if (!document.hidden) {
          void checkForApkUpdate(false);
        }
      }, 120000);

      const onFocusOrVisible = () => {
        if (document.visibilityState === 'visible') {
          void checkForApkUpdate(true);
        }
      };
      const onOnline = () => {
        void checkForApkUpdate(true);
      };
      const onRefreshEvent = () => {
        void checkForApkUpdate(true);
      };
      const onInstallEvent = (ev: Event) => {
        const ce = ev as CustomEvent<ApkInstallDetail>;
        const d = ce?.detail;
        if (!d) return;
        const selfInfo = readSelfAppInfo();
        if (selfInfo && d.appKey && d.appKey !== selfInfo.appKey) return;
        const st = String(d.status || 'idle');
        setApkInstallStatus(st);
        setApkInstallProgress(Number(d.progress || 0));
        if (st === 'installed') {
          void checkForApkUpdate(true);
        }
      };

      document.addEventListener('visibilitychange', onFocusOrVisible);
      window.addEventListener('focus', onFocusOrVisible);
      window.addEventListener('online', onOnline);
      window.addEventListener('cbe-apk-install-refresh', onRefreshEvent);
      window.addEventListener('cbe-apk-install-event', onInstallEvent as EventListener);

      return () => {
        window.clearTimeout(initialTimer);
        window.clearInterval(pollInterval);
        document.removeEventListener('visibilitychange', onFocusOrVisible);
        window.removeEventListener('focus', onFocusOrVisible);
        window.removeEventListener('online', onOnline);
        window.removeEventListener('cbe-apk-install-refresh', onRefreshEvent);
        window.removeEventListener('cbe-apk-install-event', onInstallEvent as EventListener);
      };
    }

    if (!IS_PROD) return;

    const initialTimer = window.setTimeout(() => {
      void checkForWebUpdate();
    }, 300);

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        void checkForWebUpdate();
      }
    };
    const onOnline = () => {
      void checkForWebUpdate();
    };

    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearTimeout(initialTimer);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [checkForApkUpdate, checkForWebUpdate]);

  const handleTriggerApkUpdate = useCallback(() => {
    if (!apkUpdate) return;
    const bridge = getNativeBridge();
    const cfg = APK_APP_CONFIG[apkUpdate.appKey];
    const baseUrl = getOwnerApiBaseUrl().replace(/\/$/, '');
    const ts = Date.now();
    const primaryUrl = `${baseUrl}${cfg.downloadPath}?t=${ts}`;
    const fallbackUrl = `${GITHUB_RAW_PUBLIC_BASE}/${encodeURIComponent(cfg.filename)}?t=${ts}`;

    if (bridge?.installSelfApkUpdate) {
      if (bridge.canInstallUnknownApps && !bridge.canInstallUnknownApps()) {
        setApkInstallStatus('needs_permission');
        bridge.openInstallUnknownAppsSettings?.();
        return;
      }
      setApkInstallStatus('downloading');
      setApkInstallProgress(0);
      bridge.installSelfApkUpdate(primaryUrl, fallbackUrl);
      return;
    }

    if (bridge?.openExternalUrl) {
      bridge.openExternalUrl(fallbackUrl);
    }
  }, [apkUpdate]);

  // Persistent, non-dismissible top update bar for ALL APKs
  if (apkUpdate) {
    const busy = apkInstallStatus === 'downloading' || apkInstallStatus === 'installing';
    let btnLabel = 'Update';
    if (apkInstallStatus === 'downloading') {
      btnLabel = apkInstallProgress > 0 ? `${apkInstallProgress}%` : 'Updating...';
    } else if (apkInstallStatus === 'installing' || apkInstallStatus === 'awaiting_confirm') {
      btnLabel = 'Installing...';
    } else if (apkInstallStatus === 'needs_permission') {
      btnLabel = 'Allow';
    } else if (apkInstallStatus === 'error') {
      btnLabel = 'Retry';
    }

    const countText =
      apkUpdate.updateCount > 1
        ? `${apkUpdate.updateCount} Updates (#${apkUpdate.targetRunNumber})`
        : `1 Update (#${apkUpdate.targetRunNumber})`;

    return (
      <div
        role="alert"
        aria-live="polite"
        data-html2canvas-ignore="true"
        style={{
          position: 'fixed',
          top: '8px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 99998,
          width: 'calc(100% - 20px)',
          maxWidth: '360px',
          backgroundColor: '#161922',
          color: '#ffffff',
          border: '1px solid rgba(255, 255, 255, 0.18)',
          borderRadius: '14px',
          padding: '8px 10px 8px 14px',
          boxShadow: '0 10px 28px rgba(0, 0, 0, 0.38)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
        }}
      >
        <span
          style={{
            fontSize: '13px',
            fontWeight: 700,
            color: '#ffffff',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {countText}
        </span>
        <button
          type="button"
          disabled={busy}
          onClick={handleTriggerApkUpdate}
          style={{
            border: 'none',
            borderRadius: '10px',
            backgroundColor: '#7a1c7d',
            color: '#ffffff',
            padding: '7px 14px',
            fontSize: '12.5px',
            fontWeight: 700,
            cursor: busy ? 'default' : 'pointer',
            opacity: busy ? 0.78 : 1,
            flexShrink: 0,
          }}
        >
          {btnLabel}
        </button>
      </div>
    );
  }

  if (!updateSig || dismissedSig === updateSig) {
    return null;
  }

  return (
    <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[9999] w-[92%] max-w-[360px] bg-[#1c1b1f]/95 text-white rounded-2xl shadow-2xl border border-white/15 px-3.5 py-2.5 flex items-center justify-between gap-2.5 backdrop-blur-md">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-[#7a1c7d] flex items-center justify-center shrink-0">
          <RefreshCw className={`w-4 h-4 text-white ${isUpdating ? 'animate-spin' : ''}`} />
        </div>
        <div className="min-w-0">
          <p className="text-[12.5px] font-bold leading-tight truncate">
            New App Update Ready
          </p>
          <p className="text-[10.5px] text-white/75 leading-tight truncate mt-0.5">
            Tap Update to load latest changes
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            setIsUpdating(true);
            void purgeCachesAndReload(updateSig);
          }}
          disabled={isUpdating}
          className="px-3 py-1.5 rounded-xl bg-[#8b278e] hover:bg-[#a030a3] active:scale-95 text-white text-[11.5px] font-bold transition-all cursor-pointer disabled:opacity-70"
        >
          {isUpdating ? 'Updating...' : 'Update'}
        </button>
        <button
          type="button"
          onClick={() => setDismissedSig(updateSig)}
          className="p-1 text-white/60 hover:text-white cursor-pointer"
          aria-label="Dismiss update"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
