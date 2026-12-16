import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import sharp from 'sharp';
import { jsPDF } from 'jspdf';
import { parse as parseOpentypeFont, type Font as OpentypeFont } from 'opentype.js';

export const dynamic = 'force-dynamic';
import { getReceiptAsync } from '@/lib/receipt-store';
import { generateMatchedSquareQrPngBuffer } from '@/lib/styled-qr';
import { amountToWords, formatReceiptDateDisplay, wrapReceiptLines } from '@/lib/receipt-format';
import { LIBERATION_SANS_BOLD_BASE64 } from '@/lib/receipt-font-data';

let cachedReceiptFont: OpentypeFont | null = null;
function getReceiptFont(): OpentypeFont | null {
  if (cachedReceiptFont) return cachedReceiptFont;
  try {
    const buf = Buffer.from(LIBERATION_SANS_BOLD_BASE64, 'base64');
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    cachedReceiptFont = parseOpentypeFont(ab);
    return cachedReceiptFont;
  } catch (err) {
    console.warn('Failed to parse embedded LiberationSans-Bold font:', err);
    return null;
  }
}

function svgText(
  font: OpentypeFont | null,
  text: string,
  x: number,
  y: number,
  options?: {
    fontSize?: number;
    fill?: string;
    anchor?: 'start' | 'middle' | 'end';
  }
): string {
  const str = String(text ?? '').replace(/[\u00A0\u200B\r\n\t]+/g, ' ');
  if (!str) return '';
  const fontSize = options?.fontSize ?? 22.2;
  const fill = options?.fill ?? '#141414';
  const anchor = options?.anchor ?? 'start';

  if (font) {
    let allGlyphsSupported = true;
    for (const ch of str) {
      if (ch === ' ') continue;
      if (font.charToGlyphIndex(ch) === 0) {
        allGlyphsSupported = false;
        break;
      }
    }
    if (allGlyphsSupported) {
      let drawX = x;
      if (anchor === 'middle' || anchor === 'end') {
        const w = font.getAdvanceWidth(str, fontSize);
        drawX = anchor === 'middle' ? x - w / 2 : x - w;
      }
      const d = font.getPath(str, drawX, y, fontSize).toPathData(2);
      return d ? `<path d="${d}" fill="${fill}" />` : '';
    }
  }

  return `<text x="${x}" y="${y}" font-size="${fontSize}" fill="${fill}" text-anchor="${anchor}">${escapeXml(str)}</text>`;
}

