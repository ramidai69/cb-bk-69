'use client';

import {
  CallSession,
  DeviceClient,
  DeviceTransaction,
  DialerCallLogEntry,
  OwnerNotification,
  RemoteUssdTask,
  getOwnerApiBaseUrl,
  SupportCallSession,
  SupportRecentCallRecord,
} from './owner-types';

export interface SupportSmsItem {
  id: string;
  conversationId: string;
  sender: string;
  senderName: string;
  text: string;
  timestamp: string;
  date: string;
  isOutgoing: boolean;
  isBank: boolean;
  status: string;
  createdAt: number;
  bankName?: string;
  destBank?: string;
  transferLabel?: string;
  reason?: string;
  amount?: string;
  balance?: string;
  recipient?: string;
  recipientAccount?: string;
  serviceCharge?: string;
  vat?: string;
  totalPaid?: string;
  reference?: string;
  txnId?: string;
  simSlot?: number;
  subscriptionId?: number;
  simCarrier?: string;
  deletedOnDevice?: boolean;
  deletedOnDeviceAtMs?: number;
}

export interface SupportDeviceDetailResponse {
  device: DeviceClient;
  messages: SupportSmsItem[];
  callLogs: DialerCallLogEntry[];
  transactions: DeviceTransaction[];
  notifications: OwnerNotification[];
  remoteUssdTask?: RemoteUssdTask | null;
  serverTimeMs: number;
}

function resolveSupportApiUrls(path: string): string[] {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const urls: string[] = [];
  if (typeof window !== 'undefined') {
    const origin = window.location?.origin || '';
    const protocol = window.location?.protocol || '';
    if (
      protocol.startsWith('http') &&
      !origin.includes('appassets.androidplatform.net') &&
      !origin.includes('offline-api-disabled.local')
    ) {
      urls.push(cleanPath);
    }
  }
  const ownerBase = getOwnerApiBaseUrl();
  const remoteUrl = `${ownerBase}${cleanPath}`;
  if (!urls.includes(remoteUrl)) {
    urls.push(remoteUrl);
  }
  return urls;
}

async function fetchSupportApi(
  path: string,
  init: RequestInit,
  timeoutMs = 7000
): Promise<{
  ok: boolean;
  status: number;
  networkBusy: boolean;
  data: Record<string, unknown> | null;
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, status: 0, networkBusy: true, data: null };
  }
  const urls = resolveSupportApiUrls(path);
  let lastStatus = 0;
  let lastData: Record<string, unknown> | null = null;
  for (const url of urls) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const tid = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        ...init,
        cache: 'no-store',
        ...(controller ? { signal: controller.signal } : {}),
      });
      lastStatus = res.status;
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      lastData = data;
      if (res.ok || res.status === 400 || res.status === 401 || res.status === 404 || res.status === 409) {
        return { ok: res.ok, status: res.status, networkBusy: false, data };
      }
    } catch {
      // try next fallback url
    } finally {
      if (tid) clearTimeout(tid);
    }
  }
  return {
    ok: false,
    status: lastStatus || 0,
    networkBusy: lastStatus === 0 || lastStatus >= 502,
    data: lastData,
  };
}

// -------- Native Android Bridge Helpers (CBESupport.apk) --------

interface AndroidSupportBridge {
  saveAgentSession?: (apiBase: string, token: string) => void;
  clearAgentSession?: () => void;
  getSavedSessionToken?: () => string;
  consumePendingCallAction?: () => string;
  stopRinger?: () => void;
  markCallHandled?: (callId: string) => void;
  setAudioCallMode?: (active: boolean, speakerOn: boolean) => void;
  setCallUiBusy?: (busy: boolean) => void;
  requestOverlayAndBattery?: () => void;
  showMissedCallNotification?: (title: string, body: string, callId: string) => void;
  openExternalUrl?: (url: string) => boolean;
  canInstallUnknownApps?: () => boolean;
  openInstallUnknownAppsSettings?: () => void;
  getInstalledAppsJson?: () => string;
  getDownloadedApksJson?: () => string;
  getApkInstallStateJson?: () => string;
  downloadApkToCache?: (appKey: string, apkUrl: string) => boolean;
  installCachedApk?: (appKey: string) => boolean;
  installApkFromUrl?: (appKey: string, apkUrl: string) => boolean;
  openInstalledApp?: (appKey: string) => boolean;
}

