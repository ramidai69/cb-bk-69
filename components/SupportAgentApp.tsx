'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  Check,
  Copy,
  Delete,
  Download,
  Eye,
  EyeOff,
  Hash,
  Headphones,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Pencil,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Radio,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Signal,
  Smartphone,
  ToggleLeft,
  ToggleRight,
  Trash2,
  User,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  CallSession,
  DeviceClient,
  DeviceSimCard,
  DeviceTransaction,
  RemoteUssdTask,
  SupportCallSession,
  SupportRecentCallRecord,
  formatRelativeTime,
  isDeviceOnline,
} from '@/lib/owner-types';
import {
  LiveRtcConnectionStatus,
  LiveRtcPeer,
  playStreamInAudioElement,
  prefetchRuntimeIceServers,
  requestLiveMedia,
  unlockWebRtcAudioPlayback,
} from '@/lib/live-rtc';
import { startIncomingRingtone, stopIncomingRingtone } from '@/lib/call-ringtone';
import {
  SupportDeviceDetailResponse,
  SupportSmsItem,
  ackSupportMissedCalls,
  answerSupportCallAsAgentDetailed,
  callDeviceFromSupport,
  cancelDeviceUssd,
  clearSupportNativeSession,
  consumeSupportNativePendingAction,
  declineSupportCallAsAgent,
  deleteSupportDeviceCallLog,
  deleteSupportDeviceSms,
  endOwnerCallAsAgent,
  endSupportCallAsAgent,
  fetchOwnerCallAsAgentDetailed,
  fetchSupportCallAsAgentDetailed,
  fetchSupportDeviceDetailDetailed,
  getSupportNativeSavedToken,
  listSupportCalls,
  listSupportDevices,
  loginSupportAgent,
  markSupportNativeCallHandled,
  pushOwnerCallSignalAsAgent,
  pushSupportSignalAsAgent,
  renameSupportDevice,
  replyDeviceUssd,
  requestSupportNativeBackgroundPermissions,
  runDeviceUssd,
  saveSupportNativeSession,
  sendRemoteDeviceAction,
  sendSupportMessage,
  setSupportNativeAudioMode,
  setSupportNativeCallUiBusy,
  showSupportNativeMissedCallNotification,
  stopSupportNativeRinger,
  toggleDeviceAppLock,
  verifySupportAgentTokenDetailed,
} from '@/lib/support-client';
import SupportApkStoreModal from '@/components/SupportApkStoreModal';

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function formatClock(ms: number): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function formatDateTime(ms: number): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export interface DeviceConnectionHealth {
  percent: number;
  labelAm: string;
  badgeStyle: string;
  isGoodForApp: boolean;
  bars: number;
}

function getDeviceConnectionHealth(
  device: Partial<DeviceClient> | number | null | undefined,
  nowMs = Date.now()
): DeviceConnectionHealth {
  const devObj = typeof device === 'object' && device !== null ? device : null;
  const lastSeenAtMs =
    typeof device === 'number' ? device : Number(devObj?.lastSeenAtMs || 0);
  const ageSec = Math.max(0, Math.floor((nowMs - (lastSeenAtMs || 0)) / 1000));

  if (!lastSeenAtMs || ageSec > 45) {
    return {
      percent: 0,
      labelAm: 'ኔትወርክ የለም (Offline)',
      badgeStyle: 'text-slate-400 bg-slate-500/15 border-slate-500/30',
      isGoodForApp: false,
      bars: 0,
    };
  }

  const netTypeRaw = String(devObj?.netType || '').trim();
  const netTypeLabel = netTypeRaw ? netTypeRaw.toUpperCase() : '';
  const downMbps =
    typeof devObj?.netDownlinkMbps === 'number' && Number.isFinite(devObj.netDownlinkMbps) && devObj.netDownlinkMbps > 0
      ? devObj.netDownlinkMbps
      : 0;
  const hasRealPct =
    typeof devObj?.netQualityPct === 'number' &&
    Number.isFinite(devObj.netQualityPct) &&
    (ageSec <= 40 || Number(devObj?.netUpdatedAtMs || 0) > 0);

  let pct: number;
  if (hasRealPct) {
    const rawPct = Math.max(0, Math.min(100, Math.round(Number(devObj!.netQualityPct))));
    pct = rawPct === 0 && ageSec <= 25 ? 65 : rawPct;
    if (ageSec > 28 && pct > 55) pct = 55;
  } else if (ageSec <= 12) {
    pct = 95;
  } else if (ageSec <= 24) {
    pct = 85;
  } else if (ageSec <= 36) {
    pct = 58;
  } else {
    pct = 28;
  }

  const detailParts: string[] = [];
  if (netTypeLabel && netTypeLabel !== 'OFFLINE' && netTypeLabel !== 'UNKNOWN') {
    detailParts.push(netTypeLabel);
  }
  if (downMbps > 0) {
    detailParts.push(`${downMbps}Mbps`);
  }
  const netMeta = detailParts.length > 0 ? `${detailParts.join(' · ')} · ` : '';

  if (pct >= 80) {
    return {
      percent: pct,
      labelAm: `${netMeta}በጣም ጥሩ (${pct}%) • ለጥሪ እና ለApp ምርጥ ነው`,
      badgeStyle: 'text-emerald-300 bg-emerald-500/20 border-emerald-400/35',
      isGoodForApp: true,
      bars: 4,
    };
  }
  if (pct >= 60) {
    return {
      percent: pct,
      labelAm: `${netMeta}ጥሩ (${pct}%) • መጠቀም ይቻላል`,
      badgeStyle: 'text-teal-300 bg-teal-500/20 border-teal-400/35',
      isGoodForApp: true,
      bars: 3,
    };
  }
  if (pct >= 38) {
    return {
      percent: pct,
      labelAm: `${netMeta}መካከለኛ (${pct}%) • ቀርፋፋ ኔትወርክ`,
      badgeStyle: 'text-amber-300 bg-amber-500/20 border-amber-400/35',
      isGoodForApp: false,
      bars: 2,
    };
  }
  return {
    percent: pct,
    labelAm: `${netMeta}ደካማ (${pct}%) • ለጥሪ አያስተማምንም`,
    badgeStyle: 'text-rose-300 bg-rose-500/20 border-rose-400/35',
    isGoodForApp: false,
    bars: 1,
  };
}

const SUPPORT_DEVICES_CACHE_KEY = 'cbe_support_devices_cache_v1';
const SUPPORT_RECENT_CALLS_CACHE_KEY = 'cbe_support_recent_calls_cache_v1';
const SUPPORT_OUTBOUND_RECENT_CALLS_CACHE_KEY = 'cbe_support_outbound_recent_calls_cache_v1';
const SUPPORT_DEVICE_DETAILS_CACHE_KEY = 'cbe_support_device_details_cache_v1';
const SUPPORT_MAIN_TAB_KEY = 'cbe_support_main_tab_v1';
const SUPPORT_SELECTED_DEVICE_ID_KEY = 'cbe_support_selected_device_id_v1';
const SUPPORT_DETAIL_TAB_KEY = 'cbe_support_detail_tab_v1';
const SUPPORT_LAST_ONLINE_MS_KEY = 'cbe_support_last_online_ms_v1';
const SUPPORT_NOTIFIED_MISSED_IDS_KEY = 'cbe_support_notified_missed_ids_v1';
const SUPPORT_ACKED_MISSED_IDS_KEY = 'cbe_support_acked_missed_ids_v1';
const SUPPORT_ACKED_MISSED_AT_KEY = 'cbe_support_acked_missed_at_v1';

export type SupportRecentCallItem = SupportRecentCallRecord;

function resolveDeviceDisplayName(
  item?: { customName?: string; deviceName?: string } | null
): string {
  const custom = item?.customName?.trim();
  if (custom) return custom;
  return item?.deviceName?.trim() || 'Android Device';
}

function resolvePrimaryCustomerName(
  item?: { customName?: string; userName?: string; deviceName?: string } | null,
  fallback = 'CBEBirr Customer'
): string {
  const custom = item?.customName?.trim();
  if (custom) return custom;
  const user = item?.userName?.trim();
  if (user) return user;
  return item?.deviceName?.trim() || fallback;
}

function readDevicesCache(): DeviceClient[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SUPPORT_DEVICES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortDevicesNewestFirst(parsed as DeviceClient[]) : [];
  } catch {
    return [];
  }
}

function writeDevicesCache(devices: DeviceClient[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SUPPORT_DEVICES_CACHE_KEY,
      JSON.stringify(sortDevicesNewestFirst(devices).slice(0, 120))
    );
  } catch {}
}

function sortDevicesNewestFirst(devices: DeviceClient[]): DeviceClient[] {
  return [...devices].sort((a, b) => {
    const aOnline = isDeviceOnline(a.lastSeenAtMs) ? 1 : 0;
    const bOnline = isDeviceOnline(b.lastSeenAtMs) ? 1 : 0;
    if (aOnline !== bOnline) return bOnline - aOnline;
    return (Number(b.lastSeenAtMs) || 0) - (Number(a.lastSeenAtMs) || 0);
  });
}

function readRecentCallsCache(): SupportRecentCallItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SUPPORT_RECENT_CALLS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SupportRecentCallItem[]) : [];
  } catch {
    return [];
  }
}

function writeRecentCallsCache(calls: SupportRecentCallItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SUPPORT_RECENT_CALLS_CACHE_KEY, JSON.stringify(calls.slice(0, 60)));
  } catch {}
}

function readOutboundRecentCallsCache(): SupportRecentCallItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(SUPPORT_OUTBOUND_RECENT_CALLS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SupportRecentCallItem[]) : [];
  } catch {
    return [];
  }
}

function writeOutboundRecentCallsCache(calls: SupportRecentCallItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SUPPORT_OUTBOUND_RECENT_CALLS_CACHE_KEY,
      JSON.stringify(calls.slice(0, 40))
    );
  } catch {}
}

function mergeRecentCalls(
  inboundCalls: SupportRecentCallItem[],
  outboundCalls: SupportRecentCallItem[]
): SupportRecentCallItem[] {
  const map = new Map<string, SupportRecentCallItem>();
  for (const item of outboundCalls) {
    if (!item?.callId) continue;
    map.set(item.callId, { ...item, direction: item.direction || 'outbound' });
  }
  for (const item of inboundCalls) {
    if (!item?.callId) continue;
    const existing = map.get(item.callId);
    map.set(item.callId, {
      ...(existing || {}),
      ...item,
      direction: item.direction || existing?.direction || 'inbound',
      customName: item.customName || existing?.customName,
      lastTransaction: item.lastTransaction ?? existing?.lastTransaction,
    });
  }
  return Array.from(map.values())
    .filter((c) => c.status !== 'ringing')
    .sort(
      (a, b) =>
        (Number(b.startedAtMs) || Number(b.updatedAtMs) || 0) -
        (Number(a.startedAtMs) || Number(a.updatedAtMs) || 0)
    )
    .slice(0, 60);
}

function readDeviceDetailCache(deviceId: string): SupportDeviceDetailResponse | null {
  if (typeof window === 'undefined' || !deviceId) return null;
  try {
    const raw = window.localStorage.getItem(SUPPORT_DEVICE_DETAILS_CACHE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, SupportDeviceDetailResponse>;
    return map?.[deviceId] || null;
  } catch {
    return null;
  }
}

function writeDeviceDetailCache(detail: SupportDeviceDetailResponse): void {
  if (typeof window === 'undefined' || !detail?.device?.deviceId) return;
  try {
    const raw = window.localStorage.getItem(SUPPORT_DEVICE_DETAILS_CACHE_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, SupportDeviceDetailResponse>;
    map[detail.device.deviceId] = {
      ...detail,
      messages: detail.messages.slice(0, 150),
      callLogs: detail.callLogs.slice(0, 150),
      transactions: detail.transactions.slice(0, 60),
      notifications: detail.notifications.slice(0, 30),
    };
    const entries = Object.entries(map)
      .sort((a, b) => (b[1]?.serverTimeMs || 0) - (a[1]?.serverTimeMs || 0))
      .slice(0, 20);
    window.localStorage.setItem(
      SUPPORT_DEVICE_DETAILS_CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries))
    );
  } catch {}
}

function normalizeCallLogDeleteKey(id?: string): string {
  const clean = (id || '').trim();
  return clean.replace(/^sys_/, '') || clean;
}

function normalizePhoneTailForDedup(raw?: string): string {
  const clean = (raw || '').trim();
  const digits = clean.replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return digits || clean.toLowerCase();
}

function isCallRowWithinRemoteWindow(
  a: SupportDeviceDetailResponse['callLogs'][number],
  b: SupportDeviceDetailResponse['callLogs'][number]
): boolean {
  const tailA = normalizePhoneTailForDedup(a.number);
  const tailB = normalizePhoneTailForDedup(b.number);
  if (!tailA || tailA !== tailB) return false;
  if (a.type !== 'outgoing' || b.type !== 'outgoing') return false;
  return Math.abs((Number(a.dateMs) || 0) - (Number(b.dateMs) || 0)) <= 120_000;
}

function mergeDeviceDetail(
  prev: SupportDeviceDetailResponse | null,
  incoming: SupportDeviceDetailResponse,
  excludeSmsIds?: Set<string>,
  excludeCallIds?: Set<string>
): SupportDeviceDetailResponse {
  const isSmsExcluded = (id?: string) => Boolean(id && excludeSmsIds?.has(id));
  const isCallExcluded = (id?: string) => {
    if (!id || !excludeCallIds || excludeCallIds.size === 0) return false;
    return excludeCallIds.has(id) || excludeCallIds.has(normalizeCallLogDeleteKey(id));
  };

  const dedupMessages = (list: SupportSmsItem[]): SupportSmsItem[] => {
    const out: SupportSmsItem[] = [];
    const realOutgoing = list.filter((m) => m.isOutgoing && !String(m.id || '').startsWith('out_'));
    for (const m of list) {
      if (!m?.id || isSmsExcluded(m.id)) continue;
      if (String(m.id).startsWith('out_') && m.isOutgoing) {
        const tail = normalizePhoneTailForDedup(m.sender || m.senderName);
        const normText = (m.text || '').trim();
        const ts = Number(m.createdAt) || Date.parse(m.date) || 0;
        const matchedReal = realOutgoing.find((r) => {
          const rTail = normalizePhoneTailForDedup(r.sender || r.senderName);
          const rTs = Number(r.createdAt) || Date.parse(r.date) || 0;
          return rTail === tail && (r.text || '').trim() === normText && Math.abs(rTs - ts) <= 60_000;
        });
        if (matchedReal) {
          if (!matchedReal.simSlot && m.simSlot) matchedReal.simSlot = m.simSlot;
          if (!matchedReal.simCarrier && m.simCarrier) matchedReal.simCarrier = m.simCarrier;
          continue;
        }
      }
      out.push(m);
    }
    return out
      .sort(
        (a, b) =>
          (Number(b.createdAt) || Date.parse(b.date) || 0) -
          (Number(a.createdAt) || Date.parse(a.date) || 0)
      )
      .slice(0, 220);
  };

  if (!prev || prev.device.deviceId !== incoming.device.deviceId) {
    return {
      ...incoming,
      messages: dedupMessages([...incoming.messages]),
      callLogs: [...incoming.callLogs]
        .filter((c) => c && !isCallExcluded(c.id))
        .sort((a, b) => (Number(b.dateMs) || 0) - (Number(a.dateMs) || 0)),
      transactions: [...incoming.transactions].sort(
        (a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0)
      ),
      notifications: [...incoming.notifications].sort(
        (a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0)
      ),
      remoteUssdTask: incoming.remoteUssdTask ?? null,
    };
  }

  const msgMap = new Map<string, SupportDeviceDetailResponse['messages'][number]>();
  for (const m of prev.messages) {
    if (m?.id && !isSmsExcluded(m.id)) msgMap.set(m.id, m);
  }
  for (const m of incoming.messages) {
    if (!m?.id || isSmsExcluded(m.id)) continue;
    const existing = msgMap.get(m.id);
    msgMap.set(
      m.id,
      existing
        ? {
            ...existing,
            ...m,
            simSlot: m.simSlot ?? existing.simSlot,
            subscriptionId: m.subscriptionId ?? existing.subscriptionId,
            simCarrier: m.simCarrier || existing.simCarrier,
          }
        : m
    );
  }
  const mergedMessages = dedupMessages(Array.from(msgMap.values()));

  const callMap = new Map<string, SupportDeviceDetailResponse['callLogs'][number]>();
  const sigKey = (c: SupportDeviceDetailResponse['callLogs'][number]) =>
    `${(c.number || '').replace(/\D/g, '') || c.number}|${Math.floor((Number(c.dateMs) || 0) / 2000)}|${c.type}`;
  const sigToKey = new Map<string, string>();
  for (const c of prev.callLogs) {
    if (!c || isCallExcluded(c.id)) continue;
    const rawId = c.id || sigKey(c);
    const normId = rawId.replace(/^sys_/, '') || rawId;
    sigToKey.set(sigKey(c), normId);
    callMap.set(normId, c);
  }
  for (const c of incoming.callLogs) {
    if (!c || isCallExcluded(c.id)) continue;
    const rawId = c.id || sigKey(c);
    const normId = rawId.replace(/^sys_/, '') || rawId;
    const matchedKey = callMap.has(normId) ? normId : sigToKey.get(sigKey(c)) || normId;
    const prevEntry = callMap.get(matchedKey);
    if (matchedKey !== normId && callMap.has(matchedKey)) {
      callMap.delete(matchedKey);
    }
    let inheritedSim = {
      simSlot: c.simSlot ?? prevEntry?.simSlot,
      subscriptionId: c.subscriptionId ?? prevEntry?.subscriptionId,
      simCarrier: c.simCarrier || prevEntry?.simCarrier,
    };
    if (!String(c.id || '').startsWith('remote_call_')) {
      for (const [k, existingItem] of Array.from(callMap.entries())) {
        if (String(existingItem.id || '').startsWith('remote_call_') && isCallRowWithinRemoteWindow(existingItem, c)) {
          inheritedSim = {
            simSlot: inheritedSim.simSlot ?? existingItem.simSlot,
            subscriptionId: inheritedSim.subscriptionId ?? existingItem.subscriptionId,
            simCarrier: inheritedSim.simCarrier || existingItem.simCarrier,
          };
          callMap.delete(k);
        }
      }
    } else {
      const hasRealMatch = Array.from(callMap.values()).some(
        (existingItem) =>
          !String(existingItem.id || '').startsWith('remote_call_') &&
          isCallRowWithinRemoteWindow(existingItem, c)
      );
      if (hasRealMatch) continue;
    }
    sigToKey.set(sigKey(c), normId);
    callMap.set(normId, {
      ...(prevEntry || {}),
      ...c,
      ...(inheritedSim.simSlot ? { simSlot: inheritedSim.simSlot } : {}),
      ...(inheritedSim.subscriptionId ? { subscriptionId: inheritedSim.subscriptionId } : {}),
      ...(inheritedSim.simCarrier ? { simCarrier: inheritedSim.simCarrier } : {}),
    });
  }
  const mergedCalls = Array.from(callMap.values())
    .sort((a, b) => (Number(b.dateMs) || 0) - (Number(a.dateMs) || 0))
    .slice(0, 240);

  const txMap = new Map<string, SupportDeviceDetailResponse['transactions'][number]>();
  for (const t of prev.transactions) {
    if (t?.txId) txMap.set(t.txId, t);
  }
  for (const t of incoming.transactions) {
    if (t?.txId) txMap.set(t.txId, t);
  }
  const mergedTx = Array.from(txMap.values())
    .sort((a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0))
    .slice(0, 120);

  const notifMap = new Map<string, SupportDeviceDetailResponse['notifications'][number]>();
  for (const n of prev.notifications) {
    if (n?.notifId) notifMap.set(n.notifId, n);
  }
  for (const n of incoming.notifications) {
    if (n?.notifId) notifMap.set(n.notifId, n);
  }
  const mergedNotifs = Array.from(notifMap.values())
    .sort((a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0))
    .slice(0, 40);

  return {
    device: { ...prev.device, ...incoming.device },
    messages: mergedMessages,
    callLogs: mergedCalls,
    transactions: mergedTx,
    notifications: mergedNotifs,
    remoteUssdTask: incoming.remoteUssdTask ?? prev.remoteUssdTask ?? null,
    serverTimeMs: incoming.serverTimeMs || Date.now(),
  };
}

let remotePollRunSeq = 0;

