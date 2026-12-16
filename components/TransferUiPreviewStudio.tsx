'use client';

import React, { useState, useEffect, useRef } from 'react';
import { ChevronRight } from 'lucide-react';
import { PngSlice, sliceHeightPct, sliceTopPct } from './PngSlice';
import ChangeLanguageScreen from './ChangeLanguageScreen';
import CBETransferLoadingBox from './CBETransferLoadingBox';
import { CbeLang } from '@/lib/cbe-ui-i18n';

type PreviewTab = 'transfer' | 'change_language' | 'login_language';
type TransferPageKind = 'cbe' | 'phone' | 'bank' | 'wallet';

interface PreviewRecentItem {
  id: string;
  name: string;
  accountNumber: string;
  subtitle?: string;
  logoSrc: string;
  ageMs: number;
}

const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

const INITIAL_SAMPLE_RECENT: Record<TransferPageKind, PreviewRecentItem[]> = {
  cbe: [
    {
      id: 'rec-cbe-1',
      name: 'SAMUEL KEBEDE KAMA',
      accountNumber: '1000402251402',
      logoSrc: '/assets/cbe_recent_coin_icon.png',
      ageMs: 2 * 60 * 60 * 1000,
    },
    {
      id: 'rec-cbe-2',
      name: 'ABDU SIRAJ SEID',
      accountNumber: '1000662711199',
      logoSrc: '/assets/cbe_recent_coin_icon.png',
      ageMs: 5 * 60 * 60 * 1000,
    },
    {
      id: 'rec-cbe-3',
      name: 'EXTRA THIRD RECORD HIDDEN',
      accountNumber: '1000141457547',
      logoSrc: '/assets/cbe_recent_coin_icon.png',
      ageMs: 8 * 60 * 60 * 1000,
    },
  ],
  phone: [
    {
      id: 'rec-phone-1',
      name: 'DAWIT MEKONNEN TADESSE',
      accountNumber: '0911223344',
      logoSrc: '/assets/cbe_recent_coin_icon.png',
      ageMs: 1 * 60 * 60 * 1000,
    },
    {
      id: 'rec-phone-2',
      name: 'SARA TESFAYE ALEMU',
      accountNumber: '0912345678',
      logoSrc: '/assets/cbe_recent_coin_icon.png',
      ageMs: 4 * 60 * 60 * 1000,
    },
  ],
  bank: [
    {
      id: 'rec-bank-1',
      name: 'BEKELE WORKU',
      accountNumber: '01320845123400',
      subtitle: 'Awash International Bank',
      logoSrc: '/assets/banks/bank_awash.png',
      ageMs: 3 * 60 * 60 * 1000,
    },
    {
      id: 'rec-bank-2',
      name: 'MEKONNEN TADESSE',
      accountNumber: '5019283746512',
      subtitle: 'Dashen Bank',
      logoSrc: '/assets/banks/bank_dashen.png',
      ageMs: 6 * 60 * 60 * 1000,
    },
  ],
  wallet: [
    {
      id: 'rec-wallet-1',
      name: 'ABDU SIRAJ SEID',
      accountNumber: '0726288057',
      subtitle: 'MPESA',
      logoSrc: '/assets/wallets/wallet_mpesa.png',
      ageMs: 2 * 60 * 60 * 1000,
    },
    {
      id: 'rec-wallet-2',
      name: 'HASSEN AHMED',
      accountNumber: '0969096909',
      subtitle: 'TELEBIRR',
      logoSrc: '/assets/wallets/wallet_telebirr.png',
      ageMs: 7 * 60 * 60 * 1000,
    },
  ],
};

function EmptyRecentRecordsView() {
  return (
    <div className="flex-1 min-h-[42cqw] w-full flex flex-col items-center justify-center px-[6cqw] pb-[4cqw] select-none pointer-events-none">
      {/* Exact purple stacked-wallet + person badge icon matching IMG_20261208_163034_971.jpg */}
      <div className="relative flex flex-col items-center">
        <svg
          viewBox="0 0 110 96"
          style={{ width: '22cqw', height: '19.2cqw' }}
          className="block"
          aria-hidden="true"
        >
          {/* Top narrow stacked bar */}
          <rect x="30" y="6" width="52" height="6.5" rx="3.25" fill="#8b278e" />
          {/* Second wider stacked bar */}
          <rect x="23" y="16" width="66" height="7.5" rx="3.75" fill="#8b278e" />
          {/* Main purple rounded wallet/card body */}
          <rect x="16" y="27" width="80" height="58" rx="11" fill="#8b278e" />
          {/* Bottom-left circular person badge with crisp grey cutout border matching #eeeeee background */}
          <circle cx="20" cy="73" r="17.5" fill="#eeeeee" />
          <circle cx="20" cy="73" r="14.2" fill="#8b278e" />
          {/* White person head & shoulders inside badge */}
          <circle cx="20" cy="68.8" r="4.2" fill="#ffffff" />
          <path
            d="M11.8 80.5 C11.8 75.8 15.4 74.2 20 74.2 C24.6 74.2 28.2 75.8 28.2 80.5 Z"
            fill="#ffffff"
          />
        </svg>

        {/* White rounded pill directly tucked beneath icon ("Empty recent records") */}
        <div className="-mt-[1.4cqw] bg-white rounded-[2.6cqw] px-[5.4cqw] py-[2.8cqw] shadow-[0_2px_10px_rgba(0,0,0,0.08)]">
          <span
            style={{ fontSize: '2.95cqw', fontWeight: 400 }}
            className="text-[#1c1b1f] whitespace-nowrap leading-none block"
          >
            Empty recent records
          </span>
        </div>
      </div>
    </div>
  );
}

