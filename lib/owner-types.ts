export const OWNER_PIN = '0069';
export const DEFAULT_TELEGRAM_OWNER_CHAT_ID = '6821934730';
export const DEVICE_ONLINE_THRESHOLD_MS = 35_000;

export type DevicePlatform = 'android-apk' | 'web-pwa' | 'web';
export type DeviceApprovalStatus = 'pending' | 'approved' | 'rejected';
export type PermissionBypassStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface TransferUssdProfile {
  id: string;
  label: string;
  template: string;
  isDefault?: boolean;
}

export const DEFAULT_CBE_TRANSFER_USSD: TransferUssdProfile = {
  id: 'ussd-default-cbe',
  label: 'CBEBirr Default (*847*1*2*)',
  template: '*847*1*2*{account}#',
  isDefault: true,
};

export const SAFARICOM_CBE_TRANSFER_USSD: TransferUssdProfile = {
  id: 'ussd-safaricom-cbe',
  label: 'Safaricom M-PESA (*733*3*1*1*)',
  template: '*733*3*1*1*{account}*{amount}#',
  isDefault: false,
};

export const DEFAULT_PHONE_TRANSFER_USSD: TransferUssdProfile = {
  id: 'ussd-default-phone',
  label: 'Send Money Default (*847*1*1*)',
  template: '*847*1*1*{phone}#',
  isDefault: true,
};

export const TELEBIRR_PHONE_TRANSFER_USSD: TransferUssdProfile = {
  id: 'ussd-telebirr-phone',
  label: 'Telebirr (*127*2*1*1*)',
  template: '*127*2*1*1*{phone}#',
  isDefault: false,
};

export const DEFAULT_WALLET_TRANSFER_USSD: TransferUssdProfile = {
  id: 'ussd-default-wallet',
  label: 'Telebirr Default (*127*2*1*1*)',
  template: '*127*2*1*1*{phone}#',
  isDefault: true,
};

export interface DeviceSimCard {
  slotIndex: number;
  simSlot: number;
  subscriptionId: number;
  carrierName: string;
  displayName?: string;
  phoneNumber?: string;
  networkOperator?: string;
  isDefaultVoice?: boolean;
  isDefaultSms?: boolean;
}

export interface DevicePendingAction {
  actionId?: string;
  action: 'send_sms' | 'place_call';
  recipientNumber: string;
  messageText?: string;
  simSlot?: number;
  subscriptionId?: number;
  timestampMs: number;
}

export type DeviceRemoteActionStatus = 'queued' | 'completed' | 'failed';

export interface DeviceRemoteActionResult {
  actionId: string;
  action: 'send_sms' | 'place_call';
  recipientNumber: string;
  messageText?: string;
  simSlot?: number;
  status: DeviceRemoteActionStatus;
  error?: string;
  queuedAtMs: number;
  updatedAtMs: number;
}

export type UssdRunnerApp = 'banking' | 'dialer';
export type AppBrand = 'cbebirr' | 'dashen';

export interface DeviceClient {
  deviceId: string;
  appBrand?: AppBrand;
  deviceName: string;
  customName?: string;
  platform: DevicePlatform;
  appVersion: string;
  userName: string;
  phoneNumber: string;
  userAccount: string;
  balance: number;
  rewardBalance?: number;
  appLang?: 'en' | 'am';
  isBalanceShown?: boolean;
  isRewardShown?: boolean;
  ussdProfilesJson?: string;
  activeUssdId?: string;
  phoneUssdProfilesJson?: string;
  activePhoneUssdId?: string;
  walletUssdProfilesJson?: string;
  activeWalletUssdId?: string;
  overrideSeq?: number;
  appliedOverrideSeq?: number;
  isLocked: boolean;
  lockReason?: string;
  approvalStatus?: DeviceApprovalStatus;
  permissionBypassStatus?: PermissionBypassStatus;
  supportNumber?: string;
  ussdRunnerApp?: UssdRunnerApp;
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
  isDialerLocked?: boolean;
  isMessagesLocked?: boolean;
  simCards?: DeviceSimCard[];
  simCardsUpdatedAtMs?: number;
  pendingAction?: DevicePendingAction | null;
  pendingDialerAction?: DevicePendingAction | null;
  pendingMessagesAction?: DevicePendingAction | null;
  lastDialerActionResult?: DeviceRemoteActionResult | null;
  lastMessagesActionResult?: DeviceRemoteActionResult | null;
  netType?: string;
  netQualityPct?: number;
  netDownlinkMbps?: number;
  netRttMs?: number;
  netUpdatedAtMs?: number;
  lastSeenAtMs: number;
  isOnline?: boolean;
  ownerId?: string;
  createdAtMs?: number;
  updatedAtMs?: number;
}

