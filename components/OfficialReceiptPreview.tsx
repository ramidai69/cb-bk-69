'use client';

import React, { useEffect, useState } from 'react';
import { generateMatchedSquareQrDataUrl } from '@/lib/styled-qr';
import { getShortQrBaseUrl } from '@/lib/sms-webhook';
import OfficialReceiptDocumentSvg from './OfficialReceiptDocumentSvg';
import PinchZoomContainer from './PinchZoomContainer';

type WeightPresetKey = 'regular-matched' | 'medium-matched' | 'semibold-matched' | 'bold-matched';
type SoftnessKey = 'subtle' | 'medium' | 'light' | 'off';
type SampleAmountKey = 'real-1' | 'wallet-250' | 'large-birr';

interface WeightPreset {
  key: WeightPresetKey;
  label: string;
  desc: string;
  bodyWeight: string;
  inkColor: string;
}

interface SoftnessPreset {
  key: SoftnessKey;
  label: string;
  stdDeviation: number;
}

const WEIGHT_PRESETS: WeightPreset[] = [
  {
    key: 'regular-matched',
    label: 'PNG Match (400)',
    desc: 'Matches CBE receipt PNG weight (400 body + 700 section titles)',
    bodyWeight: '400',
    inkColor: '#222222',
  },
  {
    key: 'medium-matched',
    label: 'Medium (500)',
    desc: 'Slightly darker 500 body + 700 section titles',
    bodyWeight: '500',
    inkColor: '#1a1a1a',
  },
  {
    key: 'semibold-matched',
    label: 'SemiBold (600)',
    desc: '600 body + 700 section titles',
    bodyWeight: '600',
    inkColor: '#161616',
  },
  {
    key: 'bold-matched',
    label: 'Bold (700)',
    desc: 'Full 700 weight across body and headings',
    bodyWeight: '700',
    inkColor: '#141414',
  },
];

const SOFTNESS_PRESETS: SoftnessPreset[] = [
  { key: 'subtle', label: 'PNG Soft (0.28)', stdDeviation: 0.28 },
  { key: 'medium', label: 'Softer (0.38)', stdDeviation: 0.38 },
  { key: 'light', label: 'Light (0.16)', stdDeviation: 0.16 },
  { key: 'off', label: 'Sharp (0)', stdDeviation: 0 },
];

const SAMPLES: Record<
  SampleAmountKey,
  {
    label: string;
    ref: string;
    orderId: string;
    amt: string;
    user: string;
    acc: string;
    creditAccount: string;
    receiverName: string;
    date: string;
    serviceCharge: string;
    vat: string;
    tip: string;
    totalPaid: string;
    words: string;
    reason: string;
    status: string;
    referenceVal: string;
    channel: string;
  }
> = {
  'real-1': {
    label: '1.01 ETB (Real Receipt Match)',
    ref: 'DL701XZ7HKC',
    orderId: 'DL701XZ7HKC',
    amt: '1.01',
    user: 'abdu siraj siraj',
    acc: '0965848508',
    creditAccount: '0965848508 - Coopay E Birr',
    receiverName: 'Abdu Siraj Seid',
    date: '2026-12-07 15:18',
    serviceCharge: '0.01',
    vat: '0.00',
    tip: '0.00',
    totalPaid: '1.01',
    words: 'One ETB and One Cents .',
    reason: 'Customer transfer to other banks via IPS',
    status: 'Completed',
    referenceVal: '',
    channel: 'API',
  },
  'wallet-250': {
    label: '250.00 ETB (Wallet)',
    ref: 'DL701XZ7HKC',
    orderId: 'DL701XZ7HKC',
    amt: '250.00',
    user: 'ABEBE KEBEDE',
    acc: '0911223344',
    creditAccount: '0912345678 - Customer E-money Account',
    receiverName: 'TEST CUSTOMER',
    date: '2026-12-07 16:05',
    serviceCharge: '1.25',
    vat: '0.19',
    tip: '0.00',
    totalPaid: '251.44',
    words: 'Two Hundred Fifty ETB and zero Cents .',
    reason: 'Wallet Transfer',
    status: 'Completed',
    referenceVal: '',
    channel: 'API',
  },
  'large-birr': {
    label: '125,450.75 ETB (Bizu Birr)',
    ref: 'FT26336K8M2P',
    orderId: 'FT26336K8M2P',
    amt: '125450.75',
    user: 'AYMEN NIGATU YIMAM',
    acc: '0959754788',
    creditAccount: '1000482910384 - CBE Bank Account',
    receiverName: 'ABEBE KEBEDE TESEMA',
    date: '2026-12-02 14:35',
    serviceCharge: '627.25',
    vat: '94.09',
    tip: '0.00',
    totalPaid: '126172.09',
    words: 'One Hundred Twenty Five Thousand Four Hundred Fifty ETB and Seventy Five Cents .',
    reason: 'Customer transfer to CBE account',
    status: 'Completed',
    referenceVal: '',
    channel: 'API',
  },
};