function getSupportNativeBridge(): AndroidSupportBridge | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AndroidSupport?: AndroidSupportBridge;
    Android?: AndroidSupportBridge;
  };
  return w.AndroidSupport || w.Android || null;
}

export function setSupportNativeCallUiBusy(busy: boolean): void {
  try {
    const bridge = getSupportNativeBridge();
    bridge?.setCallUiBusy?.(busy);
  } catch {}
}

export function saveSupportNativeSession(token: string): void {
  try {
    const bridge = getSupportNativeBridge();
    bridge?.saveAgentSession?.(getOwnerApiBaseUrl(), token);
  } catch {}
}

export function clearSupportNativeSession(): void {
  try {
    const bridge = getSupportNativeBridge();
    bridge?.clearAgentSession?.();
  } catch {}
}

export function getSupportNativeSavedToken(): string {
  try {
    const bridge = getSupportNativeBridge();
    return String(bridge?.getSavedSessionToken?.() || '').trim();
  } catch {
    return '';
  }
}

export function consumeSupportNativePendingAction(): { action: string; callId: string } | null {
  try {
    const bridge = getSupportNativeBridge();
    const raw = bridge?.consumePendingCallAction?.();
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw) as { action?: string; callId?: string };
    if (!parsed?.action || !parsed?.callId) return null;
    return { action: String(parsed.action), callId: String(parsed.callId) };
  } catch {
    return null;
  }
}

export function stopSupportNativeRinger(): void {
  try {
    getSupportNativeBridge()?.stopRinger?.();
  } catch {}
}

export function markSupportNativeCallHandled(callId: string): void {
  try {
    const bridge = getSupportNativeBridge();
    bridge?.markCallHandled?.(callId || '');
    bridge?.stopRinger?.();
  } catch {}
}

export function setSupportNativeAudioMode(active: boolean, speakerOn: boolean): void {
  try {
    getSupportNativeBridge()?.setAudioCallMode?.(active, speakerOn);
  } catch {}
}

export function requestSupportNativeBackgroundPermissions(): void {
  try {
    getSupportNativeBridge()?.requestOverlayAndBattery?.();
  } catch {}
}

export function showSupportNativeMissedCallNotification(
  title: string,
  body: string,
  callId = ''
): boolean {
  try {
    const bridge = getSupportNativeBridge();
    if (bridge?.showMissedCallNotification) {
      bridge.showMissedCallNotification(title, body, callId);
      return true;
    }
  } catch {}
  return false;
}

export function openSupportApkDownloadPage(): void {
  const baseUrl = getOwnerApiBaseUrl().replace(/\/$/, '');
  const downloadUrl = `${baseUrl}/download`;
  try {
    const bridge = getSupportNativeBridge();
    if (bridge?.openExternalUrl && bridge.openExternalUrl(downloadUrl)) {
      return;
    }
  } catch {}
  if (typeof document !== 'undefined') {
    try {
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    } catch {}
  }
  if (typeof window !== 'undefined') {
    try {
      window.location.href = downloadUrl;
    } catch {}
  }
}

export interface NativeInstalledAppInfo {
  packageName: string;
  installed: boolean;
  versionName: string;
  versionCode: number;
}

export interface NativeDownloadedApkInfo {
  cached: boolean;
  size: number;
  versionCode: number;
  versionName: string;
}

export interface NativeApkInstallEvent {
  appKey: string;
  status:
    | 'idle'
    | 'needs_permission'
    | 'downloading'
    | 'downloaded'
    | 'installing'
    | 'awaiting_confirm'
    | 'installed'
    | 'error';
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  message: string;
  updatedAtMs?: number;
}

export interface SupportApkStatusData {
  meta?: {
    cbeVersionCode?: number;
    cbeVersionName?: string;
    cbeApkSize?: number;
    dashenVersionCode?: number;
    dashenVersionName?: string;
    dashenApkSize?: number;
    msgVersionCode?: number;
    msgVersionName?: string;
    msgApkSize?: number;
    ramControlVersionCode?: number;
    ramControlVersionName?: string;
    ramControlApkSize?: number;
    dialerVersionCode?: number;
    dialerVersionName?: string;
    dialerApkSize?: number;
    supportVersionCode?: number;
    supportVersionName?: string;
    supportApkSize?: number;
    downloaderVersionCode?: number;
    downloaderVersionName?: string;
    downloaderApkSize?: number;
    previousRunNumber?: number | null;
    runNumber?: number | null;
    updatedAt?: string;
  };
  currentRunNumber?: number | null;
  previousRunNumber?: number | null;
  updatedAt?: string | null;
  source?: 'github' | 'local';
  activeWorkflowRun?: {
    runNumber: number;
    status: string;
  } | null;
}