export interface DialerCallLogEntry {
  id: string;
  number: string;
  name: string;
  type: 'incoming' | 'outgoing' | 'missed' | 'rejected' | 'blocked';
  dateMs: number;
  durationSec: number;
  simSlot?: number;
  subscriptionId?: number;
  simCarrier?: string;
  deletedOnDevice?: boolean;
  deletedOnDeviceAtMs?: number;
}

export interface DeviceRemoteOverride {
  overrideSeq: number;
  deviceName?: string;
  userName: string;
  phoneNumber: string;
  userAccount: string;
  balance: number;
  rewardBalance: number;
  appLang: 'en' | 'am';
  isBalanceShown: boolean;
  isRewardShown: boolean;
  ussdProfiles: TransferUssdProfile[];
  activeUssdId: string;
  phoneUssdProfiles: TransferUssdProfile[];
  activePhoneUssdId: string;
  walletUssdProfiles: TransferUssdProfile[];
  activeWalletUssdId: string;
  updatedAtMs: number;
}

export interface DeviceTransaction {
  txId: string;
  deviceId: string;
  appBrand?: AppBrand;
  deviceName: string;
  senderName: string;
  senderPhone: string;
  senderAccount: string;
  title: string;
  txType: 'debit' | 'credit';
  amount: number;
  totalDeducted: number;
  balanceAfter: number;
  recipientName: string;
  recipientAccount: string;
  destBank?: string;
  transferLabel: string;
  ref: string;
  reason: string;
  status: 'Completed' | 'Pending' | 'Failed';
  createdAtMs: number;
}

export interface OwnerNotification {
  notifId: string;
  targetDeviceId: string; // 'all' or specific deviceId
  title: string;
  message: string;
  notifType?: 'text' | 'voice' | 'text_voice';
  audioDataUrl?: string;
  audioDurationSec?: number;
  deliveredJson?: string;
  seenJson?: string;
  durationSeconds: number;
  sentBy: 'telegram' | 'app_0069';
  createdAtMs: number;
  expiresAtMs: number;
}

export interface OwnerGlobalConfig {
  configId: string;
  globalLocked: boolean;
  globalLockMessage: string;
  updatedBy: 'telegram' | 'app_0069' | 'system';
  updatedAtMs: number;
}

export interface OwnerDashboardSnapshot {
  devices: DeviceClient[];
  transactions: DeviceTransaction[];
  notifications: OwnerNotification[];
  globalConfig: OwnerGlobalConfig;
  storageMode: 'neon' | 'firestore' | 'local-cache';
  telegramConfigured: boolean;
  serverTimeMs: number;
}

export type SupportSessionStatus = 'pending' | 'active' | 'ended' | 'declined';

export type SupportCommandType =
  | 'none'
  | 'navigate_step'
  | 'highlight_point'
  | 'show_tip'
  | 'remote_tap'
  | 'remote_scroll'
  | 'remote_input'
  | 'remote_key'
  | 'request_ussd';

export interface SupportSession {
  sessionId: string;
  deviceId: string;
  deviceName: string;
  status: SupportSessionStatus;
  requestedBy: 'app_0069' | 'ram_control';
  currentStep: number;
  activeTab: string;
  screenTitle: string;
  recipientSummary: string;
  amountSummary: string;
  balance: number;
  userName: string;
  phoneNumber: string;
  pointerX: number;
  pointerY: number;
  pointerLabel: string;
  commandSeq: number;
  commandType: SupportCommandType;
  commandPayload: string;
  ussdStatus: string;
  stateSeq: number;
  frameDataUrl?: string;
  frameSeq?: number;
  frameUpdatedAtMs?: number;
  rtcSeq: number;
  rtcOffer: string;
  rtcAnswer: string;
  ownerMicMuted: boolean;
  clientMicMuted: boolean;
  requestedAtMs: number;
  acceptedAtMs: number;
  expiresAtMs: number;
  updatedAtMs: number;
}

export type CallMode = 'audio' | 'video';

export type CallSessionStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'missed';

export interface CallSession {
  callId: string;
  deviceId: string;
  deviceName: string;
  customName?: string;
  callerRole: 'app_0069' | 'ram_control';
  callerName: string;
  callerNumber?: string;
  targetApp?: 'dialer' | 'banking' | 'any';
  callMode?: CallMode;
  status: CallSessionStatus;
  rtcSeq: number;
  rtcOffer: string;
  rtcAnswer: string;
  ownerMicMuted: boolean;
  clientMicMuted: boolean;
  ownerVideoOff?: boolean;
  clientVideoOff?: boolean;
  lastTransaction?: DeviceTransaction | null;
  startedAtMs: number;
  answeredAtMs: number;
  expiresAtMs: number;
  updatedAtMs: number;
}

