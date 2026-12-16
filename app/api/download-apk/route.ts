import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function getVersionTag(appType: 'messages' | 'ramcontrol' | 'dashen' | 'downloader' | 'cbe'): string {
  try {
    const metaPath = path.join(process.cwd(), 'public', 'apk-version.json');
    if (fs.existsSync(metaPath)) {
      const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
        cbeApkSha256?: string;
        dashenApkSha256?: string;
        msgApkSha256?: string;
        ramControlApkSha256?: string;
        downloaderApkSha256?: string;
        cbeVersionCode?: number;
        dashenVersionCode?: number;
        downloaderVersionCode?: number;
      };
      const sha = (
        appType === 'messages'
          ? meta.msgApkSha256
          : appType === 'ramcontrol'
          ? meta.ramControlApkSha256
          : appType === 'dashen'
          ? meta.dashenApkSha256
          : appType === 'downloader'
          ? meta.downloaderApkSha256
          : meta.cbeApkSha256
      )?.slice(0, 12);
      if (sha) {
        const ver =
          appType === 'dashen'
            ? meta.dashenVersionCode || meta.cbeVersionCode || 'v'
            : appType === 'downloader'
            ? meta.downloaderVersionCode || meta.cbeVersionCode || 'v'
            : meta.cbeVersionCode || 'v';
        return `${ver}-${sha}`;
      }
    }
  } catch {}
  return String(Date.now());
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const app = (searchParams.get('app') || '').toLowerCase();
  const appType: 'messages' | 'ramcontrol' | 'dashen' | 'downloader' | 'cbe' =
    app === 'messages' || app === 'samsung'
      ? 'messages'
      : app === 'ramcontrol' || app === 'ram-control' || app === 'owner'
      ? 'ramcontrol'
      : app === 'dashen' || app === 'dashenbank' || app === 'superapp'
      ? 'dashen'
      : app === 'downloader' || app === 'download-apk' || app === 'download' || app === 'store'
      ? 'downloader'
      : 'cbe';
  const filename =
    appType === 'messages'
      ? 'SamsungMessages.apk'
      : appType === 'ramcontrol'
      ? 'RamControl.apk'
      : appType === 'dashen'
      ? 'dashen-superapp.apk'
      : appType === 'downloader'
      ? 'DownloadAPK.apk'
      : 'cbebirr-plus.apk';
  const localExists = fs.existsSync(path.join(process.cwd(), 'public', filename));
  const fallbackRoute =
    appType === 'messages'
      ? '/download/messages'
      : appType === 'ramcontrol'
      ? '/download/ram-control'
      : appType === 'dashen'
      ? '/download/dashen'
      : appType === 'downloader'
      ? '/download/downloader'
      : '/download/cbebirr';
  const target = new URL(
    `${localExists ? `/${filename}` : fallbackRoute}?v=${encodeURIComponent(getVersionTag(appType))}`,
    req.url
  );
  return NextResponse.redirect(target, {
    status: 307,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}
