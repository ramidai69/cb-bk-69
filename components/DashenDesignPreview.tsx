'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  ChevronDown,
  ChevronRight,
  Copy,
  Delete,
  Eye,
  EyeOff,
  Flashlight,
  Globe,
  Grid,
  Home,
  Images,
  Landmark,
  LayoutGrid,
  Lock,
  Menu,
  MessageSquare,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  Share2,
  Smartphone,
  UserCircle,
  Wallet,
  X,
  Check,
} from 'lucide-react';

type ScreenId =
  | 'onboarding'
  | 'welcome'
  | 'signup'
  | 'verifyOtp'
  | 'createPin'
  | 'confirmPin'
  | 'home'
  | 'selectBank'
  | 'enterAccount'
  | 'enterAmount'
  | 'confirmTransfer'
  | 'qrScanner'
  | 'qrPayment'
  | 'merchantPayment'
  | 'pinConfirmation'
  | 'successReceipt';

interface ScreenMeta {
  id: ScreenId;
  label: string;
  group: 'Auth & Setup' | 'Main App' | 'Bank Transfer' | 'QR & Merchant';
}

const SCREENS: ScreenMeta[] = [
  { id: 'onboarding', label: '01. Splash Screen', group: 'Auth & Setup' },
  { id: 'welcome', label: '02. Welcome / Landing', group: 'Auth & Setup' },
  { id: 'signup', label: '03. Register Account', group: 'Auth & Setup' },
  { id: 'verifyOtp', label: '04. Verify Phone OTP', group: 'Auth & Setup' },
  { id: 'createPin', label: '05. Create PIN', group: 'Auth & Setup' },
  { id: 'confirmPin', label: '06. Confirm PIN', group: 'Auth & Setup' },
  { id: 'home', label: '07. Home Dashboard', group: 'Main App' },
  { id: 'selectBank', label: '08. Select Bank', group: 'Bank Transfer' },
  { id: 'enterAccount', label: '09. Enter Account', group: 'Bank Transfer' },
  { id: 'enterAmount', label: '10. Enter Amount & Budget', group: 'Bank Transfer' },
  { id: 'confirmTransfer', label: '11. Confirm + PIN Modal', group: 'Bank Transfer' },
  { id: 'qrScanner', label: '12. QR Scanner', group: 'QR & Merchant' },
  { id: 'qrPayment', label: '13. QR Payment + Tip', group: 'QR & Merchant' },
  { id: 'merchantPayment', label: '14. Merchant Payment', group: 'QR & Merchant' },
  { id: 'pinConfirmation', label: '15. 4-Digit PIN Confirm', group: 'QR & Merchant' },
  { id: 'successReceipt', label: '16. Transfer Success', group: 'Bank Transfer' },
];

const BANKS = [
  { id: '1', name: 'Amhara Bank', img: '/dashen-assets/AmharaB.png' },
  { id: '2', name: 'Zemen Bank', img: '/dashen-assets/ZemenB.png' },
  { id: '3', name: 'Commercial Bank of Ethiopia', img: '/dashen-assets/CommercialB.png' },
  { id: '4', name: 'Dashen Bank', img: '/dashen-assets/DashenB.png' },
  { id: '5', name: 'Bank of Abyssinia', img: '/dashen-assets/AbyssiniaB.png' },
  { id: '6', name: 'Awash International Bank', img: '/dashen-assets/AwashB.png' },
  { id: '7', name: 'Commercial Bank of Ethiopia', img: '/dashen-assets/CommercialB.png' },
  { id: '8', name: 'Amhara Bank', img: '/dashen-assets/AmharaB.png' },
  { id: '9', name: 'Zemen Bank', img: '/dashen-assets/ZemenB.png' },
];

const BENEFICIARIES = [
  { id: '1', number: '4567873648236', name: 'Abebe Kebede Lemma' },
  { id: '2', number: '1234873648236', name: 'Samuel Tadesse' },
  { id: '3', number: '567873648236', name: 'Meles Zenawi' },
  { id: '4', number: '7234873648236', name: 'Aster Abebe' },
  { id: '5', number: '8234873648236', name: 'Daniel Gebremedhin' },
];

const BUDGETS = [
  { id: 1, name: 'House', amount: '10,000 ETB', img: '/dashen-assets/House.png' },
  { id: 2, name: 'Loan', amount: '5,000 ETB', img: '/dashen-assets/Loan.png' },
  { id: 3, name: 'Groceries', amount: '2,000 ETB', img: '/dashen-assets/Grocerry.png' },
  { id: 4, name: 'Food', amount: '6,000 ETB', img: '/dashen-assets/Food.png' },
  { id: 5, name: 'Transport', amount: '1,500 ETB', img: '/dashen-assets/Transport.png' },
  { id: 6, name: 'Other', amount: '1,000 ETB', img: '/dashen-assets/Transport%20(1).png' },
];

const MATRIX_ROWS = [
  [
    { label: 'Send To Dashen', img: '/dashen-assets/SendToDashen.png', target: 'enterAccount' as ScreenId },
    { label: 'Send To Other', img: '/dashen-assets/OtherBank.png', target: 'selectBank' as ScreenId },
    { label: 'Send To Wallet', img: '/dashen-assets/Wallet.png', target: 'enterAccount' as ScreenId },
    { label: 'Chat Banking', img: '/dashen-assets/Chat.png', target: 'home' as ScreenId },
  ],
  [
    { label: 'Mobile Top-up', img: '/dashen-assets/Topup.png', target: 'enterAmount' as ScreenId },
    { label: 'Bill Payment', img: '/dashen-assets/Payment.png', target: 'merchantPayment' as ScreenId },
    { label: 'Merchant Payment', img: '/dashen-assets/MerchantPay.png', target: 'qrScanner' as ScreenId },
    { label: 'Request Money', img: '/dashen-assets/Money.png', target: 'qrPayment' as ScreenId },
  ],
];

