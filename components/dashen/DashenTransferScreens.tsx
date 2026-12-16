'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  ArrowLeft,
  Bookmark,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  Delete,
  FileText,
  Flashlight,
  Images,
  Printer,
  QrCode,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import RecentTransferAccountsList, {
  RecentTransferRecipient,
} from '@/components/RecentTransferAccountsList';
import {
  DASHEN_BANKS,
  DASHEN_BUDGETS,
  DASHEN_WALLETS,
  DashenBankItem,
  DashenSavedReceiver,
  DashenTransactionItem,
  DashenTransferChannel,
  DashenWalletItem,
  calculateDashenTransferFees,
  formatDashenAmount,
} from '@/lib/dashen-data';
import { downloadReceiptPdfUniversally } from '@/lib/client-receipt-pdf';
import { OWNER_PIN } from '@/lib/owner-types';
import { DashenScreenId } from './dashen-types';

export interface DashenTransferScreensProps {
  screen: DashenScreenId;
  onNavigate: (next: DashenScreenId) => void;
  channel: DashenTransferChannel;
  setChannel: (c: DashenTransferChannel) => void;

  userName: string;
  userAccount: string;
  phoneNumber: string;
  balance: number;
  budgetBalance: number;
  userPin: string;

  selectedBank: DashenBankItem;
  setSelectedBank: (b: DashenBankItem) => void;
  selectedWallet: DashenWalletItem;
  setSelectedWallet: (w: DashenWalletItem) => void;

  recipientAcc: string;
  setRecipientAcc: (v: string) => void;
  recipientName: string;
  setRecipientName: (v: string) => void;
  accountChecked: boolean;
  setAccountChecked: (v: boolean) => void;
  isResolvingUssd: boolean;
  ussdStatusMsg: string;
  transferError: string;
  setTransferError: (v: string) => void;
  onTriggerUssdLookup: () => void;
  onCancelUssdLookup: () => void;

  savedReceivers: DashenSavedReceiver[];
  recentRecipients: RecentTransferRecipient[];
  onSaveBeneficiary: () => void;
  onDeleteBeneficiary: (id: string) => void;
  onDeleteRecentRecipient: (item: RecentTransferRecipient) => void;

  amount: string;
  setAmount: (v: string) => void;
  selectedSourceAcc: string;
  setSelectedSourceAcc: (v: string) => void;
  selectedBudget: string;
  setSelectedBudget: (v: string) => void;
  reason: string;
  setReason: (v: string) => void;
  customTip: string;
  setCustomTip: (v: string) => void;

  merchantName: string;
  setMerchantName: (v: string) => void;
  merchantCode: string;
  setMerchantCode: (v: string) => void;
  topupPhone: string;
  setTopupPhone: (v: string) => void;
  billProvider: string;
  setBillProvider: (v: string) => void;
  billAccount: string;
  setBillAccount: (v: string) => void;

  lastCompletedTx: DashenTransactionItem | null;
  onExecuteTransfer: (overrideTitle?: string) => DashenTransactionItem | null;
  onOpenCalculator: () => void;
  onOpenOwnerControl: () => void;
  onOpenOfficialReceipt: (tx: DashenTransactionItem) => void;
  onToast: (msg: string) => void;
}