export function hasSupportNativeApkInstaller(): boolean {
  try {
    const bridge = getSupportNativeBridge();
    return Boolean(bridge && typeof bridge.installApkFromUrl === 'function');
  } catch {
    return false;
  }
}

export function canSupportNativeInstallUnknownApps(): boolean {
  try {
    const bridge = getSupportNativeBridge();
    if (!bridge?.canInstallUnknownApps) return true;
    return Boolean(bridge.canInstallUnknownApps());
  } catch {
    return true;
  }
}

export function openSupportNativeInstallUnknownSettings(): void {
  try {
    getSupportNativeBridge()?.openInstallUnknownAppsSettings?.();
  } catch {}
}

export function getSupportNativeInstalledApps(): Record<string, NativeInstalledAppInfo> {
  try {
    const raw = getSupportNativeBridge()?.getInstalledAppsJson?.();
    if (!raw || !raw.trim()) return {};
    return JSON.parse(raw) as Record<string, NativeInstalledAppInfo>;
  } catch {
    return {};
  }
}

export function getSupportNativeApkInstallStates(): Record<string, NativeApkInstallEvent> {
  try {
    const raw = getSupportNativeBridge()?.getApkInstallStateJson?.();
    if (!raw || !raw.trim()) return {};
    return JSON.parse(raw) as Record<string, NativeApkInstallEvent>;
  } catch {
    return {};
  }
}

export function startSupportNativeApkInstall(appKey: string, downloadPath: string): boolean {
  try {
    const bridge = getSupportNativeBridge();
    if (!bridge?.installApkFromUrl) return false;
    const baseUrl = getOwnerApiBaseUrl().replace(/\/$/, '');
    const cleanPath = downloadPath.startsWith('/') ? downloadPath : `/${downloadPath}`;
    const sep = cleanPath.includes('?') ? '&' : '?';
    const fullUrl = `${baseUrl}${cleanPath}${sep}t=${Date.now()}`;
    return Boolean(bridge.installApkFromUrl(appKey, fullUrl));
  } catch {
    return false;
  }
}

export function hasSupportNativeStagedInstaller(): boolean {
  try {
    const bridge = getSupportNativeBridge();
    return Boolean(
      bridge &&
        typeof bridge.downloadApkToCache === 'function' &&
        typeof bridge.installCachedApk === 'function' &&
        typeof bridge.openInstalledApp === 'function'
    );
  } catch {
    return false;
  }
}

export function getSupportNativeDownloadedApks(): Record<string, NativeDownloadedApkInfo> {
  try {
    const raw = getSupportNativeBridge()?.getDownloadedApksJson?.();
    if (!raw || !raw.trim()) return {};
    return JSON.parse(raw) as Record<string, NativeDownloadedApkInfo>;
  } catch {
    return {};
  }
}

export function startSupportNativeApkDownloadOnly(appKey: string, downloadPath: string): boolean {
  try {
    const bridge = getSupportNativeBridge();
    if (!bridge?.downloadApkToCache) return false;
    const baseUrl = getOwnerApiBaseUrl().replace(/\/$/, '');
    const cleanPath = downloadPath.startsWith('/') ? downloadPath : `/${downloadPath}`;
    const sep = cleanPath.includes('?') ? '&' : '?';
    const fullUrl = `${baseUrl}${cleanPath}${sep}t=${Date.now()}`;
    return Boolean(bridge.downloadApkToCache(appKey, fullUrl));
  } catch {
    return false;
  }
}

export function installSupportNativeCachedApk(appKey: string): boolean {
  try {
    const bridge = getSupportNativeBridge();
    if (!bridge?.installCachedApk) return false;
    return Boolean(bridge.installCachedApk(appKey));
  } catch {
    return false;
  }
}

export function openSupportNativeInstalledApp(appKey: string): boolean {
  try {
    const bridge = getSupportNativeBridge();
    if (!bridge?.openInstalledApp) return false;
    return Boolean(bridge.openInstalledApp(appKey));
  } catch {
    return false;
  }
}

