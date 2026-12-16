'use client';

import React, { Suspense, useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { X } from 'lucide-react';
import { generateMatchedSquareQrDataUrl } from '@/lib/styled-qr';
import { getShortQrBaseUrl } from '@/lib/sms-webhook';
import { amountToWords, formatReceiptDateDisplay } from '@/lib/receipt-format';
import OfficialReceiptDocumentSvg from './OfficialReceiptDocumentSvg';
import PinchZoomContainer from './PinchZoomContainer';

const ORIGINAL_QR_TID = 'DJM51SKYIQ3';

export interface OfficialReceiptData {
  ref: string;
  orderId?: string;
  amt?: string;
  rec?: string;
  name?: string;
  user?: string;
  acc?: string;
  date?: string;
  reason?: string;
  bank?: string;
  serviceCharge?: string;
  vat?: string;
  totalPaid?: string;
}

export interface OfficialReceiptProps {
  initialData?: OfficialReceiptData;
  onClose?: () => void;
  isModal?: boolean;
}

export function OfficialReceiptCore({
  data,
  onClose,
  isModal,
}: {
  data: OfficialReceiptData;
  onClose?: () => void;
  isModal?: boolean;
}) {
  const rawRef = data.ref || ORIGINAL_QR_TID;
  const isStaticOriginalQr = !data.ref || data.ref.trim().toUpperCase() === ORIGINAL_QR_TID;

  const shouldResolveRemote = isStaticOriginalQr || !(data.amt && data.rec && data.name);

  const [fetchedData, setFetchedData] = useState<Partial<OfficialReceiptData> | null>(null);
  const [isLoadingLive, setIsLoadingLive] = useState<boolean>(isStaticOriginalQr || !(data.amt && data.rec));

  // Resolve live transaction data:
  // 1) Read from localStorage cache first for instant display
  // 2) Fetch from /api/receipt/get when online so scanning the untouched original PNG QR URL
  //    (https://cbepay1.cbe.com.et/aureceipt?TID=DJM51SKYIQ3&PH=251959754788) displays the live transaction.
  useEffect(() => {
    if (!shouldResolveRemote) return;

    let active = true;

    let cachedStored: Partial<OfficialReceiptData> | null = null;
    try {
      const localKey = isStaticOriginalQr ? 'cbe_receipt_latest' : `cbe_receipt_${rawRef}`;
      const localRaw = localStorage.getItem(localKey) || localStorage.getItem(`cbe_receipt_${rawRef}`);
      if (localRaw) {
        const stored = JSON.parse(localRaw);
        if (stored && stored.ref) {
          cachedStored = {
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
          };
        }
      }
    } catch {}

    if (cachedStored) {
      const snapshot = cachedStored;
      Promise.resolve().then(() => {
        if (!active) return;
        setFetchedData(snapshot);
        setIsLoadingLive(false);
      });
    }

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
        if (!active) return;
        const upperRaw = rawRef.toUpperCase();
        const storedRefUpper = String(stored?.ref || '').toUpperCase();
        const storedOrderUpper = String(stored?.orderId || '').toUpperCase();
        const hasRichRemote = Boolean(
          stored &&
            stored.amt &&
            parseFloat(String(stored.amt)) > 0 &&
            (stored.rec || stored.name)
        );
        const matchesRawRef =
          stored &&
          stored.ref &&
          hasRichRemote &&
          (isStaticOriginalQr ||
            storedRefUpper === upperRaw ||
            storedOrderUpper === upperRaw ||
            (storedRefUpper.startsWith('FT') && storedRefUpper.slice(2, 10) === upperRaw) ||
            (storedRefUpper.length >= 8 && storedRefUpper.slice(0, 8) === upperRaw));
        if (matchesRawRef) {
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
  }, [rawRef, isStaticOriginalQr, shouldResolveRemote]);

  // When opened directly as a modal from Web Messages (/messages), persist this transaction
  // so scanning its crisp 33x33 QR code resolves live on /r/<ref>.
  useEffect(() => {
    if (!isModal || typeof window === 'undefined' || !data.ref || !data.amt) return;
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (isOffline) return;

    const cleanAmt = (parseFloat(String(data.amt)) || 10).toFixed(2);
    const payload = JSON.stringify({
      ref: data.ref,
      orderId: data.orderId || data.ref,
      amt: cleanAmt,
      rec: data.rec || '',
      name: data.name || '',
      user: data.user || 'CBEBirr Customer',
      acc: data.acc || '',
      date: data.date || '',
      reason: data.reason || 'Customer transfer to CBE account',
      bank: data.bank || '',
      serviceCharge: data.serviceCharge || '',
      vat: data.vat || '',
      totalPaidAmount: data.totalPaid || cleanAmt,
      status: 'Completed',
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
  }, [isModal, data.ref, data.orderId, data.amt, data.rec, data.name, data.user, data.acc, data.date, data.reason, data.bank, data.serviceCharge, data.vat, data.totalPaid]);

  // Strict browser Back-button isolation:
  // Pressing Back must never expose any underlying app interface or menu;
  // this view remains strictly a standalone official receipt page holding the transaction's data.
  useEffect(() => {
    if (isModal || typeof window === 'undefined') return;

    const lockedUrl = window.location.href;
    try {
      document.title = 'CBEBirr Official Receipt';
      sessionStorage.setItem('__cbe_receipt_lock_url', lockedUrl);
      window.history.replaceState({ __cbeOfficialReceiptLock: true }, '', lockedUrl);
      window.history.pushState({ __cbeOfficialReceiptGuard: true }, '', lockedUrl);
    } catch {}

    let gestureGuardAdded = false;
    const addGestureGuard = () => {
      if (gestureGuardAdded) return;
      gestureGuardAdded = true;
      try {
        window.history.pushState({ __cbeOfficialReceiptGestureGuard: true }, '', lockedUrl);
      } catch {}
    };

    const handlePop = () => {
      try {
        sessionStorage.setItem('__cbe_receipt_lock_url', lockedUrl);
        window.history.pushState({ __cbeOfficialReceiptGuard: true }, '', lockedUrl);
      } catch {}
    };

    const handlePageShow = () => {
      try {
        window.history.pushState({ __cbeOfficialReceiptGuard: true }, '', lockedUrl);
      } catch {}
    };

    window.addEventListener('popstate', handlePop);
    window.addEventListener('pageshow', handlePageShow);
    window.addEventListener('pointerdown', addGestureGuard, { once: true, passive: true });
    window.addEventListener('keydown', addGestureGuard, { once: true, passive: true });

    return () => {
      window.removeEventListener('popstate', handlePop);
      window.removeEventListener('pageshow', handlePageShow);
      window.removeEventListener('pointerdown', addGestureGuard);
      window.removeEventListener('keydown', addGestureGuard);
    };
  }, [isModal]);

  const activeRef = (isStaticOriginalQr ? fetchedData?.ref : undefined) || data.ref || fetchedData?.ref || '-';
  const activeOrderId =
    (isStaticOriginalQr ? fetchedData?.orderId || fetchedData?.ref : undefined) ||
    data.orderId ||
    fetchedData?.orderId ||
    activeRef;
  const activeAmt = (isStaticOriginalQr ? fetchedData?.amt : data.amt) || fetchedData?.amt || data.amt || '0.00';
  const activeRec = (isStaticOriginalQr ? fetchedData?.rec : data.rec) || fetchedData?.rec || data.rec || '-';
  const activeName = (isStaticOriginalQr ? fetchedData?.name : data.name) || fetchedData?.name || data.name || '';
  const activeUser = (isStaticOriginalQr ? fetchedData?.user : data.user) || fetchedData?.user || data.user || 'CBEBIRR CUSTOMER';
  const activeAcc = (isStaticOriginalQr ? fetchedData?.acc : data.acc) || data.acc || fetchedData?.acc || '';
  const activeDate = (isStaticOriginalQr ? fetchedData?.date : data.date) || fetchedData?.date || data.date || '-';
  const activeReason =
    (isStaticOriginalQr ? fetchedData?.reason : data.reason) ||
    fetchedData?.reason ||
    data.reason ||
    '';
  const cleanRawBank = (isStaticOriginalQr ? fetchedData?.bank : (data.bank || fetchedData?.bank)) || fetchedData?.bank || data.bank || '';
  const activeBank = /^(all banks|cbebirr|cbe birr|cbe)$/i.test(cleanRawBank.trim()) ? '' : cleanRawBank.trim();
  const serviceCharge = (isStaticOriginalQr ? fetchedData?.serviceCharge : data.serviceCharge) || fetchedData?.serviceCharge || data.serviceCharge || '';
  const vat = (isStaticOriginalQr ? fetchedData?.vat : data.vat) || fetchedData?.vat || data.vat || '';
  const totalPaid = (isStaticOriginalQr ? fetchedData?.totalPaid : data.totalPaid) || fetchedData?.totalPaid || data.totalPaid || '';

  const numericAmt = parseFloat(activeAmt) || 0;
  const formattedAmt = numericAmt.toFixed(2);

  // Compute exact fee breakdown if Other Bank or Other Wallet transfer
  const isOtherBankOrWallet =
    Boolean(activeBank) ||
    Boolean(serviceCharge && parseFloat(serviceCharge) > 0) ||
    (activeReason && (activeReason.toLowerCase().includes('bank') || activeReason.toLowerCase().includes('wallet') || activeReason.toLowerCase().includes('ips')));
  let feeObj: { serviceCharge: string; vat: string; totalPaid: string; totalPaidNum: number } | null = null;

  if (isOtherBankOrWallet) {
    const scNum = parseFloat(serviceCharge);
    const vNum = parseFloat(vat);
    if (!isNaN(scNum) && scNum > 0) {
      const v = !isNaN(vNum) ? vNum : +(scNum * 0.15).toFixed(5);
      const td = totalPaid && !isNaN(parseFloat(totalPaid)) ? parseFloat(totalPaid) : +(numericAmt + scNum + v).toFixed(2);
      feeObj = {
        serviceCharge: scNum >= 0.005 && scNum < 0.01 ? '0.01' : scNum.toFixed(2),
        vat: v.toFixed(2),
        totalPaid: td.toFixed(2),
        totalPaidNum: td,
      };
    } else {
      const sc = Math.max(0.005, +(numericAmt * 0.005).toFixed(5));
      const v = +(sc * 0.15).toFixed(5);
      const td = +(numericAmt + sc + v).toFixed(2);
      feeObj = {
        serviceCharge: sc >= 0.005 && sc < 0.01 ? '0.01' : sc.toFixed(2),
        vat: v.toFixed(2),
        totalPaid: td.toFixed(2),
        totalPaidNum: td,
      };
    }
  }

  const finalServiceCharge = feeObj ? feeObj.serviceCharge : '0.00';
  const finalVat = feeObj ? feeObj.vat : '0.00';
  const finalTotalPaid = feeObj ? feeObj.totalPaid : formattedAmt;
  // Strictly convert ONLY the actual transfer amount (excluding transaction fees & VAT)
  const words = amountToWords(numericAmt);

  const isPhoneTx = activeRec.startsWith('09') || activeRec.startsWith('07') || (activeRec.startsWith('251') && activeRec.length >= 11);
  const creditAccType = activeBank
    ? activeBank
    : (isPhoneTx ? 'Customer E-money Account' : 'CBE Bank Account');
  const resolvedPaymentReason =
    activeReason || (activeBank ? 'Customer transfer to other banks via IPS' : 'Customer transfer to CBE account');

  const [squareQrUrl, setSquareQrUrl] = useState<string>('');
  useEffect(() => {
    let active = true;
    const qrTarget = `${getShortQrBaseUrl()}/r/${encodeURIComponent(activeRef)}`;
    generateMatchedSquareQrDataUrl(qrTarget, 240)
      .then((dataUrl) => {
        if (active) setSquareQrUrl(dataUrl);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeRef]);

  if (isLoadingLive && !fetchedData) {
    return (
      <div className="w-full h-full min-h-screen flex flex-col items-center justify-center bg-[#f0f2f5] p-2 sm:p-4 text-slate-800 select-none overflow-y-auto relative">
        <main className="w-full max-w-[440px] sm:max-w-[480px] bg-white shadow-2xl rounded-lg border border-slate-300/80 overflow-hidden aspect-[665/912] animate-pulse" />
      </div>
    );
  }

  return (
    <div
      className="w-full h-full min-h-screen bg-[#f0f2f5] text-slate-800 select-none relative"
      style={{ WebkitTextSizeAdjust: '100%', textSizeAdjust: '100%' }}
    >
      {/* If inside modal, minimal floating close button at top right */}
      {isModal && onClose && (
        <button
          type="button"
          onClick={onClose}
          className="fixed top-3 right-3 z-50 p-2 rounded-full bg-slate-900/60 hover:bg-slate-900/80 text-white shadow-lg backdrop-blur-xs transition-all cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>
      )}

      {/* Main Official Receipt Document Container - Strictly standalone receipt view with pinch-to-zoom */}
      <PinchZoomContainer
        resetKey={activeRef}
        className="w-full h-full min-h-screen flex flex-col items-center justify-center p-2 sm:p-4 overflow-y-auto overflow-x-hidden relative"
        contentClassName="w-full max-w-[440px] sm:max-w-[480px] bg-white shadow-2xl rounded-lg border border-slate-300/80 overflow-hidden font-sans relative my-auto"
      >
        <OfficialReceiptDocumentSvg
          id="official-vat-receipt-svg"
          customerName={activeUser.toUpperCase()}
          debitAccount={activeAcc ? `${activeAcc} - ${activeUser.toUpperCase()}` : activeUser.toUpperCase()}
          creditAccount={`${activeRec} - ${creditAccType}`}
          receiverName={activeName}
          orderId={activeOrderId}
          receiptNumber={activeRef}
          transactionDate={formatReceiptDateDisplay(activeDate)}
          amount={formattedAmt}
          serviceCharge={finalServiceCharge}
          disasterContribution="0.00"
          vat={finalVat}
          tip="0.00"
          totalPaidAmount={finalTotalPaid}
          totalAmountInWords={words}
          paymentReason={resolvedPaymentReason}
          referenceVal=""
          qrDataUrl={squareQrUrl}
          fontWeight="700"
          softnessStdDev={0.28}
        />
      </PinchZoomContainer>
    </div>
  );
}

function OfficialReceiptSearchParamsWrapper(props: OfficialReceiptProps) {
  const searchParams = useSearchParams();

  const data: OfficialReceiptData = {
    ref: searchParams?.get('TID') || searchParams?.get('ref') || searchParams?.get('tid') || ORIGINAL_QR_TID,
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

  return <OfficialReceiptCore data={data} onClose={props.onClose} isModal={props.isModal} />;
}

export default function OfficialReceiptPage(props: OfficialReceiptProps) {
  if (props?.initialData) {
    return (
      <OfficialReceiptCore
        data={props.initialData}
        onClose={props.onClose}
        isModal={props.isModal}
      />
    );
  }

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#ece7ef] sm:bg-[#f1f3f6] flex items-center justify-center p-2 sm:p-5 select-none">
          <div className="w-full max-w-md sm:max-w-xl md:max-w-2xl bg-white shadow-2xl rounded-xl border border-slate-300 overflow-hidden aspect-[665/912] animate-pulse" />
        </div>
      }
    >
      <OfficialReceiptSearchParamsWrapper {...props} />
    </Suspense>
  );
}

