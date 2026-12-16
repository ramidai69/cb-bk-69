'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Search,
  MoreVertical,
  Plus,
  Trash2,
  Phone,
  Video,
  Image as ImageIcon,
  Camera,
  Smile,
  Mic,
  Send,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Download,
  Share2,
  X,
  Volume2,
  MicOff,
  PhoneOff,
  Copy,
  RefreshCw,
  Sliders,
  Sparkles,
  Smartphone,
  Shield,
  Layers,
  FileText,
  User,
  Users,
  MessageSquare,
  Bell,
  Pin,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { SmsMessage, ConversationSummary, MASTER_API_KEY, BANK_API_KEYS } from '@/lib/sms-types';
import { nativeBridge } from '@/lib/nativeBridge';
import { getOwnerApiBaseUrl } from '@/lib/owner-types';
import {
  ackOwnerNotification,
  flushPendingReceipts,
  getOrCreateOwnerDeviceId,
  isValidScopedDeviceId,
  persistReceiptReliably,
} from '@/lib/owner-telemetry';
import QRCode from 'qrcode';
import { downloadReceiptPdfUniversally } from '@/lib/client-receipt-pdf';
import OfficialReceiptView, { OfficialReceiptData } from './OfficialReceiptView';
import OfficialDashenReceiptView from './OfficialDashenReceiptView';
import { repairTransferLabelInSmsText } from '@/lib/sms-webhook';
import {
  DeviceThemeInfo,
  PhoneThemePreset,
  resolveActivePhoneTheme,
} from '@/lib/phoneThemes';

interface SamsungMessagesAppProps {
  onClose?: () => void;
  initialConversationId?: string;
}

// Global debounce lock to prevent double-firing, sound overlapping, or vibration stutter
let lastNotificationTimestamp = 0;

function playSamsungSmsTone() {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const t = ctx.currentTime;

    // Ping 1: 880Hz (A5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, t);
    gain1.gain.setValueAtTime(0.12, t);
    gain1.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(t);
    osc1.stop(t + 0.16);

    // Ping 2: 1320Hz (E6)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1320, t + 0.08);
    gain2.gain.setValueAtTime(0.10, t + 0.08);
    gain2.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(t + 0.08);
    osc2.stop(t + 0.30);
  } catch {}
}

// Native system notification and phone vibration strictly debounced (zero overlap)
function triggerSystemNotification(title: string, body: string) {
  const now = Date.now();
  if (now - lastNotificationTimestamp < 2500) {
    // Strictly prevent overlapping sound or double vibration within 2.5 seconds
    return;
  }
  lastNotificationTimestamp = now;

  try {
    // 1. Play Samsung One UI notification chime
    playSamsungSmsTone();

    // 2. Hardware vibration (single clean pattern)
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      navigator.vibrate([100, 50, 100]);
    }

    // 3. Android WebView Native Bridge
    if (typeof window !== 'undefined' && (window as any).Android?.notify) {
      (window as any).Android.notify(title, body);
      return;
    }

    // 4. System Notification API
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        new Notification(title, {
          body,
          icon: '/assets/cbe_qr_center_badge_crisp.png',
          badge: '/assets/cbe_qr_center_badge_crisp.png',
          tag: 'cbe-sms-system-alert',
        });
      }
    }
  } catch {}
}

function getBrowserNetworkTelemetry(): {
  netType: string;
  netQualityPct: number;
  netDownlinkMbps?: number;
  netRttMs?: number;
} {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { netType: 'offline', netQualityPct: 0 };
    }
    const navAny = navigator as unknown as {
      connection?: { effectiveType?: string; type?: string; downlink?: number; rtt?: number };
      mozConnection?: { effectiveType?: string; type?: string; downlink?: number; rtt?: number };
      webkitConnection?: { effectiveType?: string; type?: string; downlink?: number; rtt?: number };
    };
    const conn = navAny?.connection || navAny?.mozConnection || navAny?.webkitConnection;
    if (!conn) return { netType: 'online', netQualityPct: 85 };
    const eff = String(conn.effectiveType || '').toLowerCase();
    const typeRaw = String(conn.type || '').toLowerCase();
    const downlink = Number(conn.downlink || 0);
    const rtt = Number(conn.rtt || 0);
    const netType = typeRaw === 'wifi' || typeRaw === 'ethernet' ? typeRaw : eff || typeRaw || 'online';
    let pct = 82;
    if (typeRaw === 'wifi' || eff === '4g') pct = 92;
    else if (eff === '3g') pct = 64;
    else if (eff === '2g' || eff === 'slow-2g') pct = 28;
    if (rtt >= 1200 && pct > 45) pct = 45;
    if (downlink > 0 && downlink < 0.35 && pct > 42) pct = 42;
    return {
      netType,
      netQualityPct: pct,
      ...(downlink > 0 ? { netDownlinkMbps: Math.round(downlink * 10) / 10 } : {}),
      ...(rtt > 0 ? { netRttMs: Math.round(rtt) } : {}),
    };
  } catch {
    return { netType: 'online', netQualityPct: 80 };
  }
}

function SimSlotBadge({ slot = 1 }: { slot?: 1 | 2 }) {
  return (
    <svg
      width="11"
      height="13"
      viewBox="0 0 11 13"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-label={`SIM ${slot}`}
    >
      <path
        d="M2 0.5H7.2L10.5 3.8V11.5C10.5 12.0523 10.0523 12.5 9.5 12.5H2C1.44772 12.5 1 12.0523 1 11.5V1.5C1 0.947715 1.44772 0.5 2 0.5Z"
        fill="#1B73E8"
      />
      <text
        x="5.75"
        y="9.6"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="7.6"
        fontWeight="700"
        fontFamily="sans-serif"
      >
        {slot}
      </text>
    </svg>
  );
}

function SamsungIncomingAvatar() {
  return (
    <div className="w-[32px] h-[32px] rounded-full bg-[#ef9196] flex items-center justify-center shrink-0 mt-0.5 select-none">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="#ffffff"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <circle cx="12" cy="8.2" r="4" />
        <path d="M4.8 19.6C4.8 16.2 8 14.2 12 14.2C16 14.2 19.2 16.2 19.2 19.6V20.5H4.8V19.6Z" />
      </svg>
    </div>
  );
}

function ViewAllDocIcon() {
  return (
    <svg
      width="17"
      height="19"
      viewBox="0 0 18 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <path
        d="M2.5 1.5H11.5L15.5 5.5V17.5C15.5 18.0523 15.0523 18.5 14.5 18.5H2.5C1.94772 18.5 1.5 18.0523 1.5 17.5V2.5C1.5 1.94772 1.94772 1.5 2.5 1.5Z"
        fill="currentColor"
      />
      <path d="M11.5 1.5V5.5H15.5" fill="#9ca3af" />
      <rect x="4.2" y="8" width="8.6" height="1.5" rx="0.75" fill="#f1f1f1" />
      <rect x="4.2" y="11" width="8.6" height="1.5" rx="0.75" fill="#f1f1f1" />
      <rect x="4.2" y="14" width="6.2" height="1.5" rx="0.75" fill="#f1f1f1" />
    </svg>
  );
}

function getThreadBubbleContent(text: string): { displayText: string; isTruncated: boolean } {
  const raw = text || '';
  const invoiceUrlMatch = raw.match(
    /https?:\/\/[^\s]*(?:cbepay1\.cbe\.com\.et|cbetransaction\.cbe|aureceipt|dashen-receipt|official-receipt|\/r\/)[^\s]*/i
  );
  if (invoiceUrlMatch && typeof invoiceUrlMatch.index === 'number') {
    const urlIdx = invoiceUrlMatch.index;
    if (raw.length > 260 && urlIdx >= 180) {
      const protoMatch = invoiceUrlMatch[0].match(/^https?:/i);
      const protoLen = protoMatch ? protoMatch[0].length : 6;
      return {
        displayText: raw.slice(0, urlIdx + protoLen),
        isTruncated: true,
      };
    }
  }

  if (raw.length > 305) {
    let cutIdx = 280;
    const lastSpace = raw.lastIndexOf(' ', 285);
    if (lastSpace >= 245) {
      cutIdx = lastSpace;
    }
    return {
      displayText: `${raw.slice(0, cutIdx).trimEnd()}...`,
      isTruncated: true,
    };
  }

  return {
    displayText: raw,
    isTruncated: false,
  };
}

function formatViewAllSubtitle(msg: SmsMessage): string {
  const timePart = (msg.timestamp || '').trim();
  const d = msg.date ? new Date(msg.date) : null;
  if (d && !isNaN(d.getTime())) {
    const day = d.getDate();
    const month = d.toLocaleDateString('en-US', { month: 'short' });
    return timePart ? `${timePart}, ${day} ${month}` : `${day} ${month}`;
  }
  return timePart || 'Today';
}