export default function OfficialReceiptPreview() {
  const [weightKey, setWeightKey] = useState<WeightPresetKey>('bold-matched');
  const [softnessKey, setSoftnessKey] = useState<SoftnessKey>('subtle');
  const [sampleKey, setSampleKey] = useState<SampleAmountKey>('real-1');
  const [squareQrUrl, setSquareQrUrl] = useState<string>('');

  const preset = WEIGHT_PRESETS.find((p) => p.key === weightKey) || WEIGHT_PRESETS[0];
  const softness = SOFTNESS_PRESETS.find((s) => s.key === softnessKey) || SOFTNESS_PRESETS[0];
  const sample = SAMPLES[sampleKey];

  useEffect(() => {
    let active = true;
    const qrTarget = `${getShortQrBaseUrl()}/r/${encodeURIComponent(sample.ref)}`;
    generateMatchedSquareQrDataUrl(qrTarget, 240)
      .then((dataUrl) => {
        if (active) setSquareQrUrl(dataUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sample.ref]);

  return (
    <div
      className="w-full h-full min-h-screen bg-[#f0f2f5] text-slate-800 select-none flex flex-col items-center overflow-y-auto overflow-x-hidden pb-6"
      style={{ WebkitTextSizeAdjust: '100%', textSizeAdjust: '100%' }}
    >
      {/* Preview Controls */}
      <div className="w-full max-w-[480px] px-2 pt-3 pb-2 shrink-0 z-30">
        <div className="bg-white/95 backdrop-blur border border-slate-200 rounded-xl shadow-sm p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#6b1d6b]">
              Receipt PNG Alignment Preview
            </span>
            <span className="text-[10px] font-medium text-slate-500">
              Pinch to zoom &amp; compare
            </span>
          </div>

          {/* Sample Amount Toggle */}
          <div className="grid grid-cols-3 gap-1.5">
            {(['real-1', 'wallet-250', 'large-birr'] as SampleAmountKey[]).map((key) => {
              const active = sampleKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSampleKey(key)}
                  className={`px-2 py-1.5 rounded-lg text-[10.5px] font-semibold border transition-all text-center cursor-pointer ${
                    active
                      ? 'bg-emerald-700 text-white border-emerald-700 shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {SAMPLES[key].label}
                </button>
              );
            })}
          </div>

          {/* Font Weight Presets */}
          <div className="grid grid-cols-2 gap-1.5">
            {WEIGHT_PRESETS.map((item) => {
              const active = item.key === weightKey;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setWeightKey(item.key)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-all text-left cursor-pointer ${
                    active
                      ? 'bg-[#6b1d6b] text-white border-[#6b1d6b] shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* PNG Softness Presets */}
          <div className="grid grid-cols-4 gap-1">
            {SOFTNESS_PRESETS.map((item) => {
              const active = item.key === softnessKey;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setSoftnessKey(item.key)}
                  className={`px-1.5 py-1 rounded-md text-[10px] font-semibold border transition-all text-center cursor-pointer ${
                    active
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <p className="text-[10.5px] text-slate-600">{preset.desc}</p>
        </div>
      </div>

      {/* Exact Official Receipt Canvas with Pinch-to-Zoom */}
      <PinchZoomContainer
        resetKey={`${weightKey}-${softnessKey}-${sampleKey}`}
        className="w-full flex-1 flex flex-col items-center justify-start px-2 sm:px-4"
        contentClassName="w-full max-w-[440px] sm:max-w-[480px] bg-white shadow-2xl rounded-lg border border-slate-300/80 overflow-hidden font-sans relative"
      >
        <OfficialReceiptDocumentSvg
          id="official-vat-receipt-preview-svg"
          customerName={sample.user}
          debitAccount={`${sample.acc} - ${sample.user}`}
          creditAccount={sample.creditAccount}
          receiverName={sample.receiverName}
          orderId={sample.orderId}
          receiptNumber={sample.ref}
          transactionDate={sample.date}
          amount={sample.amt}
          serviceCharge={sample.serviceCharge}
          disasterContribution="0.00"
          vat={sample.vat}
          tip={sample.tip}
          totalPaidAmount={sample.totalPaid}
          totalAmountInWords={sample.words}
          paymentReason={sample.reason}
          paymentChannel={sample.channel}
          transactionStatus={sample.status}
          referenceVal={sample.referenceVal}
          qrDataUrl={squareQrUrl}
          fontWeight={preset.bodyWeight}
          inkColor={preset.inkColor}
          softnessStdDev={softness.stdDeviation}
        />
      </PinchZoomContainer>
    </div>
  );
}