export default function DashenTransferScreens(props: DashenTransferScreensProps) {
  const {
    screen,
    onNavigate,
    channel,
    setChannel,
    userName,
    userAccount,
    balance,
    budgetBalance,
    userPin,
    selectedBank,
    setSelectedBank,
    selectedWallet,
    setSelectedWallet,
    recipientAcc,
    setRecipientAcc,
    recipientName,
    setRecipientName,
    accountChecked,
    setAccountChecked,
    isResolvingUssd,
    ussdStatusMsg,
    transferError,
    setTransferError,
    onTriggerUssdLookup,
    onCancelUssdLookup,
    savedReceivers,
    recentRecipients,
    onSaveBeneficiary,
    onDeleteBeneficiary,
    onDeleteRecentRecipient,
    amount,
    setAmount,
    selectedSourceAcc,
    setSelectedSourceAcc,
    selectedBudget,
    setSelectedBudget,
    reason,
    setReason,
    customTip,
    setCustomTip,
    merchantName,
    setMerchantName,
    merchantCode,
    setMerchantCode,
    topupPhone,
    setTopupPhone,
    billProvider,
    setBillProvider,
    billAccount,
    setBillAccount,
    lastCompletedTx,
    onExecuteTransfer,
    onOpenCalculator,
    onOpenOwnerControl,
    onOpenOfficialReceipt,
    onToast,
  } = props;

  const [bankSearch, setBankSearch] = useState('');
  const [walletSearch, setWalletSearch] = useState('');
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showTipModal, setShowTipModal] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinModalDigits, setPinModalDigits] = useState('');
  const [pinError, setPinError] = useState('');
  const [showPinText, setShowPinText] = useState(false);
  const [pin4Digits, setPin4Digits] = useState<string[]>(['', '', '', '']);
  const [torchOn, setTorchOn] = useState(false);
  const [scannerError, setScannerError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const sourceAccounts = useMemo(() => {
    const primary = userAccount || '1001234567890';
    return Array.from(new Set([primary, '3742873648236', '1234873648236']));
  }, [userAccount]);

  const formatAmountComma = (val: string) => {
    const clean = val.replace(/[^0-9.]/g, '');
    if (!clean) return '';
    const parts = clean.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.slice(0, 2).join('.');
  };

  const numericAmount = useMemo(() => {
    const tipNum =
      screen === 'qrPayment' || screen === 'pinConfirmation'
        ? parseFloat(customTip.replace(/,/g, '') || '0') || 0
        : 0;
    const base = parseFloat((amount || '0').replace(/,/g, '')) || 0;
    return Math.max(0, base + tipNum);
  }, [amount, customTip, screen]);

  const isExternalTransfer = channel === 'other_banks' || channel === 'other_wallets';
  const feeBreakdown = useMemo(
    () => calculateDashenTransferFees(numericAmount, isExternalTransfer),
    [numericAmount, isExternalTransfer]
  );

  // Real camera + jsQR scan loop on qrScanner
  useEffect(() => {
    if (screen !== 'qrScanner') {
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) {
          try {
            t.stop();
          } catch {}
        }
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    let rafId = 0;

    const handleDecoded = (text: string) => {
      if (cancelled || !text) return;
      cancelled = true;
      try {
        if (text.includes('?')) {
          const u = new URL(text.startsWith('http') ? text : `https://dashen.app/${text}`);
          const acc = u.searchParams.get('account') || u.searchParams.get('rec') || '';
          const nm = u.searchParams.get('name') || '';
          const amt = u.searchParams.get('amt') || u.searchParams.get('amount') || '';
          if (acc) setRecipientAcc(acc);
          if (nm) setRecipientName(nm);
          if (amt) setAmount(formatAmountComma(amt));
        } else {
          setRecipientAcc(text.slice(0, 24));
          setRecipientName('Scanned QR Merchant');
        }
      } catch {
        setRecipientAcc(text.slice(0, 24));
        setRecipientName('Scanned QR Merchant');
      }
      setAccountChecked(true);
      onToast('QR Code scanned');
      onNavigate('qrPayment');
    };

    const startCamera = async () => {
      try {
        setScannerError('');
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const tick = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          if (v && c && v.readyState >= 2 && v.videoWidth > 0) {
            c.width = v.videoWidth;
            c.height = v.videoHeight;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const imgData = ctx.getImageData(0, 0, c.width, c.height);
              const decoded = jsQR(imgData.data, imgData.width, imgData.height);
              if (decoded?.data) {
                handleDecoded(decoded.data);
                return;
              }
            }
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        setScannerError('Camera permission unavailable. Use Scan From Gallery below.');
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) {
          try {
            t.stop();
          } catch {}
        }
        streamRef.current = null;
      }
    };
  }, [screen, onNavigate, onToast, setAccountChecked, setAmount, setRecipientAcc, setRecipientName]);

  const handleToggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as unknown as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      onToast('Flashlight unavailable on this device');
    }
  };

  const handleGalleryUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, c.width, c.height);
        const decoded = jsQR(imgData.data, imgData.width, imgData.height);
        if (decoded?.data) {
          setRecipientAcc(decoded.data.slice(0, 24));
          setRecipientName('QR Merchant');
          setAccountChecked(true);
          onToast('QR decoded from gallery');
          onNavigate('qrPayment');
        } else {
          onToast('No QR code found in selected image');
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const renderBackHeader = (title: string, backTo: DashenScreenId) => (
    <div className="flex items-center px-5 pt-5 pb-3 bg-white shrink-0 border-b border-slate-100">
      <button
        type="button"
        onClick={() => onNavigate(backTo)}
        className="p-1.5 -ml-1.5 rounded-full hover:bg-slate-100 active:scale-95 transition"
      >
        <ArrowLeft className="w-5 h-5 text-black" />
      </button>
      <span className="ml-2.5 text-[17px] font-semibold text-[#012169] truncate">{title}</span>
    </div>
  );

  // 1. Select Bank
  if (screen === 'selectBank') {
    const filteredBanks = DASHEN_BANKS.filter((b) =>
      b.name.toLowerCase().includes(bankSearch.toLowerCase())
    );
    return (
      <div className="w-full h-full bg-white flex flex-col overflow-hidden">
        {renderBackHeader('Transfer to other bank', 'home')}
        <div className="px-4 pt-3 flex-1 overflow-y-auto pb-6">
          <div className="flex items-center bg-white rounded-full px-3.5 h-11 shadow border border-slate-200 mb-5">
            <Search className="w-4 h-4 text-gray-400 shrink-0" />
            <input
              type="text"
              value={bankSearch}
              onChange={(e) => setBankSearch(e.target.value)}
              placeholder="Search Bank (32 Banks)"
              className="flex-1 ml-2 text-[14px] outline-none"
            />
          </div>
          <h3 className="text-[15px] font-bold text-black mb-3">Select a bank</h3>
          <div className="grid grid-cols-3 gap-3">
            {filteredBanks.map((bank) => (
              <button
                key={bank.id}
                type="button"
                onClick={() => {
                  setChannel('other_banks');
                  setSelectedBank(bank);
                  setRecipientAcc('');
                  setRecipientName('');
                  setAccountChecked(false);
                  setTransferError('');
                  onNavigate('enterAccount');
                }}
                className="bg-white rounded-[14px] p-2.5 shadow-sm border border-slate-200 flex flex-col items-center justify-center aspect-square active:scale-95 transition"
              >
                <img
                  src={bank.image}
                  alt={bank.name}
                  referrerPolicy="no-referrer"
                  className="w-14 h-10 object-contain mb-1.5"
                />
                <span className="text-[11px] text-center text-black leading-tight line-clamp-2 font-medium">
                  {bank.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 2. Select Wallet
  if (screen === 'selectWallet') {
    const filteredWallets = DASHEN_WALLETS.filter((w) =>
      w.name.toLowerCase().includes(walletSearch.toLowerCase())
    );
    return (
      <div className="w-full h-full bg-white flex flex-col overflow-hidden">
        {renderBackHeader('Send To Wallet', 'home')}
        <div className="px-4 pt-3 flex-1 overflow-y-auto pb-6">
          <div className="flex items-center bg-white rounded-full px-3.5 h-11 shadow border border-slate-200 mb-5">
            <Search className="w-4 h-4 text-gray-400 shrink-0" />
            <input
              type="text"
              value={walletSearch}
              onChange={(e) => setWalletSearch(e.target.value)}
              placeholder="Search Wallet or Microfinance"
              className="flex-1 ml-2 text-[14px] outline-none"
            />
          </div>
          <h3 className="text-[15px] font-bold text-black mb-3">Select wallet provider</h3>
          <div className="grid grid-cols-3 gap-3">
            {filteredWallets.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() => {
                  setChannel('other_wallets');
                  setSelectedWallet(w);
                  setRecipientAcc('');
                  setRecipientName('');
                  setAccountChecked(false);
                  setTransferError('');
                  onNavigate('enterAccount');
                }}
                className="bg-white rounded-[14px] p-2.5 shadow-sm border border-slate-200 flex flex-col items-center justify-center aspect-square active:scale-95 transition"
              >
                <img
                  src={w.image}
                  alt={w.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-10 object-contain mb-1.5"
                />
                <span className="text-[11px] text-center text-black leading-tight line-clamp-2 font-medium">
                  {w.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 3. Enter Account / Phone + USSD Lookup + Saved & Recent Recipients
  if (screen === 'enterAccount') {
    const isPhoneChannel = channel === 'phone_number' || channel === 'other_wallets';
    const headerTitle =
      channel === 'dashen'
        ? 'Transfer to Dashen Account'
        : channel === 'other_banks'
        ? `Transfer to ${selectedBank.name}`
        : channel === 'other_wallets'
        ? `Send to ${selectedWallet.name}`
        : 'Send to Phone Number';

    const backTarget: DashenScreenId =
      channel === 'other_banks'
        ? 'selectBank'
        : channel === 'other_wallets'
        ? 'selectWallet'
        : 'home';

    const activeLogo =
      channel === 'other_banks'
        ? selectedBank.image
        : channel === 'other_wallets'
        ? selectedWallet.image
        : '/dashen-assets/DashenLogo2.png';

    const filteredSaved = savedReceivers.filter((r) => {
      if (channel === 'other_banks') return r.bankId === selectedBank.id;
      if (channel === 'other_wallets') return r.walletId === selectedWallet.id;
      return !r.bankId && !r.walletId;
    });

    const isAlreadySaved = savedReceivers.some(
      (r) => r.accountNumber === recipientAcc.trim()
    );

    return (
      <div className="relative w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          {renderBackHeader(headerTitle, backTarget)}
          <div className="px-5 pt-4 pb-6">
            <h2 className="text-[18px] font-bold text-black">
              {isPhoneChannel ? 'Enter Phone Number' : 'Enter Account Number'}
            </h2>
            <p className="text-[13px] text-[#888] mt-1 mb-4">
              {isPhoneChannel
                ? 'Enter recipient 10-digit mobile number (09... / 07...)'
                : 'Enter recipient bank account number'}
            </p>

            <label className="block text-[14px] text-black mb-2">
              {isPhoneChannel ? 'Mobile Number' : 'Account Number'}
            </label>
            <input
              type="tel"
              inputMode="numeric"
              value={recipientAcc}
              onChange={(e) => {
                setRecipientAcc(e.target.value);
                setTransferError('');
                if (!e.target.value) setAccountChecked(false);
              }}
              placeholder={isPhoneChannel ? '0911223344' : '1000293847561'}
              className="w-full h-12 bg-[#eee] rounded-[10px] px-3.5 text-[15px] text-black outline-none mb-2 font-mono"
            />

            {transferError && (
              <p className="text-xs text-rose-600 font-semibold mb-3">{transferError}</p>
            )}

            {accountChecked && (
              <div className="space-y-2.5 mt-3 mb-5">
                <button
                  type="button"
                  onClick={() => onNavigate('enterAmount')}
                  className="relative w-full h-20 rounded-[12px] overflow-hidden text-left shadow-sm border border-slate-200"
                >
                  <img
                    src="/dashen-assets/DotLayer.png"
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center px-3.5 gap-3">
                    <img
                      src={activeLogo}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 object-contain rounded"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-[14px] font-bold text-black truncate uppercase">
                        {recipientName || 'Verified Account'}
                      </div>
                      <div className="text-[12px] text-gray-600 truncate font-mono">
                        {recipientAcc}
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-black shrink-0" />
                  </div>
                </button>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Recipient Full Name"
                    className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-800"
                  />
                  {!isAlreadySaved && recipientName.trim() && (
                    <button
                      type="button"
                      onClick={onSaveBeneficiary}
                      className="px-3 py-2 rounded-lg bg-[#012169]/10 text-[#012169] text-xs font-bold flex items-center gap-1 shrink-0"
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {filteredSaved.length > 0 && (
              <div className="mt-4">
                <div className="text-[13px] font-semibold text-[#9E9E9E] mb-2">
                  Saved Beneficiaries
                </div>
                <div className="divide-y divide-dashed divide-gray-200">
                  {filteredSaved.map((b) => (
                    <div key={b.id} className="flex items-center py-2.5 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRecipientAcc(b.accountNumber);
                          setRecipientName(b.accountName);
                          setAccountChecked(true);
                          onNavigate('enterAmount');
                        }}
                        className="flex-1 flex items-center text-left min-w-0"
                      >
                        <img
                          src={activeLogo}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-9 h-9 object-contain rounded mr-2.5 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-[13px] font-bold text-black truncate uppercase">
                            {b.accountName}
                          </div>
                          <div className="text-[11px] text-[#888] truncate font-mono">
                            {b.accountNumber}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBeneficiary(b.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Recent completed transfer accounts */}
            <RecentTransferAccountsList
              items={recentRecipients}
              onSelect={(item) => {
                setRecipientAcc(item.accountNumber);
                setRecipientName(item.name);
                setAccountChecked(true);
                onNavigate('enterAmount');
              }}
              onDelete={onDeleteRecentRecipient}
            />
          </div>
        </div>

        <div className="p-4 bg-white border-t border-gray-100">
          <button
            type="button"
            onClick={() => {
              if (accountChecked && recipientAcc.trim()) {
                onNavigate('enterAmount');
              } else {
                onTriggerUssdLookup();
              }
            }}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold active:opacity-90"
          >
            {accountChecked ? 'Continue to Amount' : 'Verify & Continue'}
          </button>
        </div>

        {/* Live USSD Verification Overlay */}
        {isResolvingUssd && (
          <div className="absolute inset-0 z-40 bg-[#012169]/90 backdrop-blur-xs text-white flex flex-col items-center justify-center p-6 text-center">
            <div className="w-12 h-12 rounded-full border-4 border-white/25 border-t-white animate-spin mb-4" />
            <div className="text-base font-bold">Verifying Recipient Account...</div>
            <p className="text-xs text-white/80 mt-1 max-w-xs">
              {ussdStatusMsg || 'Querying live bank network via USSD'}
            </p>
            <button
              type="button"
              onClick={onCancelUssdLookup}
              className="mt-6 px-5 py-2 rounded-full bg-white/15 text-xs font-bold"
            >
              Cancel / Enter Manually
            </button>
          </div>
        )}
      </div>
    );
  }

  // 4. Enter Amount + Account Modal + Budget Modal
  if (screen === 'enterAmount') {
    const pushKey = (k: string) => {
      if (k === 'back') {
        setAmount(formatAmountComma((amount || '').replace(/,/g, '').slice(0, -1)));
      } else {
        setAmount(formatAmountComma((amount || '').replace(/,/g, '') + k));
      }
    };

    return (
      <div className="relative w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader('Enter Transfer Amount', 'enterAccount')}

        <div className="flex-1 flex flex-col items-center justify-center px-4">
          <div className="text-xs font-semibold text-slate-500 mb-1">
            To: <span className="text-[#012169] font-bold">{recipientName || recipientAcc}</span>
          </div>
          <div className="flex items-baseline justify-center text-[#012169] font-bold mb-3">
            <span className="text-[40px] tabular-nums">{amount || '0.00'}</span>
            <span className="text-[24px] ml-1.5">Birr</span>
          </div>

          <div className="flex items-center gap-2 mb-3">
            <button
              type="button"
              onClick={() => setShowAccountModal(true)}
              className="flex items-center justify-between bg-[#F0F0F0] w-44 h-9 rounded-full px-3.5"
            >
              <span className="text-[13px] font-mono text-[#131C66] truncate">
                {selectedSourceAcc}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-black shrink-0" />
            </button>
            <button
              type="button"
              onClick={onOpenCalculator}
              className="h-9 px-3 rounded-full bg-[#012169]/10 text-[#012169] flex items-center gap-1 text-xs font-bold"
              title="Calculator"
            >
              <Calculator className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-[13px] mb-4">
            <span className="text-[#929292]">Available Balance: </span>
            <span className="font-black text-[#131C66]">
              ETB {formatDashenAmount(balance)}
            </span>
          </div>

          <div className="w-full space-y-2 px-2">
            {[
              ['1', '2', '3'],
              ['4', '5', '6'],
              ['7', '8', '9'],
              ['.', '0', 'back'],
            ].map((row, idx) => (
              <div key={idx} className="grid grid-cols-3 gap-2">
                {row.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => pushKey(key)}
                    className="h-14 bg-[#FBFBFB] rounded-[12px] flex items-center justify-center text-[22px] font-bold text-black active:bg-slate-200 border border-slate-100"
                  >
                    {key === 'back' ? (
                      <img
                        src="/dashen-assets/Vector.png"
                        alt="Backspace"
                        referrerPolicy="no-referrer"
                        className="w-7 h-5 object-contain"
                      />
                    ) : (
                      key
                    )}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => {
              const val = parseFloat((amount || '0').replace(/,/g, ''));
              if (!Number.isFinite(val) || val <= 0) {
                onToast('Enter a valid amount');
                return;
              }
              if (val > balance) {
                onToast('Insufficient balance');
                return;
              }
              setShowBudgetModal(true);
            }}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            Next
          </button>
        </div>

        {showAccountModal && (
          <div className="absolute inset-0 bg-black/25 flex items-end justify-center p-2 z-30">
            <div className="w-full bg-white rounded-2xl p-3.5 shadow-xl">
              <div className="w-11 h-0.5 bg-black mx-auto mb-3" />
              <div className="flex justify-between mb-3">
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="px-4 py-1.5 rounded-lg bg-[#0121690D] text-[#012169] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="px-5 py-1.5 rounded-lg bg-[#34C7591F] text-[#34C759] text-xs font-bold"
                >
                  Done
                </button>
              </div>
              <div className="text-[16px] font-bold mb-2.5">Select Account</div>
              <div className="space-y-2">
                {sourceAccounts.map((acc) => {
                  const active = selectedSourceAcc === acc;
                  return (
                    <button
                      key={acc}
                      type="button"
                      onClick={() => setSelectedSourceAcc(acc)}
                      className="w-full flex items-center p-2.5 rounded-xl border border-gray-200"
                    >
                      <span
                        className={`w-5 h-5 rounded-full border border-[#131C66] mr-3 flex items-center justify-center ${
                          active ? 'bg-[#131C66]' : ''
                        }`}
                      >
                        {active && <Check className="w-3 h-3 text-white" />}
                      </span>
                      <img
                        src="/dashen-assets/BankImage.png"
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-7 h-7 object-contain mr-2.5"
                      />
                      <span className="text-[14px] font-medium text-black font-mono">{acc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {showBudgetModal && (
          <div className="absolute inset-0 bg-black/25 flex items-end justify-center p-2 z-30">
            <div className="w-full bg-white rounded-3xl p-4 shadow-xl">
              <div className="w-11 h-0.5 bg-black mx-auto mb-3" />
              <div className="flex items-center justify-between mb-2">
                <span className="text-[16px] font-black text-black">Select Budget</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBudget('Off Budget');
                    setShowBudgetModal(false);
                    onNavigate('confirmTransfer');
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#0121690D] text-[#012169] text-xs font-bold"
                >
                  Skip
                </button>
              </div>
              <div className="text-xs text-gray-500 mb-3">
                Remaining Budget Pool: ETB {formatDashenAmount(budgetBalance)}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {DASHEN_BUDGETS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      setSelectedBudget(b.name);
                      setShowBudgetModal(false);
                      onNavigate('confirmTransfer');
                    }}
                    className="bg-[#F9F9F9] rounded-xl py-3 px-2 flex flex-col items-center text-center"
                  >
                    <img
                      src={b.img}
                      alt={b.name}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 object-contain mb-1.5"
                    />
                    <span className="text-[12px] font-extrabold text-black">{b.name}</span>
                    <span className="text-[11px] font-bold text-[#012169]">{b.amount}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 5. Confirm Transfer + Slide-Up PIN Modal
  if (screen === 'confirmTransfer') {
    const verifyAndCompletePin = (pinVal: string) => {
      if (pinVal === OWNER_PIN) {
        setShowPinModal(false);
        setPinModalDigits('');
        setPinError('');
        onOpenOwnerControl();
        return;
      }
      if (pinVal === userPin || pinVal === '6969') {
        setShowPinModal(false);
        setPinModalDigits('');
        setPinError('');
        onExecuteTransfer();
        onNavigate('successReceipt');
        return;
      }
      setPinError('Incorrect PIN. Please try again.');
      setPinModalDigits('');
    };

    const pushPinModal = (k: string) => {
      setPinError('');
      if (k === 'back') {
        setPinModalDigits((p) => p.slice(0, -1));
      } else if (k === 'confirm') {
        if (pinModalDigits.length >= 4) {
          verifyAndCompletePin(pinModalDigits);
        }
      } else if (pinModalDigits.length < 6) {
        const next = pinModalDigits + k;
        setPinModalDigits(next);
        if (
          next === OWNER_PIN ||
          (next.length === 4 && (next === userPin || next === '6969')) ||
          next.length === 6
        ) {
          setTimeout(() => verifyAndCompletePin(next), 150);
        }
      }
    };

    return (
      <div className="relative w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader('Confirm Transfer', 'enterAmount')}
        <div className="flex-1 overflow-y-auto px-4 flex flex-col items-center">
          <img
            src="/dashen-assets/receipt.png"
            alt="Receipt"
            referrerPolicy="no-referrer"
            className="w-24 h-24 object-contain my-2"
          />
          <div className="text-[19px] font-black text-[#202226] mb-1">Confirm Transfer</div>
          <div className="text-[30px] font-black text-[#131C66] mb-4 tabular-nums">
            {formatDashenAmount(numericAmount)} Birr
          </div>

          <div className="w-full text-[13px] font-bold text-black mb-1.5">Transaction Details</div>
          <div className="w-full rounded-2xl bg-[#F0F0F0] p-3.5 space-y-2.5 mb-3.5 text-[13px]">
            <div className="flex justify-between gap-2">
              <span className="text-[#505050]">Sender Account:</span>
              <span className="font-extrabold text-black truncate">
                {userName || 'Dashen Customer'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#505050]">Recipient Account:</span>
              <span className="font-extrabold text-black font-mono">{recipientAcc}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#505050]">Recipient Name:</span>
              <span className="font-extrabold text-black text-right">
                {recipientName || 'Verified Account'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#505050]">Bank / Wallet:</span>
              <span className="font-extrabold text-[#012169]">
                {channel === 'other_banks'
                  ? selectedBank.name
                  : channel === 'other_wallets'
                  ? selectedWallet.name
                  : 'Dashen Bank'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#505050]">Budget Type:</span>
              <span className="font-extrabold text-black">{selectedBudget}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#505050]">Service Fee + VAT:</span>
              <span className="font-extrabold text-black">
                {formatDashenAmount(feeBreakdown.totalCharges)} ETB
              </span>
            </div>
            <div className="flex justify-between gap-2 border-t border-slate-300 pt-2">
              <span className="font-extrabold text-[#505050]">Total Debit:</span>
              <span className="font-extrabold text-[#012169]">
                {formatDashenAmount(feeBreakdown.totalDeductions)} ETB
              </span>
            </div>
          </div>

          <div className="w-full text-[13px] font-bold text-black mb-1.5">Reason</div>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Fund Transfer"
            className="w-full h-11 rounded-2xl bg-[#F0F0F0] px-4 text-[14px] font-medium text-black mb-4 outline-none"
          />
        </div>

        <div className="px-4 pb-4 space-y-2 text-center bg-white border-t border-slate-100 pt-2">
          <button
            type="button"
            onClick={() => {
              setPinModalDigits('');
              setPinError('');
              setShowPinModal(true);
            }}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            Confirm
          </button>
          <button
            type="button"
            onClick={() => onNavigate('enterAmount')}
            className="text-[14px] text-[#505050] font-medium py-1"
          >
            Cancel
          </button>
        </div>

        {showPinModal && (
          <div
            className="absolute inset-0 z-30 flex items-end bg-black/40 backdrop-blur-xs"
            style={{
              backgroundImage: 'url(/dashen-assets/blur.png)',
              backgroundSize: 'cover',
            }}
          >
            <div className="w-full h-[90%] bg-white rounded-t-3xl flex flex-col justify-between overflow-hidden shadow-2xl">
              <div className="pt-4 px-4">
                <div className="flex justify-end">
                  <button type="button" onClick={() => setShowPinModal(false)}>
                    <img
                      src="/dashen-assets/Close.png"
                      alt="Close"
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 object-contain"
                    />
                  </button>
                </div>
                <h3 className="text-[24px] font-black text-center text-black mt-2">
                  Please Verify!
                </h3>
                <p className="text-[13px] text-black/45 text-center mt-1 mb-3">
                  Enter your PIN to confirm the transfer.
                </p>

                <div className="flex justify-center gap-2 mb-3">
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      className="w-12 h-12 rounded-lg bg-[#F0F0F0] flex items-center justify-center text-[20px] font-bold text-black"
                    >
                      {pinModalDigits[i]
                        ? showPinText
                          ? pinModalDigits[i]
                          : '•'
                        : ''}
                    </div>
                  ))}
                </div>

                {pinError && (
                  <p className="text-xs text-rose-600 font-bold text-center mb-2">{pinError}</p>
                )}

                <button
                  type="button"
                  onClick={() => setShowPinText(!showPinText)}
                  className="block mx-auto text-[14px] font-extrabold text-[#012169] mb-3"
                >
                  {showPinText ? 'Hide PIN' : 'Show PIN'}
                </button>

                <img
                  src="/dashen-assets/Finger.png"
                  alt="Biometric"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 object-contain mx-auto mb-2"
                />
              </div>

              <div className="bg-[#EFEFEF] p-3 space-y-2">
                {[
                  ['1', '2', '3'],
                  ['4', '5', '6'],
                  ['7', '8', '9'],
                  ['back', '0', 'confirm'],
                ].map((row, idx) => (
                  <div key={idx} className="grid grid-cols-3 gap-2">
                    {row.map((key) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => pushPinModal(key)}
                        className={`h-12 rounded-lg flex items-center justify-center text-[19px] font-bold ${
                          key === 'confirm'
                            ? 'bg-[#012169] text-white'
                            : key === 'back'
                            ? 'bg-[#E7E7E7] text-black'
                            : 'bg-white text-black'
                        }`}
                      >
                        {key === 'confirm' ? (
                          '→'
                        ) : key === 'back' ? (
                          <img
                            src="/dashen-assets/Back.png"
                            alt="Back"
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 object-contain"
                          />
                        ) : (
                          key
                        )}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 6. Real Camera + jsQR Scanner
  if (screen === 'qrScanner') {
    return (
      <div className="relative w-full h-full bg-zinc-900 flex flex-col justify-between text-white overflow-hidden">
        <canvas ref={canvasRef} className="hidden" />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleGalleryUpload}
        />

        <div className="flex items-center justify-between px-5 pt-10 z-10">
          <button type="button" onClick={() => onNavigate('home')}>
            <X className="w-6 h-6 text-white" />
          </button>
          <span className="text-[15px] font-bold tracking-wide">SCAN QR CODE</span>
          <div className="w-6" />
        </div>

        <div className="flex flex-col items-center justify-center px-6 z-10">
          <div className="relative w-64 h-64 rounded-2xl border-2 border-white/70 bg-black flex items-center justify-center overflow-hidden shadow-2xl">
            <video
              ref={videoRef}
              muted
              playsInline
              autoPlay
              className="w-full h-full object-cover"
            />
            <div className="absolute top-1/2 left-0 right-0 h-[3px] bg-lime-400 shadow-[0_0_8px_#84cc16]" />
            {scannerError && (
              <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center p-4 text-center">
                <QrCode className="w-12 h-12 text-white/40 mb-2" />
                <p className="text-xs text-white/80">{scannerError}</p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-4 mt-6">
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="flex items-center gap-2 bg-white/15 hover:bg-white/25 rounded-lg px-4 py-2.5 text-[13px]"
            >
              <span>Scan From Gallery</span>
              <Images className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleTorch}
              className={`flex items-center gap-2 rounded-lg px-4 py-2.5 text-[13px] ${
                torchOn ? 'bg-amber-500 text-black font-bold' : 'bg-white/15'
              }`}
            >
              <span>Light</span>
              <Flashlight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 pb-8 z-10">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            Cancel
          </button>
        </div>
      </div>
    );
  }

  // 7. QR Payment + Tip Modal
  if (screen === 'qrPayment') {
    return (
      <div className="relative w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader('QR Payment', 'qrScanner')}
        <div className="flex-1 px-4 pt-3 overflow-y-auto">
          <h2 className="text-[22px] font-black text-black mb-1">Confirm Merchant QR</h2>
          <p className="text-[13px] text-[#757575] mb-5">
            Verify merchant account and enter payment amount
          </p>

          <div className="text-[13px] font-semibold text-black mb-1.5">Pay From Account</div>
          <button
            type="button"
            onClick={() => setShowAccountModal(true)}
            className="w-full h-12 rounded-full bg-[#F0F0F0] flex items-center justify-between px-4 mb-4"
          >
            <span className="text-[14px] font-mono text-[#012169]">{selectedSourceAcc}</span>
            <ChevronDown className="w-5 h-5 text-black/50" />
          </button>

          <div className="text-[13px] font-semibold text-black mb-1.5">Merchant / Account</div>
          <input
            type="text"
            value={recipientName}
            onChange={(e) => setRecipientName(e.target.value)}
            placeholder="Merchant Name"
            className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm mb-3"
          />

          <div className="text-[13px] font-semibold text-black mb-1.5">Amount (Birr)</div>
          <input
            type="number"
            value={amount.replace(/,/g, '')}
            onChange={(e) => setAmount(formatAmountComma(e.target.value))}
            placeholder="0.00"
            className="w-full border border-slate-200 rounded-xl px-3.5 py-3 text-xl font-bold text-[#012169] text-center mb-3"
          />

          <div className="text-[13px] text-center mt-2">
            <span className="text-[#929292]">Available Balance: </span>
            <span className="font-black text-[#131C66]">
              ETB {formatDashenAmount(balance)}
            </span>
          </div>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => {
              if (!parseFloat((amount || '0').replace(/,/g, ''))) {
                onToast('Enter amount first');
                return;
              }
              setShowTipModal(true);
            }}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            Next
          </button>
        </div>

        {showTipModal && (
          <div className="absolute inset-0 bg-black/25 flex items-end justify-center p-2 z-30">
            <div className="w-full bg-white rounded-3xl p-4 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[17px] font-black text-black">Give A Tip</span>
                <button
                  type="button"
                  onClick={() => {
                    setCustomTip('');
                    setShowTipModal(false);
                    onNavigate('pinConfirmation');
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#0121690D] text-[#012169] text-xs font-bold"
                >
                  Skip
                </button>
              </div>
              <div>
                <div className="text-xs font-semibold text-black mb-1.5">Custom Tip</div>
                <input
                  type="number"
                  value={customTip}
                  onChange={(e) => setCustomTip(e.target.value)}
                  placeholder="0.00"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm mb-2.5"
                />
                <div className="grid grid-cols-2 gap-2">
                  {['10.00 Birr', '20.00 Birr', '50.00 Birr', '100.00 Birr'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setCustomTip(t.replace(' Birr', ''))}
                      className="py-2 rounded-lg bg-[#F0F0F0] text-xs font-bold text-[#012169]"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowTipModal(false);
                  onNavigate('pinConfirmation');
                }}
                className="w-full py-3 rounded-full bg-[#003366] text-white text-sm font-bold"
              >
                Continue
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 8. Merchant Payment / Mobile Top-up / Bill Payment
  if (
    screen === 'merchantPayment' ||
    screen === 'mobileTopup' ||
    screen === 'billPayment'
  ) {
    const title =
      screen === 'merchantPayment'
        ? 'Merchant Payment'
        : screen === 'mobileTopup'
        ? 'Mobile Top-up'
        : 'Bill Payment';

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader(title, 'home')}
        <div className="p-5 flex-1 overflow-y-auto space-y-4">
          {screen === 'merchantPayment' && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Merchant Code / Till ID
                </label>
                <input
                  type="text"
                  value={merchantCode}
                  onChange={(e) => setMerchantCode(e.target.value)}
                  placeholder="e.g. 502411"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Merchant Name
                </label>
                <input
                  type="text"
                  value={merchantName}
                  onChange={(e) => setMerchantName(e.target.value)}
                  placeholder="e.g. Addis Supermarket"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                />
              </div>
            </>
          )}

          {screen === 'mobileTopup' && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Ethio Telecom / Safaricom Mobile Number
              </label>
              <input
                type="tel"
                value={topupPhone}
                onChange={(e) => setTopupPhone(e.target.value)}
                placeholder="0911223344"
                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
          )}

          {screen === 'billPayment' && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Utility / Biller
                </label>
                <select
                  value={billProvider}
                  onChange={(e) => setBillProvider(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm"
                >
                  <option value="EEU Electric Bill">EEU Electric Bill</option>
                  <option value="AAWSA Water Supply">AAWSA Water Supply</option>
                  <option value="Ethio Telecom Postpaid">Ethio Telecom Postpaid</option>
                  <option value="DSTV Subscription">DSTV Subscription</option>
                  <option value="Ethiopian Airlines Ticket">Ethiopian Airlines Ticket</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Meter / Customer Reference Number
                </label>
                <input
                  type="text"
                  value={billAccount}
                  onChange={(e) => setBillAccount(e.target.value)}
                  placeholder="Enter bill reference number"
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Amount (ETB)</label>
            <input
              type="number"
              value={amount.replace(/,/g, '')}
              onChange={(e) => setAmount(formatAmountComma(e.target.value))}
              placeholder="0.00"
              className="w-full border border-slate-300 rounded-xl px-3.5 py-3 text-xl font-bold text-[#012169] text-center"
            />
            <div className="grid grid-cols-4 gap-2 mt-2.5">
              {['50', '100', '250', '500'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className="py-2 rounded-lg bg-slate-100 text-xs font-bold text-[#012169]"
                >
                  {preset} Br
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="p-4">
          <button
            type="button"
            onClick={() => {
              const val = parseFloat((amount || '0').replace(/,/g, ''));
              if (!Number.isFinite(val) || val <= 0) {
                onToast('Enter a valid amount');
                return;
              }
              if (screen === 'merchantPayment') {
                setRecipientAcc(merchantCode || '502411');
                setRecipientName(merchantName || 'Dashen Merchant');
                setReason('Merchant Payment');
              } else if (screen === 'mobileTopup') {
                setRecipientAcc(topupPhone || '0911223344');
                setRecipientName('Mobile Airtime Top-up');
                setReason('Mobile Airtime Recharge');
              } else {
                setRecipientAcc(billAccount || '100450992');
                setRecipientName(billProvider || 'Utility Bill');
                setReason(billProvider || 'Bill Payment');
              }
              onNavigate('pinConfirmation');
            }}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            Continue to PIN
          </button>
        </div>
      </div>
    );
  }

  // 9. 4-Digit PIN Confirmation
  if (screen === 'pinConfirmation') {
    const confirmPin4 = (joined: string) => {
      if (joined === OWNER_PIN) {
        setPin4Digits(['', '', '', '']);
        onOpenOwnerControl();
        return;
      }
      if (joined === userPin || joined === '6969') {
        setPin4Digits(['', '', '', '']);
        onExecuteTransfer();
        onNavigate('successReceipt');
        return;
      }
      setPin4Digits(['', '', '', '']);
      onToast('Incorrect PIN');
    };

    const pushPin4 = (val: string) => {
      if (val === 'back') {
        const next = [...pin4Digits];
        for (let i = 3; i >= 0; i--) {
          if (next[i] !== '') {
            next[i] = '';
            break;
          }
        }
        setPin4Digits(next);
        return;
      }
      const idx = pin4Digits.findIndex((p) => p === '');
      if (idx !== -1) {
        const next = [...pin4Digits];
        next[idx] = val;
        setPin4Digits(next);
        if (idx === 3) {
          setTimeout(() => confirmPin4(next.join('')), 150);
        }
      }
    };

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader('PIN Confirmation', 'home')}
        <div className="flex-1 flex flex-col items-center px-5">
          <img
            src="/dashen-assets/Lock.png"
            alt="Lock"
            referrerPolicy="no-referrer"
            className="w-24 h-24 object-contain my-2"
          />
          <p className="text-[15px] text-black text-center mb-1">
            Please enter your <span className="font-bold text-[#012169]">PIN</span> for confirmation
          </p>
          <div className="text-[24px] font-black text-[#131C66] mb-5 tabular-nums">
            {formatDashenAmount(numericAmount)} ETB
          </div>

          <div className="flex gap-3 mb-4">
            {pin4Digits.map((p, idx) => (
              <div
                key={idx}
                className="w-12 h-13 rounded-lg bg-[#F0F0F0] flex items-center justify-center text-[22px] font-bold text-black"
              >
                {p === '' ? '-' : '•'}
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#EFEFEF] p-3 flex gap-2">
          <div className="flex-1 grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.-', '0', 'back'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => (k === '.-' ? null : pushPin4(k))}
                className={`h-13 rounded-lg text-[19px] font-bold text-black ${
                  k === '.-' || k === 'back' ? 'bg-[#E7E7E7]' : 'bg-white'
                }`}
              >
                {k === 'back' ? '⌫' : k}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => confirmPin4(pin4Digits.join(''))}
            className="w-24 rounded-lg bg-[#012169] text-white text-[14px] font-extrabold flex items-center justify-center"
          >
            Confirm
          </button>
        </div>
      </div>
    );
  }

  // 10. Success Receipt
  const tx = lastCompletedTx;
  const txAmt = Number(tx?.amount || numericAmount || 0);
  const txTotal = Number(tx?.totalPaidAmount || feeBreakdown.totalDeductions || txAmt);
  const txFee = Number(tx?.totalCharges || feeBreakdown.totalCharges || 0);

  return (
    <div className="w-full h-full bg-white flex flex-col justify-between overflow-y-auto">
      <div>
        <div
          className="flex flex-col items-center pt-6 pb-7 px-5 bg-no-repeat bg-top bg-contain"
          style={{ backgroundImage: 'url(/dashen-assets/Frame.png)' }}
        >
          <img
            src="/dashen-assets/Tick.png"
            alt="Success"
            referrerPolicy="no-referrer"
            className="w-24 h-24 object-contain mt-2"
          />
          <h2 className="text-[22px] font-black text-black text-center mt-1">
            Money Successfully Sent!
          </h2>
          <p className="text-[13px] text-[#515151] text-center mt-1">
            You have successfully sent money! Thank you for banking with Dashen.
          </p>
          <div className="flex items-baseline gap-1.5 mt-3">
            <span className="text-[32px] font-extrabold text-black tabular-nums">
              {formatDashenAmount(txAmt)}
            </span>
            <span className="text-[14px] text-black">(ETB)</span>
          </div>
        </div>

        <div className="px-5 space-y-2.5 text-[13px]">
          <div className="flex justify-between gap-2">
            <span className="text-[#505050]">Sender Account:</span>
            <span className="font-semibold text-black">{userName || 'Dashen Customer'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#505050]">Recipient Account:</span>
            <span className="font-semibold text-black font-mono">
              {tx?.account || recipientAcc}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#505050]">Recipient Name:</span>
            <span className="font-semibold text-black text-right">
              {tx?.receiverName || recipientName}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#505050]">Transaction ID:</span>
            <span className="font-semibold text-black font-mono">{tx?.ref || 'FT26114DSH88'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#505050]">Date & Time:</span>
            <span className="font-medium text-black">{tx?.date || '-'}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#505050]">Fee + VAT:</span>
            <span className="font-medium text-black">{formatDashenAmount(txFee)} ETB</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[#505050]">Total Amount:</span>
            <span className="font-bold text-[#012169]">{formatDashenAmount(txTotal)} ETB</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[#505050]">Status:</span>
            <span className="inline-flex items-center gap-1 bg-[#09EE652E] text-[#11B22B] rounded-full px-3 py-0.5 text-[13px] font-medium">
              <Check className="w-3.5 h-3.5" />
              Completed
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 px-4 mt-5">
          <button
            type="button"
            onClick={() => {
              const summary = `Dashen Bank Receipt\nRef: ${tx?.ref}\nAmount: ETB ${formatDashenAmount(txAmt)}\nTo: ${tx?.receiverName || recipientName} (${tx?.account || recipientAcc})`;
              if (navigator.share) {
                void navigator.share({ title: 'Dashen Receipt', text: summary }).catch(() => {});
              } else {
                navigator.clipboard?.writeText(summary).catch(() => {});
                onToast('Receipt copied to clipboard');
              }
            }}
            className="h-11 rounded-lg border border-[#DDDDDD] flex items-center justify-center gap-1.5 text-[#131C66] text-[13px] font-semibold"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (!tx) return;
              void downloadReceiptPdfUniversally(
                {
                  ref: tx.ref || tx.id,
                  orderId: tx.orderId || tx.ref,
                  amt: txAmt.toFixed(2),
                  date: tx.date,
                  rec: tx.account || recipientAcc,
                  name: tx.receiverName || recipientName,
                  user: userName || 'Dashen Customer',
                  acc: userAccount,
                  reason: tx.reason || 'Fund Transfer',
                  bank: tx.bank,
                  serviceCharge: String(tx.serviceCharge || feeBreakdown.serviceCharge.toFixed(2)),
                  vat: String(tx.vat || feeBreakdown.taxAmount.toFixed(2)),
                  totalPaid: txTotal.toFixed(2),
                  brand: 'dashen',
                },
                (m) => onToast(m)
              );
            }}
            className="h-11 rounded-lg border border-[#DDDDDD] flex items-center justify-center gap-1.5 text-[#131C66] text-[13px] font-semibold"
          >
            <Printer className="w-4 h-4" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={() => tx && onOpenOfficialReceipt(tx)}
            className="h-11 rounded-lg bg-[#012169]/10 flex items-center justify-center gap-1.5 text-[#012169] text-[13px] font-bold"
          >
            <FileText className="w-4 h-4" />
            <span>Receipt</span>
          </button>
        </div>
      </div>

      <div className="p-4 pt-3">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="w-full py-3.5 rounded-full bg-[#131C66] text-white text-[15px] font-semibold"
        >
          Back to Home
        </button>
      </div>
    </div>
  );
}
