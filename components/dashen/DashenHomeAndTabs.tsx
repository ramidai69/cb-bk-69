'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Calculator,
  ChevronRight,
  Copy,
  Delete,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  Globe,
  Home,
  Landmark,
  LayoutGrid,
  Lock,
  LogOut,
  Menu,
  MessageSquare,
  Phone,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Settings,
  Smartphone,
  Trash2,
  UserCircle,
  Users,
  Wallet,
} from 'lucide-react';
import {
  DashenTransactionItem,
  DashenTransferChannel,
  formatDashenAmount,
} from '@/lib/dashen-data';
import { OWNER_PIN } from '@/lib/owner-types';
import { DashenScreenId, DashenTabId } from './dashen-types';

export interface DashenHomeAndTabsProps {
  screen: DashenScreenId;
  onNavigate: (next: DashenScreenId) => void;
  activeTab: DashenTabId;
  setActiveTab: (t: DashenTabId) => void;
  onStartTransferChannel: (channel: DashenTransferChannel) => void;

  userName: string;
  setUserName: (v: string) => void;
  userAccount: string;
  phoneNumber: string;
  setPhoneNumber: (v: string) => void;
  balance: number;
  budgetBalance: number;
  userPin: string;
  setUserPin: (v: string) => void;
  isBalanceRevealed: boolean;
  setIsBalanceRevealed: (v: boolean) => void;
  appLang: 'en' | 'am';
  setAppLang: (l: 'en' | 'am') => void;

  deviceId: string;
  supportNumber: string;
  transactions: DashenTransactionItem[];
  onDeleteTransaction: (txId: string) => void;
  onViewTransactionReceipt: (tx: DashenTransactionItem) => void;

  onRefreshSync: () => void;
  onOpenProfileModal: () => void;
  onOpenMessagesModal: () => void;
  onOpenSupportStoreModal: () => void;
  onOpenBeneficiariesModal: () => void;
  onOpenCardsModal: () => void;
  onOpenRequestMoneyModal: () => void;
  onOpenUssdModal: () => void;
  onOpenCalculator: () => void;
  onOpenOwnerControl: () => void;
  onToast: (msg: string) => void;
}