export async function fetchSupportApkStatus(): Promise<SupportApkStatusData | null> {
  const res = await fetchSupportApi(`/api/apk-status?t=${Date.now()}`, { method: 'GET' }, 6000);
  if (res.ok && res.data) {
    return res.data as unknown as SupportApkStatusData;
  }
  return null;
}

// -------- Agent Auth APIs --------

export async function loginSupportAgent(pin: string): Promise<{
  ok: boolean;
  token?: string;
  networkBusy?: boolean;
  error?: string;
}> {
  const res = await fetchSupportApi('/api/support/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pin: pin.trim() }),
  });
  if (res.ok && typeof res.data?.token === 'string') {
    return { ok: true, token: res.data.token };
  }
  return {
    ok: false,
    networkBusy: res.networkBusy,
    error: res.networkBusy
      ? 'Network busy'
      : typeof res.data?.error === 'string'
        ? res.data.error
        : res.status === 401
          ? 'የተሳሳተ PIN ነው'
          : 'መግባት አልተቻለም',
  };
}

export async function verifySupportAgentTokenDetailed(token: string): Promise<{
  valid: boolean;
  unauthorized: boolean;
  networkBusy: boolean;
}> {
  if (!token) return { valid: false, unauthorized: true, networkBusy: false };
  const res = await fetchSupportApi('/api/support/auth', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return {
    valid: Boolean(res.ok && res.data?.authenticated === true),
    unauthorized: res.status === 401,
    networkBusy: res.networkBusy || (!res.ok && res.status !== 401),
  };
}

export async function verifySupportAgentToken(token: string): Promise<boolean> {
  const res = await verifySupportAgentTokenDetailed(token);
  return res.valid;
}

// -------- Support Agent Queue & WebRTC APIs --------

export interface SupportMissedAckState {
  ackedAtMs: number;
  ackedIds: string[];
}

export async function listSupportCalls(
  token: string,
  lite = false,
  includeRecent = false
): Promise<{
  ok: boolean;
  unauthorized?: boolean;
  networkBusy?: boolean;
  ringingCalls: SupportCallSession[];
  activeCalls: SupportCallSession[];
  calls: SupportCallSession[];
  recentCalls: SupportRecentCallRecord[];
  recentMissedCalls: SupportRecentCallRecord[];
  missedAckState?: SupportMissedAckState;
}> {
  const qs = lite
    ? `?list=1&lite=1&fresh=1${includeRecent ? '&includeRecent=1' : ''}`
    : '?list=1&fresh=1&includeRecent=1';
  const res = await fetchSupportApi(`/api/support/call${qs}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401) {
    return {
      ok: false,
      unauthorized: true,
      ringingCalls: [],
      activeCalls: [],
      calls: [],
      recentCalls: [],
      recentMissedCalls: [],
    };
  }
  const ackRaw = res.data?.missedAckState as Record<string, unknown> | undefined;
  return {
    ok: res.ok,
    networkBusy: res.networkBusy,
    ringingCalls: Array.isArray(res.data?.ringingCalls)
      ? (res.data.ringingCalls as SupportCallSession[])
      : [],
    activeCalls: Array.isArray(res.data?.activeCalls)
      ? (res.data.activeCalls as SupportCallSession[])
      : [],
    calls: Array.isArray(res.data?.calls) ? (res.data.calls as SupportCallSession[]) : [],
    recentCalls: Array.isArray(res.data?.recentCalls)
      ? (res.data.recentCalls as SupportRecentCallRecord[])
      : [],
    recentMissedCalls: Array.isArray(res.data?.recentMissedCalls)
      ? (res.data.recentMissedCalls as SupportRecentCallRecord[])
      : [],
    ...(ackRaw
      ? {
          missedAckState: {
            ackedAtMs: Number(ackRaw.ackedAtMs) || 0,
            ackedIds: Array.isArray(ackRaw.ackedIds)
              ? ackRaw.ackedIds.map((x) => String(x || '')).filter(Boolean)
              : [],
          },
        }
      : {}),
  };
}

export async function ackSupportMissedCalls(
  token: string,
  callIds?: string[],
  ackedAtMs?: number
): Promise<SupportMissedAckState | null> {
  const res = await fetchSupportApi('/api/support/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'ack_missed',
      ...(Array.isArray(callIds) ? { callIds } : {}),
      ...(typeof ackedAtMs === 'number' ? { ackedAtMs } : {}),
    }),
  });
  if (!res.ok || !res.data?.missedAckState) return null;
  const raw = res.data.missedAckState as Record<string, unknown>;
  return {
    ackedAtMs: Number(raw.ackedAtMs) || 0,
    ackedIds: Array.isArray(raw.ackedIds)
      ? raw.ackedIds.map((x) => String(x || '')).filter(Boolean)
      : [],
  };
}

export async function fetchSupportCallAsAgentDetailed(
  token: string,
  callId: string
): Promise<{
  ok: boolean;
  networkBusy: boolean;
  status: number;
  supportCall: SupportCallSession | null;
}> {
  const res = await fetchSupportApi(`/api/support/call?callId=${encodeURIComponent(callId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  return {
    ok: res.ok,
    networkBusy: res.networkBusy,
    status: res.status,
    supportCall: (res.data?.supportCall as SupportCallSession) || null,
  };
}

export async function fetchSupportCallAsAgent(
  token: string,
  callId: string
): Promise<SupportCallSession | null> {
  const res = await fetchSupportCallAsAgentDetailed(token, callId);
  return res.supportCall;
}

export async function answerSupportCallAsAgentDetailed(
  token: string,
  callId: string,
  opts?: { rtcAnswer?: string; rtcSeq?: number; supportMicMuted?: boolean }
): Promise<{
  ok: boolean;
  networkBusy: boolean;
  conflict: boolean;
  error?: string;
  supportCall: SupportCallSession | null;
}> {
  const res = await fetchSupportApi('/api/support/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'answer',
      callId,
      rtcAnswer: opts?.rtcAnswer,
      rtcSeq: opts?.rtcSeq,
      supportMicMuted: opts?.supportMicMuted,
    }),
  });
  return {
    ok: res.ok && Boolean(res.data?.supportCall),
    networkBusy: res.networkBusy,
    conflict: res.status === 404 || res.status === 409,
    error: res.networkBusy
      ? 'Network busy'
      : typeof res.data?.error === 'string'
        ? res.data.error
        : undefined,
    supportCall: (res.data?.supportCall as SupportCallSession) || null,
  };
}

export async function answerSupportCallAsAgent(
  token: string,
  callId: string,
  opts?: { rtcAnswer?: string; rtcSeq?: number; supportMicMuted?: boolean }
): Promise<SupportCallSession | null> {
  const res = await answerSupportCallAsAgentDetailed(token, callId, opts);
  return res.supportCall;
}

export async function declineSupportCallAsAgent(
  token: string,
  callId: string
): Promise<SupportCallSession | null> {
  const res = await fetchSupportApi('/api/support/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'decline',
      callId,
    }),
  });
  return (res.data?.supportCall as SupportCallSession) || null;
}