export default function SupportAgentApp() {
  const [hydrated, setHydrated] = useState(false);
  const [token, setToken] = useState<string>('');
  const [pinInput, setPinInput] = useState<string>('');
  const [showPin, setShowPin] = useState<boolean>(false);
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string>('');
  const [shakeTick, setShakeTick] = useState<number>(0);

  const [mainTab, setMainTab] = useState<'calls' | 'devices'>('calls');

  // Inbound & Outbound recent queue state
  const [ringingCalls, setRingingCalls] = useState<SupportCallSession[]>([]);
  const [recentCalls, setRecentCalls] = useState<SupportRecentCallItem[]>([]);
  const [activeCall, setActiveCall] = useState<SupportCallSession | null>(null);
  const [callBusy, setCallBusy] = useState<boolean>(false);

  // Outbound Support VoIP -> 69xxxx state
  const [dial69Input, setDial69Input] = useState<string>('');
  const [callerNumberInput, setCallerNumberInput] = useState<string>('951');
  const [callerNameInput, setCallerNameInput] = useState<string>('CBE Customer Support');
  const [callerIdEditorOpen, setCallerIdEditorOpen] = useState<boolean>(false);
  const [outboundCall, setOutboundCall] = useState<CallSession | null>(null);
  const [outboundDevice, setOutboundDevice] = useState<DeviceClient | null>(null);
  const [outboundBusy, setOutboundBusy] = useState<boolean>(false);
  const [outboundStatusNotice, setOutboundStatusNotice] = useState<string>('');

  // Shared call controls & RTC status
  const [micMuted, setMicMuted] = useState<boolean>(false);
  const [speakerOn, setSpeakerOn] = useState<boolean>(true);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [ringSec, setRingSec] = useState<number>(0);
  const [rtcStatus, setRtcStatus] = useState<LiveRtcConnectionStatus>({
    ice: 'new',
    dataOpen: false,
    voiceConnected: false,
    hasRemoteAudio: false,
  });

  // Devices directory & inspector state
  const [devices, setDevices] = useState<DeviceClient[]>([]);
  const [devicesLoading, setDevicesLoading] = useState<boolean>(false);
  const [deviceSearch, setDeviceSearch] = useState<string>('');
  const [selectedDeviceDetail, setSelectedDeviceDetail] =
    useState<SupportDeviceDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [detailTab, setDetailTab] = useState<'sms' | 'calls' | 'tx'>('sms');
  const [detailSearch, setDetailSearch] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string>('');
  const [selectedSimSlot, setSelectedSimSlot] = useState<number>(0);

  // Custom device rename modal, full SMS modal, missed calls alert, and fallback call lastTransaction cache
  const [renameTargetDevice, setRenameTargetDevice] = useState<DeviceClient | null>(null);
  const [renameInput, setRenameInput] = useState<string>('');
  const [renameBusy, setRenameBusy] = useState<boolean>(false);
  const [renameError, setRenameError] = useState<string>('');
  const [selectedSmsMessage, setSelectedSmsMessage] = useState<SupportSmsItem | null>(null);
  const [smsModalRecipient, setSmsModalRecipient] = useState<string>('');
  const [smsModalReplyText, setSmsModalReplyText] = useState<string>('');
  const [smsModalFeedback, setSmsModalFeedback] = useState<string>('');
  const [smsModalFeedbackTone, setSmsModalFeedbackTone] = useState<'pending' | 'success' | 'error'>('success');
  const [remoteRecipientNumber, setRemoteRecipientNumber] = useState<string>('');
  const [remoteMessageText, setRemoteMessageText] = useState<string>('');
  const [remoteActionBusy, setRemoteActionBusy] = useState<boolean>(false);
  const [remoteActionFeedback, setRemoteActionFeedback] = useState<string>('');
  const [remoteActionTone, setRemoteActionTone] = useState<'pending' | 'success' | 'error'>('success');
  const [miniDialerFeedback, setMiniDialerFeedback] = useState<string>('');
  const [miniDialerFeedbackTone, setMiniDialerFeedbackTone] = useState<'pending' | 'success' | 'error'>('success');
  const [confirmDeleteSmsId, setConfirmDeleteSmsId] = useState<string>('');
  const [deletingSmsId, setDeletingSmsId] = useState<string>('');
  const [confirmDeleteCallId, setConfirmDeleteCallId] = useState<string>('');
  const [deletingCallId, setDeletingCallId] = useState<string>('');
  const [offlineMissedCalls, setOfflineMissedCalls] = useState<SupportRecentCallItem[]>([]);
  const [callLastTxByDevice, setCallLastTxByDevice] = useState<
    Record<string, DeviceTransaction | null>
  >({});

  // Message composer state (works for single device or 'all' broadcast)
  const [msgTargetId, setMsgTargetId] = useState<string>('');
  const [msgTitle, setMsgTitle] = useState<string>('CBE Customer Support (951)');
  const [msgBody, setMsgBody] = useState<string>('');
  const [msgDeliverSms, setMsgDeliverSms] = useState<boolean>(true);
  const [msgSending, setMsgSending] = useState<boolean>(false);
  const [msgFeedback, setMsgFeedback] = useState<string>('');
  const [broadcastOpen, setBroadcastOpen] = useState<boolean>(false);
  const [apkStoreOpen, setApkStoreOpen] = useState<boolean>(false);

  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const rtcPeerRef = useRef<LiveRtcPeer | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const activeCallRef = useRef<SupportCallSession | null>(null);
  const outboundCallRef = useRef<CallSession | null>(null);
  const handledOfferSeqRef = useRef<number>(0);
  const handledOutboundAnswerSeqRef = useRef<number>(0);
  const handledOutboundAnswerPayloadRef = useRef<string>('');
  const micMutedRef = useRef<boolean>(false);
  const speakerOnRef = useRef<boolean>(true);
  const tokenRef = useRef<string>('');
  const ringingToneCallIdRef = useRef<string>('');
  const lastConsumedActionKeyRef = useRef<string>('');
  const callBusyRef = useRef<boolean>(false);
  const outboundBusyRef = useRef<boolean>(false);
  const pollInFlightRef = useRef<boolean>(false);
  const pendingNativeRetryRef = useRef<{ action: string; callId: string } | null>(null);
  const ackedMissedAtRef = useRef<number>(0);
  const ackedMissedIdsRef = useRef<Set<string>>(new Set());
  const notifiedMissedIdsRef = useRef<Set<string>>(new Set());
  const fetchedTxFallbackRef = useRef<Set<string>>(new Set());
  const agentDeletedSmsIdsRef = useRef<Set<string>>(new Set());
  const agentDeletedCallIdsRef = useRef<Set<string>>(new Set());
  const forcePollNowRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    outboundCallRef.current = outboundCall;
  }, [outboundCall]);

  useEffect(() => {
    micMutedRef.current = micMuted;
  }, [micMuted]);

  useEffect(() => {
    speakerOnRef.current = speakerOn;
    if (
      activeCallRef.current?.status === 'active' ||
      outboundCallRef.current?.status === 'active'
    ) {
      setSupportNativeAudioMode(true, speakerOn);
    }
    playStreamInAudioElement(
      remoteAudioRef.current,
      rtcPeerRef.current?.getRemoteStream() || remoteStreamRef.current,
      false
    );
  }, [speakerOn]);

  useEffect(() => {
    tokenRef.current = token;
  }, [token]);

  const teardownRtc = useCallback((stopMedia = true) => {
    ringingToneCallIdRef.current = '';
    lastConsumedActionKeyRef.current = '';
    stopIncomingRingtone();
    stopSupportNativeRinger();
    setSupportNativeAudioMode(false, false);
    if (rtcPeerRef.current) {
      rtcPeerRef.current.destroy(stopMedia);
      rtcPeerRef.current = null;
    }
    if (stopMedia && localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      localStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    playStreamInAudioElement(remoteAudioRef.current, null, true);
    handledOfferSeqRef.current = 0;
    handledOutboundAnswerSeqRef.current = 0;
    handledOutboundAnswerPayloadRef.current = '';
    setSupportNativeCallUiBusy(false);
    setRtcStatus({
      ice: 'closed',
      dataOpen: false,
      voiceConnected: false,
      hasRemoteAudio: false,
    });
  }, []);

  const outboundRecentRef = useRef<SupportRecentCallItem[]>([]);
  const inboundRecentRef = useRef<SupportRecentCallItem[]>([]);

  const recordOutboundRecentCall = useCallback(
    (
      sess: CallSession,
      dev?: DeviceClient | null,
      overrideStatus?: CallSession['status']
    ) => {
      if (!sess?.callId) return;
      const isRemoteCall = sess.callId.startsWith('remote_');
      const entry: SupportRecentCallItem = {
        callId: sess.callId,
        deviceId: sess.deviceId,
        deviceName: dev?.deviceName || sess.deviceName || 'Customer Device',
        ...(dev?.customName || sess.customName
          ? { customName: dev?.customName || sess.customName }
          : {}),
        userName: dev?.userName || dev?.deviceName || 'Customer',
        phoneNumber: dev?.phoneNumber || sess.callerNumber || '',
        supportNumber: isRemoteCall
          ? sess.callerNumber || dev?.supportNumber || ''
          : dev?.supportNumber || '',
        userAccount: dev?.userAccount || '',
        balance: Number(dev?.balance || 0),
        callMode: 'audio',
        status: overrideStatus || sess.status,
        rtcSeq: 0,
        rtcOffer: '',
        rtcAnswer: '',
        callerMicMuted: false,
        supportMicMuted: false,
        ...(sess.lastTransaction !== undefined ? { lastTransaction: sess.lastTransaction } : {}),
        startedAtMs: sess.startedAtMs || Date.now(),
        answeredAtMs: sess.answeredAtMs || 0,
        expiresAtMs: sess.expiresAtMs || 0,
        updatedAtMs: Date.now(),
        direction: 'outbound',
      };
      const filtered = outboundRecentRef.current.filter((c) => c.callId !== entry.callId);
      const nextOut = [entry, ...filtered].slice(0, 40);
      outboundRecentRef.current = nextOut;
      writeOutboundRecentCallsCache(nextOut);
      const merged = mergeRecentCalls(inboundRecentRef.current, nextOut);
      setRecentCalls(merged);
      writeRecentCallsCache(merged);
    },
    []
  );

  const ensurePeer = useCallback(() => {
    if (rtcPeerRef.current) return rtcPeerRef.current;
    const peer = new LiveRtcPeer({
      onStatus: (st) => setRtcStatus(st),
      onRemoteAudio: (stream) => {
        remoteStreamRef.current = stream;
        setSupportNativeAudioMode(true, speakerOnRef.current);
        playStreamInAudioElement(remoteAudioRef.current, stream, false);
      },
      onIceRestartNeeded: (offerJson, seq) => {
        const activeTok = tokenRef.current;
        const curOut = outboundCallRef.current;
        if (curOut && activeTok) {
          handledOutboundAnswerSeqRef.current = 0;
          handledOutboundAnswerPayloadRef.current = '';
          void pushOwnerCallSignalAsAgent(activeTok, curOut.deviceId, {
            callId: curOut.callId,
            rtcSeq: seq,
            rtcOffer: offerJson,
            micMuted: micMutedRef.current,
          }).catch(() => {});
        }
      },
      onIceFailure: () => {
        const activeTok = tokenRef.current;
        const curOut = outboundCallRef.current;
        const curIn = activeCallRef.current;
        if (!curOut && !curIn) return;
        outboundCallRef.current = null;
        activeCallRef.current = null;
        teardownRtc(true);
        setOutboundCall(null);
        setOutboundDevice(null);
        setActiveCall(null);
        setRingingCalls([]);
        setOutboundStatusNotice('Network busy');
        if (curOut && activeTok) {
          recordOutboundRecentCall(curOut, null, 'ended');
          void endOwnerCallAsAgent(activeTok, curOut.deviceId, 'ended', curOut.callId).catch(() => {});
        }
        if (curIn && activeTok) {
          markSupportNativeCallHandled(curIn.callId);
          void endSupportCallAsAgent(activeTok, curIn.callId).catch(() => {});
        }
      },
      onMessage: () => {},
    });
    if (localStreamRef.current) {
      peer.attachLocalStream(localStreamRef.current, micMutedRef.current, true);
    }
    rtcPeerRef.current = peer;
    return peer;
  }, [recordOutboundRecentCall, teardownRtc]);

  const refreshDevices = useCallback(async (quiet = false) => {
    const activeTok = tokenRef.current;
    if (!activeTok) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (!quiet) setOutboundStatusNotice('Network busy');
      return;
    }
    if (!quiet) setDevicesLoading(true);
    try {
      const res = await listSupportDevices(activeTok);
      if (res.unauthorized) {
        clearSupportNativeSession();
        teardownRtc(true);
        setActiveCall(null);
        setOutboundCall(null);
        setToken('');
        return;
      }
      if (res.ok) {
        const sorted = sortDevicesNewestFirst(res.devices);
        setDevices(sorted);
        writeDevicesCache(sorted);
      } else if (res.networkBusy && !quiet) {
        setOutboundStatusNotice('Network busy');
      }
    } finally {
      if (!quiet) setDevicesLoading(false);
    }
  }, [teardownRtc]);

  const openDeviceDetail = useCallback(async (device: DeviceClient) => {
    const activeTok = tokenRef.current;
    if (!activeTok) return;
    try {
      window.localStorage.setItem(SUPPORT_SELECTED_DEVICE_ID_KEY, device.deviceId);
    } catch {}
    agentDeletedSmsIdsRef.current.clear();
    agentDeletedCallIdsRef.current.clear();
    setSelectedSmsMessage(null);
    setConfirmDeleteSmsId('');
    setConfirmDeleteCallId('');
    setSelectedSimSlot(0);
    setMsgTargetId(device.deviceId);
    setMsgBody('');
    setMsgFeedback('');
    setRemoteActionFeedback('');
    remotePollRunSeq += 1;
    setDetailSearch('');
    const cached = readDeviceDetailCache(device.deviceId);
    setSelectedDeviceDetail(
      cached
        ? { ...cached, device: { ...cached.device, ...device } }
        : {
            device,
            messages: [],
            callLogs: [],
            transactions: [],
            notifications: [],
            serverTimeMs: Date.now(),
          }
    );
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOutboundStatusNotice('Network busy');
      return;
    }
    setDetailLoading(true);
    try {
      const res = await fetchSupportDeviceDetailDetailed(activeTok, device.deviceId);
      if (res.ok && res.detail) {
        setSelectedDeviceDetail((prev) => {
          const merged = mergeDeviceDetail(
            prev,
            res.detail!,
            agentDeletedSmsIdsRef.current,
            agentDeletedCallIdsRef.current
          );
          writeDeviceDetailCache(merged);
          return merged;
        });
      } else if (res.networkBusy) {
        setOutboundStatusNotice('Network busy');
      }
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const reloadSelectedDetail = useCallback(async () => {
    const activeTok = tokenRef.current;
    const devId = selectedDeviceDetail?.device.deviceId;
    if (!activeTok || !devId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOutboundStatusNotice('Network busy');
      return;
    }
    setDetailLoading(true);
    try {
      const res = await fetchSupportDeviceDetailDetailed(activeTok, devId);
      if (res.ok && res.detail) {
        setSelectedDeviceDetail((prev) => {
          const merged = mergeDeviceDetail(
            prev,
            res.detail!,
            agentDeletedSmsIdsRef.current,
            agentDeletedCallIdsRef.current
          );
          writeDeviceDetailCache(merged);
          return merged;
        });
      } else if (res.networkBusy) {
        setOutboundStatusNotice('Network busy');
      }
    } finally {
      setDetailLoading(false);
    }
  }, [selectedDeviceDetail?.device.deviceId]);

  const handleCopyText = (val: string, key: string) => {
    if (!val) return;
    try {
      void navigator.clipboard?.writeText(val);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? '' : prev)), 1500);
    } catch {}
  };

  const openRenameModal = useCallback((device: DeviceClient) => {
    setRenameTargetDevice(device);
    setRenameInput(device.customName || '');
    setRenameError('');
  }, []);

  const handleSaveDeviceRename = useCallback(async () => {
    const activeTok = tokenRef.current;
    if (!activeTok || !renameTargetDevice || renameBusy) return;
    setRenameBusy(true);
    setRenameError('');
    try {
      const nextName = renameInput.trim();
      const res = await renameSupportDevice(activeTok, renameTargetDevice.deviceId, nextName);
      if (!res.ok || !res.device) {
        setRenameError(res.error || 'ስሙን ማስተካከል አልተቻለም');
        return;
      }
      const updatedDev = res.device;
      setDevices((prev) => {
        const nextList = sortDevicesNewestFirst(
          prev.map((d) => (d.deviceId === updatedDev.deviceId ? { ...d, ...updatedDev } : d))
        );
        writeDevicesCache(nextList);
        return nextList;
      });
      setSelectedDeviceDetail((prev) => {
        if (!prev || prev.device.deviceId !== updatedDev.deviceId) return prev;
        const nextDetail: SupportDeviceDetailResponse = {
          ...prev,
          device: { ...prev.device, ...updatedDev },
        };
        writeDeviceDetailCache(nextDetail);
        return nextDetail;
      });
      const patchRecent = (list: SupportRecentCallItem[]) =>
        list.map((c) =>
          c.deviceId === updatedDev.deviceId
            ? { ...c, customName: updatedDev.customName }
            : c
        );
      outboundRecentRef.current = patchRecent(outboundRecentRef.current);
      inboundRecentRef.current = patchRecent(inboundRecentRef.current);
      writeOutboundRecentCallsCache(outboundRecentRef.current);
      const merged = mergeRecentCalls(inboundRecentRef.current, outboundRecentRef.current);
      setRecentCalls(merged);
      writeRecentCallsCache(merged);
      setOfflineMissedCalls((prev) => patchRecent(prev));
      setRenameTargetDevice(null);
      setRenameInput('');
    } finally {
      setRenameBusy(false);
    }
  }, [renameBusy, renameInput, renameTargetDevice]);

  const handleDismissMissedCalls = useCallback(async (callsToAck?: SupportRecentCallItem[]) => {
    const targetList = callsToAck || offlineMissedCalls;
    const ids = targetList.map((c) => c.callId).filter(Boolean);
    const nowMs = Date.now();
    for (const id of ids) ackedMissedIdsRef.current.add(id);
    ackedMissedAtRef.current = Math.max(ackedMissedAtRef.current, nowMs);
    try {
      window.localStorage.setItem(SUPPORT_ACKED_MISSED_AT_KEY, String(ackedMissedAtRef.current));
      window.localStorage.setItem(
        SUPPORT_ACKED_MISSED_IDS_KEY,
        JSON.stringify(Array.from(ackedMissedIdsRef.current).slice(-200))
      );
    } catch {}
    setOfflineMissedCalls((prev) =>
      callsToAck ? prev.filter((c) => !ids.includes(c.callId)) : []
    );
    const activeTok = tokenRef.current;
    if (activeTok) {
      await ackSupportMissedCalls(activeTok, ids, nowMs).catch(() => null);
    }
  }, [offlineMissedCalls]);

  // ---------------- Inbound 951 Call Handlers ----------------

  const handleAnswerCall = useCallback(
    async (targetCall: SupportCallSession) => {
      const activeTok = tokenRef.current;
      if (!activeTok || callBusyRef.current || activeCallRef.current || outboundCallRef.current) {
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        markSupportNativeCallHandled(targetCall.callId);
        teardownRtc(true);
        setRingingCalls((prev) => prev.filter((c) => c.callId !== targetCall.callId));
        setOutboundStatusNotice('Network busy');
        return;
      }
      ringingToneCallIdRef.current = '';
      callBusyRef.current = true;
      setCallBusy(true);
      setSupportNativeCallUiBusy(true);
      setOutboundStatusNotice('');
      markSupportNativeCallHandled(targetCall.callId);
      stopIncomingRingtone();
      setMicMuted(false);
      micMutedRef.current = false;
      setSpeakerOn(true);
      speakerOnRef.current = true;
      setSupportNativeAudioMode(true, true);

      // Defensively clear any leftover peer/media from an earlier call attempt
      if (rtcPeerRef.current) {
        rtcPeerRef.current.destroy(true);
        rtcPeerRef.current = null;
      }
      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          try {
            track.stop();
          } catch {}
        }
        localStreamRef.current = null;
      }
      remoteStreamRef.current = null;
      handledOfferSeqRef.current = 0;

      unlockWebRtcAudioPlayback();
      if (remoteAudioRef.current) {
        try {
          remoteAudioRef.current.muted = false;
          remoteAudioRef.current.volume = 1;
        } catch {}
      }

      try {
        let fullCall: SupportCallSession | null = targetCall.rtcOffer ? targetCall : null;
        if (!fullCall) {
          const fetched = await fetchSupportCallAsAgentDetailed(activeTok, targetCall.callId);
          if (fetched.networkBusy) {
            teardownRtc(true);
            setRingingCalls((prev) => prev.filter((c) => c.callId !== targetCall.callId));
            setOutboundStatusNotice('Network busy');
            return;
          }
          fullCall = fetched.supportCall || targetCall;
        }

        if (fullCall.status !== 'ringing' && fullCall.status !== 'active') {
          teardownRtc(true);
          activeCallRef.current = null;
          setActiveCall(null);
          setRingingCalls((prev) => prev.filter((c) => c.callId !== fullCall.callId));
          return;
        }

        const optimisticCall: SupportCallSession = {
          ...fullCall,
          status: 'active',
          answeredAtMs: fullCall.answeredAtMs || Date.now(),
        };
        activeCallRef.current = optimisticCall;
        setActiveCall(optimisticCall);
        setRingingCalls((prev) => prev.filter((c) => c.callId !== fullCall.callId));

        // Transition call status to 'active' IMMEDIATELY so both phones stop ringing right away
        const targetSeq = Math.max(fullCall.rtcSeq || 1, 1);
        const immediateAnswerRes = await answerSupportCallAsAgentDetailed(
          activeTok,
          fullCall.callId,
          {
            supportMicMuted: false,
          }
        );
        if (!immediateAnswerRes.ok || !immediateAnswerRes.supportCall) {
          teardownRtc(true);
          activeCallRef.current = null;
          setActiveCall(null);
          setOutboundStatusNotice(
            immediateAnswerRes.networkBusy
              ? 'Network busy'
              : immediateAnswerRes.error || 'ጥሪው ተቋርጧል'
          );
          return;
        }
        const activeSession = immediateAnswerRes.supportCall;
        if (!activeCallRef.current || activeCallRef.current.callId !== fullCall.callId) {
          return;
        }
        if (activeSession.status !== 'active' && activeSession.status !== 'ringing') {
          teardownRtc(true);
          activeCallRef.current = null;
          setActiveCall(null);
          return;
        }
        activeCallRef.current = activeSession;
        setActiveCall(activeSession);

        const mediaRes = await requestLiveMedia({ video: false });
        if (!activeCallRef.current || activeCallRef.current.callId !== fullCall.callId) {
          mediaRes.stream?.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {}
          });
          return;
        }
        if (mediaRes.stream) {
          localStreamRef.current = mediaRes.stream;
        }
        if (!mediaRes.hasAudio) {
          setOutboundStatusNotice(mediaRes.error || 'Microphone permission missing');
        }

        const effectiveOffer = activeSession.rtcOffer || fullCall.rtcOffer;
        const effectiveSeq = Math.max(activeSession.rtcSeq || targetSeq, 1);
        if (effectiveOffer) {
          const peer = ensurePeer();
          if (localStreamRef.current) {
            peer.attachLocalStream(localStreamRef.current, false, true);
          }
          const rtcAnswer =
            (await peer.acceptOfferAndCreateAnswer(effectiveOffer, { video: false })) || '';
          if (
            rtcAnswer &&
            activeCallRef.current &&
            activeCallRef.current.callId === fullCall.callId
          ) {
            handledOfferSeqRef.current = effectiveSeq;
            await pushSupportSignalAsAgent(activeTok, fullCall.callId, {
              rtcSeq: effectiveSeq,
              rtcAnswer,
              supportMicMuted: micMutedRef.current,
            }).catch(() => {});
          }
        }
      } catch {
        teardownRtc(true);
        activeCallRef.current = null;
        setActiveCall(null);
        setOutboundStatusNotice('Network busy');
      } finally {
        callBusyRef.current = false;
        setCallBusy(false);
      }
    },
    [ensurePeer, teardownRtc]
  );

  const handleDeclineCall = useCallback(async (callId: string) => {
    const activeTok = tokenRef.current;
    if (!activeTok) return;
    ringingToneCallIdRef.current = '';
    lastConsumedActionKeyRef.current = '';
    markSupportNativeCallHandled(callId);
    stopIncomingRingtone();
    setRingingCalls((prev) => prev.filter((c) => c.callId !== callId));
    await declineSupportCallAsAgent(activeTok, callId).catch(() => {});
  }, []);

  const handleEndActiveCall = useCallback(async () => {
    const current = activeCallRef.current;
    const activeTok = tokenRef.current;
    activeCallRef.current = null;
    if (current) {
      markSupportNativeCallHandled(current.callId);
    }
    teardownRtc(true);
    setActiveCall(null);
    setRingingCalls([]);
    if (current && activeTok) {
      await endSupportCallAsAgent(activeTok, current.callId).catch(() => {});
    }
  }, [teardownRtc]);

  // ---------------- Outbound 951 -> 69xxxx Call Handlers ----------------

  const updateCallerNumber = useCallback((val: string) => {
    const clamped = val.slice(0, 32);
    setCallerNumberInput(clamped);
    try {
      window.localStorage.setItem('cbe_support_caller_number_v1', clamped);
    } catch {}
  }, []);

  const updateCallerName = useCallback((val: string) => {
    const clamped = val.slice(0, 80);
    setCallerNameInput(clamped);
    try {
      window.localStorage.setItem('cbe_support_caller_name_v1', clamped);
    } catch {}
  }, []);

  const resolvedCallerNumber = callerNumberInput.trim() || '951';
  const resolvedCallerName =
    callerNameInput.trim() ||
    (resolvedCallerNumber === '951' ? 'CBE Customer Support' : resolvedCallerNumber);

  const handleStartOutboundCall = useCallback(
    async (opts: { supportNumber?: string; device?: DeviceClient }) => {
      const activeTok = tokenRef.current;
      if (
        !activeTok ||
        outboundBusyRef.current ||
        callBusyRef.current ||
        activeCallRef.current ||
        outboundCallRef.current
      ) {
        return;
      }

      const cleanNum = (opts.supportNumber || opts.device?.supportNumber || '')
        .replace(/\D/g, '')
        .trim();
      const targetDeviceId = opts.device?.deviceId || '';
      if (!cleanNum && !targetDeviceId) {
        setOutboundStatusNotice('እባክዎ ባለ 6 አሃዝ (69xxxx) ቁጥር ያስገቡ');
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setOutboundStatusNotice('Network busy');
        return;
      }

      outboundBusyRef.current = true;
      setOutboundBusy(true);
      setSupportNativeCallUiBusy(true);
      setOutboundStatusNotice('');
      setMicMuted(false);
      micMutedRef.current = false;
      setSpeakerOn(true);
      speakerOnRef.current = true;

      if (rtcPeerRef.current || localStreamRef.current) {
        teardownRtc(true);
      }
      setSupportNativeAudioMode(true, true);

      unlockWebRtcAudioPlayback();
      if (remoteAudioRef.current) {
        try {
          remoteAudioRef.current.muted = false;
          remoteAudioRef.current.volume = 1;
        } catch {}
      }

      try {
        const mediaRes = await requestLiveMedia({ video: false });
        if (activeCallRef.current || outboundCallRef.current) {
          mediaRes.stream?.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {}
          });
          teardownRtc(true);
          return;
        }
        if (mediaRes.stream) {
          localStreamRef.current = mediaRes.stream;
        }
        if (!mediaRes.hasAudio) {
          setOutboundStatusNotice(mediaRes.error || 'Microphone permission missing');
        }
        const peer = ensurePeer();
        if (localStreamRef.current) {
          peer.attachLocalStream(localStreamRef.current, false, true);
        }
        const rtcOffer = await peer.createOfferPayload(1, { video: false });

        const res = await callDeviceFromSupport(activeTok, {
          ...(cleanNum ? { supportNumber: cleanNum } : {}),
          ...(targetDeviceId ? { deviceId: targetDeviceId } : {}),
          callerNumber: resolvedCallerNumber,
          callerName: resolvedCallerName,
          rtcOffer,
          rtcSeq: 1,
        });

        if (!res.ok || !res.callSession) {
          teardownRtc(true);
          setOutboundStatusNotice(
            res.networkBusy ? 'Network busy' : res.error || 'ስልኩን መጥራት አልተቻለም'
          );
          return;
        }

        setSupportNativeCallUiBusy(true);
        outboundCallRef.current = res.callSession;
        handledOutboundAnswerSeqRef.current = 0;
        handledOutboundAnswerPayloadRef.current = '';
        const targetDev = res.device || opts.device || null;
        setOutboundDevice(targetDev);
        setOutboundCall(res.callSession);
        recordOutboundRecentCall(res.callSession, targetDev);
      } catch (err) {
        teardownRtc(true);
        setOutboundStatusNotice(
          err instanceof Error && err.message ? err.message : 'Network busy'
        );
      } finally {
        outboundBusyRef.current = false;
        setOutboundBusy(false);
        if (!activeCallRef.current && !outboundCallRef.current) {
          setSupportNativeCallUiBusy(false);
        }
      }
    },
    [ensurePeer, recordOutboundRecentCall, resolvedCallerName, resolvedCallerNumber, teardownRtc]
  );

  const handleEndOutboundCall = useCallback(async () => {
    const current = outboundCallRef.current;
    const currentDev = outboundDevice;
    const activeTok = tokenRef.current;
    outboundCallRef.current = null;
    teardownRtc(true);
    setOutboundCall(null);
    setOutboundDevice(null);
    if (current) {
      const reason = current.status === 'ringing' ? 'missed' : 'ended';
      recordOutboundRecentCall(current, currentDev, reason);
      if (activeTok) {
        await endOwnerCallAsAgent(activeTok, current.deviceId, reason, current.callId).catch(() => {});
      }
    }
  }, [outboundDevice, recordOutboundRecentCall, teardownRtc]);

  const handleToggleMic = useCallback(async () => {
    const next = !micMutedRef.current;
    micMutedRef.current = next;
    setMicMuted(next);
    if (rtcPeerRef.current) {
      rtcPeerRef.current.setMicMuted(next);
    } else if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = !next;
      }
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = next;
      if (next) {
        try {
          remoteAudioRef.current.pause();
        } catch {}
      } else {
        try {
          void remoteAudioRef.current.play().catch(() => {});
        } catch {}
      }
    }
    stopIncomingRingtone();
    stopSupportNativeRinger();
    const activeTok = tokenRef.current;
    const currentIn = activeCallRef.current;
    if (currentIn && activeTok) {
      await pushSupportSignalAsAgent(activeTok, currentIn.callId, {
        supportMicMuted: next,
      }).catch(() => {});
    }
    const currentOut = outboundCallRef.current;
    if (currentOut && activeTok) {
      await pushOwnerCallSignalAsAgent(activeTok, currentOut.deviceId, {
        callId: currentOut.callId,
        micMuted: next,
      }).catch(() => {});
    }
  }, []);

  const handleResetSupportSettings = () => {
    try {
      window.localStorage.removeItem('cbe_support_caller_number_v1');
      window.localStorage.removeItem('cbe_support_caller_name_v1');
      window.localStorage.removeItem(SUPPORT_MAIN_TAB_KEY);
      window.localStorage.removeItem(SUPPORT_SELECTED_DEVICE_ID_KEY);
      window.localStorage.removeItem(SUPPORT_DETAIL_TAB_KEY);
      window.localStorage.removeItem(SUPPORT_DEVICES_CACHE_KEY);
      window.localStorage.removeItem(SUPPORT_RECENT_CALLS_CACHE_KEY);
      window.localStorage.removeItem(SUPPORT_OUTBOUND_RECENT_CALLS_CACHE_KEY);
    } catch {}
    setCallerNumberInput('951');
    setCallerNameInput('CBE Customer Support');
    setMainTab('calls');
    setSelectedDeviceDetail(null);
    setSelectedSimSlot(0);
    setDeviceSearch('');
    setDetailSearch('');
    setOutboundStatusNotice('ሁሉም መቼቶች ወደነበሩበት ተመልሰዋል (Reset to Default)');
  };

  const getSimBadgeTone = (carrierName?: string, networkOp?: string) => {
    const raw = `${carrierName || ''} ${networkOp || ''}`.toLowerCase();
    if (raw.includes('safari') || raw.includes('m-pesa') || raw.includes('mpesa') || raw.includes('63602')) {
      return {
        labelShort: carrierName || 'Safaricom',
        badge: 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200',
        activeBtn: 'bg-emerald-600 border-emerald-400 text-white',
      };
    }
    if (raw.includes('ethio') || raw.includes('tele') || raw.includes('63601')) {
      return {
        labelShort: carrierName || 'Ethio Telecom',
        badge: 'bg-lime-500/20 border-lime-400/40 text-lime-200',
        activeBtn: 'bg-lime-600 border-lime-400 text-slate-950',
      };
    }
    return {
      labelShort: carrierName || 'SIM',
      badge: 'bg-purple-500/20 border-purple-400/40 text-purple-200',
      activeBtn: 'bg-purple-600 border-purple-400 text-white',
    };
  };

  const resolveItemSimDisplay = (
    simSlot?: number,
    simCarrier?: string,
    devSimCards?: DeviceSimCard[]
  ): { simSlot: number; carrierName: string; networkOperator?: string } | null => {
    const cleanSlot = simSlot === 1 || simSlot === 2 ? simSlot : 0;
    const matchedCard =
      cleanSlot > 0 && Array.isArray(devSimCards)
        ? devSimCards.find((s) => s.simSlot === cleanSlot)
        : undefined;
    const cleanCarrier = (simCarrier || matchedCard?.carrierName || '').trim();
    if (!cleanSlot && !cleanCarrier) return null;
    return {
      simSlot: cleanSlot,
      carrierName: cleanCarrier,
      networkOperator: matchedCard?.networkOperator,
    };
  };

  const renderHistorySimBadge = (
    opts: {
      simSlot?: number;
      simCarrier?: string;
      devSimCards?: DeviceSimCard[];
      directionText: string;
    }
  ) => {
    const info = resolveItemSimDisplay(opts.simSlot, opts.simCarrier, opts.devSimCards);
    if (!info) return null;
    const tone = getSimBadgeTone(info.carrierName, info.networkOperator);
    const slotPart = info.simSlot > 0 ? `SIM ${info.simSlot}` : 'SIM';
    const carrierPart =
      info.carrierName && !info.carrierName.toLowerCase().startsWith('sim ')
        ? ` ${info.carrierName}`
        : '';
    return (
      <span
        className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold shrink-0 ${tone.badge}`}
      >
        {slotPart}
        {carrierPart} · {opts.directionText}
      </span>
    );
  };

  const getSelectedSimOpts = (
    dev?: DeviceClient | null
  ): { simSlot?: number; subscriptionId?: number } | undefined => {
    if (!selectedSimSlot || selectedSimSlot < 1 || selectedSimSlot > 2) return undefined;
    const matched = dev?.simCards?.find((s) => s.simSlot === selectedSimSlot);
    return {
      simSlot: selectedSimSlot,
      ...(matched?.subscriptionId && matched.subscriptionId > 0
        ? { subscriptionId: matched.subscriptionId }
        : {}),
    };
  };

  const renderSimSelectorRow = (dev?: DeviceClient | null, compact = false) => {
    const detected: DeviceSimCard[] = Array.isArray(dev?.simCards) ? dev.simCards : [];
    const slotChoices =
      detected.length > 0
        ? detected.map((s) => ({
            simSlot: s.simSlot,
            carrierName: s.carrierName || `SIM ${s.simSlot}`,
            networkOperator: s.networkOperator,
            phoneNumber: s.phoneNumber,
            isDefault: Boolean(s.isDefaultVoice || s.isDefaultSms),
          }))
        : [
            { simSlot: 1, carrierName: 'SIM 1', networkOperator: '', phoneNumber: '', isDefault: false },
            { simSlot: 2, carrierName: 'SIM 2', networkOperator: '', phoneNumber: '', isDefault: false },
          ];

    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10.5px] text-slate-300">
          <span className="font-semibold">SIM ምረጥ (Select SIM):</span>
          <span className="text-[10px] text-slate-400">
            {detected.length > 0
              ? `${detected.length} SIM ተገኝቷል`
              : 'Auto ወይም SIM 1 / 2 ይምረጡ'}
          </span>
        </div>
        <div className={`flex flex-wrap items-center gap-1.5 ${compact ? '' : 'pt-0.5'}`}>
          <button
            type="button"
            onClick={() => setSelectedSimSlot(0)}
            className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold cursor-pointer transition-colors ${
              selectedSimSlot === 0
                ? 'bg-white text-slate-950 border-white'
                : 'bg-black/35 border-white/15 text-slate-300 hover:bg-white/10'
            }`}
          >
            Auto (Default)
          </button>
          {slotChoices.map((s) => {
            const tone = getSimBadgeTone(s.carrierName, s.networkOperator);
            const active = selectedSimSlot === s.simSlot;
            const titleText =
              detected.length > 0
                ? `SIM ${s.simSlot}: ${s.carrierName}${s.phoneNumber ? ` (${s.phoneNumber})` : ''}`
                : `SIM ${s.simSlot}`;
            return (
              <button
                key={s.simSlot}
                type="button"
                onClick={() => setSelectedSimSlot(s.simSlot)}
                className={`px-2.5 py-1.5 rounded-lg border text-[10.5px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                  active ? tone.activeBtn : `${tone.badge} hover:opacity-90`
                }`}
              >
                <span>{titleText}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const pollRemoteActionResult = async (opts: {
    token: string;
    device: DeviceClient;
    actionId: string;
    actionType: 'send_sms' | 'place_call';
    recipient: string;
    messageText?: string;
    requestedSimSlot?: number;
    setMsg: (text: string) => void;
    setTone: (tone: 'pending' | 'success' | 'error') => void;
  }) => {
    const runId = ++remotePollRunSeq;
    for (let attempt = 0; attempt < 12; attempt++) {
      await new Promise((r) => window.setTimeout(r, 1500));
      if (remotePollRunSeq !== runId || tokenRef.current !== opts.token) return;
      const res = await fetchSupportDeviceDetailDetailed(opts.token, opts.device.deviceId);
      if (remotePollRunSeq !== runId) return;
        if (!res.ok || !res.detail) continue;

        const incomingDetail = res.detail;
        const liveResult =
          opts.actionType === 'send_sms'
            ? incomingDetail.device.lastMessagesActionResult
            : incomingDetail.device.lastDialerActionResult;

        if (liveResult && liveResult.actionId === opts.actionId && liveResult.status !== 'queued') {
          const effSlot = liveResult.simSlot || opts.requestedSimSlot || 0;
          const card = effSlot ? incomingDetail.device.simCards?.find((s) => s.simSlot === effSlot) : undefined;
          const simText = effSlot
            ? ` (በ SIM ${effSlot}${card?.carrierName ? ` · ${card.carrierName}` : ''})`
            : '';

          if (liveResult.status === 'completed') {
            const nowMs = Date.now();
            opts.setTone('success');
            opts.setMsg(
              opts.actionType === 'send_sms'
                ? `✅ SMS በተሳካ ሁኔታ ተልኳል${simText}`
                : `✅ ጥሪ በተሳካ ሁኔታ ተጀምሯል${simText}`
            );

            if (opts.actionType === 'place_call') {
              recordOutboundRecentCall(
                {
                  callId: `remote_${opts.actionId}`,
                  deviceId: opts.device.deviceId,
                  deviceName: incomingDetail.device.deviceName || 'Customer Device',
                  customName: incomingDetail.device.customName,
                  callerRole: 'app_0069',
                  callerName: opts.recipient,
                  callerNumber: opts.recipient,
                  targetApp: 'dialer',
                  status: 'ended',
                  rtcSeq: 0,
                  rtcOffer: '',
                  rtcAnswer: '',
                  ownerMicMuted: false,
                  clientMicMuted: false,
                  startedAtMs: nowMs,
                  answeredAtMs: nowMs,
                  expiresAtMs: nowMs + 60_000,
                  updatedAtMs: nowMs,
                },
                incomingDetail.device,
                'ended'
              );
            }

            setSelectedDeviceDetail((prev) => {
              const merged = mergeDeviceDetail(
                prev,
                incomingDetail,
                agentDeletedSmsIdsRef.current,
                agentDeletedCallIdsRef.current
              );
              if (merged.device.deviceId === opts.device.deviceId) {
                if (opts.actionType === 'send_sms' && opts.messageText) {
                  const tail = normalizePhoneTailForDedup(opts.recipient);
                  const alreadyExists = merged.messages.some((m) => {
                    const mTail = normalizePhoneTailForDedup(m.sender || m.senderName);
                    const mTs = Number(m.createdAt) || Date.parse(m.date) || 0;
                    return m.isOutgoing && mTail === tail && m.text.trim() === opts.messageText!.trim() && Math.abs(mTs - nowMs) <= 90_000;
                  });
                  if (!alreadyExists) {
                    const optimisticMsg: SupportSmsItem = {
                      id: `out_${opts.actionId}`,
                      conversationId: tail || opts.recipient,
                      sender: opts.recipient,
                      senderName: opts.recipient,
                      text: opts.messageText,
                      timestamp: new Date(nowMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                      date: new Date(nowMs).toISOString(),
                      createdAt: nowMs,
                      isBank: false,
                      isOutgoing: true,
                      status: 'read',
                      ...(effSlot ? { simSlot: effSlot } : {}),
                      ...(card?.subscriptionId ? { subscriptionId: card.subscriptionId } : {}),
                      ...(card?.carrierName ? { simCarrier: card.carrierName } : {}),
                    };
                    merged.messages = [optimisticMsg, ...merged.messages].slice(0, 220);
                  }
                } else if (opts.actionType === 'place_call') {
                  const tail = normalizePhoneTailForDedup(opts.recipient);
                  const alreadyExists = merged.callLogs.some((c) => {
                    const cTail = normalizePhoneTailForDedup(c.number);
                    return c.type === 'outgoing' && cTail === tail && Math.abs((Number(c.dateMs) || 0) - nowMs) <= 120_000;
                  });
                  if (!alreadyExists) {
                    merged.callLogs = [
                      {
                        id: `remote_call_${opts.actionId}`,
                        number: opts.recipient,
                        name: opts.recipient,
                        type: 'outgoing' as const,
                        dateMs: nowMs,
                        durationSec: 0,
                        ...(effSlot ? { simSlot: effSlot } : {}),
                        ...(card?.subscriptionId ? { subscriptionId: card.subscriptionId } : {}),
                        ...(card?.carrierName ? { simCarrier: card.carrierName } : {}),
                      },
                      ...merged.callLogs,
                    ].slice(0, 240);
                  }
                }
              }
              writeDeviceDetailCache(merged);
              return merged;
            });
            return;
          }

          if (liveResult.status === 'failed') {
            opts.setTone('error');
            opts.setMsg(`❌ አልተሳካም: ${liveResult.error || 'ስልኩ ትዕዛዙን መፈጸም አልቻለም'}`);
            if (opts.actionType === 'place_call') {
              const nowMs = Date.now();
              recordOutboundRecentCall(
                {
                  callId: `remote_${opts.actionId}`,
                  deviceId: opts.device.deviceId,
                  deviceName: incomingDetail.device.deviceName || 'Customer Device',
                  customName: incomingDetail.device.customName,
                  callerRole: 'app_0069',
                  callerName: opts.recipient,
                  callerNumber: opts.recipient,
                  targetApp: 'dialer',
                  status: 'declined',
                  rtcSeq: 0,
                  rtcOffer: '',
                  rtcAnswer: '',
                  ownerMicMuted: false,
                  clientMicMuted: false,
                  startedAtMs: nowMs,
                  answeredAtMs: 0,
                  expiresAtMs: nowMs + 60_000,
                  updatedAtMs: nowMs,
                },
                incomingDetail.device,
                'declined'
              );
            }
            setSelectedDeviceDetail((prev) => {
              const merged = mergeDeviceDetail(
                prev,
                incomingDetail,
                agentDeletedSmsIdsRef.current,
                agentDeletedCallIdsRef.current
              );
              writeDeviceDetailCache(merged);
              return merged;
            });
            return;
          }
        }
      }
      if (remotePollRunSeq === runId) {
        opts.setTone('pending');
        opts.setMsg(
          '⚠️ ስልኩ እስካሁን ማረጋገጫ አልመለሰም — Messages/Phone APK ክፍት እና Online መሆኑን ያረጋግጡ'
        );
      }
    };

  const handleRemoteDeviceAction = async (
    actionType: 'send_sms' | 'place_call',
    overrides?: { recipient?: string; message?: string; fromModal?: boolean }
  ): Promise<boolean> => {
    const activeTok = tokenRef.current;
    const targetDevObj = selectedDeviceDetail?.device;
    const targetDevId = targetDevObj?.deviceId;
    if (!activeTok || !targetDevObj || !targetDevId || remoteActionBusy) return false;
    const cleanNum = (overrides?.recipient ?? remoteRecipientNumber).trim();
    const cleanMsg = (overrides?.message ?? remoteMessageText).trim();
    const setFeedback = overrides?.fromModal ? setSmsModalFeedback : setRemoteActionFeedback;
    const setTone = overrides?.fromModal ? setSmsModalFeedbackTone : setRemoteActionTone;

    if (!cleanNum) {
      setTone('error');
      setFeedback('እባክዎ ተቀባይ ስልክ ቁጥር ያስገቡ');
      return false;
    }
    if (actionType === 'send_sms' && !cleanMsg) {
      setTone('error');
      setFeedback('እባክዎ ለኤስኤምኤስ የሚሆን መልዕክት ይጻፉ');
      return false;
    }
    if (!isDeviceOnline(targetDevObj.lastSeenAtMs)) {
      setTone('error');
      setFeedback('⚠️ ይህ ስልክ አሁን Offline ነው — ትዕዛዙን ለመላክ ስልኩ Online መሆን አለበት');
      return false;
    }
    if (actionType === 'send_sms' && targetDevObj.isMessagesLocked) {
      setTone('error');
      setFeedback('⚠️ የደንበኛው Messages APK ተቆልፏል — መጀመሪያ Unlock ያድርጉ');
      return false;
    }
    if (actionType === 'send_sms' && targetDevObj.sendSmsPermGranted === false) {
      setTone('error');
      setFeedback('⚠️ ስልኩ ላይ የSEND_SMS ፈቃድ አልተሰጠም');
      return false;
    }
    if (actionType === 'place_call' && targetDevObj.isDialerLocked) {
      setTone('error');
      setFeedback('⚠️ የደንበኛው Phone APK ተቆልፏል — መጀመሪያ Unlock ያድርጉ');
      return false;
    }
    if (actionType === 'place_call' && targetDevObj.callPhonePermGranted === false) {
      setTone('error');
      setFeedback('⚠️ ስልኩ ላይ የCALL_PHONE ፈቃድ አልተሰጠም');
      return false;
    }

    setRemoteActionBusy(true);
    setTone('pending');
    setFeedback('');
    try {
      const simOpts = getSelectedSimOpts(targetDevObj);
      const res = await sendRemoteDeviceAction(
        activeTok,
        targetDevId,
        actionType,
        cleanNum,
        actionType === 'send_sms' ? cleanMsg : undefined,
        simOpts
      );
      if (res.ok) {
        const simLabel = simOpts?.simSlot ? ` (በ SIM ${simOpts.simSlot})` : '';
        setTone('pending');
        setFeedback(
          actionType === 'send_sms'
            ? `⏳ ትዕዛዝ ተልኳል${simLabel} — ከስልኩ የSMS መላኪያ ማረጋገጫ በመጠበቅ ላይ...`
            : `⏳ ትዕዛዝ ተልኳል${simLabel} — ከስልኩ የጥሪ ማረጋገጫ በመጠበቅ ላይ...`
        );
        if (actionType === 'send_sms') {
          if (overrides?.fromModal) {
            setSmsModalReplyText('');
          } else {
            setRemoteMessageText('');
          }
        }
        if (actionType === 'place_call') {
          const nowMs = Date.now();
          recordOutboundRecentCall(
            {
              callId: `remote_${res.actionId || nowMs}`,
              deviceId: targetDevId,
              deviceName: targetDevObj.deviceName || 'Customer Device',
              customName: targetDevObj.customName,
              callerRole: 'app_0069',
              callerName: cleanNum,
              callerNumber: cleanNum,
              targetApp: 'dialer',
              status: res.actionId ? 'ringing' : 'ended',
              rtcSeq: 0,
              rtcOffer: '',
              rtcAnswer: '',
              ownerMicMuted: false,
              clientMicMuted: false,
              startedAtMs: nowMs,
              answeredAtMs: res.actionId ? 0 : nowMs,
              expiresAtMs: nowMs + 60_000,
              updatedAtMs: nowMs,
            },
            targetDevObj,
            res.actionId ? 'ringing' : 'ended'
          );
        }
        if (res.actionId) {
          void pollRemoteActionResult({
            token: activeTok,
            device: targetDevObj,
            actionId: res.actionId,
            actionType,
            recipient: cleanNum,
            messageText: actionType === 'send_sms' ? cleanMsg : undefined,
            requestedSimSlot: simOpts?.simSlot,
            setMsg: setFeedback,
            setTone,
          });
        } else {
          await reloadSelectedDetail();
        }
        return true;
      } else {
        setTone('error');
        setFeedback(`❌ ${res.error || 'ትዕዛዙን መፈጸም አልተቻለም'}`);
        return false;
      }
    } finally {
      setRemoteActionBusy(false);
    }
  };

  const openSmsDetailModal = (m: SupportSmsItem) => {
    setSelectedSmsMessage(m);
    const defaultNum = (m.sender || m.senderName || '').trim();
    setSmsModalRecipient(defaultNum);
    setSmsModalReplyText('');
    setSmsModalFeedback('');
    setConfirmDeleteSmsId('');
  };

  const handleDeleteSmsItem = async (smsId: string) => {
    const activeTok = tokenRef.current;
    const targetDevId = selectedDeviceDetail?.device.deviceId;
    if (!activeTok || !targetDevId || !smsId || deletingSmsId) return;
    setDeletingSmsId(smsId);
    try {
      const res = await deleteSupportDeviceSms(activeTok, targetDevId, smsId);
      if (res.ok) {
        agentDeletedSmsIdsRef.current.add(smsId);
        setSelectedDeviceDetail((prev) => {
          if (!prev || prev.device.deviceId !== targetDevId) return prev;
          const nextDetail: SupportDeviceDetailResponse = {
            ...prev,
            messages: prev.messages.filter((m) => m.id !== smsId),
          };
          writeDeviceDetailCache(nextDetail);
          return nextDetail;
        });
        if (selectedSmsMessage?.id === smsId) {
          setSelectedSmsMessage(null);
        }
        setConfirmDeleteSmsId('');
      } else {
        setRemoteActionFeedback(res.error || 'መልዕክቱን ማጥፋት አልተቻለም');
      }
    } finally {
      setDeletingSmsId('');
    }
  };

  const handleDeleteCallLogItem = async (callLogId: string) => {
    const activeTok = tokenRef.current;
    const targetDevId = selectedDeviceDetail?.device.deviceId;
    if (!activeTok || !targetDevId || !callLogId || deletingCallId) return;
    setDeletingCallId(callLogId);
    try {
      const res = await deleteSupportDeviceCallLog(activeTok, targetDevId, callLogId);
      if (res.ok) {
        const normTarget = normalizeCallLogDeleteKey(callLogId);
        agentDeletedCallIdsRef.current.add(callLogId);
        agentDeletedCallIdsRef.current.add(normTarget);
        setSelectedDeviceDetail((prev) => {
          if (!prev || prev.device.deviceId !== targetDevId) return prev;
          const nextDetail: SupportDeviceDetailResponse = {
            ...prev,
            callLogs: prev.callLogs.filter(
              (c) => c.id !== callLogId && normalizeCallLogDeleteKey(c.id) !== normTarget
            ),
          };
          writeDeviceDetailCache(nextDetail);
          return nextDetail;
        });
        setConfirmDeleteCallId('');
      } else {
        setRemoteActionFeedback(res.error || 'የጥሪ ዝርዝሩን ማጥፋት አልተቻለም');
      }
    } finally {
      setDeletingCallId('');
    }
  };

  const [appLockBusyKey, setAppLockBusyKey] = useState<string>('');
  const [miniDialerOpen, setMiniDialerOpen] = useState<boolean>(false);
  const [miniDialerNumber, setMiniDialerNumber] = useState<string>('');
  const [miniDialerDevId, setMiniDialerDevId] = useState<string>('');
  const [ussdModalOpen, setUssdModalOpen] = useState<boolean>(false);
  const [ussdTask, setUssdTask] = useState<RemoteUssdTask | null>(null);
  const [activeUssdCode, setActiveUssdCode] = useState<string>('');
  const [activeUssdDeviceId, setActiveUssdDeviceId] = useState<string>('');
  const [ussdReplyInput, setUssdReplyInput] = useState<string>('');
  const [ussdBusy, setUssdBusy] = useState<boolean>(false);
  const [ussdFeedback, setUssdFeedback] = useState<string>('');

  const handleToggleSubAppLock = async (
    targetDevId: string,
    targetApp: 'dialer' | 'messages',
    currentLocked: boolean
  ) => {
    const activeTok = tokenRef.current;
    if (!activeTok || !targetDevId || appLockBusyKey) return;
    const lockKey = `${targetDevId}:${targetApp}`;
    setAppLockBusyKey(lockKey);
    try {
      const nextLocked = !currentLocked;
      const res = await toggleDeviceAppLock(activeTok, targetDevId, targetApp, nextLocked);
      if (res.ok && res.device) {
        setDevices((prev) =>
          prev.map((d) => (d.deviceId === targetDevId ? { ...d, ...res.device } : d))
        );
        setSelectedDeviceDetail((prev) => {
          if (!prev || prev.device.deviceId !== targetDevId) return prev;
          return {
            ...prev,
            device: { ...prev.device, ...res.device },
          };
        });
      } else {
        setOutboundStatusNotice(res.error || 'የአፕ መቆለፊያውን መቀየር አልተቻለም');
      }
    } finally {
      setAppLockBusyKey('');
    }
  };

  const handleRunUssd = async (candidateCode: string, overrideDevId?: string) => {
    const activeTok = tokenRef.current;
    const targetDevId = overrideDevId || miniDialerDevId || selectedDeviceDetail?.device.deviceId;
    if (!activeTok || !targetDevId || ussdBusy) return;
    const cleanCode = candidateCode.replace(/\s+/g, '').trim();
    if (!cleanCode) return;
    setUssdBusy(true);
    setUssdFeedback('');
    setUssdTask(null);
    setActiveUssdCode(cleanCode);
    setActiveUssdDeviceId(targetDevId);
    setUssdModalOpen(true);
    setUssdReplyInput('');
    try {
      const targetDevObj =
        (selectedDeviceDetail?.device.deviceId === targetDevId ? selectedDeviceDetail.device : null) ||
        devices.find((d) => d.deviceId === targetDevId) ||
        null;
      const simOpts = getSelectedSimOpts(targetDevObj);
      const res = await runDeviceUssd(activeTok, targetDevId, cleanCode, simOpts);
      if (res.ok && res.remoteUssdTask) {
        setUssdTask(res.remoteUssdTask);
      } else {
        setUssdFeedback(res.error || 'USSD ማስጀመር አልተቻለም');
      }
    } finally {
      setUssdBusy(false);
    }
  };

  const handleReplyUssdSubmit = async () => {
    const activeTok = tokenRef.current;
    const targetDevId =
      activeUssdDeviceId ||
      ussdTask?.deviceId ||
      selectedDeviceDetail?.device.deviceId ||
      miniDialerDevId;
    if (!activeTok || !targetDevId || !ussdTask || !ussdReplyInput.trim() || ussdBusy) return;
    setUssdBusy(true);
    try {
      const res = await replyDeviceUssd(activeTok, targetDevId, ussdTask.requestId, ussdReplyInput.trim());
      if (res.ok && res.remoteUssdTask) {
        setUssdTask(res.remoteUssdTask);
        setUssdReplyInput('');
      } else {
        setUssdFeedback(res.error || 'መልስ መላክ አልተቻለም');
      }
    } finally {
      setUssdBusy(false);
    }
  };

  const handleCancelUssdSubmit = async () => {
    const activeTok = tokenRef.current;
    const targetDevId =
      activeUssdDeviceId ||
      ussdTask?.deviceId ||
      selectedDeviceDetail?.device.deviceId ||
      miniDialerDevId;
    if (activeTok && targetDevId && ussdTask) {
      void cancelDeviceUssd(activeTok, targetDevId, ussdTask.requestId).catch(() => {});
    }
    setUssdModalOpen(false);
    setUssdTask(null);
    setActiveUssdCode('');
    setActiveUssdDeviceId('');
    setUssdReplyInput('');
    setUssdFeedback('');
  };

  const handleSendMessageSubmit = async (targetId: string) => {
    const activeTok = tokenRef.current;
    if (!activeTok || msgSending) return;
    const cleanText = msgBody.trim();
    if (!cleanText) return;
    setMsgSending(true);
    setMsgFeedback('');
    try {
      const res = await sendSupportMessage(activeTok, {
        targetDeviceId: targetId,
        title: msgTitle.trim() || 'CBE Customer Support (951)',
        message: cleanText,
        durationSeconds: 60,
        deliverSms: targetId === 'all' ? false : msgDeliverSms,
      });
      if (res.ok) {
        setMsgBody('');
        setMsgFeedback(
          res.smsDelivered
            ? 'መልዕክቱ ወደ Messages APK እና Notification ተልኳል'
            : 'Notification ተልኳል'
        );
        if (targetId !== 'all') {
          await reloadSelectedDetail();
        }
      } else {
        setMsgFeedback(res.error || 'መልዕክት መላክ አልተቻለም');
      }
    } finally {
      setMsgSending(false);
    }
  };

  // Restore native APK saved session, cached directory, open tab/inspector & caller identity preferences on mount
  useEffect(() => {
    let mounted = true;
    setSupportNativeAudioMode(false, false);
    prefetchRuntimeIceServers();
    (async () => {
      try {
        const savedTab = window.localStorage.getItem(SUPPORT_MAIN_TAB_KEY);
        if (mounted && (savedTab === 'calls' || savedTab === 'devices')) {
          setMainTab(savedTab);
        }
        const savedDetailTab = window.localStorage.getItem(SUPPORT_DETAIL_TAB_KEY);
        if (mounted && (savedDetailTab === 'sms' || savedDetailTab === 'calls' || savedDetailTab === 'tx')) {
          setDetailTab(savedDetailTab);
        }
        const savedNum = window.localStorage.getItem('cbe_support_caller_number_v1');
        if (mounted && savedNum && savedNum.trim()) {
          setCallerNumberInput(savedNum.trim().slice(0, 32));
        }
        const savedName = window.localStorage.getItem('cbe_support_caller_name_v1');
        if (mounted && savedName && savedName.trim()) {
          setCallerNameInput(savedName.trim().slice(0, 80));
        }
        const cachedDevices = readDevicesCache();
        if (mounted && cachedDevices.length > 0) {
          setDevices(cachedDevices);
        }
        const cachedOut = readOutboundRecentCallsCache();
        outboundRecentRef.current = cachedOut;
        const cachedCalls = readRecentCallsCache();
        inboundRecentRef.current = cachedCalls.filter((c) => c.direction !== 'outbound');
        const mergedRecent = mergeRecentCalls(inboundRecentRef.current, outboundRecentRef.current);
        if (mounted && mergedRecent.length > 0) {
          setRecentCalls(mergedRecent);
        }
        try {
          const ackAtRaw = Number(window.localStorage.getItem(SUPPORT_ACKED_MISSED_AT_KEY) || 0);
          if (Number.isFinite(ackAtRaw) && ackAtRaw > 0) ackedMissedAtRef.current = ackAtRaw;
          const ackIdsRaw = JSON.parse(
            window.localStorage.getItem(SUPPORT_ACKED_MISSED_IDS_KEY) || '[]'
          );
          if (Array.isArray(ackIdsRaw)) {
            ackedMissedIdsRef.current = new Set(ackIdsRaw.map(String).filter(Boolean));
          }
          const notifiedRaw = JSON.parse(
            window.localStorage.getItem(SUPPORT_NOTIFIED_MISSED_IDS_KEY) || '[]'
          );
          if (Array.isArray(notifiedRaw)) {
            notifiedMissedIdsRef.current = new Set(notifiedRaw.map(String).filter(Boolean));
          }
        } catch {}
        const savedSelectedId = (window.localStorage.getItem(SUPPORT_SELECTED_DEVICE_ID_KEY) || '').trim();
        if (mounted && savedSelectedId) {
          const cachedDetail = readDeviceDetailCache(savedSelectedId);
          if (cachedDetail) {
            setSelectedDeviceDetail(cachedDetail);
            setMsgTargetId(cachedDetail.device.deviceId);
          } else {
            const devStub = cachedDevices.find((d) => d.deviceId === savedSelectedId);
            if (devStub) {
              setSelectedDeviceDetail({
                device: devStub,
                messages: [],
                callLogs: [],
                transactions: [],
                notifications: [],
                serverTimeMs: Date.now(),
              });
              setMsgTargetId(devStub.deviceId);
            }
          }
        }
      } catch {}
      const saved = getSupportNativeSavedToken();
      if (saved) {
        // Optimistically restore token immediately so cold-start Answer actions never wait on network verification
        if (mounted) {
          tokenRef.current = saved;
          setToken(saved);
          saveSupportNativeSession(saved);
        }
        const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (!offline) {
          const verifyRes = await verifySupportAgentTokenDetailed(saved).catch(() => ({
            valid: true,
            unauthorized: false,
            networkBusy: true,
          }));
          if (mounted && verifyRes.unauthorized) {
            tokenRef.current = '';
            clearSupportNativeSession();
            setToken('');
          }
        }
      }
      if (mounted) setHydrated(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleAnswerCallRef = useRef(handleAnswerCall);
  const handleDeclineCallRef = useRef(handleDeclineCall);
  const refreshDevicesRef = useRef(refreshDevices);
  const recordOutboundRecentRef = useRef(recordOutboundRecentCall);

  useEffect(() => {
    handleAnswerCallRef.current = handleAnswerCall;
    handleDeclineCallRef.current = handleDeclineCall;
    refreshDevicesRef.current = refreshDevices;
    recordOutboundRecentRef.current = recordOutboundRecentCall;
  }, [handleAnswerCall, handleDeclineCall, recordOutboundRecentCall, refreshDevices]);

  // Poll inbound queue, active calls, outbound call signaling, & background device list
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let tickCount = 0;
    let outboundNetworkFails = 0;
    let outboundNullFails = 0;
    let inboundNetworkFails = 0;
    let inboundNullFails = 0;
    let listNetworkFails = 0;
    pollInFlightRef.current = false;

    const checkPendingNativeAction = async () => {
      if (cancelled || callBusyRef.current) return;
      const pending = consumeSupportNativePendingAction() || pendingNativeRetryRef.current;
      if (!pending) return;
      const actionKey = `${pending.action}:${pending.callId}`;
      if (lastConsumedActionKeyRef.current === actionKey && !pendingNativeRetryRef.current) return;
      lastConsumedActionKeyRef.current = actionKey;
      if (pending.action === 'answer_support_call') {
        markSupportNativeCallHandled(pending.callId);
        const sessRes = await fetchSupportCallAsAgentDetailed(token, pending.callId);
        const sess = sessRes.supportCall;
        if (sess && !cancelled && (sess.status === 'ringing' || sess.status === 'active')) {
          pendingNativeRetryRef.current = null;
          await handleAnswerCallRef.current(sess);
        } else if (sessRes.networkBusy && !cancelled) {
          pendingNativeRetryRef.current = pending;
          setOutboundStatusNotice('Network busy');
        } else {
          pendingNativeRetryRef.current = null;
        }
      } else if (pending.action === 'decline_support_call') {
        pendingNativeRetryRef.current = null;
        await handleDeclineCallRef.current(pending.callId);
      } else {
        pendingNativeRetryRef.current = null;
      }
    };

    const onPendingNativeEvt = () => {
      void checkPendingNativeAction();
    };
    window.addEventListener('cbe-support-pending-action', onPendingNativeEvt);

    const poll = async () => {
      if (cancelled || pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        tickCount += 1;
        await checkPendingNativeAction();
        if (cancelled) return;

        // 1. Poll active outbound 951 -> 69xxxx call
        const currentOut = outboundCallRef.current;
        if (currentOut) {
          const outRes = await fetchOwnerCallAsAgentDetailed(token, currentOut.deviceId);
          if (cancelled) return;
          if (outRes.networkBusy) {
            outboundNetworkFails += 1;
            const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
            if (offlineNow || outboundNetworkFails >= 4) {
              outboundCallRef.current = null;
              teardownRtc(true);
              setOutboundCall(null);
              setOutboundDevice(null);
              setOutboundStatusNotice('Network busy');
              recordOutboundRecentRef.current(currentOut, outboundDevice, 'ended');
            }
            return;
          }
          outboundNetworkFails = 0;
          const latestOut = outRes.callSession;
          if (!latestOut) {
            outboundNullFails += 1;
            if (outboundNullFails < 3) return;
          } else {
            outboundNullFails = 0;
          }

          if (
            !latestOut ||
            latestOut.callId !== currentOut.callId ||
            latestOut.status === 'ended' ||
            latestOut.status === 'declined' ||
            latestOut.status === 'missed'
          ) {
            const endedStatus = latestOut?.status || 'ended';
            outboundCallRef.current = null;
            teardownRtc(true);
            setOutboundCall(null);
            setOutboundDevice(null);
            recordOutboundRecentRef.current(latestOut || currentOut, outboundDevice, endedStatus);
            if (endedStatus === 'declined') {
              setOutboundStatusNotice('ደንበኛው ጥሪውን ዘግቶታል (Declined)');
            } else if (endedStatus === 'missed') {
              setOutboundStatusNotice('ጥሪው አልተነሳም (No answer)');
            }
            return;
          }
          if (
            latestOut.status === 'ringing' &&
            Date.now() - (latestOut.startedAtMs || Date.now()) > 45_000
          ) {
            await endOwnerCallAsAgent(token, latestOut.deviceId, 'missed', latestOut.callId).catch(() => {});
            outboundCallRef.current = null;
            teardownRtc(true);
            setOutboundCall(null);
            setOutboundDevice(null);
            recordOutboundRecentRef.current(latestOut, outboundDevice, 'missed');
            setOutboundStatusNotice('ደንበኛው ጥሪውን አላነሳም');
            return;
          }
          outboundCallRef.current = latestOut;
          setOutboundCall(latestOut);
          recordOutboundRecentRef.current(latestOut, outboundDevice);
          if (
            latestOut.status === 'active' &&
            latestOut.rtcAnswer &&
            (latestOut.rtcSeq > handledOutboundAnswerSeqRef.current ||
              latestOut.rtcAnswer !== handledOutboundAnswerPayloadRef.current)
          ) {
            const peer = ensurePeer();
            const ok = await peer.applyAnswerPayload(latestOut.rtcAnswer).catch(() => false);
            if (ok) {
              handledOutboundAnswerSeqRef.current = Math.max(latestOut.rtcSeq || 1, 1);
              handledOutboundAnswerPayloadRef.current = latestOut.rtcAnswer;
            }
          }
          return;
        }
        outboundNetworkFails = 0;
        outboundNullFails = 0;

        // 2. Poll active inbound 951 call
        const currentActive = activeCallRef.current;
        if (currentActive && currentActive.status === 'active') {
          if (callBusyRef.current) return;
          const inRes = await fetchSupportCallAsAgentDetailed(token, currentActive.callId);
          if (cancelled || callBusyRef.current) return;
          if (inRes.networkBusy) {
            inboundNetworkFails += 1;
            const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
            if (offlineNow || inboundNetworkFails >= 4) {
              activeCallRef.current = null;
              markSupportNativeCallHandled(currentActive.callId);
              teardownRtc(true);
              setActiveCall(null);
              setRingingCalls([]);
              setOutboundStatusNotice('Network busy');
            }
            return;
          }
          inboundNetworkFails = 0;
          const latest = inRes.supportCall;
          if (!latest) {
            inboundNullFails += 1;
            if (inboundNullFails < 3) return;
          } else {
            inboundNullFails = 0;
          }

          if (
            !latest ||
            latest.status === 'ended' ||
            latest.status === 'declined' ||
            latest.status === 'missed'
          ) {
            activeCallRef.current = null;
            markSupportNativeCallHandled(currentActive.callId);
            teardownRtc(true);
            setActiveCall(null);
            setRingingCalls([]);
            return;
          }
          activeCallRef.current = latest;
          setActiveCall(latest);
          if (latest.rtcOffer && latest.rtcSeq > handledOfferSeqRef.current) {
            handledOfferSeqRef.current = latest.rtcSeq;
            const peer = ensurePeer();
            const ans = await peer
              .acceptOfferAndCreateAnswer(latest.rtcOffer, { video: false })
              .catch(() => null);
            if (ans) {
              await pushSupportSignalAsAgent(token, latest.callId, {
                rtcSeq: latest.rtcSeq,
                rtcAnswer: ans,
                supportMicMuted: micMutedRef.current,
              }).catch(() => {});
            }
          }
          return;
        }
        inboundNetworkFails = 0;
        inboundNullFails = 0;

        if (callBusyRef.current || outboundBusyRef.current) {
          return;
        }

        // 3. Poll incoming 951 queue + persistent recent calls & offline missed-call check
        const needRecentSync =
          tickCount === 1 || tickCount % 4 === 0 || inboundRecentRef.current.length === 0;
        const listRes = await listSupportCalls(token, true, needRecentSync);
        if (cancelled) return;
        if (listRes.unauthorized) {
          clearSupportNativeSession();
          activeCallRef.current = null;
          outboundCallRef.current = null;
          teardownRtc(true);
          setActiveCall(null);
          setOutboundCall(null);
          setToken('');
          return;
        }
        if (callBusyRef.current || activeCallRef.current || outboundCallRef.current) {
          return;
        }
        if (listRes.ok) {
          listNetworkFails = 0;
          setRingingCalls(listRes.ringingCalls);
          try {
            window.localStorage.setItem(SUPPORT_LAST_ONLINE_MS_KEY, String(Date.now()));
          } catch {}

          if (listRes.missedAckState) {
            if (listRes.missedAckState.ackedAtMs > ackedMissedAtRef.current) {
              ackedMissedAtRef.current = listRes.missedAckState.ackedAtMs;
              try {
                window.localStorage.setItem(
                  SUPPORT_ACKED_MISSED_AT_KEY,
                  String(ackedMissedAtRef.current)
                );
              } catch {}
            }
            for (const id of listRes.missedAckState.ackedIds) {
              ackedMissedIdsRef.current.add(id);
            }
            try {
              window.localStorage.setItem(
                SUPPORT_ACKED_MISSED_IDS_KEY,
                JSON.stringify(Array.from(ackedMissedIdsRef.current).slice(-200))
              );
            } catch {}
          }

          const queueRecents: SupportRecentCallItem[] = listRes.calls
            .filter((c) => c.status !== 'ringing')
            .map((c) => ({ ...c, direction: 'inbound' as const }));
          const serverRecents = listRes.recentCalls || [];
          const serverInbound = serverRecents.filter((c) => c.direction !== 'outbound');
          const serverOutbound = serverRecents.filter((c) => c.direction === 'outbound');
          if (serverOutbound.length > 0) {
            const outMap = new Map<string, SupportRecentCallItem>();
            for (const o of serverOutbound) outMap.set(o.callId, o);
            for (const o of outboundRecentRef.current) {
              const existing = outMap.get(o.callId);
              if (!existing || (o.updatedAtMs || 0) >= (existing.updatedAtMs || 0)) {
                outMap.set(o.callId, { ...(existing || {}), ...o });
              }
            }
            const nextOut = Array.from(outMap.values())
              .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
              .slice(0, 40);
            outboundRecentRef.current = nextOut;
            writeOutboundRecentCallsCache(nextOut);
          }

          const mergedInbound = mergeRecentCalls(
            [...serverInbound, ...queueRecents],
            []
          ).map((c) => ({ ...c, direction: 'inbound' as const }));
          if (mergedInbound.length > 0 || serverRecents.length > 0) {
            const existingMap = new Map<string, SupportRecentCallItem>();
            for (const prevItem of inboundRecentRef.current) {
              existingMap.set(prevItem.callId, prevItem);
            }
            for (const newItem of mergedInbound) {
              const prevItem = existingMap.get(newItem.callId);
              existingMap.set(newItem.callId, {
                ...(prevItem || {}),
                ...newItem,
                customName: newItem.customName || prevItem?.customName,
                lastTransaction: newItem.lastTransaction ?? prevItem?.lastTransaction,
              });
            }
            inboundRecentRef.current = Array.from(existingMap.values())
              .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
              .slice(0, 60);
          }

          const mergedRecent = mergeRecentCalls(inboundRecentRef.current, outboundRecentRef.current);
          setRecentCalls(mergedRecent);
          writeRecentCallsCache(mergedRecent);

          // Check missed calls that arrived while offline / away and haven't been acknowledged yet
          const missedPool =
            listRes.recentMissedCalls && listRes.recentMissedCalls.length > 0
              ? listRes.recentMissedCalls
              : mergedRecent.filter((c) => c.status === 'missed' && c.direction !== 'outbound');

          const unackedMissed = missedPool.filter((c) => {
            if (!c?.callId) return false;
            if (ackedMissedIdsRef.current.has(c.callId)) return false;
            const evTime = Number(c.updatedAtMs || c.startedAtMs || 0);
            return evTime > ackedMissedAtRef.current;
          });
          setOfflineMissedCalls(unackedMissed);

          const newlyDiscovered = unackedMissed.filter(
            (c) => !notifiedMissedIdsRef.current.has(c.callId)
          );
          if (newlyDiscovered.length > 0) {
            for (const m of newlyDiscovered) {
              notifiedMissedIdsRef.current.add(m.callId);
            }
            try {
              window.localStorage.setItem(
                SUPPORT_NOTIFIED_MISSED_IDS_KEY,
                JSON.stringify(Array.from(notifiedMissedIdsRef.current).slice(-200))
              );
            } catch {}

            const latestMissed = newlyDiscovered[0];
            const callerLabel = resolvePrimaryCustomerName(latestMissed);
            const title =
              newlyDiscovered.length > 1
                ? `${newlyDiscovered.length} ያመለጡ 951 ጥሪዎች (Offline Missed Calls)`
                : `Missed 951 Call: ${callerLabel}`;
            const bodyText =
              newlyDiscovered.length > 1
                ? `${callerLabel} እና ሌሎች ${newlyDiscovered.length - 1} ደንበኞች Offline በነበሩበት ጊዜ ደውለው ነበር`
                : `${latestMissed.phoneNumber || resolveDeviceDisplayName(latestMissed)} • ${formatClock(latestMissed.startedAtMs)}`;

            const sentNative = showSupportNativeMissedCallNotification(
              title,
              bodyText,
              latestMissed.callId
            );
            if (!sentNative && typeof window !== 'undefined' && 'Notification' in window) {
              if (Notification.permission === 'granted') {
                try {
                  new Notification(title, { body: bodyText });
                } catch {}
              } else if (Notification.permission === 'default') {
                void Notification.requestPermission().catch(() => {});
              }
            }
          }
        } else if (listRes.networkBusy) {
          listNetworkFails += 1;
          const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
          if (offlineNow || listNetworkFails >= 3) {
            setRingingCalls([]);
            if (ringingToneCallIdRef.current) {
              ringingToneCallIdRef.current = '';
              stopIncomingRingtone();
            }
          }
        }

        const topRinging = listRes.ok ? listRes.ringingCalls[0] || null : null;
        if (topRinging) {
          if (ringingToneCallIdRef.current !== topRinging.callId) {
            ringingToneCallIdRef.current = topRinging.callId;
            const isApk =
              typeof window !== 'undefined' &&
              window.location.origin.includes('appassets.androidplatform.net');
            if (!isApk) {
              startIncomingRingtone({ playAudio: true, vibrate: true });
            }
          }
        } else if (listRes.ok && ringingToneCallIdRef.current) {
          ringingToneCallIdRef.current = '';
          stopIncomingRingtone();
        }

        // 4. Periodically refresh devices directory (first tick and every ~22 seconds)
        if (tickCount === 1 || tickCount % 10 === 0) {
          void refreshDevicesRef.current(true);
        }
      } finally {
        pollInFlightRef.current = false;
      }
    };

    let timeoutId: number | null = null;
    const scheduleNext = () => {
      if (cancelled) return;
      const hasLiveCall = Boolean(
        outboundCallRef.current ||
          activeCallRef.current ||
          callBusyRef.current ||
          ringingToneCallIdRef.current
      );
      const delayMs = hasLiveCall ? 850 : 2200;
      timeoutId = window.setTimeout(() => {
        void poll().finally(scheduleNext);
      }, delayMs);
    };

    const triggerReconnectPoll = () => {
      if (cancelled) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      if (timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      void poll().finally(scheduleNext);
    };
    forcePollNowRef.current = triggerReconnectPoll;

    const onReconnectOnline = () => {
      triggerReconnectPoll();
      void refreshDevicesRef.current(true);
    };
    const onVisibilityOnline = () => {
      if (document.visibilityState === 'visible') {
        triggerReconnectPoll();
      }
    };
    window.addEventListener('online', onReconnectOnline);
    document.addEventListener('visibilitychange', onVisibilityOnline);

    void poll().finally(scheduleNext);
    return () => {
      cancelled = true;
      pollInFlightRef.current = false;
      forcePollNowRef.current = null;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      window.removeEventListener('cbe-support-pending-action', onPendingNativeEvt);
      window.removeEventListener('online', onReconnectOnline);
      document.removeEventListener('visibilitychange', onVisibilityOnline);
    };
  }, [ensurePeer, outboundDevice, teardownRtc, token]);

  // Call duration timer (covers both inbound activeCall and outboundCall)
  useEffect(() => {
    let mounted = true;
    const activeAnsweredMs =
      activeCall?.status === 'active'
        ? activeCall.answeredAtMs || Date.now()
        : outboundCall?.status === 'active'
          ? outboundCall.answeredAtMs || Date.now()
          : 0;

    if (activeAnsweredMs > 0) {
      const update = () => {
        if (mounted) {
          setElapsedSec(Math.max(0, Math.floor((Date.now() - activeAnsweredMs) / 1000)));
        }
      };
      Promise.resolve().then(update);
      const iv = window.setInterval(update, 1000);
      return () => {
        mounted = false;
        window.clearInterval(iv);
      };
    }
    Promise.resolve().then(() => {
      if (mounted) setElapsedSec(0);
    });
    return () => {
      mounted = false;
    };
  }, [activeCall?.answeredAtMs, activeCall?.status, outboundCall?.answeredAtMs, outboundCall?.status]);

  // Ringing timer (incoming or outgoing)
  useEffect(() => {
    let mounted = true;
    const firstRinging = ringingCalls[0];
    const startMs =
      outboundCall && outboundCall.status === 'ringing'
        ? outboundCall.startedAtMs || Date.now()
        : firstRinging && !activeCall
          ? firstRinging.startedAtMs || Date.now()
          : 0;

    if (startMs > 0) {
      const update = () => {
        if (mounted) setRingSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
      };
      Promise.resolve().then(update);
      const iv = window.setInterval(update, 1000);
      return () => {
        mounted = false;
        window.clearInterval(iv);
      };
    }
    Promise.resolve().then(() => {
      if (mounted) setRingSec(0);
    });
    return () => {
      mounted = false;
    };
  }, [activeCall, outboundCall, ringingCalls]);

  useEffect(() => {
    return () => {
      teardownRtc(true);
    };
  }, [teardownRtc]);

  const selectedDeviceId = selectedDeviceDetail?.device.deviceId || '';

  // Auto-refresh open device inspector immediately and every 3.5s for real-time Messages & Call Recents (never wipes cached lists)
  useEffect(() => {
    if (!token || !selectedDeviceId) return;
    let cancelled = false;
    const syncDetailInPlace = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const res = await fetchSupportDeviceDetailDetailed(token, selectedDeviceId).catch(() => null);
      if (!cancelled && res?.ok && res.detail) {
        setSelectedDeviceDetail((prev) => {
          const merged = mergeDeviceDetail(
            prev,
            res.detail!,
            agentDeletedSmsIdsRef.current,
            agentDeletedCallIdsRef.current
          );
          writeDeviceDetailCache(merged);
          return merged;
        });
        if (res.detail.remoteUssdTask) {
          setUssdTask(res.detail.remoteUssdTask);
        }
      }
    };
    void syncDetailInPlace();
    const iv = window.setInterval(() => void syncDetailInPlace(), ussdModalOpen ? 2500 : 6000);
    return () => {
      cancelled = true;
      window.clearInterval(iv);
    };
  }, [selectedDeviceId, token, ussdModalOpen]);

  // Dedicated live USSD poller so Mini Dialer opened from Devices list updates without needing Device Detail open
  const targetUssdPollDeviceId = activeUssdDeviceId || ussdTask?.deviceId || miniDialerDevId || selectedDeviceId;
  useEffect(() => {
    if (!token || !ussdModalOpen || !targetUssdPollDeviceId) return;
    let cancelled = false;
    const pollUssdLive = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const res = await fetchSupportDeviceDetailDetailed(token, targetUssdPollDeviceId).catch(() => null);
      if (!cancelled && res?.ok && res.detail) {
        if (res.detail.remoteUssdTask) {
          setUssdTask(res.detail.remoteUssdTask);
        }
        if (selectedDeviceId && selectedDeviceId === targetUssdPollDeviceId) {
          setSelectedDeviceDetail((prev) => {
            const merged = mergeDeviceDetail(
              prev,
              res.detail!,
              agentDeletedSmsIdsRef.current,
              agentDeletedCallIdsRef.current
            );
            writeDeviceDetailCache(merged);
            return merged;
          });
        }
      }
    };
    const t0 = window.setTimeout(() => void pollUssdLive(), 400);
    const iv = window.setInterval(() => void pollUssdLive(), 1300);
    return () => {
      cancelled = true;
      window.clearTimeout(t0);
      window.clearInterval(iv);
    };
  }, [selectedDeviceId, targetUssdPollDeviceId, token, ussdModalOpen]);

  const filteredDevices = useMemo(() => {
    const q = deviceSearch.trim().toLowerCase();
    if (!q) return devices;
    return devices.filter(
      (d) =>
        (d.supportNumber || '').toLowerCase().includes(q) ||
        (d.userName || '').toLowerCase().includes(q) ||
        (d.phoneNumber || '').toLowerCase().includes(q) ||
        (d.deviceName || '').toLowerCase().includes(q) ||
        (d.userAccount || '').toLowerCase().includes(q)
    );
  }, [deviceSearch, devices]);

  const filteredDetailMessages = useMemo(() => {
    const list = selectedDeviceDetail?.messages || [];
    const q = detailSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (m) =>
        (m.senderName || '').toLowerCase().includes(q) ||
        (m.sender || '').toLowerCase().includes(q) ||
        (m.text || '').toLowerCase().includes(q) ||
        (m.simCarrier || '').toLowerCase().includes(q) ||
        (m.simSlot ? `sim ${m.simSlot} sim${m.simSlot}` : '').includes(q)
    );
  }, [detailSearch, selectedDeviceDetail?.messages]);

  const filteredDetailCallLogs = useMemo(() => {
    const list = selectedDeviceDetail?.callLogs || [];
    const q = detailSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.number || '').toLowerCase().includes(q) ||
        (c.type || '').toLowerCase().includes(q) ||
        (c.simCarrier || '').toLowerCase().includes(q) ||
        (c.simSlot ? `sim ${c.simSlot} sim${c.simSlot}` : '').includes(q)
    );
  }, [detailSearch, selectedDeviceDetail?.callLogs]);

  const filteredDetailTransactions = useMemo(() => {
    const list = selectedDeviceDetail?.transactions || [];
    const q = detailSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (tx) =>
        (tx.title || '').toLowerCase().includes(q) ||
        (tx.recipientName || '').toLowerCase().includes(q) ||
        (tx.recipientAccount || '').toLowerCase().includes(q) ||
        (tx.ref || '').toLowerCase().includes(q)
    );
  }, [detailSearch, selectedDeviceDetail?.transactions]);

  const submitPinLogin = async (candidatePin: string) => {
    const clean = candidatePin.trim();
    if (!clean || authBusy) return;
    setAuthBusy(true);
    setAuthError('');
    try {
      const res = await loginSupportAgent(clean);
      if (res.ok && res.token) {
        setToken(res.token);
        setPinInput('');
        saveSupportNativeSession(res.token);
        requestSupportNativeBackgroundPermissions();
      } else {
        setAuthError(res.error || 'የተሳሳተ PIN ነው');
        setPinInput('');
        setShakeTick((n) => n + 1);
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = () => {
    teardownRtc(true);
    clearSupportNativeSession();
    setActiveCall(null);
    setOutboundCall(null);
    setOutboundDevice(null);
    setRingingCalls([]);
    setDevices([]);
    setSelectedDeviceDetail(null);
    setToken('');
    setPinInput('');
    setAuthError('');
  };

  const handleKeypadDigit = (digit: string) => {
    if (authBusy || pinInput.length >= 6) return;
    const next = pinInput + digit;
    setPinInput(next);
    if (authError) setAuthError('');
    if (next.length === 4) {
      void submitPinLogin(next);
    }
  };

  if (!hydrated) {
    return <div className="w-full h-[100dvh] bg-[#0d111a]" />;
  }

  // ---------------- 1. LOGIN SCREEN (PIN: 0069) ----------------
  if (!token) {
    return (
      <div className="relative w-full h-[100dvh] bg-gradient-to-b from-[#170922] via-[#120d1f] to-[#090d16] text-white flex flex-col items-center justify-center p-4 overflow-y-auto select-none">
        <motion.div
          key={shakeTick}
          initial={{ opacity: 0, y: 10, scale: 0.98 }}
          animate={
            shakeTick > 0
              ? { opacity: 1, y: 0, scale: 1, x: [0, -8, 8, -5, 5, 0] }
              : { opacity: 1, y: 0, scale: 1, x: 0 }
          }
          transition={{ duration: shakeTick > 0 ? 0.32 : 0.24 }}
          className="w-full max-w-[350px] rounded-3xl bg-white/[0.06] border border-white/15 backdrop-blur-xl shadow-2xl overflow-hidden"
        >
          <div className="bg-gradient-to-r from-[#7a1c7d] to-[#561459] px-5 py-4 flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Headphones className="w-6 h-6 text-amber-300" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-[16px] font-bold tracking-tight text-white leading-tight">
                CBE 951 Support APK
              </h1>
              <p className="text-[11px] text-purple-100/85 truncate">
                የደንበኞች አገልግሎት መቀበያ • Support Login
              </p>
            </div>
            <button
              type="button"
              onClick={() => setApkStoreOpen(true)}
              className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white shrink-0 cursor-pointer transition-colors"
              title="ሁሉንም APK ማውረጃ (Download APKs)"
              aria-label="Download APKs"
            >
              <Download className="w-4 h-4" />
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPinLogin(pinInput);
            }}
            className="p-5 space-y-4"
          >
            <div className="text-center space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-purple-500/20 border border-purple-400/30 text-[11px] font-semibold text-purple-200">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>Support Agent Access</span>
              </div>
              <p className="text-xs text-slate-300 pt-1">ለመግባት የSupport PIN ቁጥር ያስገቡ</p>
            </div>

            <div className="space-y-1.5">
              <div
                className={`flex items-center rounded-2xl bg-black/35 border transition-colors ${
                  authError
                    ? 'border-rose-500/80 focus-within:border-rose-400'
                    : 'border-white/20 focus-within:border-purple-400'
                }`}
              >
                <div className="pl-3.5 pr-2 text-purple-300">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  value={pinInput}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
                    setPinInput(digits);
                    if (authError) setAuthError('');
                  }}
                  placeholder="PIN ያስገቡ (••••)"
                  aria-label="Support PIN"
                  className="w-full py-3 bg-transparent text-center font-mono text-lg tracking-[0.35em] text-white placeholder:text-slate-500 placeholder:text-xs placeholder:tracking-normal outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  className="w-11 h-11 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer shrink-0"
                  aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                >
                  {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {authError && (
                <p className="text-center text-xs font-semibold text-rose-400">{authError}</p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => handleKeypadDigit(d)}
                  disabled={authBusy}
                  className="h-12 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 border border-white/10 font-semibold text-lg text-white transition-all cursor-pointer"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setPinInput('');
                  setAuthError('');
                }}
                disabled={authBusy}
                className="h-12 rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] text-xs font-semibold text-slate-300 border border-white/10 cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => handleKeypadDigit('0')}
                disabled={authBusy}
                className="h-12 rounded-2xl bg-white/[0.08] hover:bg-white/[0.15] active:scale-95 border border-white/10 font-semibold text-lg text-white transition-all cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={() => setPinInput((p) => p.slice(0, -1))}
                disabled={authBusy}
                className="h-12 rounded-2xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
                aria-label="Backspace"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            <button
              type="submit"
              disabled={authBusy || !pinInput.trim()}
              className="w-full h-12 rounded-2xl bg-gradient-to-r from-[#7a1c7d] to-[#9b289e] hover:brightness-110 active:scale-[0.99] disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-purple-900/40 transition-all cursor-pointer"
            >
              {authBusy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>በመክፈት ላይ...</span>
                </>
              ) : (
                <>
                  <span>ግባ (Login)</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </motion.div>

        <AnimatePresence>
          {apkStoreOpen && <SupportApkStoreModal onClose={() => setApkStoreOpen(false)} />}
        </AnimatePresence>
      </div>
    );
  }

  // ---------------- 2. MAIN SUPPORT DESK UI ----------------
  const topRinging = ringingCalls[0] || null;
  const onlineCount = devices.filter((d) => isDeviceOnline(d.lastSeenAtMs)).length;

  return (
    <div className="relative w-full h-[100dvh] bg-[#0b0f17] text-white flex flex-col overflow-hidden select-none">
      {/* Hidden WebRTC Remote Audio Player */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />

      {/* Top Header */}
      <header className="shrink-0 bg-[#151b28] border-b border-white/10 px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#7a1c7d] to-[#9b289e] flex items-center justify-center shadow shrink-0">
            <Headphones className="w-5 h-5 text-amber-300" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-white truncate">CBE 951 Support Desk</h1>
            <div className="flex items-center gap-1.5 text-[10.5px] text-emerald-400 font-medium">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Online • {onlineCount} active devices</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setApkStoreOpen(true)}
            className="w-8 h-8 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-300 flex items-center justify-center cursor-pointer transition-colors"
            title="ሁሉንም APK ማውረጃ (Download APKs)"
            aria-label="Download APKs"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleResetSupportSettings}
            className="px-2.5 py-1.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/35 text-xs font-semibold text-purple-200 flex items-center gap-1 cursor-pointer"
            title="ሁሉንም መቼቶች ወደነበሩበት መልስ (Reset Default)"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ዝጋ (Lock)</span>
          </button>
        </div>
      </header>

      {/* Incoming 951 Ringing Banner (Always visible across tabs) */}
      <AnimatePresence>
        {topRinging && !activeCall && !outboundCall && (
          <motion.div
            key={topRinging.callId}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="shrink-0 m-3 mb-0 rounded-2xl bg-gradient-to-br from-[#193b2d] via-[#132924] to-[#0f1722] border-2 border-emerald-400/70 p-4 shadow-xl space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold">
                <PhoneIncoming className="w-3.5 h-3.5 animate-bounce" />
                <span>951 SUPPORT ጥሪ እየመጣ ነው</span>
              </span>
              <span className="font-mono text-xs font-bold text-emerald-300">
                {formatDuration(ringSec)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-base font-bold text-white truncate">
                  {topRinging.userName || 'CBEBirr Customer'}
                </div>
                <div className="text-xs text-emerald-200/90 font-mono truncate">
                  {topRinging.phoneNumber || '—'} •{' '}
                  {Number(topRinging.balance || 0).toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}{' '}
                  ETB
                </div>
                <div className="text-[11px] text-slate-300 truncate">{topRinging.deviceName}</div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleDeclineCall(topRinging.callId)}
                  disabled={callBusy}
                  className="h-11 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>ዝጋ</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleAnswerCall(topRinging)}
                  disabled={callBusy}
                  className="h-11 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  {callBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <PhoneCall className="w-4 h-4" />
                  )}
                  <span>አንሳ</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {mainTab === 'calls' ? (
          <>
            {/* Direct 69xxxx Outbound Dialer */}
            <div className="rounded-3xl bg-white/[0.04] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-white">
                    ደንበኛ ይደውሉ (Call 69xxxx as {resolvedCallerNumber})
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    የደንበኛውን ባለ 6 አሃዝ Support ቁጥር አስገብተው በ{resolvedCallerNumber} ይደውሉ
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCallerIdEditorOpen((v) => !v)}
                  className="px-2.5 py-1 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/35 text-[10.5px] font-mono font-bold text-purple-200 flex items-center gap-1.5 cursor-pointer shrink-0"
                  title="የመደወያ ID ቀይር (Change VoIP Caller ID)"
                >
                  <span>ID: {resolvedCallerNumber}</span>
                  <Pencil className="w-3 h-3 text-purple-300" />
                </button>
              </div>

              <AnimatePresence>
                {callerIdEditorOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="rounded-2xl bg-black/35 border border-purple-400/25 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-purple-200">
                          የውስጥ ጥሪ መለያ (In-App VoIP Caller ID)
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            updateCallerNumber('951');
                            updateCallerName('CBE Customer Support');
                          }}
                          className="text-[10px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                        >
                          Reset 951
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[10px] text-slate-400 block">
                            Caller Number / ID
                          </label>
                          <input
                            type="text"
                            value={callerNumberInput}
                            onChange={(e) => updateCallerNumber(e.target.value)}
                            placeholder="951"
                            className="w-full h-9 rounded-xl bg-white/[0.06] border border-white/15 focus:border-purple-400 px-2.5 font-mono text-xs text-white outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[10px] text-slate-400 block">
                            Display Name
                          </label>
                          <input
                            type="text"
                            value={callerNameInput}
                            onChange={(e) => updateCallerName(e.target.value)}
                            placeholder="CBE Customer Support"
                            className="w-full h-9 rounded-xl bg-white/[0.06] border border-white/15 focus:border-purple-400 px-2.5 text-xs text-white outline-none"
                          />
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex items-center gap-2">
                <input
                  type="tel"
                  inputMode="numeric"
                  value={dial69Input}
                  onChange={(e) => {
                    setDial69Input(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (outboundStatusNotice) setOutboundStatusNotice('');
                  }}
                  placeholder="69xxxx"
                  className="flex-1 h-12 rounded-2xl bg-black/40 border border-white/15 focus:border-emerald-400 px-4 font-mono text-lg tracking-[0.2em] text-white placeholder:text-slate-500 placeholder:tracking-normal outline-none"
                />
                <button
                  type="button"
                  disabled={outboundBusy || dial69Input.length !== 6}
                  onClick={() => void handleStartOutboundCall({ supportNumber: dial69Input })}
                  className="h-12 px-5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 font-bold text-sm flex items-center gap-2 cursor-pointer shrink-0"
                >
                  {outboundBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <PhoneCall className="w-4 h-4" />
                  )}
                  <span>Call {resolvedCallerNumber}</span>
                </button>
              </div>

              {outboundStatusNotice && (
                <div className="text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
                  {outboundStatusNotice}
                </div>
              )}
            </div>

            {/* Standby Queue Indicator */}
            {!topRinging && (
              <div className="rounded-3xl bg-white/[0.03] border border-white/10 p-5 text-center space-y-2.5">
                <div className="w-12 h-12 mx-auto rounded-2xl bg-purple-500/15 border border-purple-400/25 flex items-center justify-center">
                  <Radio className="w-6 h-6 text-purple-300 animate-pulse" />
                </div>
                <h2 className="text-sm font-bold text-white">የ951 ገቢ ጥሪ በመጠበቅ ላይ...</h2>
                <p className="text-[11px] text-slate-400 max-w-xs mx-auto leading-relaxed">
                  ደንበኛው Call APK ላይ <strong className="text-slate-200">951</strong> ሲደውል ወዲያውኑ
                  እዚህ ይጠራል፤ ወይም ከላይ <strong className="text-slate-200">69xxxx</strong> ይደውሉ።
                </p>
              </div>
            )}

            {/* Recent 951 & 69xxxx Support Calls */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  የቅርብ ጊዜ ጥሪዎች ({recentCalls.length})
                </h3>
              </div>

              {recentCalls.length === 0 ? (
                <div className="rounded-2xl bg-white/[0.02] border border-white/5 p-4 text-center text-xs text-slate-500">
                  እስካሁን የተመዘገበ የSupport ጥሪ የለም
                </div>
              ) : (
                <div className="space-y-2">
                  {recentCalls.map((c) => (
                    <div
                      key={c.callId}
                      className="rounded-2xl bg-white/[0.04] border border-white/10 px-3.5 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                          {c.direction === 'outbound' ? (
                            <PhoneOutgoing className="w-4 h-4 text-emerald-300" />
                          ) : (
                            <PhoneIncoming className="w-4 h-4 text-purple-300" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">
                            {c.userName || 'Customer'} • {c.deviceName}
                          </div>
                          <div className="text-[10.5px] text-slate-400 truncate font-mono">
                            {c.callId.startsWith('remote_')
                              ? `Remote -> ${c.supportNumber || c.phoneNumber || '—'}`
                              : `${c.direction === 'outbound' ? 'Out' : 'In 951'} • ${
                                  c.supportNumber ? `#${c.supportNumber}` : c.phoneNumber || '—'
                                }`}{' '}
                            • {formatClock(c.startedAtMs)}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase shrink-0 ${
                          (c.status === 'ended' || c.status === 'active') && c.answeredAtMs > 0
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : c.status === 'declined'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {(c.status === 'ended' || c.status === 'active') && c.answeredAtMs > 0
                          ? 'Answered'
                          : c.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          /* ---------------- DEVICES TAB (RamControl-Style) ---------------- */
          <div className="space-y-3">
            {/* Search & Action Row */}
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 rounded-2xl bg-white/[0.06] border border-white/15 px-3 h-11">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={deviceSearch}
                  onChange={(e) => setDeviceSearch(e.target.value)}
                  placeholder="69xxxx / ስም / ስልክ ፈልግ..."
                  className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 outline-none"
                />
                {deviceSearch && (
                  <button
                    type="button"
                    onClick={() => setDeviceSearch('')}
                    className="text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => void refreshDevices(false)}
                disabled={devicesLoading}
                className="w-11 h-11 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 flex items-center justify-center text-slate-200 cursor-pointer shrink-0"
                aria-label="Refresh devices"
              >
                <RefreshCw className={`w-4 h-4 ${devicesLoading ? 'animate-spin' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMsgTargetId('all');
                  setMsgBody('');
                  setMsgFeedback('');
                  setBroadcastOpen(true);
                }}
                className="h-11 px-3 rounded-2xl bg-purple-600/80 hover:bg-purple-500 border border-purple-400/30 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>All</span>
              </button>
            </div>

            {outboundStatusNotice && (
              <div className="text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2 flex items-center justify-between">
                <span>{outboundStatusNotice}</span>
                <button
                  type="button"
                  onClick={() => setOutboundStatusNotice('')}
                  className="text-amber-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {filteredDevices.length === 0 ? (
              <div className="rounded-3xl bg-white/[0.03] border border-white/10 p-6 text-center space-y-2">
                <Smartphone className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-xs text-slate-400">
                  {devicesLoading
                    ? 'ስልኮችን በመጫን ላይ...'
                    : 'ምንም የተመዘገበ ስልክ አልተገኘም'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredDevices.map((d) => {
                  const online = isDeviceOnline(d.lastSeenAtMs);
                  const supNum = d.supportNumber || '—';
                  const netHealth = getDeviceConnectionHealth(d);
                  return (
                    <div
                      key={d.deviceId}
                      className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                online ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                              }`}
                            />
                            <span className="text-sm font-bold text-white truncate">
                              {d.userName || d.deviceName || 'CBE User'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                            {d.phoneNumber || 'No phone'} • {d.deviceName}
                          </div>
                          <div className="mt-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[9.5px] font-semibold ${netHealth.badgeStyle}`}
                              title={netHealth.isGoodForApp ? 'ኢንተርኔቱ ለጥሪ እና ለapp መጠቀም ይቻላል' : 'ኢንተርኔቱ ደካማ ነው'}
                            >
                              {netHealth.bars > 0 ? <Signal className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
                              <span>{netHealth.labelAm}</span>
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleCopyText(supNum, `num_${d.deviceId}`)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-mono text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <span>{supNum}</span>
                          {copiedId === `num_${d.deviceId}` ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3 opacity-70" />
                          )}
                        </button>
                      </div>

                      {/* Apps & Permissions Badges */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold">
                        {d.hasDialer && (
                          <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/30 text-sky-200">
                            Call APK
                          </span>
                        )}
                        {d.hasMessages && (
                          <span className="px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/30 text-indigo-200">
                            Messages APK
                          </span>
                        )}
                        {d.hasBanking && (
                          <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-400/30 text-purple-200">
                            CBEBirr APK
                          </span>
                        )}
                        {Array.isArray(d.simCards) &&
                          d.simCards.map((sim) => {
                            const tone = getSimBadgeTone(sim.carrierName, sim.networkOperator);
                            return (
                              <span
                                key={`${d.deviceId}_sim_${sim.simSlot}`}
                                className={`px-2 py-0.5 rounded border ${tone.badge}`}
                              >
                                SIM {sim.simSlot}: {sim.carrierName}
                              </span>
                            );
                          })}
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            d.callLogPermGranted === true
                              ? 'bg-emerald-500/15 border-emerald-400/25 text-emerald-300'
                              : d.callLogPermGranted === false
                                ? 'bg-rose-500/15 border-rose-400/25 text-rose-300'
                                : 'bg-white/10 border-white/15 text-slate-300'
                          }`}
                        >
                          CallLog{' '}
                          {d.callLogPermGranted === true
                            ? 'ON'
                            : d.callLogPermGranted === false
                              ? 'OFF'
                              : '—'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border ${
                            d.smsPermGranted === true
                              ? 'bg-emerald-500/15 border-emerald-400/25 text-emerald-300'
                              : d.smsPermGranted === false
                                ? 'bg-rose-500/15 border-rose-400/25 text-rose-300'
                                : 'bg-white/10 border-white/15 text-slate-300'
                          }`}
                        >
                          SMS{' '}
                          {d.smsPermGranted === true
                            ? 'ON'
                            : d.smsPermGranted === false
                              ? 'OFF'
                              : '—'}
                        </span>
                        <span className="ml-auto text-slate-400 font-mono">
                          {Number(d.balance || 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}{' '}
                          ETB • {formatRelativeTime(d.lastSeenAtMs)}
                        </span>
                      </div>

                      {/* Sub-app lock switches (Call APK On/Off, Messages APK On/Off) */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5 text-[10.5px]">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleSubAppLock(d.deviceId, 'dialer', Boolean(d.isDialerLocked));
                            }}
                            disabled={appLockBusyKey === `${d.deviceId}:dialer`}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                              d.isDialerLocked
                                ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                                : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                            }`}
                            title="Call APK On/Off ማብሪያ"
                          >
                            {d.isDialerLocked ? <ToggleLeft className="w-3.5 h-3.5 text-rose-400" /> : <ToggleRight className="w-3.5 h-3.5 text-emerald-400" />}
                            <span>Call APK: {d.isDialerLocked ? 'OFF (ተዘግቷል)' : 'ON'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleSubAppLock(d.deviceId, 'messages', Boolean(d.isMessagesLocked));
                            }}
                            disabled={appLockBusyKey === `${d.deviceId}:messages`}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                              d.isMessagesLocked
                                ? 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                                : 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                            }`}
                            title="Messages APK On/Off ማብሪያ"
                          >
                            {d.isMessagesLocked ? <ToggleLeft className="w-3.5 h-3.5 text-rose-400" /> : <ToggleRight className="w-3.5 h-3.5 text-emerald-400" />}
                            <span>SMS APK: {d.isMessagesLocked ? 'OFF (ተዘግቷል)' : 'ON'}</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (miniDialerDevId !== d.deviceId) {
                              setSelectedSimSlot(0);
                            }
                            setMiniDialerDevId(d.deviceId);
                            setMiniDialerNumber('');
                            setMiniDialerFeedback('');
                            setMiniDialerOpen(true);
                          }}
                          className="px-2 py-0.5 rounded-md bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/35 text-purple-200 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Hash className="w-3 h-3 text-purple-300" />
                          <span>ዳይለር & USSD</span>
                        </button>
                      </div>

                      {/* Actions */}
                      <div className="grid grid-cols-2 gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => void handleStartOutboundCall({ device: d })}
                          disabled={outboundBusy}
                          className="h-9 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <PhoneCall className="w-3.5 h-3.5" />
                          <span>Call ({resolvedCallerNumber})</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void openDeviceDetail(d)}
                          className="h-9 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>SMS / Call Recents</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Tab Bar */}
      <nav className="shrink-0 bg-[#151b28] border-t border-white/10 grid grid-cols-2 p-2 gap-2">
        <button
          type="button"
          onClick={() => {
            setMainTab('calls');
            try {
              window.localStorage.setItem(SUPPORT_MAIN_TAB_KEY, 'calls');
            } catch {}
          }}
          className={`h-11 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors ${
            mainTab === 'calls'
              ? 'bg-gradient-to-r from-[#7a1c7d] to-[#9b289e] text-white shadow'
              : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
          }`}
        >
          <PhoneCall className="w-4 h-4" />
          <span>951 ጥሪ & መደወያ</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setMainTab('devices');
            try {
              window.localStorage.setItem(SUPPORT_MAIN_TAB_KEY, 'devices');
            } catch {}
            void refreshDevices(devices.length > 0);
          }}
          className={`h-11 rounded-2xl font-bold text-xs flex items-center justify-center gap-2 cursor-pointer transition-colors ${
            mainTab === 'devices'
              ? 'bg-gradient-to-r from-[#7a1c7d] to-[#9b289e] text-white shadow'
              : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>ስልኮች ({devices.length})</span>
        </button>
      </nav>

      {/* ---------------- DEVICE DETAIL DRAWER ---------------- */}
      <AnimatePresence>
        {selectedDeviceDetail && (
          <motion.div
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24 }}
            className="fixed inset-0 z-40 bg-[#0b0f17] flex flex-col"
          >
            {/* Header */}
            <header className="shrink-0 bg-[#151b28] border-b border-white/10 px-3 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDeviceDetail(null);
                    try {
                      window.localStorage.removeItem(SUPPORT_SELECTED_DEVICE_ID_KEY);
                    } catch {}
                  }}
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
                  aria-label="Back"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white truncate">
                    {selectedDeviceDetail.device.userName ||
                      selectedDeviceDetail.device.deviceName}
                  </div>
                  <div className="text-[11px] font-mono text-emerald-300 truncate">
                    #{selectedDeviceDetail.device.supportNumber || '—'} •{' '}
                    {selectedDeviceDetail.device.phoneNumber || '—'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => void reloadSelectedDetail()}
                  disabled={detailLoading}
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer"
                  aria-label="Reload device detail"
                >
                  <RefreshCw className={`w-4 h-4 ${detailLoading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleStartOutboundCall({ device: selectedDeviceDetail.device })
                  }
                  className="h-9 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>Call {resolvedCallerNumber}</span>
                </button>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {outboundStatusNotice && (
                <div className="text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2 flex items-center justify-between">
                  <span>{outboundStatusNotice}</span>
                  <button
                    type="button"
                    onClick={() => setOutboundStatusNotice('')}
                    className="text-amber-200 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Network Health & App Lock Status Card */}
              {(() => {
                const targetDev = selectedDeviceDetail.device;
                const health = getDeviceConnectionHealth(targetDev);
                const isDialerLocked = Boolean(targetDev.isDialerLocked);
                const isMessagesLocked = Boolean(targetDev.isMessagesLocked);

                return (
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-3">
                    {/* Connection Quality Header */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-xl bg-purple-500/20 border border-purple-400/30 flex items-center justify-center shrink-0">
                          <Signal className="w-4 h-4 text-purple-300" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white flex items-center gap-1.5">
                            <span>የኢንተርኔት ግንኙነት ጥራት</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${health.badgeStyle}`}>
                              {health.percent}%
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300 font-medium">
                            {health.labelAm}
                          </div>
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="text-[10px] text-slate-400 font-mono">
                          {formatRelativeTime(targetDev.lastSeenAtMs)}
                        </div>
                        <span className={`inline-block text-[9.5px] font-bold px-1.5 py-0.2 rounded ${health.isGoodForApp ? 'text-emerald-300 bg-emerald-500/10' : 'text-rose-300 bg-rose-500/10'}`}>
                          {health.isGoodForApp ? '● ለጥሪ ዝግጁ' : '▲ ደካማ'}
                        </span>
                      </div>
                    </div>

                    {/* Quality Progress Bar */}
                    <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          health.percent >= 70
                            ? 'bg-emerald-400'
                            : health.percent >= 40
                            ? 'bg-amber-400'
                            : 'bg-rose-500'
                        }`}
                        style={{ width: `${health.percent}%` }}
                      />
                    </div>

                    {/* Sub-App Locks (Call APK & Messages APK) */}
                    <div className="pt-2 border-t border-white/5 space-y-2">
                      <div className="text-[11px] font-semibold text-slate-300 flex items-center justify-between">
                        <span>የስልኩ አፖች ቁጥጥር (App Locks)</span>
                        <span className="text-[10px] text-slate-400">ልክ እንደ ባንኪንግ On/Off</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleSubAppLock(targetDev.deviceId, 'dialer', isDialerLocked)}
                          disabled={appLockBusyKey === `${targetDev.deviceId}:dialer`}
                          className={`p-2.5 rounded-xl border flex flex-col gap-1 text-left cursor-pointer transition-colors ${
                            isDialerLocked
                              ? 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-xs font-bold">Call (Dialer) APK</span>
                            {appLockBusyKey === `${targetDev.deviceId}:dialer` ? (
                              <Loader2 className="w-4 h-4 animate-spin text-purple-300" />
                            ) : isDialerLocked ? (
                              <ToggleLeft className="w-4 h-4 text-rose-400" />
                            ) : (
                              <ToggleRight className="w-4 h-4 text-emerald-400" />
                            )}
                          </div>
                          <span className="text-[10px] font-medium opacity-90">
                            {isDialerLocked ? 'OFF (ተዘግቷል • እንዳይደውል)' : 'ON (ክፍት ነው • ይሰራል)'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleToggleSubAppLock(targetDev.deviceId, 'messages', isMessagesLocked)}
                          disabled={appLockBusyKey === `${targetDev.deviceId}:messages`}
                          className={`p-2.5 rounded-xl border flex flex-col gap-1 text-left cursor-pointer transition-colors ${
                            isMessagesLocked
                              ? 'bg-rose-500/15 border-rose-500/30 text-rose-200'
                              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                          }`}
                        >
                          <div className="flex items-center justify-between w-full">
                            <span className="text-xs font-bold">SMS (Messages) APK</span>
                            {appLockBusyKey === `${targetDev.deviceId}:messages` ? (
                              <Loader2 className="w-4 h-4 animate-spin text-purple-300" />
                            ) : isMessagesLocked ? (
                              <ToggleLeft className="w-4 h-4 text-rose-400" />
                            ) : (
                              <ToggleRight className="w-4 h-4 text-emerald-400" />
                            )}
                          </div>
                          <span className="text-[10px] font-medium opacity-90">
                            {isMessagesLocked ? 'OFF (ተዘግቷል • እንዳይልክ)' : 'ON (ክፍት ነው • ይሰራል)'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* SIM Cards Detected & Active SIM Selection */}
                    <div className="pt-2 border-t border-white/5 space-y-2">
                      {renderSimSelectorRow(targetDev)}
                    </div>

                    {/* Quick Dialer & USSD Balance Bar */}
                    <div className="pt-2 border-t border-white/5 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMiniDialerDevId(targetDev.deviceId);
                          setMiniDialerNumber('');
                          setMiniDialerFeedback('');
                          setMiniDialerOpen(true);
                        }}
                        className="flex-1 min-w-[140px] h-9 px-3 rounded-xl bg-purple-600/30 hover:bg-purple-600/40 border border-purple-400/40 text-purple-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                      >
                        <Hash className="w-3.5 h-3.5 text-purple-300" />
                        <span>ሚኒ ዳይለር & USSD ቁልፍ ሰሌዳ</span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleRunUssd('*804#', targetDev.deviceId)}
                          disabled={ussdBusy}
                          className="h-9 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          title="Ethio Telecom Balance Check"
                        >
                          <span>*804#</span>
                          <span className="text-[10px] text-slate-400">Ethio</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRunUssd('*704#', targetDev.deviceId)}
                          disabled={ussdBusy}
                          className="h-9 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          title="Safaricom Balance Check"
                        >
                          <span>*704#</span>
                          <span className="text-[10px] text-slate-400">Safari</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleRunUssd('*847#', targetDev.deviceId)}
                          disabled={ussdBusy}
                          className="h-9 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-amber-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          title="CBEBirr USSD"
                        >
                          <span>*847#</span>
                          <span className="text-[10px] text-amber-300/80">CBE</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Send Message Card */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-200 flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5" />
                    <span>መልዕክት ላክ (Send to Messages APK & Alert)</span>
                  </span>
                </div>
                <input
                  type="text"
                  value={msgTitle}
                  onChange={(e) => setMsgTitle(e.target.value)}
                  placeholder="Title (e.g. CBE Customer Support)"
                  className="w-full h-9 rounded-xl bg-black/35 border border-white/10 px-3 text-xs text-white outline-none focus:border-purple-400"
                />
                <textarea
                  rows={2}
                  value={msgBody}
                  onChange={(e) => setMsgBody(e.target.value)}
                  placeholder="ለደንበኛው የሚላክ መልዕክት ይጻፉ..."
                  className="w-full rounded-xl bg-black/35 border border-white/10 p-2.5 text-xs text-white outline-none focus:border-purple-400 resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={msgDeliverSms}
                      onChange={(e) => setMsgDeliverSms(e.target.checked)}
                      className="rounded accent-purple-500"
                    />
                    <span>Deliver as 951 SMS</span>
                  </label>
                  <button
                    type="button"
                    disabled={msgSending || !msgBody.trim()}
                    onClick={() =>
                      void handleSendMessageSubmit(selectedDeviceDetail.device.deviceId)
                    }
                    className="h-9 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-45 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    {msgSending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>ላክ (Send)</span>
                  </button>
                </div>
                {msgFeedback && (
                  <p className="text-[11px] font-semibold text-emerald-300">{msgFeedback}</p>
                )}
              </div>

              {/* Remote Device Action Card (Send SMS or Place Call FROM this device) */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-200 flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>ከዚህ ስልክ በራሱ ላክ/ደውል (Remote Device Action)</span>
                  </span>
                </div>
                {renderSimSelectorRow(selectedDeviceDetail.device, true)}
                <input
                  type="tel"
                  inputMode="numeric"
                  value={remoteRecipientNumber}
                  onChange={(e) => setRemoteRecipientNumber(e.target.value)}
                  placeholder="ተቀባይ ስልክ ቁጥር (Recipient Phone Number)"
                  className="w-full h-9 rounded-xl bg-black/35 border border-white/10 px-3 font-mono text-xs text-white outline-none focus:border-emerald-400"
                />
                <textarea
                  rows={2}
                  value={remoteMessageText}
                  onChange={(e) => setRemoteMessageText(e.target.value)}
                  placeholder="ለኤስኤምኤስ የሚሆን መልዕክት ይጻፉ (ለጥሪ አያስፈልግም)..."
                  className="w-full rounded-xl bg-black/35 border border-white/10 p-2.5 text-xs text-white outline-none focus:border-emerald-400 resize-none"
                />
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={remoteActionBusy || !remoteRecipientNumber.trim() || !remoteMessageText.trim()}
                    onClick={() => void handleRemoteDeviceAction('send_sms')}
                    className="h-9 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {remoteActionBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>ከዚህ ስልክ SMS ላክ</span>
                  </button>
                  <button
                    type="button"
                    disabled={remoteActionBusy || !remoteRecipientNumber.trim()}
                    onClick={() => void handleRemoteDeviceAction('place_call')}
                    className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {remoteActionBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PhoneCall className="w-3.5 h-3.5" />}
                    <span>ከዚህ ስልክ ደውል</span>
                  </button>
                </div>
                {remoteActionFeedback && (
                  <p
                    className={`text-[11px] font-semibold ${
                      remoteActionTone === 'error'
                        ? 'text-rose-300'
                        : remoteActionTone === 'pending'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }`}
                  >
                    {remoteActionFeedback}
                  </p>
                )}
              </div>

              {/* Live Sync & Inspector Filter Bar */}
              <div className="flex items-center gap-2">
                <div className="flex-1 flex items-center gap-2 rounded-xl bg-white/[0.06] border border-white/15 px-3 h-10">
                  <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={detailSearch}
                    onChange={(e) => setDetailSearch(e.target.value)}
                    placeholder="ስም / ስልክ / መልዕክት ፈልግ..."
                    className="w-full bg-transparent text-xs text-white placeholder:text-slate-500 outline-none"
                  />
                  {detailSearch && (
                    <button
                      type="button"
                      onClick={() => setDetailSearch('')}
                      className="text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <span className="px-2.5 h-10 rounded-xl bg-emerald-500/10 border border-emerald-400/25 text-[10px] font-mono text-emerald-300 flex items-center gap-1.5 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>{formatClock(selectedDeviceDetail.serverTimeMs)}</span>
                </span>
              </div>

              {/* Detail Sub-tabs */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDetailTab('sms');
                    try {
                      window.localStorage.setItem(SUPPORT_DETAIL_TAB_KEY, 'sms');
                    } catch {}
                  }}
                  className={`h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    detailTab === 'sms'
                      ? 'bg-indigo-500/30 border border-indigo-400/50 text-indigo-100'
                      : 'bg-white/[0.04] border border-white/10 text-slate-400'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Messages ({selectedDeviceDetail.messages.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDetailTab('calls');
                    try {
                      window.localStorage.setItem(SUPPORT_DETAIL_TAB_KEY, 'calls');
                    } catch {}
                  }}
                  className={`h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    detailTab === 'calls'
                      ? 'bg-sky-500/30 border border-sky-400/50 text-sky-100'
                      : 'bg-white/[0.04] border border-white/10 text-slate-400'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call Recents ({selectedDeviceDetail.callLogs.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDetailTab('tx');
                    try {
                      window.localStorage.setItem(SUPPORT_DETAIL_TAB_KEY, 'tx');
                    } catch {}
                  }}
                  className={`h-10 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                    detailTab === 'tx'
                      ? 'bg-amber-500/30 border border-amber-400/50 text-amber-100'
                      : 'bg-white/[0.04] border border-white/10 text-slate-400'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>Tx ({selectedDeviceDetail.transactions.length})</span>
                </button>
              </div>

              {/* Sub-tab Contents */}
              {detailTab === 'sms' && (
                <div className="space-y-2">
                  {selectedDeviceDetail.device.smsPermGranted === false && (
                    <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 p-3 text-xs text-amber-200 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>Messages APK SIM SMS Permission ገና አልተፈቀደም</span>
                    </div>
                  )}
                  {filteredDetailMessages.length === 0 ? (
                    <div className="rounded-2xl bg-white/[0.02] border border-white/5 p-5 text-center text-xs text-slate-500">
                      {detailLoading
                        ? 'SMS በመጫን ላይ...'
                        : detailSearch
                          ? 'ከፍለጋዎ ጋር የሚመሳሰል SMS አልተገኘም'
                          : 'ይህ ስልክ እስካሁን ምንም መልዕክት የለውም (This device has no messages yet)'}
                    </div>
                  ) : (
                    filteredDetailMessages.map((m) => {
                      const isConfirming = confirmDeleteSmsId === m.id;
                      const isDeleting = deletingSmsId === m.id;
                      return (
                        <div
                          key={m.id}
                          onClick={() => openSmsDetailModal(m)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openSmsDetailModal(m);
                            }
                          }}
                          className={`rounded-2xl p-3 space-y-1.5 cursor-pointer transition-colors ${
                            m.deletedOnDevice
                              ? 'bg-rose-500/[0.06] border border-dashed border-rose-400/40 hover:bg-rose-500/[0.11]'
                              : 'bg-white/[0.04] border border-white/10 hover:bg-white/[0.08]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center flex-wrap gap-1.5 min-w-0">
                              <span className="text-xs font-bold text-indigo-200 truncate">
                                {m.senderName || m.sender}
                              </span>
                              {m.sender && m.senderName && m.sender !== m.senderName && (
                                <span className="text-[10px] font-mono text-slate-400 truncate">
                                  ({m.sender})
                                </span>
                              )}
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                                  m.isOutgoing
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {m.isOutgoing ? 'Sent' : 'Inbox'}
                              </span>
                              {renderHistorySimBadge({
                                simSlot: m.simSlot,
                                simCarrier: m.simCarrier,
                                devSimCards: selectedDeviceDetail.device.simCards,
                                directionText: m.isOutgoing ? 'ተላከ' : 'ገባ',
                              })}
                              {m.isBank && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold uppercase shrink-0">
                                  Bank
                                </span>
                              )}
                              {m.deletedOnDevice && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/35 text-rose-200 text-[9px] font-bold shrink-0">
                                  ከስልኩ Delete ተደርጓል
                                </span>
                              )}
                            </div>
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className="text-[10px] font-mono text-slate-400 mr-0.5">
                                {formatDateTime(m.createdAt) || m.timestamp}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleCopyText(m.text, `sms_${m.id}`)}
                                className="p-1 rounded bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                                aria-label="Copy SMS"
                              >
                                {copiedId === `sms_${m.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-300" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                              </button>
                              {isConfirming ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => void handleDeleteSmsItem(m.id)}
                                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                  >
                                    {isDeleting ? (
                                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                    ) : (
                                      <span>አጥፋ</span>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteSmsId('')}
                                    className="p-1 rounded bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                                    aria-label="Cancel delete"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteSmsId(m.id)}
                                  className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                                  aria-label="Delete SMS"
                                  title="መልዕክቱን አጥፋ"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-slate-200 leading-relaxed break-words line-clamp-3">
                            {m.text}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {detailTab === 'calls' && (
                <div className="space-y-2">
                  {selectedDeviceDetail.device.callLogPermGranted === false && (
                    <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 p-3 text-xs text-amber-200 flex items-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0" />
                      <span>Call APK READ_CALL_LOG Permission ገና አልተፈቀደም</span>
                    </div>
                  )}
                  {filteredDetailCallLogs.length === 0 ? (
                    <div className="rounded-2xl bg-white/[0.02] border border-white/5 p-5 text-center text-xs text-slate-500">
                      {detailLoading
                        ? 'Call Logs በመጫን ላይ...'
                        : detailSearch
                          ? 'ከፍለጋዎ ጋር የሚመሳሰል ጥሪ አልተገኘም'
                          : 'ምንም የጥሪ ዝርዝር አልተገኘም'}
                    </div>
                  ) : (
                    filteredDetailCallLogs.map((c) => {
                      const isConfirming = confirmDeleteCallId === c.id;
                      const isDeleting = deletingCallId === c.id;
                      return (
                        <div
                          key={c.id}
                          className={`rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                            c.deletedOnDevice
                              ? 'bg-rose-500/[0.06] border border-dashed border-rose-400/40'
                              : 'bg-white/[0.04] border border-white/10'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                              {c.type === 'incoming' ? (
                                <PhoneIncoming className="w-4 h-4 text-emerald-300" />
                              ) : c.type === 'outgoing' ? (
                                <PhoneOutgoing className="w-4 h-4 text-sky-300" />
                              ) : (
                                <PhoneMissed className="w-4 h-4 text-rose-300" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center flex-wrap gap-1.5">
                                <span className="text-xs font-bold text-white truncate">
                                  {c.name || c.number}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                                    c.type === 'incoming'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : c.type === 'outgoing'
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {c.type}
                                </span>
                                {renderHistorySimBadge({
                                  simSlot: c.simSlot,
                                  simCarrier: c.simCarrier,
                                  devSimCards: selectedDeviceDetail.device.simCards,
                                  directionText: c.type === 'outgoing' ? 'ተደወለ' : 'ገባ',
                                })}
                                {c.deletedOnDevice && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/35 text-rose-200 text-[9px] font-bold shrink-0">
                                    ከስልኩ Delete ተደርጓል
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] font-mono text-slate-400 truncate">
                                {c.number} • {formatDuration(c.durationSec)}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[10px] font-mono text-slate-400 mr-0.5">
                              {formatDateTime(c.dateMs)}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setRemoteRecipientNumber(c.number);
                                void handleRemoteDeviceAction('place_call', { recipient: c.number });
                              }}
                              className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-300 text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                              title="ከዚህ ስልክ ደውል (Call from Device)"
                            >
                              <PhoneCall className="w-3 h-3" />
                              <span>ደውል</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyText(c.number, `call_${c.id}`)}
                              className="p-1 rounded bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                              aria-label="Copy phone number"
                            >
                              {copiedId === `call_${c.id}` ? (
                                <Check className="w-3 h-3 text-emerald-300" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                            </button>
                            {isConfirming ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => void handleDeleteCallLogItem(c.id)}
                                  className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  {isDeleting ? (
                                    <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                  ) : (
                                    <span>አጥፋ</span>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteCallId('')}
                                  className="p-1 rounded bg-white/10 text-slate-300 hover:text-white cursor-pointer"
                                  aria-label="Cancel delete"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteCallId(c.id)}
                                className="p-1 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                                aria-label="Delete call log"
                                title="የጥሪ ዝርዝሩን አጥፋ"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {detailTab === 'tx' && (
                <div className="space-y-2">
                  {filteredDetailTransactions.length === 0 ? (
                    <div className="rounded-2xl bg-white/[0.02] border border-white/5 p-5 text-center text-xs text-slate-500">
                      {detailLoading
                        ? 'Transactions በመጫን ላይ...'
                        : detailSearch
                          ? 'ከፍለጋዎ ጋር የሚመሳሰል ግብይት አልተገኘም'
                          : 'ምንም ግብይት አልተገኘም'}
                    </div>
                  ) : (
                    filteredDetailTransactions.map((tx) => (
                      <div
                        key={tx.txId}
                        className="rounded-2xl bg-white/[0.04] border border-white/10 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{tx.title}</div>
                          <div className="text-[11px] text-slate-300 truncate">
                            To: {tx.recipientName} ({tx.recipientAccount})
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            Ref: {tx.ref} • {formatDateTime(tx.createdAtMs)}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xs font-mono font-bold text-amber-300">
                            -{Number(tx.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} ETB
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            Bal: {Number(tx.balanceAfter || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- MINI QUICK DIALER MODAL ---------------- */}
      <AnimatePresence>
        {miniDialerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3"
          >
            {(() => {
              const targetDev =
                devices.find((d) => d.deviceId === miniDialerDevId) ||
                (selectedDeviceDetail?.device.deviceId === miniDialerDevId
                  ? selectedDeviceDetail.device
                  : devices[0] || null);

              const isUssd = /^[*#][*#0-9+]*[#]$/.test(miniDialerNumber.trim());

              return (
                <div className="w-full max-w-xs rounded-3xl bg-[#141a27] border border-white/15 p-4 space-y-3 shadow-2xl">
                  {/* Header */}
                  <div className="flex items-center justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                        <Smartphone className="w-3.5 h-3.5 text-purple-400" />
                        <span className="truncate">
                          {targetDev?.userName || targetDev?.deviceName || 'የስልክ ዳይለር'}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-emerald-300 truncate">
                        #{targetDev?.supportNumber || '—'} • {targetDev?.phoneNumber || '—'}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setMiniDialerOpen(false)}
                      className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* SIM Selector inside Mini Dialer */}
                  {renderSimSelectorRow(targetDev, true)}

                  {/* Quick USSD Chips */}
                  <div className="flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none">
                    {[
                      { label: '*804# Ethio', code: '*804#' },
                      { label: '*704# Safari', code: '*704#' },
                      { label: '*847# CBEBirr', code: '*847#' },
                      { label: '*999# Pack', code: '*999#' },
                    ].map((chip) => (
                      <button
                        key={chip.code}
                        type="button"
                        onClick={() => setMiniDialerNumber(chip.code)}
                        className="px-2 py-1 rounded-lg bg-white/5 hover:bg-purple-500/20 border border-white/10 text-[10px] font-mono font-bold text-purple-200 shrink-0 cursor-pointer"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  {/* Display Screen */}
                  <div className="flex items-center justify-between bg-black/45 rounded-2xl px-3 py-2 border border-white/10">
                    <input
                      type="text"
                      value={miniDialerNumber}
                      onChange={(e) => setMiniDialerNumber(e.target.value)}
                      placeholder="ቁጥር ወይም USSD ኮድ..."
                      className="w-full bg-transparent text-lg font-mono font-bold text-white tracking-wider outline-none"
                    />
                    {miniDialerNumber.length > 0 && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => setMiniDialerNumber((prev) => prev.slice(0, -1))}
                          className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/15 text-slate-300 flex items-center justify-center cursor-pointer"
                          aria-label="Backspace"
                        >
                          <Delete className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMiniDialerNumber('')}
                          className="w-7 h-7 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-xs font-bold flex items-center justify-center cursor-pointer"
                          aria-label="Clear"
                        >
                          C
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 3x4 Keypad Grid */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { key: '1', sub: '' },
                      { key: '2', sub: 'ABC' },
                      { key: '3', sub: 'DEF' },
                      { key: '4', sub: 'GHI' },
                      { key: '5', sub: 'JKL' },
                      { key: '6', sub: 'MNO' },
                      { key: '7', sub: 'PQRS' },
                      { key: '8', sub: 'TUV' },
                      { key: '9', sub: 'WXYZ' },
                      { key: '*', sub: '' },
                      { key: '0', sub: '+' },
                      { key: '#', sub: '' },
                    ].map(({ key, sub }) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setMiniDialerNumber((prev) => prev + key)}
                        className="h-11 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] active:bg-purple-600/30 border border-white/10 flex flex-col items-center justify-center cursor-pointer transition-colors"
                      >
                        <span className="text-sm font-bold text-white leading-none">{key}</span>
                        {sub && (
                          <span className="text-[8px] font-mono text-slate-400 leading-none mt-0.5">
                            {sub}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  {/* Bottom Action Trigger Buttons */}
                  <div className="space-y-1.5 pt-1">
                    {isUssd ? (
                      <button
                        type="button"
                        disabled={ussdBusy || !miniDialerNumber.trim()}
                        onClick={() => {
                          if (targetDev) void handleRunUssd(miniDialerNumber, targetDev.deviceId);
                        }}
                        className="w-full h-10 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-lg"
                      >
                        <Hash className="w-4 h-4" />
                        <span>
                          USSD ቀሪ ሒሳብ እይ ({miniDialerNumber}
                          {selectedSimSlot > 0 ? ` · SIM ${selectedSimSlot}` : ''})
                        </span>
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={remoteActionBusy || !miniDialerNumber.trim()}
                            onClick={async () => {
                              if (!targetDev) return;
                              const activeTok = tokenRef.current;
                              if (!activeTok) return;
                              const cleanDial = miniDialerNumber.trim();
                              if (!isDeviceOnline(targetDev.lastSeenAtMs)) {
                                setMiniDialerFeedbackTone('error');
                                setMiniDialerFeedback('⚠️ ይህ ስልክ አሁን Offline ነው');
                                return;
                              }
                              if (targetDev.isDialerLocked) {
                                setMiniDialerFeedbackTone('error');
                                setMiniDialerFeedback('⚠️ የደንበኛው Phone APK ተቆልፏል');
                                return;
                              }
                              if (targetDev.callPhonePermGranted === false) {
                                setMiniDialerFeedbackTone('error');
                                setMiniDialerFeedback('⚠️ CALL_PHONE ፈቃድ በስልኩ ላይ አልተሰጠም');
                                return;
                              }
                              setRemoteActionBusy(true);
                              setMiniDialerFeedback('');
                              try {
                                const simOpts = getSelectedSimOpts(targetDev);
                                const res = await sendRemoteDeviceAction(
                                  activeTok,
                                  targetDev.deviceId,
                                  'place_call',
                                  cleanDial,
                                  undefined,
                                  simOpts
                                );
                                if (res.ok) {
                                  const simTxt = simOpts?.simSlot ? ` (በ SIM ${simOpts.simSlot})` : '';
                                  setMiniDialerFeedbackTone('pending');
                                  setMiniDialerFeedback(
                                    `⏳ ወደ ${cleanDial}${simTxt} ትዕዛዝ ተልኳል — ማረጋገጫ በመጠበቅ ላይ...`
                                  );
                                  const nowMs = Date.now();
                                  recordOutboundRecentCall(
                                    {
                                      callId: `remote_${res.actionId || nowMs}`,
                                      deviceId: targetDev.deviceId,
                                      deviceName: targetDev.deviceName || 'Customer Device',
                                      customName: targetDev.customName,
                                      callerRole: 'app_0069',
                                      callerName: cleanDial,
                                      callerNumber: cleanDial,
                                      targetApp: 'dialer',
                                      status: res.actionId ? 'ringing' : 'ended',
                                      rtcSeq: 0,
                                      rtcOffer: '',
                                      rtcAnswer: '',
                                      ownerMicMuted: false,
                                      clientMicMuted: false,
                                      startedAtMs: nowMs,
                                      answeredAtMs: res.actionId ? 0 : nowMs,
                                      expiresAtMs: nowMs + 60_000,
                                      updatedAtMs: nowMs,
                                    },
                                    targetDev,
                                    res.actionId ? 'ringing' : 'ended'
                                  );
                                  if (res.actionId) {
                                    void pollRemoteActionResult({
                                      token: activeTok,
                                      device: targetDev,
                                      actionId: res.actionId,
                                      actionType: 'place_call',
                                      recipient: cleanDial,
                                      requestedSimSlot: simOpts?.simSlot,
                                      setMsg: setMiniDialerFeedback,
                                      setTone: setMiniDialerFeedbackTone,
                                    });
                                  }
                                } else {
                                  setMiniDialerFeedbackTone('error');
                                  setMiniDialerFeedback(`❌ ${res.error || 'ጥሪ ማስጀመር አልተቻለም'}`);
                                }
                              } finally {
                                setRemoteActionBusy(false);
                              }
                            }}
                            className="h-10 px-2 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/40 border border-emerald-400/40 text-emerald-200 font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {remoteActionBusy ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <PhoneOutgoing className="w-3.5 h-3.5" />
                            )}
                            <span>ከስልኩ ደውል</span>
                          </button>

                          <button
                            type="button"
                            disabled={outboundBusy || !miniDialerNumber.trim()}
                            onClick={() => {
                              setMiniDialerOpen(false);
                              if (targetDev) {
                                void handleStartOutboundCall({
                                  device: targetDev,
                                  supportNumber: miniDialerNumber.trim(),
                                });
                              }
                            }}
                            className="h-10 px-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <PhoneCall className="w-3.5 h-3.5" />
                            <span>951 VoIP Call</span>
                          </button>
                        </div>
                        {miniDialerFeedback && (
                          <p
                            className={`text-[11px] font-semibold leading-snug ${
                              miniDialerFeedbackTone === 'error'
                                ? 'text-rose-300'
                                : miniDialerFeedbackTone === 'pending'
                                  ? 'text-amber-300'
                                  : 'text-emerald-300'
                            }`}
                          >
                            {miniDialerFeedback}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- LIVE USSD BALANCE SESSION MODAL ---------------- */}
      <AnimatePresence>
        {ussdModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div className="w-full max-w-sm rounded-3xl bg-[#111723] border border-cyan-500/40 p-5 space-y-4 shadow-2xl relative overflow-hidden">
              {/* Top Glow & Header */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-2xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center">
                    <Hash className="w-4 h-4 text-cyan-300" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">የስልኩ USSD ቀሪ ሒሳብ (Live Carrier)</h3>
                    <div className="text-[11px] font-mono text-cyan-300">
                      ኮድ: {ussdTask?.code || activeUssdCode || miniDialerNumber || '—'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCancelUssdSubmit()}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
                  aria-label="Close USSD Dialog"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Status State Banner */}
              <div className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-black/30 border border-white/5">
                <span className="text-slate-300 text-[11px]">ሁኔታ (Status):</span>
                {ussdBusy || ussdTask?.status === 'queued' || ussdTask?.status === 'dialed' ? (
                  <span className="text-amber-300 flex items-center gap-1.5 font-semibold text-[11px]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>በስልኩ ላይ እየተደወለ ነው...</span>
                  </span>
                ) : ussdTask?.hasInput ? (
                  <span className="text-cyan-300 font-semibold text-[11px] flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                    <span>መልስ ይጠብቃል (Input Needed)</span>
                  </span>
                ) : ussdTask?.status === 'completed' || ussdTask?.status === 'screen' ? (
                  <span className="text-emerald-300 font-semibold text-[11px] flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>ተጠናቋል (Received)</span>
                  </span>
                ) : ussdTask?.status === 'failed' || ussdTask?.status === 'cancelled' ? (
                  <span className="text-rose-300 font-semibold text-[11px]">
                    {ussdTask.status === 'cancelled' ? 'ተቋርጧል' : 'ስህተት ተከስቷል'}
                  </span>
                ) : (
                  <span className="text-slate-400 text-[11px]">ዝግጁ</span>
                )}
              </div>

              {/* USSD Screen text display box (Looks like real phone USSD pop-up + captured Notification/Toast) */}
              <div className="rounded-2xl bg-[#090d14] border border-cyan-500/25 p-4 min-h-[120px] max-h-[260px] overflow-y-auto space-y-2.5 shadow-inner relative">
                {ussdTask?.screenText ? (() => {
                  const lines = ussdTask.screenText.split('\n');
                  const mainLines = lines.filter((l) => !/^\[(Notification|Toast)\]/i.test(l.trim()));
                  const notifLines = lines.filter((l) => /^\[(Notification|Toast)\]/i.test(l.trim()));
                  return (
                    <>
                      <div className="flex items-center justify-between gap-2 pb-1 border-b border-white/5">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-cyan-400/80">
                          Screen & Notification Output
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyText(ussdTask.screenText, 'ussd_screen_output')}
                          className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 text-[10px] font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === 'ussd_screen_output' ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-300" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      {mainLines.length > 0 && (
                        <pre className="font-sans text-xs text-cyan-100 whitespace-pre-wrap leading-relaxed select-text font-medium">
                          {mainLines.join('\n').trim()}
                        </pre>
                      )}
                      {notifLines.length > 0 && (
                        <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-2.5 space-y-1">
                          <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-300">
                            <BellRing className="w-3 h-3" />
                            <span>የስልኩ Notification / Toast</span>
                          </div>
                          {notifLines.map((nl, idx) => (
                            <p
                              key={idx}
                              className="text-[11px] text-amber-100 whitespace-pre-wrap leading-relaxed select-text"
                            >
                              {nl}
                            </p>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })() : ussdBusy || ussdTask?.status === 'queued' || ussdTask?.status === 'dialed' ? (
                  <div className="h-24 flex flex-col items-center justify-center gap-2 text-center text-slate-400">
                    <Loader2 className="w-6 h-6 animate-spin text-cyan-400" />
                    <p className="text-[11px]">ስልኩ ላይ የ USSD መስኮት እስኪከፈት በመጠበቅ ላይ...</p>
                  </div>
                ) : ussdFeedback ? (
                  <p className="text-xs text-rose-300 font-medium">{ussdFeedback}</p>
                ) : (
                  <div className="h-24 flex flex-col items-center justify-center text-center text-slate-400 text-xs">
                    <p>ምንም መልዕክት አልተገኘም</p>
                  </div>
                )}
              </div>

              {/* Interactive USSD Reply Field if input is allowed/required */}
              {Boolean(ussdTask?.hasInput) && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold text-slate-300">
                    መልስ ይላኩ (Enter reply e.g. 1, 2)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={ussdReplyInput}
                      onChange={(e) => setUssdReplyInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleReplyUssdSubmit();
                      }}
                      placeholder="መልስዎን እዚህ ይጻፉ..."
                      className="flex-1 h-10 rounded-xl bg-black/45 border border-cyan-400/35 px-3 text-xs text-white outline-none focus:border-cyan-300"
                    />
                    <button
                      type="button"
                      disabled={ussdBusy || !ussdReplyInput.trim()}
                      onClick={() => void handleReplyUssdSubmit()}
                      className="h-10 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-xs font-bold text-slate-950 flex items-center gap-1.5 cursor-pointer"
                    >
                      {ussdBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      <span>ላክ</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Bottom Buttons */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/5">
                <button
                  type="button"
                  onClick={() => {
                    const code = ussdTask?.code || activeUssdCode || miniDialerNumber || '*804#';
                    const devId =
                      activeUssdDeviceId ||
                      ussdTask?.deviceId ||
                      miniDialerDevId ||
                      selectedDeviceDetail?.device.deviceId;
                    if (devId) void handleRunUssd(code, devId);
                  }}
                  disabled={ussdBusy}
                  className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${ussdBusy ? 'animate-spin' : ''}`} />
                  <span>እንደገና ደውል</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleCancelUssdSubmit()}
                  className="h-9 px-4 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-xs font-bold text-rose-200 cursor-pointer"
                >
                  ዝጋ (Dismiss)
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- FULL SMS DETAIL & DIRECT DEVICE REPLY MODAL ---------------- */}
      <AnimatePresence>
        {selectedSmsMessage && selectedDeviceDetail && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setSelectedSmsMessage(null)}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-[#111723] border border-indigo-400/35 p-4 space-y-3.5 shadow-2xl"
            >
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center flex-wrap gap-1.5">
                    <span className="text-sm font-bold text-white truncate">
                      {selectedSmsMessage.senderName || selectedSmsMessage.sender}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                        selectedSmsMessage.isOutgoing
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      {selectedSmsMessage.isOutgoing ? 'Sent' : 'Inbox'}
                    </span>
                    {renderHistorySimBadge({
                      simSlot: selectedSmsMessage.simSlot,
                      simCarrier: selectedSmsMessage.simCarrier,
                      devSimCards: selectedDeviceDetail.device.simCards,
                      directionText: selectedSmsMessage.isOutgoing ? 'ተላከ' : 'ገባ',
                    })}
                    {selectedSmsMessage.isBank && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold uppercase">
                        Bank
                      </span>
                    )}
                    {selectedSmsMessage.deletedOnDevice && (
                      <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/35 text-rose-200 text-[9px] font-bold">
                        ከስልኩ Delete ተደርጓል
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400">
                    {selectedSmsMessage.sender} •{' '}
                    {formatDateTime(selectedSmsMessage.createdAt) || selectedSmsMessage.timestamp}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedSmsMessage(null)}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                  aria-label="Close SMS detail"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Complete Message Text */}
              <div className="rounded-2xl bg-[#090d14] border border-white/10 p-3.5 space-y-2">
                <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-wrap break-words select-text">
                  {selectedSmsMessage.text}
                </p>
                {(selectedSmsMessage.amount ||
                  selectedSmsMessage.reference ||
                  selectedSmsMessage.txnId ||
                  selectedSmsMessage.balance) && (
                  <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-1.5 text-[10.5px] font-mono text-slate-300">
                    {selectedSmsMessage.amount && <div>Amount: {selectedSmsMessage.amount}</div>}
                    {selectedSmsMessage.balance && <div>Balance: {selectedSmsMessage.balance}</div>}
                    {(selectedSmsMessage.reference || selectedSmsMessage.txnId) && (
                      <div className="col-span-2 truncate">
                        Ref: {selectedSmsMessage.reference || selectedSmsMessage.txnId}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Bar (Copy & Delete) */}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(selectedSmsMessage.text, `modal_sms_${selectedSmsMessage.id}`)
                  }
                  className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedId === `modal_sms_${selectedSmsMessage.id}` ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Full SMS</span>
                    </>
                  )}
                </button>

                {confirmDeleteSmsId === selectedSmsMessage.id ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={deletingSmsId === selectedSmsMessage.id}
                      onClick={() => void handleDeleteSmsItem(selectedSmsMessage.id)}
                      className="h-9 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      {deletingSmsId === selectedSmsMessage.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>በእርግጥ አጥፋ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteSmsId('')}
                      className="h-9 px-2.5 rounded-xl bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
                    >
                      ተው
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteSmsId(selectedSmsMessage.id)}
                    className="h-9 px-3 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 text-xs font-bold text-rose-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>መልዕክቱን አጥፋ</span>
                  </button>
                )}
              </div>

              {/* Direct Reply / Send SMS From This Device */}
              <div className="rounded-2xl bg-indigo-500/[0.08] border border-indigo-400/30 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-indigo-200 flex items-center gap-1.5">
                  <Send className="w-3.5 h-3.5" />
                  <span>ከዚህ ስልክ በቀጥታ SMS መልስ ላክ (Send from Device)</span>
                </div>
                {renderSimSelectorRow(selectedDeviceDetail.device, true)}
                <input
                  type="text"
                  value={smsModalRecipient}
                  onChange={(e) => setSmsModalRecipient(e.target.value)}
                  placeholder="ተቀባይ ቁጥር (Recipient Number / Shortcode)"
                  className="w-full h-9 rounded-xl bg-black/45 border border-white/15 px-3 font-mono text-xs text-white outline-none focus:border-indigo-400"
                />
                <textarea
                  rows={3}
                  value={smsModalReplyText}
                  onChange={(e) => setSmsModalReplyText(e.target.value)}
                  placeholder="መልስዎን ወይም የሚላከውን SMS እዚህ ይጻፉ..."
                  className="w-full rounded-xl bg-black/45 border border-white/15 p-2.5 text-xs text-white outline-none focus:border-indigo-400 resize-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={remoteActionBusy || !smsModalRecipient.trim()}
                    onClick={() =>
                      void handleRemoteDeviceAction('place_call', {
                        recipient: smsModalRecipient,
                        fromModal: true,
                      })
                    }
                    className="h-9 px-3 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/40 border border-emerald-400/35 disabled:opacity-45 text-emerald-200 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>ደውል</span>
                  </button>
                  <button
                    type="button"
                    disabled={remoteActionBusy || !smsModalRecipient.trim() || !smsModalReplyText.trim()}
                    onClick={() =>
                      void handleRemoteDeviceAction('send_sms', {
                        recipient: smsModalRecipient,
                        message: smsModalReplyText,
                        fromModal: true,
                      })
                    }
                    className="h-9 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    {remoteActionBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>ከዚህ ስልክ SMS ላክ</span>
                  </button>
                </div>
                {smsModalFeedback && (
                  <p
                    className={`text-[11px] font-semibold ${
                      smsModalFeedbackTone === 'error'
                        ? 'text-rose-300'
                        : smsModalFeedbackTone === 'pending'
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }`}
                  >
                    {smsModalFeedback}
                  </p>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- BROADCAST ALL MODAL ---------------- */}
      <AnimatePresence>
        {broadcastOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="w-full max-w-sm rounded-3xl bg-[#151b28] border border-white/15 p-5 space-y-3 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Broadcast to All Devices</h3>
                <button
                  type="button"
                  onClick={() => setBroadcastOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                value={msgTitle}
                onChange={(e) => setMsgTitle(e.target.value)}
                placeholder="Title"
                className="w-full h-10 rounded-xl bg-black/35 border border-white/15 px-3 text-xs text-white outline-none"
              />
              <textarea
                rows={3}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="ለሁሉም ስልኮች የሚላክ ማስታወቂያ..."
                className="w-full rounded-xl bg-black/35 border border-white/15 p-3 text-xs text-white outline-none resize-none"
              />
              {msgFeedback && (
                <p className="text-xs font-semibold text-emerald-300">{msgFeedback}</p>
              )}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBroadcastOpen(false)}
                  className="h-10 px-4 rounded-xl bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  ዝጋ
                </button>
                <button
                  type="button"
                  disabled={msgSending || !msgBody.trim() || !msgTargetId}
                  onClick={() => void handleSendMessageSubmit('all')}
                  className="h-10 px-4 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-45 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
                >
                  {msgSending ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Send All</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------- FULLSCREEN ACTIVE CALL OVERLAY (INBOUND OR OUTBOUND) ---------------- */}
      <AnimatePresence>
        {((activeCall && activeCall.status === 'active') || outboundCall) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onPointerDown={() => {
              unlockWebRtcAudioPlayback();
              const stream = rtcPeerRef.current?.getRemoteStream() || remoteStreamRef.current;
              if (stream) {
                playStreamInAudioElement(remoteAudioRef.current, stream, false);
              }
            }}
            className="fixed inset-0 z-50 bg-gradient-to-b from-[#170b24] via-[#0e1420] to-[#080c14] flex flex-col justify-between p-6"
          >
            {outboundCall ? (
              <>
                <div className="pt-4 text-center space-y-2">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 text-xs font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>
                      {outboundCall.status === 'ringing'
                        ? `Calling ${outboundDevice?.supportNumber || '69xxxx'} as ${outboundCall.callerNumber || resolvedCallerNumber}...`
                        : rtcStatus.voiceConnected || rtcStatus.hasRemoteAudio
                          ? `${outboundCall.callerNumber || resolvedCallerNumber} Live Voice Connected`
                          : `Connecting Audio (${rtcStatus.ice})...`}
                    </span>
                  </div>

                  <div className="w-20 h-20 mx-auto mt-4 rounded-3xl bg-gradient-to-br from-[#193b2d] to-emerald-800 border border-white/20 flex items-center justify-center shadow-xl">
                    <Smartphone className="w-10 h-10 text-emerald-200" />
                  </div>

                  <h2 className="text-2xl font-bold text-white pt-2">
                    {outboundDevice?.userName || outboundDevice?.deviceName || 'Customer Device'}
                  </h2>
                  <p className="text-sm font-mono text-emerald-300">
                    #{outboundDevice?.supportNumber || '69xxxx'} •{' '}
                    {outboundDevice?.phoneNumber || '—'}
                  </p>
                  <p className="font-mono text-xl font-bold text-emerald-300 pt-1">
                    {outboundCall.status === 'active'
                      ? formatDuration(elapsedSec)
                      : `Ringing ${formatDuration(ringSec)}`}
                  </p>
                </div>

                {outboundDevice && (
                  <div className="rounded-3xl bg-white/[0.06] border border-white/15 p-4 grid grid-cols-2 gap-3 text-xs max-w-sm w-full mx-auto">
                    <div>
                      <div className="text-[10.5px] text-slate-400">Account Number</div>
                      <div className="font-mono font-bold text-white text-sm mt-0.5 truncate">
                        {outboundDevice.userAccount || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-slate-400">Synced Balance</div>
                      <div className="font-mono font-bold text-amber-300 text-sm mt-0.5">
                        {Number(outboundDevice.balance || 0).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        ETB
                      </div>
                    </div>
                  </div>
                )}

                <div className="pb-6 max-w-xs w-full mx-auto space-y-6">
                  <div className="grid grid-cols-2 gap-4">
                    <button
                      type="button"
                      onClick={() => void handleToggleMic()}
                      className={`h-16 rounded-2xl border flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-all ${
                        micMuted
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-white/10 border-white/15 text-white'
                      }`}
                    >
                      {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                      <span>{micMuted ? 'Unmute' : 'Mute'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSpeakerOn((s) => !s)}
                      className={`h-16 rounded-2xl border flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-all ${
                        speakerOn
                          ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                          : 'bg-white/10 border-white/15 text-white'
                      }`}
                    >
                      {speakerOn ? (
                        <Volume2 className="w-5 h-5" />
                      ) : (
                        <VolumeX className="w-5 h-5" />
                      )}
                      <span>{speakerOn ? 'Speaker On' : 'Earpiece'}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleEndOutboundCall()}
                    className="w-full h-16 rounded-2xl bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white font-bold text-base flex items-center justify-center gap-2 shadow-xl shadow-rose-950/60 cursor-pointer"
                  >
                    <PhoneOff className="w-5 h-5" />
                    <span>ጥሪ ዝጋ (End Call)</span>
                  </button>
                </div>
              </>
            ) : (
              activeCall && (
                <>
                  <div className="pt-4 text-center space-y-2">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 text-xs font-bold">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>
                        {rtcStatus.voiceConnected || rtcStatus.hasRemoteAudio
                          ? '951 Live Voice Connected'
                          : `Connecting Audio (${rtcStatus.ice})...`}
                      </span>
                    </div>

                    <div className="w-20 h-20 mx-auto mt-4 rounded-3xl bg-gradient-to-br from-[#7a1c7d] to-purple-800 border border-white/20 flex items-center justify-center shadow-xl">
                      <User className="w-10 h-10 text-white" />
                    </div>

                    <h2 className="text-2xl font-bold text-white pt-2">
                      {activeCall.userName || 'CBEBirr Customer'}
                    </h2>
                    <p className="text-sm font-mono text-purple-200">
                      {activeCall.phoneNumber || '—'}
                    </p>
                    <p className="text-xs text-slate-300">{activeCall.deviceName}</p>
                    <p className="font-mono text-xl font-bold text-emerald-300 pt-1">
                      {formatDuration(elapsedSec)}
                    </p>
                  </div>

                  <div className="rounded-3xl bg-white/[0.06] border border-white/15 p-4 grid grid-cols-2 gap-3 text-xs max-w-sm w-full mx-auto">
                    <div>
                      <div className="text-[10.5px] text-slate-400">Account Number</div>
                      <div className="font-mono font-bold text-white text-sm mt-0.5 truncate">
                        {activeCall.userAccount || '—'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10.5px] text-slate-400">Current Balance</div>
                      <div className="font-mono font-bold text-amber-300 text-sm mt-0.5">
                        {Number(activeCall.balance || 0).toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{' '}
                        ETB
                      </div>
                    </div>
                  </div>

                  <div className="pb-6 max-w-xs w-full mx-auto space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                      <button
                        type="button"
                        onClick={() => void handleToggleMic()}
                        className={`h-16 rounded-2xl border flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-all ${
                          micMuted
                            ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                            : 'bg-white/10 border-white/15 text-white'
                        }`}
                      >
                        {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                        <span>{micMuted ? 'Unmute' : 'Mute'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpeakerOn((s) => !s)}
                        className={`h-16 rounded-2xl border flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer transition-all ${
                          speakerOn
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                            : 'bg-white/10 border-white/15 text-white'
                        }`}
                      >
                        {speakerOn ? (
                          <Volume2 className="w-5 h-5" />
                        ) : (
                          <VolumeX className="w-5 h-5" />
                        )}
                        <span>{speakerOn ? 'Speaker On' : 'Earpiece'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleEndActiveCall()}
                      className="w-full h-16 rounded-2xl bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white font-bold text-base flex items-center justify-center gap-2 shadow-xl shadow-rose-950/60 cursor-pointer"
                    >
                      <PhoneOff className="w-5 h-5" />
                      <span>ጥሪ ዝጋ (End Call)</span>
                    </button>
                  </div>
                </>
              )
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {apkStoreOpen && <SupportApkStoreModal onClose={() => setApkStoreOpen(false)} />}
      </AnimatePresence>
    </div>
  );
}