interface InteractiveState {
  showBalance: boolean;
  setShowBalance: (v: boolean) => void;
  activeAd: number;
  setActiveAd: (v: number) => void;
  activeTab: 'home' | 'miniApps' | 'transactions' | 'profile';
  setActiveTab: (v: 'home' | 'miniApps' | 'transactions' | 'profile') => void;
  selectedBank: { id: string; name: string; img: string };
  setSelectedBank: (b: { id: string; name: string; img: string }) => void;
  bankSearch: string;
  setBankSearch: (v: string) => void;
  recipientAcc: string;
  setRecipientAcc: (v: string) => void;
  recipientName: string;
  setRecipientName: (v: string) => void;
  accountChecked: boolean;
  setAccountChecked: (v: boolean) => void;
  checkingAccount: boolean;
  setCheckingAccount: (v: boolean) => void;
  amount: string;
  setAmount: (v: string) => void;
  selectedBudget: string;
  setSelectedBudget: (v: string) => void;
  showAccountModal: boolean;
  setShowAccountModal: (v: boolean) => void;
  showBudgetModal: boolean;
  setShowBudgetModal: (v: boolean) => void;
  showTipModal: boolean;
  setShowTipModal: (v: boolean) => void;
  showPinModal: boolean;
  setShowPinModal: (v: boolean) => void;
  selectedSourceAcc: string;
  setSelectedSourceAcc: (v: string) => void;
  customTip: string;
  setCustomTip: (v: string) => void;
  pinModalDigits: string;
  setPinModalDigits: (v: string) => void;
  pin4Digits: string[];
  setPin4Digits: (v: string[]) => void;
  createPinDigits: string[];
  setCreatePinDigits: (v: string[]) => void;
  confirmPinDigits: string[];
  setConfirmPinDigits: (v: string[]) => void;
  otpDigits: string[];
  setOtpDigits: (v: string[]) => void;
  signUpName: string;
  setSignUpName: (v: string) => void;
  signUpPhone: string;
  setSignUpPhone: (v: string) => void;
  signUpAgree: boolean;
  setSignUpAgree: (v: boolean) => void;
  showPinText: boolean;
  setShowPinText: (v: boolean) => void;
}

