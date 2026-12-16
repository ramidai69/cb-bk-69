'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Download, Share2, X } from 'lucide-react';
import { generateMatchedSquareQrDataUrl } from '@/lib/styled-qr';
import { getShortQrBaseUrl } from '@/lib/sms-webhook';
import { amountToWords } from '@/lib/receipt-format';
import { downloadReceiptPdfUniversally } from '@/lib/client-receipt-pdf';
import PinchZoomContainer from './PinchZoomContainer';
import type { OfficialReceiptData, OfficialReceiptProps } from './OfficialReceiptView';

const DEFAULT_DASHEN_REF = 'FT26114DSH88';

export function OfficialDashenReceiptCore({
  data,
  onClose,
  isModal,
}: {
  data: OfficialReceiptData;
  onClose?: () => void;
  isModal?: boolean;
}) {
  const rawRef = (data.ref || '').trim() || DEFAULT_DASHEN_REF;
  const shouldResolveRemote = !(data.amt && data.rec && data.name);

  const [fetchedData, setFetchedData] = useState<Partial<OfficialReceiptData> | null>(null);
  const [isLoadingLive, setIsLoadingLive] = useState<boolean>(!(data.amt && data.rec));
  const [squareQrUrl, setSquareQrUrl] = useState<string>('');
  const [actionToast, setActionToast] = useState<string>('');
  const receiptCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!shouldResolveRemote) return;
    let active = true;

    try {
      const localRaw =
        localStorage.getItem(`dashen_receipt_${rawRef}`) ||
        localStorage.getItem(`cbe_receipt_${rawRef}`) ||
        localStorage.getItem('dashen_receipt_latest');
      if (localRaw) {
        const stored = JSON.parse(localRaw);
        if (stored?.ref) {
          Promise.resolve().then(() => {
            if (!active) return;
            setFetchedData({
              ref: stored.ref,
              orderId: stored.orderId || stored.ref,
              amt: stored.amt,
              rec: stored.rec,
              name: stored.name,
              user: stored.user,
              acc: stored.acc,
              date: stored.date,
              reason: stored.reason,
              bank: stored.bank,
              serviceCharge: stored.serviceCharge,
              vat: stored.vat,
              totalPaid: stored.totalPaidAmount || stored.totalPaid,
            });
            setIsLoadingLive(false);
          });
        }
      }
    } catch {}

    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const isLocalApk =
      typeof window !== 'undefined' &&
      (window.location?.origin?.includes('appassets.androidplatform.net') ||
        window.location?.protocol === 'file:');

    if (isOffline || isLocalApk) {
      Promise.resolve().then(() => {
        if (active) setIsLoadingLive(false);
      });
      return () => {
        active = false;
      };
    }

    fetch(`/api/receipt/get?TID=${encodeURIComponent(rawRef)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((stored) => {
        if (!active || !stored?.ref) return;
        const amtNum = parseFloat(String(stored.amt || '0'));
        if (amtNum > 0 && (stored.rec || stored.name)) {
          setFetchedData({
            ref: stored.ref,
            orderId: stored.orderId || stored.ref,
            amt: stored.amt,
            rec: stored.rec,
            name: stored.name,
            user: stored.user,
            acc: stored.acc,
            date: stored.date,
            reason: stored.reason,
            bank: stored.bank,
            serviceCharge: stored.serviceCharge,
            vat: stored.vat,
            totalPaid: stored.totalPaidAmount || stored.totalPaid,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingLive(false);
      });

    return () => {
      active = false;
    };
  }, [rawRef, shouldResolveRemote]);

  useEffect(() => {
    if (!isModal || typeof window === 'undefined' || !data.ref || !data.amt) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    const cleanAmt = (parseFloat(String(data.amt)) || 10).toFixed(2);
    const payload = JSON.stringify({
      ref: data.ref,
      orderId: data.orderId || data.ref,
      amt: cleanAmt,
      rec: data.rec || '',
      name: data.name || '',
      user: data.user || 'Dashen Bank Customer',
      acc: data.acc || '',
      date: data.date || '',
      reason: data.reason || 'Fund Transfer',
      bank: data.bank || '',
      serviceCharge: data.serviceCharge || '',
      vat: data.vat || '',
      totalPaidAmount: data.totalPaid || cleanAmt,
      status: 'Completed',
      brand: 'dashen',
    });

    const isStaticApk =
      window.location?.origin?.includes('appassets.androidplatform.net') ||
      window.location?.protocol === 'file:';
    const qrBaseOrigin = getShortQrBaseUrl();
    const isSameOrigin = window.location?.origin?.replace(/\/$/, '') === qrBaseOrigin;

    if (!isStaticApk) {
      fetch('/api/receipt/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
      }).catch(() => {});
    }
    if ((isStaticApk || !isSameOrigin) && qrBaseOrigin.startsWith('http')) {
      fetch(`${qrBaseOrigin}/api/receipt/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true,
        mode: 'cors',
      }).catch(() => {});
    }
  }, [
    isModal,
    data.ref,
    data.orderId,
    data.amt,
    data.rec,
    data.name,
    data.user,
    data.acc,
    data.date,
    data.reason,
    data.bank,
    data.serviceCharge,
    data.vat,
    data.totalPaid,
  ]);

  useEffect(() => {
    if (isModal || typeof window === 'undefined') return;
    try {
      document.title = 'Dashen Bank Official Receipt';
    } catch {}
  }, [isModal]);

  const activeRef = data.ref || fetchedData?.ref || DEFAULT_DASHEN_REF;
  const activeOrderId = data.orderId || fetchedData?.orderId || activeRef;
  const activeAmt = data.amt || fetchedData?.amt || '0.00';
  const activeRec = data.rec || fetchedData?.rec || '-';
  const activeName = data.name || fetchedData?.name || 'Beneficiary';
  const activeUser = data.user || fetchedData?.user || 'DASHEN BANK CUSTOMER';
  const activeAcc = data.acc || fetchedData?.acc || '-';
  const activeDate = data.date || fetchedData?.date || '-';
  const activeReason = data.reason || fetchedData?.reason || 'Digital Fund Transfer';
  const rawBank = (data.bank || fetchedData?.bank || '').trim();
  const activeBank =
    !rawBank || /^(all banks|dashen|dashen bank|dashen superapp)$/i.test(rawBank)
      ? 'Dashen Bank S.C.'
      : rawBank;
  const serviceCharge = data.serviceCharge || fetchedData?.serviceCharge || '0.00';
  const vat = data.vat || fetchedData?.vat || '0.00';
  const totalPaid = data.totalPaid || fetchedData?.totalPaid || '';

  const numericAmt = parseFloat(activeAmt) || 0;
  const formattedAmt = numericAmt.toFixed(2);
  const scNum = parseFloat(serviceCharge) || 0;
  const vatNum = parseFloat(vat) || 0;
  const totalNum =
    totalPaid && !isNaN(parseFloat(totalPaid))
      ? parseFloat(totalPaid)
      : +(numericAmt + scNum + vatNum).toFixed(2);

  const finalServiceCharge = scNum.toFixed(2);
  const finalVat = vatNum.toFixed(2);
  const finalTotalPaid = totalNum.toFixed(2);
  const words = amountToWords(numericAmt);

  useEffect(() => {
    let active = true;
    const qrTarget = `${getShortQrBaseUrl()}/r/${encodeURIComponent(activeRef)}?brand=dashen`;
    generateMatchedSquareQrDataUrl(qrTarget, 240)
      .then((url) => {
        if (active) setSquareQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeRef]);

  const notify = (msg: string) => {
    setActionToast(msg);
    setTimeout(() => setActionToast(''), 2800);
  };

  const handleDownloadPdf = async () => {
    await downloadReceiptPdfUniversally(
      {
        ref: activeRef,
        orderId: activeOrderId,
        amt: formattedAmt,
        date: activeDate,
        rec: activeRec,
        name: activeName,
        user: activeUser,
        acc: activeAcc,
        reason: activeReason,
        bank: activeBank,
        serviceCharge: finalServiceCharge,
        vat: finalVat,
        totalPaid: finalTotalPaid,
        brand: 'dashen',
      },
      (msg) => notify(msg)
    );
  };

  const handleShare = async () => {
    const shareUrl = `${getShortQrBaseUrl()}/r/${encodeURIComponent(activeRef)}?brand=dashen`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Dashen Bank Receipt - ${activeRef}`,
          text: `Dashen Bank Transfer Receipt\nRef: ${activeRef}\nAmount: ETB ${formattedAmt}\nTo: ${activeName} (${activeRec})`,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard?.writeText(shareUrl);
        notify('Receipt link copied to clipboard');
      }
    } catch {
      try {
        await navigator.clipboard?.writeText(shareUrl);
        notify('Receipt link copied to clipboard');
      } catch {}
    }
  };

  if (isLoadingLive && !fetchedData) {
    return (
      <div className="w-full min-h-screen flex items-center justify-center bg-[#eef2f7] p-3">
        <div className="w-full max-w-[440px] bg-white shadow-xl rounded-xl border border-slate-200 aspect-[665/912] animate-pulse" />
      </div>
    );
  }

  return (
    <div
      className="w-full min-h-screen bg-[#eef2f7] text-slate-900 select-none relative"
      style={{ WebkitTextSizeAdjust: '100%', textSizeAdjust: '100%' }}
    >
      {isModal && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="fixed top-3 right-3 z-50 p-2 rounded-full bg-[#012169]/85 hover:bg-[#012169] text-white shadow-lg transition-all cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      )}

      {actionToast ? (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#012169] text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-lg">
          {actionToast}
        </div>
      ) : null}

      <PinchZoomContainer
        resetKey={activeRef}
        className="w-full min-h-screen flex flex-col items-center justify-center p-2.5 sm:p-5 overflow-y-auto overflow-x-hidden relative"
        contentClassName="w-full max-w-[460px] flex flex-col gap-3 my-auto"
      >
        <div
          ref={receiptCardRef}
          className="w-full bg-white shadow-2xl rounded-xl border border-slate-200/90 overflow-hidden font-sans"
        >
          {/* Official Header Banner */}
          <div className="bg-gradient-to-br from-[#012169] via-[#062b80] to-[#0A164B] text-white px-5 py-4 relative">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg bg-white p-1.5 flex items-center justify-center shrink-0 shadow-sm">
                  <img
                    src="/dashen-assets/DashenLogo2.png"
                    alt="Dashen Bank"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h1 className="text-[15px] font-bold tracking-wide text-white leading-tight">
                    DASHEN BANK S.C.
                  </h1>
                  <p className="text-[11px] font-medium text-[#F5D061] mt-0.5">
                    Always One Step Ahead!
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-white/75 font-semibold">
                  Official Advice
                </p>
                <p className="text-[11px] font-bold text-white">VAT / E-Receipt</p>
              </div>
            </div>

            <div className="mt-3 pt-2.5 border-t border-white/15 grid grid-cols-2 gap-2 text-[10px] text-white/80">
              <div>TIN: 0000018815 · VAT: 011258</div>
              <div className="text-right">SWIFT: DASHETAA · Addis Ababa</div>
            </div>
          </div>

          {/* Gold accent hairline */}
          <div className="h-1 w-full bg-gradient-to-r from-[#C8962E] via-[#F3D16B] to-[#C8962E]" />

          {/* Status & Reference Row */}
          <div className="px-5 py-3.5 bg-[#f7f9fc] border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-700 font-bold text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Transaction Completed</span>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
                Reference No.
              </div>
              <div className="text-xs font-mono font-bold text-[#012169]">{activeRef}</div>
            </div>
          </div>

          {/* Primary Amount Block */}
          <div className="px-5 py-4 text-center border-b border-dashed border-slate-200">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Transferred Amount
            </div>
            <div className="text-2xl font-extrabold text-[#012169] mt-1 tracking-tight tabular-nums">
              ETB {Number(formattedAmt).toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-slate-500 mt-1">{activeDate}</div>
          </div>

          {/* Transaction Details Table */}
          <div className="px-5 py-4 space-y-2.5 text-[12px]">
            <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
              <span className="text-slate-500 font-medium">Payer Name</span>
              <span className="font-bold text-slate-900 text-right">{activeUser.toUpperCase()}</span>
            </div>
            <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
              <span className="text-slate-500 font-medium">Debit Account</span>
              <span className="font-semibold text-slate-800 text-right font-mono">{activeAcc}</span>
            </div>
            <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
              <span className="text-slate-500 font-medium">Receiver Name</span>
              <span className="font-bold text-slate-900 text-right">{activeName}</span>
            </div>
            <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
              <span className="text-slate-500 font-medium">Credit Account</span>
              <span className="font-semibold text-slate-800 text-right font-mono">{activeRec}</span>
            </div>
            <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
              <span className="text-slate-500 font-medium">Destination Bank</span>
              <span className="font-bold text-[#012169] text-right">{activeBank}</span>
            </div>
            <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
              <span className="text-slate-500 font-medium">Payment Channel</span>
              <span className="font-semibold text-slate-800 text-right">Dashen SuperApp</span>
            </div>
            <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
              <span className="text-slate-500 font-medium">Order ID</span>
              <span className="font-mono text-slate-700 text-right">{activeOrderId}</span>
            </div>
            <div className="flex justify-between gap-4 py-1 border-b border-slate-100">
              <span className="text-slate-500 font-medium">Narrative / Reason</span>
              <span className="font-semibold text-slate-800 text-right">{activeReason}</span>
            </div>
          </div>

          {/* Fee Summary Box */}
          <div className="mx-5 mb-4 rounded-lg bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-[12px]">
            <div className="flex justify-between text-slate-600">
              <span>Principal Amount</span>
              <span className="font-semibold tabular-nums">ETB {formattedAmt}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Service Charge</span>
              <span className="font-semibold tabular-nums">ETB {finalServiceCharge}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>VAT (15%)</span>
              <span className="font-semibold tabular-nums">ETB {finalVat}</span>
            </div>
            <div className="pt-1.5 mt-1 border-t border-slate-200 flex justify-between text-[#012169] font-extrabold text-[13px]">
              <span>Total Debited</span>
              <span className="tabular-nums">ETB {finalTotalPaid}</span>
            </div>
            <div className="pt-1.5 text-[10.5px] text-slate-600 leading-snug">
              <span className="font-semibold text-slate-700">Amount in Words: </span>
              {words}
            </div>
          </div>

          {/* Verification QR & Legal Footer */}
          <div className="px-5 py-4 bg-[#f8fafc] border-t border-slate-200 flex items-center justify-between gap-4">
            <div className="flex-1 text-[10px] text-slate-500 leading-relaxed space-y-1">
              <div className="font-bold text-[#012169] text-[11px]">
                Dashen Bank Digital Verification
              </div>
              <div>
                Scan the QR code to verify this electronic receipt online at any time.
              </div>
              <div className="text-slate-400">
                © 2026 Dashen Bank S.C. All rights reserved.
              </div>
            </div>
            <div className="w-20 h-20 bg-white border border-slate-200 rounded-lg p-1 flex items-center justify-center shrink-0">
              {squareQrUrl ? (
                <img
                  src={squareQrUrl}
                  alt={`QR ${activeRef}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full bg-slate-100 animate-pulse rounded" />
              )}
            </div>
          </div>
        </div>

        {/* Receipt Action Controls */}
        <div className="flex items-center gap-2.5 w-full">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="flex-1 py-2.5 px-4 rounded-lg bg-[#012169] hover:bg-[#0a2f85] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Official PDF</span>
          </button>
          <button
            type="button"
            onClick={handleShare}
            className="py-2.5 px-4 rounded-lg bg-white hover:bg-slate-50 text-[#012169] border border-slate-300 text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>Share</span>
          </button>
        </div>
      </PinchZoomContainer>
    </div>
  );
}

