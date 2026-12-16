'use client';

import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Monitor,
  Smartphone,
} from 'lucide-react';
import OfficialReceiptDocumentSvg from './OfficialReceiptDocumentSvg';

type ModeKey = 'sliced-fit' | 'current-stretch';
type DevicePresetKey = 'short-phone' | 'user-phone' | 'tall-phone' | 'web-wide';

interface DevicePreset {
  key: DevicePresetKey;
  label: string;
  sub: string;
  width: number;
  height: number;
}

const DEVICES: DevicePreset[] = [
  { key: 'short-phone', label: 'Short Phone', sub: '16:9', width: 300, height: 533 },
  { key: 'user-phone', label: 'Your Phone', sub: '720×1527', width: 300, height: 636 },
  { key: 'tall-phone', label: 'Tall Phone', sub: '21:9', width: 290, height: 676 },
  { key: 'web-wide', label: 'Web', sub: 'Browser', width: 380, height: 610 },
];

type ScreenDef =
  | {
      id: string;
      name: string;
      kind: 'three-zone';
      src: string;
      w: number;
      h: number;
      topH: number;
      botY: number;
      bg: string;
    }
  | {
      id: string;
      name: string;
      kind: 'center-logo';
      src: string;
      w: number;
      h: number;
      midY: number;
      midH: number;
      bg: string;
    }
  | {
      id: string;
      name: string;
      kind: 'top-only';
      src: string;
      w: number;
      h: number;
      topH: number;
      bg: string;
    }
  | {
      id: string;
      name: string;
      kind: 'composite-home' | 'composite-pay' | 'composite-others' | 'official-receipt';
      src?: string;
    };

const SCREENS: ScreenDef[] = [
  {
    id: 'splash1',
    name: '1. Splash 1',
    kind: 'center-logo',
    src: '/screens/screen_1_splash.png',
    w: 720,
    h: 1527,
    midY: 430,
    midH: 660,
    bg: '#ffffff',
  },
  {
    id: 'splash2',
    name: '2. Splash 2',
    kind: 'center-logo',
    src: '/screens/screen_splash_2.png',
    w: 720,
    h: 1527,
    midY: 660,
    midH: 450,
    bg: '#ffffff',
  },
  {
    id: 'login',
    name: '3. Phone Login',
    kind: 'three-zone',
    src: '/screens/screen_2_phone_clean.png',
    w: 720,
    h: 1527,
    topH: 1085,
    botY: 1320,
    bg: '#e7e7e8',
  },
  {
    id: 'pin',
    name: '4. PIN Screen',
    kind: 'three-zone',
    src: '/screens/screen_3_pin.png',
    w: 720,
    h: 1527,
    topH: 520,
    botY: 920,
    bg: '#ccc9cd',
  },
  {
    id: 'home',
    name: '5. Home',
    kind: 'composite-home',
  },
  {
    id: 'send-cbe',
    name: '6. Send Money (CBE)',
    kind: 'top-only',
    src: '/screens/screen_cbe_send_money_clean.png',
    w: 720,
    h: 1527,
    topH: 830,
    bg: '#eeeeee',
  },
  {
    id: 'send-phone',
    name: '7. Send Money (Phone)',
    kind: 'top-only',
    src: '/screens/screen_send_money_phone.png',
    w: 720,
    h: 1527,
    topH: 800,
    bg: '#eeeeee',
  },
  {
    id: 'send-bank',
    name: '8. Other Banks',
    kind: 'top-only',
    src: '/assets/banks/screen_bank_transfer_base.png',
    w: 720,
    h: 1527,
    topH: 905,
    bg: '#eeeeee',
  },
  {
    id: 'send-wallet',
    name: '9. Other Wallets',
    kind: 'top-only',
    src: '/assets/wallets/screen_wallet_transfer_base_clean.png',
    w: 604,
    h: 1280,
    topH: 740,
    bg: '#eeeeee',
  },
  {
    id: 'transfer-pin',
    name: '10. Transfer PIN',
    kind: 'three-zone',
    src: '/screens/screen_transfer_pin_clean.png',
    w: 720,
    h: 1527,
    topH: 115,
    botY: 710,
    bg: '#ccc9cd',
  },
  {
    id: 'receipt',
    name: '11. Receipt Page',
    kind: 'three-zone',
    src: '/screens/receipt_page.png',
    w: 720,
    h: 1527,
    topH: 1050,
    botY: 1300,
    bg: '#ffffff',
  },
  {
    id: 'official-receipt',
    name: '12. Official Receipt',
    kind: 'official-receipt',
  },
  {
    id: 'tx-detail',
    name: '13. Tx Detail',
    kind: 'top-only',
    src: '/screens/transaction_detail.png',
    w: 720,
    h: 1527,
    topH: 425,
    bg: '#f1eaf2',
  },
  {
    id: 'pay',
    name: '14. Pay Screen',
    kind: 'composite-pay',
  },
  {
    id: 'cbebeje',
    name: '15. CBEBeje',
    kind: 'three-zone',
    src: '/screens/clean/cbe_beje_notext.png',
    w: 720,
    h: 1527,
    topH: 1100,
    botY: 1360,
    bg: '#e0e0e0',
  },
  {
    id: 'mini-apps',
    name: '16. Mini Apps',
    kind: 'three-zone',
    src: '/screens/clean/mini_apps_notext.png',
    w: 720,
    h: 1527,
    topH: 1150,
    botY: 1360,
    bg: '#e0e0e0',
  },
  {
    id: 'others',
    name: '17. Others',
    kind: 'composite-others',
  },
];