function PreviewRecentList({
  items,
  onSelect,
  onDelete,
}: {
  items: PreviewRecentItem[];
  onSelect: (item: PreviewRecentItem) => void;
  onDelete: (item: PreviewRecentItem) => void;
}) {
  const visibleItems = items.slice(0, 2);
  if (visibleItems.length === 0) {
    return <EmptyRecentRecordsView />;
  }

  return (
    <div className="w-full px-[4.6cqw] pt-[12cqw] pb-[6cqw] select-none">
      <div
        style={{ fontSize: '2.75cqw', fontWeight: 500 }}
        className="text-[#18181b] mb-[2.4cqw] pl-[1cqw] leading-none"
      >
        Recent
      </div>

      <div className="space-y-[2.2cqw]">
        {visibleItems.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            onClick={() => onSelect(item)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(item);
              }
            }}
            className="w-full bg-white rounded-[2.6cqw] px-[3.6cqw] py-[3.1cqw] shadow-[0_1px_5px_rgba(0,0,0,0.07)] flex items-center gap-[3.4cqw] active:bg-[#faf8fb] transition-colors cursor-pointer"
          >
            {/* Bank / Wallet Specific Logo */}
            <div
              style={{ width: '5.8cqw', height: '5.8cqw' }}
              className="rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-white pointer-events-none select-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.logoSrc}
                alt={item.subtitle || item.name}
                className="w-full h-full object-contain pointer-events-none select-none"
                draggable={false}
              />
            </div>

            {/* Recipient Name & Account Number */}
            <div className="flex-1 min-w-0 text-left">
              <div
                style={{ fontSize: '2.45cqw', fontWeight: 700 }}
                className="text-[#18181b] uppercase tracking-wide truncate leading-tight"
              >
                {item.name}
              </div>
              <div
                style={{ fontSize: '2.4cqw', fontWeight: 400 }}
                className="text-[#27272a] mt-[0.55cqw] truncate leading-tight"
              >
                {item.accountNumber}
              </div>
            </div>

            {/* Right Actions: Delete Sweep Icon + Chevron */}
            <div className="flex items-center gap-[3.2cqw] shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onDelete(item);
                }}
                aria-label={`Remove ${item.name} from recent`}
                className="p-[1cqw] text-[#7c7c85] hover:text-[#dc2626] active:scale-90 transition-all cursor-pointer bg-transparent border-0 outline-none flex items-center justify-center"
              >
                <svg
                  viewBox="0 0 24 24"
                  style={{ width: '4.0cqw', height: '4.0cqw' }}
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M9 3h6l1 1h3v2H5V4h3l1-1zm-3 5h9v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8z" />
                  <rect x="17" y="9" width="5" height="2" rx="0.6" />
                  <rect x="17" y="13" width="4" height="2" rx="0.6" />
                  <rect x="17" y="17" width="3" height="2" rx="0.6" />
                </svg>
              </button>

              <ChevronRight
                style={{ width: '3.6cqw', height: '3.6cqw' }}
                className="text-[#71717a] pointer-events-none"
                strokeWidth={2}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ButtonAnchoredLoadingBox({ topPct }: { topPct: string }) {
  return (
    <div
      style={{
        position: 'absolute',
        top: topPct,
        left: '50%',
        transform: 'translateX(-50%)',
        width: '27.7778cqw',
      }}
      className="z-40 pointer-events-none"
    >
      <CBETransferLoadingBox className="w-full" />
    </div>
  );
}