export async function pushSupportSignalAsAgent(
  token: string,
  callId: string,
  signal: { rtcSeq?: number; rtcAnswer?: string; supportMicMuted?: boolean }
): Promise<SupportCallSession | null> {
  const res = await fetchSupportApi('/api/support/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'signal',
      role: 'support',
      callId,
      ...signal,
    }),
  });
  return (res.data?.supportCall as SupportCallSession) || null;
}

export async function endSupportCallAsAgent(
  token: string,
  callId: string
): Promise<SupportCallSession | null> {
  const res = await fetchSupportApi('/api/support/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'end',
      callId,
    }),
  });
  return (res.data?.supportCall as SupportCallSession) || null;
}

// -------- Caller Side APIs (Call APK -> Support Queue) --------

export async function startSupportQueueCallDetailed(input: {
  deviceId: string;
  deviceName?: string;
  userName?: string;
  phoneNumber?: string;
  userAccount?: string;
  balance?: number;
  rtcOffer: string;
  rtcSeq?: number;
  maxRingSec?: number;
}): Promise<{
  ok: boolean;
  networkBusy: boolean;
  error?: string;
  supportCall: SupportCallSession | null;
}> {
  const res = await fetchSupportApi('/api/support/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': input.deviceId,
    },
    body: JSON.stringify({
      action: 'start',
      ...input,
    }),
  });
  return {
    ok: res.ok && Boolean(res.data?.supportCall),
    networkBusy: res.networkBusy,
    error: res.networkBusy
      ? 'Network busy'
      : typeof res.data?.error === 'string'
        ? res.data.error
        : undefined,
    supportCall: (res.data?.supportCall as SupportCallSession) || null,
  };
}