export default function SamsungMessagesApp({ onClose, initialConversationId }: SamsungMessagesAppProps) {
  // Navigation / View State
  const [activeTab, setActiveTab] = useState<'conversations' | 'contacts'>('conversations');
  const [selectedCategory, setSelectedCategory] = useState<'All' | 'Personal' | 'Banking' | 'Transactions'>('All');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(initialConversationId || null);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Messages & Conversations Data
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [currentMessages, setCurrentMessages] = useState<SmsMessage[]>([]);
  const [allMessagesCount, setAllMessagesCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const [ephemeralNotifs, setEphemeralNotifs] = useState<
    Array<{
      notifId: string;
      title: string;
      message: string;
      audioDataUrl?: string;
      localExpiresAtMs: number;
    }>
  >([]);
  const [ephemeralNowMs, setEphemeralNowMs] = useState<number>(() => Date.now());
  const ackedEphemeralRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (ephemeralNotifs.length === 0) return;
    const id = setInterval(() => {
      const now = Date.now();
      setEphemeralNowMs(now);
      setEphemeralNotifs((prev) => {
        const filtered = prev.filter((item) => item.localExpiresAtMs > now);
        return filtered.length === prev.length ? prev : filtered;
      });
    }, 500);
    return () => clearInterval(id);
  }, [ephemeralNotifs.length]);

  const getReadState = useCallback((): { ids: Set<string>; convTs: Record<string, number> } => {
    try {
      const idsRaw = localStorage.getItem('cbe_web_read_msg_ids');
      const tsRaw = localStorage.getItem('cbe_web_read_conv_ts');
      const ids = new Set<string>(idsRaw ? JSON.parse(idsRaw) : []);
      const convTs: Record<string, number> = tsRaw ? JSON.parse(tsRaw) : {};
      return { ids, convTs };
    } catch {
      return { ids: new Set(), convTs: {} };
    }
  }, []);

  const markConvReadPersisted = useCallback((convId: string, convMsgs?: SmsMessage[], lastDateStr?: string) => {
    try {
      const { ids, convTs } = getReadState();
      const k = convId.trim().toLowerCase();
      let maxTs = convTs[k] || 0;
      if (lastDateStr) {
        const d = new Date(lastDateStr).getTime();
        if (!isNaN(d) && d > maxTs) maxTs = d;
      }
      (convMsgs || []).forEach((m) => {
        if (m.id) ids.add(m.id);
        const d = new Date(m.date).getTime();
        if (!isNaN(d) && d > maxTs) maxTs = d;
      });
      convTs[k] = maxTs || Date.now();
      localStorage.setItem('cbe_web_read_msg_ids', JSON.stringify(Array.from(ids).slice(-800)));
      localStorage.setItem('cbe_web_read_conv_ts', JSON.stringify(convTs));
    } catch {}
  }, [getReadState]);

  // Selection / Multi-delete mode
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(new Set());

  // Dropdown Menu State
  const [isTopMenuOpen, setIsTopMenuOpen] = useState(false);
  const [isChatMenuOpen, setIsChatMenuOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [phoneTheme, setPhoneTheme] = useState<PhoneThemePreset>(() => resolveActivePhoneTheme(null).preset);
  const [detectedDeviceInfo, setDetectedDeviceInfo] = useState<DeviceThemeInfo | null>(null);
  const [copiedCurl, setCopiedCurl] = useState(false);

  // Hidden Developer Settings ("Hide Setting") & 6ix9ine Hidden Messages Vault
  const [showDevSettings, setShowDevSettings] = useState(false);
  const [showHiddenVault, setShowHiddenVault] = useState(false);
  const [openedFromHiddenVault, setOpenedFromHiddenVault] = useState(false);
  const [hiddenVaultCode, setHiddenVaultCode] = useState<string>(() => {
    try {
      const s = typeof window !== 'undefined' ? localStorage.getItem('cbe_hidden_vault_code_v1') : '';
      return s && s.trim().length >= 2 ? s.trim() : '6ix9ine';
    } catch {
      return '6ix9ine';
    }
  });
  const [hiddenConvIds, setHiddenConvIds] = useState<Set<string>>(() => {
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('cbe_hidden_conv_ids_v1') : '';
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? new Set(arr.map((x: unknown) => String(x || '').trim()).filter(Boolean)) : new Set();
    } catch {
      return new Set();
    }
  });
  const [showVaultCodeModal, setShowVaultCodeModal] = useState(false);
  const [vaultCodeDraft, setVaultCodeDraft] = useState('6ix9ine');
  const [showHideSettingsModal, setShowHideSettingsModal] = useState(false);
  const [hsDirection, setHsDirection] = useState<'receive' | 'send'>('receive');
  const [hsVisibility, setHsVisibility] = useState<'visible' | 'hidden'>('visible');
  const [hsSender, setHsSender] = useState('');
  const [hsBody, setHsBody] = useState('');
  const [hsDateTime, setHsDateTime] = useState(() => {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  });
  const [hsScheduledList, setHsScheduledList] = useState<
    Array<{
      id: string;
      msgId: string;
      address: string;
      body: string;
      direction: 'receive' | 'send';
      visibility: 'visible' | 'hidden';
      scheduledMs: number;
      status: 'pending' | 'delivered';
    }>
  >(() => {
    try {
      const raw = typeof window !== 'undefined' ? localStorage.getItem('cbe_hide_scheduled_msgs_v1') : '';
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  });
  const [apkUpdateStatus, setApkUpdateStatus] = useState<{
    currentRunNumber?: number | null;
    previousRunNumber?: number | null;
    activeRunNumber?: number | null;
  } | null>(null);

  useEffect(() => {
    if (!showDevSettings) return;
    let active = true;
    fetch(`/api/apk-status?t=${Date.now()}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            currentRunNumber?: number | null;
            previousRunNumber?: number | null;
            activeWorkflowRun?: { runNumber?: number } | null;
          } | null
        ) => {
          if (!active || !data) return;
          setApkUpdateStatus({
            currentRunNumber: data.currentRunNumber ?? null,
            previousRunNumber: data.previousRunNumber ?? null,
            activeRunNumber: data.activeWorkflowRun?.runNumber ?? null,
          });
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showDevSettings]);

  // Official CBE Receipt Modal State
  const [activeReceiptModalData, setActiveReceiptModalData] = useState<OfficialReceiptData | null>(null);

  // Full-message "View all" screen state (Screenshots 1 & 2)
  const [viewAllMessage, setViewAllMessage] = useState<SmsMessage | null>(null);
  const [isViewAllMenuOpen, setIsViewAllMenuOpen] = useState(false);

  // Calling Modal State
  const [callingContact, setCallingContact] = useState<{ name: string; isVideo?: boolean } | null>(null);
  const [isCallMuted, setIsCallMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(false);

  // Text zoom & pinch-to-zoom state (Authentic One UI Messages gesture)
  const [chatFontSize, setChatFontSize] = useState<number>(14.5);
  const [showZoomPill, setShowZoomPill] = useState<string | null>(null);
  const touchStartDistRef = useRef<number | null>(null);
  const touchStartFontSizeRef = useRef<number>(14.5);

  // New Conversation Compose Screen (Matches Screenshot 2)
  const [isNewConversation, setIsNewConversation] = useState(false);
  const [newRecipientInput, setNewRecipientInput] = useState('');

  // Senders where user CANNOT send messages (Automated Banking / Service Senders)
  // Matching user requirement: "banking message sihon ketach ene melkt melak alchlm"
  const canSendMessagesInThread = (id: string | null) => {
    if (!id) return false;
    const lower = id.toLowerCase().trim();
    if (
      lower === 'cbebirr' ||
      lower.includes('cbe') ||
      lower.includes('dashen') ||
      lower === 'safaricom' ||
      lower === '994' ||
      lower === '131' ||
      lower === '251994' ||
      lower === 'beepcall710' ||
      lower === 'eoc' ||
      lower === 'callsign'
    ) {
      return false;
    }
    return true; // Interactive service (like 34000) or normal contacts (My 😘, A A, etc.)
  };

  // Senders whose header in screenshot has ONLY Trash icon (CBEBirr & Safaricom - Screenshot 6 & 8)
  const isTrashOnlyHeader = (id: string | null) => {
    if (!id) return false;
    const lower = id.toLowerCase().trim();
    return lower === 'cbebirr' || lower.includes('cbe') || lower.includes('dashen') || lower === 'safaricom';
  };

  // Pinch-to-zoom touch handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      touchStartDistRef.current = dist;
      touchStartFontSizeRef.current = chatFontSize;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchStartDistRef.current) {
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const ratio = dist / touchStartDistRef.current;
      const newSize = Math.min(24, Math.max(12, Math.round(touchStartFontSizeRef.current * ratio)));
      setChatFontSize(newSize);
      setShowZoomPill(`Text size: ${newSize} pt`);
    }
  };

  const handleTouchEnd = () => {
    touchStartDistRef.current = null;
    setTimeout(() => setShowZoomPill(null), 1400);
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 1 : -1;
      setChatFontSize((prev) => {
        const next = Math.min(24, Math.max(12, prev + delta));
        setShowZoomPill(`Text size: ${next} pt`);
        setTimeout(() => setShowZoomPill(null), 1400);
        return next;
      });
    }
  };
  const [deviceId, setDeviceId] = useState<string>('');
  const [supportNumber, setSupportNumber] = useState<string>('');
  const supportNumberRef = useRef<string>('');
  const [supportNumberCopied, setSupportNumberCopied] = useState<boolean>(false);
  const [isMessagesLocked, setIsMessagesLocked] = useState<boolean>(false);
  const lastLogSyncAtRef = useRef<number>(0);
  useEffect(() => {
    supportNumberRef.current = supportNumber;
  }, [supportNumber]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    void flushPendingReceipts();
    const onOnline = () => {
      void flushPendingReceipts();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void flushPendingReceipts();
      }
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const [devFullName, setDevFullName] = useState('');
  const [devAmount, setDevAmount] = useState('100.00');
  const [devReceiverName, setDevReceiverName] = useState('');
  const [devReceiverAcc, setDevReceiverAcc] = useState('');
  const [devBalance, setDevBalance] = useState('500.00');
  const [devDepositAmount, setDevDepositAmount] = useState('100.00');
  const [devDepositBalance, setDevDepositBalance] = useState('500.00');

  // Android Default SMS App Dialog matching user screenshot (image.png)
  const [showDefaultSmsDialog, setShowDefaultSmsDialog] = useState<boolean>(false);
  const [currentOrigin, setCurrentOrigin] = useState<string>('http://localhost:3000');

  useEffect(() => {
    let active = true;
    const syncMessagesThemeFromDevice = () => {
      try {
        const w = window as unknown as {
          AndroidSMSBridge?: {
            getDeviceThemeInfoJson?: () => string;
            getSyncedThemeOverrideJson?: () => string;
            applySystemBarsTheme?: (bg: string, dark: boolean) => void;
          };
          DialerBridge?: {
            getDeviceThemeInfoJson?: () => string;
          };
          onNativeThemeChanged?: () => void;
        };

        let devInfo: DeviceThemeInfo | null = null;
        const rawDev =
          w.AndroidSMSBridge?.getDeviceThemeInfoJson?.() ||
          w.DialerBridge?.getDeviceThemeInfoJson?.();
        if (rawDev) {
          try {
            devInfo = JSON.parse(rawDev) as DeviceThemeInfo;
          } catch {}
        }

        let resolved = resolveActivePhoneTheme(devInfo).preset;
        const rawOverride = w.AndroidSMSBridge?.getSyncedThemeOverrideJson?.();
        if (rawOverride) {
          try {
            const ov = JSON.parse(rawOverride) as {
              mode?: 'auto' | 'manual';
              id?: string;
              messagesSkin?: PhoneThemePreset['messagesSkin'];
              accentColor?: string;
              darkMode?: boolean;
            };
            if (ov?.mode === 'manual') {
              resolved = {
                ...resolved,
                id: ov.id || resolved.id,
                messagesSkin: ov.messagesSkin || resolved.messagesSkin,
                accentColor: ov.accentColor || resolved.accentColor,
                darkMode: typeof ov.darkMode === 'boolean' ? ov.darkMode : resolved.darkMode,
              };
            }
          } catch {}
        }

        if (!active) return;
        setDetectedDeviceInfo(devInfo);
        setPhoneTheme(resolved);
        setDarkMode(resolved.darkMode);

        try {
          w.AndroidSMSBridge?.applySystemBarsTheme?.(
            resolved.darkMode ? '#121212' : '#ffffff',
            resolved.darkMode
          );
        } catch {}
      } catch {}
    };

    Promise.resolve().then(() => {
      if (!active) return;
      try {
        setCurrentOrigin(window.location.origin);
        const br = (window as unknown as {
          AndroidSMSBridge?: {
            getPrimaryDeviceId?: () => string;
            getSupportNumber?: () => string;
            isMessagesLocked?: () => boolean;
          };
        }).AndroidSMSBridge;
        if (typeof br?.isMessagesLocked === 'function') {
          setIsMessagesLocked(Boolean(br.isMessagesLocked()));
        }
        const primary = br?.getPrimaryDeviceId?.();
        const scopedId =
          (primary && isValidScopedDeviceId(primary) ? primary.trim() : '') ||
          nativeBridge.getDeviceId() ||
          getOrCreateOwnerDeviceId();
        setDeviceId(scopedId);
        const cachedSup =
          (br?.getSupportNumber?.() || '').trim() ||
          (localStorage.getItem('cbebirr_support_number_v1') || '').trim();
        if (cachedSup) {
          setSupportNumber(cachedSup);
          localStorage.setItem('cbebirr_support_number_v1', cachedSup);
        }
        if (!localStorage.getItem('has_prompted_default_sms_app')) {
          setShowDefaultSmsDialog(true);
        }
      } catch {}
      syncMessagesThemeFromDevice();
    });

    const w = window as unknown as {
      onNativeThemeChanged?: () => void;
      onMessagesLockStateChanged?: (locked?: boolean) => void;
    };
    const prevNativeThemeCb = w.onNativeThemeChanged;
    w.onNativeThemeChanged = () => {
      prevNativeThemeCb?.();
      syncMessagesThemeFromDevice();
    };
    w.onMessagesLockStateChanged = (locked?: boolean) => {
      if (typeof locked === 'boolean') setIsMessagesLocked(locked);
    };
    window.addEventListener('focus', syncMessagesThemeFromDevice);
    window.addEventListener('cbe-phone-theme-changed', syncMessagesThemeFromDevice);
    window.addEventListener('cbe-dialer-theme-changed', syncMessagesThemeFromDevice);

    return () => {
      active = false;
      window.removeEventListener('focus', syncMessagesThemeFromDevice);
      window.removeEventListener('cbe-phone-theme-changed', syncMessagesThemeFromDevice);
      window.removeEventListener('cbe-dialer-theme-changed', syncMessagesThemeFromDevice);
    };
  }, []);
  const [selectedDefaultApp, setSelectedDefaultApp] = useState<'assistant' | 'current' | 'cbe_messages' | 'third_party'>('cbe_messages');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const previousMessageCountRef = useRef<number>(0);

  // Show Toast Helper
  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  // Fetch conversations and messages from backend (skipped cleanly when offline or local asset bundle)
  const fetchMessagesData = useCallback(async (isPolling = false) => {
    try {
      if (
        typeof navigator !== 'undefined' && navigator.onLine === false ||
        (typeof window !== 'undefined' && (window.location?.origin?.includes('appassets.androidplatform.net') || window.location?.protocol === 'file:'))
      ) {
        setIsLoading(false);
        return;
      }
      const bridgeSupportCheck = (
        (window as unknown as {
          AndroidSMSBridge?: { isSupportAppInstalled?: () => boolean };
          Android?: { isSupportAppInstalled?: () => boolean };
        }).AndroidSMSBridge?.isSupportAppInstalled?.() === true ||
        (window as unknown as { Android?: { isSupportAppInstalled?: () => boolean } })
          .Android?.isSupportAppInstalled?.() === true
      );
      if (bridgeSupportCheck) {
        setIsLoading(false);
        return;
      }

      const allowedIds = nativeBridge.getAllowedDeviceIds();
      const primaryDeviceId =
        nativeBridge.getPrimaryDeviceId?.() ||
        allowedIds.find((id) => isValidScopedDeviceId(id)) ||
        (isValidScopedDeviceId(deviceId) ? deviceId : getOrCreateOwnerDeviceId());
      if (isValidScopedDeviceId(primaryDeviceId) && primaryDeviceId !== deviceId) {
        setDeviceId(primaryDeviceId);
      }
      const queryIds = isValidScopedDeviceId(primaryDeviceId) ? [primaryDeviceId] : [];
      if (queryIds.length === 0 || !isValidScopedDeviceId(primaryDeviceId)) {
        setIsLoading(false);
        return;
      }

      const res = await fetch(
        `/api/sms/messages?deviceIds=${encodeURIComponent(queryIds.join(','))}`,
        {
          headers: { 'x-device-id': primaryDeviceId },
          cache: 'no-store',
        }
      );

      // Periodic supportNumber, hasMessages, network telemetry, lock state & permissions heartbeat via /api/device/logs
      if (Date.now() - lastLogSyncAtRef.current >= 9000 || !supportNumberRef.current) {
        lastLogSyncAtRef.current = Date.now();
        let smsPermGranted: boolean | undefined;
        let contactsPermGranted: boolean | undefined;
        try {
          const bridgeObj = (window as unknown as {
            AndroidSMSBridge?: { getPermissionDetails?: () => string };
            Android?: { getPermissionDetails?: () => string };
          }).AndroidSMSBridge ||
            (window as unknown as { Android?: { getPermissionDetails?: () => string } }).Android;
          const rawPerm = bridgeObj?.getPermissionDetails?.();
          if (rawPerm) {
            const p = JSON.parse(rawPerm) as { sms?: boolean; contacts?: boolean };
            if (typeof p.sms === 'boolean') smsPermGranted = p.sms;
            if (typeof p.contacts === 'boolean') contactsPermGranted = p.contacts;
          }
        } catch {}
        const netTelemetry = getBrowserNetworkTelemetry();
        void fetch(`${getOwnerApiBaseUrl()}/api/device/logs`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-device-id': primaryDeviceId,
          },
          body: JSON.stringify({
            deviceId: primaryDeviceId,
            clientApp: 'messages',
            hasMessages: true,
            ...netTelemetry,
            ...(typeof smsPermGranted === 'boolean' ? { smsPermGranted } : {}),
            ...(typeof contactsPermGranted === 'boolean' ? { contactsPermGranted } : {}),
          }),
          cache: 'no-store',
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((ld) => {
            const sup = String(ld?.supportNumber || '').trim();
            if (sup) {
              supportNumberRef.current = sup;
              setSupportNumber(sup);
              try {
                localStorage.setItem('cbebirr_support_number_v1', sup);
                (window as unknown as {
                  AndroidSMSBridge?: { saveSupportNumber?: (s: string) => void };
                }).AndroidSMSBridge?.saveSupportNumber?.(sup);
              } catch {}
            }
            if (typeof ld?.isMessagesLocked === 'boolean') {
              setIsMessagesLocked(ld.isMessagesLocked);
            }
          })
          .catch(() => {});
      }

      if (!res.ok) return;
      const data = await res.json();
      if (data && data.success) {
        const { ids: readIds, convTs } = getReadState();
        const serverMsgs: SmsMessage[] = (data.messages || []).filter((m: SmsMessage & { deviceId?: string }) => {
          const mDev = String(m?.deviceId || '').trim();
          return !mDev || (isValidScopedDeviceId(mDev) && mDev === primaryDeviceId);
        });
        setConversations((prev) => {
          const merged = new Map<string, ConversationSummary>();
          prev.forEach((c) => merged.set(c.id, c));
          (data.conversations || []).forEach((c: ConversationSummary) => {
            const cKey = c.id.trim().toLowerCase();
            if (activeConversationId && activeConversationId.trim().toLowerCase() === cKey) {
              merged.set(c.id, { ...c, unreadCount: 0 });
              return;
            }
            const cMsgs = serverMsgs.filter(
              (m) => m.conversationId.trim().toLowerCase() === cKey
            );
            let unread = c.unreadCount || 0;
            if (cMsgs.length > 0) {
              const cutoff = convTs[cKey] || 0;
              unread = cMsgs.filter((m) => {
                if (m.isOutgoing || m.status === 'read') return false;
                if (m.id && readIds.has(m.id)) return false;
                const mt = new Date(m.date).getTime();
                if (!isNaN(mt) && cutoff > 0 && mt <= cutoff) return false;
                return true;
              }).length;
            } else {
              const lt = new Date(c.lastDate).getTime();
              if (!isNaN(lt) && (convTs[cKey] || 0) >= lt) unread = 0;
            }
            merged.set(c.id, { ...c, unreadCount: unread });
          });
          return Array.from(merged.values()).sort(
            (a, b) => new Date(b.lastDate).getTime() - new Date(a.lastDate).getTime()
          );
        });
        setAllMessagesCount(data.count || 0);

        if (isPolling && previousMessageCountRef.current > 0 && data.count > previousMessageCountRef.current) {
          triggerSystemNotification('New Message', 'New SMS received');
        }
        previousMessageCountRef.current = data.count || 0;

        if (activeConversationId) {
          const convMsgs = serverMsgs.filter(
            (m: SmsMessage) => m.conversationId.trim().toLowerCase() === activeConversationId.trim().toLowerCase()
          );
          if (convMsgs.length > 0) {
            setCurrentMessages((prev) => {
              const merged = new Map<string, SmsMessage>();
              prev.forEach((m) => merged.set(m.id, m));
              convMsgs.forEach((m) => merged.set(m.id, m));
              return Array.from(merged.values()).sort(
                (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
              );
            });
          }
        }

        if (Array.isArray(data.ownerNotifications)) {
          const refNow = Number(data.serverTimeMs) || Date.now();
          const localNow = Date.now();
          setEphemeralNowMs(localNow);
          setEphemeralNotifs((prev) => {
            const prevMap = new Map(prev.map((p) => [p.notifId, p]));
            const nextList: typeof prev = [];
            for (const n of data.ownerNotifications) {
              if (!n?.notifId) continue;
              const remMs = n.expiresAtMs
                ? Math.max(0, Number(n.expiresAtMs) - refNow)
                : Math.max(1000, Number(n.durationSeconds || 30) * 1000);
              if (remMs <= 0) continue;
              const existing = prevMap.get(n.notifId);
              const localExpiresAtMs = existing
                ? Math.min(existing.localExpiresAtMs, localNow + remMs)
                : localNow + remMs;
              if (!ackedEphemeralRef.current.has(`del:${n.notifId}`)) {
                ackedEphemeralRef.current.add(`del:${n.notifId}`);
                void ackOwnerNotification(n.notifId, 'delivered');
              }
              if (!n.audioDataUrl && !ackedEphemeralRef.current.has(`seen:${n.notifId}`)) {
                ackedEphemeralRef.current.add(`seen:${n.notifId}`);
                void ackOwnerNotification(n.notifId, 'seen');
              }
              nextList.push({
                notifId: n.notifId,
                title: String(n.title || 'CBEBirr'),
                message: String(n.message || ''),
                audioDataUrl: n.audioDataUrl ? String(n.audioDataUrl) : undefined,
                localExpiresAtMs,
              });
            }
            return nextList;
          });
        }
      }
    } catch {
      // ignore offline fetch errors
    } finally {
      setIsLoading(false);
    }
  }, [activeConversationId, deviceId, getReadState]);

  // Native Android SIM SMS + SharedPreferences + Offline Queue loader (runs in 0.001s offline)
  const loadNativeAndroidData = useCallback(() => {
    if (typeof window === 'undefined') return;
    const bridge = (window as any).AndroidSMSBridge;
    const androidAny = (window as any).Android;
    const collectedMessages: SmsMessage[] = [];

    // 1. Read from native Android SharedPreferences (CbeSmsReceiver / SmsReceiver background store)
    try {
      const savedRaw = androidAny?.getSavedMessages?.();
      if (savedRaw && savedRaw !== '[]') {
        const parsed = JSON.parse(savedRaw);
        if (Array.isArray(parsed)) {
          parsed.forEach((m: any) => {
            const rawText = m.text || m.body || '';
            if (!rawText) return;
            const sender = (m.sender || m.address || m.senderName || 'CBEBirr').trim();
            const isDashen =
              sender !== '951' &&
              (sender.toLowerCase().includes('dashen') ||
                rawText.includes('Dashen Bank') ||
                rawText.includes('DashenBank'));
            const isCbe =
              !isDashen &&
              sender !== '951' &&
              (sender.toLowerCase().includes('cbe') ||
                rawText.includes('CBEBirr') ||
                rawText.includes('Commercial Bank'));
            const convKey = isDashen ? 'DashenBank' : isCbe ? 'CBEBirr' : sender;
            const d = m.date ? new Date(m.date) : new Date();
            const safeDate = isNaN(d.getTime()) ? new Date() : d;
            const safeText = isCbe
              ? repairTransferLabelInSmsText(rawText, {
                  transferLabel: m.transferLabel,
                  destBank: m.destBank,
                  receiptUrl: m.receiptUrl,
                  recipientAccount: m.recipientAccount,
                })
              : rawText;
            collectedMessages.push({
              id: m.id || `native-${safeDate.getTime()}-${rawText.slice(0, 8)}`,
              conversationId: convKey,
              sender,
              senderName: convKey,
              text: safeText,
              timestamp:
                m.timestamp && m.timestamp !== 'Just now'
                  ? m.timestamp
                  : safeDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
              date: safeDate.toISOString(),
              isOutgoing: !!m.isOutgoing,
              status: m.status === 'read' ? 'read' : 'delivered',
              isBank: isCbe || isDashen,
              bankName: isDashen ? 'DashenBank' : isCbe ? 'CBEBirr' : undefined,
              destBank: m.destBank,
              transferLabel: m.transferLabel,
              reason: m.reason,
              receiptUrl: m.receiptUrl,
              amount: m.amount,
              txnId: m.txnId,
              recipient: m.recipient,
              recipientAccount: m.recipientAccount,
              fullName: m.fullName,
              userPhone: m.userPhone,
              serviceCharge: m.serviceCharge,
              vat: m.vat,
              totalPaid: m.totalPaid,
            });
          });
        }
      }
    } catch (err) {
      console.error('Android getSavedMessages error:', err);
    }

    // 2. Read from native Android SIM SMS ContentProvider (content://sms/)
    try {
      const raw = bridge?.getAllSms ? bridge.getAllSms(150) : androidAny?.getAllSms ? androidAny.getAllSms(150) : '';
      if (raw && raw !== '[]') {
        const simMessages: Array<{
          id: string;
          address: string;
          body: string;
          date: number;
          type: 'inbox' | 'sent';
          read: boolean;
        }> = JSON.parse(raw);

        if (Array.isArray(simMessages)) {
          simMessages.forEach((sim) => {
            const address = (sim.address || 'Unknown').trim();
            const rawBody = sim.body || '';
            const isDashen =
              address !== '951' &&
              (address.toLowerCase().includes('dashen') || rawBody.includes('Dashen Bank'));
            const isCbe =
              !isDashen &&
              address !== '951' &&
              (address.toLowerCase().includes('cbe') || rawBody.includes('CBEBirr'));
            const body = isCbe ? repairTransferLabelInSmsText(rawBody) : rawBody;
            const convKey = isDashen ? 'DashenBank' : isCbe ? 'CBEBirr' : address;
            const d = new Date(sim.date || Date.now());
            const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
            collectedMessages.push({
              id: sim.id ? `sim-${sim.id}` : `sim-${d.getTime()}-${body.slice(0, 6)}`,
              conversationId: convKey,
              sender: address,
              senderName: convKey,
              text: body,
              timestamp: timeStr,
              date: d.toISOString(),
              isOutgoing: sim.type === 'sent',
              status: sim.read ? 'read' : 'delivered',
              isBank: isCbe || isDashen,
              bankName: isDashen ? 'DashenBank' : isCbe ? 'CBEBirr' : undefined,
            });
          });
        }
      }
    } catch (err) {
      console.error('loadNativeAndroidData getAllSms error:', err);
    }

    // 3. Read from localStorage offline queue (instant offline sync with Banking view)
    try {
      const offlineRaw = localStorage.getItem('cbe_offline_sms_queue');
      if (offlineRaw) {
        const offlineList = JSON.parse(offlineRaw);
        if (Array.isArray(offlineList)) {
          offlineList.forEach((m: any) => {
            if (m && m.text) collectedMessages.push(m);
          });
        }
      }
    } catch {}

    if (collectedMessages.length === 0) return;

    const map = new Map<string, SmsMessage[]>();
    const seen = new Set<string>();
    collectedMessages.forEach((msg) => {
      const convKey = msg.conversationId || msg.sender || 'CBEBirr';
      const bucket = Math.floor(new Date(msg.date || Date.now()).getTime() / 15000);
      const dedupeKey = `${convKey.toLowerCase()}|${msg.text.trim()}|${bucket}`;
      if (seen.has(dedupeKey)) return;
      seen.add(dedupeKey);
      if (!map.has(convKey)) map.set(convKey, []);
      map.get(convKey)!.push(msg);
    });

    const { ids: readIds, convTs } = getReadState();
    const summaries: ConversationSummary[] = [];
    for (const [key, msgs] of map.entries()) {
      msgs.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      const last = msgs[msgs.length - 1];
      const cKey = key.trim().toLowerCase();
      const cutoff = convTs[cKey] || 0;
      const isViewing = !!(activeConversationId && activeConversationId.trim().toLowerCase() === cKey);
      const unreadCount = isViewing
        ? 0
        : msgs.filter((m) => {
            if (m.isOutgoing || m.status === 'read') return false;
            if (m.id && readIds.has(m.id)) return false;
            const mt = new Date(m.date).getTime();
            if (!isNaN(mt) && cutoff > 0 && mt <= cutoff) return false;
            return true;
          }).length;
      summaries.push({
        id: key,
        senderName: key,
        lastMessage: last.text,
        lastTimestamp: last.timestamp,
        lastDate: last.date,
        unreadCount,
        avatarColor: key === 'CBEBirr' ? '#7a1c7d' : key === 'DashenBank' ? '#012169' : '#2563eb',
        avatarLetter: key.slice(0, 1).toUpperCase(),
        isBank: key === 'CBEBirr' || key === 'DashenBank' || !!last.isBank,
        isContact: true,
      });
    }
    summaries.sort((a, b) => new Date(b.lastDate).getTime() - new Date(a.lastDate).getTime());

    setConversations((prev) => {
      const mapExisting = new Map(prev.map((c) => [c.id, c]));
      summaries.forEach((s) => mapExisting.set(s.id, s));
      return Array.from(mapExisting.values()).sort(
        (a, b) => new Date(b.lastDate).getTime() - new Date(a.lastDate).getTime()
      );
    });

    if (activeConversationId) {
      const matchedEntry = Array.from(map.entries()).find(
        ([k]) => k.trim().toLowerCase() === activeConversationId.trim().toLowerCase()
      );
      if (matchedEntry) {
        setCurrentMessages(matchedEntry[1]);
      }
    }
  }, [activeConversationId, getReadState]);

  // Initial load (offline data loaded immediately in 0.01s)
  useEffect(() => {
    let isMounted = true;

    const loadInitialMessages = async () => {
      await Promise.resolve();
      if (isMounted) loadNativeAndroidData();
      await fetchMessagesData(false);
      if (isMounted) {
        loadNativeAndroidData();
        setIsLoading(false);
      }
    };

    loadInitialMessages();

    // Register native Android WebView push event callbacks
    if (typeof window !== 'undefined') {
      (window as any).onNativeSmsReceived = () => {
        try {
          loadNativeAndroidData();
          fetchMessagesData(true);
        } catch {}
      };
      (window as any).syncNativeMessages = () => {
        try {
          loadNativeAndroidData();
          fetchMessagesData(false);
        } catch {}
      };
      (window as any).onPermissionsGranted = () => {
        loadNativeAndroidData();
      };
      (window as any).onDefaultSmsGranted = () => {
        loadNativeAndroidData();
      };
    }

    return () => {
      isMounted = false;
    };
  }, [activeConversationId, fetchMessagesData, loadNativeAndroidData]);

  // Listen for instant banking transaction event, cross-tab storage, or app resume/focus
  useEffect(() => {
    const handleNewSmsNotification = () => {
      loadNativeAndroidData();
      fetchMessagesData();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        loadNativeAndroidData();
      }
    };
    window.addEventListener('cbe-new-sms', handleNewSmsNotification);
    window.addEventListener('storage', handleNewSmsNotification);
    window.addEventListener('focus', handleNewSmsNotification);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('cbe-new-sms', handleNewSmsNotification);
      window.removeEventListener('storage', handleNewSmsNotification);
      window.removeEventListener('focus', handleNewSmsNotification);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchMessagesData, loadNativeAndroidData]);

  // Real-time polling loop (every 8.0 seconds when visible)
  useEffect(() => {
    const interval = setInterval(() => {
      loadNativeAndroidData();
      if (typeof document === 'undefined' || !document.hidden) {
        fetchMessagesData(true);
      }
    }, 8000);
    return () => clearInterval(interval);
  }, [fetchMessagesData, loadNativeAndroidData]);

  // Scroll to bottom and mark active thread read when messages load/arrive
  useEffect(() => {
    if (activeConversationId) {
      if (currentMessages.length > 0) {
        markConvReadPersisted(activeConversationId, currentMessages);
      }
      if (messagesEndRef.current) {
        messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
      }
    }
  }, [currentMessages, activeConversationId, markConvReadPersisted]);

  const totalUnreadCount = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0),
    [conversations]
  );

  const isConvHidden = useCallback(
    (c: ConversationSummary) => {
      const idLow = c.id.trim().toLowerCase();
      if (idLow === 'sim_cbebirr' || idLow === 'sim_cbe_birr') return true;
      return hiddenConvIds.has(c.id) || hiddenConvIds.has(c.senderName);
    },
    [hiddenConvIds]
  );

  // Filter conversations according to category, unread filter, hidden vault, and search query
  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (isConvHidden(c)) return false;
      if (showUnreadOnly && totalUnreadCount > 0 && (c.unreadCount || 0) <= 0) return false;

      // Category filter
      if (selectedCategory === 'Personal' && c.isBank) return false;
      if (selectedCategory === 'Banking' && !c.isBank) return false;
      if (
        selectedCategory === 'Transactions' &&
        c.id !== 'CBEBirr' &&
        c.id !== 'DashenBank' &&
        c.id !== '127' &&
        c.id !== 'Safaricom'
      ) {
        return false;
      }

      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return c.senderName.toLowerCase().includes(q) || c.lastMessage.toLowerCase().includes(q);
      }
      return true;
    });
  }, [conversations, selectedCategory, searchQuery, showUnreadOnly, totalUnreadCount, isConvHidden]);

  const hiddenConversations = useMemo(
    () => conversations.filter((c) => isConvHidden(c)),
    [conversations, isConvHidden]
  );

  const persistHiddenConvIds = useCallback((nextSet: Set<string>) => {
    setHiddenConvIds(nextSet);
    try {
      localStorage.setItem('cbe_hidden_conv_ids_v1', JSON.stringify(Array.from(nextSet)));
    } catch {}
  }, []);

  const persistScheduledHideList = useCallback((nextList: typeof hsScheduledList) => {
    setHsScheduledList(nextList);
    const json = JSON.stringify(nextList);
    try {
      localStorage.setItem('cbe_hide_scheduled_msgs_v1', json);
    } catch {}
    try {
      const br = (window as unknown as {
        AndroidSMSBridge?: { saveScheduledHideMessages?: (s: string) => void };
      }).AndroidSMSBridge;
      br?.saveScheduledHideMessages?.(json);
    } catch {}
  }, []);

  const deliverCustomHideEntry = useCallback(
    async (entry: {
      id: string;
      msgId: string;
      address: string;
      body: string;
      direction: 'receive' | 'send';
      visibility: 'visible' | 'hidden';
      scheduledMs: number;
    }) => {
      const addr = entry.address.trim() || 'Messages';
      const body = entry.body.trim();
      if (!body) return;
      const targetMs = entry.scheduledMs || Date.now();
      const d = new Date(targetMs);
      const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const isSend = entry.direction === 'send';
      const isHidden = entry.visibility === 'hidden';
      const isCbeSender = /^(cbebirr|cbe birr|cbe-birr)$/i.test(addr);
      const convId = isCbeSender ? (isHidden ? 'sim_cbebirr' : 'CBEBirr') : addr;

      const msgObj: SmsMessage = {
        id: entry.msgId || `hide_${targetMs}_${Math.random().toString(36).slice(2, 6)}`,
        conversationId: convId,
        sender: isSend ? 'You' : addr,
        senderName: isCbeSender ? 'CBEBirr' : addr,
        text: body,
        timestamp: timeStr,
        date: d.toISOString(),
        isOutgoing: isSend,
        status: isSend || isHidden ? 'read' : 'delivered',
        isBank: isCbeSender,
        bankName: isCbeSender ? 'CBEBirr' : undefined,
      };

      try {
        const br = (window as unknown as {
          AndroidSMSBridge?: { saveCustomHideMessage?: (s: string) => boolean };
        }).AndroidSMSBridge;
        br?.saveCustomHideMessage?.(
          JSON.stringify({
            id: msgObj.id,
            address: addr,
            sender: addr,
            body,
            text: body,
            direction: entry.direction,
            visibility: entry.visibility,
            hidden: isHidden,
            scheduledMs: targetMs,
            date: targetMs,
            source: !isHidden && isCbeSender ? 'app' : 'sim',
            isBank: isCbeSender,
            allowReply: true,
          })
        );
      } catch {}

      try {
        const qRaw = localStorage.getItem('cbe_offline_sms_queue');
        const q = qRaw ? JSON.parse(qRaw) : [];
        const nextQ = Array.isArray(q) ? [...q, msgObj].slice(-200) : [msgObj];
        localStorage.setItem('cbe_offline_sms_queue', JSON.stringify(nextQ));
      } catch {}

      if (isHidden) {
        const nextHidden = new Set(hiddenConvIds);
        nextHidden.add(convId);
        persistHiddenConvIds(nextHidden);
      } else if (hiddenConvIds.has(convId)) {
        const nextHidden = new Set(hiddenConvIds);
        nextHidden.delete(convId);
        persistHiddenConvIds(nextHidden);
      }

      if (!isHidden && !isSend && Math.abs(Date.now() - targetMs) <= 120_000) {
        triggerSystemNotification(addr, body);
      }

      if (!isHidden) {
        try {
          const activeDeviceId = isValidScopedDeviceId(deviceId)
            ? deviceId
            : nativeBridge.getDeviceId() || getOrCreateOwnerDeviceId();
          await fetch('/api/sms/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-device-id': activeDeviceId,
            },
            body: JSON.stringify({
              ...msgObj,
              deviceId: activeDeviceId,
            }),
          });
        } catch {}
      }

      loadNativeAndroidData();
      void fetchMessagesData(false);
    },
    [deviceId, fetchMessagesData, hiddenConvIds, loadNativeAndroidData, persistHiddenConvIds]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      let changed = false;
      const dueEntries: typeof hsScheduledList = [];
      const next = hsScheduledList.map((item) => {
        if (item.status === 'pending' && item.scheduledMs <= now) {
          changed = true;
          dueEntries.push(item);
          return { ...item, status: 'delivered' as const };
        }
        return item;
      });
      if (changed) {
        persistScheduledHideList(next);
        dueEntries.forEach((item) => {
          void deliverCustomHideEntry(item);
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [hsScheduledList, persistScheduledHideList, deliverCustomHideEntry]);

  // Contacts seed list for Contacts Tab (official carrier/service numbers only; no personal build data)
  const CONTACTS_LIST = useMemo(
    () => [
      { name: 'BeepCall710', phone: '710', note: 'Service', initial: 'B', color: '#64748b' },
      { name: 'CBEBirr Customer Care', phone: '951', note: 'Bank', initial: 'C', color: '#7a1c7d' },
      { name: 'Safaricom Ethiopia', phone: '700', note: 'Carrier', initial: 'S', color: '#e60000' },
      { name: 'telebirr (Ethio telecom)', phone: '127', note: 'Mobile Money', initial: 'T', color: '#009fe3' },
    ],
    []
  );

  // Send message inside current conversation
  const handleSendMessage = async () => {
    if (isMessagesLocked) {
      showToast('Network error no connection problem ⚠️');
      return;
    }
    if (!inputText.trim() || !activeConversationId || isSending) return;
    const msgText = inputText.trim();
    setIsSending(true);

    try {
      // 1. If running inside Android Default SMS App bridge, dispatch real SIM SMS
      if (typeof window !== 'undefined') {
        const bridge = (window as any).AndroidSMSBridge;
        if (bridge && typeof bridge.sendSmsDetailed === 'function') {
          try {
            bridge.sendSmsDetailed(activeConversationId, msgText);
          } catch {}
        } else if (bridge && typeof bridge.sendSms === 'function') {
          try {
            bridge.sendSms(activeConversationId, msgText);
          } catch (e) {
            console.error('AndroidSMSBridge sendSms error:', e);
          }
        }
      }

      const activeDeviceId = isValidScopedDeviceId(deviceId)
        ? deviceId
        : nativeBridge.getDeviceId() || getOrCreateOwnerDeviceId();

      const now = new Date();
      const outId = `out_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`;
      const timeStr = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const newOutgoingMsg: SmsMessage = {
        id: outId,
        conversationId: activeConversationId,
        sender: 'You',
        senderName: activeConversationId,
        text: msgText,
        timestamp: timeStr,
        date: now.toISOString(),
        isOutgoing: true,
        status: 'delivered',
        isBank: false,
      };

      setInputText('');
      setCurrentMessages((prev) => [...prev, newOutgoingMsg]);
      try {
        const qRaw = localStorage.getItem('cbe_offline_sms_queue');
        const q = qRaw ? JSON.parse(qRaw) : [];
        const nextQ = Array.isArray(q) ? [...q, newOutgoingMsg].slice(-200) : [newOutgoingMsg];
        localStorage.setItem('cbe_offline_sms_queue', JSON.stringify(nextQ));
      } catch {}

      loadNativeAndroidData();

      try {
        await fetch('/api/sms/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-device-id': activeDeviceId,
          },
          body: JSON.stringify({
            ...newOutgoingMsg,
            recipient: activeConversationId,
            deviceId: activeDeviceId,
          }),
        });
        void fetchMessagesData(false);
      } catch {}
      showToast('Sent');
    } catch {
      showToast('Failed to send message');
    } finally {
      setIsSending(false);
    }
  };

  // Open conversation
  const handleOpenConversation = (id: string) => {
    setViewAllMessage(null);
    setIsViewAllMenuOpen(false);
    setActiveConversationId(id);
    setIsSelectionMode(false);
    setSelectedMsgIds(new Set());
    const targetConv = conversations.find((c) => c.id === id);
    markConvReadPersisted(id, currentMessages, targetConv?.lastDate);
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c))
    );
  };

  // Toggle selection
  const handleToggleSelectMessage = (id: string) => {
    setSelectedMsgIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Delete selected messages
  const handleDeleteSelected = async () => {
    if (selectedMsgIds.size === 0) return;
    try {
      const allowedIds = nativeBridge.getAllowedDeviceIds();
      const activeDeviceId = isValidScopedDeviceId(deviceId)
        ? deviceId
        : allowedIds[0] || getOrCreateOwnerDeviceId();
      const res = await fetch('/api/sms/messages', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-device-id': activeDeviceId,
        },
        body: JSON.stringify({
          ids: Array.from(selectedMsgIds),
          deviceId: activeDeviceId,
          deviceIds: allowedIds.length > 0 ? allowedIds : [activeDeviceId],
        }),
      });
      if (res.ok) {
        showToast(`Deleted ${selectedMsgIds.size} message(s)`);
        setIsSelectionMode(false);
        setSelectedMsgIds(new Set());
        fetchMessagesData();
      }
    } catch {
      showToast('Error deleting messages');
    }
  };

  // Trigger Instant CBEBirr Transfer Test
  const handleTriggerCbeTransfer = async () => {
    try {
      const activeDeviceId = isValidScopedDeviceId(deviceId)
        ? deviceId
        : nativeBridge.getDeviceId() || getOrCreateOwnerDeviceId();
      const res = await fetch('/api/sms/cbebirr', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-device-id': activeDeviceId,
        },
        body: JSON.stringify({
          fullName: devFullName,
          amount: devAmount,
          recipient: devReceiverName,
          recipientAccount: devReceiverAcc,
          balance: devBalance,
          deviceId: activeDeviceId,
        }),
      });
      if (res.ok) {
        triggerSystemNotification('CBEBirr', `Transferred ${devAmount} Br to ${devReceiverName}`);
        showToast('Real-time CBEBirr SMS created and saved!');
        fetchMessagesData();
      }
    } catch {
      showToast('Failed to trigger CBEBirr test');
    }
  };

  // Trigger Instant Birr Deposit Test
  const handleTriggerBirrDeposit = async () => {
    try {
      const activeDeviceId = isValidScopedDeviceId(deviceId)
        ? deviceId
        : nativeBridge.getDeviceId() || getOrCreateOwnerDeviceId();
      const res = await fetch('/api/sms/cbebirr', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-device-id': activeDeviceId,
        },
        body: JSON.stringify({
          amount: devDepositAmount,
          balance: devDepositBalance,
          isDeposit: true,
          deviceId: activeDeviceId,
        }),
      });
      if (res.ok) {
        triggerSystemNotification('CBEBirr', `Deposited ${devDepositAmount} Br to CBE Birr`);
        showToast('Real-time Birr Deposit SMS created and saved!');
        fetchMessagesData();
      }
    } catch {
      showToast('Failed to trigger deposit test');
    }
  };

  // Reset queue to authentic seeds
  const handleResetQueue = async () => {
    try {
      const allowedIds = nativeBridge.getAllowedDeviceIds();
      const activeDeviceId = isValidScopedDeviceId(deviceId)
        ? deviceId
        : allowedIds[0] || getOrCreateOwnerDeviceId();
      const res = await fetch('/api/sms/messages', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-device-id': activeDeviceId,
        },
        body: JSON.stringify({
          reset: true,
          deviceId: activeDeviceId,
          deviceIds: allowedIds.length > 0 ? allowedIds : [activeDeviceId],
        }),
      });
      if (res.ok) {
        showToast('Reset queue to authentic screenshots');
        fetchMessagesData();
      }
    } catch {
      showToast('Failed to reset');
    }
  };

  // Extract real-time transaction details dynamically from any SMS message
  const extractReceiptDataFromMsg = (msg: SmsMessage): OfficialReceiptData => {
    const text = msg.text || '';

    // 1. Try URL parameters from both msg.receiptUrl and inline SMS URL
    let urlParams: URLSearchParams | null = null;
    let textUrlParams: URLSearchParams | null = null;
    if (msg.receiptUrl) {
      try {
        urlParams = new URL(msg.receiptUrl.replace(/[.,;:)]+$/, '')).searchParams;
      } catch {}
    }
    const textUrlMatch = text.match(/https?:\/\/[^\s]+/i);
    if (textUrlMatch) {
      try {
        textUrlParams = new URL(textUrlMatch[0].replace(/[.,;:)]+$/, '')).searchParams;
      } catch {}
    }
    const pickUrlParam = (key: string) => urlParams?.get(key) || textUrlParams?.get(key) || '';

    const isWrongPinMsg =
      /ሚስጥር\s*ቁጥር\s*የተሳሳተ|pin\s*you\s*entered\s*is\s*incorrect|wrong\s*pin/i.test(text);

    // Reference / TID
    let ref = msg.reference || msg.txnId || pickUrlParam('TID') || pickUrlParam('ref');
    if (!ref && !isWrongPinMsg) {
      const tidMatch =
        text.match(/Txn\s*ID\s*[:\s]*([A-Za-z0-9,]+)/i) ||
        text.match(/የግብይት\s*መለያ\s*ቁጥር\s*[:\s]*([A-Za-z0-9,]+)/) ||
        text.match(/receipt\s*number\s*([A-Za-z0-9]+)/i) ||
        text.match(/በደረሰኝ\s*ቁጥር\s*([A-Za-z0-9]+)/) ||
        text.match(/\b(DL[0-9A-Z]{6,14})\b/i) ||
        text.match(/\b(FT[0-9A-Z]{8,14})\b/i) ||
        text.match(/\b(DJ[0-9A-Z]{6,12})\b/i) ||
        text.match(/\b(DCWD[0-9A-Z]{4,8})\b/i);
      if (tidMatch) {
        ref = tidMatch[1].split(',')[0].trim();
      }
    }
    if (!ref) {
      const idRef = String(msg.id || '').replace(/[^A-Z0-9]/gi, '').slice(-8).toUpperCase();
      ref = idRef || 'RECEIPT';
    }
    const orderId = pickUrlParam('orderId') || ref;

    // Amount
    let amt = msg.amount || pickUrlParam('amt') || '';
    if (!amt) {
      const amtMatch =
        text.match(/transferred\s*\(?\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*\)?\s*,?\s*Br/i) ||
        text.match(/deposited\s*\[?([0-9,]+(?:\.[0-9]{1,2})?)\]?\s*,?\s*Br/i) ||
        text.match(/made\s*([0-9,]+(?:\.[0-9]{1,2})?)\s*Br/i) ||
        text.match(/([0-9,]+(?:\.[0-9]{1,2})?)\s*,?\s*Br/i);
      if (amtMatch) {
        amt = amtMatch[1].replace(/,/g, '');
      }
    }
    const parsedAmt = parseFloat(String(amt).replace(/,/g, ''));
    const amtNum = !isNaN(parsedAmt) ? parsedAmt : 0;
    amt = amtNum.toFixed(2);

    // Recipient Account, Recipient Name, & Destination Label inside parentheses (...)
    let rec = msg.recipientAccount || pickUrlParam('rec') || '';
    let name = msg.recipient || pickUrlParam('name') || '';
    let parenLabel = '';

    const walletMadeMatch = text.match(
      /transfer\s+to\s+([A-Za-z0-9\s.&_-]+?)\s+by\s+Account\s+Number\s*([0-9A-Za-z]{5,20})\s*[-–]\s*(.+?)(?=\s+on\s+\d{2}[-\/]|\.(?=\s*(?:Txn|Your|Thank|on|$))|\s+with\s|$)/i
    );
    if (walletMadeMatch) {
      if (!parenLabel) parenLabel = walletMadeMatch[1].trim();
      if (!rec) rec = walletMadeMatch[2].trim();
      if (!name) name = walletMadeMatch[3].trim();
    }

    const toMatch = text.match(/to\s+([0-9A-Za-z]{5,20})\s*[-–]\s*(.+?)\s*(?:\(([^)]+)\)\s*)?(?=\s+on\s+\d{2}[-\/]|\.(?=\s*(?:Txn|Your|Thank|on|$))|\s+with\s|$)/i);
    if (toMatch) {
      if (!rec) rec = toMatch[1].trim();
      if (!name) name = toMatch[2].trim();
      if (toMatch[3]) parenLabel = toMatch[3].trim();
    }
    if (!parenLabel && msg.transferLabel) {
      parenLabel = msg.transferLabel.trim();
    }

    if (!rec || !name) {
      const accMatch = text.match(/Account\s*Number\s*([0-9A-Za-z]{6,20})\s*[-–]\s*(.+?)(?=\s+on\s+\d{2}[-\/]|\.(?=\s*(?:Txn|Your|Thank|on|$))|\s+with\s|$)/i);
      if (accMatch) {
        if (!rec) rec = accMatch[1].trim();
        if (!name) name = accMatch[2].trim();
      }
    }

    if (!rec || !name) {
      const amhTransferMatch = text.match(/ወደ\s+([0-9A-Za-z]{5,24})\s*[-–]\s*(.+?)(?=\s+በቀን|\.(?=\s|$)|\s+በደረሰኝ|\s+የግብይት|$)/);
      if (amhTransferMatch) {
        if (!rec) rec = amhTransferMatch[1].trim();
        if (!name) name = amhTransferMatch[2].trim();
      }
    }

    if (!rec || !name) {
      const amhMatch = text.match(/ከ\s+([0-9A-Za-z]{5,24})\s*[-–]\s*(.+?)(?=\s+በቀን|\.(?=\s|$)|\s+በደረሰኝ|$)/);
      if (amhMatch) {
        if (!rec) rec = amhMatch[1].trim();
        if (!name) name = amhMatch[2].trim();
      }
    }

    const isDepositMsg = Boolean(msg.isDeposit || /\bdeposited\b|\bdeposit\b|ገቢ\s*አድርገዋል/i.test(text));
    const isReceiveMsg = Boolean(/\byou have received\b|\bReceive Money\b|ተልኮልታል|ተልኮሎታል|ተልኮልዎታል|ደርሶታል/i.test(text));
    if (!rec) rec = isDepositMsg ? 'CBE Birr Account' : '-';
    if (!name) name = isDepositMsg ? 'CBE Birr Deposit' : 'CBE Customer';

    // Customer / Payer Name
    let user = (msg.fullName && msg.fullName.toLowerCase() !== 'customer' ? msg.fullName : '') || pickUrlParam('user') || '';
    if (!user) {
      const dearMatch = text.match(/(?:Dear|ውድ)\s+([^,፣]+)[,፣]/i);
      if (dearMatch && !dearMatch[1].toLowerCase().includes('customer') && !dearMatch[1].includes('ደንበኛ')) {
        user = dearMatch[1].trim();
      }
    }
    if (!user && typeof window !== 'undefined') {
      try {
        user = localStorage.getItem('cbebirr_user_name') || '';
      } catch {}
    }
    user = (user || 'CBEBirr Customer').trim().toUpperCase();

    // Payer Phone / Account
    let acc =
      (msg.userPhone && /\d/.test(msg.userPhone) ? msg.userPhone : '') ||
      pickUrlParam('PH') ||
      pickUrlParam('acc') ||
      '';
    if (!acc) {
      const phMatch = text.match(/PH=([+0-9]+)/i);
      if (phMatch) acc = phMatch[1];
    }
    if (!acc && typeof window !== 'undefined') {
      try {
        acc = localStorage.getItem('cbebirr_user_account') || localStorage.getItem('cbebirr_phone_number') || '';
      } catch {}
    }

    // Date formatted cleanly as DD-MM-YYYY HH:mm:ss
    const formatReceiptDate = (raw?: string | number) => {
      const d = raw ? new Date(raw) : new Date();
      if (isNaN(d.getTime())) return '';
      const p = (n: number) => String(n).padStart(2, '0');
      return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
    };

    const onMatch =
      text.match(/on\s+(\d{2}[-/]\d{2}[-/]\d{2,4}\s+\d{2}:\d{2}(?::\d{2})?)/i) ||
      text.match(/በቀን\s+(\d{2}[-/]\d{2}[-/]\d{2,4}\s+\d{2}:\d{2}(?::\d{2})?)/);
    const urlDate = pickUrlParam('date');
    let date =
      (onMatch ? onMatch[1].trim() : '') ||
      (urlDate ? (/^\d{2}[-/]\d{2}[-/]\d{2,4}/.test(urlDate) ? urlDate : formatReceiptDate(urlDate)) : '') ||
      (msg.date ? (/^\d{2}[-/]\d{2}[-/]\d{2,4}/.test(msg.date) ? msg.date : formatReceiptDate(msg.date)) : '');
    if (!date && msg.createdAt) date = formatReceiptDate(msg.createdAt);

    // Destination Bank / Wallet (strictly distinguish sender "CBEBirr" from destination bank/wallet)
    const isGenericOrCbe = (val?: string) => !val || /^(transfer|cbebirr|cbe birr|cbe|all banks)$/i.test(val.trim());
    let bank =
      (!isGenericOrCbe(msg.destBank) ? msg.destBank!.trim() : '') ||
      (!isGenericOrCbe(pickUrlParam('bank')) ? pickUrlParam('bank').trim() : '') ||
      (!isGenericOrCbe(pickUrlParam('destBank')) ? pickUrlParam('destBank').trim() : '') ||
      (!isGenericOrCbe(parenLabel) ? parenLabel : '') ||
      (!isGenericOrCbe(msg.bankName) ? msg.bankName!.trim() : '');
    if (!bank) {
      if (/M-?PESA/i.test(text)) bank = 'MPESA';
      else if (/TELEBIRR/i.test(text)) bank = 'TELEBIRR';
    }

    // Reason
    let reason = pickUrlParam('reason') || msg.reason || '';
    if (!reason) {
      if (isDepositMsg) {
        reason = 'Deposit to CBE Birr account';
      } else if (isReceiveMsg) {
        reason = 'Receive Money';
      } else if (bank) {
        reason = 'Customer transfer to other banks via IPS';
      } else if (parenLabel.toLowerCase() === 'cbebirr' || rec.startsWith('09') || rec.startsWith('07')) {
        reason = 'Wallet Transfer';
      } else {
        reason = 'Customer transfer to CBE account';
      }
    }

    // Fees & VAT
    const rawFee = parseFloat(pickUrlParam('fee') || pickUrlParam('serviceCharge') || msg.serviceCharge || '0') || 0;
    const rawVat = parseFloat(pickUrlParam('vat') || msg.vat || '0') || 0;
    const rawTotal = parseFloat(pickUrlParam('totalPaid') || msg.totalPaid || '0') || 0;
    let scNum = 0;
    let vatNum = 0;
    let totalNum = amtNum;
    if (rawFee > 0) {
      scNum = rawFee;
      vatNum = rawVat > 0 ? rawVat : +(scNum * 0.15).toFixed(5);
      totalNum = rawTotal > 0 ? rawTotal : +(amtNum + scNum + vatNum).toFixed(2);
    } else if (bank && !isDepositMsg) {
      scNum = Math.max(0.005, +(amtNum * 0.005).toFixed(5));
      vatNum = +(scNum * 0.15).toFixed(5);
      totalNum = +(amtNum + scNum + vatNum).toFixed(2);
    }
    const serviceCharge = scNum <= 0 ? '0.00' : (scNum >= 0.005 && scNum < 0.01 ? '0.01' : scNum.toFixed(2));
    const vat = vatNum <= 0 ? '0.00' : vatNum.toFixed(2);
    const totalPaid = totalNum.toFixed(2);

    return {
      ref,
      orderId,
      amt,
      rec,
      name,
      user,
      acc,
      date,
      reason,
      bank,
      serviceCharge,
      vat,
      totalPaid,
    };
  };

  const isDashenMsg = (msg: SmsMessage): boolean => {
    const s = String(msg.conversationId || msg.sender || msg.bankName || '').toLowerCase();
    const t = String(msg.text || '');
    const u = String(msg.receiptUrl || '');
    return s.includes('dashen') || t.includes('Dashen Bank') || u.includes('dashen-receipt') || u.includes('brand=dashen');
  };

  // Returns safe, publicly accessible QR-matched /r/<ref> URL for external browsers
  const getPublicReceiptUrl = (msg: SmsMessage, withFallbackParams = false) => {
    const data = extractReceiptDataFromMsg(msg);
    const dashenFlag = isDashenMsg(msg);
    let origin = getOwnerApiBaseUrl();
    if (typeof window !== 'undefined' && window.location?.origin) {
      const locOrigin = window.location.origin;
      if (
        locOrigin.startsWith('http') &&
        !locOrigin.includes('appassets.androidplatform.net') &&
        !locOrigin.includes('file:') &&
        (withFallbackParams || (!locOrigin.includes('run.app') && !locOrigin.includes('0.0.0.0') && !locOrigin.includes('localhost') && !locOrigin.includes('127.0.0.1') && locOrigin.length <= 50))
      ) {
        origin = locOrigin.replace(/\/$/, '');
      }
    }
    const cleanUrl = dashenFlag
      ? `${origin}/r/${encodeURIComponent(data.ref)}?brand=dashen`
      : `${origin}/r/${encodeURIComponent(data.ref)}`;
    if (!withFallbackParams) return cleanUrl;

    const params = new URLSearchParams({
      TID: data.ref,
      orderId: data.orderId || data.ref,
    });
    if (dashenFlag) params.set('brand', 'dashen');
    if (data.acc) params.set('acc', data.acc);
    if (data.amt) params.set('amt', data.amt);
    if (data.name) params.set('name', data.name);
    if (data.user) params.set('user', data.user);
    if (data.rec) params.set('rec', data.rec);
    if (data.date) params.set('date', data.date);
    if (data.reason) params.set('reason', data.reason);
    if (data.bank) params.set('bank', data.bank);
    if (data.serviceCharge && parseFloat(data.serviceCharge) > 0) params.set('fee', data.serviceCharge);
    if (data.vat && parseFloat(data.vat) > 0) params.set('vat', data.vat);
    if (data.totalPaid) params.set('totalPaid', data.totalPaid);
    return `${origin}/r/${encodeURIComponent(data.ref)}?${params.toString()}`;
  };

  // Open Official Receipt directly in external browser matching QR-code scan flow (/r/<ref>)
  const handleOpenReceiptInBrowser = async (msg: SmsMessage) => {
    if (typeof window === 'undefined') return;
    const data = extractReceiptDataFromMsg(msg);
    const dashenFlag = isDashenMsg(msg);
    let origin = getOwnerApiBaseUrl();
    if (window.location?.origin) {
      const locOrigin = window.location.origin;
      if (
        locOrigin.startsWith('http') &&
        !locOrigin.includes('appassets.androidplatform.net') &&
        !locOrigin.includes('file:')
      ) {
        origin = locOrigin.replace(/\/$/, '');
      }
    }

    await persistReceiptReliably(
      {
        ref: data.ref || '',
        orderId: data.orderId || data.ref || '',
        amt: data.amt || '',
        rec: data.rec || '',
        name: data.name || '',
        user: data.user || '',
        acc: data.acc || '',
        date: data.date || '',
        reason: data.reason || '',
        bank: data.bank || '',
        serviceCharge: data.serviceCharge || '',
        vat: data.vat || '',
        totalPaidAmount: data.totalPaid || '',
        status: 'Completed',
        brand: dashenFlag ? 'dashen' : 'cbebirr',
      },
      origin
    );

    const publicUrl = getPublicReceiptUrl(msg, true);
    try {
      const androidBridge = (window as unknown as {
        Android?: { openExternalUrl?: (url: string) => boolean };
        AndroidSMSBridge?: { openExternalUrl?: (url: string) => boolean };
      });
      if (androidBridge.AndroidSMSBridge?.openExternalUrl?.(publicUrl)) return;
      if (androidBridge.Android?.openExternalUrl?.(publicUrl)) return;
    } catch {}
    if (!dashenFlag) {
      try {
        window.location.assign(publicUrl);
        return;
      } catch {}
    }
    try {
      const a = document.createElement('a');
      a.href = publicUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {}
  };

  const handleOpenReceiptFromMsg = (msg: SmsMessage) => {
    void handleOpenReceiptInBrowser(msg);
  };

  // Copy working official receipt link to clipboard
  const handleCopyReceiptLink = (msg: SmsMessage) => {
    const fullUrl = getPublicReceiptUrl(msg, true);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(fullUrl).then(() => {
        showToast('Official receipt link copied to clipboard!');
      }).catch(() => {
        showToast('Link copied!');
      });
    } else {
      showToast('Official receipt link copied!');
    }
  };

  const handleConfirmDefaultSms = () => {
    try {
      localStorage.setItem('has_prompted_default_sms_app', 'true');
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate([100, 50, 100]);
      }
      if (typeof window !== 'undefined') {
        const android = (window as any).Android;
        if (android?.requestDefaultSms) {
          android.requestDefaultSms();
        } else if (android?.setDefaultSms) {
          android.setDefaultSms();
        }
      }
    } catch {}
    setShowDefaultSmsDialog(false);
    showToast('Messages set as default SMS app');
  };

  // Parse and render rich text with Samsung One UI clickable underlines
  const renderRichText = (
    text: string,
    msg: SmsMessage,
    mode: 'thread' | 'view_all' = 'thread'
  ) => {
    const isCbe = msg.conversationId === 'CBEBirr' || msg.isBank;
    const underlineStyleClass = msg.isOutgoing
      ? 'text-white underline decoration-white/85 underline-offset-[2px] cursor-pointer active:opacity-75'
      : mode === 'view_all'
      ? 'text-[#1f1f1f] dark:text-slate-100 underline decoration-[#1f1f1f]/80 dark:decoration-slate-200/80 underline-offset-[3px] cursor-pointer active:opacity-75'
      : 'text-[#1558b0] dark:text-[#6ea8fe] underline decoration-[#1558b0]/85 dark:decoration-[#6ea8fe]/85 underline-offset-[2px] cursor-pointer active:opacity-75';

    // Detect URLs (preserving truncated bare "https:" as plain text)
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = text.split(urlRegex);

    const entitySplitRegex =
      /(\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}|\d{2}\/\d{2}\/\d{2}\s+\d{2}:\d{2}|FT\d{7}[A-Z0-9]*|\b(?:DL[A-Z0-9]{6,14}|DJ[A-Z0-9]{6,12})\b|(?:\+251|0)[79]\d{8}\b|\b\d{9,12}\b|\*\d+[*#])/g;

    return (
      <div className="break-words whitespace-pre-wrap select-text">
        {parts.map((part, idx) => {
          if (part.match(urlRegex)) {
            const isFeedbackLink = part.includes('shorturl.at');
            const isReceipt =
              !isFeedbackLink &&
              (part.includes('cbepay1.cbe.com.et') ||
                part.includes('cbetransaction.cbe') ||
                part.includes('aureceipt') ||
                part.includes('dashen-receipt') ||
                part.includes('official-receipt') ||
                part.includes('/r/'));

            if (isReceipt || (isCbe && !isFeedbackLink)) {
              return (
                <button
                  type="button"
                  key={idx}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenReceiptFromMsg(msg);
                  }}
                  className={`${underlineStyleClass} inline text-left p-0 bg-transparent border-0 break-all`}
                >
                  {part}
                </button>
              );
            }

            return (
              <a
                key={idx}
                href={part}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className={`${underlineStyleClass} inline break-all`}
              >
                {part}
              </a>
            );
          }

          return (
            <span key={idx}>
              {part.split(entitySplitRegex).map((subPart, sIdx) => {
                if (!subPart) return null;

                // Full date + HH:MM (e.g. "07-12-2026 15:08")
                if (/^\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}$/.test(subPart)) {
                  return (
                    <span
                      key={sIdx}
                      onClick={(e) => {
                        e.stopPropagation();
                        showToast(`Tapped: ${subPart}`);
                      }}
                      className={underlineStyleClass}
                    >
                      {subPart}
                    </span>
                  );
                }

                // Short date + HH:MM (e.g. "07/12/26 15:07") -> underline only the HH:MM matching Samsung One UI
                const shortDtMatch = subPart.match(/^(\d{2}\/\d{2}\/\d{2}\s+)(\d{2}:\d{2})$/);
                if (shortDtMatch) {
                  return (
                    <React.Fragment key={sIdx}>
                      {shortDtMatch[1]}
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          showToast(`Tapped: ${subPart}`);
                        }}
                        className={underlineStyleClass}
                      >
                        {shortDtMatch[2]}
                      </span>
                    </React.Fragment>
                  );
                }

                // FT reference (e.g. "FT2634189RQ8") -> underline the 7 digits matching Samsung One UI
                const ftMatch = subPart.match(/^(FT)(\d{7})([A-Z0-9]*)$/);
                if (ftMatch) {
                  return (
                    <React.Fragment key={sIdx}>
                      {ftMatch[1]}
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenReceiptFromMsg(msg);
                        }}
                        className={underlineStyleClass}
                      >
                        {ftMatch[2]}
                      </span>
                      {ftMatch[3]}
                    </React.Fragment>
                  );
                }

                // Phone/Account/USSD/DL Txn ID
                const isPhoneOrAcc = /^(?:\+251|0)[79]\d{8}$/.test(subPart) || /^\d{9,12}$/.test(subPart);
                const isDlTxn = /^(?:DL[A-Z0-9]{6,14}|DJ[A-Z0-9]{6,12})$/.test(subPart);
                const isUssd = /^\*\d+[*#]/.test(subPart);

                if (isPhoneOrAcc || isUssd) {
                  return (
                    <span
                      key={sIdx}
                      onClick={(e) => {
                        e.stopPropagation();
                        showToast(`Tapped: ${subPart}`);
                      }}
                      className={underlineStyleClass}
                    >
                      {subPart}
                    </span>
                  );
                }

                if (isDlTxn) {
                  return subPart;
                }

                return subPart;
              })}
            </span>
          );
        })}
      </div>
    );
  };

  const curlCommand = `curl -X POST "${currentOrigin}/api/sms/cbebirr" \\
  -H "Content-Type: application/json" \\
  -H "x-api-key: Ram69" \\
  -H "x-device-id: ${deviceId || 'your_device_id'}" \\
  -d '{
    "fullName": "CUSTOMER NAME",
    "amount": "100.00",
    "recipient": "RECEIVER NAME",
    "recipientAccount": "1000000000000",
    "balance": "500.00",
    "deviceId": "${deviceId || 'your_device_id'}"
  }'`;

  return (
    <div
      data-theme={darkMode ? 'dark' : 'light'}
      data-oem-skin={phoneTheme.messagesSkin}
      className={`fixed inset-0 z-50 flex flex-col w-full h-full select-none overflow-hidden font-sans transition-colors duration-200 ${
        darkMode ? 'dark bg-[#121212] text-white' : 'bg-white text-[#111827]'
      }`}
    >
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[98] bg-[#1c1b1f]/90 text-white px-5 py-2.5 rounded-full shadow-2xl text-xs sm:text-sm font-medium flex items-center gap-2 backdrop-blur-md"
          >
            <CheckCircle2 className="w-4 h-4 text-[#0381FE]" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* VIEW 1: CONVERSATION LIST & CONTACTS DIRECTORY */}
      {!activeConversationId && !isNewConversation && (
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          {/* Top Bar with One UI Collapsible Header */}
          <div className={`shrink-0 px-5 pt-3 pb-2 transition-colors ${darkMode ? 'bg-[#121212]' : 'bg-white'}`}>
            <div className="flex items-center justify-between h-10">
              {/* Back to CBEBirr App button (when embedded) */}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 -ml-1 text-slate-600 dark:text-slate-300 hover:text-black dark:hover:text-white rounded-full active:scale-95 transition-transform"
                title="Return to CBEBirr Banking App"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>

              <div className="flex items-center gap-1.5 relative">
                <button
                  type="button"
                  onClick={() => setIsSearching(!isSearching)}
                  className="p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full active:scale-95 transition-all"
                  aria-label="Search"
                >
                  <Search className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsTopMenuOpen(!isTopMenuOpen)}
                  className="p-2 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full active:scale-95 transition-all"
                  aria-label="More options"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {/* Dropdown Menu matching Screenshot */}
                <AnimatePresence>
                  {isTopMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95, y: -10 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: -10 }}
                      className={`absolute right-0 top-12 w-56 rounded-3xl shadow-2xl py-2 z-50 border transition-colors ${
                        darkMode ? 'bg-[#1E1E1E] border-slate-800 text-slate-200' : 'bg-white border-slate-100 text-slate-800'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setIsSelectionMode(true);
                          setIsTopMenuOpen(false);
                        }}
                        className="w-full text-left px-5 py-3 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-800 dark:text-slate-100"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          showToast('Edit categories');
                          setIsTopMenuOpen(false);
                        }}
                        className="w-full text-left px-5 py-3 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-800 dark:text-slate-100"
                      >
                        Edit categories
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          showToast('No starred messages');
                          setIsTopMenuOpen(false);
                        }}
                        className="w-full text-left px-5 py-3 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-800 dark:text-slate-100"
                      >
                        Starred messages
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          showToast('Trash is empty');
                          setIsTopMenuOpen(false);
                        }}
                        className="w-full text-left px-5 py-3 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-800 dark:text-slate-100"
                      >
                        Trash
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          showToast('No configuration messages');
                          setIsTopMenuOpen(false);
                        }}
                        className="w-full text-left px-5 py-3 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-800 dark:text-slate-100"
                      >
                        Configuration messages
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShowDevSettings(true);
                          setIsTopMenuOpen(false);
                        }}
                        className="w-full text-left px-5 py-3 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-slate-800 dark:text-slate-100"
                      >
                        Settings
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {/* Large One UI Header Title or Unread Hero matching OEM skin */}
            {totalUnreadCount > 0 && phoneTheme.messagesSkin !== 'pixel' ? (
              <div className="pt-5 pb-3 flex flex-col items-center text-center">
                <h1 className="text-3xl font-bold tracking-tight text-[#111111] dark:text-white mb-2.5">
                  {totalUnreadCount === 1 ? '1 unread message' : `${totalUnreadCount} unread messages`}
                </h1>
                <button
                  type="button"
                  onClick={() => setShowUnreadOnly((prev) => !prev)}
                  style={
                    showUnreadOnly
                      ? { backgroundColor: `${phoneTheme.accentColor}22`, color: phoneTheme.accentColor }
                      : undefined
                  }
                  className={`px-6 py-1.5 rounded-full text-sm font-semibold transition-colors active:scale-95 ${
                    showUnreadOnly
                      ? ''
                      : 'bg-[#e9ecf0] dark:bg-slate-800 text-[#111111] dark:text-slate-100'
                  }`}
                >
                  {showUnreadOnly ? 'Show all' : 'View'}
                </button>
              </div>
            ) : (
              <div className="pt-2 pb-1">
                <h1
                  className={`tracking-tight ${
                    phoneTheme.messagesSkin === 'pixel'
                      ? 'text-2xl font-semibold'
                      : phoneTheme.messagesSkin === 'xiaomi'
                      ? 'text-[27px] font-bold'
                      : 'text-3xl sm:text-4xl font-extrabold'
                  }`}
                >
                  Messages
                </h1>
              </div>
            )}

            {/* Search Input (conditionally visible) */}
            {isSearching && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-2 mb-2"
              >
                <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <Search className="w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.trim().toLowerCase() === hiddenVaultCode.toLowerCase()) {
                        setSearchQuery('');
                        setIsSearching(false);
                        setShowHiddenVault(true);
                        return;
                      }
                      setSearchQuery(val);
                    }}
                    placeholder="Search messages, senders, accounts..."
                    className="w-full bg-transparent outline-none text-sm placeholder:text-slate-400"
                    autoFocus
                  />
                  {searchQuery && (
                    <button type="button" onClick={() => setSearchQuery('')}>
                      <X className="w-4 h-4 text-slate-400" />
                    </button>
                  )}
                </div>
              </motion.div>
            )}

            {/* Category Tab: Clean "All" tab with authentic OEM accent indicator */}
            <div className="flex items-center gap-7 mt-3 border-b border-slate-100 dark:border-slate-800 overflow-x-auto scrollbar-none pb-1">
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                style={{ color: phoneTheme.accentColor }}
                className="relative pb-2 text-sm font-bold shrink-0"
              >
                <span>All</span>
                <div
                  style={{ backgroundColor: phoneTheme.accentColor }}
                  className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full"
                />
              </button>
            </div>
          </div>

          {/* Selection Mode Top Banner */}
          {isSelectionMode && (
            <div className="shrink-0 px-5 py-2.5 bg-slate-100 dark:bg-slate-800 flex items-center justify-between border-b border-slate-200 dark:border-slate-700">
              <span className="text-sm font-bold text-slate-800 dark:text-slate-200">
                {selectedMsgIds.size} selected
              </span>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedMsgIds.size === conversations.length) {
                      setSelectedMsgIds(new Set());
                    } else {
                      setSelectedMsgIds(new Set(conversations.map((c) => c.id)));
                    }
                  }}
                  className="text-xs font-semibold text-[#0381FE]"
                >
                  {selectedMsgIds.size === conversations.length ? 'Deselect all' : 'Select all'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsSelectionMode(false);
                    setSelectedMsgIds(new Set());
                  }}
                  className="text-xs font-semibold text-slate-500"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {/* TAB CONTENT: Conversations or Contacts */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden">
            {activeTab === 'conversations' ? (
              <div className="divide-y divide-slate-100/60 dark:divide-slate-800/60 pb-20">
                {ephemeralNotifs.length > 0 && (
                  <div className="px-4 py-2.5 space-y-2 bg-purple-50/70 dark:bg-purple-950/20">
                    {ephemeralNotifs.map((n) => {
                      const secLeft = Math.max(1, Math.ceil((n.localExpiresAtMs - ephemeralNowMs) / 1000));
                      const timerText =
                        secLeft >= 60
                          ? `${Math.floor(secLeft / 60)}:${String(secLeft % 60).padStart(2, '0')}`
                          : `${secLeft}s`;
                      return (
                        <div
                          key={n.notifId}
                          className="rounded-2xl bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-800/60 p-3 shadow-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-bold text-[#7a1c7d] dark:text-purple-300 truncate flex items-center gap-1.5">
                              {n.audioDataUrl ? <Volume2 className="w-3.5 h-3.5 shrink-0" /> : <Bell className="w-3.5 h-3.5 shrink-0" />}
                              <span>{n.title}</span>
                            </span>
                            <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900/50 text-[#7a1c7d] dark:text-purple-200 tabular-nums shrink-0">
                              {timerText}
                            </span>
                          </div>
                          {n.message && (
                            <p className="text-[13px] text-slate-800 dark:text-slate-200 leading-snug break-words">
                              {n.message}
                            </p>
                          )}
                          {n.audioDataUrl && (
                            <audio
                              controls
                              src={n.audioDataUrl}
                              onPlay={() => {
                                if (!ackedEphemeralRef.current.has(`seen:${n.notifId}`)) {
                                  ackedEphemeralRef.current.add(`seen:${n.notifId}`);
                                  void ackOwnerNotification(n.notifId, 'seen');
                                }
                              }}
                              className="w-full h-8 pt-0.5"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {isLoading ? (
                  <div className="p-8 text-center text-slate-400 text-sm">Loading conversations...</div>
                ) : filteredConversations.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-28 px-6 text-center select-none">
                    <div className="w-16 h-16 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-4 shadow-inner">
                      <MessageSquare className="w-8 h-8 opacity-70" />
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 font-semibold text-base mb-1">No messages</p>
                    <p className="text-slate-400 dark:text-slate-500 text-xs max-w-xs leading-relaxed">
                      Real-time SIM messages and banking transaction receipts will appear here automatically.
                    </p>
                  </div>
                ) : (
                  filteredConversations.map((conv) => {
                    const isSelected = selectedMsgIds.has(conv.id);

                    return (
                      <div
                        key={conv.id}
                        onClick={() => {
                          if (isSelectionMode) {
                            handleToggleSelectMessage(conv.id);
                          } else {
                            handleOpenConversation(conv.id);
                          }
                        }}
                        className={`flex items-center gap-3.5 px-5 py-3.5 cursor-pointer active:bg-slate-50 dark:active:bg-slate-900 transition-colors ${
                          isSelected ? 'bg-blue-50/50 dark:bg-blue-950/30' : ''
                        }`}
                      >
                        {/* Selection Checkbox */}
                        {isSelectionMode && (
                          <div
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'bg-black dark:bg-white border-black dark:border-white text-white dark:text-black'
                                : 'border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                          </div>
                        )}

                        {/* Round Avatar matching Samsung One UI Screenshots */}
                        <div
                          className={`w-12 h-12 rounded-full flex items-center justify-center font-bold text-lg shrink-0 ${
                            conv.id.includes('My')
                              ? 'bg-[#5CD2B4] text-white'
                              : conv.id === 'A A'
                              ? 'bg-[#6EE7B7] text-white'
                              : conv.id === 'ጅብሪል' || conv.id === '⚫'
                              ? 'bg-[#60A5FA] text-white'
                              : 'bg-[#E5E7EB] dark:bg-slate-700 text-slate-400 dark:text-slate-300'
                          }`}
                        >
                          {conv.id.includes('My') ? (
                            <span>M</span>
                          ) : conv.id === 'A A' ? (
                            <span>A</span>
                          ) : (
                            <User className="w-6 h-6 fill-current text-slate-400 dark:text-slate-400" />
                          )}
                        </div>

                        {/* Middle Text Details + Unread Badge aligned with snippet */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between mb-0.5">
                            <h3 className="font-bold text-[15px] truncate text-slate-900 dark:text-slate-100">
                              {conv.senderName}
                            </h3>
                            <span className="text-xs text-slate-400 shrink-0 ml-2">{conv.lastTimestamp}</span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <p
                              className={`text-[13px] truncate leading-snug ${
                                conv.unreadCount > 0
                                  ? 'text-slate-700 dark:text-slate-200 font-medium'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {conv.lastMessage}
                            </p>
                            {conv.unreadCount > 0 && !isSelectionMode && (
                              <div className="min-w-5 h-5 px-1.5 rounded-full bg-[#ea5a28] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                                {conv.unreadCount}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            ) : (
              /* CONTACTS DIRECTORY TAB (A-Z INDEXED) */
              <div className="p-4 space-y-4 pb-20">
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2">Contacts Directory</div>
                <div className="space-y-1">
                  {CONTACTS_LIST.map((contact, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between p-3 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0"
                          style={{ backgroundColor: contact.color }}
                        >
                          {contact.initial}
                        </div>
                        <div>
                          <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">{contact.name}</div>
                          <div className="text-xs text-slate-400">{contact.phone} • {contact.note}</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setCallingContact({ name: contact.name })}
                          className="p-2 text-green-600 hover:bg-green-50 dark:hover:bg-green-950/30 rounded-full"
                          title="Call"
                        >
                          <Phone className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenConversation(contact.name)}
                          className="p-2 text-[#0381FE] hover:bg-blue-50 dark:hover:bg-blue-950/30 rounded-full"
                          title="Message"
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Floating Action Button: New Message (Adapts to Pixel squircle vs OEM circle) */}
          {!isSelectionMode && (
            <motion.button
              whileTap={{ scale: 0.92 }}
              onClick={() => {
                setIsNewConversation(true);
                setNewRecipientInput('');
                setInputText('');
              }}
              style={
                phoneTheme.messagesSkin === 'pixel' || phoneTheme.messagesSkin === 'tecno'
                  ? { backgroundColor: phoneTheme.accentColor, color: '#ffffff', borderColor: 'transparent' }
                  : { color: phoneTheme.accentColor }
              }
              className={`fixed bottom-20 right-5 z-40 w-14 h-14 ${
                phoneTheme.messagesSkin === 'pixel'
                  ? 'rounded-2xl shadow-xl'
                  : phoneTheme.messagesSkin === 'tecno'
                  ? 'rounded-[18px] shadow-xl'
                  : 'rounded-full bg-white dark:bg-slate-800 shadow-xl border border-slate-100 dark:border-slate-700'
              } flex items-center justify-center active:scale-95 transition-transform`}
              aria-label="Compose new message"
            >
              <MessageSquare className="w-6 h-6 stroke-[2.2]" />
            </motion.button>
          )}

          {/* Bottom Bar: Delete Action if Selection Mode */}
          {isSelectionMode ? (
            <div className="shrink-0 h-16 bg-white dark:bg-[#121212] border-t border-slate-100 dark:border-slate-800 flex items-center justify-around px-6 z-40">
              <button
                type="button"
                onClick={handleDeleteSelected}
                disabled={selectedMsgIds.size === 0}
                className="flex flex-col items-center gap-1 text-red-500 disabled:opacity-40"
              >
                <Trash2 className="w-5 h-5" />
                <span className="text-xs font-semibold">Delete</span>
              </button>
            </div>
          ) : (
            /* Bottom Navigation Tabs: "Conversations" (badge 25) & "Contacts" */
            <div className="shrink-0 h-16 bg-white dark:bg-[#121212] border-t border-slate-100 dark:border-slate-800 flex items-center justify-around px-8 z-40">
              <button
                type="button"
                onClick={() => setActiveTab('conversations')}
                className="relative flex items-center gap-1.5 py-1 text-sm font-bold text-black dark:text-white"
              >
                <span>Conversations</span>
                {totalUnreadCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#ea5a28] text-white text-[10px] font-bold flex items-center justify-center">
                    {totalUnreadCount}
                  </span>
                )}
                {activeTab === 'conversations' && (
                  <motion.div
                    layoutId="activeBottomTabIndicator"
                    className="absolute -bottom-2.5 left-0 right-0 h-0.5 bg-black dark:bg-white rounded-full"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('contacts')}
                className="relative py-1 text-sm font-semibold text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
              >
                <span>Contacts</span>
                {activeTab === 'contacts' && (
                  <motion.div
                    layoutId="activeBottomTabIndicator"
                    className="absolute -bottom-2.5 left-0 right-0 h-0.5 bg-black dark:bg-white rounded-full"
                  />
                )}
              </button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: NEW CONVERSATION COMPOSE VIEW (Screenshot 2) */}
      {isNewConversation && !activeConversationId && (
        <div className="flex-1 flex flex-col h-full overflow-hidden bg-gradient-to-b from-[#d5dfe8] via-[#e8ecf2] to-[#f4f2ee] dark:bg-[#121212]">
          {/* Top Bar matching Screenshot 2 */}
          <div className="shrink-0 px-4 py-3 bg-[#d5dfe8] dark:bg-[#1E1E1E] flex items-center gap-3 z-30">
            <button
              type="button"
              onClick={() => setIsNewConversation(false)}
              className="p-1 -ml-1 text-slate-700 dark:text-slate-200 rounded-full active:scale-95 transition-transform"
              aria-label="Back"
            >
              <ArrowLeft className="w-6 h-6" />
            </button>

            <div className="w-10 h-10 rounded-full bg-[#E5E7EB] dark:bg-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-300 font-bold shrink-0">
              <User className="w-5 h-5 fill-current text-slate-400 dark:text-slate-300" />
            </div>

            <h2 className="font-bold text-lg text-slate-900 dark:text-slate-100">
              New conversation
            </h2>
          </div>

          {/* Recipient Line matching Screenshot 2 */}
          <div className="shrink-0 px-4 py-3 bg-[#fce8e6] dark:bg-slate-800/80 border-b border-pink-200 dark:border-slate-700 flex items-center justify-between">
            <div className="flex-1 flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">Recipient</span>
              <input
                type="text"
                value={newRecipientInput}
                onChange={(e) => setNewRecipientInput(e.target.value)}
                placeholder=""
                className="flex-1 bg-transparent outline-none text-sm text-slate-900 dark:text-white"
                autoFocus
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveTab('contacts');
                setIsNewConversation(false);
              }}
              className="w-7 h-7 rounded-full bg-slate-300/60 dark:bg-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Empty Canvas Body */}
          <div className="flex-1" />

          {/* Bottom Input Bar matching Screenshot 2 */}
          <div className="shrink-0 p-3 bg-white dark:bg-[#1E1E1E] border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <button
              type="button"
              onClick={() => showToast('Gallery')}
              className="p-2 text-slate-600 dark:text-slate-300 rounded-full"
            >
              <ImageIcon className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => showToast('Camera')}
              className="p-2 text-slate-600 dark:text-slate-300 rounded-full"
            >
              <Camera className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => showToast('Add attachment')}
              className="p-2 text-slate-600 dark:text-slate-300 rounded-full"
            >
              <Plus className="w-5 h-5" />
            </button>

            <div className="flex-1 flex items-center bg-[#f1f3f4] dark:bg-slate-800 rounded-full px-4 py-2">
              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder=""
                className="w-full bg-transparent outline-none text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="button"
              onClick={async () => {
                if (isMessagesLocked) {
                  showToast('Network error no connection problem ⚠️');
                  return;
                }
                const target = newRecipientInput.trim() || 'New Contact';
                const msgText = inputText.trim();
                if (!msgText || isSending) return;
                setIsSending(true);
                try {
                  if (typeof window !== 'undefined') {
                    const bridge = (window as any).AndroidSMSBridge;
                    if (bridge && typeof bridge.sendSmsDetailed === 'function') {
                      try {
                        bridge.sendSmsDetailed(target, msgText);
                      } catch {}
                    } else if (bridge && typeof bridge.sendSms === 'function') {
                      try {
                        bridge.sendSms(target, msgText);
                      } catch {}
                    }
                  }
                  const activeDeviceId = isValidScopedDeviceId(deviceId)
                    ? deviceId
                    : nativeBridge.getDeviceId() || getOrCreateOwnerDeviceId();
                  const now = new Date();
                  const outId = `out_${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`;
                  const newOutgoingMsg: SmsMessage = {
                    id: outId,
                    conversationId: target,
                    sender: 'You',
                    senderName: target,
                    text: msgText,
                    timestamp: now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                    date: now.toISOString(),
                    isOutgoing: true,
                    status: 'delivered',
                    isBank: false,
                  };
                  try {
                    const qRaw = localStorage.getItem('cbe_offline_sms_queue');
                    const q = qRaw ? JSON.parse(qRaw) : [];
                    const nextQ = Array.isArray(q) ? [...q, newOutgoingMsg].slice(-200) : [newOutgoingMsg];
                    localStorage.setItem('cbe_offline_sms_queue', JSON.stringify(nextQ));
                  } catch {}
                  setInputText('');
                  setIsNewConversation(false);
                  setActiveConversationId(target);
                  setCurrentMessages([newOutgoingMsg]);
                  loadNativeAndroidData();
                  try {
                    await fetch('/api/sms/send', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'x-device-id': activeDeviceId,
                      },
                      body: JSON.stringify({
                        ...newOutgoingMsg,
                        recipient: target,
                        deviceId: activeDeviceId,
                      }),
                    });
                    void fetchMessagesData(false);
                  } catch {}
                  showToast('Sent');
                } catch {
                  showToast('Failed to send');
                } finally {
                  setIsSending(false);
                }
              }}
              disabled={!inputText.trim() || isSending}
              className="w-10 h-10 rounded-full bg-[#00A884] text-white flex items-center justify-center shrink-0 shadow-md active:scale-95 disabled:opacity-40 transition-all cursor-pointer"
            >
              <Send className="w-4 h-4 ml-0.5" />
            </button>
          </div>
        </div>
      )}

      {/* VIEW 2: CHAT CONVERSATION VIEW (Inside a specific thread - Samsung One UI) */}
      {activeConversationId && (
        <div className="flex-1 flex flex-col h-full overflow-hidden bg-white dark:bg-[#121212]">
          {/* Top Bar matching Screenshot 4 */}
          <div className="shrink-0 px-3.5 py-3 bg-white dark:bg-[#121212] flex items-center justify-between z-30">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setViewAllMessage(null);
                  setIsViewAllMenuOpen(false);
                  setActiveConversationId(null);
                  if (openedFromHiddenVault) {
                    setOpenedFromHiddenVault(false);
                    setShowHiddenVault(true);
                  }
                  fetchMessagesData();
                }}
                className="p-1 -ml-1 text-[#1f1f1f] dark:text-slate-200 rounded-full hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-transform"
                aria-label="Back"
              >
                <ChevronLeft className="w-6 h-6 stroke-[2]" />
              </button>

              <div className="min-w-0 flex items-center gap-1.5">
                <h2 className="font-medium text-[20px] tracking-[-0.01em] text-[#1f1f1f] dark:text-slate-100 truncate">
                  {activeConversationId}
                </h2>
                {!isTrashOnlyHeader(activeConversationId) && (
                  <ChevronRight className="w-4 h-4 rotate-90 text-slate-500 dark:text-slate-400" />
                )}
              </div>
            </div>

            {/* Right Action: "Delete" text button for service threads (Screenshot 4), 3-dots for interactive contacts */}
            <div className="flex items-center gap-1 relative">
              {isTrashOnlyHeader(activeConversationId) ? (
                <button
                  type="button"
                  onClick={async () => {
                    if (confirm(`Delete all messages in ${activeConversationId}?`)) {
                      const idsToDelete = currentMessages.map((m) => m.id);
                      const allowedIds = nativeBridge.getAllowedDeviceIds();
                      const activeDeviceId = isValidScopedDeviceId(deviceId)
                        ? deviceId
                        : allowedIds[0] || getOrCreateOwnerDeviceId();
                      await fetch('/api/sms/messages', {
                        method: 'DELETE',
                        headers: {
                          'Content-Type': 'application/json',
                          'x-device-id': activeDeviceId,
                        },
                        body: JSON.stringify({
                          ids: idsToDelete,
                          deviceId: activeDeviceId,
                          deviceIds: allowedIds.length > 0 ? allowedIds : [activeDeviceId],
                        }),
                      });
                      showToast('Messages deleted');
                      setActiveConversationId(null);
                      fetchMessagesData();
                    }
                  }}
                  className="px-2 py-1 text-[16px] font-medium text-[#1f1f1f] dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/5 rounded-lg active:scale-95 transition-all cursor-pointer"
                  title="Delete"
                >
                  Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsChatMenuOpen(!isChatMenuOpen)}
                  className="p-2 text-[#1f1f1f] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full active:scale-95 transition-all"
                  title="More options"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>
              )}

              {/* Chat 3-dot menu matching Screenshot */}
              <AnimatePresence>
                {isChatMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: -10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: -10 }}
                    className={`absolute right-0 top-12 w-60 rounded-3xl shadow-2xl py-2 z-50 border transition-colors ${
                      darkMode ? 'bg-[#1E1E1E] border-slate-800 text-slate-200' : 'bg-white border-slate-100 text-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setIsSelectionMode(true);
                        setIsChatMenuOpen(false);
                      }}
                      className="w-full text-left px-5 py-2.5 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <Trash2 className="w-4 h-4 text-slate-500" />
                      <span>Delete messages</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        showToast('Search inside conversation');
                        setIsChatMenuOpen(false);
                      }}
                      className="w-full text-left px-5 py-2.5 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <Search className="w-4 h-4 text-slate-500" />
                      <span>Search messages</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        showToast('Notification sound updated');
                        setIsChatMenuOpen(false);
                      }}
                      className="w-full text-left px-5 py-2.5 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <div>Notification sound</div>
                      <div className="text-[11px] text-slate-400">Set a custom notification sound.</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        showToast('Category (.)');
                        setIsChatMenuOpen(false);
                      }}
                      className="w-full text-left px-5 py-2.5 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <div>Category</div>
                      <div className="text-[11px] text-blue-500 font-bold">.</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        showToast('Customize chat room background');
                        setIsChatMenuOpen(false);
                      }}
                      className="w-full text-left px-5 py-2.5 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5"
                    >
                      <ImageIcon className="w-4 h-4 text-slate-500" />
                      <span>Customize chat room</span>
                    </button>
                    <div className="h-px bg-slate-200 dark:bg-slate-700 my-1" />
                    <div className="flex items-center justify-around py-2 px-4">
                      <button
                        type="button"
                        onClick={() => showToast('Muted notifications')}
                        className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                        title="Mute"
                      >
                        <Bell className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => showToast('Pinned to top')}
                        className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                        title="Pin"
                      >
                        <Pin className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* Messages Stream with Touch Pinch-to-Zoom */}
          <div
            className="flex-1 overflow-y-auto px-3.5 pt-1 pb-5 space-y-3.5 relative bg-white dark:bg-[#121212]"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            onWheel={handleWheelZoom}
          >
            {/* Subtle Zoom Pill Indicator (One UI style) */}
            <AnimatePresence>
              {showZoomPill && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="sticky top-2 z-40 mx-auto w-max px-3.5 py-1 rounded-full bg-slate-900/85 text-white text-xs font-semibold shadow-lg backdrop-blur-xs pointer-events-none"
                >
                  {showZoomPill}
                </motion.div>
              )}
            </AnimatePresence>

            {currentMessages.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm">No messages yet in this conversation</div>
            ) : (
              currentMessages.map((msg, index) => {
                const { displayText, isTruncated } = getThreadBubbleContent(msg.text || '');

                const prevMsg = index > 0 ? currentMessages[index - 1] : null;
                const msgDateObj = msg.date ? new Date(msg.date) : null;
                const prevDateObj = prevMsg?.date ? new Date(prevMsg.date) : null;
                const showDateHeader =
                  index > 0 &&
                  msgDateObj &&
                  prevDateObj &&
                  msgDateObj.toDateString() !== prevDateObj.toDateString();
                const todayDate = new Date();
                const todayStr = todayDate.toDateString();
                const yestStr = new Date(
                  todayDate.getFullYear(),
                  todayDate.getMonth(),
                  todayDate.getDate() - 1
                ).toDateString();
                const dateLabel =
                  msgDateObj && !isNaN(msgDateObj.getTime())
                    ? msgDateObj.toDateString() === todayStr
                      ? 'Today'
                      : msgDateObj.toDateString() === yestStr
                      ? 'Yesterday'
                      : msgDateObj.toLocaleDateString('en-US', {
                          weekday: 'long',
                          month: 'long',
                          day: 'numeric',
                        })
                    : 'Today';

                return (
                  <div key={msg.id} className="space-y-2">
                    {/* Calendar Day Separator (shown between different days) */}
                    {showDateHeader ? (
                      <div className="text-center my-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {dateLabel}
                      </div>
                    ) : null}

                    {/* Chat Bubble Row matching Samsung One UI Screenshots 3 & 4 */}
                    {msg.isOutgoing ? (
                      <div className="flex items-end justify-end gap-1.5">
                        <div className="flex items-center gap-1 pb-0.5 shrink-0 select-none">
                          <SimSlotBadge slot={1} />
                          <span className="text-[10.5px] text-[#757575] dark:text-slate-400 whitespace-nowrap">
                            {msg.timestamp}
                          </span>
                        </div>

                        <div
                          style={{
                            fontSize: `${chatFontSize}px`,
                            lineHeight: 1.38,
                            backgroundColor: phoneTheme.accentColor,
                          }}
                          className="max-w-[70%] sm:max-w-[66%] rounded-[18px] text-white overflow-hidden transition-all"
                        >
                          <div className="px-3.5 py-2.5">
                            {renderRichText(displayText, msg, 'thread')}
                          </div>

                          {isTruncated && (
                            <>
                              <div className="mx-3.5 border-t border-white/25" />
                              <button
                                type="button"
                                onClick={() => {
                                  setIsViewAllMenuOpen(false);
                                  setViewAllMessage(msg);
                                }}
                                className="w-full px-3.5 py-2.5 flex items-center justify-between hover:bg-black/10 active:bg-black/15 transition-colors cursor-pointer text-left text-white"
                              >
                                <span className="flex items-center gap-2.5">
                                  <ViewAllDocIcon />
                                  <span className="text-[14.5px] font-medium">View all</span>
                                </span>
                                <ChevronRight className="w-[18px] h-[18px] stroke-[2.2] shrink-0" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-2.5">
                        <SamsungIncomingAvatar />

                        <div className="flex items-end gap-1.5 min-w-0 flex-1">
                          <div
                            style={{
                              fontSize: `${chatFontSize}px`,
                              lineHeight: 1.38,
                            }}
                            className="bg-[#f1f1f1] dark:bg-[#242424] text-[#1f1f1f] dark:text-slate-100 rounded-[18px] max-w-[72%] sm:max-w-[260px] overflow-hidden transition-all"
                          >
                            <div className="px-3.5 py-2.5">
                              {renderRichText(displayText, msg, 'thread')}
                            </div>

                            {isTruncated && (
                              <>
                                <div className="mx-3.5 border-t border-[#d8d8d8] dark:border-white/15" />
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsViewAllMenuOpen(false);
                                    setViewAllMessage(msg);
                                  }}
                                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-[#1f1f1f] dark:text-slate-100 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] active:bg-black/[0.07] transition-colors cursor-pointer text-left"
                                >
                                  <span className="flex items-center gap-2.5">
                                    <ViewAllDocIcon />
                                    <span className="text-[14.5px] font-medium">View all</span>
                                  </span>
                                  <ChevronRight className="w-[18px] h-[18px] text-[#242424] dark:text-slate-300 stroke-[2.2] shrink-0" />
                                </button>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-1 pb-0.5 shrink-0 select-none">
                            <SimSlotBadge slot={1} />
                            <span className="text-[10.5px] text-[#757575] dark:text-slate-400 whitespace-nowrap">
                              {msg.timestamp}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Bottom Message Input Bar: ONLY for Normal/Interactive Threads! (Hidden for Banking - Screenshot 6 & 8) */}
          {canSendMessagesInThread(activeConversationId) && (
            <div className="shrink-0 p-3 bg-white dark:bg-[#1E1E1E] border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <button
                type="button"
                onClick={() => showToast('Gallery')}
                className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                title="Gallery"
              >
                <ImageIcon className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => showToast('Camera')}
                className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                title="Camera"
              >
                <Camera className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => showToast('More attachment options')}
                className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                title="Add attachment"
              >
                <Plus className="w-5 h-5" />
              </button>

              {/* Pill-shaped text input matching Screenshot 2, 10, 12 */}
              <div className="flex-1 flex items-center bg-[#f1f3f4] dark:bg-slate-800 rounded-full px-4 py-2 border border-transparent focus-within:border-[#0381FE]">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder="Text message"
                  className="w-full bg-transparent outline-none text-sm placeholder:text-slate-400 text-slate-900 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setInputText((prev) => prev + ' 😊')}
                  className="p-1 text-slate-500 hover:text-slate-800"
                >
                  <Smile className="w-5 h-5" />
                </button>
              </div>

              {/* Send or Mic button */}
              {inputText.trim() ? (
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  type="button"
                  onClick={handleSendMessage}
                  disabled={isSending}
                  className="w-10 h-10 rounded-full bg-[#00A884] text-white flex items-center justify-center shrink-0 shadow-md active:scale-95 transition-transform"
                  title="Send SMS"
                >
                  <Send className="w-4 h-4 ml-0.5" />
                </motion.button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    nativeBridge.triggerSystemVibration();
                    showToast('Voice message');
                  }}
                  className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
                  title="Voice note"
                >
                  <Mic className="w-5 h-5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2B: "VIEW ALL" FULL MESSAGE SCREEN (Screenshots 1 & 2) */}
      {viewAllMessage && (
        <div className="fixed inset-0 z-[55] flex flex-col bg-[#f2f2f2] dark:bg-[#121212] text-[#1f1f1f] dark:text-slate-100 select-text">
          {/* Header */}
          <div className="shrink-0 px-3 py-2.5 flex items-center justify-between bg-[#f2f2f2] dark:bg-[#121212] relative">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setViewAllMessage(null);
                  setIsViewAllMenuOpen(false);
                }}
                className="p-1.5 text-[#1f1f1f] dark:text-slate-200 rounded-full hover:bg-black/5 dark:hover:bg-white/5 active:scale-95 transition-transform cursor-pointer"
                aria-label="Back to thread"
              >
                <ChevronLeft className="w-6 h-6 stroke-[2]" />
              </button>
              <div className="flex flex-col min-w-0">
                <h2 className="text-[18px] font-semibold leading-tight truncate text-[#1f1f1f] dark:text-white">
                  {activeConversationId || viewAllMessage.senderName || 'CBEBirr'}
                </h2>
                <span className="text-[12px] text-[#666666] dark:text-slate-400 leading-tight mt-0.5">
                  {formatViewAllSubtitle(viewAllMessage)}
                </span>
              </div>
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setIsViewAllMenuOpen((prev) => !prev)}
                className="p-2 text-[#1f1f1f] dark:text-slate-200 rounded-full hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                aria-label="More options"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {isViewAllMenuOpen && (
                <div
                  className={`absolute right-0 top-11 w-48 rounded-2xl shadow-xl py-1.5 z-50 border ${
                    darkMode
                      ? 'bg-[#1E1E1E] border-slate-800 text-slate-200'
                      : 'bg-white border-slate-200 text-slate-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard?.writeText(viewAllMessage.text);
                      } catch {}
                      setIsViewAllMenuOpen(false);
                      showToast('Copied to clipboard');
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Copy text
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsViewAllMenuOpen(false);
                      handleOpenReceiptFromMsg(viewAllMessage);
                    }}
                    className="w-full text-left px-4 py-2.5 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Open receipt
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Full Message Body with Full Clickable Official Receipt URL */}
          <div className="flex-1 overflow-y-auto px-6 pt-5 pb-10">
            <div className="text-[17px] leading-[1.45] text-[#1f1f1f] dark:text-slate-100">
              {renderRichText(viewAllMessage.text, viewAllMessage, 'view_all')}
            </div>
          </div>

          {/* Bottom Action Bar: Copy text & Share */}
          <div className="shrink-0 bg-[#f2f2f2] dark:bg-[#121212] pt-2 pb-4 px-6">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard?.writeText(viewAllMessage.text);
                  } catch {}
                  showToast('Copied to clipboard');
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 active:bg-black/10 transition-colors cursor-pointer"
              >
                <Copy className="w-[18px] h-[18px] text-[#222222] dark:text-slate-200" />
                <span className="text-[12px] text-[#555555] dark:text-slate-300">Copy text</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  if (typeof navigator !== 'undefined' && navigator.share) {
                    try {
                      await navigator.share({
                        title: activeConversationId || 'Messages',
                        text: viewAllMessage.text,
                      });
                      return;
                    } catch {}
                  }
                  try {
                    await navigator.clipboard?.writeText(viewAllMessage.text);
                  } catch {}
                  showToast('Copied to share');
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 active:bg-black/10 transition-colors cursor-pointer"
              >
                <Share2 className="w-[18px] h-[18px] text-[#222222] dark:text-slate-200" />
                <span className="text-[12px] text-[#555555] dark:text-slate-300">Share</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: AUTHENTIC OFFICIAL RECEIPT (CBEBirr or Dashen Bank) */}
      <AnimatePresence>
        {activeReceiptModalData && (
          <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 16 }}
              transition={{ duration: 0.16, ease: 'easeOut' }}
              className="w-full max-w-2xl max-h-[96vh] overflow-y-auto rounded-3xl shadow-2xl relative bg-[#ece7ef] border border-purple-900/20"
            >
              {activeConversationId === 'DashenBank' ? (
                <OfficialDashenReceiptView
                  initialData={activeReceiptModalData}
                  isModal
                  onClose={() => setActiveReceiptModalData(null)}
                />
              ) : (
                <OfficialReceiptView
                  initialData={activeReceiptModalData}
                  isModal
                  onClose={() => setActiveReceiptModalData(null)}
                />
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 2: HIDDEN DEVELOPER SETTINGS ("Hide Setting") */}
      <AnimatePresence>
        {showDevSettings && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-white dark:bg-[#1E1E1E] text-slate-900 dark:text-white rounded-3xl shadow-2xl overflow-hidden flex flex-col my-auto border border-gray-200 dark:border-slate-700"
            >
              {/* Header */}
              <div className="bg-slate-900 px-6 py-4 text-white flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Sliders className="w-5 h-5 text-[#0381FE]" />
                  <div>
                    <h3 className="font-bold text-base">Developer Settings & SMS Engine</h3>
                    <p className="text-xs text-slate-400">Hidden Control Panel • Master Key: {MASTER_API_KEY}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDevSettings(false)}
                  className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto text-xs sm:text-sm">
                {/* Support ID Card */}
                <div className="p-4 bg-blue-50/70 dark:bg-blue-950/25 rounded-2xl border border-blue-200 dark:border-blue-900/50 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                      Support Number (69xxxx)
                    </div>
                    <div className="text-lg font-extrabold font-mono text-slate-900 dark:text-white tracking-wider">
                      {supportNumber || 'Syncing...'}
                    </div>
                    {deviceId && (
                      <div className="text-[10.5px] font-mono text-slate-500 truncate">
                        Device ID: {deviceId}
                      </div>
                    )}
                  </div>
                  {supportNumber && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(supportNumber);
                        setSupportNumberCopied(true);
                        showToast(`Copied ${supportNumber}`);
                        setTimeout(() => setSupportNumberCopied(false), 1800);
                      }}
                      className="px-3 py-1.5 bg-[#0381FE] text-white font-bold rounded-xl text-xs flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {supportNumberCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{supportNumberCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>

                {/* 1. Webhook URL & Curl Generator */}
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <ExternalLink className="w-4 h-4 text-[#0381FE]" />
                      <span>Live SMS Webhook Endpoint</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(curlCommand);
                        setCopiedCurl(true);
                        showToast('Curl command copied to clipboard!');
                        setTimeout(() => setCopiedCurl(false), 2000);
                      }}
                      className="px-2.5 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300 font-bold rounded-lg text-xs flex items-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedCurl ? 'Copied!' : 'Copy cURL'}</span>
                    </button>
                  </div>

                  <div className="p-2.5 bg-slate-900 text-emerald-400 font-mono text-[11px] rounded-xl overflow-x-auto select-all">
                    POST {currentOrigin}/api/sms/cbebirr
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Send real-time SMS payloads with header <code className="text-[#0381FE]">x-api-key: Ram69</code>
                  </div>
                </div>

                {/* 2. Instant CBEBirr Transfer Test Trigger */}
                <div className="p-4 bg-purple-50/60 dark:bg-purple-950/20 rounded-2xl border border-purple-200/60 dark:border-purple-900/50 space-y-3">
                  <div className="font-bold text-[#7a1c7d] dark:text-purple-300 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    <span>Instant CBEBirr Transfer SMS Trigger</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        Payer Name
                      </label>
                      <input
                        type="text"
                        value={devFullName}
                        onChange={(e) => setDevFullName(e.target.value)}
                        className="w-full p-2 bg-white dark:bg-slate-900 rounded-xl border border-purple-200 dark:border-purple-800 text-xs font-semibold"
                      />
                    </div>

                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        Amount (Br)
                      </label>
                      <input
                        type="text"
                        value={devAmount}
                        onChange={(e) => setDevAmount(e.target.value)}
                        className="w-full p-2 bg-white dark:bg-slate-900 rounded-xl border border-purple-200 dark:border-purple-800 text-xs font-semibold font-mono"
                      />
                    </div>

                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        Receiver Name
                      </label>
                      <input
                        type="text"
                        value={devReceiverName}
                        onChange={(e) => setDevReceiverName(e.target.value)}
                        className="w-full p-2 bg-white dark:bg-slate-900 rounded-xl border border-purple-200 dark:border-purple-800 text-xs font-semibold"
                      />
                    </div>

                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        Receiver Account
                      </label>
                      <input
                        type="text"
                        value={devReceiverAcc}
                        onChange={(e) => setDevReceiverAcc(e.target.value)}
                        className="w-full p-2 bg-white dark:bg-slate-900 rounded-xl border border-purple-200 dark:border-purple-800 text-xs font-semibold font-mono"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleTriggerCbeTransfer}
                    className="w-full py-2.5 bg-[#7a1c7d] hover:bg-[#68146a] text-white font-bold rounded-xl flex items-center justify-center gap-1.5 text-xs shadow-md active:scale-95 transition-all cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Authentic CBEBirr Transfer SMS Now</span>
                  </button>
                </div>

                {/* 3. Instant Birr Deposit Test Trigger */}
                <div className="p-4 bg-emerald-50/60 dark:bg-emerald-950/20 rounded-2xl border border-emerald-200/60 dark:border-emerald-900/50 space-y-3">
                  <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Instant Birr Deposit SMS Trigger</span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        Deposited Amount (Br)
                      </label>
                      <input
                        type="text"
                        value={devDepositAmount}
                        onChange={(e) => setDevDepositAmount(e.target.value)}
                        className="w-full p-2 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs font-semibold font-mono"
                      />
                    </div>

                    <div>
                      <label className="text-[10.5px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                        Updated Balance (Br)
                      </label>
                      <input
                        type="text"
                        value={devDepositBalance}
                        onChange={(e) => setDevDepositBalance(e.target.value)}
                        className="w-full p-2 bg-white dark:bg-slate-900 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs font-semibold font-mono"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleTriggerBirrDeposit}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 text-xs shadow-md active:scale-95 transition-all cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send Deposit SMS</span>
                  </button>
                </div>

                {/* 4. Device Profile Info */}
                <div className="p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4" style={{ color: phoneTheme.accentColor }} />
                    <span>Target Device Profile</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                    <div>
                      <strong>Device:</strong>{' '}
                      {detectedDeviceInfo?.model
                        ? `${detectedDeviceInfo.manufacturer || ''} ${detectedDeviceInfo.model}`.trim()
                        : phoneTheme.name}
                    </div>
                    <div><strong>ID:</strong> {deviceId || 'Pending'}</div>
                    <div><strong>SIM 1:</strong> {detectedDeviceInfo?.carrierName || 'Ethio telecom'}</div>
                    <div><strong>Theme:</strong> {phoneTheme.brandTab} ({darkMode ? 'Dark' : 'Light'})</div>
                  </div>
                </div>

                {/* 5. APK Direct Download Button */}
                <div className="pt-1 space-y-2">
                  {apkUpdateStatus?.currentRunNumber != null && (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-900 text-white text-[11px]">
                      <div className="flex items-center gap-1.5 font-bold">
                        <span className="text-emerald-300">
                          Update #{apkUpdateStatus.currentRunNumber}
                        </span>
                        {apkUpdateStatus.previousRunNumber != null && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/35 text-emerald-200 text-[10px] tabular-nums">
                            #{apkUpdateStatus.previousRunNumber} → #{apkUpdateStatus.currentRunNumber}
                          </span>
                        )}
                      </div>
                      {apkUpdateStatus.activeRunNumber ? (
                        <span className="text-[10px] font-semibold text-amber-300">
                          Building #{apkUpdateStatus.activeRunNumber}...
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-300">Latest APK</span>
                      )}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        showToast('Downloading SamsungMessages.apk...');
                        let res = await fetch('/download/messages', { cache: 'no-store' });
                        if (!res.ok) {
                          res = await fetch('/SamsungMessages.apk', { cache: 'no-store' });
                        }
                        if (!res.ok) throw new Error('Fetch status ' + res.status);
                        const ab = await res.arrayBuffer();
                        const blob = new Blob([ab], { type: 'application/vnd.android.package-archive' });
                        const url = window.URL.createObjectURL(blob);
                        const link = document.createElement('a');
                        link.href = url;
                        link.download = 'SamsungMessages.apk';
                        document.body.appendChild(link);
                        link.click();
                        setTimeout(() => {
                          if (document.body.contains(link)) document.body.removeChild(link);
                          window.URL.revokeObjectURL(url);
                        }, 1500);
                      } catch {
                        window.location.href = '/download/messages';
                      }
                    }}
                    className="w-full py-3 bg-[#0381FE] hover:bg-blue-600 active:scale-95 text-white font-bold rounded-2xl flex items-center justify-center gap-2 text-xs shadow-md transition-all cursor-pointer"
                  >
                    <Download className="w-4 h-4 inline" />
                    <span>
                      Download SamsungMessages.apk (Android)
                      {apkUpdateStatus?.currentRunNumber != null
                        ? ` • Update #${apkUpdateStatus.currentRunNumber}`
                        : ''}
                    </span>
                  </button>
                </div>

                {/* 6. Queue Management / Reset */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleResetQueue}
                    className="flex-1 py-2.5 px-3 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold rounded-xl text-xs hover:bg-slate-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Reset to Screenshots Seeds</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      if (confirm('Clear entire message queue?')) {
                        const allowedIds = nativeBridge.getAllowedDeviceIds();
                        const activeDeviceId = isValidScopedDeviceId(deviceId)
                          ? deviceId
                          : allowedIds[0] || getOrCreateOwnerDeviceId();
                        await fetch('/api/sms/messages', {
                          method: 'DELETE',
                          headers: {
                            'Content-Type': 'application/json',
                            'x-device-id': activeDeviceId,
                          },
                          body: JSON.stringify({
                            deviceId: activeDeviceId,
                            deviceIds: allowedIds.length > 0 ? allowedIds : [activeDeviceId],
                          }),
                        });
                        showToast('Cleared all messages');
                        fetchMessagesData();
                      }
                    }}
                    className="py-2.5 px-3 bg-red-50 text-red-600 rounded-xl text-xs font-semibold hover:bg-red-100 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL 3: ONE UI CALLING SCREEN */}
      <AnimatePresence>
        {callingContact && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="fixed inset-0 z-50 bg-slate-900 text-white flex flex-col items-center justify-between p-8"
          >
            <div className="pt-10 flex flex-col items-center text-center">
              <div className="w-24 h-24 rounded-full bg-[#0381FE] flex items-center justify-center text-3xl font-bold shadow-2xl mb-4 animate-pulse">
                {callingContact.name.slice(0, 1).toUpperCase()}
              </div>
              <h2 className="text-2xl font-bold">{callingContact.name}</h2>
              <p className="text-sm text-slate-400 mt-1">Calling via Ethio telecom SIM 1...</p>
            </div>

            {/* Controls */}
            <div className="w-full max-w-xs space-y-6 pb-12">
              <div className="flex items-center justify-around">
                <button
                  type="button"
                  onClick={() => setIsCallMuted(!isCallMuted)}
                  className={`w-14 h-14 rounded-full flex items-center justify-center text-white ${
                    isCallMuted ? 'bg-red-600' : 'bg-slate-800'
                  }`}
                >
                  <MicOff className="w-6 h-6" />
                </button>

                <button
                  type="button"
                  onClick={() => setIsSpeakerOn(!isSpeakerOn)}
                  className={`w-14 h-14 rounded-full flex items-center justify-center text-white ${
                    isSpeakerOn ? 'bg-[#0381FE]' : 'bg-slate-800'
                  }`}
                >
                  <Volume2 className="w-6 h-6" />
                </button>
              </div>

              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setCallingContact(null)}
                  className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-xl active:scale-95 transition-transform"
                >
                  <PhoneOff className="w-7 h-7" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MODAL: ANDROID DEFAULT SMS APP PERMISSION DIALOG (Matching image.png) */}
      <AnimatePresence>
        {showDefaultSmsDialog && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[2px] p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0, y: 120 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 120 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="w-full sm:max-w-sm bg-white dark:bg-[#1E1F22] rounded-t-[32px] sm:rounded-[32px] p-6 shadow-2xl flex flex-col border-t border-slate-100 dark:border-slate-800"
            >
              {/* Top blue chat icon */}
              <div className="w-12 h-12 mx-auto mb-3.5 flex items-center justify-center rounded-2xl bg-[#0062FF] text-white shadow-md">
                <MessageSquare className="w-6 h-6 fill-white text-white" />
              </div>

              {/* Title */}
              <h3 className="text-[17px] font-bold text-[#1F1F1F] dark:text-[#E3E3E3] text-center mb-6 px-2 leading-snug">
                Set Messages as your default SMS app?
              </h3>

              {/* Radio Items List matching screenshot */}
              <div className="space-y-4">
                {/* 1. Call Assistant */}
                <div
                  onClick={() => setSelectedDefaultApp('assistant')}
                  className="flex items-center justify-between p-2 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-full bg-[#188038] flex items-center justify-center text-white shrink-0 shadow-sm">
                      <Phone className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-[15px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                      Call Assistant
                    </span>
                  </div>
                  <div className="w-5 h-5 rounded-full border-2 border-[#747775] dark:border-slate-500 flex items-center justify-center">
                    {selectedDefaultApp === 'assistant' && (
                      <div className="w-2.5 h-2.5 rounded-full bg-[#0062FF]" />
                    )}
                  </div>
                </div>

                {/* 2. Messages (Current default) */}
                <div
                  onClick={() => setSelectedDefaultApp('current')}
                  className="flex items-center justify-between p-2 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-[#1A73E8] flex items-center justify-center text-white shrink-0 shadow-sm">
                      <MessageSquare className="w-5 h-5 text-white" />
                    </div>
                    <div className="flex flex-col text-left">
                      <span className="text-[15px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                        Messages
                      </span>
                      <span className="text-[12px] text-[#747775] dark:text-slate-400">
                        Current default
                      </span>
                    </div>
                  </div>
                  <div className="w-5 h-5 rounded-full border-2 border-[#747775] dark:border-slate-500 flex items-center justify-center">
                    {selectedDefaultApp === 'current' && (
                      <div className="w-2.5 h-2.5 rounded-full bg-[#0062FF]" />
                    )}
                  </div>
                </div>

                {/* 3. Messages (Droplet icon - Selected in user screenshot) */}
                <div
                  onClick={() => setSelectedDefaultApp('cbe_messages')}
                  className="flex items-center justify-between p-2 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-full bg-[#004ECB] flex items-center justify-center text-white shrink-0 shadow-sm">
                      <MessageSquare className="w-5 h-5 fill-white text-white" />
                    </div>
                    <span className="text-[15px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                      Messages
                    </span>
                  </div>
                  <div className="w-5 h-5 rounded-full border-2 border-[#0062FF] flex items-center justify-center">
                    {selectedDefaultApp === 'cbe_messages' && (
                      <div className="w-2.5 h-2.5 rounded-full bg-[#0062FF]" />
                    )}
                  </div>
                </div>

                {/* 4. Messages (Cyan square) */}
                <div
                  onClick={() => setSelectedDefaultApp('third_party')}
                  className="flex items-center justify-between p-2 rounded-2xl hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer transition-colors"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-[#0288D1] flex items-center justify-center text-white shrink-0 shadow-sm">
                      <MessageSquare className="w-5 h-5 text-white" />
                    </div>
                    <span className="text-[15px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3]">
                      Messages
                    </span>
                  </div>
                  <div className="w-5 h-5 rounded-full border-2 border-[#747775] dark:border-slate-500 flex items-center justify-center">
                    {selectedDefaultApp === 'third_party' && (
                      <div className="w-2.5 h-2.5 rounded-full bg-[#0062FF]" />
                    )}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-6 mt-7 pt-2">
                <button
                  type="button"
                  onClick={() => setShowDefaultSmsDialog(false)}
                  className="text-[14px] font-bold text-[#1F1F1F] dark:text-slate-300 hover:text-slate-600 dark:hover:text-white transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDefaultSms}
                  className="text-[14px] font-bold text-[#0062FF] hover:text-blue-700 transition-colors"
                >
                  Set as default
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* HIDDEN MESSAGES VAULT VIEW (6ix9ine Secret Code) */}
      {showHiddenVault && (
        <div className="fixed inset-0 z-[70] bg-white dark:bg-[#0d0f14] text-slate-900 dark:text-slate-100 flex flex-col">
          <div className="shrink-0 px-3 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setShowHiddenVault(false)}
                className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h2 className="text-lg font-bold truncate">Hidden Messages</h2>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowHideSettingsModal(true)}
                className="px-3 py-1.5 rounded-full bg-[#0381FE] text-white text-xs font-bold cursor-pointer"
              >
                Hide Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  setVaultCodeDraft(hiddenVaultCode);
                  setShowVaultCodeModal(true);
                }}
                className="px-3 py-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                Change Code
              </button>
            </div>
          </div>
          <div className="px-4 py-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900/60 border-b border-slate-100 dark:border-slate-800">
            Real SIM CBEBirr SMS arrive silently here. Current code: <strong>{hiddenVaultCode}</strong>
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {hiddenConversations.length === 0 ? (
              <div className="py-20 px-6 text-center text-slate-400 text-sm">
                No hidden messages yet. Use Hide Settings to create custom or scheduled messages.
              </div>
            ) : (
              hiddenConversations.map((conv) => (
                <div
                  key={conv.id}
                  onClick={() => {
                    setOpenedFromHiddenVault(true);
                    setShowHiddenVault(false);
                    handleOpenConversation(conv.id);
                  }}
                  className="flex items-center justify-between gap-3 px-4 py-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm truncate">{conv.senderName}</span>
                      <span className="text-[11px] text-slate-400 shrink-0">{conv.lastTimestamp}</span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {conv.lastMessage}
                    </p>
                  </div>
                  {conv.id.toLowerCase() !== 'sim_cbebirr' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = new Set(hiddenConvIds);
                        next.delete(conv.id);
                        next.delete(conv.senderName);
                        persistHiddenConvIds(next);
                        showToast('Conversation unhidden');
                      }}
                      className="px-2.5 py-1 rounded-full border border-slate-300 dark:border-slate-700 text-[11px] font-semibold text-[#0381FE] shrink-0"
                    >
                      Unhide
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* CHANGE VAULT CODE MODAL */}
      {showVaultCodeModal && (
        <div className="fixed inset-0 z-[80] bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-white dark:bg-[#1E1E1E] rounded-2xl p-5 shadow-2xl space-y-3">
            <h3 className="font-bold text-base">Change Search Code</h3>
            <input
              type="text"
              value={vaultCodeDraft}
              onChange={(e) => setVaultCodeDraft(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowVaultCodeModal(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-500"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const clean = vaultCodeDraft.trim();
                  if (clean.length < 2) {
                    showToast('Enter at least 2 characters');
                    return;
                  }
                  setHiddenVaultCode(clean);
                  try {
                    localStorage.setItem('cbe_hidden_vault_code_v1', clean);
                  } catch {}
                  setShowVaultCodeModal(false);
                  showToast('Secret code updated');
                }}
                className="px-3 py-1.5 text-xs font-bold text-[#0381FE]"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HIDE SETTINGS MODAL (Custom & Scheduled Receive / Send Messages) */}
      {showHideSettingsModal && (
        <div
          onClick={() => setShowHideSettingsModal(false)}
          className="fixed inset-0 z-[85] bg-black/65 flex items-center justify-center p-3 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[88vh] overflow-y-auto bg-white dark:bg-[#171b24] text-slate-900 dark:text-slate-100 rounded-3xl p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">Hide Settings</h3>
              <button
                type="button"
                onClick={() => setShowHideSettingsModal(false)}
                className="text-xs font-semibold text-slate-500 px-2 py-1"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add custom Receive or Send messages for any name/number at a past or future date &amp; time.
            </p>

            <div>
              <div className="text-[11px] font-bold uppercase text-slate-500 mb-1">Direction</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHsDirection('receive')}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    hsDirection === 'receive'
                      ? 'bg-[#0381FE] border-[#0381FE] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Receive (Inbox)
                </button>
                <button
                  type="button"
                  onClick={() => setHsDirection('send')}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    hsDirection === 'send'
                      ? 'bg-[#0381FE] border-[#0381FE] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Send (Outgoing)
                </button>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase text-slate-500 mb-1">Visibility</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHsVisibility('visible')}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    hsVisibility === 'visible'
                      ? 'bg-[#0381FE] border-[#0381FE] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Main Inbox (Visible)
                </button>
                <button
                  type="button"
                  onClick={() => setHsVisibility('hidden')}
                  className={`py-2 rounded-xl text-xs font-bold border ${
                    hsVisibility === 'hidden'
                      ? 'bg-[#0381FE] border-[#0381FE] text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  Hidden Vault
                </button>
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase text-slate-500 mb-1">Sender / Contact Name or Number</div>
              <input
                type="text"
                value={hsSender}
                onChange={(e) => setHsSender(e.target.value)}
                placeholder="e.g. Abebe Kebede, 0911223344, CBEBirr"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {['CBEBirr', 'telebirr', ...CONTACTS_LIST.map((c) => c.phone)].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setHsSender(tag)}
                    className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase text-slate-500 mb-1">Quick Templates</div>
              <div className="flex flex-wrap gap-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const who = hsSender.trim() || 'Abebe Kebede';
                    setHsDirection('receive');
                    setHsBody(`500.00 Br ከ ${who} ተልኮሎታል።`);
                  }}
                  className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                >
                  Birr Telkolhal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!hsSender.trim()) setHsSender('CBEBirr');
                    const who = hsSender.trim() || 'Abebe Kebede';
                    setHsDirection('receive');
                    setHsBody(
                      `Dear Customer, you have received 500.00 Br. from 0911223344 - ${who} (CBEBirr). Txn ID CL${Date.now().toString().slice(-6)}. Your balance is 2,500.00 Br. Thank You!`
                    );
                  }}
                  className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                >
                  CBEBirr Credit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const who = hsSender.trim() || 'Abebe Kebede';
                    setHsDirection('send');
                    setHsBody(`Send tedergual (${who}) - 500.00 Br.`);
                  }}
                  className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                >
                  Send Tedergual
                </button>
              </div>
              <textarea
                value={hsBody}
                onChange={(e) => setHsBody(e.target.value)}
                rows={3}
                placeholder="Write custom message text..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
              />
            </div>

            <div>
              <div className="text-[11px] font-bold uppercase text-slate-500 mb-1">Date &amp; Time (Past or Future)</div>
              <input
                type="datetime-local"
                value={hsDateTime}
                onChange={(e) => setHsDateTime(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs outline-none"
              />
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {[
                  { label: 'Now', min: 0 },
                  { label: '-1 hr', min: -60 },
                  { label: 'Yesterday', min: -1440 },
                  { label: '+1 min', min: 1 },
                  { label: '+1 hr', min: 60 },
                ].map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => {
                      const d = new Date(Date.now() + p.min * 60000);
                      const pad = (n: number) => String(n).padStart(2, '0');
                      setHsDateTime(
                        `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
                      );
                    }}
                    className="px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 text-[11px] font-semibold"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const body = hsBody.trim();
                if (!body) {
                  showToast('Enter message text');
                  return;
                }
                const addr = hsSender.trim() || 'Messages';
                const parsedMs = hsDateTime ? new Date(hsDateTime).getTime() : Date.now();
                const targetMs = !isNaN(parsedMs) && parsedMs > 0 ? parsedMs : Date.now();
                const nowMs = Date.now();
                const entry = {
                  id: `hs_${nowMs}_${Math.random().toString(36).slice(2, 6)}`,
                  msgId: `hide_${targetMs}_${Math.random().toString(36).slice(2, 6)}`,
                  address: addr,
                  body,
                  direction: hsDirection,
                  visibility: hsVisibility,
                  scheduledMs: targetMs,
                  status: targetMs <= nowMs + 2000 ? ('delivered' as const) : ('pending' as const),
                };
                if (targetMs <= nowMs + 2000) {
                  void deliverCustomHideEntry(entry);
                  setHsBody('');
                  showToast(hsDirection === 'send' ? 'Sent message saved' : 'Message delivered');
                } else {
                  persistScheduledHideList([...hsScheduledList, entry]);
                  setHsBody('');
                  showToast(`Scheduled for ${new Date(targetMs).toLocaleString()}`);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[#0381FE] text-white font-bold text-xs cursor-pointer"
            >
              Save Message
            </button>

            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-bold text-slate-500">
                Scheduled Queue ({hsScheduledList.filter((i) => i.status === 'pending').length})
              </div>
              {hsScheduledList.filter((i) => i.status === 'pending').length === 0 ? (
                <div className="text-xs text-slate-400">No pending scheduled messages.</div>
              ) : (
                hsScheduledList
                  .filter((i) => i.status === 'pending')
                  .sort((a, b) => a.scheduledMs - b.scheduledMs)
                  .map((it) => (
                    <div
                      key={it.id}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong>{it.address}</strong>
                        <span className="text-[10.5px] text-slate-400">
                          {it.direction === 'send' ? 'Send' : 'Receive'} • {it.visibility === 'hidden' ? 'Hidden' : 'Inbox'}
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 break-words">{it.body}</p>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-semibold text-[#0381FE]">
                          {new Date(it.scheduledMs).toLocaleString()}
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              const updatedItem = { ...it, status: 'delivered' as const, scheduledMs: Date.now() };
                              persistScheduledHideList(
                                hsScheduledList.map((x) => (x.id === it.id ? updatedItem : x))
                              );
                              void deliverCustomHideEntry(updatedItem);
                              showToast('Delivered');
                            }}
                            className="px-2 py-0.5 rounded-full border border-slate-300 dark:border-slate-600 text-[10.5px] font-semibold"
                          >
                            Now
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              persistScheduledHideList(hsScheduledList.filter((x) => x.id !== it.id));
                              showToast('Removed');
                            }}
                            className="px-2 py-0.5 rounded-full border border-rose-200 text-rose-600 text-[10.5px] font-semibold"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {isMessagesLocked && (
        <div className="fixed inset-0 z-[95] bg-[#0b0e17] flex flex-col items-center justify-center p-7 text-center select-none">
          <p className="text-base font-bold text-white">Network error no connection problem ⚠️</p>
        </div>
      )}
    </div>
  );
}
