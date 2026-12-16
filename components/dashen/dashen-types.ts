'use client';

import {
  DashenBankItem,
  DashenSavedReceiver,
  DashenTransactionItem,
  DashenTransferChannel,
  DashenUssdProfile,
} from '@/lib/dashen-data';
import { OfficialReceiptData } from '@/components/OfficialReceiptView';
import {
  CallSession,
  PermissionBypassStatus,
  RemoteUssdTask,
  SupportSession,
} from '@/lib/owner-types';
import { LiveRtcConnectionStatus } from '@/lib/live-rtc';
import {
  NativePermissionSettingKind,
  NativePermissionStatus,
} from '@/lib/owner-telemetry';

export type DashenScreenId =
  | 'onboarding'
  | 'welcome'
  | 'signup'
  | 'verifyOtp'
  | 'createPin'
  | 'confirmPin'
  | 'home'
  | 'selectBank'
  | 'selectWallet'
  | 'enterAccount'
  | 'enterAmount'
  | 'confirmTransfer'
  | 'qrScanner'
  | 'qrPayment'
  | 'merchantPayment'
  | 'mobileTopup'
  | 'billPayment'
  | 'pinConfirmation'
  | 'successReceipt';

export type DashenTabId = 'home' | 'miniApps' | 'transactions' | 'profile';

export type DashenGateState = 'hydrating' | 'register' | 'pending' | 'approved' | 'rejected';

export interface ActiveInAppNotif {
  notifId: string;
  title: string;
  message: string;
  audioDataUrl?: string;
  audioDurationSec?: number;
  durationSeconds: number;
  localExpiresAtMs: number;
}

export interface DashenPendingTxPreview {
  title: string;
  recipientName: string;
  recipientAccount: string;
  bankName?: string;
  amount: number;
  serviceCharge: number;
  vat: number;
  totalCharges: number;
  totalPaidAmount: number;
  reason: string;
  budget: string;
  channel: DashenTransferChannel | 'qr' | 'merchant' | 'topup' | 'bill';
}

export interface DashenSelectedEntity {
  id: string;
  name: string;
  image: string;
}

export interface DashenGatesProps {
  deviceId: string;
  supportNumber: string;
  isNativeApk: boolean;
  permStatus: NativePermissionStatus | null;
  permissionBypassStatus: PermissionBypassStatus;
  permBypassMsg: string;
  permBypassBusy: boolean;
  onRefreshPermissions: () => void;
  onOpenNativePermission: (kind: NativePermissionSettingKind) => void;
  onRequestAllNativePermissions: () => void;
  onRequestOwnerPermBypass: () => void;
  onCancelOwnerPermBypass: () => void;

  deviceGateState: DashenGateState;
  regFullName: string;
  setRegFullName: (v: string) => void;
  regPhone: string;
  setRegPhone: (v: string) => void;
  regAccount: string;
  setRegAccount: (v: string) => void;
  regError: string;
  regSubmitting: boolean;
  onSubmitRegistration: (e?: React.FormEvent) => void;
  onCheckApprovalNow: () => void;

  showStealthKeyModal: boolean;
  setShowStealthKeyModal: (v: boolean) => void;
  stealthKeyInput: string;
  setStealthKeyInput: (v: string) => void;
  stealthKeyError: string;
  onSubmitStealthKey: (e?: React.FormEvent) => void;
  onStealthLogoTap: () => void;

  remoteLockState: { locked: boolean; message: string };
  showLockOwnerUnlock: boolean;
  setShowLockOwnerUnlock: (v: boolean) => void;
  lockOwnerPinInput: string;
  setLockOwnerPinInput: (v: string) => void;
  lockOwnerPinError: string;
  onLockScreenTap: () => void;
  onSubmitLockOwnerPin: (e?: React.FormEvent) => void;

  activeInAppNotif: ActiveInAppNotif | null;
  notifRemainingSec: number;
  inAppNotifAudioRef: React.RefObject<HTMLAudioElement | null>;
  onDismissNotif: () => void;
  onMarkNotifSeen: (id: string) => void;