export default function DashenHomeAndTabs(props: DashenHomeAndTabsProps) {
  const {
    screen,
    onNavigate,
    activeTab,
    setActiveTab,
    onStartTransferChannel,
    userName,
    setUserName,
    userAccount,
    phoneNumber,
    setPhoneNumber,
    balance,
    budgetBalance,
    userPin,
    setUserPin,
    isBalanceRevealed,
    setIsBalanceRevealed,
    appLang,
    setAppLang,
    deviceId,
    supportNumber,
    transactions,
    onDeleteTransaction,
    onViewTransactionReceipt,
    onRefreshSync,
    onOpenProfileModal,
    onOpenMessagesModal,
    onOpenSupportStoreModal,
    onOpenBeneficiariesModal,
    onOpenCardsModal,
    onOpenRequestMoneyModal,
    onOpenUssdModal,
    onOpenCalculator,
    onOpenOwnerControl,
    onToast,
  } = props;

  const isAm = appLang === 'am';

  // Local auth & dashboard interaction state
  const [signUpNameDraft, setSignUpNameDraft] = useState<string | null>(null);
  const [signUpPhoneDraft, setSignUpPhoneDraft] = useState<string | null>(null);
  const signUpName = signUpNameDraft ?? (userName || '');
  const signUpPhone = signUpPhoneDraft ?? (phoneNumber || '');
  const [signUpReferral, setSignUpReferral] = useState('');
  const [signUpAgree, setSignUpAgree] = useState(true);
  const [otpDigits, setOtpDigits] = useState(['4', '8', '2', '9', '1', '5']);
  const [otpTimerSec, setOtpTimerSec] = useState(105);
  const [createPinDigits, setCreatePinDigits] = useState(['', '', '', '', '', '']);
  const [confirmPinDigits, setConfirmPinDigits] = useState(['', '', '', '', '', '']);
  const [pinError, setPinError] = useState('');

  const [activeAd, setActiveAd] = useState(0);
  const [txSearch, setTxSearch] = useState('');
  const [txFilter, setTxFilter] = useState<'all' | 'debit' | 'credit'>('all');
  const [pendingDeleteTx, setPendingDeleteTx] = useState<DashenTransactionItem | null>(null);

  const balanceLongPressTimerRef = useRef<number | null>(null);
  const txLongPressTimerRef = useRef<number | null>(null);

  // Splash auto-advance
  useEffect(() => {
    if (screen !== 'onboarding') return;
    const tid = window.setTimeout(() => {
      onNavigate('welcome');
    }, 1500);
    return () => window.clearTimeout(tid);
  }, [screen, onNavigate]);

  // OTP countdown timer
  useEffect(() => {
    if (screen !== 'verifyOtp') return;
    const tid = window.setInterval(() => {
      setOtpTimerSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(tid);
  }, [screen]);

  // Promo ad auto-carousel on home tab
  useEffect(() => {
    if (screen !== 'home' || activeTab !== 'home') return;
    const tid = window.setInterval(() => {
      setActiveAd((prev) => (prev === 0 ? 1 : 0));
    }, 5500);
    return () => window.clearInterval(tid);
  }, [screen, activeTab]);

  // Cleanup long-press timers on unmount
  useEffect(() => {
    return () => {
      if (balanceLongPressTimerRef.current) clearTimeout(balanceLongPressTimerRef.current);
      if (txLongPressTimerRef.current) clearTimeout(txLongPressTimerRef.current);
    };
  }, []);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.toLowerCase().trim();
    return transactions.filter((tx) => {
      if (txFilter !== 'all' && tx.type !== txFilter) return false;
      if (!q) return true;
      return (
        (tx.title || '').toLowerCase().includes(q) ||
        (tx.receiverName || '').toLowerCase().includes(q) ||
        (tx.account || '').toLowerCase().includes(q) ||
        (tx.ref || '').toLowerCase().includes(q) ||
        (tx.bank || '').toLowerCase().includes(q) ||
        String(tx.amount).toLowerCase().includes(q)
      );
    });
  }, [transactions, txFilter, txSearch]);

  const txTotals = useMemo(() => {
    let debits = 0;
    let credits = 0;
    for (const tx of transactions) {
      const amt = parseFloat(String(tx.amount).replace(/,/g, '')) || 0;
      if (tx.type === 'credit') credits += amt;
      else debits += amt;
    }
    return { debits, credits };
  }, [transactions]);

  const renderBackHeader = (title: string, backTo: DashenScreenId) => (
    <div className="flex items-center px-5 pt-6 pb-3 bg-white shrink-0">
      <button
        type="button"
        onClick={() => onNavigate(backTo)}
        aria-label="Back"
        className="p-1.5 -ml-1.5 rounded-full hover:bg-slate-100 active:scale-95 transition"
      >
        <ArrowLeft className="w-5 h-5 text-black" />
      </button>
      <span className="ml-2.5 text-[17px] font-medium text-black truncate">{title}</span>
    </div>
  );

  // 1. Onboarding / Splash
  if (screen === 'onboarding') {
    return (
      <div
        className="relative w-full h-full bg-[#003366] flex items-center justify-center overflow-hidden cursor-pointer select-none"
        onClick={() => onNavigate('welcome')}
      >
        <img
          src="/dashen-assets/DashinSplash.jpg"
          alt="Dashen Bank Super App"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  // 2. Welcome / Landing
  if (screen === 'welcome') {
    return (
      <div className="w-full h-full bg-[#F5F7FA] flex flex-col justify-between select-none">
        <div className="flex items-center justify-between px-4 pt-7 pb-2">
          <button
            type="button"
            onClick={onOpenProfileModal}
            aria-label="Menu"
            className="p-1.5 text-[#003366] rounded-lg active:bg-slate-200/70"
          >
            <Menu className="w-6 h-6" />
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenMessagesModal}
              className="flex items-center gap-1.5 rounded-full border border-[#003366] px-2.5 py-1 text-[12px] font-semibold text-[#003366] active:bg-slate-100"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>{isAm ? 'መልእክቶች' : 'Feedbacks'}</span>
            </button>
            <button
              type="button"
              onClick={() => setAppLang(appLang === 'en' ? 'am' : 'en')}
              className="flex items-center gap-1.5 rounded-full border border-[#003366] px-2.5 py-1 text-[12px] font-semibold text-[#003366] active:bg-slate-100"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isAm ? 'አማርኛ' : 'English'}</span>
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <img
            src="/dashen-assets/DashenLogo2.png"
            alt="Dashen Bank Logo"
            referrerPolicy="no-referrer"
            className="w-28 h-28 object-contain mb-5"
          />
          <h1 className="text-[20px] font-bold text-[#0D1B2A]">
            {isAm ? 'ወደ ዳሸን ሱፐር አፕ እንኳን ደህና መጡ' : 'Welcome to Dashen Super App'}
          </h1>
          <p className="text-[14px] text-[#757575] mt-3.5 leading-relaxed max-w-xs">
            {isAm
              ? 'ዘመናዊ የባንክ እና የአኗኗር ዘይቤ አገልግሎቶችን በአንድ ሱፐር አፕ ያግኙ። ደህንነቱ የተጠበቀ እና ፈጣን አገልግሎት ለማግኘት ይመዝገቡ ወይም ይግቡ።'
              : 'Experience advanced banking and lifestyle services—all in one Super App. Sign up or log in to access secure, smart, and seamless features designed for every part of your life.'}
          </p>
        </div>

        <div className="px-5 pb-7 space-y-3">
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="w-full py-3.5 rounded-full bg-[#003366] text-white text-[15px] font-bold active:opacity-90 transition"
          >
            {isAm ? 'ይመዝገቡ' : 'Register'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="w-full py-3.5 rounded-full bg-white text-[#003366] border border-[#003366] text-[15px] font-semibold active:bg-slate-50 transition"
          >
            {isAm ? 'ይግቡ' : 'Login'}
          </button>
        </div>
      </div>
    );
  }

  // 3. SignUpScreen
  if (screen === 'signup') {
    const handleSignupContinue = () => {
      const cleanName = signUpName.trim();
      const digits = signUpPhone.replace(/\D/g, '');
      let normPhone = digits;
      if (normPhone.startsWith('251')) normPhone = normPhone.slice(3);
      if (normPhone.startsWith('0')) normPhone = normPhone.slice(1);
      normPhone = normPhone.slice(0, 9);

      if (cleanName.length < 2) {
        onToast('Please enter your full name');
        return;
      }
      if (normPhone.length < 9) {
        onToast('Please enter a valid 9-digit phone number');
        return;
      }
      if (!signUpAgree) {
        onToast('Please agree to Terms and Conditions');
        return;
      }
      setUserName(cleanName);
      setPhoneNumber(normPhone);
      setOtpTimerSec(105);
      onNavigate('verifyOtp');
    };

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between overflow-y-auto">
        <div>
          {renderBackHeader(isAm ? 'አዲስ አካውንት ይፍጠሩ' : 'Create Super App Account', 'welcome')}
          <div className="px-5 pb-4">
            <img
              src="/dashen-assets/DashenLogo2.png"
              alt="Dashen Logo"
              referrerPolicy="no-referrer"
              className="w-14 h-14 object-contain mx-auto mb-4"
            />
            <h2 className="text-[20px] font-bold text-black mb-1.5">
              {isAm ? 'ምዝገባ' : 'Register'}
            </h2>
            <p className="text-[13px] text-gray-500 mb-5">
              {isAm
                ? 'የዳሸን ባንክ ሱፐር አፕ አካውንት ይፍጠሩ እና የዲጂታል ባንኪንግ ተጠቃሚ ይሁኑ'
                : 'Create Dashen Bank Super App account and be part of the digital banking system'}
            </p>

            <label className="block text-[13px] font-medium text-black mb-1">Full Name</label>
            <input
              type="text"
              value={signUpName}
              onChange={(e) => setSignUpNameDraft(e.target.value)}
              placeholder="Solomon Tadesse"
              className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-[14px] text-black mb-4 outline-none focus:border-[#003366]"
            />

            <label className="block text-[13px] font-medium text-black mb-1">Phone Number</label>
            <div className="flex items-center border border-gray-300 rounded-xl px-3 mb-4 focus-within:border-[#003366]">
              <span className="text-base mr-2">🇪🇹</span>
              <span className="text-[14px] text-gray-700 mr-1.5 font-medium">+251</span>
              <input
                type="tel"
                inputMode="numeric"
                value={signUpPhone}
                onChange={(e) => setSignUpPhoneDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 12))}
                placeholder="911223344"
                className="flex-1 py-2.5 text-[14px] text-black outline-none"
              />
            </div>

            <label className="block text-[13px] font-medium text-black mb-1">
              Referral Code (Optional)
            </label>
            <input
              type="text"
              value={signUpReferral}
              onChange={(e) => setSignUpReferral(e.target.value)}
              placeholder="Enter referral code"
              className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-[14px] text-black mb-4 outline-none focus:border-[#003366]"
            />

            <label className="flex items-center gap-2.5 text-[13px] text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={signUpAgree}
                onChange={(e) => setSignUpAgree(e.target.checked)}
                className="w-4 h-4 accent-[#003366]"
              />
              <span>
                I have agreed to the{' '}
                <span className="text-[#003366] font-bold underline">Terms and Conditions</span>
              </span>
            </label>
          </div>
        </div>

        <div className="p-5 bg-white border-t border-slate-100">
          <button
            type="button"
            onClick={handleSignupContinue}
            className="w-full py-3.5 rounded-full bg-[#003366] text-white text-[15px] font-bold active:opacity-90"
          >
            Continue
          </button>
        </div>
      </div>
    );
  }

  // 4. VerifyOtp
  if (screen === 'verifyOtp') {
    const mins = String(Math.floor(otpTimerSec / 60)).padStart(2, '0');
    const secs = String(otpTimerSec % 60).padStart(2, '0');

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between">
        <div>
          {renderBackHeader('Verify Phone Number', 'signup')}
          <div className="px-5 flex flex-col items-center text-center">
            <img
              src="/dashen-assets/DashenLogo2.png"
              alt="Dashen Logo"
              referrerPolicy="no-referrer"
              className="w-14 h-14 object-contain my-4"
            />
            <h2 className="text-[21px] font-bold text-black mb-1.5">Verify Phone Number</h2>
            <p className="text-[13px] text-gray-500 mb-2">
              Enter the 6-digit verification code sent to
            </p>
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[15px] font-semibold text-black">
                +251{phoneNumber || '911223344'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('signup')}
                className="text-[14px] text-[#003366] font-semibold"
              >
                Change
              </button>
            </div>
            <div className="text-[15px] font-bold text-black mb-5">
              {mins}:{secs}
            </div>

            <div className="flex justify-center gap-2 mb-5">
              {otpDigits.map((d, idx) => (
                <input
                  key={idx}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={d}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, '').slice(-1);
                    const next = [...otpDigits];
                    next[idx] = val;
                    setOtpDigits(next);
                  }}
                  className="w-11 h-13 border border-gray-300 focus:border-[#003366] rounded-lg text-center text-[20px] font-bold text-black outline-none"
                />
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setOtpTimerSec(105);
                onToast('Verification code resent');
              }}
              className="text-[15px] font-medium text-[#003366]"
            >
              Resend SMS Code
            </button>
          </div>
        </div>

        <div className="p-5">
          <button
            type="button"
            onClick={() => {
              setCreatePinDigits(['', '', '', '', '', '']);
              setConfirmPinDigits(['', '', '', '', '', '']);
              setPinError('');
              onNavigate('createPin');
            }}
            className="w-full py-3.5 rounded-full bg-[#003366] text-white text-[16px] font-bold active:opacity-90"
          >
            Continue
          </button>
        </div>
      </div>
    );
  }

  // 5 & 6. CreatePin / ConfirmPin
  if (screen === 'createPin' || screen === 'confirmPin') {
    const isConfirm = screen === 'confirmPin';
    const digits = isConfirm ? confirmPinDigits : createPinDigits;
    const setDigits = isConfirm ? setConfirmPinDigits : setCreatePinDigits;

    const pushDigit = (num: string) => {
      setPinError('');
      const idx = digits.findIndex((x) => x === '');
      if (idx !== -1) {
        const next = [...digits];
        next[idx] = num;
        setDigits(next);
      }
    };

    const popDigit = () => {
      setPinError('');
      let idx = -1;
      for (let i = digits.length - 1; i >= 0; i--) {
        if (digits[i] !== '') {
          idx = i;
          break;
        }
      }
      if (idx !== -1) {
        const next = [...digits];
        next[idx] = '';
        setDigits(next);
      }
    };

    const handleNext = () => {
      const entered = digits.join('');
      if (entered === OWNER_PIN) {
        onOpenOwnerControl();
        return;
      }
      if (entered.length < 4) {
        setPinError('Enter at least 4 digits (or 6-digit PIN)');
        return;
      }
      if (!isConfirm) {
        setPinError('');
        onNavigate('confirmPin');
        return;
      }
      const created = createPinDigits.join('');
      if (entered !== created) {
        setPinError('PIN does not match. Please try again.');
        setConfirmPinDigits(['', '', '', '', '', '']);
        return;
      }
      setUserPin(entered);
      onToast('PIN updated successfully');
      onNavigate('home');
    };

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between select-none">
        <div>
          {renderBackHeader(
            isConfirm ? 'Confirm PIN' : 'Create PIN',
            isConfirm ? 'createPin' : 'verifyOtp'
          )}
          <div className="px-5">
            <h3 className="text-[18px] font-bold text-black mb-1">You are almost finished</h3>
            <p className="text-[12px] text-gray-600 leading-snug">
              You&apos;re just one step away! Set up your secure PIN to complete the setup and
              access your account.
            </p>
            <img
              src="/dashen-assets/DashenLogo2.png"
              alt="Dashen Logo"
              referrerPolicy="no-referrer"
              className="w-14 h-14 object-contain mx-auto my-4"
            />
            <h2 className="text-[20px] font-bold text-center text-black mb-1">
              {isConfirm ? 'Confirm PIN' : 'Create New Pin'}
            </h2>
            <p className="text-[13px] text-gray-500 text-center mb-4">
              {isConfirm
                ? "Re-enter your PIN to confirm and ensure it's correct."
                : 'Set up a secure PIN for your account access.'}
            </p>

            <div className="flex justify-center gap-2 mb-3">
              {digits.map((d, idx) => (
                <div
                  key={idx}
                  className={`w-11 h-12 rounded-lg flex items-center justify-center text-[20px] font-bold text-black ${
                    idx === digits.findIndex((x) => x === '')
                      ? 'border-2 border-[#003366]'
                      : 'border border-gray-300'
                  }`}
                >
                  {d ? '•' : ''}
                </div>
              ))}
            </div>

            {pinError ? (
              <p className="text-center text-xs text-red-600 font-medium mb-2">{pinError}</p>
            ) : (
              <div className="flex items-center justify-center gap-1.5 text-[12px] text-gray-500">
                <Lock className="w-4 h-4 text-[#003366]" />
                <span>A 4 to 6-digit PIN that is secure and easy to remember</span>
              </div>
            )}
          </div>
        </div>

        <div className="px-4 pb-5 space-y-2.5">
          {[
            ['1', '2', '3'],
            ['4', '5', '6'],
            ['7', '8', '9'],
          ].map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-3 gap-2.5">
              {row.map((num) => (
                <button
                  key={num}
                  type="button"
                  onClick={() => pushDigit(num)}
                  className="h-12 bg-[#eee] rounded-lg text-[20px] font-bold text-black active:bg-gray-300"
                >
                  {num}
                </button>
              ))}
            </div>
          ))}
          <div className="grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={popDigit}
              aria-label="Backspace"
              className="h-12 bg-[#eee] rounded-lg flex items-center justify-center text-black active:bg-gray-300"
            >
              <Delete className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => pushDigit('0')}
              className="h-12 bg-[#eee] rounded-lg text-[20px] font-bold text-black active:bg-gray-300"
            >
              0
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Submit PIN"
              className="h-12 bg-[#003366] rounded-lg flex items-center justify-center text-white active:opacity-90"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 7. Home Dashboard (4 complete tabs + Curved Bottom Navigation Bar)
  const matrixRows: Array<
    Array<{ label: string; img: string; onClick: () => void }>
  > = [
    [
      {
        label: isAm ? 'ወደ ዳሸን' : 'Send To Dashen',
        img: '/dashen-assets/SendToDashen.png',
        onClick: () => onStartTransferChannel('dashen'),
      },
      {
        label: isAm ? 'ሌላ ባንክ' : 'Send To Other',
        img: '/dashen-assets/OtherBank.png',
        onClick: () => onStartTransferChannel('other_banks'),
      },
      {
        label: isAm ? 'ወደ ዋሌት' : 'Send To Wallet',
        img: '/dashen-assets/Wallet.png',
        onClick: () => onStartTransferChannel('other_wallets'),
      },
      {
        label: isAm ? 'ቻት ባንኪንግ' : 'Chat Banking',
        img: '/dashen-assets/Chat.png',
        onClick: onOpenMessagesModal,
      },
    ],
    [
      {
        label: isAm ? 'ሞባይል ካርድ' : 'Mobile Top-up',
        img: '/dashen-assets/Topup.png',
        onClick: () => onNavigate('mobileTopup'),
      },
      {
        label: isAm ? 'ክፍያ' : 'Bill Payment',
        img: '/dashen-assets/Payment.png',
        onClick: () => onNavigate('billPayment'),
      },
      {
        label: isAm ? 'ነጋዴ ክፍያ' : 'Merchant Payment',
        img: '/dashen-assets/MerchantPay.png',
        onClick: () => onNavigate('merchantPayment'),
      },
      {
        label: isAm ? 'ገንዘብ ጠይቅ' : 'Request Money',
        img: '/dashen-assets/Money.png',
        onClick: onOpenRequestMoneyModal,
      },
    ],
  ];

  const startBalanceLongPress = () => {
    if (balanceLongPressTimerRef.current) clearTimeout(balanceLongPressTimerRef.current);
    balanceLongPressTimerRef.current = window.setTimeout(() => {
      balanceLongPressTimerRef.current = null;
      onOpenProfileModal();
    }, 750);
  };

  const clearBalanceLongPress = () => {
    if (balanceLongPressTimerRef.current) {
      clearTimeout(balanceLongPressTimerRef.current);
      balanceLongPressTimerRef.current = null;
    }
  };

  return (
    <div className="relative w-full h-full bg-[#F5F7FA] flex flex-col overflow-hidden select-none">
      {/* Top Bar */}
      <div className="flex items-center justify-between px-4 pt-7 pb-2.5 shrink-0 bg-[#F5F7FA]">
        <button
          type="button"
          onClick={() => setActiveTab('home')}
          className="flex items-center gap-2"
        >
          <img
            src="/dashen-assets/DashenLogo2.png"
            alt="Dashen"
            referrerPolicy="no-referrer"
            className="w-8 h-8 object-contain"
          />
        </button>
        <span className="text-[15px] font-bold text-[#003366]">Dashen Bank Super App</span>
        <div className="flex items-center gap-3 text-[#003366]">
          <button
            type="button"
            onClick={onRefreshSync}
            aria-label="Sync"
            className="p-1 rounded-full active:scale-90 transition"
          >
            <RefreshCw className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={onOpenMessagesModal}
            aria-label="Notifications"
            className="relative p-1 rounded-full active:scale-90 transition"
          >
            <Bell className="w-5 h-5" />
            <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500" />
          </button>
        </div>
      </div>

      {/* Tab Body */}
      {activeTab === 'home' && (
        <div className="flex-1 overflow-y-auto pb-28 px-3.5 space-y-3.5">
          {/* Balance Card (800ms long-press opens Profile/Balance/Budget editor) */}
          <div
            onMouseDown={startBalanceLongPress}
            onMouseUp={clearBalanceLongPress}
            onMouseLeave={clearBalanceLongPress}
            onTouchStart={startBalanceLongPress}
            onTouchEnd={clearBalanceLongPress}
            onTouchCancel={clearBalanceLongPress}
            className="relative rounded-[18px] p-4 text-white overflow-hidden shadow-md"
            style={{
              backgroundImage: 'url(/dashen-assets/BalanceCard.png)',
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundColor: '#012169',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[14px] font-normal text-white/95">
                {isAm ? 'ቀሪ ሂሳብ' : 'My Balance'}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsBalanceRevealed(!isBalanceRevealed);
                }}
                className="flex items-center gap-1.5 text-[13px] text-white"
              >
                <span>{isBalanceRevealed ? 'Hide' : 'Show'}</span>
                {isBalanceRevealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <div className="text-center text-[17px] font-bold mt-1.5">{userName}</div>
            <div className="text-center text-[26px] font-bold my-1.5 tracking-tight">
              {isBalanceRevealed ? `${formatDashenAmount(balance)} ETB` : '****************'}
            </div>

            <div className="grid grid-cols-2 gap-2.5 mt-3">
              <button
                type="button"
                onClick={() => {
                  if (!isBalanceRevealed) return;
                  try {
                    void navigator.clipboard.writeText(userAccount);
                    onToast('Account number copied');
                  } catch {}
                }}
                className="bg-white/10 rounded-[10px] p-2.5 flex items-center gap-2 text-left"
              >
                <Landmark className="w-4 h-4 text-white shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-white/90 leading-tight">Account Number</div>
                  <div className="text-[13px] font-bold truncate">
                    {isBalanceRevealed ? userAccount : '*********'}
                  </div>
                </div>
              </button>
              <button
                type="button"
                onClick={onOpenProfileModal}
                className="bg-white/10 rounded-[10px] p-2.5 flex items-center gap-2 text-left"
              >
                <Wallet className="w-4 h-4 text-white shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] text-white/90 leading-tight">Budget</div>
                  <div className="text-[13px] font-bold truncate">
                    {isBalanceRevealed ? `${formatDashenAmount(budgetBalance)} ETB` : '******'}
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Pagination dots */}
          <div className="flex justify-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#003366]" />
          </div>

          {/* 4x2 Quick Action Matrix */}
          <div className="space-y-3 py-1">
            {matrixRows.map((row, rIdx) => (
              <div key={rIdx} className="grid grid-cols-4 gap-1.5">
                {row.map((cell) => (
                  <button
                    key={cell.label}
                    type="button"
                    onClick={cell.onClick}
                    className="flex flex-col items-center text-center group"
                  >
                    <img
                      src={cell.img}
                      alt={cell.label}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 object-contain group-active:scale-95 transition"
                    />
                    <span className="text-[11px] text-[#003366] leading-tight mt-1 font-medium">
                      {cell.label}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>

          {/* Promo Banner Carousel */}
          <div>
            <div className="rounded-[14px] overflow-hidden shadow-sm bg-white h-28">
              <img
                src={activeAd === 0 ? '/dashen-assets/OrderNow.png' : '/dashen-assets/Budget.png'}
                alt="Dashen Promo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover cursor-pointer"
                onClick={() => setActiveAd(activeAd === 0 ? 1 : 0)}
              />
            </div>
            <div className="flex justify-center gap-1.5 mt-2">
              {[0, 1].map((idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveAd(idx)}
                  aria-label={`Slide ${idx + 1}`}
                  className={`w-2 h-2 rounded-full ${
                    activeAd === idx ? 'bg-[#003366]' : 'bg-gray-400'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* My Cards & Smart Pay */}
          <button
            type="button"
            onClick={onOpenCardsModal}
            className="w-full bg-white rounded-[12px] p-4 shadow-sm flex items-center justify-between text-left active:bg-slate-50"
          >
            <div className="flex items-center gap-3">
              <img
                src="/dashen-assets/WalletIcon.png"
                alt="My Cards"
                referrerPolicy="no-referrer"
                className="w-10 h-10 object-contain"
              />
              <div>
                <div className="text-[14px] font-bold text-[#003366]">My Cards</div>
                <div className="text-[11px] text-gray-500">
                  FCY Request, Get Cards & Card Management
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#003366] shrink-0" />
          </button>

          <button
            type="button"
            onClick={onOpenBeneficiariesModal}
            className="w-full bg-white rounded-[12px] p-4 shadow-sm flex items-center justify-between text-left active:bg-slate-50"
          >
            <div className="flex items-center gap-3">
              <img
                src="/dashen-assets/handCoin.png"
                alt="Smart Pay"
                referrerPolicy="no-referrer"
                className="w-10 h-10 object-contain"
              />
              <div>
                <div className="text-[14px] font-bold text-[#003366]">Smart Pay</div>
                <div className="text-[11px] text-gray-500">
                  Add Beneficiary, Schedule Payments
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#003366] shrink-0" />
          </button>
        </div>
      )}

      {/* MiniApps Tab */}
      {activeTab === 'miniApps' && (
        <div className="flex-1 overflow-y-auto pb-28 px-4 space-y-4">
          <div className="bg-gradient-to-r from-[#012169] to-[#003366] text-white rounded-2xl p-4 shadow-md">
            <div className="text-xs text-blue-200 font-semibold uppercase tracking-wider">
              Dashen Ecosystem
            </div>
            <div className="text-lg font-bold mt-0.5">SuperApp MiniApps & Tools</div>
            <div className="text-xs text-white/80 mt-1">
              Quick utilities, messaging, QR tools, and receipt verification.
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            {[
              {
                label: 'Messages',
                sub: 'SMS & Alerts',
                icon: <MessageSquare className="w-6 h-6 text-[#003366]" />,
                onClick: onOpenMessagesModal,
              },
              {
                label: 'App Store',
                sub: 'APKs & Updates',
                icon: <Download className="w-6 h-6 text-[#003366]" />,
                onClick: onOpenSupportStoreModal,
              },
              {
                label: 'Send Phone',
                sub: 'Phone Transfer',
                icon: <Phone className="w-6 h-6 text-[#003366]" />,
                onClick: () => onStartTransferChannel('phone_number'),
              },
              {
                label: 'Verify Receipt',
                sub: 'Official Check',
                icon: <FileCheck2 className="w-6 h-6 text-[#003366]" />,
                onClick: () => {
                  if (transactions[0]) {
                    onViewTransactionReceipt(transactions[0]);
                  } else {
                    onToast('No recent receipt yet');
                  }
                },
              },
              {
                label: 'Beneficiaries',
                sub: 'Saved Accounts',
                icon: <Users className="w-6 h-6 text-[#003366]" />,
                onClick: onOpenBeneficiariesModal,
              },
              {
                label: 'Request QR',
                sub: 'Receive Pay',
                icon: <QrCode className="w-6 h-6 text-[#003366]" />,
                onClick: onOpenRequestMoneyModal,
              },
              {
                label: 'USSD Rules',
                sub: 'Dialer Config',
                icon: <Settings className="w-6 h-6 text-[#003366]" />,
                onClick: onOpenUssdModal,
              },
              {
                label: 'Calculator',
                sub: 'Quick Math',
                icon: <Calculator className="w-6 h-6 text-[#003366]" />,
                onClick: onOpenCalculator,
              },
              {
                label: 'My Cards',
                sub: 'Virtual & Debit',
                icon: <Wallet className="w-6 h-6 text-[#003366]" />,
                onClick: onOpenCardsModal,
              },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-100 flex flex-col items-center text-center active:scale-95 transition"
              >
                <div className="w-11 h-11 rounded-xl bg-slate-100 flex items-center justify-center mb-2">
                  {item.icon}
                </div>
                <div className="text-xs font-bold text-[#003366]">{item.label}</div>
                <div className="text-[10px] text-slate-400 mt-0.5">{item.sub}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Transactions Tab */}
      {activeTab === 'transactions' && (
        <div className="flex-1 overflow-y-auto pb-28 px-4 space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="bg-white rounded-xl p-3 shadow-sm border border-slate-100">
              <div className="text-[11px] text-slate-500">Total Sent (Debit)</div>
              <div className="text-sm font-bold text-red-600 mt-0.5">
                -{formatDashenAmount(txTotals.debits)} ETB
              </div>
            </div>
            <div className="bg-white rounded-xl p-3 shadow-sm border border-slate-100">
              <div className="text-[11px] text-slate-500">Total Received (Credit)</div>
              <div className="text-sm font-bold text-emerald-600 mt-0.5">
                +{formatDashenAmount(txTotals.credits)} ETB
              </div>
            </div>
          </div>

          <div className="flex items-center bg-white rounded-xl px-3 h-10 shadow-sm border border-slate-100">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={txSearch}
              onChange={(e) => setTxSearch(e.target.value)}
              placeholder="Search name, ref, account..."
              className="flex-1 ml-2 text-xs text-black outline-none bg-transparent"
            />
          </div>

          <div className="flex gap-2">
            {(['all', 'debit', 'credit'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setTxFilter(tab)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold capitalize ${
                  txFilter === tab
                    ? 'bg-[#003366] text-white'
                    : 'bg-white text-slate-600 border border-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 text-center text-xs text-slate-400 border border-slate-100">
              No transactions found.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTransactions.map((tx) => {
                const isCredit = tx.type === 'credit';
                const numAmt = parseFloat(String(tx.amount).replace(/,/g, '')) || 0;
                return (
                  <div
                    key={tx.id}
                    onClick={() => onViewTransactionReceipt(tx)}
                    onMouseDown={() => {
                      if (txLongPressTimerRef.current) clearTimeout(txLongPressTimerRef.current);
                      txLongPressTimerRef.current = window.setTimeout(() => {
                        setPendingDeleteTx(tx);
                      }, 700);
                    }}
                    onMouseUp={() => {
                      if (txLongPressTimerRef.current) clearTimeout(txLongPressTimerRef.current);
                    }}
                    onTouchStart={() => {
                      if (txLongPressTimerRef.current) clearTimeout(txLongPressTimerRef.current);
                      txLongPressTimerRef.current = window.setTimeout(() => {
                        setPendingDeleteTx(tx);
                      }, 700);
                    }}
                    onTouchEnd={() => {
                      if (txLongPressTimerRef.current) clearTimeout(txLongPressTimerRef.current);
                    }}
                    className="bg-white rounded-xl p-3.5 shadow-sm border border-slate-100 flex items-center justify-between gap-2.5 cursor-pointer active:bg-slate-50"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          isCredit ? 'bg-emerald-50 text-emerald-600' : 'bg-blue-50 text-[#003366]'
                        }`}
                      >
                        {isCredit ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {tx.receiverName || tx.title}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {tx.bank || tx.title} • {tx.date}
                        </div>
                        {tx.ref && (
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            {tx.ref}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-bold ${
                          isCredit ? 'text-emerald-600' : 'text-red-600'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {formatDashenAmount(numAmt)} ETB
                      </div>
                      <div className="text-[10px] text-[#003366] font-semibold mt-0.5">
                        Receipt →
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {pendingDeleteTx && (
            <div className="fixed inset-0 z-[1300] bg-black/50 flex items-center justify-center p-5">
              <div className="w-full max-w-xs bg-white rounded-2xl p-5 shadow-xl space-y-3">
                <div className="flex items-center gap-2 text-red-600 font-bold text-sm">
                  <Trash2 className="w-4 h-4" />
                  <span>Delete Transaction?</span>
                </div>
                <p className="text-xs text-slate-600">
                  Remove {pendingDeleteTx.receiverName || pendingDeleteTx.title} (
                  {formatDashenAmount(Number(pendingDeleteTx.amount) || 0)} ETB) from history?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingDeleteTx(null)}
                    className="flex-1 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteTransaction(pendingDeleteTx.id);
                      setPendingDeleteTx(null);
                    }}
                    className="flex-1 py-2 rounded-xl bg-red-600 text-white text-xs font-bold"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Profile Tab */}
      {activeTab === 'profile' && (
        <div className="flex-1 overflow-y-auto pb-28 px-4 space-y-3">
          <div className="bg-gradient-to-r from-[#012169] to-[#003366] text-white rounded-2xl p-4 shadow-md flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              <UserCircle className="w-8 h-8 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-base font-bold truncate">{userName}</div>
              <div className="text-xs text-blue-100">+251{phoneNumber}</div>
              <div className="text-[11px] font-mono text-blue-200 mt-0.5">
                Acc: {userAccount}
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-3.5 shadow-sm border border-slate-100 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">Device ID</span>
              <button
                type="button"
                onClick={() => {
                  try {
                    void navigator.clipboard.writeText(deviceId);
                    onToast('Device ID copied');
                  } catch {}
                }}
                className="flex items-center gap-1 font-mono font-semibold text-[#003366]"
              >
                <span>{deviceId.slice(0, 14)}…</span>
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
            {supportNumber && (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Support Number</span>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      void navigator.clipboard.writeText(supportNumber);
                      onToast('Support number copied');
                    } catch {}
                  }}
                  className="flex items-center gap-1 font-mono font-semibold text-[#003366]"
                >
                  <span>{supportNumber}</span>
                  <Copy className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 divide-y divide-slate-100">
            {[
              {
                label: 'Edit Profile, Balance & Budget',
                icon: <Settings className="w-4 h-4 text-[#003366]" />,
                onClick: onOpenProfileModal,
              },
              {
                label: 'Saved Beneficiaries',
                icon: <Users className="w-4 h-4 text-[#003366]" />,
                onClick: onOpenBeneficiariesModal,
              },
              {
                label: 'USSD Routing Settings',
                icon: <Smartphone className="w-4 h-4 text-[#003366]" />,
                onClick: onOpenUssdModal,
              },
              {
                label: `Language: ${appLang === 'en' ? 'English' : 'አማርኛ'}`,
                icon: <Globe className="w-4 h-4 text-[#003366]" />,
                onClick: () => setAppLang(appLang === 'en' ? 'am' : 'en'),
              },
              {
                label: 'Messages Inbox',
                icon: <MessageSquare className="w-4 h-4 text-[#003366]" />,
                onClick: onOpenMessagesModal,
              },
              {
                label: 'App Store & Updates',
                icon: <Download className="w-4 h-4 text-[#003366]" />,
                onClick: onOpenSupportStoreModal,
              },
              {
                label: 'Lock / Sign Out',
                icon: <LogOut className="w-4 h-4 text-red-600" />,
                onClick: () => onNavigate('welcome'),
                danger: true,
              },
            ].map((row) => (
              <button
                key={row.label}
                type="button"
                onClick={row.onClick}
                className="w-full px-4 py-3.5 flex items-center justify-between text-left active:bg-slate-50"
              >
                <div className="flex items-center gap-3">
                  {row.icon}
                  <span
                    className={`text-xs font-semibold ${
                      row.danger ? 'text-red-600' : 'text-slate-800'
                    }`}
                  >
                    {row.label}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Curved Bottom Navigation Bar matching Subtract.png + Scan QR.png */}
      <div className="absolute bottom-0 left-0 right-0 h-[78px] pointer-events-auto z-20">
        <img
          src="/dashen-assets/Subtract.png"
          alt="Navigation curve"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-fill drop-shadow-[0_-2px_8px_rgba(0,0,0,0.08)]"
        />
        <button
          type="button"
          onClick={() => onNavigate('qrScanner')}
          aria-label="Scan QR"
          className="absolute left-1/2 -translate-x-1/2 -top-6 w-14 h-14 rounded-full bg-[#131C66] flex items-center justify-center shadow-lg border-4 border-[#F5F7FA] active:scale-95 transition"
        >
          <img
            src="/dashen-assets/Scan%20QR.png"
            alt="QR"
            referrerPolicy="no-referrer"
            className="w-6 h-6 object-contain brightness-0 invert"
          />
        </button>

        <div className="relative z-10 grid grid-cols-5 items-end h-full pb-2.5 px-2">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center ${
              activeTab === 'home' ? 'text-[#131C66]' : 'text-gray-400'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5">Home</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('miniApps')}
            className={`flex flex-col items-center ${
              activeTab === 'miniApps' ? 'text-[#131C66]' : 'text-gray-400'
            }`}
          >
            <LayoutGrid className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5">MiniApps</span>
          </button>
          <div />
          <button
            type="button"
            onClick={() => setActiveTab('transactions')}
            className={`flex flex-col items-center ${
              activeTab === 'transactions' ? 'text-[#131C66]' : 'text-gray-400'
            }`}
          >
            <Receipt className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5">Transactions</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`flex flex-col items-center ${
              activeTab === 'profile' ? 'text-[#131C66]' : 'text-gray-400'
            }`}
          >
            <UserCircle className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5">Profile</span>
          </button>
        </div>
      </div>
    </div>
  );
}
