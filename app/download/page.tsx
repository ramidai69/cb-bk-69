'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, RefreshCw, ShieldCheck } from 'lucide-react';

interface ApkStatusRes {
  currentRunNumber?: number | null;
  updatedAt?: string | null;
  meta?: {
    cbeVersionCode?: number;
    cbeVersionName?: string;
    cbeApkSize?: number;
  };
}

export default function DownloadCbebirrPage() {
  const [status, setStatus] = useState<ApkStatusRes | null>(null);
  const [loading, setLoading] = useState(true);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/apk-status?t=' + Date.now(), { cache: 'no-store' });
      if (res.ok) {
        setStatus((await res.json()) as ApkStatusRes);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const sizeMb = status?.meta?.cbeApkSize
    ? (status.meta.cbeApkSize / (1024 * 1024)).toFixed(2) + ' MB'
    : 'Ready on release';

  return (
    <main className="min-h-screen bg-[#150819] text-white flex items-center justify-center p-5">
      <div className="w-full max-w-md rounded-2xl bg-[#220d28] border border-[#7a1c7d]/40 p-6 shadow-2xl space-y-5">
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/cbe_birr_logo_192.png"
            alt="CBEBirr Plus"
            className="w-14 h-14 rounded-2xl bg-white p-1 object-contain"
          />
          <div>
            <h1 className="text-xl font-bold tracking-tight">CBEBirr Plus APK</h1>
            <p className="text-xs text-purple-200/75">Package: com.cbe.cbebirrtransfer.alt</p>
          </div>
        </div>

        <div className="rounded-xl bg-black/25 border border-white/10 p-4 space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-purple-200/70">Version</span>
            <span className="font-semibold">
              {status?.meta?.cbeVersionName ? `v${status.meta.cbeVersionName} (#${status.currentRunNumber ?? '-'})` : loading ? 'Checking...' : 'Pending first CI build'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-purple-200/70">Size</span>
            <span className="font-semibold">{sizeMb}</span>
          </div>
          <div className="flex items-center gap-1.5 text-emerald-400 text-xs pt-1">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Side-by-side installable standalone banking build</span>
          </div>
        </div>

        <a
          href="/download/cbebirr"
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#7a1c7d] hover:bg-[#912495] active:scale-[0.99] transition py-3.5 px-4 font-semibold text-white shadow-lg"
        >
          <Download className="w-5 h-5" />
          <span>Download CBEBirrPlus.apk</span>
        </a>

        <div className="flex items-center justify-between text-xs text-purple-200/60">
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Direct GitHub + Host OTA
          </span>
          <button
            type="button"
            onClick={() => void loadStatus()}
            className="inline-flex items-center gap-1 hover:text-white transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>
    </main>
  );
}