export default function TransferUiPreviewStudio() {
  const [activeTab, setActiveTab] = useState<PreviewTab>('transfer');
  const [transferKind, setTransferKind] = useState<TransferPageKind>('cbe');
  const [appLang, setAppLang] = useState<CbeLang>('en');

  // Login popover dropdown open/closed
  const [loginLangMenuOpen, setLoginLangMenuOpen] = useState<boolean>(true);

  // Reason input hidden by default on ALL transfer pages!
  const [showReason, setShowReason] = useState<boolean>(false);

  // Post-PIN loading preview toggle (positioned directly on each page's purple action button)
  const [showPostPinLoading, setShowPostPinLoading] = useState<boolean>(false);
  const loadingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Simulated clock offset for testing 24-hour auto-clear
  const [simulatedAgeMs, setSimulatedAgeMs] = useState<number>(0);

  // Per-page interactive inputs
  const [cbeAcc, setCbeAcc] = useState<string>('');
  const [cbeName, setCbeName] = useState<string>('');
  const [cbeAmt, setCbeAmt] = useState<string>('');
  const [cbeReason, setCbeReason] = useState<string>('');

  const [phoneNum, setPhoneNum] = useState<string>('');
  const [phoneName, setPhoneName] = useState<string>('');
  const [phoneAmt, setPhoneAmt] = useState<string>('');
  const [phoneReason, setPhoneReason] = useState<string>('');

  const [bankAcc, setBankAcc] = useState<string>('');
  const [bankName, setBankName] = useState<string>('');
  const [bankAmt, setBankAmt] = useState<string>('');
  const [bankReason, setBankReason] = useState<string>('');

  const [walletAcc, setWalletAcc] = useState<string>('');
  const [walletName, setWalletName] = useState<string>('');
  const [walletAmt, setWalletAmt] = useState<string>('');
  const [walletReason, setWalletReason] = useState<string>('');

  const [recentByKind, setRecentByKind] = useState(INITIAL_SAMPLE_RECENT);

  useEffect(() => {
    return () => {
      if (loadingTimerRef.current) clearTimeout(loadingTimerRef.current);
    };
  }, []);

  const triggerLoadingPreview = () => {
    if (loadingTimerRef.current) clearTimeout(loadingTimerRef.current);
    setShowPostPinLoading((prev) => {
      const next = !prev;
      if (next) {
        loadingTimerRef.current = setTimeout(() => {
          setShowPostPinLoading(false);
        }, 3000);
      }
      return next;
    });
  };

  const getActiveRecentItems = (kind: TransferPageKind) => {
    return recentByKind[kind]
      .filter((item) => item.ageMs + simulatedAgeMs < TWENTY_FOUR_HOURS_MS)
      .slice(0, 2);
  };

  const handleSelectRecent = (item: PreviewRecentItem) => {
    if (transferKind === 'cbe') {
      setCbeAcc(item.accountNumber);
      setCbeName(
        item.name
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase())
      );
    } else if (transferKind === 'phone') {
      setPhoneNum(item.accountNumber);
      setPhoneName(
        item.name
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase())
      );
    } else if (transferKind === 'bank') {
      setBankAcc(item.accountNumber);
      setBankName(
        item.name
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase())
      );
    } else {
      setWalletAcc(item.accountNumber);
      setWalletName(
        item.name
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase())
      );
    }
  };

  const handleDeleteRecent = (item: PreviewRecentItem) => {
    setRecentByKind((prev) => ({
      ...prev,
      [transferKind]: prev[transferKind].filter((x) => x.id !== item.id),
    }));
  };

  const renderCbeTransferPreview = () => {
    const topSliceH = showReason ? 820 : 500;
    const cbeRecent = getActiveRecentItems('cbe');
    return (
      <div className="min-h-full w-full flex flex-col bg-[#eeeeee]">
        <PngSlice
          src="/screens/screen_cbe_send_money_clean.png"
          alt="CBE Send Money"
          naturalWidth={720}
          naturalHeight={1527}
          sliceY={0}
          sliceHeight={topSliceH}
        >
          {/* Header Back */}
          <button
            type="button"
            onClick={() => {
              setCbeAcc('');
              setCbeName('');
              setCbeAmt('');
              setCbeReason('');
              setShowReason(false);
            }}
            style={{
              position: 'absolute',
              top: sliceTopPct(1.2, 1527, 0, topSliceH),
              left: '2.5%',
              width: '18.0%',
              height: sliceHeightPct(5.2, 1527, topSliceH),
            }}
            aria-label="Reset form"
            className="cursor-pointer bg-transparent border-0 outline-none z-20"
          />

          {/* Top Header EN / አማ Language Button -> Opens Change Language Screen */}
          <button
            type="button"
            onClick={() => setActiveTab('change_language')}
            style={{
              position: 'absolute',
              top: sliceTopPct(1.2, 1527, 0, topSliceH),
              left: '91.5%',
              width: '7.5%',
              height: sliceHeightPct(5.2, 1527, topSliceH),
            }}
            aria-label="Change Language"
            className="cursor-pointer bg-[#8d288e] border-0 outline-none z-30 flex items-center justify-center rounded-lg"
          >
            <span
              style={{ fontSize: '2.35cqw', fontWeight: 600 }}
              className="text-white leading-none"
            >
              {appLang === 'am' ? 'አማ' : 'EN'}
            </span>
          </button>

          {/* Receivers Account Input */}
          <input
            type="text"
            inputMode="numeric"
            maxLength={13}
            value={cbeAcc}
            onChange={(e) => {
              setCbeAcc(e.target.value.replace(/[^0-9]/g, '').slice(0, 13));
              setCbeName('');
            }}
            placeholder="Receivers Account Number"
            style={{
              position: 'absolute',
              top: sliceTopPct(15.0, 1527, 0, topSliceH),
              left: '21.5%',
              width: '60.0%',
              height: sliceHeightPct(3.0, 1527, topSliceH),
              fontSize: '2.68cqw',
            }}
            className="z-20 text-[#262626] outline-none px-[0.8cqw] bg-transparent placeholder-[#90869a]"
          />

          {/* Receiver Name */}
          {cbeName && (
            <div
              style={{
                position: 'absolute',
                top: sliceTopPct(20.9, 1527, 0, topSliceH),
                left: '5.0%',
                width: '90.0%',
                height: sliceHeightPct(2.4, 1527, topSliceH),
                fontSize: '2.85cqw',
                fontWeight: 500,
              }}
              className="flex items-center justify-center text-center text-[#18181b] z-20 pointer-events-none"
            >
              {cbeName}
            </div>
          )}

          {/* Amount Input */}
          <input
            type="number"
            inputMode="decimal"
            value={cbeAmt}
            onChange={(e) => setCbeAmt(e.target.value)}
            placeholder="Amount"
            style={{
              position: 'absolute',
              top: sliceTopPct(27.1, 1527, 0, topSliceH),
              left: '21.5%',
              width: '60.0%',
              height: sliceHeightPct(3.5, 1527, topSliceH),
              fontSize: '2.68cqw',
            }}
            className="z-20 text-[#262626] outline-none px-[0.8cqw] bg-transparent placeholder-[#90869a]"
          />

          {/* Expanded Reason Input + Clickable Reason Label to Collapse */}
          {showReason && (
            <>
              <button
                type="button"
                onClick={() => setShowReason(false)}
                title="Click to hide Reason"
                style={{
                  position: 'absolute',
                  top: sliceTopPct(33.8, 1527, 0, topSliceH),
                  left: '7.5%',
                  width: '22.0%',
                  height: sliceHeightPct(2.6, 1527, topSliceH),
                }}
                aria-label="Hide Reason"
                className="cursor-pointer bg-transparent border-0 outline-none z-30"
              />
              <input
                type="text"
                value={cbeReason}
                onChange={(e) => setCbeReason(e.target.value)}
                placeholder="Reason"
                style={{
                  position: 'absolute',
                  top: sliceTopPct(37.3, 1527, 0, topSliceH),
                  left: '21.5%',
                  width: '70.0%',
                  height: sliceHeightPct(3.5, 1527, topSliceH),
                  fontSize: '2.68cqw',
                }}
                className="z-20 text-[#262626] outline-none px-[0.8cqw] bg-transparent placeholder-[#90869a]"
              />
            </>
          )}

          {showReason && showPostPinLoading && (
            <ButtonAnchoredLoadingBox topPct={sliceTopPct(43.8, 1527, 0, topSliceH)} />
          )}
        </PngSlice>

        {/* When Reason is hidden: exact "⊕ Add Reason +" strip + bottom PNG slice of original Send Money button */}
        {!showReason && (
          <>
            <div className="w-full bg-[#eeeeee] flex justify-center">
              <div
                style={{ width: '92.639%', marginLeft: '-0.14%' }}
                className="bg-[#f7f2fa] px-[1.4cqw] pt-[1.2cqw] pb-[2.2cqw]"
              >
                <button
                  type="button"
                  onClick={() => setShowReason(true)}
                  className="inline-flex items-center gap-[1.8cqw] text-[#8c288e] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer bg-transparent border-0 outline-none py-[0.6cqw]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    style={{ width: '4.6cqw', height: '4.6cqw' }}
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
                  <span style={{ fontSize: '2.95cqw', fontWeight: 400 }}>
                    Add Reason +
                  </span>
                </button>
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
                onClick={triggerLoadingPreview}
                style={{
                  position: 'absolute',
                  top: sliceTopPct(44.3, 1527, 665, 155),
                  left: '8.0%',
                  width: '84.0%',
                  height: sliceHeightPct(5.2, 1527, 155),
                }}
                aria-label="Preview Loading on Send Money Button"
                className="cursor-pointer bg-transparent border-0 outline-none z-20 rounded-2xl"
              />
              {showPostPinLoading && (
                <ButtonAnchoredLoadingBox topPct={sliceTopPct(43.8, 1527, 665, 155)} />
              )}
            </PngSlice>
          </>
        )}

        {/* Recent Transfers Section (Max 2, 24h auto-reset -> Empty recent records) */}
        <PreviewRecentList
          items={cbeRecent}
          onSelect={handleSelectRecent}
          onDelete={handleDeleteRecent}
        />
      </div>
    );
  };

  const renderPhoneTransferPreview = () => {
    const topSliceH = showReason ? 800 : 492;
    const phoneRecent = getActiveRecentItems('phone');
    return (
      <div className="min-h-full w-full flex flex-col bg-[#eeeeee]">
        <PngSlice
          src="/screens/screen_send_money_phone.png"
          alt="Send Money Phone"
          naturalWidth={720}
          naturalHeight={1527}
          sliceY={0}
          sliceHeight={topSliceH}
        >
          <button
            type="button"
            onClick={() => setActiveTab('change_language')}
            style={{
              position: 'absolute',
              top: sliceTopPct(1.2, 1527, 0, topSliceH),
              left: '91.0%',
              width: '8.0%',
              height: sliceHeightPct(5.2, 1527, topSliceH),
            }}
            aria-label="Change Language"
            className="cursor-pointer bg-[#8d288e] border-0 outline-none z-30 flex items-center justify-center rounded-lg"
          >
            <span
              style={{ fontSize: '2.35cqw', fontWeight: 600 }}
              className="text-white leading-none"
            >
              {appLang === 'am' ? 'አማ' : 'EN'}
            </span>
          </button>

          <input
            type="tel"
            maxLength={10}
            value={phoneNum}
            onChange={(e) => setPhoneNum(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="Receivers Phone"
            style={{
              position: 'absolute',
              top: sliceTopPct(12.9, 1527, 0, topSliceH),
              left: '21.4%',
              width: '59.7%',
              height: sliceHeightPct(5.4, 1527, topSliceH),
              fontSize: '2.68cqw',
            }}
            className="z-20 bg-transparent text-[#262626] outline-none px-1 placeholder:text-[#7c7784]"
          />

          {phoneName && (
            <div
              style={{
                position: 'absolute',
                top: sliceTopPct(19.2, 1527, 0, topSliceH),
                left: '5.0%',
                width: '90.0%',
                height: sliceHeightPct(2.4, 1527, topSliceH),
                fontSize: '2.85cqw',
                fontWeight: 500,
              }}
              className="flex items-center justify-center text-center text-[#18181b] z-20 pointer-events-none"
            >
              {phoneName}
            </div>
          )}

          <input
            type="text"
            inputMode="decimal"
            value={phoneAmt}
            onChange={(e) => setPhoneAmt(e.target.value.replace(/[^0-9.]/g, ''))}
            placeholder="Amount"
            style={{
              position: 'absolute',
              top: sliceTopPct(25.1, 1527, 0, topSliceH),
              left: '21.0%',
              width: '60.5%',
              height: sliceHeightPct(5.4, 1527, topSliceH),
              fontSize: '2.68cqw',
            }}
            className="z-20 bg-transparent text-[#262626] outline-none px-1 placeholder:text-[#7c7784]"
          />

          {showReason && (
            <>
              <button
                type="button"
                onClick={() => setShowReason(false)}
                title="Click to hide Reason"
                style={{
                  position: 'absolute',
                  top: sliceTopPct(32.8, 1527, 0, topSliceH),
                  left: '7.5%',
                  width: '22.0%',
                  height: sliceHeightPct(2.6, 1527, topSliceH),
                }}
                aria-label="Hide Reason"
                className="cursor-pointer bg-transparent border-0 outline-none z-30"
              />
              <input
                type="text"
                value={phoneReason}
                onChange={(e) => setPhoneReason(e.target.value)}
                placeholder="Reason"
                style={{
                  position: 'absolute',
                  top: sliceTopPct(35.2, 1527, 0, topSliceH),
                  left: '21.0%',
                  width: '69.5%',
                  height: sliceHeightPct(5.4, 1527, topSliceH),
                  fontSize: '2.68cqw',
                }}
                className="z-20 bg-transparent text-[#262626] outline-none px-1 placeholder:text-[#7c7784]"
              />
            </>
          )}

          {showReason && showPostPinLoading && (
            <ButtonAnchoredLoadingBox topPct={sliceTopPct(43.0, 1527, 0, topSliceH)} />
          )}
        </PngSlice>

        {!showReason && (
          <>
            <div className="w-full bg-[#eeeeee] flex justify-center">
              <div
                style={{ width: '92.639%', marginLeft: '-0.14%' }}
                className="bg-[#f7f2fa] px-[1.4cqw] pt-[1.2cqw] pb-[2.2cqw]"
              >
                <button
                  type="button"
                  onClick={() => setShowReason(true)}
                  className="inline-flex items-center gap-[1.8cqw] text-[#8c288e] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer bg-transparent border-0 outline-none py-[0.6cqw]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    style={{ width: '4.6cqw', height: '4.6cqw' }}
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
                  <span style={{ fontSize: '2.95cqw', fontWeight: 400 }}>
                    Add Reason +
                  </span>
                </button>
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
                onClick={triggerLoadingPreview}
                style={{
                  position: 'absolute',
                  top: sliceTopPct(43.5, 1527, 650, 150),
                  left: '9.2%',
                  width: '81.5%',
                  height: sliceHeightPct(5.2, 1527, 150),
                }}
                aria-label="Preview Loading on Send Money Button"
                className="cursor-pointer bg-transparent border-0 outline-none z-20 rounded-2xl"
              />
              {showPostPinLoading && (
                <ButtonAnchoredLoadingBox topPct={sliceTopPct(43.0, 1527, 650, 150)} />
              )}
            </PngSlice>
          </>
        )}

        <PreviewRecentList
          items={phoneRecent}
          onSelect={handleSelectRecent}
          onDelete={handleDeleteRecent}
        />
      </div>
    );
  };

  const renderBankTransferPreview = () => {
    const topSliceH = showReason ? 905 : 632;
    const bankRecent = getActiveRecentItems('bank');
    return (
      <div className="min-h-full w-full flex flex-col bg-[#eeeeee]">
        <PngSlice
          src="/assets/banks/screen_bank_transfer_base.png"
          alt="Bank Transfer"
          naturalWidth={720}
          naturalHeight={1527}
          sliceY={0}
          sliceHeight={topSliceH}
        >
          <button
            type="button"
            onClick={() => setActiveTab('change_language')}
            style={{
              position: 'absolute',
              top: sliceTopPct(0.8, 1527, 0, topSliceH),
              left: '91.0%',
              width: '8.0%',
              height: sliceHeightPct(5.2, 1527, topSliceH),
            }}
            aria-label="Change Language"
            className="cursor-pointer bg-[#8d288e] border-0 outline-none z-30 flex items-center justify-center rounded-lg"
          >
            <span
              style={{ fontSize: '2.35cqw', fontWeight: 600 }}
              className="text-white leading-none"
            >
              {appLang === 'am' ? 'አማ' : 'EN'}
            </span>
          </button>

          <input
            type="text"
            inputMode="numeric"
            value={bankAcc}
            onChange={(e) => setBankAcc(e.target.value)}
            placeholder="Bank Account"
            style={{
              position: 'absolute',
              top: sliceTopPct(23.0, 1527, 0, topSliceH),
              left: '21.5%',
              width: '69.0%',
              height: sliceHeightPct(5.8, 1527, topSliceH),
              fontSize: '2.55cqw',
            }}
            className="z-20 bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-1"
          />

          {bankName && (
            <div
              style={{
                position: 'absolute',
                top: sliceTopPct(29.6, 1527, 0, topSliceH),
                left: '5.0%',
                width: '90.0%',
                height: sliceHeightPct(2.4, 1527, topSliceH),
                fontSize: '2.85cqw',
                fontWeight: 500,
              }}
              className="flex items-center justify-center text-center text-[#18181b] z-20 pointer-events-none"
            >
              {bankName}
            </div>
          )}

          <input
            type="text"
            inputMode="decimal"
            value={bankAmt}
            onChange={(e) => setBankAmt(e.target.value)}
            placeholder="Amount"
            style={{
              position: 'absolute',
              top: sliceTopPct(34.0, 1527, 0, topSliceH),
              left: '21.5%',
              width: '60.0%',
              height: sliceHeightPct(5.8, 1527, topSliceH),
              fontSize: '2.55cqw',
            }}
            className="z-20 bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-1"
          />

          {showReason && (
            <>
              <button
                type="button"
                onClick={() => setShowReason(false)}
                title="Click to hide Reason"
                style={{
                  position: 'absolute',
                  top: sliceTopPct(41.8, 1527, 0, topSliceH),
                  left: '7.5%',
                  width: '22.0%',
                  height: sliceHeightPct(2.6, 1527, topSliceH),
                }}
                aria-label="Hide Reason"
                className="cursor-pointer bg-transparent border-0 outline-none z-30"
              />
              <input
                type="text"
                value={bankReason}
                onChange={(e) => setBankReason(e.target.value)}
                placeholder="Reason"
                style={{
                  position: 'absolute',
                  top: sliceTopPct(44.8, 1527, 0, topSliceH),
                  left: '21.5%',
                  width: '69.0%',
                  height: sliceHeightPct(5.8, 1527, topSliceH),
                  fontSize: '2.55cqw',
                }}
                className="z-20 bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-1"
              />
            </>
          )}

          {showReason && showPostPinLoading && (
            <ButtonAnchoredLoadingBox topPct={sliceTopPct(51.0, 1527, 0, topSliceH)} />
          )}
        </PngSlice>

        {!showReason && (
          <>
            <div className="w-full bg-[#eeeeee] flex justify-center">
              <div
                style={{ width: '94.861%' }}
                className="bg-white px-[2.4cqw] pt-[1.0cqw] pb-[2.2cqw]"
              >
                <button
                  type="button"
                  onClick={() => setShowReason(true)}
                  className="inline-flex items-center gap-[1.8cqw] text-[#8c288e] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer bg-transparent border-0 outline-none py-[0.6cqw]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    style={{ width: '4.6cqw', height: '4.6cqw' }}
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
                  <span style={{ fontSize: '2.95cqw', fontWeight: 400 }}>
                    Add Reason +
                  </span>
                </button>
              </div>
            </div>

            <PngSlice
              src="/assets/banks/screen_bank_transfer_base.png"
              alt="Bank Transfer Button"
              naturalWidth={720}
              naturalHeight={1527}
              sliceY={772}
              sliceHeight={130}
            >
              <button
                type="button"
                onClick={triggerLoadingPreview}
                style={{
                  position: 'absolute',
                  top: sliceTopPct(51.5, 1527, 772, 130),
                  left: '8.0%',
                  width: '84.0%',
                  height: sliceHeightPct(5.5, 1527, 130),
                }}
                aria-label="Preview Loading on Bank Transfer Button"
                className="cursor-pointer bg-transparent border-0 outline-none z-20 rounded-2xl"
              />
              {showPostPinLoading && (
                <ButtonAnchoredLoadingBox topPct={sliceTopPct(51.0, 1527, 772, 130)} />
              )}
            </PngSlice>
          </>
        )}

        <PreviewRecentList
          items={bankRecent}
          onSelect={handleSelectRecent}
          onDelete={handleDeleteRecent}
        />
      </div>
    );
  };

  const renderWalletTransferPreview = () => {
    const topSliceH = showReason ? 740 : 510;
    const walletRecent = getActiveRecentItems('wallet');
    return (
      <div className="min-h-full w-full flex flex-col bg-[#eeeeee]">
        <PngSlice
          src="/assets/wallets/screen_wallet_transfer_base_clean.png"
          alt="Wallet Transfer"
          naturalWidth={604}
          naturalHeight={1280}
          sliceY={0}
          sliceHeight={topSliceH}
        >
          <button
            type="button"
            onClick={() => setActiveTab('change_language')}
            style={{
              position: 'absolute',
              top: sliceTopPct(0.8, 1280, 0, topSliceH),
              left: '91.0%',
              width: '8.0%',
              height: sliceHeightPct(5.2, 1280, topSliceH),
            }}
            aria-label="Change Language"
            className="cursor-pointer bg-[#8d288e] border-0 outline-none z-30 flex items-center justify-center rounded-lg"
          >
            <span
              style={{ fontSize: '2.35cqw', fontWeight: 600 }}
              className="text-white leading-none"
            >
              {appLang === 'am' ? 'አማ' : 'EN'}
            </span>
          </button>

          <input
            type="text"
            inputMode="numeric"
            value={walletAcc}
            onChange={(e) => setWalletAcc(e.target.value)}
            placeholder="Wallet Account"
            style={{
              position: 'absolute',
              top: sliceTopPct(22.66, 1280, 0, topSliceH),
              left: '23.51%',
              width: '65.56%',
              height: sliceHeightPct(5.0, 1280, topSliceH),
              fontSize: '2.55cqw',
            }}
            className="z-20 bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-0"
          />

          {walletName && (
            <div
              style={{
                position: 'absolute',
                top: sliceTopPct(28.8, 1280, 0, topSliceH),
                left: '5.0%',
                width: '90.0%',
                height: sliceHeightPct(2.8, 1280, topSliceH),
                fontSize: '2.85cqw',
                fontWeight: 500,
              }}
              className="flex items-center justify-center text-center text-[#18181b] z-20 pointer-events-none"
            >
              {walletName}
            </div>
          )}

          <input
            type="text"
            inputMode="decimal"
            value={walletAmt}
            onChange={(e) => setWalletAmt(e.target.value)}
            placeholder="Amount"
            style={{
              position: 'absolute',
              top: sliceTopPct(33.59, 1280, 0, topSliceH),
              left: '23.51%',
              width: '57.12%',
              height: sliceHeightPct(5.0, 1280, topSliceH),
              fontSize: '2.55cqw',
            }}
            className="z-20 bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-0"
          />

          {showReason && (
            <>
              <button
                type="button"
                onClick={() => setShowReason(false)}
                title="Click to hide Reason"
                style={{
                  position: 'absolute',
                  top: sliceTopPct(40.2, 1280, 0, topSliceH),
                  left: '7.5%',
                  width: '22.0%',
                  height: sliceHeightPct(2.6, 1280, topSliceH),
                }}
                aria-label="Hide Reason"
                className="cursor-pointer bg-transparent border-0 outline-none z-30"
              />
              <input
                type="text"
                value={walletReason}
                onChange={(e) => setWalletReason(e.target.value)}
                placeholder="Reason"
                style={{
                  position: 'absolute',
                  top: sliceTopPct(42.97, 1280, 0, topSliceH),
                  left: '23.51%',
                  width: '65.56%',
                  height: sliceHeightPct(5.0, 1280, topSliceH),
                  fontSize: '2.55cqw',
                }}
                className="z-20 bg-transparent border-none outline-none text-[#1c1b1f] placeholder:text-[#8c8291] px-0"
              />
            </>
          )}

          {showReason && showPostPinLoading && (
            <ButtonAnchoredLoadingBox topPct={sliceTopPct(50.0, 1280, 0, topSliceH)} />
          )}
        </PngSlice>

        {!showReason && (
          <>
            <div className="w-full bg-[#eeeeee] flex justify-center">
              <div
                style={{ width: '94.7%' }}
                className="bg-[#f7f2fa] px-[2.4cqw] pt-[1.0cqw] pb-[2.2cqw]"
              >
                <button
                  type="button"
                  onClick={() => setShowReason(true)}
                  className="inline-flex items-center gap-[1.8cqw] text-[#8c288e] hover:opacity-80 active:scale-[0.98] transition-all cursor-pointer bg-transparent border-0 outline-none py-[0.6cqw]"
                >
                  <svg
                    viewBox="0 0 24 24"
                    style={{ width: '4.6cqw', height: '4.6cqw' }}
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
                  <span style={{ fontSize: '2.95cqw', fontWeight: 400 }}>
                    Add Reason +
                  </span>
                </button>
              </div>
            </div>

            <PngSlice
              src="/assets/wallets/screen_wallet_transfer_base_clean.png"
              alt="Wallet Transfer Button"
              naturalWidth={604}
              naturalHeight={1280}
              sliceY={628}
              sliceHeight={112}
            >
              <button
                type="button"
                onClick={triggerLoadingPreview}
                style={{
                  position: 'absolute',
                  top: sliceTopPct(50.31, 1280, 628, 112),
                  left: '7.95%',
                  width: '84.11%',
                  height: sliceHeightPct(5.31, 1280, 112),
                }}
                aria-label="Preview Loading on Wallet Transfer Button"
                className="cursor-pointer bg-transparent border-0 outline-none z-20 rounded-2xl"
              />
              {showPostPinLoading && (
                <ButtonAnchoredLoadingBox topPct={sliceTopPct(50.0, 1280, 628, 112)} />
              )}
            </PngSlice>
          </>
        )}

        <PreviewRecentList
          items={walletRecent}
          onSelect={handleSelectRecent}
          onDelete={handleDeleteRecent}
        />
      </div>
    );
  };

  return (
    <div className="min-h-screen w-full bg-[#111115] text-white flex flex-col items-center justify-center p-3 sm:p-5 select-none">
      {/* Studio Controls Outside Phone Frame */}
      <div className="w-full max-w-[420px] space-y-2 mb-3">
        <div className="grid grid-cols-3 gap-1.5 bg-[#1e1e26] border border-white/10 rounded-xl p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('transfer')}
            className={`py-2 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'transfer'
                ? 'bg-[#8d288e] text-white shadow-sm'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            Transfer + Recent
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('change_language')}
            className={`py-2 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'change_language'
                ? 'bg-[#8d288e] text-white shadow-sm'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            Change Language
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('login_language');
              setLoginLangMenuOpen(true);
            }}
            className={`py-2 px-2 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
              activeTab === 'login_language'
                ? 'bg-[#8d288e] text-white shadow-sm'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            Login Lang Menu
          </button>
        </div>

        {activeTab === 'transfer' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-1.5 bg-[#1e1e26] border border-white/10 rounded-xl p-1.5">
              {(
                [
                  { id: 'cbe', label: 'CBE Send' },
                  { id: 'phone', label: 'Send Phone' },
                  { id: 'bank', label: 'Other Bank' },
                  { id: 'wallet', label: 'Other Wallet' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setTransferKind(opt.id);
                    setShowReason(false);
                    setShowPostPinLoading(false);
                  }}
                  className={`flex-1 py-1.5 px-1.5 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                    transferKind === opt.id
                      ? 'bg-white/15 text-white'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-[#1e1e26] border border-white/10 rounded-xl p-1.5">
              <button
                type="button"
                onClick={() => {
                  setSimulatedAgeMs(0);
                  setRecentByKind(INITIAL_SAMPLE_RECENT);
                }}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                  simulatedAgeMs === 0
                    ? 'bg-[#8d288e] text-white'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                Recent (2 Max)
              </button>
              <button
                type="button"
                onClick={() => setSimulatedAgeMs(TWENTY_FOUR_HOURS_MS + 1000)}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                  simulatedAgeMs > 0
                    ? 'bg-[#8d288e] text-white'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                After 24h (Empty)
              </button>
              <button
                type="button"
                onClick={() => {
                  if (loadingTimerRef.current) clearTimeout(loadingTimerRef.current);
                  setShowPostPinLoading((p) => !p);
                }}
                className={`py-1.5 px-2 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                  showPostPinLoading
                    ? 'bg-[#f2cd18] text-[#1c1b1f]'
                    : 'text-gray-300 hover:text-white'
                }`}
              >
                {showPostPinLoading ? 'Hide Loading' : 'Loading on Btn'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Phone Container (Exact 720:1527 CBEBirr Ratio) */}
      <div
        className="relative w-full max-w-[420px] rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-[#eeeeee]"
        style={{ aspectRatio: '720 / 1527', containerType: 'inline-size' }}
      >
        {activeTab === 'transfer' && (
          <div
            className="w-full h-full overflow-y-auto overflow-x-hidden"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {transferKind === 'cbe' && renderCbeTransferPreview()}
            {transferKind === 'phone' && renderPhoneTransferPreview()}
            {transferKind === 'bank' && renderBankTransferPreview()}
            {transferKind === 'wallet' && renderWalletTransferPreview()}
          </div>
        )}

        {activeTab === 'change_language' && (
          <ChangeLanguageScreen
            currentLang={appLang}
            onSelectLang={(lang) => {
              setAppLang(lang);
              setActiveTab('transfer');
            }}
            onBack={() => setActiveTab('transfer')}
          />
        )}

        {activeTab === 'login_language' && (
          <div
            className="w-full h-full overflow-y-auto overflow-x-hidden bg-[#e7e7e8] relative"
            onClick={() => {
              if (loginLangMenuOpen) setLoginLangMenuOpen(false);
            }}
          >
            <div className="w-full min-h-full flex flex-col justify-between">
              <PngSlice
                src="/screens/screen_2_phone_clean.png"
                alt="CBEBirr Phone Login Language Preview"
                naturalWidth={720}
                naturalHeight={1527}
                sliceY={0}
                sliceHeight={1065}
              >
                {/* Top-Left "English v" / "Amharic ^" interactive trigger matching screen_2_phone_clean.png */}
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
                  className="cursor-pointer bg-[#ebeaed] border-0 outline-none flex items-center gap-[5cqw] px-[1.2cqw] z-30 rounded-lg"
                >
                  <span
                    style={{ fontSize: '2.95cqw', fontWeight: 500 }}
                    className="text-[#8b278e] leading-none"
                  >
                    {appLang === 'am' ? 'Amharic' : 'English'}
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    style={{ width: '3.2cqw', height: '3.2cqw' }}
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

                {/* Speech-Bubble Dropdown Popover (Matches IMG_20261203_145000_590_46a453f9.jpg 1:1) */}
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
                    {/* Upward Speech Bubble Pointer Triangle */}
                    <div
                      style={{
                        marginLeft: '16.5%',
                        width: 0,
                        height: 0,
                        borderLeft: '2.2cqw solid transparent',
                        borderRight: '2.2cqw solid transparent',
                        borderBottom: '3.2cqw solid #ffffff',
                      }}
                    />
                    <div className="w-full bg-white rounded-[2.4cqw] shadow-[0_6px_24px_rgba(0,0,0,0.12)] py-[1.8cqw] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => {
                          setAppLang('en');
                          setLoginLangMenuOpen(false);
                        }}
                        style={{ fontSize: '2.95cqw', fontWeight: 400 }}
                        className={`w-full text-left px-[5.0cqw] py-[2.8cqw] transition-colors cursor-pointer bg-transparent border-0 outline-none hover:bg-[#f7f2fa] ${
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
                        style={{ fontSize: '2.95cqw', fontWeight: 400 }}
                        className={`w-full text-left px-[5.0cqw] py-[2.8cqw] transition-colors cursor-pointer bg-transparent border-0 outline-none hover:bg-[#f7f2fa] ${
                          appLang === 'am' ? 'text-[#8b278e] font-medium' : 'text-[#262626]'
                        }`}
                      >
                        Amharic
                      </button>
                    </div>
                  </div>
                )}
              </PngSlice>

              <div
                className="flex-1 min-h-0 w-full"
                style={{ background: 'linear-gradient(180deg, #e9e9ea 0%, #e7e7e8 100%)' }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