function DashenPhoneScreen({
  screen,
  onNavigate,
  state,
  compact = false,
}: {
  screen: ScreenId;
  onNavigate: (next: ScreenId) => void;
  state: InteractiveState;
  compact?: boolean;
}) {
  const formatAmountComma = (val: string) => {
    const clean = val.replace(/[^0-9.]/g, '');
    if (!clean) return '';
    const parts = clean.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.slice(0, 2).join('.');
  };

  const formattedNum = useMemo(() => {
    const num = parseFloat((state.amount || '1500').replace(/,/g, '')) || 1500;
    return num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }, [state.amount]);

  const filteredBanks = useMemo(
    () =>
      BANKS.filter((b) => b.name.toLowerCase().includes(state.bankSearch.toLowerCase())),
    [state.bankSearch]
  );

  const sourceAccounts = ['3742873648236', '1234873648236', '567873648236'];

  // Reusable Back Header matching BackButton.tsx
  const renderBackHeader = (title: string, backTo: ScreenId) => (
    <div className="flex items-center px-5 pt-5 pb-3 bg-white shrink-0">
      <button
        type="button"
        onClick={() => onNavigate(backTo)}
        className="p-1.5 -ml-1.5 rounded-full hover:bg-slate-100 active:scale-95 transition"
      >
        <ArrowLeft className="w-5 h-5 text-black" />
      </button>
      <span className="ml-2.5 text-[17px] font-normal text-black truncate">{title}</span>
    </div>
  );

  // 1. Onboarding / Splash
  if (screen === 'onboarding') {
    return (
      <div
        className="relative w-full h-full bg-[#003366] flex items-center justify-center overflow-hidden cursor-pointer"
        onClick={() => onNavigate('welcome')}
      >
        <img
          src="/dashen-assets/DashinSplash.jpg"
          alt="Dashen Splash"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
        {!compact && (
          <button
            type="button"
            onClick={() => onNavigate('welcome')}
            className="absolute bottom-8 px-6 py-2.5 rounded-full bg-white/90 text-[#003366] text-xs font-bold shadow-lg"
          >
            Tap to Enter App →
          </button>
        )}
      </div>
    );
  }

  // 2. Welcome / Landing
  if (screen === 'welcome') {
    return (
      <div className="w-full h-full bg-[#F5F7FA] flex flex-col justify-between">
        <div className="flex items-center justify-between px-4 pt-8 pb-2">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="p-1.5 text-[#003366]"
          >
            <Menu className="w-6 h-6" />
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="flex items-center gap-1.5 rounded-full border border-[#003366] px-2.5 py-1 text-[12px] font-semibold text-[#003366]"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Feedbacks</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="flex items-center gap-1.5 rounded-full border border-[#003366] px-2.5 py-1 text-[12px] font-semibold text-[#003366]"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>English</span>
            </button>
          </div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center px-5 text-center">
          <img
            src="/dashen-assets/DashenLogo2.png"
            alt="Dashen Logo"
            referrerPolicy="no-referrer"
            className="w-28 h-28 object-contain mb-5"
          />
          <h2 className="text-[20px] font-bold text-[#0D1B2A]">Welcome to Dashen Super App</h2>
          <p className="text-[14px] text-[#757575] mt-4 leading-relaxed">
            Experience advanced banking and lifestyle services—all in one Super App. Sign up or log
            in to access secure, smart, and seamless features designed for every part of your life.
          </p>
        </div>

        <div className="px-5 pb-6 space-y-3">
          <button
            type="button"
            onClick={() => onNavigate('signup')}
            className="w-full py-3.5 rounded-full bg-[#003366] text-white text-[15px] font-bold active:opacity-90"
          >
            Register
          </button>
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="w-full py-3.5 rounded-full bg-white text-[#003366] border border-[#003366] text-[15px] font-semibold active:bg-slate-50"
          >
            Login
          </button>
        </div>
      </div>
    );
  }

  // 3. SignUpScreen
  if (screen === 'signup') {
    return (
      <div className="w-full h-full bg-white flex flex-col justify-between overflow-y-auto">
        <div>
          {renderBackHeader('Create Super App Account', 'welcome')}
          <div className="px-5 pb-4">
            <img
              src="/dashen-assets/DashenLogo2.png"
              alt="Dashen Logo"
              referrerPolicy="no-referrer"
              className="w-14 h-14 object-contain mx-auto mb-4"
            />
            <h2 className="text-[20px] font-bold text-black mb-1.5">Register</h2>
            <p className="text-[13px] text-gray-500 mb-5">
              Create Dashen Bank Super App account and be part of the digital banking system
            </p>

            <label className="block text-[13px] font-medium text-black mb-1">Full Name</label>
            <input
              type="text"
              value={state.signUpName}
              onChange={(e) => state.setSignUpName(e.target.value)}
              placeholder="Abebe Kebede"
              className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-[14px] mb-4 outline-none focus:border-[#003366]"
            />

            <label className="block text-[13px] font-medium text-black mb-1">Phone Number</label>
            <div className="flex items-center border border-gray-300 rounded-xl px-3 mb-4">
              <span className="text-base mr-2">🇪🇹</span>
              <span className="text-[14px] text-gray-700 mr-1.5">+251</span>
              <input
                type="tel"
                value={state.signUpPhone}
                onChange={(e) => state.setSignUpPhone(e.target.value)}
                placeholder="911223344"
                className="flex-1 py-2.5 text-[14px] outline-none"
              />
            </div>

            <label className="block text-[13px] font-medium text-black mb-1">
              Referral Code (Optional)
            </label>
            <input
              type="text"
              placeholder="Enter referral code"
              className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-[14px] mb-4 outline-none focus:border-[#003366]"
            />

            <label className="flex items-center gap-2.5 text-[13px] text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={state.signUpAgree}
                onChange={(e) => state.setSignUpAgree(e.target.checked)}
                className="w-4 h-4 accent-[#003366]"
              />
              <span>
                I have agreed to the{' '}
                <span className="text-[#003366] font-bold underline">Terms and Conditions</span>
              </span>
            </label>
          </div>
        </div>

        <div className="p-5 bg-white">
          <button
            type="button"
            onClick={() => onNavigate('verifyOtp')}
            className="w-full py-3.5 rounded-full bg-[#003366] text-white text-[15px] font-bold"
          >
            Continue
          </button>
        </div>
      </div>
    );
  }

  // 4. VerifyOtp
  if (screen === 'verifyOtp') {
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
                +251{state.signUpPhone || '911223344'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('signup')}
                className="text-[14px] text-[#003366] font-semibold"
              >
                Change
              </button>
            </div>
            <div className="text-[15px] font-bold text-black mb-5">01:45</div>

            <div className="flex justify-center gap-2 mb-5">
              {state.otpDigits.map((d, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    const next = [...state.otpDigits];
                    next[idx] = d ? '' : String((idx + 4) % 10);
                    state.setOtpDigits(next);
                  }}
                  className="w-11 h-13 border border-gray-300 rounded-lg flex items-center justify-center text-[20px] font-bold text-black"
                >
                  {d ? '*' : ''}
                </button>
              ))}
            </div>

            <button type="button" className="text-[15px] font-medium text-[#003366]">
              Resend SMS Code
            </button>
          </div>
        </div>

        <div className="p-5">
          <button
            type="button"
            onClick={() => onNavigate('createPin')}
            className="w-full py-3.5 rounded-full bg-[#003366] text-white text-[16px] font-bold"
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
    const digits = isConfirm ? state.confirmPinDigits : state.createPinDigits;
    const setDigits = isConfirm ? state.setConfirmPinDigits : state.setCreatePinDigits;

    const pushDigit = (num: string) => {
      const idx = digits.findIndex((x) => x === '');
      if (idx !== -1) {
        const next = [...digits];
        next[idx] = num;
        setDigits(next);
      }
    };
    const popDigit = () => {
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

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between">
        <div>
          {renderBackHeader(isConfirm ? 'Confirm PIN' : 'Create PIN', isConfirm ? 'createPin' : 'verifyOtp')}
          <div className="px-5">
            <h3 className="text-[18px] font-bold text-black mb-1">You are almost finished</h3>
            <p className="text-[12px] text-gray-600 leading-snug">
              You&apos;re just one step away! Set up your secure PIN to complete the setup and access
              your account.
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
                  className={`w-11 h-12 rounded-lg flex items-center justify-center text-[20px] font-bold ${
                    idx === digits.findIndex((x) => x === '')
                      ? 'border-2 border-[#003366]'
                      : 'border border-gray-300'
                  }`}
                >
                  {d ? '*' : ''}
                </div>
              ))}
            </div>

            <div className="flex items-center justify-center gap-1.5 text-[12px] text-gray-500">
              <Lock className="w-4 h-4 text-[#003366]" />
              <span>A 6-digit PIN that is secure and easy to remember</span>
            </div>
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
              onClick={() => onNavigate(isConfirm ? 'home' : 'confirmPin')}
              className="h-12 bg-[#003366] rounded-lg flex items-center justify-center text-white active:opacity-90"
            >
              <ArrowRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 7. Home Dashboard (plus Tabs)
  if (screen === 'home') {
    return (
      <div className="relative w-full h-full bg-[#F5F7FA] flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="flex items-center justify-between px-4 pt-8 pb-2.5 shrink-0">
          <img
            src="/dashen-assets/DashenLogo2.png"
            alt="Dashen"
            referrerPolicy="no-referrer"
            className="w-8 h-8 object-contain"
          />
          <span className="text-[15px] font-bold text-[#003366]">Dashen Bank Super App</span>
          <div className="flex items-center gap-3 text-[#003366]">
            <button type="button" onClick={() => state.setShowBalance(!state.showBalance)}>
              <RefreshCw className="w-5 h-5" />
            </button>
            <button type="button">
              <Bell className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Body */}
        {state.activeTab === 'home' ? (
          <div className="flex-1 overflow-y-auto pb-28 px-3.5 space-y-3.5">
            {/* Balance Card */}
            <div
              className="relative rounded-[18px] p-4 text-white overflow-hidden shadow-md"
              style={{
                backgroundImage: 'url(/dashen-assets/BalanceCard.png)',
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                backgroundColor: '#012169',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-normal text-white/95">My Balance</span>
                <button
                  type="button"
                  onClick={() => state.setShowBalance(!state.showBalance)}
                  className="flex items-center gap-1.5 text-[13px] text-white"
                >
                  <span>{state.showBalance ? 'Hide' : 'Show'}</span>
                  {state.showBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="text-center text-[17px] font-bold mt-2">Solomon</div>
              <div className="text-center text-[26px] font-bold my-1.5 tracking-tight">
                {state.showBalance ? '30,000.00 ETB' : '****************'}
              </div>
              <div className="grid grid-cols-2 gap-2.5 mt-3">
                <div className="bg-white/10 rounded-[10px] p-2.5 flex items-center gap-2">
                  <Landmark className="w-4 h-4 text-white shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-white/90 leading-tight">Account Number</div>
                    <div className="text-[13px] font-bold truncate">
                      {state.showBalance ? '1234567890' : '*********'}
                    </div>
                  </div>
                </div>
                <div className="bg-white/10 rounded-[10px] p-2.5 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-white shrink-0" />
                  <div className="min-w-0">
                    <div className="text-[11px] text-white/90 leading-tight">Budget</div>
                    <div className="text-[13px] font-bold truncate">
                      {state.showBalance ? '5,000.00 ETB' : '******'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Pagination dots */}
            <div className="flex justify-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#003366]" />
            </div>

            {/* 4x2 Quick Action Matrix */}
            <div className="space-y-3 py-1">
              {MATRIX_ROWS.map((row, rIdx) => (
                <div key={rIdx} className="grid grid-cols-4 gap-1.5">
                  {row.map((cell) => (
                    <button
                      key={cell.label}
                      type="button"
                      onClick={() => onNavigate(cell.target)}
                      className="flex flex-col items-center text-center group"
                    >
                      <img
                        src={cell.img}
                        alt={cell.label}
                        referrerPolicy="no-referrer"
                        className="w-11 h-11 object-contain group-active:scale-95 transition"
                      />
                      <span className="text-[11px] text-[#003366] leading-tight mt-1">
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
                  src={
                    state.activeAd === 0
                      ? '/dashen-assets/OrderNow.png'
                      : '/dashen-assets/Budget.png'
                  }
                  alt="Dashen Promo"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover cursor-pointer"
                  onClick={() => state.setActiveAd(state.activeAd === 0 ? 1 : 0)}
                />
              </div>
              <div className="flex justify-center gap-1.5 mt-2">
                {[0, 1].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => state.setActiveAd(idx)}
                    className={`w-2 h-2 rounded-full ${
                      state.activeAd === idx ? 'bg-[#003366]' : 'bg-gray-400'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* My Cards & Smart Pay */}
            <button
              type="button"
              onClick={() => onNavigate('selectBank')}
              className="w-full bg-white rounded-[12px] p-4 shadow-sm flex items-center justify-between text-left"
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
              onClick={() => onNavigate('enterAmount')}
              className="w-full bg-white rounded-[12px] p-4 shadow-sm flex items-center justify-between text-left"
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
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center pb-28">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 w-full">
              <div className="text-sm font-bold text-[#003366] mb-1 capitalize">
                {state.activeTab} Tab (In Rm-dashen-69)
              </div>
              <p className="text-xs text-slate-500">
                Note: In the original Rm-dashen-69 repository, MiniApps, Transactions, and Profile
                tabs were placeholder screens. We will populate them completely when wiring the
                system.
              </p>
            </div>
          </div>
        )}

        {/* Curved Bottom Navigation Bar matching CustomTabBar + Subtract.png */}
        <div className="absolute bottom-0 left-0 right-0 h-[78px] pointer-events-auto">
          <img
            src="/dashen-assets/Subtract.png"
            alt="Bottom Tab Curve"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-fill drop-shadow-[0_-2px_8px_rgba(0,0,0,0.08)]"
          />
          <button
            type="button"
            onClick={() => onNavigate('qrScanner')}
            className="absolute left-1/2 -translate-x-1/2 -top-6 w-14 h-14 rounded-full bg-[#131C66] flex items-center justify-center shadow-lg border-4 border-[#F5F7FA] active:scale-95 transition"
            aria-label="Scan QR"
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
              onClick={() => state.setActiveTab('home')}
              className={`flex flex-col items-center ${
                state.activeTab === 'home' ? 'text-[#131C66]' : 'text-gray-400'
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-0.5">Home</span>
            </button>
            <button
              type="button"
              onClick={() => state.setActiveTab('miniApps')}
              className={`flex flex-col items-center ${
                state.activeTab === 'miniApps' ? 'text-[#131C66]' : 'text-gray-400'
              }`}
            >
              <LayoutGrid className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-0.5">MiniApps</span>
            </button>
            <div />
            <button
              type="button"
              onClick={() => state.setActiveTab('transactions')}
              className={`flex flex-col items-center ${
                state.activeTab === 'transactions' ? 'text-[#131C66]' : 'text-gray-400'
              }`}
            >
              <Receipt className="w-5 h-5" />
              <span className="text-[10px] font-semibold mt-0.5">Transactions</span>
            </button>
            <button
              type="button"
              onClick={() => state.setActiveTab('profile')}
              className={`flex flex-col items-center ${
                state.activeTab === 'profile' ? 'text-[#131C66]' : 'text-gray-400'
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

  // 8. Select Bank (TransferToOtherBank)
  if (screen === 'selectBank') {
    return (
      <div className="w-full h-full bg-white flex flex-col overflow-hidden">
        {renderBackHeader('Transfer to other bank', 'home')}
        <div className="px-4 flex-1 overflow-y-auto pb-6">
          <div className="flex items-center bg-white rounded-full px-3.5 h-11 shadow border border-slate-100 mb-5">
            <Search className="w-4 h-4 text-gray-400 shrink-0" />
            <input
              type="text"
              value={state.bankSearch}
              onChange={(e) => state.setBankSearch(e.target.value)}
              placeholder="Search Bank"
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
                  state.setSelectedBank(bank);
                  onNavigate('enterAccount');
                }}
                className="bg-white rounded-[14px] p-2.5 shadow border border-slate-100 flex flex-col items-center justify-center aspect-square active:scale-95 transition"
              >
                <img
                  src={bank.img}
                  alt={bank.name}
                  referrerPolicy="no-referrer"
                  className="w-16 h-11 object-contain mb-1.5"
                />
                <span className="text-[11px] text-center text-black leading-tight line-clamp-2">
                  {bank.name}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // 9. Enter Account Number (TransferToOtherBank2)
  if (screen === 'enterAccount') {
    return (
      <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        <div className="flex-1 overflow-y-auto">
          {renderBackHeader('Transfer to other bank', 'selectBank')}
          <div className="px-5 pb-4">
            <h2 className="text-[18px] font-bold text-black">Enter Account Number</h2>
            <p className="text-[13px] text-[#888] mt-1 mb-4">Enter recipient account number</p>

            <label className="block text-[14px] text-black mb-2">Account Number</label>
            <input
              type="text"
              inputMode="numeric"
              value={state.recipientAcc}
              onChange={(e) => {
                state.setRecipientAcc(e.target.value);
                if (!e.target.value) state.setAccountChecked(false);
              }}
              placeholder="00000000000000"
              className="w-full h-12 bg-[#eee] rounded-[10px] px-3.5 text-[15px] text-black outline-none mb-5"
            />

            {state.accountChecked ? (
              <button
                type="button"
                onClick={() => onNavigate('enterAmount')}
                className="relative w-full h-20 rounded-[12px] overflow-hidden mb-4 text-left shadow-sm border border-slate-200"
              >
                <img
                  src="/dashen-assets/DotLayer.png"
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 flex items-center px-3.5 gap-3">
                  <img
                    src={state.selectedBank.img}
                    alt={state.selectedBank.name}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 object-contain rounded"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-[14px] font-bold text-black truncate">
                      {state.recipientName}
                    </div>
                    <div className="text-[12px] text-gray-600 truncate">
                      {state.recipientAcc || '100029384756'}
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-black shrink-0" />
                </div>
              </button>
            ) : (
              <div>
                <div className="text-[14px] text-[#9E9E9E] mb-2.5">Beneficiaries</div>
                <div className="divide-y divide-dashed divide-gray-200">
                  {BENEFICIARIES.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        state.setRecipientAcc(b.number);
                        state.setRecipientName(b.name);
                        onNavigate('enterAmount');
                      }}
                      className="w-full flex items-center py-2.5 text-left"
                    >
                      <img
                        src={state.selectedBank.img}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 object-contain rounded mr-2.5"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-semibold text-black truncate">
                          {b.name}
                        </div>
                        <div className="text-[11px] text-[#888] truncate">
                          {state.selectedBank.name} ({b.number})
                        </div>
                      </div>
                      <ChevronRight className="w-5 h-5 text-black shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 bg-white border-t border-gray-100">
          <button
            type="button"
            onClick={() => {
              if (!state.recipientAcc) state.setRecipientAcc('1000293847561');
              state.setAccountChecked(true);
            }}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            {state.accountChecked ? 'Continue to Amount' : 'Next'}
          </button>
        </div>
      </div>
    );
  }

  // 10. Enter Amount + Account Modal + Budget Modal (TransferToOtherBank3)
  if (screen === 'enterAmount') {
    const pushKey = (k: string) => {
      if (k === 'back') {
        state.setAmount(formatAmountComma((state.amount || '').replace(/,/g, '').slice(0, -1)));
      } else {
        state.setAmount(formatAmountComma((state.amount || '').replace(/,/g, '') + k));
      }
    };

    return (
      <div className="relative w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader('Transfer to other bank', 'enterAccount')}

        <div className="flex-1 flex flex-col items-center justify-center px-4">
          <div className="flex items-baseline justify-center text-[#012169] font-bold mb-3">
            <span className="text-[40px]">{state.amount || '0.00'}</span>
            {state.amount && <span className="text-[28px] ml-1.5">Birr</span>}
          </div>

          <div className="text-[14px] text-[#929292] mb-2">Select Account</div>
          <button
            type="button"
            onClick={() => state.setShowAccountModal(true)}
            className="flex items-center justify-between bg-[#F0F0F0] w-44 h-9 rounded-full px-3.5 mb-2.5"
          >
            <span className="text-[14px] text-[#131C66] truncate">{state.selectedSourceAcc}</span>
            <ChevronDown className="w-3.5 h-3.5 text-black" />
          </button>

          <div className="text-[14px] mb-4">
            <span className="text-[#929292]">Available Amount: </span>
            <span className="font-black text-[#131C66]">ETB 20,000.00</span>
          </div>

          {/* Numeric Keypad */}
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
                    className="h-14 bg-[#FBFBFB] rounded-[12px] flex items-center justify-center text-[22px] font-bold text-black active:bg-slate-200"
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
            onClick={() => state.setShowBudgetModal(true)}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            Next
          </button>
        </div>

        {/* Account Selection Modal */}
        {state.showAccountModal && (
          <div className="absolute inset-0 bg-black/25 flex items-end justify-center p-2 z-30">
            <div className="w-full bg-white rounded-2xl p-3.5 shadow-xl">
              <div className="w-11 h-0.5 bg-black mx-auto mb-3" />
              <div className="flex justify-between mb-3">
                <button
                  type="button"
                  onClick={() => state.setShowAccountModal(false)}
                  className="px-4 py-1.5 rounded-lg bg-[#0121690D] text-[#012169] text-xs"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => state.setShowAccountModal(false)}
                  className="px-5 py-1.5 rounded-lg bg-[#34C7591F] text-[#34C759] text-xs font-bold"
                >
                  Done
                </button>
              </div>
              <div className="text-[16px] font-bold mb-2.5">Select Account</div>
              <div className="space-y-2">
                {sourceAccounts.map((acc) => {
                  const active = state.selectedSourceAcc === acc;
                  return (
                    <button
                      key={acc}
                      type="button"
                      onClick={() => state.setSelectedSourceAcc(acc)}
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
                      <span className="text-[14px] font-medium text-black">{acc}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Budget Modal */}
        {state.showBudgetModal && (
          <div className="absolute inset-0 bg-black/25 flex items-end justify-center p-2 z-30">
            <div className="w-full bg-white rounded-3xl p-4 shadow-xl">
              <div className="w-11 h-0.5 bg-black mx-auto mb-3" />
              <div className="flex items-center justify-between mb-2">
                <span className="text-[16px] font-black text-black">Select Budget</span>
                <button
                  type="button"
                  onClick={() => {
                    state.setSelectedBudget('Off Budget');
                    state.setShowBudgetModal(false);
                    onNavigate('confirmTransfer');
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#0121690D] text-[#012169] text-xs font-bold"
                >
                  Skip
                </button>
              </div>
              <div className="text-xs text-gray-500 mb-3">Budget selection on Transfers</div>
              <div className="grid grid-cols-3 gap-2">
                {BUDGETS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => {
                      state.setSelectedBudget(b.name);
                      state.setShowBudgetModal(false);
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

  // 11. Confirm Transfer + Slide-Up 6-Digit PinModal
  if (screen === 'confirmTransfer') {
    const pushPinModal = (k: string) => {
      if (k === 'back') {
        state.setPinModalDigits(state.pinModalDigits.slice(0, -1));
      } else if (k === 'confirm') {
        state.setShowPinModal(false);
        state.setPinModalDigits('');
        onNavigate('successReceipt');
      } else if (state.pinModalDigits.length < 6) {
        const next = state.pinModalDigits + k;
        state.setPinModalDigits(next);
        if (next.length === 6) {
          setTimeout(() => {
            state.setShowPinModal(false);
            state.setPinModalDigits('');
            onNavigate('successReceipt');
          }, 180);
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
            className="w-28 h-28 object-contain my-2"
          />
          <div className="text-[19px] font-black text-[#202226] mb-1">Confirm Transfer</div>
          <div className="text-[30px] font-black text-[#131C66] mb-4">{formattedNum} Birr</div>

          <div className="w-full text-[13px] text-black mb-1.5">Transaction Details</div>
          <div className="w-full rounded-2xl bg-[#F0F0F0] p-3.5 space-y-3 mb-3.5 text-[13px]">
            <div className="flex justify-between">
              <span className="text-[#505050]">Sender Account:</span>
              <span className="font-extrabold text-black">Solomon Kebede</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#505050]">Recipient Account:</span>
              <span className="font-extrabold text-black">
                {state.recipientAcc || '4567873648236'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#505050]">Recipient Name:</span>
              <span className="font-extrabold text-black">{state.recipientName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#505050]">Budget Type:</span>
              <span className="font-extrabold text-black">{state.selectedBudget}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#505050]">Fee:</span>
              <span className="font-extrabold text-black">0.00 ETB</span>
            </div>
            <div className="flex justify-between">
              <span className="font-extrabold text-[#505050]">Total:</span>
              <span className="font-extrabold text-black">{formattedNum} ETB</span>
            </div>
          </div>

          <div className="w-full text-[13px] text-black mb-1.5">Reason</div>
          <div className="w-full h-12 rounded-3xl bg-[#F0F0F0] flex items-center px-4 text-[14px] font-medium text-black mb-4">
            Transfer
          </div>
        </div>

        <div className="px-4 pb-4 space-y-2 text-center bg-white">
          <button
            type="button"
            onClick={() => state.setShowPinModal(true)}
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

        {/* Slide-up Please Verify! PinModal */}
        {state.showPinModal && (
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
                  <button type="button" onClick={() => state.setShowPinModal(false)}>
                    <img
                      src="/dashen-assets/Close.png"
                      alt="Close"
                      referrerPolicy="no-referrer"
                      className="w-7 h-7 object-contain"
                    />
                  </button>
                </div>
                <h3 className="text-[26px] font-black text-center text-black mt-3">
                  Please Verify!
                </h3>
                <p className="text-[14px] text-black/40 text-center mt-1 mb-4">
                  Enter Your PIN to confirm the transfer.
                </p>

                <div className="flex justify-center gap-2 mb-3">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <div
                      key={i}
                      className="w-11 h-11 rounded-lg bg-[#F0F0F0] flex items-center justify-center text-[18px] font-bold text-black"
                    >
                      {state.pinModalDigits[i]
                        ? state.showPinText
                          ? state.pinModalDigits[i]
                          : '•'
                        : ''}
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => state.setShowPinText(!state.showPinText)}
                  className="block mx-auto text-[14px] font-extrabold text-[#012169] mb-4"
                >
                  {state.showPinText ? 'Hide PIN' : 'Show PIN'}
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

  // 12. QR Scanner (Qrscanner.tsx)
  if (screen === 'qrScanner') {
    return (
      <div className="relative w-full h-full bg-zinc-900 flex flex-col justify-between text-white overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-10 z-10">
          <button type="button" onClick={() => onNavigate('home')}>
            <X className="w-6 h-6 text-white" />
          </button>
          <span className="text-[15px] font-bold tracking-wide">SCAN QR CODE</span>
          <div className="w-6" />
        </div>

        <div className="flex flex-col items-center justify-center px-6">
          <div
            onClick={() => onNavigate('qrPayment')}
            className="relative w-56 h-56 rounded-xl border-2 border-white/60 bg-black/25 flex items-center justify-center overflow-hidden cursor-pointer"
          >
            <div className="absolute top-1/2 left-0 right-0 h-[3px] bg-lime-400 shadow-[0_0_8px_#84cc16]" />
            <QrCode className="w-24 h-24 text-white/25" />
          </div>

          <div className="flex items-center gap-4 mt-6">
            <button
              type="button"
              onClick={() => onNavigate('qrPayment')}
              className="flex items-center gap-2 bg-white/15 rounded-lg px-4 py-2.5 text-[13px]"
            >
              <span>Scan From Gallery</span>
              <Images className="w-4 h-4" />
            </button>
            <button
              type="button"
              className="flex items-center gap-2 bg-white/15 rounded-lg px-4 py-2.5 text-[13px]"
            >
              <span>Light</span>
              <Flashlight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 pb-8">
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

  // 13. QR Payment + TipModal (QrPayment.tsx)
  if (screen === 'qrPayment') {
    return (
      <div className="relative w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader('QR Payment', 'qrScanner')}
        <div className="flex-1 px-4 pt-2">
          <h2 className="text-[24px] font-black text-black mb-1">Select Account</h2>
          <p className="text-[14px] text-[#757575] mb-6">
            Select your account and confirm payment
          </p>

          <div className="text-[13px] text-black mb-2">Account Number</div>
          <button
            type="button"
            onClick={() => state.setShowTipModal(true)}
            className="w-full h-13 rounded-full bg-[#F0F0F0] flex items-center justify-between px-4 mb-6"
          >
            <span className="text-[15px] text-black/60">{state.selectedSourceAcc}</span>
            <ChevronDown className="w-5 h-5 text-black/50" />
          </button>

          <div className="text-[32px] font-black text-[#989898] text-center">{formattedNum} Birr</div>
          <div className="text-[14px] text-center mt-2">
            <span className="text-[#929292]">Available in Main Account: </span>
            <span className="font-black text-[#131C66]">ETB 20,000.00</span>
          </div>
        </div>

        <div className="p-4">
          <button
            type="button"
            onClick={() => state.setShowTipModal(true)}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            Next
          </button>
        </div>

        {state.showTipModal && (
          <div className="absolute inset-0 bg-black/25 flex items-end justify-center p-2 z-30">
            <div className="w-full bg-white rounded-3xl p-4 shadow-xl space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[17px] font-black text-black">Give A tip</span>
                <button
                  type="button"
                  onClick={() => {
                    state.setShowTipModal(false);
                    onNavigate('pinConfirmation');
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#0121690D] text-[#012169] text-xs font-bold"
                >
                  Skip
                </button>
              </div>
              <div className="text-xs text-gray-500">Tip selection on Transfers</div>
              <div>
                <div className="text-xs font-semibold text-black mb-1.5">Custom Tip</div>
                <input
                  type="text"
                  value={state.customTip}
                  onChange={(e) => state.setCustomTip(e.target.value)}
                  placeholder="0.00"
                  className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm mb-2.5"
                />
                <div className="grid grid-cols-2 gap-2">
                  {['10.00 Birr', '20.00 Birr', '50.00 Birr', '100.00 Birr'].map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => state.setCustomTip(t.replace(' Birr', ''))}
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
                  state.setShowTipModal(false);
                  onNavigate('pinConfirmation');
                }}
                className="w-full py-3 rounded-full bg-[#003366] text-white text-sm font-bold"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // 14. Merchant Payment (MerchantPayment.tsx)
  if (screen === 'merchantPayment') {
    const pushMerchantKey = (k: string) => {
      if (k === 'back') {
        state.setAmount(formatAmountComma((state.amount || '').replace(/,/g, '').slice(0, -1)));
      } else {
        state.setAmount(formatAmountComma((state.amount || '').replace(/,/g, '') + k));
      }
    };

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader('Merchant Payment', 'home')}
        <div className="px-4 flex-1 flex flex-col items-center">
          <div className="w-full mb-3">
            <h2 className="text-[22px] font-black text-black">Add Amount</h2>
            <p className="text-[13px] text-[#757575]">Please add your payment amount below</p>
          </div>
          <div className="text-[13px] text-[#929292] mb-1">Select Account</div>
          <div className="bg-[#F0F0F0] rounded-full px-4 py-1.5 text-[14px] text-[#131C66] mb-3">
            {state.selectedSourceAcc}
          </div>
          <div className="text-[36px] font-bold text-[#012169] mb-3">
            {state.amount || '0.00'} Birr
          </div>

          <div className="w-full space-y-2 mt-auto">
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
                    onClick={() => pushMerchantKey(key)}
                    className="h-12 bg-[#FBFBFB] rounded-xl text-[20px] font-bold text-black flex items-center justify-center"
                  >
                    {key === 'back' ? '⌫' : key}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
        <div className="p-4">
          <button
            type="button"
            onClick={() => onNavigate('pinConfirmation')}
            className="w-full py-3.5 rounded-[25px] bg-[#003366] text-white text-[15px] font-bold"
          >
            Next
          </button>
        </div>
      </div>
    );
  }

  // 15. 4-Digit PIN Confirmation (PinConfirmation.tsx)
  if (screen === 'pinConfirmation') {
    const pushPin4 = (val: string) => {
      if (val === 'back') {
        const next = [...state.pin4Digits];
        for (let i = 3; i >= 0; i--) {
          if (next[i] !== '') {
            next[i] = '';
            break;
          }
        }
        state.setPin4Digits(next);
        return;
      }
      const idx = state.pin4Digits.findIndex((p) => p === '');
      if (idx !== -1) {
        const next = [...state.pin4Digits];
        next[idx] = val;
        state.setPin4Digits(next);
      }
    };

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderBackHeader('PIN Confirmation', 'confirmTransfer')}
        <div className="flex-1 flex flex-col items-center px-5">
          <img
            src="/dashen-assets/Lock.png"
            alt="Lock"
            referrerPolicy="no-referrer"
            className="w-28 h-28 object-contain my-2"
          />
          <p className="text-[15px] text-black text-center mb-1">
            Please enter your <span className="font-bold text-[#012169]">PIN</span> for confirmation
          </p>
          <div className="text-[24px] font-black text-[#131C66] mb-5">{formattedNum} ETB</div>

          <div className="flex gap-3 mb-4">
            {state.pin4Digits.map((p, idx) => (
              <div
                key={idx}
                className="w-12 h-13 rounded-lg bg-[#F0F0F0] flex items-center justify-center text-[22px] font-bold text-black"
              >
                {p === '' ? '-' : p}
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
                className={`h-13 rounded-lg text-[19px] font-bold text-black shadow-xs ${
                  k === '.-' || k === 'back' ? 'bg-[#E7E7E7]' : 'bg-white'
                }`}
              >
                {k === 'back' ? '⌫' : k}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('successReceipt')}
            className="w-24 rounded-lg bg-[#012169] text-white text-[14px] font-extrabold flex items-center justify-center"
          >
            Confirm
          </button>
        </div>
      </div>
    );
  }

  // 16. Success Receipt (SendMoney.tsx)
  return (
    <div className="w-full h-full bg-white flex flex-col justify-between overflow-y-auto">
      <div>
        <div
          className="flex flex-col items-center pt-6 pb-8 px-5 bg-no-repeat bg-top bg-contain"
          style={{ backgroundImage: 'url(/dashen-assets/Frame.png)' }}
        >
          <img
            src="/dashen-assets/Tick.png"
            alt="Success"
            referrerPolicy="no-referrer"
            className="w-28 h-28 object-contain mt-2"
          />
          <h2 className="text-[23px] font-black text-black text-center mt-1">
            Money Successfully Sent!
          </h2>
          <p className="text-[13px] text-[#515151] text-center mt-1">
            You have successfully sent money! Thank you for using our service.
          </p>
          <div className="flex items-baseline gap-1.5 mt-3">
            <span className="text-[32px] font-extrabold text-black">{formattedNum}</span>
            <span className="text-[14px] text-black">(ETB)</span>
          </div>
        </div>

        <div className="px-5 space-y-2.5 text-[13px]">
          <div className="flex justify-between">
            <span className="text-[#505050]">Sender Account:</span>
            <span className="font-medium text-black">Solomon Kebede</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#505050]">Recipient Account:</span>
            <span className="font-medium text-black">
              {state.recipientAcc || '4567873648236'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#505050]">Recipient Name:</span>
            <span className="font-medium text-black">{state.recipientName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#505050]">Transaction ID:</span>
            <span className="font-medium text-black">FT328098MNH6</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#505050]">Transaction Reference:</span>
            <span className="font-medium text-black">101204954873844</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#505050]">Fee:</span>
            <span className="font-medium text-black">0.00 ETB</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#505050]">Total Amount:</span>
            <span className="font-bold text-black">{formattedNum} ETB</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-[#505050]">Status:</span>
            <span className="inline-flex items-center gap-1 bg-[#09EE652E] text-[#11B22B] rounded-full px-3 py-0.5 text-[13px] font-medium">
              <Check className="w-3.5 h-3.5" />
              Success
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 px-4 mt-5">
          <button
            type="button"
            className="h-12 rounded-lg border border-[#DDDDDD] flex items-center justify-center gap-2 text-[#131C66] text-[14px]"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>
          <button
            type="button"
            className="h-12 rounded-lg border border-[#DDDDDD] flex items-center justify-center gap-2 text-[#131C66] text-[14px]"
          >
            <Printer className="w-4 h-4" />
            <span>Print</span>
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

export default function DashenDesignPreview() {
  const [activeScreen, setActiveScreen] = useState<ScreenId>('home');
  const [viewMode, setViewMode] = useState<'interactive' | 'grid'>('interactive');

  const [showBalance, setShowBalance] = useState(true);
  const [activeAd, setActiveAd] = useState(0);
  const [activeTab, setActiveTab] = useState<'home' | 'miniApps' | 'transactions' | 'profile'>('home');
  const [selectedBank, setSelectedBank] = useState(BANKS[2]);
  const [bankSearch, setBankSearch] = useState('');
  const [recipientAcc, setRecipientAcc] = useState('1000293847561');
  const [recipientName, setRecipientName] = useState('Kebede Lema Ayenew');
  const [accountChecked, setAccountChecked] = useState(true);
  const [checkingAccount, setCheckingAccount] = useState(false);
  const [amount, setAmount] = useState('1,500');
  const [selectedBudget, setSelectedBudget] = useState('Off Budget');
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showTipModal, setShowTipModal] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [selectedSourceAcc, setSelectedSourceAcc] = useState('3742873648236');
  const [customTip, setCustomTip] = useState('');
  const [pinModalDigits, setPinModalDigits] = useState('');
  const [pin4Digits, setPin4Digits] = useState(['1', '2', '', '']);
  const [createPinDigits, setCreatePinDigits] = useState(['1', '2', '3', '', '', '']);
  const [confirmPinDigits, setConfirmPinDigits] = useState(['1', '2', '3', '', '', '']);
  const [otpDigits, setOtpDigits] = useState(['4', '8', '2', '9', '1', '0']);
  const [signUpName, setSignUpName] = useState('Solomon Kebede');
  const [signUpPhone, setSignUpPhone] = useState('911223344');
  const [signUpAgree, setSignUpAgree] = useState(true);
  const [showPinText, setShowPinText] = useState(false);

  const sharedState: InteractiveState = {
    showBalance,
    setShowBalance,
    activeAd,
    setActiveAd,
    activeTab,
    setActiveTab,
    selectedBank,
    setSelectedBank,
    bankSearch,
    setBankSearch,
    recipientAcc,
    setRecipientAcc,
    recipientName,
    setRecipientName,
    accountChecked,
    setAccountChecked,
    checkingAccount,
    setCheckingAccount,
    amount,
    setAmount,
    selectedBudget,
    setSelectedBudget,
    showAccountModal,
    setShowAccountModal,
    showBudgetModal,
    setShowBudgetModal,
    showTipModal,
    setShowTipModal,
    showPinModal,
    setShowPinModal,
    selectedSourceAcc,
    setSelectedSourceAcc,
    customTip,
    setCustomTip,
    pinModalDigits,
    setPinModalDigits,
    pin4Digits,
    setPin4Digits,
    createPinDigits,
    setCreatePinDigits,
    confirmPinDigits,
    setConfirmPinDigits,
    otpDigits,
    setOtpDigits,
    signUpName,
    setSignUpName,
    signUpPhone,
    setSignUpPhone,
    signUpAgree,
    setSignUpAgree,
    showPinText,
    setShowPinText,
  };

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* Top Preview Control Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 px-4 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/dashen-assets/DashenLogo2.png"
              alt="Dashen"
              referrerPolicy="no-referrer"
              className="w-8 h-8 object-contain shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#003366] truncate">
                Dashen SuperApp — Rm-dashen-69 Full UI Preview
              </h1>
              <p className="text-xs text-slate-500 truncate">
                16 Screens · Interactive Phone Mode & All-Screens Grid
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('interactive')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                viewMode === 'interactive'
                  ? 'bg-white text-[#003366] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Interactive Screen</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition ${
                viewMode === 'grid'
                  ? 'bg-white text-[#003366] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>All 16 Screens</span>
            </button>
          </div>
        </div>
      </header>

      {viewMode === 'interactive' ? (
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 py-4 grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-start">
          {/* Screen Switcher Sidebar / Horizontal Strip on Mobile */}
          <aside className="bg-white rounded-2xl border border-slate-200 p-3 shadow-xs">
            <div className="text-xs font-semibold text-slate-500 px-2 pb-2">
              Jump to Any Screen
            </div>
            <div className="flex lg:flex-col gap-1.5 overflow-x-auto lg:overflow-visible pb-1 lg:pb-0">
              {SCREENS.map((s) => {
                const active = activeScreen === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveScreen(s.id)}
                    className={`shrink-0 text-left px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                      active
                        ? 'bg-[#003366] text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Interactive 9:16 Phone Viewport */}
          <section className="flex flex-col items-center justify-center">
            <div className="w-full max-w-[390px] h-[780px] bg-white rounded-[36px] border-[8px] border-slate-900 shadow-2xl overflow-hidden">
              <DashenPhoneScreen
                screen={activeScreen}
                onNavigate={setActiveScreen}
                state={sharedState}
              />
            </div>
          </section>
        </main>
      ) : (
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 py-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {SCREENS.map((s) => (
              <div key={s.id} className="flex flex-col items-center">
                <div className="w-full max-w-[330px] flex items-center justify-between mb-2 px-1">
                  <span className="text-xs font-bold text-[#003366]">{s.label}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveScreen(s.id);
                      setViewMode('interactive');
                    }}
                    className="text-xs font-semibold text-slate-600 hover:text-[#003366] underline"
                  >
                    Open Full
                  </button>
                </div>
                <div
                  onClick={() => {
                    setActiveScreen(s.id);
                    setViewMode('interactive');
                  }}
                  className="w-full max-w-[330px] h-[660px] bg-white rounded-[28px] border-[6px] border-slate-900 shadow-lg overflow-hidden cursor-pointer hover:ring-4 hover:ring-[#003366]/20 transition"
                >
                  <DashenPhoneScreen
                    screen={s.id}
                    onNavigate={(next) => {
                      setActiveScreen(next);
                      setViewMode('interactive');
                    }}
                    state={sharedState}
                    compact
                  />
                </div>
              </div>
            ))}
          </div>
        </main>
      )}
    </div>
  );
}
