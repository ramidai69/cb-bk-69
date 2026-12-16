import { generateMatchedSquareQrDataUrl } from './styled-qr';
import { getShortQrBaseUrl } from './sms-webhook';
import { amountToWords, formatReceiptDateDisplay, wrapReceiptLines } from './receipt-format';

export interface ReceiptData {
  ref: string;
  orderId?: string;
  amt: string;
  date: string;
  rec: string;
  name?: string;
  user?: string;
  acc?: string;
  reason?: string;
  bank?: string;
  serviceCharge?: string;
  vat?: string;
  totalPaid?: string;
  brand?: 'cbebirr' | 'dashen';
}

/**
 * Generates an authentic CBEBirr Official VAT Receipt PDF using the exact authentic template image.
 * 100% identical to the in-app Official Receipt view (Bold 700, 5 fee rows, rightward amounts, transfer-only words).
 */
export async function generateClientReceiptPdf(data: ReceiptData): Promise<{ blob: Blob; base64: string }> {
  const ref = data.ref || '-';
  const orderId = data.orderId || ref;
  const amtNum = parseFloat(data.amt) || 0;
  const formattedAmt = amtNum.toFixed(2);
  const user = (data.user || 'CBEBIRR CUSTOMER').toUpperCase();
  const acc = data.acc || '';
  const rec = data.rec || '-';
  const recName = data.name || '';
  const date = formatReceiptDateDisplay(data.date || '-');
  const bank = data.bank || '';
  const cleanDestBank = bank && !/^(all banks|cbebirr|cbe birr|cbe)$/i.test(bank.trim()) ? bank.trim() : '';
  const reason = data.reason || (cleanDestBank ? 'Customer transfer to other banks via IPS' : 'Customer transfer to CBE account');
  const sc = data.serviceCharge && parseFloat(data.serviceCharge) > 0 ? parseFloat(data.serviceCharge).toFixed(2) : '0.00';
  const vat = data.vat && parseFloat(data.vat) > 0 ? parseFloat(data.vat).toFixed(2) : '0.00';
  const total = data.totalPaid && parseFloat(data.totalPaid) > 0 ? parseFloat(data.totalPaid).toFixed(2) : formattedAmt;
  // Strictly convert ONLY the actual transferred principal amount (excluding fees & VAT)
  const words = amountToWords(amtNum);

  const debitAccountText = acc ? `${acc} - ${user}` : user;
  const isPhoneRec = rec.startsWith('09') || rec.startsWith('07') || (rec.startsWith('251') && rec.length >= 11);
  const creditLabel = cleanDestBank
    ? cleanDestBank
    : (isPhoneRec ? 'Customer E-money Account' : 'CBE Bank Account');
  const creditAccountText = `${rec} - ${creditLabel}`;

  const customerLines = wrapReceiptLines(user, 25, 2);
  const creditLines = wrapReceiptLines(creditAccountText, 29, 2);
  const recvLines = recName ? wrapReceiptLines(recName, 29, 2) : [];
  const wordsLines = wrapReceiptLines(words, 66, 2);
  const wordsWrapped = wordsLines.length > 1;
  const reasonY = wordsWrapped ? 1488 : 1474;
  const channelY = wordsWrapped ? 1520 : 1506;

  // Offscreen Canvas composite (1330 x 1824 = exact 2x of 665 x 912)
  return new Promise<{ blob: Blob; base64: string }>((resolve, reject) => {
    const bgImg = new Image();
    bgImg.crossOrigin = 'anonymous';
    bgImg.onload = async () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1330;
        canvas.height = 1824;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not get canvas context');

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bgImg, 0, 0, canvas.width, canvas.height);

        // LAYER 1: CRISP BACKGROUND-MATCHED MASKS (no blur)
        ctx.filter = 'none';
        ctx.fillStyle = '#800080';
        ctx.fillRect(472, 0, 412, 34);
        ctx.fillRect(472, 62, 412, 36);
        ctx.fillRect(616, 112, 120, 32);
        ctx.fillRect(520, 1004, 264, 28);
        ctx.fillRect(1, 1071, 210, 33);
        ctx.fillRect(570, 1071, 230, 33);
        ctx.fillRect(1072, 1071, 120, 33);

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(8, 166, 550, 450);
        ctx.fillRect(692, 166, 628, 408);
        ctx.fillRect(510, 636.4, 320, 30);
        ctx.fillRect(8, 710, 230, 264);
        ctx.fillRect(870, 708, 450, 268);
        ctx.fillRect(28, 1121, 500, 44);
        ctx.fillRect(550, 1121, 400, 44);
        ctx.fillRect(1076, 1121, 240, 44);
        ctx.fillRect(876, 1172, 444, 252);
        ctx.fillRect(8, 1414, 280, 116);
        ctx.fillRect(350, 1414, 960, 116);
        ctx.fillRect(264, 1546, 508, 34.4);
        ctx.fillRect(224, 1600, 596, 34);

        // LAYER 2: TEXT (Bold 700 + subtle PNG softness)
        const baseFontStack = "'Liberation Sans', Arial, Helvetica, sans-serif";
        if ('filter' in ctx) {
          ctx.filter = 'blur(0.4px)';
        }

        // Header White Texts
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = `700 28.4px ${baseFontStack}`;
        ctx.fillText('Commercial Bank of Ethiopia', 680, 26);
        ctx.font = `700 26.4px ${baseFontStack}`;
        ctx.fillText('VAT Invoice/ Customer Receipt', 680, 90);
        ctx.font = `700 25px ${baseFontStack}`;
        ctx.fillText('CBEBirr', 680, 138);

        // Section headings
        ctx.textAlign = 'left';
        ctx.fillStyle = '#080808';
        ctx.font = `700 25.2px ${baseFontStack}`;
        ctx.fillText('Company Address & Other Information', 13, 191);
        ctx.fillText('Customer Information', 704, 191);

        // Body text
        ctx.fillStyle = '#141414';
        ctx.font = `700 22.2px ${baseFontStack}`;

        // Left Column
        ctx.fillText('Country: Ethiopia', 13, 238);
        ctx.fillText('City: Addis Ababa', 13, 269.6);
        ctx.fillText('Address: Ras Desta Damtew St, 01, Kirkos', 13, 302.8);
        ctx.fillText('Postal code: 255', 13, 336);
        ctx.fillText('SWIFT Code: CBETETAA', 13, 369.2);
        ctx.fillText('Email: info@cbe.com.et', 13, 402.4);
        ctx.fillText('Tel: 251-551-50-04', 13, 435.6);
        ctx.fillText('Fax: 251-551-45-22', 13, 468.8);
        ctx.fillText('TIN 0000006966', 13, 502);
        ctx.fillText('VAT Invoice No:', 13, 533.2);
        ctx.fillText('VAT Registration No:011140', 13, 570.4);
        ctx.fillText('VAT Registration Date: 01/01/2003', 13, 603.6);

        // Right Column
        ctx.fillText('Customer Name:', 704, 238);
        customerLines.forEach((line, i) => ctx.fillText(line, 954, 238 + i * 24));
        ctx.fillText('Region:', 704, 269.6);
        ctx.fillText('City:', 704, 302.8);
        ctx.fillText('Sub city:', 704, 336);
        ctx.fillText('Wereda/kebele:', 704, 369.2);
        ctx.fillText('VAT Registration No:', 704, 402.4);
        ctx.fillText('VAT Registration Date:', 704, 435.6);
        ctx.fillText('TIN (TAX ID):', 704, 468.8);
        ctx.fillText('Branch:', 704, 502);
        ctx.fillText('TIN (TAX ID):', 708, 545);

        // Section 1 Heading
        ctx.textAlign = 'center';
        ctx.font = `700 25px ${baseFontStack}`;
        ctx.fillText('Transaction Information', 671, 656);

        // Transaction Info
        ctx.textAlign = 'left';
        ctx.font = `700 22.2px ${baseFontStack}`;
        ctx.fillText('Debit Account', 13, 735);
        ctx.font = `700 ${debitAccountText.length > 33 ? '19.8' : '22.2'}px ${baseFontStack}`;
        ctx.fillText(debitAccountText, 887, 735);

        ctx.font = `700 22.2px ${baseFontStack}`;
        ctx.fillText('Credit Account', 13, 771);
        creditLines.forEach((line, i) => {
          ctx.font = `700 ${line.length > 32 ? '19.8' : '22.2'}px ${baseFontStack}`;
          ctx.fillText(line, 887, 771 + i * 25.6);
        });

        ctx.font = `700 22.2px ${baseFontStack}`;
        ctx.fillText('Receiver Name', 13, 826);
        recvLines.forEach((line, i) => {
          ctx.font = `700 ${line.length > 32 ? '19.8' : '22.2'}px ${baseFontStack}`;
          ctx.fillText(line, 887, 826 + i * 25.6);
        });

        ctx.font = `700 22.2px ${baseFontStack}`;
        ctx.fillText('Order ID', 13, 895);
        ctx.fillText(orderId, 887, 895);
        ctx.fillText('Transaction Status', 13, 927);
        ctx.fillText('Completed', 887, 927);
        ctx.fillText('Reference', 13, 960);

        // Section 2 Heading & Table Headers
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = `700 25px ${baseFontStack}`;
        ctx.fillText('Transaction Details', 657, 1025);

        ctx.textAlign = 'left';
        ctx.font = `700 24.4px ${baseFontStack}`;
        ctx.fillText('Receipt Number', 5, 1093);
        ctx.fillText('Transaction Date', 589, 1093);
        ctx.fillText('Amount', 1085, 1093);

        // Table Row & Fee Summary (all amounts left-aligned so large numbers grow RIGHTWARD)
        ctx.fillStyle = '#141414';
        ctx.font = `700 22.2px ${baseFontStack}`;
        ctx.fillText(ref, 39, 1143);
        ctx.fillText(date, 604, 1143);
        ctx.fillText(formattedAmt, 1120, 1143);

        ctx.fillText('Paid amount', 884, 1202);
        ctx.fillText(formattedAmt, 1100, 1202);

        ctx.fillText('Service Charge', 884, 1236);
        ctx.fillText(sc, 1100, 1236);

        ctx.fillText('Disaster Response', 884, 1270);
        ctx.fillText('Contribution', 884, 1294);
        ctx.fillText('0.00', 1100, 1280);

        ctx.fillText('VAT', 884, 1336);
        ctx.fillText(vat, 1100, 1336);

        ctx.fillText('Tip', 884, 1370);
        ctx.fillText('0.00', 1100, 1370);

        ctx.fillText('Total Paid Amount', 884, 1404);
        ctx.fillText(total, 1100, 1404);

        // Bottom Summary
        ctx.fillText('Total Amount in word', 13, 1440);
        wordsLines.forEach((line, i) => {
          ctx.font = `700 ${line.length > 52 ? '19.6' : '21.8'}px ${baseFontStack}`;
          ctx.fillText(line, 371, 1440 + i * 23);
        });

        ctx.font = `700 22.2px ${baseFontStack}`;
        ctx.fillText('Payment Reason', 13, reasonY);
        ctx.fillText(reason, 371, reasonY);
        ctx.fillText('Payment Channel', 13, channelY);
        ctx.fillText('API', 371, channelY);

        // Footer
        ctx.textAlign = 'center';
        ctx.fillStyle = '#881288';
        ctx.font = `700 27px ${baseFontStack}`;
        ctx.fillText('The Bank you can always rely on!', 522, 1574);

        ctx.fillStyle = '#141414';
        ctx.font = `700 21.6px ${baseFontStack}`;
        ctx.fillText('© 2026 Commercial Bank of Ethiopia. All rights reserved', 522, 1626);

        // LAYER 3: Crisp 33x33 Version 4 live QR code (always reset filter to none!)
        ctx.filter = 'none';
        try {
          const qrTarget = `${getShortQrBaseUrl()}/r/${encodeURIComponent(ref)}`;
          const qrDataUrl = await generateMatchedSquareQrDataUrl(qrTarget, 240);
          const qrImg = new Image();
          await new Promise<void>((resQr) => {
            qrImg.onload = () => resQr();
            qrImg.onerror = () => resQr();
            qrImg.src = qrDataUrl;
          });
          if (qrImg.complete && qrImg.naturalWidth > 0) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(1034, 1536, 216, 216);
            ctx.drawImage(qrImg, 1038, 1540, 208, 208);
          }
        } catch {}

        const pngDataUrl = canvas.toDataURL('image/png', 0.95);
        const { jsPDF } = await import('jspdf');
        const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        doc.addImage(pngDataUrl, 'PNG', 0, 0, 210, 288, undefined, 'FAST');

        const arrayBuffer = doc.output('arraybuffer');
        const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
        const base64 = doc.output('datauristring').split(',')[1] || '';
        resolve({ blob, base64 });
      } catch (err) {
        reject(err);
      }
    };
    bgImg.onerror = () => reject(new Error('Failed to load official receipt template'));
    bgImg.src = '/screens/official_receipt_hq.png';
  });
}

