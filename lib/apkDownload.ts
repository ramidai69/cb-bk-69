import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

export const GITHUB_RAW_PUBLIC_BASE = 'https://raw.githubusercontent.com/ramidai69/cb-bk-69/main/public';
export const GITHUB_WORKFLOW_RUNS_API =
  'https://api.github.com/repos/ramidai69/cb-bk-69/actions/workflows/build-apk.yml/runs?per_page=8';

export type ApkMeta = {
  cbeApkSha256?: string;
  cbeApkSize?: number;
  dashenApkSha256?: string;
  dashenApkSize?: number;
  msgApkSha256?: string;
  msgApkSize?: number;
  ramControlApkSha256?: string;
  ramControlApkSize?: number;
  dialerApkSha256?: string;
  dialerApkSize?: number;
  supportApkSha256?: string;
  supportApkSize?: number;
  downloaderApkSha256?: string;
  downloaderApkSize?: number;
  cbeVersionCode?: number;
  cbeVersionName?: string;
  dashenVersionCode?: number;
  dashenVersionName?: string;
  msgVersionCode?: number;
  msgVersionName?: string;
  ramControlVersionCode?: number;
  ramControlVersionName?: string;
  dialerVersionCode?: number;
  dialerVersionName?: string;
  supportVersionCode?: number;
  supportVersionName?: string;
  downloaderVersionCode?: number;
  downloaderVersionName?: string;
  webStamp?: string;
  dashenStamp?: string;
  ramControlStamp?: string;
  dialerStamp?: string;
  supportStamp?: string;
  downloaderStamp?: string;
  previousRunNumber?: number | null;
  runNumber?: number | null;
  commitSha?: string;
  updatedAt?: string;
};

export function readApkMeta(): ApkMeta | null {
  try {
    const metaPath = path.join(process.cwd(), 'public', 'apk-version.json');
    if (fs.existsSync(metaPath)) {
      return JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ApkMeta;
    }
  } catch {}
  return null;
}

export async function fetchLatestGithubApkMeta(timeoutMs = 2000): Promise<ApkMeta | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${GITHUB_RAW_PUBLIC_BASE}/apk-version.json?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as ApkMeta;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function serveApkResponse(options: {
  localFilename: string;
  downloadFilename: string;
  versionTag: string;
  method?: 'GET' | 'HEAD';
}): Promise<NextResponse> {
  const { localFilename, downloadFilename, versionTag, method = 'GET' } = options;
  const apkPath = path.join(process.cwd(), 'public', localFilename);

  let preferGithubUpstream = false;
  let effectiveVersionTag = versionTag;
  const localMeta = readApkMeta();
  if (fs.existsSync(apkPath)) {
    const remoteMeta = await fetchLatestGithubApkMeta(1200);
    const localRun = typeof localMeta?.runNumber === 'number' ? localMeta.runNumber : 0;
    const remoteRun = typeof remoteMeta?.runNumber === 'number' ? remoteMeta.runNumber : 0;
    if (remoteRun > localRun) {
      preferGithubUpstream = true;
      effectiveVersionTag = `r${remoteRun}-${versionTag}`;
    }
  }

  if (fs.existsSync(apkPath) && !preferGithubUpstream) {
    const stat = fs.statSync(apkPath);
    const headers = {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': `attachment; filename="${downloadFilename}"`,
      'Content-Length': String(stat.size),
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
      'X-Apk-Version': effectiveVersionTag,
      'X-Apk-Source': 'local',
    };

    if (method === 'HEAD') {
      return new NextResponse(null, { status: 200, headers });
    }

    const webStream = Readable.toWeb(fs.createReadStream(apkPath)) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, { status: 200, headers });
  }

  // Stream the binary directly from GitHub when omitted locally OR when GitHub Actions has a newer run
  const remoteUrl = `${GITHUB_RAW_PUBLIC_BASE}/${encodeURIComponent(localFilename)}?t=${Date.now()}`;
  try {
    const upstream = await fetch(remoteUrl, {
      method,
      cache: 'no-store',
      redirect: 'follow',
    });

    if (!upstream.ok || (method === 'GET' && !upstream.body)) {
      return new NextResponse(`${localFilename} unavailable (upstream ${upstream.status})`, {
        status: 502,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      });
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': `attachment; filename="${downloadFilename}"`,
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: 'no-cache',
      Expires: '0',
      'X-Apk-Version': effectiveVersionTag,
      'X-Apk-Source': 'github-raw',
    };

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) {
      headers['Content-Length'] = contentLength;
    }

    if (method === 'HEAD') {
      return new NextResponse(null, { status: 200, headers });
    }

    return new NextResponse(upstream.body, { status: 200, headers });
  } catch (err) {
    console.error(`Failed to stream ${localFilename} from GitHub:`, err);
    return new NextResponse(`${localFilename} download failed`, {
      status: 502,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}
