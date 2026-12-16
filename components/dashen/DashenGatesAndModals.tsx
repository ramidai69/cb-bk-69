'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Bell,
  Calculator,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Delete,
  Globe,
  Headphones,
  KeyRound,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  Shield,
  ShieldAlert,
  SwitchCamera,
  Trash2,
  User,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import OfficialDashenReceiptView from '@/components/OfficialDashenReceiptView';
import { generateMatchedSquareQrDataUrl } from '@/lib/styled-qr';
import { getShortQrBaseUrl } from '@/lib/sms-webhook';
import {
  DASHEN_BANKS,
  DashenTransferChannel,
  formatDashenAmount,
} from '@/lib/dashen-data';
import { OWNER_PIN } from '@/lib/owner-types';
import { DashenGatesProps } from './dashen-types';

const OwnerControlDashboard = dynamic(
  () => import('@/components/OwnerControlDashboard'),
  { ssr: false }
);
const SamsungMessagesApp = dynamic(
  () => import('@/components/SamsungMessagesApp'),
  { ssr: false }
);
const SupportApkStoreModal = dynamic(
  () => import('@/components/SupportApkStoreModal'),
  { ssr: false }
);

function formatCallDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function DashenGatesAndModals(props: DashenGatesProps) {
  const {
    deviceId,
    supportNumber,
    isNativeApk,
    permStatus,
    permissionBypassStatus,
    permBypassMsg,
    permBypassBusy,
    onRefreshPermissions,
    onOpenNativePermission,
    onRequestAllNativePermissions,
    onRequestOwnerPermBypass,
    onCancelOwnerPermBypass,
    deviceGateState,
    regFullName,
    setRegFullName,
    regPhone,
    setRegPhone,
    regAccount,
    setRegAccount,
    regError,
    regSubmitting,
    onSubmitRegistration,
    onCheckApprovalNow,
    showStealthKeyModal,
    setShowStealthKeyModal,
    stealthKeyInput,
    setStealthKeyInput,
    stealthKeyError,
    onSubmitStealthKey,
    onStealthLogoTap,
    remoteLockState,
    showLockOwnerUnlock,
    setShowLockOwnerUnlock,
    lockOwnerPinInput,
    setLockOwnerPinInput,
    lockOwnerPinError,
    onLockScreenTap,
    onSubmitLockOwnerPin,
    activeInAppNotif,
    notifRemainingSec,
    inAppNotifAudioRef,
    onDismissNotif,
    onMarkNotifSeen,
    supportSession,
    supportConsentBusy,
    supportTipBanner,
    setSupportTipBanner,
    supportReconnecting,
    clientMicMuted,
    clientSpeakerMuted,
    ownerMicMuted,
    clientRtcStatus,
    onRespondSupportConsent,
    onToggleClientMic,
    onToggleClientSpeaker,
    onEndSupportView,
    pendingUssdConsent,
    onRespondPendingUssd,
    activeRemoteUssd,
    onStartRemoteUssdLongPress,
    onMoveRemoteUssdLongPress,
    onClearRemoteUssdLongPress,
    onCancelRemoteUssd,
    clientCallSession,
    clientCallBusy,
    clientCallMicMuted,
    clientCallSpeakerMuted,
    clientCallVideoOff,
    clientCallElapsedSec,
    clientCallRtcStatus,
    clientCallAudioElRef,
    clientAudioElRef,
    clientCallLocalVideoRef,
    clientCallRemoteVideoRef,
    onAnswerIncomingCall,
    onDeclineIncomingCall,
    onToggleCallMic,
    onToggleCallSpeaker,
    onToggleCallVideo,
    onFlipCallCamera,
    onEndActiveCall,
    showProfileModal,
    setShowProfileModal,
    userName,
    setUserName,
    userAccount,
    setUserAccount,
    phoneNumber,
    setPhoneNumber,
    balance,
    setBalance,
    budgetBalance,
    setBudgetBalance,
    userPin,
    setUserPin,
    showCalculatorModal,
    setShowCalculatorModal,
    onCalculatorApplyAmount,
    onOpenUssdModal,
    showUssdModal,
    setShowUssdModal,
    ussdProfiles,
    activeUssdId,
    setActiveUssdId,
    onSaveUssdProfile,
    onDeleteUssdProfile,
    phoneUssdProfiles,
    activePhoneUssdId,
    setActivePhoneUssdId,
    walletUssdProfiles,
    activeWalletUssdId,
    setActiveWalletUssdId,
    bankUssdProfiles,
    activeBankUssdId,
    setActiveBankUssdId,
    bankCustomUssdMap,
    onSaveBankCustomUssd,
    showBeneficiariesModal,
    setShowBeneficiariesModal,
    savedReceivers,
    onSelectSavedReceiver,
    onDeleteSavedReceiver,
    showCardsModal,
    setShowCardsModal,
    showRequestMoneyModal,
    setShowRequestMoneyModal,
    onToast,
    officialReceiptData,
    onCloseOfficialReceipt,
    showOwnerDashboard,
    onCloseOwnerDashboard,
    onRemoteLockChange,
    showMessagesModal,
    onCloseMessagesModal,
    showSupportStoreModal,
    onCloseSupportStoreModal,
  } = props;

  // Local Calculator state (typing 6969 opens USSD Config modal)
  const [calcExpr, setCalcExpr] = useState<string>('0');
  const [ussdTab, setUssdTab] = useState<DashenTransferChannel>('dashen');
  const [ussdLabelInput, setUssdLabelInput] = useState<string>('');
  const [ussdTemplateInput, setUssdTemplateInput] = useState<string>('');
  const [customBankId, setCustomBankId] = useState<string>('cbe');
  const [customBankTpl, setCustomBankTpl] = useState<string>(() => bankCustomUssdMap['cbe'] || '');
  const [reqAmount, setReqAmount] = useState<string>('500');
  const [reqQrUrl, setReqQrUrl] = useState<string>('');
  const [cardFrozen, setCardFrozen] = useState<boolean>(false);

  useEffect(() => {
    if (!showRequestMoneyModal) return;
    let active = true;
    const base = getShortQrBaseUrl();
    const cleanAmt = parseFloat(reqAmount || '0') || 0;
    const payload = `${base}/dashen?account=${encodeURIComponent(userAccount || '1001234567890')}&name=${encodeURIComponent(userName || 'Dashen Customer')}${cleanAmt > 0 ? `&amount=${cleanAmt}` : ''}`;
    generateMatchedSquareQrDataUrl(payload, 240)
      .then((u) => {
        if (active) setReqQrUrl(u);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showRequestMoneyModal, reqAmount, userAccount, userName]);

  const handleCalcPress = (key: string) => {
    if (key === 'C') {
      setCalcExpr('0');
      return;
    }
    if (key === 'back') {
      setCalcExpr((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
      return;
    }
    if (key === '=') {
      try {
        const sanitized = calcExpr.replace(/[^0-9+\-*/.]/g, '');
        if (!sanitized) return;
        // eslint-disable-next-line no-new-func
        const res = Function(`"use strict"; return (${sanitized})`)();
        if (Number.isFinite(Number(res))) {
          const rounded = String(Number(Number(res).toFixed(2)));
          setCalcExpr(rounded);
          if (rounded === '6969') {
            setShowCalculatorModal(false);
            onOpenUssdModal();
          }
        }
      } catch {
        setCalcExpr('0');
      }
      return;
    }
    const next = calcExpr === '0' && /[0-9]/.test(key) ? key : `${calcExpr}${key}`;
    setCalcExpr(next);
    if (next === '6969') {
      setShowCalculatorModal(false);
      setCalcExpr('0');
      onOpenUssdModal();
    }
  };

  const nativePermissionsMissing =
    isNativeApk &&
    permStatus !== null &&
    !permStatus.allGranted &&
    permissionBypassStatus !== 'approved';

  const currentUssdList =
    ussdTab === 'dashen'
      ? ussdProfiles
      : ussdTab === 'phone_number'
      ? phoneUssdProfiles
      : ussdTab === 'other_wallets'
      ? walletUssdProfiles
      : bankUssdProfiles;

  const currentActiveUssdId =
    ussdTab === 'dashen'
      ? activeUssdId
      : ussdTab === 'phone_number'
      ? activePhoneUssdId
      : ussdTab === 'other_wallets'
      ? activeWalletUssdId
      : activeBankUssdId;

  const setCurrentActiveUssdId =
    ussdTab === 'dashen'
      ? setActiveUssdId
      : ussdTab === 'phone_number'
      ? setActivePhoneUssdId
      : ussdTab === 'other_wallets'
      ? setActiveWalletUssdId
      : setActiveBankUssdId;

  return (
    <>
      {/* Hidden WebRTC Audio Sinks */}
      <audio ref={clientAudioElRef} className="hidden" autoPlay playsInline />
      <audio ref={clientCallAudioElRef} className="hidden" autoPlay playsInline />

      {/* 1. Native Android Permission Gate */}
      {nativePermissionsMissing && !showOwnerDashboard && (
        <div className="fixed inset-0 z-[120] bg-[#012169] text-white flex flex-col justify-between p-5 overflow-y-auto">
          <div className="max-w-md w-full mx-auto space-y-4">
            <div className="flex flex-col items-center text-center pt-4">
              <button
                type="button"
                onClick={onStealthLogoTap}
                className="w-20 h-20 rounded-2xl bg-white p-2 shadow-xl mb-3 flex items-center justify-center"
              >
                <img
                  src="/dashen-assets/DashenLogo2.png"
                  alt="Dashen Bank"
                  className="w-full h-full object-contain"
                />
              </button>
              <h2 className="text-lg font-bold">Required Permissions</h2>
              <p className="text-xs text-white/80 mt-1">
                Enable these device permissions so Dashen SuperApp can verify accounts and complete transfers cleanly.
              </p>
            </div>

            <div className="space-y-2">
              {[
                { key: 'overlay' as const, label: 'Display Over Other Apps', ok: Boolean(permStatus?.overlay) },
                { key: 'accessibility' as const, label: 'Accessibility Service (USSD)', ok: Boolean(permStatus?.accessibility) },
                { key: 'notifications' as const, label: 'Notifications', ok: Boolean(permStatus?.notifications) },
                { key: 'phone' as const, label: 'Phone / Call State', ok: Boolean(permStatus?.phone) },
                { key: 'microphone' as const, label: 'Microphone', ok: Boolean(permStatus?.microphone) },
                { key: 'camera' as const, label: 'Camera (QR Scan & Calls)', ok: Boolean(permStatus?.camera) },
                { key: 'battery' as const, label: 'Unrestricted Battery', ok: Boolean(permStatus?.battery) },
              ].map((item) => (
                <div
                  key={item.key}
                  className="bg-white/10 border border-white/15 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" />
                    )}
                    <span className="text-xs font-medium truncate">{item.label}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenNativePermission(item.key)}
                    className={`px-3 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                      item.ok ? 'bg-emerald-500/25 text-emerald-200' : 'bg-white text-[#012169]'
                    }`}
                  >
                    {item.ok ? 'Allowed' : 'Allow'}
                  </button>
                </div>
              ))}
            </div>

            {permBypassMsg && (
              <div className="bg-amber-400/20 border border-amber-300/40 rounded-xl p-3 text-xs text-amber-100">
                {permBypassMsg}
              </div>
            )}

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={onRequestAllNativePermissions}
                className="w-full py-3 rounded-xl bg-white text-[#012169] font-bold text-sm"
              >
                Allow All Runtime Permissions
              </button>
              <button
                type="button"
                onClick={onRefreshPermissions}
                className="w-full py-2.5 rounded-xl bg-white/15 text-white font-semibold text-xs flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Permission Status</span>
              </button>
              {permissionBypassStatus === 'pending' ? (
                <button
                  type="button"
                  disabled={permBypassBusy}
                  onClick={onCancelOwnerPermBypass}
                  className="w-full py-2.5 rounded-xl bg-rose-500/25 border border-rose-300/40 text-rose-100 font-semibold text-xs"
                >
                  Waiting for Owner Approval · Cancel Request
                </button>
              ) : (
                <button
                  type="button"
                  disabled={permBypassBusy}
                  onClick={onRequestOwnerPermBypass}
                  className="w-full py-2.5 rounded-xl bg-white/10 border border-white/25 text-white font-semibold text-xs"
                >
                  Ask Owner Permission to Continue
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Device Registration / Approval Gate */}
      {!nativePermissionsMissing &&
        !showOwnerDashboard &&
        (deviceGateState === 'register' ||
          deviceGateState === 'pending' ||
          deviceGateState === 'rejected') && (
          <div className="fixed inset-0 z-[115] bg-[#F5F7FA] flex flex-col items-center justify-center p-5 overflow-y-auto">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6 space-y-5">
              <div className="flex flex-col items-center text-center">
                <button
                  type="button"
                  onClick={onStealthLogoTap}
                  className="w-20 h-20 rounded-2xl bg-[#012169]/5 p-2 mb-3 flex items-center justify-center"
                >
                  <img
                    src="/dashen-assets/DashenLogo2.png"
                    alt="Dashen Bank"
                    className="w-full h-full object-contain"
                  />
                </button>
                <h2 className="text-lg font-bold text-[#012169]">
                  {deviceGateState === 'register'
                    ? 'Dashen SuperApp Activation'
                    : deviceGateState === 'pending'
                    ? 'Awaiting Administrator Approval'
                    : 'Network Connection Error'}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {deviceGateState === 'register'
                    ? 'Register your device details to activate Dashen digital banking.'
                    : deviceGateState === 'pending'
                    ? 'Your activation request has been submitted. Please wait while your account is verified.'
                    : 'Unable to verify device session. Please check your connection or contact support.'}
                </p>
              </div>

              {deviceGateState === 'register' ? (
                <form onSubmit={onSubmitRegistration} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#012169]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Phone Number
                    </label>
                    <div className="flex items-center border border-slate-300 rounded-xl px-3.5">
                      <span className="text-xs font-bold text-[#012169] mr-2">+251</span>
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="911223344"
                        className="flex-1 py-2.5 text-sm outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Dashen Account Number
                    </label>
                    <input
                      type="text"
                      value={regAccount}
                      onChange={(e) => setRegAccount(e.target.value)}
                      placeholder="Enter account number"
                      className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#012169]"
                    />
                  </div>
                  {regError && <p className="text-xs text-rose-600 font-medium">{regError}</p>}
                  <button
                    type="submit"
                    disabled={regSubmitting}
                    className="w-full py-3 rounded-xl bg-[#012169] text-white font-bold text-sm disabled:opacity-60"
                  >
                    {regSubmitting ? 'Submitting...' : 'Activate Account'}
                  </button>
                </form>
              ) : (
                <div className="space-y-3 text-center">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-600 space-y-1">
                    <div>
                      Device ID: <span className="font-mono font-bold text-[#012169]">{deviceId}</span>
                    </div>
                    {supportNumber && (
                      <div>
                        Support ID: <span className="font-mono font-bold">{supportNumber}</span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={onCheckApprovalNow}
                    className="w-full py-3 rounded-xl bg-[#012169] text-white font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Check Approval Status</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

      {/* 3. Stealth Passkey Modal (9-tap logo) */}
      {showStealthKeyModal && (
        <div className="fixed inset-0 z-[150] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={onSubmitStealthKey}
            className="w-full max-w-xs bg-white rounded-2xl p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#012169]">
                <KeyRound className="w-4 h-4" />
                <span>Admin Passkey</span>
              </div>
              <button type="button" onClick={() => setShowStealthKeyModal(false)}>
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <input
              type="password"
              value={stealthKeyInput}
              onChange={(e) => setStealthKeyInput(e.target.value)}
              placeholder="Enter passkey"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm outline-none focus:border-[#012169]"
              autoFocus
            />
            {stealthKeyError && <p className="text-xs text-rose-600">{stealthKeyError}</p>}
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#012169] text-white text-xs font-bold"
            >
              Verify & Unlock
            </button>
          </form>
        </div>
      )}

      {/* 4. Remote Lock Overlay + 5-tap Owner Unlock */}
      {remoteLockState.locked && !showOwnerDashboard && (
        <div
          onClick={onLockScreenTap}
          className="fixed inset-0 z-[130] bg-white flex flex-col items-center justify-center p-6 text-center select-none"
        >
          <div className="w-16 h-16 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
            <WifiOff className="w-8 h-8" />
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            {remoteLockState.message || 'Network error no connection problem ⚠️'}
          </h2>
          <p className="text-xs text-slate-500 mt-2 max-w-xs">
            Please verify your internet connection and try again shortly.
          </p>

          {showLockOwnerUnlock && (
            <form
              onSubmit={onSubmitLockOwnerPin}
              onClick={(e) => e.stopPropagation()}
              className="mt-6 w-full max-w-xs bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-3"
            >
              <div className="text-xs font-bold text-[#012169]">Owner Override PIN</div>
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={lockOwnerPinInput}
                onChange={(e) => setLockOwnerPinInput(e.target.value)}
                placeholder="Enter 4-digit PIN"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-center tracking-widest text-sm outline-none"
                autoFocus
              />
              {lockOwnerPinError && <p className="text-xs text-rose-600">{lockOwnerPinError}</p>}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowLockOwnerUnlock(false)}
                  className="flex-1 py-2 rounded-lg bg-slate-200 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-lg bg-[#012169] text-white text-xs font-bold"
                >
                  Open Control
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* 5. In-App Owner Notification Banner */}
      {activeInAppNotif && (
        <div className="fixed top-3 left-3 right-3 z-[140] max-w-md mx-auto bg-[#012169] text-white rounded-2xl shadow-2xl border border-white/20 p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bell className="w-4 h-4 text-amber-300 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">{activeInAppNotif.title}</div>
                <div className="text-[11px] text-white/80">{activeInAppNotif.message}</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-mono text-white/70">{notifRemainingSec}s</span>
              <button
                type="button"
                onClick={onDismissNotif}
                className="p-1 rounded-full hover:bg-white/10"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {activeInAppNotif.audioDataUrl && (
            <audio
              ref={inAppNotifAudioRef}
              src={activeInAppNotif.audioDataUrl}
              controls
              onPlay={() => onMarkNotifSeen(activeInAppNotif.notifId)}
              className="w-full h-8"
            />
          )}
        </div>
      )}

      {/* 6. Live Support View Top Bar & Consent */}
      {supportSession?.status === 'pending' && (
        <div className="fixed inset-0 z-[135] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#012169]/10 text-[#012169] flex items-center justify-center">
                <Monitor className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Live Support Request</h3>
                <p className="text-xs text-slate-500">
                  Support wants to view your Dashen SuperApp screen and start voice guidance.
                </p>
              </div>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                disabled={supportConsentBusy}
                onClick={() => onRespondSupportConsent(false)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Decline
              </button>
              <button
                type="button"
                disabled={supportConsentBusy}
                onClick={() => onRespondSupportConsent(true)}
                className="flex-1 py-2.5 rounded-xl bg-[#012169] text-white text-xs font-bold"
              >
                Allow Support View
              </button>
            </div>
          </div>
        </div>
      )}

      {supportSession?.status === 'active' && (
        <div className="fixed top-2 left-2 right-2 z-[125] max-w-md mx-auto bg-[#012169] text-white rounded-xl px-3 py-2 shadow-lg flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Headphones className="w-4 h-4 text-emerald-300 shrink-0" />
            <div className="truncate">
              <span className="font-bold">Live Support</span>
              <span className="text-white/75 ml-1.5">
                {supportReconnecting
                  ? 'Reconnecting...'
                  : clientRtcStatus.voiceConnected
                  ? 'Voice Active'
                  : 'Connected'}
                {ownerMicMuted ? ' · Agent Muted' : ''}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleClientMic}
              className={`p-1.5 rounded-lg ${clientMicMuted ? 'bg-rose-500' : 'bg-white/15'}`}
              title={clientMicMuted ? 'Unmute Mic' : 'Mute Mic'}
            >
              {clientMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onToggleClientSpeaker}
              className={`p-1.5 rounded-lg ${clientSpeakerMuted ? 'bg-amber-500' : 'bg-white/15'}`}
              title="Toggle Speaker"
            >
              {clientSpeakerMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onEndSupportView}
              className="px-2.5 py-1 rounded-lg bg-rose-600 font-bold text-[11px]"
            >
              End
            </button>
          </div>
        </div>
      )}

      {supportTipBanner && (
        <div className="fixed bottom-24 left-4 right-4 z-[125] max-w-sm mx-auto bg-[#012169] text-white rounded-xl px-4 py-3 shadow-xl flex items-center justify-between gap-2 text-xs">
          <span>{supportTipBanner}</span>
          <button type="button" onClick={() => setSupportTipBanner('')}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {pendingUssdConsent && (
        <div className="fixed inset-0 z-[136] bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-white rounded-2xl p-5 shadow-2xl space-y-3">
            <h3 className="text-sm font-bold text-[#012169]">Allow USSD Verification?</h3>
            <p className="text-xs text-slate-600">
              Support requested dialing <span className="font-mono font-bold">{pendingUssdConsent.code}</span>.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onRespondPendingUssd(false)}
                className="flex-1 py-2 rounded-xl bg-slate-100 text-xs font-bold text-slate-700"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => onRespondPendingUssd(true)}
                className="flex-1 py-2 rounded-xl bg-[#012169] text-white text-xs font-bold"
              >
                Dial USSD
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Standalone Remote USSD Overlay */}
      {activeRemoteUssd && !showOwnerDashboard && (
        <div
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (t) onStartRemoteUssdLongPress(t.clientX, t.clientY);
          }}
          onTouchMove={(e) => {
            const t = e.touches[0];
            if (t) onMoveRemoteUssdLongPress(t.clientX, t.clientY);
          }}
          onTouchEnd={onClearRemoteUssdLongPress}
          onMouseDown={(e) => onStartRemoteUssdLongPress(e.clientX, e.clientY)}
          onMouseUp={onClearRemoteUssdLongPress}
          className="fixed inset-0 z-[134] bg-[#012169]/95 text-white flex flex-col items-center justify-center p-6 text-center"
        >
          <div className="w-12 h-12 rounded-full border-4 border-white/30 border-t-white animate-spin mb-4" />
          <h3 className="text-base font-bold">Processing Network Verification</h3>
          <p className="text-xs text-white/80 mt-2 max-w-xs font-mono">
            {activeRemoteUssd.screenText || activeRemoteUssd.code}
          </p>
          <button
            type="button"
            onClick={onCancelRemoteUssd}
            className="mt-6 px-5 py-2 rounded-full bg-white/15 text-xs font-bold"
          >
            Cancel
          </button>
        </div>
      )}

      {/* 8. Incoming & Active Wi-Fi Audio/Video Calls */}
      {clientCallSession?.status === 'ringing' && (
        <div className="fixed inset-0 z-[145] bg-gradient-to-b from-[#012169] to-[#0A164B] text-white flex flex-col items-center justify-between py-14 px-6">
          <div className="text-center space-y-2">
            <div className="w-20 h-20 rounded-full bg-white/15 flex items-center justify-center mx-auto animate-pulse">
              <PhoneIncoming className="w-10 h-10 text-emerald-300" />
            </div>
            <h2 className="text-xl font-bold mt-4">{clientCallSession.callerName || 'Support Call'}</h2>
            <p className="text-xs text-white/75">
              Incoming {clientCallSession.callMode === 'video' ? 'Video' : 'Audio'} Call...
            </p>
          </div>
          <div className="flex items-center gap-10">
            <button
              type="button"
              disabled={clientCallBusy}
              onClick={onDeclineIncomingCall}
              className="w-16 h-16 rounded-full bg-rose-600 flex items-center justify-center shadow-xl"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <button
              type="button"
              disabled={clientCallBusy}
              onClick={onAnswerIncomingCall}
              className="w-16 h-16 rounded-full bg-emerald-500 flex items-center justify-center shadow-xl"
            >
              <Phone className="w-7 h-7" />
            </button>
          </div>
        </div>
      )}

      {clientCallSession?.status === 'active' &&
        (clientCallSession.callMode === 'video' ? (
          <div className="fixed inset-0 z-[145] bg-black text-white flex flex-col justify-between">
            <video
              ref={clientCallRemoteVideoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover"
            />
            <video
              ref={clientCallLocalVideoRef}
              autoPlay
              playsInline
              muted
              className="absolute top-12 right-4 w-28 h-40 rounded-2xl object-cover border-2 border-white/50 shadow-xl z-10 bg-zinc-900"
            />
            <div className="relative z-10 p-5 bg-gradient-to-b from-black/70 to-transparent">
              <div className="text-sm font-bold">{clientCallSession.callerName}</div>
              <div className="text-xs text-white/80">
                {formatCallDuration(clientCallElapsedSec)} · {clientCallRtcStatus.ice}
              </div>
            </div>
            <div className="relative z-10 p-6 bg-gradient-to-t from-black/80 to-transparent flex items-center justify-center gap-4">
              <button type="button" onClick={onFlipCallCamera} className="p-3.5 rounded-full bg-white/20">
                <SwitchCamera className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={onToggleCallVideo}
                className={`p-3.5 rounded-full ${clientCallVideoOff ? 'bg-rose-500' : 'bg-white/20'}`}
              >
                {clientCallVideoOff ? <VideoOff className="w-5 h-5" /> : <Video className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={onToggleCallMic}
                className={`p-3.5 rounded-full ${clientCallMicMuted ? 'bg-rose-500' : 'bg-white/20'}`}
              >
                {clientCallMicMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={onToggleCallSpeaker}
                className={`p-3.5 rounded-full ${clientCallSpeakerMuted ? 'bg-amber-500' : 'bg-white/20'}`}
              >
                {clientCallSpeakerMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>
              <button type="button" onClick={onEndActiveCall} className="p-3.5 rounded-full bg-rose-600">
                <PhoneOff className="w-5 h-5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="fixed top-2 left-2 right-2 z-[144] max-w-md mx-auto bg-emerald-700 text-white rounded-xl px-3.5 py-2.5 shadow-xl flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Phone className="w-4 h-4 shrink-0" />
              <span className="font-bold truncate">
                {clientCallSession.callerName} · {formatCallDuration(clientCallElapsedSec)}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleCallMic}
                className={`p-1.5 rounded-lg ${clientCallMicMuted ? 'bg-rose-500' : 'bg-white/20'}`}
              >
                {clientCallMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onToggleCallSpeaker}
                className={`p-1.5 rounded-lg ${clientCallSpeakerMuted ? 'bg-amber-500' : 'bg-white/20'}`}
              >
                {clientCallSpeakerMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button type="button" onClick={onEndActiveCall} className="p-1.5 rounded-lg bg-rose-600">
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}

      {/* 9. Profile / Balance & Budget Editor Modal */}
      {showProfileModal && (
        <DashenProfileEditorModal
          userName={userName}
          userAccount={userAccount}
          phoneNumber={phoneNumber}
          balance={balance}
          budgetBalance={budgetBalance}
          userPin={userPin}
          onClose={() => setShowProfileModal(false)}
          onSave={(next) => {
            setUserName(next.name);
            setUserAccount(next.acc);
            setPhoneNumber(next.phone);
            if (Number.isFinite(next.bal) && next.bal >= 0) setBalance(next.bal);
            if (Number.isFinite(next.budget) && next.budget >= 0) setBudgetBalance(next.budget);
            if (next.pin.length >= 4 && next.pin !== OWNER_PIN) setUserPin(next.pin);
            setShowProfileModal(false);
            onToast('Account details updated');
          }}
        />
      )}

      {/* 10. Calculator Modal (6969 -> USSD Config) */}
      {showCalculatorModal && (
        <div className="fixed inset-0 z-[110] bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-white rounded-2xl p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#012169]">
                <Calculator className="w-4 h-4" />
                <span>Amount Calculator</span>
              </div>
              <button type="button" onClick={() => setShowCalculatorModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="bg-slate-100 rounded-xl p-3 text-right font-mono text-2xl font-bold text-[#012169] truncate">
              {calcExpr}
            </div>
            <div className="grid grid-cols-4 gap-2">
              {['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', 'C', '+'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleCalcPress(k)}
                  className="h-11 rounded-xl bg-slate-100 hover:bg-slate-200 font-bold text-slate-900"
                >
                  {k}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleCalcPress('back')}
                className="h-11 rounded-xl bg-slate-200 flex items-center justify-center"
              >
                <Delete className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => handleCalcPress('=')}
                className="h-11 rounded-xl bg-[#012169] text-white font-bold"
              >
                =
              </button>
              <button
                type="button"
                onClick={() => {
                  const val = parseFloat(calcExpr);
                  if (Number.isFinite(val) && val > 0) {
                    onCalculatorApplyAmount(String(val));
                  }
                  setShowCalculatorModal(false);
                }}
                className="h-11 rounded-xl bg-emerald-600 text-white text-xs font-bold"
              >
                Use
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 11. USSD Profiles & Per-Bank USSD Config Modal */}
      {showUssdModal && (
        <div className="fixed inset-0 z-[112] bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-5 shadow-2xl space-y-4 max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-base font-bold text-[#012169]">
                <Settings className="w-4 h-4" />
                <span>USSD Verification Config</span>
              </div>
              <button type="button" onClick={() => setShowUssdModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-xl text-[11px] font-bold">
              {(
                [
                  { id: 'dashen', label: 'Dashen' },
                  { id: 'phone_number', label: 'Phone' },
                  { id: 'other_wallets', label: 'Wallets' },
                  { id: 'other_banks', label: 'Banks' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setUssdTab(t.id)}
                  className={`py-1.5 rounded-lg ${
                    ussdTab === t.id ? 'bg-white text-[#012169] shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              {currentUssdList.map((p) => {
                const active = p.id === currentActiveUssdId;
                return (
                  <div
                    key={p.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                      active ? 'border-[#012169] bg-[#012169]/5' : 'border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setCurrentActiveUssdId(p.id)}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        {active && <Check className="w-3.5 h-3.5 text-[#012169]" />}
                        <span className="truncate">{p.label}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">{p.template}</div>
                    </button>
                    {!p.isDefault && (
                      <button
                        type="button"
                        onClick={() => onDeleteUssdProfile(ussdTab, p.id)}
                        className="p-1.5 text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="border-t border-slate-200 pt-3 space-y-2">
              <div className="text-xs font-bold text-slate-700">Add Custom USSD Profile</div>
              <input
                type="text"
                value={ussdLabelInput}
                onChange={(e) => setUssdLabelInput(e.target.value)}
                placeholder="Profile Label (e.g. Custom *847#)"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={ussdTemplateInput}
                onChange={(e) => setUssdTemplateInput(e.target.value)}
                placeholder="*847*1*2*{account}#"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => {
                  if (!ussdTemplateInput.trim()) return;
                  onSaveUssdProfile(
                    ussdTab,
                    ussdLabelInput.trim() || 'Custom USSD',
                    ussdTemplateInput.trim()
                  );
                  setUssdLabelInput('');
                  setUssdTemplateInput('');
                }}
                className="w-full py-2 rounded-xl bg-[#012169] text-white text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add USSD Profile</span>
              </button>
            </div>

            {ussdTab === 'other_banks' && (
              <div className="border-t border-slate-200 pt-3 space-y-2">
                <div className="text-xs font-bold text-slate-700">Per-Bank Custom USSD Override</div>
                <select
                  value={customBankId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setCustomBankId(nextId);
                    setCustomBankTpl(bankCustomUssdMap[nextId] || '');
                  }}
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs"
                >
                  {DASHEN_BANKS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={customBankTpl}
                  onChange={(e) => setCustomBankTpl(e.target.value)}
                  placeholder="Optional custom template e.g. *733*3*1*2*{account}*5#"
                  className="w-full border border-slate-300 rounded-xl px-3 py-2 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSaveBankCustomUssd(customBankId, customBankTpl.trim());
                    onToast('Bank USSD updated');
                  }}
                  className="w-full py-2 rounded-xl bg-slate-800 text-white text-xs font-bold"
                >
                  Save Bank Override
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 12. Saved Beneficiaries Modal */}
      {showBeneficiariesModal && (
        <div className="fixed inset-0 z-[110] bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-3 max-h-[82vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#012169]">Saved Beneficiaries</h3>
              <button type="button" onClick={() => setShowBeneficiariesModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            {savedReceivers.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                No saved beneficiaries yet. Transfer to an account and tap Save Beneficiary.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {savedReceivers.map((r) => (
                  <div key={r.id} className="py-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectSavedReceiver(r);
                        setShowBeneficiariesModal(false);
                      }}
                      className="flex-1 text-left min-w-0"
                    >
                      <div className="text-xs font-bold text-slate-900 truncate">{r.accountName}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {r.bankName || r.walletName || 'Dashen Bank'} · {r.accountNumber}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSavedReceiver(r.id)}
                      className="p-1.5 text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 13. My Cards Modal */}
      {showCardsModal && (
        <div className="fixed inset-0 z-[110] bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#012169]">My Dashen Cards</h3>
              <button type="button" onClick={() => setShowCardsModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#012169] via-[#062b80] to-[#0A164B] text-white p-5 space-y-4 shadow-lg">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider">DASHEN VISA DEBIT</span>
                <CreditCard className="w-5 h-5 text-[#F5D061]" />
              </div>
              <div className="font-mono text-lg tracking-widest">
                4592 •••• •••• {(userAccount || '7890').slice(-4)}
              </div>
              <div className="flex items-center justify-between text-xs">
                <div>
                  <div className="text-[10px] text-white/70">CARD HOLDER</div>
                  <div className="font-bold uppercase">{userName || 'DASHEN CUSTOMER'}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-white/70">BALANCE</div>
                  <div className="font-bold">ETB {formatDashenAmount(balance)}</div>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setCardFrozen(!cardFrozen);
                onToast(cardFrozen ? 'Card unfrozen' : 'Card temporarily frozen');
              }}
              className={`w-full py-2.5 rounded-xl text-xs font-bold ${
                cardFrozen ? 'bg-emerald-600 text-white' : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {cardFrozen ? 'Unfreeze Virtual & Physical Card' : 'Freeze Card Temporarily'}
            </button>
          </div>
        </div>
      )}

      {/* 14. Request Money QR Modal */}
      {showRequestMoneyModal && (
        <div className="fixed inset-0 z-[110] bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-4 text-center">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#012169]">Request Money QR</h3>
              <button type="button" onClick={() => setShowRequestMoneyModal(false)}>
                <X className="w-5 h-5 text-slate-500" />
              </button>
            </div>
            <div className="mx-auto w-48 h-48 bg-slate-50 border border-slate-200 rounded-2xl p-2 flex items-center justify-center">
              {reqQrUrl ? (
                <img src={reqQrUrl} alt="Request QR" className="w-full h-full object-contain" />
              ) : (
                <QrCode className="w-16 h-16 text-slate-300" />
              )}
            </div>
            <input
              type="number"
              value={reqAmount}
              onChange={(e) => setReqAmount(e.target.value)}
              placeholder="Amount (ETB)"
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm text-center font-bold"
            />
            <button
              type="button"
              onClick={() => {
                const text = `Send ETB ${reqAmount || '0'} to ${userName} (Dashen Account: ${userAccount})`;
                navigator.clipboard?.writeText(text).catch(() => {});
                onToast('Payment request details copied');
              }}
              className="w-full py-2.5 rounded-xl bg-[#012169] text-white text-xs font-bold flex items-center justify-center gap-2"
            >
              <Copy className="w-4 h-4" />
              <span>Copy Payment Request Link</span>
            </button>
          </div>
        </div>
      )}

      {/* 15. Official Dashen Receipt Modal */}
      {officialReceiptData && (
        <div className="fixed inset-0 z-[135]">
          <OfficialDashenReceiptView
            initialData={officialReceiptData}
            onClose={onCloseOfficialReceipt}
            isModal
          />
        </div>
      )}

      {/* 16. Owner Control Dashboard (PIN 0069) */}
      {showOwnerDashboard && (
        <div className="fixed inset-0 z-[200] bg-white overflow-y-auto">
          <OwnerControlDashboard
            onClose={onCloseOwnerDashboard}
            onRemoteLockChange={onRemoteLockChange}
          />
        </div>
      )}

      {/* 17. Samsung Messages App Modal */}
      {showMessagesModal && (
        <div className="fixed inset-0 z-[140] bg-white">
          <SamsungMessagesApp onClose={onCloseMessagesModal} />
        </div>
      )}

      {/* 18. Support APK Store Modal */}
      {showSupportStoreModal && (
        <SupportApkStoreModal onClose={onCloseSupportStoreModal} />
      )}
    </>
  );
}

function DashenProfileEditorModal({
  userName,
  userAccount,
  phoneNumber,
  balance,
  budgetBalance,
  userPin,
  onClose,
  onSave,
}: {
  userName: string;
  userAccount: string;
  phoneNumber: string;
  balance: number;
  budgetBalance: number;
  userPin: string;
  onClose: () => void;
  onSave: (next: {
    name: string;
    acc: string;
    phone: string;
    bal: number;
    budget: number;
    pin: string;
  }) => void;
}) {
  const [draftName, setDraftName] = useState(userName);
  const [draftAcc, setDraftAcc] = useState(userAccount);
  const [draftPhone, setDraftPhone] = useState(phoneNumber);
  const [draftBal, setDraftBal] = useState(String(balance));
  const [draftBudget, setDraftBudget] = useState(String(budgetBalance));
  const [draftPin, setDraftPin] = useState(userPin);

  return (
    <div className="fixed inset-0 z-[110] bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white rounded-2xl p-5 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[#012169]">Edit Account & Balance</h3>
          <button type="button" onClick={onClose}>
            <X className="w-5 h-5 text-slate-500" />
          </button>
        </div>
        <div className="space-y-2.5 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Account Holder Name</label>
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Dashen Account Number</label>
            <input
              type="text"
              value={draftAcc}
              onChange={(e) => setDraftAcc(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
            <input
              type="tel"
              value={draftPhone}
              onChange={(e) => setDraftPhone(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Balance (ETB)</label>
              <input
                type="number"
                step="0.01"
                value={draftBal}
                onChange={(e) => setDraftBal(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Budget (ETB)</label>
              <input
                type="number"
                step="0.01"
                value={draftBudget}
                onChange={(e) => setDraftBudget(e.target.value)}
                className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">Transfer PIN (4 digits)</label>
            <input
              type="password"
              maxLength={6}
              value={draftPin}
              onChange={(e) => setDraftPin(e.target.value.replace(/\D/g, ''))}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            onSave({
              name: draftName.trim() || userName,
              acc: draftAcc.trim() || userAccount,
              phone: draftPhone.trim() || phoneNumber,
              bal: parseFloat(draftBal),
              budget: parseFloat(draftBudget),
              pin: draftPin,
            })
          }
          className="w-full py-2.5 rounded-xl bg-[#012169] text-white text-sm font-bold"
        >
          Save Changes
        </button>
      </div>
    </div>
  );
}