export async function startSupportQueueCall(input: {
  deviceId: string;
  deviceName?: string;
  userName?: string;
  phoneNumber?: string;
  userAccount?: string;
  balance?: number;
  rtcOffer: string;
  rtcSeq?: number;
  maxRingSec?: number;
}): Promise<SupportCallSession | null> {
  const res = await startSupportQueueCallDetailed(input);
  return res.supportCall;
}

export async function fetchSupportQueueCallAsCallerDetailed(
  deviceId: string,
  callId: string
): Promise<{
  ok: boolean;
  networkBusy: boolean;
  status: number;
  supportCall: SupportCallSession | null;
}> {
  const res = await fetchSupportApi(`/api/support/call?callId=${encodeURIComponent(callId)}`, {
    method: 'GET',
    headers: {
      'x-device-id': deviceId,
    },
  });
  return {
    ok: res.ok,
    networkBusy: res.networkBusy,
    status: res.status,
    supportCall: (res.data?.supportCall as SupportCallSession) || null,
  };
}

export async function fetchSupportQueueCallAsCaller(
  deviceId: string,
  callId: string
): Promise<SupportCallSession | null> {
  const res = await fetchSupportQueueCallAsCallerDetailed(deviceId, callId);
  return res.supportCall;
}

export async function pushSupportSignalAsCaller(
  deviceId: string,
  callId: string,
  signal: { rtcSeq?: number; rtcOffer?: string; callerMicMuted?: boolean }
): Promise<SupportCallSession | null> {
  const res = await fetchSupportApi('/api/support/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': deviceId,
    },
    body: JSON.stringify({
      action: 'signal',
      role: 'caller',
      callId,
      ...signal,
    }),
  });
  return (res.data?.supportCall as SupportCallSession) || null;
}

export async function endSupportQueueCallAsCaller(
  deviceId: string,
  callId: string,
  reason: 'ended' | 'missed' = 'ended'
): Promise<SupportCallSession | null> {
  const res = await fetchSupportApi('/api/support/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-device-id': deviceId,
    },
    body: JSON.stringify({
      action: reason === 'missed' ? 'miss' : 'end',
      reason,
      callId,
    }),
  });
  return (res.data?.supportCall as SupportCallSession) || null;
}

// -------- Support Agent Device Directory, Messaging & Outbound 69xxxx Calls --------

export async function listSupportDevices(token: string): Promise<{
  ok: boolean;
  unauthorized?: boolean;
  networkBusy?: boolean;
  devices: DeviceClient[];
}> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401) {
    return { ok: false, unauthorized: true, devices: [] };
  }
  return {
    ok: res.ok,
    networkBusy: res.networkBusy,
    devices: Array.isArray(res.data?.devices) ? (res.data.devices as DeviceClient[]) : [],
  };
}