function RenderScreenPreview({
  screen,
  mode,
}: {
  screen: ScreenDef;
  mode: ModeKey;
}) {
  if (screen.kind === 'official-receipt') {
    return (
      <div className="w-full h-full bg-[#f0f2f5] overflow-y-auto flex items-center justify-center p-2">
        <div className="w-full bg-white shadow-md rounded overflow-hidden">
          <OfficialReceiptDocumentSvg
            customerName="ENDALE WAKIJIRA GUDETO"
            debitAccount="0931325262 - ENDALE WAKIJIRA GUDETO"
            creditAccount="0987508140 - FRAOL ENDALE WAGARI"
            receiverName="0987508140 - FRAOL ENDALE WAGARI"
            orderId="DG831HZCWFB"
            receiptNumber="DG831HZCWFB"
            transactionDate="2026-07-08 13:52"
            amount="5.00"
            serviceCharge="0.00"
            vat="0.00"
            tip="0.00"
            totalPaidAmount="5.00"
            totalAmountInWords="Five ETB and zero Cents ."
            paymentReason="Send Money"
            fontWeight="700"
            softnessStdDev={0.28}
          />
        </div>
      </div>
    );
  }

  if (screen.kind === 'composite-home') {
    if (mode === 'current-stretch') {
      return (
        <div className="w-full h-full flex flex-col bg-white overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/clean/home_top_bs_rh_notext.png"
            alt="Home Top"
            className="w-full h-[35%] block pointer-events-none"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/clean/white_card_services_notext.png"
            alt="Home Body"
            className="w-full h-[54%] block pointer-events-none"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/home_bottom_nav_notext.png"
            alt="Home Nav"
            className="w-full h-[11%] block pointer-events-none"
          />
        </div>
      );
    }
    return (
      <div className="w-full h-full flex flex-col bg-white overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/clean/home_top_bs_rh_notext.png"
          alt="Home Top"
          className="w-full h-auto shrink-0 block pointer-events-none"
        />
        <div className="flex-1 min-h-0 overflow-y-auto bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/clean/white_card_services_notext.png"
            alt="Home Body"
            className="w-full h-auto block pointer-events-none"
          />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/screens/clean/home_bottom_nav_notext.png"
          alt="Home Nav"
          className="w-full h-auto shrink-0 block pointer-events-none"
        />
      </div>
    );
  }

  if (screen.kind === 'composite-pay') {
    if (mode === 'current-stretch') {
      return (
        <div className="w-full h-full flex flex-col bg-[#eeeeee] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/pay_fixed_top_notext.png"
            alt="Pay Top"
            className="w-full h-[16%] block pointer-events-none"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/pay_middle_scroll_notext.png"
            alt="Pay Body"
            className="w-full h-[73%] block pointer-events-none"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/pay_fixed_bottom_notext.png"
            alt="Pay Bottom"
            className="w-full h-[11%] block pointer-events-none"
          />
        </div>
      );
    }
    return (
      <div className="w-full h-full flex flex-col bg-[#eeeeee] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/screens/clean/pay_fixed_top_notext.png"
          alt="Pay Top"
          className="w-full h-auto shrink-0 block pointer-events-none"
        />
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#eeeeee]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/pay_middle_scroll_notext.png"
            alt="Pay Body"
            className="w-full h-auto block pointer-events-none"
          />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/screens/clean/pay_fixed_bottom_notext.png"
          alt="Pay Bottom"
          className="w-full h-auto shrink-0 block pointer-events-none"
        />
      </div>
    );
  }

  if (screen.kind === 'composite-others') {
    if (mode === 'current-stretch') {
      return (
        <div className="w-full h-full flex flex-col bg-[#eeeeee] overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/others_fixed_top_notext.png"
            alt="Others Top"
            className="w-full h-[22%] block pointer-events-none"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/others_menu_notext.png"
            alt="Others Body"
            className="w-full h-[67%] block pointer-events-none"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/others_fixed_bottom_notext.png"
            alt="Others Bottom"
            className="w-full h-[11%] block pointer-events-none"
          />
        </div>
      );
    }
    return (
      <div className="w-full h-full flex flex-col bg-[#eeeeee] overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/screens/clean/others_fixed_top_notext.png"
          alt="Others Top"
          className="w-full h-auto shrink-0 block pointer-events-none"
        />
        <div className="flex-1 min-h-0 overflow-y-auto bg-[#eeeeee]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/clean/others_menu_notext.png"
            alt="Others Body"
            className="w-full h-auto block pointer-events-none"
          />
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/screens/clean/others_fixed_bottom_notext.png"
          alt="Others Bottom"
          className="w-full h-auto shrink-0 block pointer-events-none"
        />
      </div>
    );
  }

  // Single PNG screen: compare Current Stretch vs Exact-PNG Responsive Fit
  if (mode === 'current-stretch') {
    return (
      <div className="w-full h-full bg-white overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={screen.src}
          alt={screen.name}
          className="w-full h-full block pointer-events-none select-none"
          draggable={false}
        />
      </div>
    );
  }

  if (screen.kind === 'center-logo') {
    return (
      <div
        style={{ backgroundColor: screen.bg }}
        className="w-full h-full flex flex-col justify-between overflow-hidden select-none"
      >
        <div className="flex-1 min-h-0" />
        <svg viewBox={`0 ${screen.midY} ${screen.w} ${screen.midH}`} className="w-full h-auto shrink-0 block pointer-events-none">
          <image href={screen.src} x="0" y="0" width={screen.w} height={screen.h} />
        </svg>
        <div className="flex-1 min-h-0" />
      </div>
    );
  }

  if (screen.kind === 'top-only') {
    return (
      <div
        style={{ backgroundColor: screen.bg }}
        className="w-full h-full flex flex-col overflow-y-auto overflow-x-hidden select-none"
      >
        <svg viewBox={`0 0 ${screen.w} ${screen.topH}`} className="w-full h-auto shrink-0 block pointer-events-none">
          <image href={screen.src} x="0" y="0" width={screen.w} height={screen.h} />
        </svg>
        <div className="flex-1 min-h-0" style={{ backgroundColor: screen.bg }} />
      </div>
    );
  }

  if (screen.kind === 'three-zone') {
    const botH = screen.h - screen.botY;
    return (
      <div
        style={{ backgroundColor: screen.bg }}
        className="w-full h-full flex flex-col justify-between overflow-y-auto overflow-x-hidden select-none"
      >
        <svg viewBox={`0 0 ${screen.w} ${screen.topH}`} className="w-full h-auto shrink-0 block pointer-events-none">
          <image href={screen.src} x="0" y="0" width={screen.w} height={screen.h} />
        </svg>
        <div className="flex-1 min-h-0" style={{ backgroundColor: screen.bg }} />
        <svg viewBox={`0 ${screen.botY} ${screen.w} ${botH}`} className="w-full h-auto shrink-0 block pointer-events-none">
          <image href={screen.src} x="0" y="0" width={screen.w} height={screen.h} />
        </svg>
      </div>
    );
  }

  return null;
}

