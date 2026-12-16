import { NextResponse } from 'next/server';
import {
  type ApkMeta,
  GITHUB_WORKFLOW_RUNS_API,
  fetchLatestGithubApkMeta,
  readApkMeta,
} from '@/lib/apkDownload';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const APK_STATUS_CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: APK_STATUS_CORS_HEADERS });
}

interface GithubWorkflowRunRaw {
  id: number;
  run_number?: number;
  status?: string;
  conclusion?: string | null;
  created_at?: string;
  updated_at?: string;
  html_url?: string;
  head_sha?: string;
}

export interface ApkWorkflowRunInfo {
  runNumber: number;
  status: string;
  conclusion?: string | null;
  createdAt?: string;
  updatedAt?: string;
  htmlUrl?: string;
}

async function fetchGithubContentsMeta(timeoutMs = 2200): Promise<ApkMeta | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(
      'https://api.github.com/repos/ramidai69/cb-bk-69/contents/public/apk-version.json?ref=main',
      {
        cache: 'no-store',
        signal: controller.signal,
        headers: {
          Accept: 'application/vnd.github.raw+json',
          'User-Agent': 'CBEBirr-App',
        },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as ApkMeta;
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGithubWorkflowRuns(timeoutMs = 2400): Promise<GithubWorkflowRunRaw[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(GITHUB_WORKFLOW_RUNS_API, {
      cache: 'no-store',
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CBEBirr-App',
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { workflow_runs?: GithubWorkflowRunRaw[] };
    return Array.isArray(data?.workflow_runs) ? data.workflow_runs : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function pickNewerMeta(a: ApkMeta | null, b: ApkMeta | null): { meta: ApkMeta | null; fromB: boolean } {
  if (!a && !b) return { meta: null, fromB: false };
  if (!a) return { meta: b, fromB: true };
  if (!b) return { meta: a, fromB: false };
  const aRun = typeof a.runNumber === 'number' ? a.runNumber : 0;
  const bRun = typeof b.runNumber === 'number' ? b.runNumber : 0;
  if (bRun > aRun) return { meta: b, fromB: true };
  if (aRun > bRun) return { meta: a, fromB: false };
  const aTime = a.updatedAt ? Date.parse(a.updatedAt) || 0 : 0;
  const bTime = b.updatedAt ? Date.parse(b.updatedAt) || 0 : 0;
  if (bTime > aTime) return { meta: b, fromB: true };
  return { meta: a, fromB: false };
}

export async function GET() {
  const localMeta = readApkMeta();

  const [rawRemoteMeta, runs] = await Promise.all([
    fetchLatestGithubApkMeta(2200),
    fetchGithubWorkflowRuns(2400),
  ]);

  let { meta, fromB: isFromGithub } = pickNewerMeta(localMeta, rawRemoteMeta);

  const completedSuccessRuns = runs
    .filter((r) => typeof r.run_number === 'number' && r.status === 'completed' && r.conclusion === 'success')
    .sort((x, y) => (y.run_number || 0) - (x.run_number || 0));

  const latestCompletedRaw = completedSuccessRuns[0] || null;

  // If GitHub Actions finished a newer run than raw.githubusercontent.com CDN cache currently reflects,
  // bypass raw CDN via api.github.com/contents so the user immediately sees the new update number.
  const currentMetaRun = typeof meta?.runNumber === 'number' ? meta.runNumber : 0;
  if (latestCompletedRaw?.run_number && latestCompletedRaw.run_number > currentMetaRun) {
    const freshApiMeta = await fetchGithubContentsMeta(2200);
    const picked = pickNewerMeta(meta, freshApiMeta);
    meta = picked.meta;
    if (picked.fromB) isFromGithub = true;
  }

  const resolvedRunNumber =
    typeof meta?.runNumber === 'number' && Number.isFinite(meta.runNumber)
      ? meta.runNumber
      : latestCompletedRaw?.run_number ?? null;

  let previousRunNumber: number | null =
    typeof meta?.previousRunNumber === 'number' && Number.isFinite(meta.previousRunNumber)
      ? meta.previousRunNumber
      : null;

  if (previousRunNumber === null && resolvedRunNumber !== null) {
    const prevSuccess = completedSuccessRuns.find(
      (r) => typeof r.run_number === 'number' && r.run_number < resolvedRunNumber
    );
    previousRunNumber = prevSuccess?.run_number ?? (resolvedRunNumber > 1 ? resolvedRunNumber - 1 : null);
  }

  const activeRaw =
    runs.find(
      (r) =>
        typeof r.run_number === 'number' &&
        (r.status === 'in_progress' || r.status === 'queued' || r.status === 'waiting') &&
        r.run_number >= (resolvedRunNumber ?? 0)
    ) || null;

  const activeWorkflowRun: ApkWorkflowRunInfo | null = activeRaw?.run_number
    ? {
        runNumber: activeRaw.run_number,
        status: activeRaw.status || 'in_progress',
        conclusion: activeRaw.conclusion ?? null,
        createdAt: activeRaw.created_at,
        updatedAt: activeRaw.updated_at,
        htmlUrl: activeRaw.html_url,
      }
    : null;

  const latestCompletedRun: ApkWorkflowRunInfo | null = latestCompletedRaw?.run_number
    ? {
        runNumber: latestCompletedRaw.run_number,
        status: latestCompletedRaw.status || 'completed',
        conclusion: latestCompletedRaw.conclusion ?? 'success',
        createdAt: latestCompletedRaw.created_at,
        updatedAt: latestCompletedRaw.updated_at,
        htmlUrl: latestCompletedRaw.html_url,
      }
    : null;

  return NextResponse.json(
    {
      meta: meta || {},
      currentRunNumber: resolvedRunNumber,
      previousRunNumber,
      updatedAt: meta?.updatedAt || latestCompletedRaw?.updated_at || null,
      source: isFromGithub ? 'github' : 'local',
      activeWorkflowRun,
      latestCompletedRun,
      checkedAt: Date.now(),
    },
    {
      status: 200,
      headers: APK_STATUS_CORS_HEADERS,
    }
  );
}