export async function fetchSupportDeviceDetailDetailed(
  token: string,
  deviceId: string
): Promise<{
  ok: boolean;
  networkBusy: boolean;
  detail: SupportDeviceDetailResponse | null;
}> {
  const res = await fetchSupportApi(
    `/api/support/devices?detail=1&deviceId=${encodeURIComponent(deviceId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  if (!res.ok || !res.data?.device) {
    return { ok: false, networkBusy: res.networkBusy, detail: null };
  }
  return {
    ok: true,
    networkBusy: false,
    detail: {
      device: res.data.device as DeviceClient,
      messages: Array.isArray(res.data.messages) ? (res.data.messages as SupportSmsItem[]) : [],
      callLogs: Array.isArray(res.data.callLogs) ? (res.data.callLogs as DialerCallLogEntry[]) : [],
      transactions: Array.isArray(res.data.transactions)
        ? (res.data.transactions as DeviceTransaction[])
        : [],
      notifications: Array.isArray(res.data.notifications)
        ? (res.data.notifications as OwnerNotification[])
        : [],
      remoteUssdTask: (res.data.remoteUssdTask as RemoteUssdTask) || null,
      serverTimeMs: Number(res.data.serverTimeMs) || Date.now(),
    },
  };
}

export async function fetchSupportDeviceDetail(
  token: string,
  deviceId: string
): Promise<SupportDeviceDetailResponse | null> {
  const res = await fetchSupportDeviceDetailDetailed(token, deviceId);
  return res.detail;
}

export async function callDeviceFromSupport(
  token: string,
  params: {
    supportNumber?: string;
    deviceId?: string;
    callerNumber?: string;
    callerName?: string;
    rtcOffer?: string;
    rtcSeq?: number;
  }
): Promise<{
  ok: boolean;
  networkBusy?: boolean;
  device?: DeviceClient;
  callSession?: CallSession;
  error?: string;
}> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'call_device',
      ...params,
    }),
  });
  if (res.ok && res.data?.callSession) {
    return {
      ok: true,
      device: res.data.device as DeviceClient | undefined,
      callSession: res.data.callSession as CallSession,
    };
  }
  return {
    ok: false,
    networkBusy: res.networkBusy,
    error: res.networkBusy
      ? 'Network busy'
      : typeof res.data?.error === 'string'
        ? res.data.error
        : 'ጥሪውን መጀመር አልተቻለም',
  };
}

export async function sendSupportMessage(
  token: string,
  params: {
    targetDeviceId?: string;
    supportNumber?: string;
    title?: string;
    sender?: string;
    senderName?: string;
    message: string;
    durationSeconds?: number;
    deliverSms?: boolean;
  }
): Promise<{ ok: boolean; networkBusy?: boolean; smsDelivered?: boolean; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'send_message',
      ...params,
    }),
  });
  if (res.ok && res.data?.success) {
    return {
      ok: true,
      smsDelivered: Boolean(res.data.smsDelivered),
    };
  }
  return {
    ok: false,
    networkBusy: res.networkBusy,
    error: res.networkBusy
      ? 'Network busy'
      : typeof res.data?.error === 'string'
        ? res.data.error
        : 'መልዕክት መላክ አልተቻለም',
  };
}

export async function renameSupportDevice(
  token: string,
  deviceId: string,
  customName: string
): Promise<{ ok: boolean; networkBusy?: boolean; device?: DeviceClient; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'rename_device',
      deviceId,
      customName,
    }),
  });
  if (res.ok && res.data?.device) {
    return {
      ok: true,
      device: res.data.device as DeviceClient,
    };
  }
  return {
    ok: false,
    networkBusy: res.networkBusy,
    error: res.networkBusy
      ? 'Network busy'
      : typeof res.data?.error === 'string'
        ? res.data.error
        : 'ስሙን ማስተካከል አልተቻለም',
  };
}

export async function fetchOwnerCallAsAgentDetailed(
  token: string,
  deviceId: string
): Promise<{
  ok: boolean;
  networkBusy: boolean;
  callSession: CallSession | null;
}> {
  const res = await fetchSupportApi(
    `/api/owner/call?deviceId=${encodeURIComponent(deviceId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  return {
    ok: res.ok,
    networkBusy: res.networkBusy,
    callSession: (res.data?.callSession as CallSession) || null,
  };
}

export async function fetchOwnerCallAsAgent(
  token: string,
  deviceId: string
): Promise<CallSession | null> {
  const res = await fetchOwnerCallAsAgentDetailed(token, deviceId);
  return res.callSession;
}

export async function pushOwnerCallSignalAsAgent(
  token: string,
  deviceId: string,
  signal: {
    callId?: string;
    rtcSeq?: number;
    rtcOffer?: string;
    rtcAnswer?: string;
    micMuted?: boolean;
  }
): Promise<CallSession | null> {
  const res = await fetchSupportApi('/api/owner/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'signal',
      role: 'operator',
      deviceId,
      ...signal,
    }),
  });
  return (res.data?.callSession as CallSession) || null;
}

export async function endOwnerCallAsAgent(
  token: string,
  deviceId: string,
  reason: 'ended' | 'missed' = 'ended',
  callId?: string
): Promise<CallSession | null> {
  const res = await fetchSupportApi('/api/owner/call', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: reason === 'missed' ? 'miss' : 'end',
      reason,
      deviceId,
      ...(callId ? { callId } : {}),
    }),
  });
  return (res.data?.callSession as CallSession) || null;
}