export default function LayoutArchitecturePreview() {
  const [screenIdx, setScreenIdx] = useState(0);
  const [mode, setMode] = useState<ModeKey>('sliced-fit');
  const [deviceKey, setDeviceKey] = useState<DevicePresetKey>('short-phone');
  const [fullScreenMode, setFullScreenMode] = useState(false);

  const activeScreen = SCREENS[screenIdx] || SCREENS[0];
  const device = DEVICES.find((d) => d.key === deviceKey) || DEVICES[0];

  const goPrev = () => setScreenIdx((i) => (i - 1 + SCREENS.length) % SCREENS.length);
  const goNext = () => setScreenIdx((i) => (i + 1) % SCREENS.length);

  if (fullScreenMode) {
    return (
      <div className="h-[100dvh] w-full bg-black flex items-center justify-center relative overflow-hidden">
        <div className="w-full max-w-[440px] h-full relative overflow-hidden">
          <RenderScreenPreview screen={activeScreen} mode={mode} />
        </div>

        {/* Floating Minimal Navigation & Mode Pill */}
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 bg-black/80 backdrop-blur border border-white/15 px-2.5 py-1.5 rounded-full text-white text-[11px] font-bold shadow-xl max-w-[95vw]">
          <button
            type="button"
            onClick={goPrev}
            className="p-1 rounded-full bg-white/15 cursor-pointer"
            aria-label="Previous Page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="truncate max-w-[125px] px-1">{activeScreen.name}</span>
          <button
            type="button"
            onClick={goNext}
            className="p-1 rounded-full bg-white/15 cursor-pointer"
            aria-label="Next Page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMode((m) => (m === 'sliced-fit' ? 'current-stretch' : 'sliced-fit'))}
            className="px-2 py-0.5 rounded-full bg-[#7a1c7d] shrink-0 cursor-pointer"
          >
            {mode === 'sliced-fit' ? 'Fit ✓' : 'Stretched'}
          </button>
          <button
            type="button"
            onClick={() => setFullScreenMode(false)}
            className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/20 shrink-0 cursor-pointer"
          >
            <Minimize2 className="w-3 h-3" />
            <span>Exit</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full bg-[#eef1f5] text-slate-900 overflow-y-auto overflow-x-hidden px-3 py-3 select-none">
      <div className="w-full max-w-[460px] mx-auto space-y-3 pb-8">
        {/* Controls Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#7a1c7d]">
              All {SCREENS.length} Pages — Same PNG Fit Preview
            </span>
            <button
              type="button"
              onClick={() => setFullScreenMode(true)}
              className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7a1c7d] text-white text-[11px] font-bold cursor-pointer shrink-0"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Full Screen</span>
            </button>
          </div>

          {/* All Pages Horizontal Chip Strip + Prev/Next */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={goPrev}
              className="p-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 cursor-pointer shrink-0"
              aria-label="Previous"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto pb-1">
              {SCREENS.map((s, idx) => {
                const active = idx === screenIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setScreenIdx(idx)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border whitespace-nowrap cursor-pointer shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {s.name}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={goNext}
              className="p-1.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 cursor-pointer shrink-0"
              aria-label="Next"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Fit Mode Toggle */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setMode('sliced-fit')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                mode === 'sliced-fit'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              Same PNG (3-Zone Fit ✓)
            </button>
            <button
              type="button"
              onClick={() => setMode('current-stretch')}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border cursor-pointer ${
                mode === 'current-stretch'
                  ? 'bg-rose-700 text-white border-rose-700'
                  : 'bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              Ahun Yalew (Stretched)
            </button>
          </div>

          {/* Phone Size Switcher */}
          <div className="grid grid-cols-4 gap-1">
            {DEVICES.map((d) => {
              const active = d.key === deviceKey;
              return (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setDeviceKey(d.key)}
                  className={`py-1.5 px-1 rounded-lg border text-center cursor-pointer ${
                    active
                      ? 'bg-[#7a1c7d] text-white border-[#7a1c7d]'
                      : 'bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1 text-[10px] font-bold leading-tight">
                    {d.key === 'web-wide' ? (
                      <Monitor className="w-3 h-3 shrink-0" />
                    ) : (
                      <Smartphone className="w-3 h-3 shrink-0" />
                    )}
                    <span className="truncate">{d.label}</span>
                  </div>
                  <div className={`text-[9px] mt-0.5 ${active ? 'text-white/85' : 'text-slate-500'}`}>
                    {d.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Simulated Phone Container */}
        <div className="flex justify-center">
          <div
            style={{
              width: `${device.width}px`,
              height: `${device.height}px`,
              maxWidth: '100%',
            }}
            className="rounded-[22px] border-[5px] border-slate-900 bg-black shadow-2xl overflow-hidden transition-all duration-200"
          >
            <RenderScreenPreview screen={activeScreen} mode={mode} />
          </div>
        </div>
      </div>
    </div>
  );
}