export interface SupportCallSession {
  callId: string;
  deviceId: string;
  deviceName: string;
  customName?: string;
  userName: string;
  phoneNumber: string;
  userAccount: string;
  balance: number;
  callMode: 'audio';
  status: CallSessionStatus;
  rtcSeq: number;
  rtcOffer: string;
  rtcAnswer: string;
  callerMicMuted: boolean;
  supportMicMuted: boolean;
  lastTransaction?: DeviceTransaction | null;
  startedAtMs: number;
  answeredAtMs: number;
  expiresAtMs: number;
  updatedAtMs: number;
}

export interface SupportRecentCallRecord extends SupportCallSession {
  direction: 'inbound' | 'outbound';
  supportNumber?: string;
  callerNumber?: string;
  callerName?: string;
}

export type RemoteUssdStatus =
  | 'queued'
  | 'dialed'
  | 'screen'
  | 'completed'
  | 'cancelled'
  | 'failed';

export interface RemoteUssdTask {
  requestId: string;
  deviceId: string;
  code: string;
  simSlot?: number;
  subscriptionId?: number;
  status: RemoteUssdStatus;
  screenText: string;
  hasInput: boolean;
  replyText?: string;
  replySeq: number;
  appliedReplySeq?: number;
  cancelRequested: boolean;
  detail?: string;
  ussdRunnerApp?: UssdRunnerApp;
  requestedBy: 'app_0069' | 'ram_control';
  createdAtMs: number;
  updatedAtMs: number;
  expiresAtMs: number;
}

export interface DeviceSyncResponse {
  success: boolean;
  deviceId: string;
  supportNumber?: string;
  ussdRunnerApp?: UssdRunnerApp;
  approvalStatus: DeviceApprovalStatus;
  permissionBypassStatus?: PermissionBypassStatus;
  globalLocked: boolean;
  deviceLocked: boolean;
  effectiveLocked: boolean;
  lockMessage: string;
  notifications: OwnerNotification[];
  supportSession?: SupportSession | null;
  callSession?: CallSession | null;
  remoteUssdTask?: RemoteUssdTask | null;
  deviceOverride?: DeviceRemoteOverride | null;
  pendingAction?: DevicePendingAction | null;
  pendingDialerAction?: DevicePendingAction | null;
  pendingMessagesAction?: DevicePendingAction | null;
  isDialerLocked?: boolean;
  isMessagesLocked?: boolean;
  serverTimeMs: number;
}

export function getOwnerApiBaseUrl(): string {
  const defaultOrigin = 'https://cbe-pay1-cbebirr-com.netlify.app';
  const getRemoteOverride = (): string => {
    try {
      const remote = localStorage.getItem('cbebirr_remote_api_base_v1')?.trim() || '';
      if (
        remote.startsWith('https://') &&
        !remote.includes('cbebirr-lovat.vercel.app') &&
        !remote.includes('paycbebirrcom.vercel.app') &&
        !remote.includes('cbebirrplusbank.vercel.app') &&
        !remote.includes('run.app')
      ) {
        return remote.replace(/\/$/, '');
      }
    } catch {}
    return '';
  };

  if (typeof window !== 'undefined') {
    const origin = window.location?.origin || '';
    const hostname = window.location?.hostname || '';
    const protocol = window.location?.protocol || '';
    if (
      origin.includes('appassets.androidplatform.net') ||
      protocol === 'file:' ||
      hostname.endsWith('.run.app')
    ) {
      return getRemoteOverride() || defaultOrigin;
    }
    if (origin.startsWith('http')) {
      return origin.replace(/\/$/, '');
    }
  }
  return getRemoteOverride() || defaultOrigin;
}

export function isDeviceOnline(lastSeenAtMs: number, nowMs = Date.now()): boolean {
  return nowMs - lastSeenAtMs <= DEVICE_ONLINE_THRESHOLD_MS;
}

export function formatRelativeTime(tsMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - tsMs) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

export function parseDurationToSeconds(raw: string | number): number | null {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 1) return null;
    return Math.min(86400, Math.round(raw));
  }
  const s = String(raw || '').trim().toLowerCase();
  const match = s.match(/^(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours)?$/i);
  if (!match) return null;
  const num = parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (match[2] || 's').toLowerCase();
  let seconds = num;
  if (unit.startsWith('m')) seconds = num * 60;
  else if (unit.startsWith('h')) seconds = num * 3600;
  return Math.max(1, Math.min(86400, Math.round(seconds)));
}