function DashenReceiptSearchParamsWrapper(props: OfficialReceiptProps) {
  const searchParams = useSearchParams();

  const data: OfficialReceiptData = {
    ref: searchParams?.get('TID') || searchParams?.get('ref') || searchParams?.get('tid') || DEFAULT_DASHEN_REF,
    orderId: searchParams?.get('orderId') || '',
    amt: searchParams?.get('amt') || '',
    rec: searchParams?.get('rec') || searchParams?.get('receiverAccount') || '',
    name: searchParams?.get('name') || searchParams?.get('receiverName') || '',
    user: searchParams?.get('user') || searchParams?.get('fullName') || '',
    acc: searchParams?.get('acc') || searchParams?.get('PH') || searchParams?.get('userAcc') || '',
    date: searchParams?.get('date') || '',
    reason: searchParams?.get('reason') || '',
    bank: searchParams?.get('bank') || searchParams?.get('destBank') || '',
    serviceCharge: searchParams?.get('fee') || searchParams?.get('serviceCharge') || '',
    vat: searchParams?.get('vat') || '',
    totalPaid: searchParams?.get('totalPaid') || '',
  };

  return <OfficialDashenReceiptCore data={data} onClose={props.onClose} isModal={props.isModal} />;
}

export default function OfficialDashenReceiptView(props: OfficialReceiptProps) {
  if (props?.initialData) {
    return (
      <OfficialDashenReceiptCore
        data={props.initialData}
        onClose={props.onClose}
        isModal={props.isModal}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#eef2f7] flex items-center justify-center p-3">
          <div className="w-full max-w-[440px] bg-white shadow-xl rounded-xl border border-slate-200 aspect-[665/912] animate-pulse" />
        </div>
      }
    >
      <DashenReceiptSearchParamsWrapper {...props} />
    </Suspense>
  );
}