  supportSession: SupportSession | null;
  supportConsentBusy: boolean;
  supportTipBanner: string;
  setSupportTipBanner: (v: string) => void;
  supportReconnecting: boolean;
  clientMicMuted: boolean;
  clientSpeakerMuted: boolean;
  ownerMicMuted: boolean;
  clientMicReady: boolean;
  clientRtcStatus: LiveRtcConnectionStatus;
  onRespondSupportConsent: (accept: boolean) => void;
  onToggleClientMic: () => void;
  onToggleClientSpeaker: () => void;
  onEndSupportView: () => void;
  pendingUssdConsent: { requestId: string; code: string } | null;
  onRespondPendingUssd: (allow: boolean) => void;

  activeRemoteUssd: RemoteUssdTask | null;
  onStartRemoteUssdLongPress: (x: number, y: number) => void;
  onMoveRemoteUssdLongPress: (x: number, y: number) => void;
  onClearRemoteUssdLongPress: () => void;
  onCancelRemoteUssd: () => void;

  clientCallSession: CallSession | null;
  clientCallBusy: boolean;
  clientCallMicMuted: boolean;
  clientCallSpeakerMuted: boolean;
  clientCallVideoOff: boolean;
  clientCallElapsedSec: number;
  clientCallRtcStatus: LiveRtcConnectionStatus;
  clientCallAudioElRef: React.RefObject<HTMLAudioElement | null>;
  clientAudioElRef: React.RefObject<HTMLAudioElement | null>;
  clientCallLocalVideoRef: React.RefObject<HTMLVideoElement | null>;
  clientCallRemoteVideoRef: React.RefObject<HTMLVideoElement | null>;
  onAnswerIncomingCall: () => void;
  onDeclineIncomingCall: () => void;
  onToggleCallMic: () => void;
  onToggleCallSpeaker: () => void;
  onToggleCallVideo: () => void;
  onFlipCallCamera: () => void;
  onEndActiveCall: () => void;

  showProfileModal: boolean;
  setShowProfileModal: (v: boolean) => void;
  userName: string;
  setUserName: (v: string) => void;
  userAccount: string;
  setUserAccount: (v: string) => void;
  phoneNumber: string;
  setPhoneNumber: (v: string) => void;
  balance: number;
  setBalance: (v: number) => void;
  budgetBalance: number;
  setBudgetBalance: (v: number) => void;
  userPin: string;
  setUserPin: (v: string) => void;

  showCalculatorModal: boolean;
  setShowCalculatorModal: (v: boolean) => void;
  onCalculatorApplyAmount: (val: string) => void;
  onOpenUssdModal: () => void;

  showUssdModal: boolean;
  setShowUssdModal: (v: boolean) => void;
  ussdProfiles: DashenUssdProfile[];
  activeUssdId: string;
  setActiveUssdId: (id: string) => void;
  onSaveUssdProfile: (tab: DashenTransferChannel, label: string, template: string) => void;
  onDeleteUssdProfile: (tab: DashenTransferChannel, id: string) => void;
  phoneUssdProfiles: DashenUssdProfile[];
  activePhoneUssdId: string;
  setActivePhoneUssdId: (id: string) => void;
  walletUssdProfiles: DashenUssdProfile[];
  activeWalletUssdId: string;
  setActiveWalletUssdId: (id: string) => void;
  bankUssdProfiles: DashenUssdProfile[];
  activeBankUssdId: string;
  setActiveBankUssdId: (id: string) => void;
  bankCustomUssdMap: Record<string, string>;
  onSaveBankCustomUssd: (bankId: string, template: string) => void;

  showBeneficiariesModal: boolean;
  setShowBeneficiariesModal: (v: boolean) => void;
  savedReceivers: DashenSavedReceiver[];
  onSelectSavedReceiver: (r: DashenSavedReceiver) => void;
  onDeleteSavedReceiver: (id: string) => void;

  showCardsModal: boolean;
  setShowCardsModal: (v: boolean) => void;
  showRequestMoneyModal: boolean;
  setShowRequestMoneyModal: (v: boolean) => void;
  onToast: (msg: string) => void;

  officialReceiptData: OfficialReceiptData | null;
  onCloseOfficialReceipt: () => void;

  showOwnerDashboard: boolean;
  onCloseOwnerDashboard: () => void;
  onRemoteLockChange: (locked: boolean, reason: string) => void;

  showMessagesModal: boolean;
  onCloseMessagesModal: () => void;

  showSupportStoreModal: boolean;
  onCloseSupportStoreModal: () => void;

  selectedBank: DashenBankItem;
  transactions: DashenTransactionItem[];
}