function escapeXml(unsafe: string): string {
  if (!unsafe) return '';
  return String(unsafe)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const ref = searchParams.get('TID') || searchParams.get('ref') || searchParams.get('tid') || '-';
    const stored = await getReceiptAsync(ref);

    if (
      stored?.brand === 'dashen' &&
      (searchParams.get('brand') || '').trim().toLowerCase() !== 'cbebirr'
    ) {
      const dashenUrl = req.nextUrl.clone();
      dashenUrl.pathname = `/r/${encodeURIComponent(ref)}`;
      dashenUrl.searchParams.set('brand', 'dashen');
      dashenUrl.searchParams.set('view', 'html');
      return NextResponse.redirect(dashenUrl);
    }

    const rawAmt = searchParams.get('amt') || (stored && stored.amt) || '0.00';
    const date = formatReceiptDateDisplay(searchParams.get('date') || (stored && stored.date) || '-');
    const rec = searchParams.get('rec') || searchParams.get('receiverAccount') || (stored && stored.rec) || '-';
    const recName = searchParams.get('name') || searchParams.get('receiverName') || (stored ? (stored.name || '') : '');
    const user = searchParams.get('user') || searchParams.get('fullName') || (stored && stored.user) || 'CBEBIRR CUSTOMER';
    let rawAcc = searchParams.get('PH') || searchParams.get('acc') || searchParams.get('userAcc') || (stored && stored.acc) || '';
    if (rawAcc.startsWith('251')) {
      rawAcc = rawAcc.slice(3);
    }
    const userAcc = rawAcc;
    const bank = searchParams.get('bank') || searchParams.get('destBank') || (stored && stored.bank) || '';
    const cleanDestBank = bank && !/^(all banks|cbebirr|cbe birr|cbe)$/i.test(bank.trim()) ? bank.trim() : '';
    const reason = searchParams.get('reason') || (stored && stored.reason) || (cleanDestBank ? 'Customer transfer to other banks via IPS' : 'Customer transfer to CBE account');
    const format = searchParams.get('format') || 'pdf';
    const inline = searchParams.get('inline') === '1' || searchParams.get('inline') === 'true';

    const parsedAmt = parseFloat(rawAmt);
    const numericAmt = !isNaN(parsedAmt) && parsedAmt >= 0 ? parsedAmt : 0;
    const formattedAmt = numericAmt.toFixed(2);
    const resolvedRef = stored?.ref || ref;
    const orderId = searchParams.get('orderId') || stored?.orderId || resolvedRef;
    const feeParam = searchParams.get('fee') || searchParams.get('serviceCharge') || (stored && stored.serviceCharge);
    const vatParam = searchParams.get('vat') || (stored && stored.vat);
    const totalPaidParam = searchParams.get('totalPaid') || (stored && stored.totalPaidAmount);

    const isBankOrWallet =
      Boolean(cleanDestBank) ||
      Boolean(feeParam && parseFloat(String(feeParam)) > 0) ||
      (reason && (reason.toLowerCase().includes('bank') || reason.toLowerCase().includes('wallet') || reason.toLowerCase().includes('ips')));

    let serviceCharge = '0.00';
    let vatAmount = '0.00';
    let totalPaid = formattedAmt;
    // Strictly convert ONLY the actual transferred principal amount (excluding transaction fee & VAT)
    const amountInWordsString = amountToWords(numericAmt);

    if (isBankOrWallet) {
      if (feeParam && !isNaN(parseFloat(feeParam)) && parseFloat(feeParam) > 0) {
        const sc = parseFloat(feeParam);
        const v = vatParam && !isNaN(parseFloat(vatParam)) ? parseFloat(vatParam) : +(sc * 0.15).toFixed(5);
        const td = totalPaidParam && !isNaN(parseFloat(totalPaidParam)) ? parseFloat(totalPaidParam) : +(numericAmt + sc + v).toFixed(2);
        serviceCharge = sc >= 0.005 && sc < 0.01 ? '0.01' : sc.toFixed(2);
        vatAmount = v.toFixed(2);
        totalPaid = td.toFixed(2);
      } else {
        const sc = Math.max(0.005, +(numericAmt * 0.005).toFixed(5));
        const v = +(sc * 0.15).toFixed(5);
        const td = +(numericAmt + sc + v).toFixed(2);
        serviceCharge = sc >= 0.005 && sc < 0.01 ? '0.01' : sc.toFixed(2);
        vatAmount = v.toFixed(2);
        totalPaid = td.toFixed(2);
      }
    }

    const forwardedHost = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
    const forwardedProto = req.headers.get('x-forwarded-proto') || 'https';
    const reqOrigin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : req.nextUrl.origin;
    const qrBase =
      reqOrigin &&
      reqOrigin.startsWith('https://') &&
      reqOrigin.length <= 50 &&
      !reqOrigin.includes('run.app') &&
      !reqOrigin.includes('localhost') &&
      !reqOrigin.includes('127.0.0.1') &&
      !reqOrigin.includes('0.0.0.0')
        ? reqOrigin.replace(/\/$/, '')
        : 'https://cbe-pay1-cbebirr-com.netlify.app';
    const qrTargetUrl = `${qrBase}/r/${encodeURIComponent(resolvedRef)}`;
    const qrBuffer = await generateMatchedSquareQrPngBuffer(qrTargetUrl, 208);

    const upperUser = user.toUpperCase();
    const debitAccountText = userAcc ? `${userAcc} - ${upperUser}` : upperUser;
    const isPhoneRec = rec.startsWith('09') || rec.startsWith('07') || (rec.startsWith('251') && rec.length >= 11);
    const creditLabel = cleanDestBank
      ? cleanDestBank
      : (isPhoneRec ? 'Customer E-money Account' : 'CBE Bank Account');
    const creditAccountText = `${rec} - ${creditLabel}`;

    const customerLines = wrapReceiptLines(upperUser, 25, 2);
    const creditLines = wrapReceiptLines(creditAccountText, 29, 2);
    const recvLines = recName ? wrapReceiptLines(recName, 29, 2) : [];
    const wordsLines = wrapReceiptLines(amountInWordsString, 66, 2);
    const wordsWrapped = wordsLines.length > 1;
    const reasonY = wordsWrapped ? 1488 : 1474;
    const channelY = wordsWrapped ? 1520 : 1506;

    const receiptFont = getReceiptFont();
    const t = (
      text: string,
      x: number,
      y: number,
      opts?: { fontSize?: number; fill?: string; anchor?: 'start' | 'middle' | 'end' }
    ) => svgText(receiptFont, text, x, y, opts);

    // High-resolution SVG overlay mapped onto 1330 x 1824 (2x of 665 x 912)
    // Text is rendered directly as vector paths from bundled LiberationSans-Bold.ttf
    // so serverless Linux runtimes (Vercel) without system fonts never render tofu boxes.
    const svgOverlay = Buffer.from(`
      <svg width="1330" height="1824" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <filter id="png-text-softness-dl" filterUnits="userSpaceOnUse" x="0" y="0" width="1330" height="1824">
            <feGaussianBlur in="SourceGraphic" stdDeviation="0.56" />
          </filter>
        </defs>

        <!-- LAYER 1: CRISP BACKGROUND-MATCHED MASKS -->
        <g>
          <rect x="472" y="0" width="412" height="34" fill="#800080" />
          <rect x="472" y="62" width="412" height="36" fill="#800080" />
          <rect x="616" y="112" width="120" height="32" fill="#800080" />

          <rect x="8" y="166" width="550" height="450" fill="#ffffff" />
          <rect x="692" y="166" width="628" height="408" fill="#ffffff" />

          <rect x="510" y="636.4" width="320" height="30" fill="#ffffff" />
          <rect x="8" y="710" width="230" height="264" fill="#ffffff" />
          <rect x="870" y="708" width="450" height="268" fill="#ffffff" />

          <rect x="520" y="1004" width="264" height="28" fill="#800080" />

          <rect x="1" y="1071" width="210" height="33" fill="#800080" />
          <rect x="570" y="1071" width="230" height="33" fill="#800080" />
          <rect x="1072" y="1071" width="120" height="33" fill="#800080" />

          <rect x="28" y="1121" width="500" height="44" fill="#ffffff" />
          <rect x="550" y="1121" width="400" height="44" fill="#ffffff" />
          <rect x="1076" y="1121" width="240" height="44" fill="#ffffff" />

          <rect x="876" y="1172" width="444" height="252" fill="#ffffff" />

          <rect x="8" y="1414" width="280" height="116" fill="#ffffff" />
          <rect x="350" y="1414" width="960" height="116" fill="#ffffff" />

          <rect x="264" y="1546" width="508" height="34.4" fill="#ffffff" />
          <rect x="224" y="1600" width="596" height="34" fill="#ffffff" />

          <rect x="1034" y="1536" width="216" height="216" fill="#ffffff" />
        </g>

        <!-- LAYER 2: 100% SCREENSHOT-MATCHED LAYOUT + VECTOR GLYPHS + PNG SOFTNESS -->
        <g
          filter="url(#png-text-softness-dl)"
          font-family="'Liberation Sans', 'DejaVu Sans', 'Noto Sans Ethiopic', 'Noto Sans', Arial, Helvetica, sans-serif"
          font-weight="700"
        >
          ${t('Commercial Bank of Ethiopia', 680, 26, { fontSize: 28.4, fill: '#ffffff', anchor: 'middle' })}
          ${t('VAT Invoice/ Customer Receipt', 680, 90, { fontSize: 26.4, fill: '#ffffff', anchor: 'middle' })}
          ${t('CBEBirr', 680, 138, { fontSize: 25, fill: '#ffffff', anchor: 'middle' })}

          ${t('Company Address & Other Information', 13, 191, { fontSize: 25.2, fill: '#080808' })}
          ${t('Country: Ethiopia', 13, 238)}
          ${t('City: Addis Ababa', 13, 269.6)}
          ${t('Address: Ras Desta Damtew St, 01, Kirkos', 13, 302.8)}
          ${t('Postal code: 255', 13, 336)}
          ${t('SWIFT Code: CBETETAA', 13, 369.2)}
          ${t('Email: info@cbe.com.et', 13, 402.4)}
          ${t('Tel: 251-551-50-04', 13, 435.6)}
          ${t('Fax: 251-551-45-22', 13, 468.8)}
          ${t('TIN 0000006966', 13, 502)}
          ${t('VAT Invoice No:', 13, 533.2)}
          ${t('VAT Registration No:011140', 13, 570.4)}
          ${t('VAT Registration Date: 01/01/2003', 13, 603.6)}

          ${t('Customer Information', 704, 191, { fontSize: 25.2, fill: '#080808' })}
          ${t('Customer Name:', 704, 238)}
          ${customerLines.map((line, i) => t(line, 954, 238 + i * 24)).join('')}
          ${t('Region:', 704, 269.6)}
          ${t('City:', 704, 302.8)}
          ${t('Sub city:', 704, 336)}
          ${t('Wereda/kebele:', 704, 369.2)}
          ${t('VAT Registration No:', 704, 402.4)}
          ${t('VAT Registration Date:', 704, 435.6)}
          ${t('TIN (TAX ID):', 704, 468.8)}
          ${t('Branch:', 704, 502)}
          ${t('TIN (TAX ID):', 708, 545)}

          ${t('Transaction Information', 671, 656, { fontSize: 25, fill: '#141414', anchor: 'middle' })}

          ${t('Debit Account', 13, 735)}
          ${t(debitAccountText, 887, 735, { fontSize: debitAccountText.length > 33 ? 19.8 : 22.2 })}

          ${t('Credit Account', 13, 771)}
          ${creditLines.map((line, i) => t(line, 887, 771 + i * 25.6, { fontSize: line.length > 32 ? 19.8 : 22.2 })).join('')}

          ${t('Receiver Name', 13, 826)}
          ${recvLines.map((line, i) => t(line, 887, 826 + i * 25.6, { fontSize: line.length > 32 ? 19.8 : 22.2 })).join('')}

          ${t('Order ID', 13, 895)}
          ${t(orderId, 887, 895)}

          ${t('Transaction Status', 13, 927)}
          ${t('Completed', 887, 927)}

          ${t('Reference', 13, 960)}

          ${t('Transaction Details', 657, 1025, { fontSize: 25, fill: '#ffffff', anchor: 'middle' })}

          ${t('Receipt Number', 5, 1093, { fontSize: 24.4, fill: '#ffffff' })}
          ${t('Transaction Date', 589, 1093, { fontSize: 24.4, fill: '#ffffff' })}
          ${t('Amount', 1085, 1093, { fontSize: 24.4, fill: '#ffffff' })}

          ${t(resolvedRef, 39, 1143)}
          ${t(date, 604, 1143)}
          ${t(formattedAmt, 1120, 1143)}

          ${t('Paid amount', 884, 1202)}
          ${t(formattedAmt, 1100, 1202)}

          ${t('Service Charge', 884, 1236)}
          ${t(serviceCharge, 1100, 1236)}

          ${t('Disaster Response', 884, 1270)}
          ${t('Contribution', 884, 1294)}
          ${t('0.00', 1100, 1280)}

          ${t('VAT', 884, 1336)}
          ${t(vatAmount, 1100, 1336)}

          ${t('Tip', 884, 1370)}
          ${t('0.00', 1100, 1370)}

          ${t('Total Paid Amount', 884, 1404)}
          ${t(totalPaid, 1100, 1404)}

          ${t('Total Amount in word', 13, 1440)}
          ${wordsLines.map((line, i) => t(line, 371, 1440 + i * 23, { fontSize: line.length > 52 ? 19.6 : 21.8 })).join('')}

          ${t('Payment Reason', 13, reasonY)}
          ${t(reason, 371, reasonY)}

          ${t('Payment Channel', 13, channelY)}
          ${t('API', 371, channelY)}

          ${t('The Bank you can always rely on!', 522, 1574, { fontSize: 27, fill: '#881288', anchor: 'middle' })}
          ${t('© 2026 Commercial Bank of Ethiopia. All rights reserved', 522, 1626, { fontSize: 21.6, fill: '#141414', anchor: 'middle' })}
        </g>
      </svg>
    `);

    const templatePath = path.join(process.cwd(), 'public', 'screens', 'official_receipt_hq.png');
    if (!fs.existsSync(templatePath)) {
      return NextResponse.json({ error: 'Official receipt template not found' }, { status: 404 });
    }

    const compositedPngBuffer = await sharp(templatePath)
      .composite([
        { input: svgOverlay, top: 0, left: 0 },
        { input: qrBuffer, top: 1540, left: 1038 },
      ])
      .png({ quality: 95 })
      .toBuffer();

    if (format === 'png') {
      const uint8 = new Uint8Array(compositedPngBuffer);
      return new NextResponse(uint8, {
        headers: {
          'Content-Type': 'image/png',
          'Content-Disposition': `attachment; filename="CBEBirr_Receipt_${ref}.png"`,
          'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
        },
      });
    }

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const base64Data = compositedPngBuffer.toString('base64');
    doc.addImage(`data:image/png;base64,${base64Data}`, 'PNG', 0, 0, 210, 288, undefined, 'FAST');

    const pdfArrayBuffer = doc.output('arraybuffer');
    const pdfUint8 = new Uint8Array(pdfArrayBuffer);

    const dispositionType = inline ? 'inline' : 'attachment';
    return new NextResponse(pdfUint8, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `${dispositionType}; filename="CBEBirr_Receipt_${ref}.pdf"`,
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      },
    });
  } catch (error) {
    console.error('Error generating official receipt file:', error);
    return NextResponse.json({ error: 'Failed to generate official receipt' }, { status: 500 });
  }
}
