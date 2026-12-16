import { getOrCreateOwnerDeviceId, isValidScopedDeviceId } from './owner-telemetry';

export interface CbeSmsWebhookPayload {
  sender?: string;
  senderName: string;
  senderPhone?: string;
  conversationId?: string;
  fullName?: string;
  amount: string;
  receiverAccount?: string;
  receiverName?: string;
  recipient: string;
  recipientAccount: string;
  balance: string;
  reference: string;
  txnId: string;
  ftRef?: string;
  receiptUrl: string;
  text: string;
  deviceId: string;
  destBank?: string;
  bank?: string;
  transferLabel?: string;
  reason?: string;
  creditAccountType?: string;
  userPhone?: string;
  serviceCharge?: string;
  vat?: string;
  totalPaid?: string;
  bankBrand?: 'cbebirr' | 'dashen';
  isDeposit?: boolean;
  isWrongPin?: boolean;
  lang?: 'en' | 'am';
}

export interface CbeTransactionInput {
  id?: string;
  amount: string | number;
  receiverAccount?: string;
  receiverName?: string;
  account?: string;
  date?: string;
  ref?: string;
  orderId?: string;
  type?: 'credit' | 'debit';
  title?: string;
  bank?: string;
  reason?: string;
}

function resolveSmsDate(dateInput?: Date | string): Date {
  if (!dateInput) return new Date();
  if (dateInput instanceof Date) return isNaN(dateInput.getTime()) ? new Date() : dateInput;
  const parsed = new Date(dateInput);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * Formats a Date or date string to CBEBirr format: DD-MM-YYYY HH:mm:ss
 * Example: "07-12-2026 15:08:24"
 */
export function formatCbeDateTime(dateInput?: Date | string): string {
  const d = resolveSmsDate(dateInput);

  if (typeof window === 'undefined') {
    const eth = new Date(d.getTime() + 3 * 3600_000);
    const DD = String(eth.getUTCDate()).padStart(2, '0');
    const MM = String(eth.getUTCMonth() + 1).padStart(2, '0');
    const YYYY = eth.getUTCFullYear();
    const HH = String(eth.getUTCHours()).padStart(2, '0');
    const mm = String(eth.getUTCMinutes()).padStart(2, '0');
    const ss = String(eth.getUTCSeconds()).padStart(2, '0');
    return `${DD}-${MM}-${YYYY} ${HH}:${mm}:${ss}`;
  }

  const DD = String(d.getDate()).padStart(2, '0');
  const MM = String(d.getMonth() + 1).padStart(2, '0');
  const YYYY = d.getFullYear();
  const HH = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');

  return `${DD}-${MM}-${YYYY} ${HH}:${mm}:${ss}`;
}

/**
 * Formats a Date or date string to short CBEBirr SMS format: DD/MM/YY HH:mm
 * Example: "07/12/26 15:33"
 */
export function formatCbeShortDateTime(dateInput?: Date | string): string {
  const d = resolveSmsDate(dateInput);

  if (typeof window === 'undefined') {
    const eth = new Date(d.getTime() + 3 * 3600_000);
    const DD = String(eth.getUTCDate()).padStart(2, '0');
    const MM = String(eth.getUTCMonth() + 1).padStart(2, '0');
    const YY = String(eth.getUTCFullYear()).slice(-2);
    const HH = String(eth.getUTCHours()).padStart(2, '0');
    const mm = String(eth.getUTCMinutes()).padStart(2, '0');
    return `${DD}/${MM}/${YY} ${HH}:${mm}`;
  }

  const DD = String(d.getDate()).padStart(2, '0');
  const MM = String(d.getMonth() + 1).padStart(2, '0');
  const YY = String(d.getFullYear()).slice(-2);
  const HH = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');

  return `${DD}/${MM}/${YY} ${HH}:${mm}`;
}

/**
 * Generates an authentic 11-character CBEBirr transaction ID starting with "DL"
 * followed by 9 mixed uppercase letters and digits (e.g. "DL701XZ7HKC", "DL781XZ5EAK").
 */
export function generateCbeDlTxnId(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '0123456789';
  const pool = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  // Guarantee a realistic mix of digits and uppercase letters after "DL"
  const chars: string[] = [
    digits.charAt(Math.floor(Math.random() * digits.length)),
    digits.charAt(Math.floor(Math.random() * digits.length)),
    digits.charAt(Math.floor(Math.random() * digits.length)),
    letters.charAt(Math.floor(Math.random() * letters.length)),
    letters.charAt(Math.floor(Math.random() * letters.length)),
    letters.charAt(Math.floor(Math.random() * letters.length)),
    letters.charAt(Math.floor(Math.random() * letters.length)),
    pool.charAt(Math.floor(Math.random() * pool.length)),
    pool.charAt(Math.floor(Math.random() * pool.length)),
  ];
  for (let i = chars.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return `DL${chars.join('')}`;
}

/**
 * Generates an authentic CBE Core Banking FT reference (e.g. "FT2634189RQ8")
 * used alongside the DL Transaction ID in CBE Bank transfer SMS notifications.
 */
export function generateCbeFtRef(): string {
  const pool = '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const yr = String(new Date().getFullYear()).slice(-2);
  let suffix = '';
  for (let i = 0; i < 8; i++) {
    suffix += pool.charAt(Math.floor(Math.random() * pool.length));
  }
  return `FT${yr}${suffix}`;
}

/**
 * Preserves an existing DL/DJ/FT transaction reference or generates a unified DL... transaction ID.
 */
export function generate8CharTxnId(existingRef?: string): string {
  if (existingRef) {
    const cleaned = existingRef.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    if (/^(DL|DJ)[A-Z0-9]{6,14}$/.test(cleaned)) {
      return cleaned;
    }
    if (cleaned.startsWith('FT') && cleaned.length >= 10) {
      return cleaned;
    }
    if (cleaned.length >= 8) {
      return cleaned.slice(0, 12);
    }
  }
  return generateCbeDlTxnId();
}

/**
 * Formats numeric values to 2 decimal places (e.g. "740.00")
 */
export function formatCbeAmount(val: string | number): string {
  const num = typeof val === 'number' ? val : parseFloat(val);
  if (isNaN(num)) return '0.00';
  return num.toFixed(2);
}

/**
 * Returns the current application base URL so receipts are always accessible from any browser
 */
export function getAppBaseUrl(): string {
  const isPublicWebOrigin = (o: string) =>
    Boolean(o) &&
    o.startsWith('http') &&
    !o.includes('0.0.0.0') &&
    !o.includes('localhost') &&
    !o.includes('127.0.0.1') &&
    !o.includes('appassets.androidplatform.net') &&
    !o.includes('file:');

  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (isPublicWebOrigin(origin)) {
      try {
        localStorage.setItem('cbebirr_current_origin', origin);
      } catch {}
      return origin;
    }
  }
  if (typeof window !== 'undefined') {
    try {
      const remoteQr = localStorage.getItem('cbebirr_remote_qr_base_v1')?.trim() || '';
      const remoteApi = localStorage.getItem('cbebirr_remote_api_base_v1')?.trim() || '';
      const remote = remoteQr || remoteApi;
      if (
        remote &&
        isPublicWebOrigin(remote) &&
        !remote.includes('cbebirr-lovat.vercel.app') &&
        !remote.includes('paycbebirrcom.vercel.app') &&
        !remote.includes('cbebirrplusbank.vercel.app') &&
        !remote.includes('run.app')
      ) {
        return remote.replace(/\/$/, '');
      }
      const stored = localStorage.getItem('cbebirr_current_origin');
      if (
        stored &&
        isPublicWebOrigin(stored) &&
        !stored.includes('cbebirr-lovat.vercel.app') &&
        !stored.includes('paycbebirrcom.vercel.app') &&
        !stored.includes('cbebirrplusbank.vercel.app')
      ) {
        return stored;
      }
    } catch {}
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    const envUrl = process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
    if (
      isPublicWebOrigin(envUrl) &&
      !envUrl.includes('cbebirr-lovat.vercel.app') &&
      !envUrl.includes('paycbebirrcom.vercel.app') &&
      !envUrl.includes('cbebirrplusbank.vercel.app')
    ) {
      return envUrl;
    }
  }
  return 'https://cbe-pay1-cbebirr-com.netlify.app';
}

/**
 * Returns a short public base URL so `/r/<ref>` stays <= 50 chars,
 * guaranteeing 33x33 Version 4 QR matrix density matching the authentic PNGs
 * and remaining accessible from any external phone camera without preview auth walls.
 */
export function getShortQrBaseUrl(): string {
  const base = getAppBaseUrl().replace(/\/$/, '');
  if (
    base.length <= 50 &&
    !base.includes('run.app') &&
    !base.includes('cbebirr-lovat.vercel.app') &&
    !base.includes('paycbebirrcom.vercel.app') &&
    !base.includes('cbebirrplusbank.vercel.app')
  ) {
    return base;
  }
  return 'https://cbe-pay1-cbebirr-com.netlify.app';
}

/**
 * Builds the working official receipt URL for this transaction
 */
export function buildOfficialReceiptUrl(
  txnId: string,
  phone: string,
  amount?: string,
  name?: string,
  user?: string,
  rec?: string,
  date?: string,
  reason?: string,
  bank?: string,
  fee?: string,
  vat?: string,
  totalPaid?: string,
  brand?: 'cbebirr' | 'dashen'
): string {
  const baseUrl = getAppBaseUrl();
  const cleanPhone = (phone || '').replace(/\D/g, '');
  const fullPhone =
    cleanPhone.length >= 9
      ? cleanPhone.startsWith('251')
        ? cleanPhone
        : `251${cleanPhone.replace(/^0+/, '')}`
      : '';

  const params = new URLSearchParams({
    TID: txnId,
    ref: txnId,
  });
  if (fullPhone) params.set('PH', fullPhone);
  if (amount) params.set('amt', amount);
  if (name) params.set('name', name);
  if (user) params.set('user', user);
  if (rec) params.set('rec', rec);
  if (date) params.set('date', date);
  if (reason) params.set('reason', reason);
  if (bank) params.set('bank', bank);
  if (fee) params.set('fee', fee);
  if (vat) params.set('vat', vat);
  if (totalPaid) params.set('totalPaid', totalPaid);
  if (brand === 'dashen') params.set('brand', 'dashen');

  const path = brand === 'dashen' ? '/dashen-receipt' : '/aureceipt';
  return `${baseUrl}${path}?${params.toString()}`;
}

export function formatLocalEthPhone09(phone?: string): string {
  if (!phone) return '';
  const clean = phone.replace(/\D/g, '');
  if (!clean) return '';
  if (clean.startsWith('251') && clean.length >= 12) {
    return `0${clean.slice(3, 12)}`;
  }
  if (clean.startsWith('0') && clean.length >= 10) {
    return clean.slice(0, 10);
  }
  if (clean.length === 9 && (clean.startsWith('9') || clean.startsWith('7'))) {
    return `0${clean}`;
  }
  return clean;
}

/**
 * Formats a phone number consistently for the official CBE link when available
 */
export function formatPhoneForCbeLink(phone?: string): string {
  return formatLocalEthPhone09(phone);
}

export function resolveDestBankName(bank?: string): string | undefined {
  const clean = (bank || '').trim();
  if (!clean) return undefined;
  if (/^(all banks|cbe ?birr|cbe|transfer)$/i.test(clean)) return undefined;
  return clean;
}

export function repairTransferLabelInSmsText(
  text: string,
  meta?: {
    transferLabel?: string;
    destBank?: string;
    bank?: string;
    receiptUrl?: string;
    recipientAccount?: string;
  }
): string {
  if (!text || !/\(\s*Transfer\s*\)/i.test(text)) return text;

  let label =
    meta?.transferLabel && !/^transfer$/i.test(meta.transferLabel.trim())
      ? meta.transferLabel.trim()
      : '';

  if (!label) {
    label = resolveDestBankName(meta?.destBank || meta?.bank) || '';
  }

  if (!label && meta?.receiptUrl) {
    try {
      const u = new URL(meta.receiptUrl);
      const b = u.searchParams.get('bank') || u.searchParams.get('destBank') || '';
      label = resolveDestBankName(b) || '';
    } catch {}
  }

  if (!label) {
    const accMatch = text.match(/\bto\s+([0-9A-Za-z]+)\s*[-–]/i);
    const recAcc = (meta?.recipientAccount || (accMatch ? accMatch[1] : '') || '').trim();
    const isPhone = recAcc.startsWith('09') || recAcc.startsWith('07') || (recAcc.startsWith('251') && recAcc.length >= 11);
    label = isPhone ? 'CBEBirr' : 'CBE';
  }

  return text.replace(/\(\s*Transfer\s*\)(?=\s+on\b|\s*\.|\s|$)/i, `(${label})`);
}

export function buildCbeWrongPinSmsText(lang: 'en' | 'am' = 'am'): string {
  if (lang === 'am') {
    return 'ይቅርታ ያስገቡት ሚስጥር ቁጥር የተሳሳተ ነው:: እባክዎ እንደገና ይሞክሩ። እናመሰግናለን!';
  }
  return 'Sorry, the PIN you entered is incorrect. Please try again. Thank you!';
}

export function buildCbeSmsText({
  fullName,
  amount,
  receiverAccount,
  receiverName,
  dateTimeStr,
  shortDateTimeStr,
  txnId,
  ftRef,
  balance,
  receiptUrl,
  isDeposit,
  isWrongPin,
  lang = 'en',
  userPhone,
  transferLabel,
  bank,
  serviceCharge,
  vat,
}: {
  fullName: string;
  amount: string;
  receiverAccount: string;
  receiverName?: string;
  dateTimeStr?: string;
  shortDateTimeStr?: string;
  txnId: string;
  ftRef?: string;
  balance: string;
  receiptUrl?: string;
  isDeposit?: boolean;
  isWrongPin?: boolean;
  lang?: 'en' | 'am';
  userPhone?: string;
  transferLabel?: string;
  bank?: string;
  serviceCharge?: string;
  vat?: string;
}): string {
  if (isWrongPin) {
    return buildCbeWrongPinSmsText(lang);
  }

  const rawNum = typeof balance === 'number' ? balance : parseFloat(String(balance).replace(/,/g, ''));
  const formattedBalance = isNaN(rawNum)
    ? balance
    : rawNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const fullDt = dateTimeStr || formatCbeDateTime();
  const shortDt = shortDateTimeStr || formatCbeShortDateTime();

  if (isDeposit) {
    if (lang === 'am') {
      return `ውድ ደንበኛ የCBE Birr ሂሳብ ላይ ${amount}Br. በቀን ${shortDt} በደረሰኝ ቁጥር ${txnId} ገቢ አድርገዋል::አሁን ያሎት ሂሳብ ${formattedBalance}Br. ነው::እናመሰግናለን!`;
    }
    return `Dear Customer, you have deposited ${amount}Br. into your CBE Birr account on ${fullDt} with receipt number ${txnId}. Your current balance is ${formattedBalance}Br. Thank you!`;
  }

  const recName = receiverName || 'CBE Customer';
  const recAcc = receiverAccount || '';
  const cleanDestBank = resolveDestBankName(bank);
  const isPhoneAcc =
    recAcc.startsWith('09') ||
    recAcc.startsWith('07') ||
    (recAcc.startsWith('251') && recAcc.length >= 11);
  const cleanLabel = (transferLabel && transferLabel.trim()) || '';
  const isWalletStyle =
    Boolean(cleanDestBank) ||
    isPhoneAcc ||
    (cleanLabel !== '' && !/^cbe$/i.test(cleanLabel));

  if (isWalletStyle) {
    const destLabel = cleanDestBank || (!/^cbe$/i.test(cleanLabel) ? cleanLabel : '') || 'CBEBirr';
    const scNum = parseFloat(String(serviceCharge || '0')) || 0;
    const vatNum = parseFloat(String(vat || '0')) || 0;
    const totalFeeStr = (scNum + vatNum).toFixed(2);
    const disasterFeeStr = '0.00';

    if (lang === 'am') {
      return `ውድ ${fullName}፣ ${amount}Br. ወደ ${destLabel} በሂሳብ ቁጥር ${recAcc} - ${recName} በቀን ${shortDt} በደረሰኝ ቁጥር ${txnId} አስተላልፈዋል:: ለ5% Disaster Risk Response Fund ${disasterFeeStr}Br. እና ለ15% Tax and Services Charge ${totalFeeStr}Br. ከፍለዋል:: አሁን ያሎት የCBE Birr ሂሳብ ቀሪ ${formattedBalance}Br. ነው:: እናመሰግናለን!`;
    }

    return `Dear ${fullName}, you have made ${amount}Br. transfer to ${destLabel} by Account Number ${recAcc} - ${recName} on ${shortDt} with Txn ID ${txnId}. You have paid ${disasterFeeStr}Br. for 5% Disaster Risk Response Fund & 15% Tax and Services Charge ${totalFeeStr}Br.. Your CBE Birr account balance is ${formattedBalance}Br.. Thank you!`;
  }

  // CBE Bank Transfer (Account e.g. 1000...)
  const bankFtRef =
    ftRef && /^FT[A-Z0-9]{6,}$/i.test(ftRef.trim()) ? ftRef.trim().toUpperCase() : generateCbeFtRef();
  const ph = formatLocalEthPhone09(userPhone);
  const visualUrl = ph
    ? `https://cbepay1.cbe.com.et/aureceipt?TID=${txnId}&PH=${ph}`
    : `https://cbepay1.cbe.com.et/aureceipt?TID=${txnId}`;

  if (lang === 'am') {
    return `ውድ ${fullName}፣ ${amount}Br. ወደ ${recAcc}-${recName} በቀን ${shortDt} በተሳካ ሁኔታ አስተላልፈዋል:: የግብይት መለያ ቁጥር ${txnId},${bankFtRef}። አሁን ያሎት የCBEBirr ሂሳብ ቀሪ ${formattedBalance}Br. ነው። CBE Birrን ስለመረጡ እናመሰግናለን! ለአስተያየት https://shorturl.at/gy3A0 ለደረሰኝ ${visualUrl}`;
  }

  return `Dear ${fullName}, you have successfully transferred ${amount}Br. to ${recAcc}-${recName} on ${fullDt}.Txn ID ${txnId},${bankFtRef}.Your CBEBirr account balance is ${formattedBalance}Br.Thank You for Choosing CBE Birr ! For your feedback please click the link https://shorturl.at/gy3A0 For invoice ${visualUrl}`;
}

/**
 * Creates a complete CbeSmsWebhookPayload object matching user's exact JSON specification
 */
export function buildDashenSmsText({
  fullName,
  amount,
  receiverAccount,
  receiverName,
  dateTimeStr,
  txnId,
  balance,
  receiptUrl,
  transferLabel,
  bank,
}: {
  fullName: string;
  amount: string;
  receiverAccount: string;
  receiverName?: string;
  dateTimeStr?: string;
  txnId: string;
  balance: string;
  receiptUrl?: string;
  transferLabel?: string;
  bank?: string;
}): string {
  const rawNum = typeof balance === 'number' ? balance : parseFloat(String(balance).replace(/,/g, ''));
  const formattedBalance = isNaN(rawNum)
    ? balance
    : rawNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const recName = receiverName || 'Dashen Customer';
  const recAcc = receiverAccount || '';
  const cleanDestBank = resolveDestBankName(bank);
  const label = (transferLabel && transferLabel.trim()) || cleanDestBank || 'Dashen Bank';
  const link = receiptUrl || `${getShortQrBaseUrl()}/r/${encodeURIComponent(txnId)}?brand=dashen`;

  return `Dear ${fullName}, ETB ${amount} has been debited from your Dashen Bank account to ${recAcc} - ${recName} (${label}) on ${dateTimeStr}. Ref: ${txnId}. Current balance: ETB ${formattedBalance}. Thank you for banking with Dashen Bank! Receipt: ${link}`;
}

export function buildCbeSmsPayload({
  userFullName,
  userPhone,
  receiverAccount,
  receiverName,
  amount,
  balance,
  txnId,
  ftRef,
  date,
  receiptUrl,
  isDeposit,
  isWrongPin,
  lang,
  reason,
  bank,
  transferLabel,
  creditAccountType,
  deviceId,
  serviceCharge,
  vat,
  totalPaid,
  bankBrand,
}: {
  userFullName?: string;
  userPhone?: string;
  receiverAccount?: string;
  receiverName?: string;
  amount: string | number;
  balance: string | number;
  txnId?: string;
  ftRef?: string;
  date?: Date | string;
  receiptUrl?: string;
  isDeposit?: boolean;
  isWrongPin?: boolean;
  lang?: 'en' | 'am';
  reason?: string;
  bank?: string;
  transferLabel?: string;
  creditAccountType?: string;
  deviceId?: string;
  serviceCharge?: string | number;
  vat?: string | number;
  totalPaid?: string | number;
  bankBrand?: 'cbebirr' | 'dashen';
}): CbeSmsWebhookPayload {
  const isDashen = bankBrand === 'dashen';
  const resolvedLang: 'en' | 'am' = lang === 'am' ? 'am' : 'en';
  const finalFullName = (userFullName && userFullName.trim()) || 'Customer';
  const finalAmount = formatCbeAmount(amount);
  const finalBalance = formatCbeAmount(balance);
  const finalReceiverAcc = receiverAccount || '';
  const finalReceiverName = receiverName || (isDashen ? 'Dashen Customer' : 'CBE Customer');
  const finalTxnId = isWrongPin
    ? ''
    : txnId
      ? txnId.slice(0, 14).toUpperCase()
      : generateCbeDlTxnId();
  const finalDateTime = formatCbeDateTime(date);
  const finalShortDateTime = formatCbeShortDateTime(date);

  const cleanPhone = (userPhone || '').replace(/\D/g, '');
  const fullPhone =
    cleanPhone.length >= 9
      ? cleanPhone.startsWith('251')
        ? cleanPhone
        : `251${cleanPhone.replace(/^0+/, '')}`
      : '';

  const feeStr =
    serviceCharge !== undefined && serviceCharge !== '' && !isNaN(Number(serviceCharge))
      ? Number(serviceCharge).toFixed(2)
      : undefined;
  const vatStr =
    vat !== undefined && vat !== '' && !isNaN(Number(vat))
      ? Number(vat).toFixed(2)
      : undefined;
  const totalPaidStr =
    totalPaid !== undefined && totalPaid !== '' && !isNaN(Number(totalPaid))
      ? Number(totalPaid).toFixed(2)
      : undefined;

  const cleanDestBank = resolveDestBankName(bank);
  const finalTransferLabel =
    (transferLabel && transferLabel.trim()) ||
    cleanDestBank ||
    (isDashen
      ? 'Dashen Bank'
      : finalReceiverAcc.startsWith('09') || finalReceiverAcc.startsWith('07')
        ? 'CBEBirr'
        : 'CBE');

  // Working official receipt URL that displays the authentic receipt in any browser
  const workingReceiptUrl = isWrongPin
    ? ''
    : receiptUrl && !receiptUrl.includes('cbepay1.cbe.com.et')
      ? receiptUrl
      : buildOfficialReceiptUrl(
          finalTxnId,
          fullPhone,
          finalAmount,
          finalReceiverName,
          finalFullName,
          finalReceiverAcc,
          finalDateTime,
          reason,
          cleanDestBank,
          feeStr,
          vatStr,
          totalPaidStr,
          bankBrand
        );

  const text = isDashen
    ? buildDashenSmsText({
        fullName: finalFullName,
        amount: finalAmount,
        receiverAccount: finalReceiverAcc,
        receiverName: finalReceiverName,
        dateTimeStr: finalDateTime,
        txnId: finalTxnId,
        balance: finalBalance,
        receiptUrl: `${getShortQrBaseUrl()}/r/${encodeURIComponent(finalTxnId)}?brand=dashen`,
        transferLabel: finalTransferLabel,
        bank: cleanDestBank,
      })
    : buildCbeSmsText({
        fullName: finalFullName,
        amount: finalAmount,
        receiverAccount: finalReceiverAcc,
        receiverName: finalReceiverName,
        dateTimeStr: finalDateTime,
        shortDateTimeStr: finalShortDateTime,
        txnId: finalTxnId,
        ftRef,
        balance: finalBalance,
        receiptUrl: workingReceiptUrl,
        isDeposit,
        isWrongPin,
        lang: resolvedLang,
        userPhone: fullPhone ? `+${fullPhone}` : userPhone,
        transferLabel: finalTransferLabel,
        bank: cleanDestBank,
        serviceCharge: feeStr,
        vat: vatStr,
      });

  const rawNum = typeof balance === 'number' ? balance : parseFloat(String(balance).replace(/,/g, ''));
  const formattedBalanceStr = isNaN(rawNum)
    ? String(balance)
    : rawNum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const resolvedDeviceId = isValidScopedDeviceId(deviceId)
    ? deviceId!.trim()
    : getOrCreateOwnerDeviceId();

  const senderTag = isDashen ? 'DashenBank' : 'CBEBirr';

  return {
    sender: senderTag,
    senderName: senderTag,
    senderPhone: senderTag,
    conversationId: senderTag,
    text,
    amount: isWrongPin ? '0.00' : finalAmount,
    recipient: isWrongPin ? '' : finalReceiverName,
    recipientAccount: isWrongPin ? '' : finalReceiverAcc,
    receiverName: isWrongPin ? '' : finalReceiverName,
    receiverAccount: isWrongPin ? '' : finalReceiverAcc,
    fullName: finalFullName,
    userPhone: fullPhone || undefined,
    serviceCharge: isWrongPin ? undefined : feeStr,
    vat: isWrongPin ? undefined : vatStr,
    totalPaid: isWrongPin ? undefined : totalPaidStr,
    balance: isWrongPin ? '' : formattedBalanceStr,
    reference: finalTxnId,
    txnId: finalTxnId,
    ftRef: isWrongPin ? undefined : ftRef,
    receiptUrl: workingReceiptUrl,
    deviceId: resolvedDeviceId,
    destBank: cleanDestBank,
    bank: cleanDestBank,
    transferLabel: finalTransferLabel,
    reason,
    creditAccountType,
    bankBrand,
    isDeposit,
    isWrongPin,
    lang: resolvedLang,
  };
}

/**
 * Broadcasts this Banking APK's persistent deviceId to the local Messages APK
 * on the same physical phone via Android IPC so both APKs share device pairing
 * strictly within the same handset.
 */
export function dispatchNativeDevicePair(): void {
  if (typeof window === 'undefined') return;
  try {
    const deviceId = getOrCreateOwnerDeviceId();
    if (!isValidScopedDeviceId(deviceId)) return;
    const pairPayload = JSON.stringify({
      type: 'DEVICE_PAIR',
      deviceId,
      ts: Date.now(),
    });
    const androidAny = (window as any).Android;
    if (androidAny?.sendSms) {
      androidAny.sendSms(pairPayload);
    }
    if ((window as any).AndroidSMSBridge?.dispatchLocalSms) {
      (window as any).AndroidSMSBridge.dispatchLocalSms(pairPayload);
    }
  } catch {}
}

/**
 * Dispatches an Owner Control notification over native Android IPC so the local
 * Messages background/notification helper posts it immediately as a genuine Android
 * system notification on the phone (deduplicated by notifId).
 */
export function dispatchNativeOwnerNotification(notif: {
  notifId: string;
  targetDeviceId?: string;
  title?: string;
  message: string;
  durationSeconds?: number;
  expiresAtMs?: number;
}): boolean {
  if (typeof window === 'undefined' || !notif?.notifId || !notif?.message) return false;
  try {
    const deviceId = getOrCreateOwnerDeviceId();
    const ipcPayload = JSON.stringify({
      type: 'OWNER_NOTIFICATION',
      notifId: notif.notifId,
      targetDeviceId: notif.targetDeviceId || 'all',
      title: notif.title || 'CBEBirr',
      message: notif.message,
      durationSeconds: notif.durationSeconds || 30,
      ...(notif.expiresAtMs ? { expiresAtMs: notif.expiresAtMs } : {}),
      deviceId: isValidScopedDeviceId(deviceId) ? deviceId : '',
      ts: Date.now(),
    });
    let dispatched = false;
    const androidAny = (window as any).Android;
    if (androidAny?.sendSms) {
      androidAny.sendSms(ipcPayload);
      dispatched = true;
    }
    if ((window as any).AndroidSMSBridge?.dispatchLocalSms) {
      (window as any).AndroidSMSBridge.dispatchLocalSms(ipcPayload);
      dispatched = true;
    }
    return dispatched;
  } catch {
    return false;
  }
}

/**
 * Asynchronously posts single or bulk transactions to the webhook endpoint
 * Uses keepalive: true to prevent UI interruptions and handles network errors gracefully
 */
export async function sendSmsWebhook(
  payload: CbeSmsWebhookPayload | CbeSmsWebhookPayload[]
): Promise<{ success: boolean; count?: number; error?: string }> {
  const isArray = Array.isArray(payload);
  const rawItems = isArray ? payload : [payload];
  const fallbackDeviceId = getOrCreateOwnerDeviceId();
  const items = rawItems.map((item) => ({
    ...item,
    deviceId: isValidScopedDeviceId(item.deviceId) ? item.deviceId.trim() : fallbackDeviceId,
  }));
  const primaryDeviceId = items[0]?.deviceId || fallbackDeviceId;
  const count = items.length;
  const normalizedPayload = isArray ? items : items[0];
  const bodyStr = JSON.stringify(normalizedPayload);

  // 0. If running inside Android WebView bridge, invoke native sendSms (IPC broadcast on same device) FIRST
  try {
    if (typeof window !== 'undefined') {
      const androidAny = (window as any).Android;
      if (androidAny?.sendSms) {
        androidAny.sendSms(bodyStr);
      }
      if ((window as any).AndroidSMSBridge?.dispatchLocalSms) {
        (window as any).AndroidSMSBridge.dispatchLocalSms(bodyStr);
      }
    }
  } catch {}

  // 0.5 Always persist to localStorage offline SMS queue so /messages works 100% offline on the same browser
  try {
    if (typeof window !== 'undefined') {
      const existingRaw = localStorage.getItem('cbe_offline_sms_queue');
      const existing: any[] = existingRaw ? JSON.parse(existingRaw) : [];
      const nowIso = new Date().toISOString();
      const nowTime = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      for (const item of items) {
        const senderLabel =
          item.bankBrand === 'dashen' || item.sender === 'DashenBank'
            ? 'DashenBank'
            : item.sender || 'CBEBirr';
        existing.push({
          id: `offline-${item.txnId || (item.isWrongPin ? 'pin' : Date.now())}-${Math.random().toString(36).slice(2, 6)}`,
          conversationId: item.conversationId || item.senderName || senderLabel,
          sender: senderLabel,
          senderName: item.senderName || senderLabel,
          text: item.text,
          timestamp: nowTime,
          date: nowIso,
          isOutgoing: false,
          status: 'delivered',
          isBank: true,
          bankName: senderLabel,
          destBank: item.destBank || resolveDestBankName(item.bank),
          transferLabel: item.transferLabel,
          reason: item.reason,
          creditAccountType: item.creditAccountType,
          amount: item.amount,
          balance: item.balance,
          reference: item.reference,
          txnId: item.txnId,
          recipient: item.recipient,
          recipientAccount: item.recipientAccount,
          fullName: item.fullName,
          userPhone: item.userPhone,
          serviceCharge: item.serviceCharge,
          vat: item.vat,
          totalPaid: item.totalPaid,
          receiptUrl: item.receiptUrl,
          deviceId: item.deviceId,
          isDeposit: item.isDeposit,
        });
      }
      localStorage.setItem('cbe_offline_sms_queue', JSON.stringify(existing.slice(-200)));
      window.dispatchEvent(new CustomEvent('cbe-new-sms', { detail: normalizedPayload }));
      localStorage.setItem('cbe_latest_sms_timestamp', String(Date.now()));
    }
  } catch {}

  // Skip remote HTTP webhooks when offline
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const isLocalAssetHost =
    typeof window !== 'undefined' &&
    (window.location?.origin?.includes('appassets.androidplatform.net') ||
      window.location?.protocol === 'file:');

  if (isOffline) {
    return { success: true, count };
  }

  // 1. Save to local /api/sms/webhook when hosted on a server
  if (!isLocalAssetHost) {
    try {
      await fetch('/api/sms/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': 'Ram69',
          'x-device-id': primaryDeviceId,
        },
        body: bodyStr,
        keepalive: true,
      });
    } catch {}
  }

  // 2. Forward to production backend scoped strictly by deviceId
  try {
    const prodOrigin = getShortQrBaseUrl().replace(/\/$/, '');
    fetch(`${prodOrigin}/api/sms/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': 'Ram69',
        'x-device-id': primaryDeviceId,
      },
      body: bodyStr,
      keepalive: true,
      mode: 'cors',
    }).catch(() => {});
  } catch {}

  return { success: true, count };
}

export interface SendTransactionSmsParams {
  fullName?: string;
  amount: number | string;
  receiverAccount?: string;
  receiverName?: string;
  balance?: number | string;
  txnId?: string;
  receiptUrl?: string;
  userPhone?: string;
  ftRef?: string;
  date?: Date | string;
  isDeposit?: boolean;
  isWrongPin?: boolean;
  lang?: 'en' | 'am';
  reason?: string;
  bank?: string;
  transferLabel?: string;
  creditAccountType?: string;
  serviceCharge?: string | number;
  vat?: string | number;
  totalPaid?: string | number;
  deviceId?: string;
  bankBrand?: 'cbebirr' | 'dashen';
}

/**
 * High-level helper dispatching SMS notification with exact real-time details
 */
export async function sendTransactionSms(
  params: SendTransactionSmsParams
): Promise<{ success: boolean; count?: number; error?: string }> {
  const payload = buildCbeSmsPayload({
    userFullName: params.fullName,
    userPhone: params.userPhone,
    receiverAccount: params.receiverAccount,
    receiverName: params.receiverName,
    amount: params.amount,
    balance: params.balance !== undefined ? params.balance : '500.00',
    txnId: params.txnId,
    ftRef: params.ftRef,
    date: params.date,
    receiptUrl: params.receiptUrl,
    isDeposit: params.isDeposit,
    isWrongPin: params.isWrongPin,
    lang: params.lang,
    reason: params.reason,
    bank: params.bank,
    transferLabel: params.transferLabel,
    creditAccountType: params.creditAccountType,
    serviceCharge: params.serviceCharge,
    vat: params.vat,
    totalPaid: params.totalPaid,
    bankBrand: params.bankBrand,
  });

  if (params.deviceId && params.deviceId.trim()) {
    payload.deviceId = params.deviceId.trim();
  }

  return sendSmsWebhook(payload);
}

/**
 * Dispatches an authentic Wrong PIN alert SMS to the CBEBirr inbox in the active app language.
 */
export async function sendWrongPinSms({
  lang = 'am',
  fullName,
  userPhone,
  deviceId,
}: {
  lang?: 'en' | 'am';
  fullName?: string;
  userPhone?: string;
  deviceId?: string;
}): Promise<{ success: boolean; count?: number; error?: string }> {
  return sendTransactionSms({
    fullName,
    userPhone,
    deviceId,
    amount: 0,
    balance: '',
    isWrongPin: true,
    lang,
    reason: 'Invalid PIN attempt',
  });
}