export async function generateDashenReceiptPdf(data: ReceiptData): Promise<{ blob: Blob; base64: string }> {
  const ref = data.ref || 'FT26114DSH88';
  const orderId = data.orderId || ref;
  const amtNum = parseFloat(data.amt) || 0;
  const formattedAmt = amtNum.toFixed(2);
  const user = (data.user || 'DASHEN BANK CUSTOMER').toUpperCase();
  const acc = data.acc || '-';
  const rec = data.rec || '-';
  const recName = data.name || 'Beneficiary';
  const date = data.date || '-';
  const reason = data.reason || 'Digital Fund Transfer';
  const rawBank = (data.bank || '').trim();
  const destBank =
    !rawBank || /^(all banks|dashen|dashen bank|dashen superapp)$/i.test(rawBank)
      ? 'Dashen Bank S.C.'
      : rawBank;
  const sc = data.serviceCharge && parseFloat(data.serviceCharge) > 0 ? parseFloat(data.serviceCharge).toFixed(2) : '0.00';
  const vat = data.vat && parseFloat(data.vat) > 0 ? parseFloat(data.vat).toFixed(2) : '0.00';
  const total = data.totalPaid && parseFloat(data.totalPaid) > 0 ? parseFloat(data.totalPaid).toFixed(2) : (amtNum + parseFloat(sc) + parseFloat(vat)).toFixed(2);
  const words = amountToWords(amtNum);

  const canvas = document.createElement('canvas');
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  const font = "'Liberation Sans', Arial, Helvetica, sans-serif";

  // White paper background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Header Navy Banner
  ctx.fillStyle = '#012169';
  ctx.fillRect(0, 0, canvas.width, 250);

  // Gold accent strip
  ctx.fillStyle = '#C8962E';
  ctx.fillRect(0, 250, canvas.width, 10);

  // Optional Dashen Logo
  try {
    const logo = new Image();
    logo.crossOrigin = 'anonymous';
    await new Promise<void>((resLogo) => {
      logo.onload = () => resLogo();
      logo.onerror = () => resLogo();
      logo.src = '/dashen-assets/DashenLogo2.png';
    });
    if (logo.complete && logo.naturalWidth > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(60, 48, 120, 120);
      ctx.drawImage(logo, 70, 58, 100, 100);
    }
  } catch {}

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = `700 42px ${font}`;
  ctx.fillText('DASHEN BANK S.C.', 210, 102);
  ctx.fillStyle = '#F5D061';
  ctx.font = `700 24px ${font}`;
  ctx.fillText('Always One Step Ahead!  •  Official Transaction Advice', 210, 145);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = `400 20px ${font}`;
  ctx.fillText('TIN: 0000018815   |   VAT Reg: 011258   |   SWIFT: DASHETAA   |   Addis Ababa, Ethiopia', 60, 220);

  // Status & Reference ribbon
  ctx.fillStyle = '#f4f7fb';
  ctx.fillRect(0, 260, canvas.width, 100);
  ctx.fillStyle = '#047857';
  ctx.font = `700 26px ${font}`;
  ctx.fillText('✔ TRANSACTION COMPLETED', 60, 320);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `600 20px ${font}`;
  ctx.fillText('Reference No.', canvas.width - 60, 298);
  ctx.fillStyle = '#012169';
  ctx.font = `700 28px ${font}`;
  ctx.fillText(ref, canvas.width - 60, 336);

  // Primary Amount Centerpiece
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = `600 22px ${font}`;
  ctx.fillText('TRANSFERRED AMOUNT', canvas.width / 2, 430);
  ctx.fillStyle = '#012169';
  ctx.font = `700 62px ${font}`;
  ctx.fillText(`ETB ${Number(formattedAmt).toLocaleString('en-US', { minimumFractionDigits: 2 })}`, canvas.width / 2, 505);
  ctx.fillStyle = '#475569';
  ctx.font = `400 24px ${font}`;
  ctx.fillText(date, canvas.width / 2, 550);

  // Details Rows
  const rows: Array<[string, string]> = [
    ['Payer / Customer Name', user],
    ['Debit Account', acc],
    ['Receiver / Beneficiary Name', recName],
    ['Credit Account / Wallet', rec],
    ['Destination Institution', destBank],
    ['Payment Channel', 'Dashen SuperApp'],
    ['Order ID', orderId],
    ['Payment Narrative', reason],
  ];

  let y = 630;
  for (const [label, val] of rows) {
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(60, y + 24);
    ctx.lineTo(canvas.width - 60, y + 24);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#64748b';
    ctx.font = `600 24px ${font}`;
    ctx.fillText(label, 60, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 24px ${font}`;
    ctx.fillText(String(val || '-').slice(0, 44), canvas.width - 60, y);
    y += 72;
  }

  // Fee Breakdown Box
  y += 20;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(60, y, canvas.width - 120, 260);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.strokeRect(60, y, canvas.width - 120, 260);

  const feeRows: Array<[string, string, boolean]> = [
    ['Principal Amount', `ETB ${formattedAmt}`, false],
    ['Service Charge', `ETB ${sc}`, false],
    ['VAT (15%)', `ETB ${vat}`, false],
    ['Total Debited', `ETB ${total}`, true],
  ];
  let fy = y + 48;
  for (const [k, v, bold] of feeRows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = bold ? '#012169' : '#475569';
    ctx.font = `${bold ? '700 28px' : '600 24px'} ${font}`;
    ctx.fillText(k, 90, fy);

    ctx.textAlign = 'right';
    ctx.fillText(v, canvas.width - 90, fy);
    fy += 50;
  }

  // Words
  ctx.textAlign = 'left';
  ctx.fillStyle = '#334155';
  ctx.font = `600 21px ${font}`;
  const wordsWrapped = wrapReceiptLines(`Amount in Words: ${words}`, 76, 2);
  wordsWrapped.forEach((line, idx) => {
    ctx.fillText(line, 60, y + 305 + idx * 30);
  });

  // Verification QR & Footer
  try {
    const qrTarget = `${getShortQrBaseUrl()}/r/${encodeURIComponent(ref)}?brand=dashen`;
    const qrDataUrl = await generateMatchedSquareQrDataUrl(qrTarget, 240);
    const qrImg = new Image();
    await new Promise<void>((resQr) => {
      qrImg.onload = () => resQr();
      qrImg.onerror = () => resQr();
      qrImg.src = qrDataUrl;
    });
    if (qrImg.complete && qrImg.naturalWidth > 0) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(canvas.width - 280, 1460, 220, 220);
      ctx.strokeStyle = '#cbd5e1';
      ctx.strokeRect(canvas.width - 280, 1460, 220, 220);
      ctx.drawImage(qrImg, canvas.width - 270, 1470, 200, 200);
    }
  } catch {}

  ctx.textAlign = 'left';
  ctx.fillStyle = '#012169';
  ctx.font = `700 24px ${font}`;
  ctx.fillText('Dashen Bank Digital Verification', 60, 1525);
  ctx.fillStyle = '#475569';
  ctx.font = `400 21px ${font}`;
  ctx.fillText('Scan the QR code to verify this receipt online.', 60, 1565);
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('© 2026 Dashen Bank S.C. All rights reserved.', 60, 1615);

  const pngDataUrl = canvas.toDataURL('image/png', 0.95);
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.addImage(pngDataUrl, 'PNG', 0, 0, 210, 297, undefined, 'FAST');

  const arrayBuffer = doc.output('arraybuffer');
  const blob = new Blob([arrayBuffer], { type: 'application/pdf' });
  const base64 = doc.output('datauristring').split(',')[1] || '';
  return { blob, base64 };
}

/**
 * Universal downloader for the authentic CBEBirr / Dashen Official Receipt.
 * Downloads the exact authentic VAT receipt PDF in all environments:
 * - Native Android APK (direct to /sdcard/Download/)
 * - Mobile Chrome / Safari
 * - Desktop Browser
 */
export async function downloadReceiptPdfUniversally(
  data: ReceiptData,
  onProgress?: (msg: string) => void
): Promise<boolean> {
  const isDashen = data.brand === 'dashen';
  const ref = data.ref || (isDashen ? 'FT26114DSH88' : 'FT262413JRB4');
  const fileName = isDashen
    ? `Dashen_Official_Receipt_${ref}.pdf`
    : `CBEBirr_Official_Receipt_${ref}.pdf`;

  if (onProgress) onProgress('ኦፊሴላዊ ደረሰኝ በማዘጋጀት ላይ... (PDF)');

  let pdfBlob: Blob | null = null;
  let pdfBase64: string | null = null;

  const isOfflineOrStaticApk =
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    (typeof window !== 'undefined' &&
      (window.location?.origin?.includes('appassets.androidplatform.net') ||
        window.location?.protocol === 'file:'));

  if (!isOfflineOrStaticApk && !isDashen) {
    try {
      const query = new URLSearchParams({
        format: 'pdf',
        ref: data.ref || '',
        amt: data.amt || '',
        date: data.date || '',
        rec: data.rec || '',
        name: data.name || '',
        user: data.user || '',
        acc: data.acc || '',
        reason: data.reason || '',
        bank: data.bank || '',
        fee: data.serviceCharge || '',
        vat: data.vat || '',
        totalPaid: data.totalPaid || '',
        _v: '2',
      });

      const res = await fetch(`/api/receipt/download?${query.toString()}`, { cache: 'no-store' });
      if (res.ok && res.headers.get('content-type')?.includes('application/pdf')) {
        pdfBlob = await res.blob();
        const reader = new FileReader();
        pdfBase64 = await new Promise<string>((resolve) => {
          reader.onloadend = () => {
            const resStr = reader.result as string;
            resolve(resStr.split(',')[1] || '');
          };
          reader.readAsDataURL(pdfBlob!);
        });
      }
    } catch (err) {
      console.warn('Server route unavailable or offline, generating authentic receipt locally:', err);
    }
  }

  if (!pdfBlob || !pdfBase64) {
    try {
      const generated = isDashen
        ? await generateDashenReceiptPdf(data)
        : await generateClientReceiptPdf(data);
      pdfBlob = generated.blob;
      pdfBase64 = generated.base64;
    } catch (clientErr) {
      console.error('Client receipt generation error:', clientErr);
    }
  }

  if (!pdfBlob || !pdfBase64) {
    if (onProgress) onProgress('ደረሰኝ ማዘጋጀት አልተቻለም (Failed)');
    return false;
  }

  if (typeof window !== 'undefined' && (window as any).Android) {
    const androidObj = (window as any).Android;
    if (typeof androidObj.saveBase64Pdf === 'function') {
      try {
        androidObj.saveBase64Pdf(pdfBase64, fileName);
        if (onProgress) onProgress(`ትክክለኛው ደረሰኝ በስልክዎ Downloads ፎልደር ተቀምጧል (${fileName})`);
        return true;
      } catch (err) {
        console.warn('Android saveBase64Pdf call failed:', err);
      }
    }
  }

  try {
    const blobUrl = window.URL.createObjectURL(pdfBlob);
    const link = document.createElement('a');
    link.style.display = 'none';
    link.href = blobUrl;
    link.download = fileName;
    link.setAttribute('download', fileName);
    document.body.appendChild(link);
    link.click();

    setTimeout(() => {
      if (document.body.contains(link)) document.body.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    }, 4000);

    if (onProgress) onProgress(`ደረሰኝ ወርዷል (${fileName})`);
    return true;
  } catch (downloadErr) {
    console.error('Browser download error:', downloadErr);
    if (onProgress) onProgress('የማውረድ ስህተት ተከስቷል');
    return false;
  }
}