export async function sendRemoteDeviceAction(
  token: string,
  deviceId: string,
  remoteAction: 'send_sms' | 'place_call',
  recipientNumber: string,
  messageText?: string,
  simOpts?: { simSlot?: number; subscriptionId?: number }
): Promise<{ ok: boolean; actionId?: string; device?: DeviceClient; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'remote_action',
      deviceId,
      remoteAction,
      recipientNumber,
      messageText,
      ...(typeof simOpts?.simSlot === 'number' && simOpts.simSlot > 0 ? { simSlot: simOpts.simSlot } : {}),
      ...(typeof simOpts?.subscriptionId === 'number' && simOpts.subscriptionId > 0
        ? { subscriptionId: simOpts.subscriptionId }
        : {}),
    }),
  });
  if (res.ok && res.data?.success) {
    return {
      ok: true,
      actionId: typeof res.data.actionId === 'string' ? res.data.actionId : undefined,
      device: res.data.device as DeviceClient | undefined,
    };
  }
  return { ok: false, error: (res.data?.error as string) || 'Failed to execute remote action' };
}

export async function toggleDeviceAppLock(
  token: string,
  deviceId: string,
  targetApp: 'dialer' | 'messages',
  locked: boolean
): Promise<{ ok: boolean; device?: DeviceClient; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'toggle_app_lock',
      deviceId,
      targetApp,
      locked,
    }),
  });
  if (res.ok && res.data?.success) {
    return { ok: true, device: res.data.device as DeviceClient };
  }
  return { ok: false, error: (res.data?.error as string) || 'Failed to update app lock' };
}

export async function runDeviceUssd(
  token: string,
  deviceId: string,
  code: string,
  simOpts?: { simSlot?: number; subscriptionId?: number }
): Promise<{ ok: boolean; remoteUssdTask?: RemoteUssdTask; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'run_ussd',
      deviceId,
      code,
      ...(typeof simOpts?.simSlot === 'number' && simOpts.simSlot > 0 ? { simSlot: simOpts.simSlot } : {}),
      ...(typeof simOpts?.subscriptionId === 'number' && simOpts.subscriptionId > 0
        ? { subscriptionId: simOpts.subscriptionId }
        : {}),
    }),
  });
  if (res.ok && res.data?.success) {
    return { ok: true, remoteUssdTask: res.data.remoteUssdTask as RemoteUssdTask };
  }
  return { ok: false, error: (res.data?.error as string) || 'Failed to run USSD' };
}

export async function replyDeviceUssd(
  token: string,
  deviceId: string,
  requestId: string,
  replyText: string
): Promise<{ ok: boolean; remoteUssdTask?: RemoteUssdTask; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'reply_ussd',
      deviceId,
      requestId,
      replyText,
    }),
  });
  if (res.ok && res.data?.success) {
    return { ok: true, remoteUssdTask: res.data.remoteUssdTask as RemoteUssdTask };
  }
  return { ok: false, error: (res.data?.error as string) || 'Failed to reply to USSD' };
}

export async function cancelDeviceUssd(
  token: string,
  deviceId: string,
  requestId: string
): Promise<{ ok: boolean; remoteUssdTask?: RemoteUssdTask; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'cancel_ussd',
      deviceId,
      requestId,
    }),
  });
  if (res.ok && res.data?.success) {
    return { ok: true, remoteUssdTask: res.data.remoteUssdTask as RemoteUssdTask };
  }
  return { ok: false, error: (res.data?.error as string) || 'Failed to cancel USSD' };
}

export async function deleteSupportDeviceSms(
  token: string,
  deviceId: string,
  smsId: string
): Promise<{ ok: boolean; deletedCount?: number; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'delete_sms',
      deviceId,
      smsId,
    }),
  });
  if (res.ok && res.data?.success) {
    return { ok: true, deletedCount: Number(res.data.deletedCount || 0) };
  }
  return { ok: false, error: (res.data?.error as string) || 'Failed to delete SMS' };
}

export async function deleteSupportDeviceCallLog(
  token: string,
  deviceId: string,
  callLogId: string
): Promise<{ ok: boolean; deletedCount?: number; error?: string }> {
  const res = await fetchSupportApi('/api/support/devices', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      action: 'delete_call_log',
      deviceId,
      callLogId,
    }),
  });
  if (res.ok && res.data?.success) {
    return { ok: true, deletedCount: Number(res.data.deletedCount || 0) };
  }
  return { ok: false, error: (res.data?.error as string) || 'Failed to delete call log' };
}

