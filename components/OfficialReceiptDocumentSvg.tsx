'use client';

import React, { useId } from 'react';
import { Arimo } from 'next/font/google';
import { wrapReceiptLines } from '@/lib/receipt-format';

const arimo = Arimo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

export interface OfficialReceiptSvgProps {
  id?: string;
  customerName: string;
  debitAccount: string;
  creditAccount: string;
  receiverName?: string;
  orderId: string;
  receiptNumber: string;
  transactionDate: string;
  amount: string;
  serviceCharge: string;
  disasterContribution?: string;
  vat: string;
  tip?: string;
  totalPaidAmount: string;
  totalAmountInWords: string;
  paymentReason: string;
  paymentChannel?: string;
  transactionStatus?: string;
  referenceVal?: string;
  qrDataUrl?: string;
  fontWeight?: string;
  inkColor?: string;
  softnessStdDev?: number;
}

export default function OfficialReceiptDocumentSvg({
  id = 'official-vat-receipt-svg',
  customerName,
  debitAccount,
  creditAccount,
  receiverName = '',
  orderId,
  receiptNumber,
  transactionDate,
  amount,
  serviceCharge,
  disasterContribution = '0.00',
  vat,
  tip = '0.00',
  totalPaidAmount,
  totalAmountInWords,
  paymentReason,
  paymentChannel = 'API',
  transactionStatus = 'Completed',
  referenceVal = '',
  qrDataUrl,
  fontWeight = '700',
  inkColor = '#141414',
  softnessStdDev = 0.28,
}: OfficialReceiptSvgProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const filterId = `png-text-softness-${uid || 'rx'}`;
  const textFilterAttr = softnessStdDev > 0 ? `url(#${filterId})` : undefined;
  const fontFamily = `${arimo.style.fontFamily}, 'Liberation Sans', Arial, Helvetica, sans-serif`;

  const customerLines = wrapReceiptLines(customerName, 25, 2);
  const creditLines = wrapReceiptLines(creditAccount, 29, 2);
  const receiverLines = receiverName ? wrapReceiptLines(receiverName, 29, 2) : [];
  const wordsLines = wrapReceiptLines(totalAmountInWords, 66, 2);

  // Smooth vertical spacing if amount-in-words wraps onto 2 lines (placed cleanly below Total Paid Amount)
  const wordsWrapped = wordsLines.length > 1;
  const reasonY = wordsWrapped ? 744 : 737;
  const channelY = wordsWrapped ? 760 : 753;

  return (
    <svg
      id={id}
      viewBox="0 0 665 912"
      className="w-full h-auto block select-none pointer-events-none"
      style={{ shapeRendering: 'geometricPrecision', textRendering: 'geometricPrecision' }}
    >
      <defs>
        {softnessStdDev > 0 && (
          <filter
            id={filterId}
            filterUnits="userSpaceOnUse"
            x="0"
            y="0"
            width="665"
            height="912"
          >
            <feGaussianBlur in="SourceGraphic" stdDeviation={softnessStdDev} />
          </filter>
        )}
      </defs>

      {/* Untouched authentic background graphics: CBE emblem, CBEBirr Plus icon, borders, circular stamp */}
      <image
        href="/screens/official_receipt_hq.png"
        width="665"
        height="912"
        preserveAspectRatio="none"
        style={{ imageRendering: '-webkit-optimize-contrast' }}
      />

      {/* LAYER 1: CRISP BACKGROUND-MATCHED MASKS (TEXT ONLY — ZERO GRAPHICS) */}
      <g>
        {/* Header Banner Text Masks (#800080 — leaves top-left emblem & top-right CBEBirr Plus icon untouched) */}
        <rect x="236" y="0" width="206" height="17" fill="#800080" />
        <rect x="236" y="31" width="206" height="18" fill="#800080" />
        <rect x="308" y="56" width="60" height="16" fill="#800080" />

        {/* Left Column: Company Address & Other Information */}
        <rect x="4" y="83" width="275" height="225" fill="#ffffff" />

        {/* Right Column: Customer Information Labels & Customer Name Value */}
        <rect x="346" y="83" width="314" height="204" fill="#ffffff" />

        {/* Section 1 Heading ("Transaction Information" — cleanly between black lines y=317 & y=340) */}
        <rect x="255" y="318.2" width="160" height="15" fill="#ffffff" />

        {/* Transaction Info Left Labels (x=4..119, completely left of CBE Stamp) */}
        <rect x="4" y="355" width="115" height="132" fill="#ffffff" />

        {/* Transaction Info Right Values (x=435..660, completely right of CBE Stamp) */}
        <rect x="435" y="354" width="225" height="134" fill="#ffffff" />

        {/* Section 2 Heading ("Transaction Details" — strictly inside #800080 bar) */}
        <rect x="260" y="502" width="132" height="14" fill="#800080" />

        {/* Table Header Labels (strictly inside #800080 bar; x=0.5 covers Receipt Number R completely) */}
        <rect x="0.5" y="535.5" width="105" height="16.5" fill="#800080" />
        <rect x="285" y="535.5" width="115" height="16.5" fill="#800080" />
        <rect x="536" y="535.5" width="60" height="16.5" fill="#800080" />

        {/* Table Values Row */}
        <rect x="14" y="560.5" width="250" height="22" fill="#ffffff" />
        <rect x="275" y="560.5" width="200" height="22" fill="#ffffff" />
        <rect x="538" y="560.5" width="120" height="22" fill="#ffffff" />

        {/* Fee Summary Labels & Values (covers old rows completely through Total Paid Amount) */}
        <rect x="438" y="586" width="222" height="126" fill="#ffffff" />

        {/* Bottom Summary Labels & Values (below Total Paid Amount, above footer slogan) */}
        <rect x="4" y="707" width="140" height="58" fill="#ffffff" />
        <rect x="175" y="707" width="480" height="58" fill="#ffffff" />

        {/* Footer Slogan (stops strictly above purple divider line y=791.5..794) */}
        <rect x="132" y="773" width="254" height="17.2" fill="#ffffff" />

        {/* Footer Copyright (strictly below purple divider line) */}
        <rect x="112" y="800" width="298" height="17" fill="#ffffff" />

        {/* Crisp QR White Slot */}
        {qrDataUrl && <rect x="517" y="768" width="108" height="108" fill="#ffffff" />}
      </g>

      {/* LAYER 2: 100% SCREENSHOT-MATCHED LAYOUT + BOLD 700 + PNG SOFTNESS */}
      <g
        filter={textFilterAttr}
        fontFamily={fontFamily}
        fill={inkColor}
        fontSize="11.1"
        fontWeight={fontWeight}
      >
        {/* Header White Texts */}
        <g fill="#ffffff" fontWeight={fontWeight} textAnchor="middle">
          <text x="340" y="13" fontSize="14.2">
            Commercial Bank of Ethiopia
          </text>
          <text x="340" y="45" fontSize="13.2">
            VAT Invoice/ Customer Receipt
          </text>
          <text x="340" y="69" fontSize="12.5">
            CBEBirr
          </text>
        </g>

        {/* Left Column: Company Address & Other Information */}
        <text x="6.5" y="95.5" fontSize="12.6" fontWeight="700" fill="#080808">
          Company Address &amp; Other Information
        </text>
        <text x="6.5" y="119">Country: Ethiopia</text>
        <text x="6.5" y="134.8">City: Addis Ababa</text>
        <text x="6.5" y="151.4">Address: Ras Desta Damtew St, 01, Kirkos</text>
        <text x="6.5" y="168">Postal code: 255</text>
        <text x="6.5" y="184.6">SWIFT Code: CBETETAA</text>
        <text x="6.5" y="201.2">Email: info@cbe.com.et</text>
        <text x="6.5" y="217.8">Tel: 251-551-50-04</text>
        <text x="6.5" y="234.4">Fax: 251-551-45-22</text>
        <text x="6.5" y="251">TIN 0000006966</text>
        <text x="6.5" y="266.6">VAT Invoice No:</text>
        <text x="6.5" y="285.2">VAT Registration No:011140</text>
        <text x="6.5" y="301.8">VAT Registration Date: 01/01/2003</text>

        {/* Right Column: Customer Information */}
        <text x="352" y="95.5" fontSize="12.6" fontWeight="700" fill="#080808">
          Customer Information
        </text>
        <text x="352" y="119">Customer Name:</text>
        {customerLines.map((line, i) => (
          <text key={`cust-${i}`} x="477" y={119 + i * 12}>
            {line}
          </text>
        ))}
        <text x="352" y="134.8">Region:</text>
        <text x="352" y="151.4">City:</text>
        <text x="352" y="168">Sub city:</text>
        <text x="352" y="184.6">Wereda/kebele:</text>
        <text x="352" y="201.2">VAT Registration No:</text>
        <text x="352" y="217.8">VAT Registration Date:</text>
        <text x="352" y="234.4">TIN (TAX ID):</text>
        <text x="352" y="251">Branch:</text>
        <text x="354" y="272.5">TIN (TAX ID):</text>

        {/* Section 1 Heading */}
        <text x="335.5" y="328" fontSize="12.5" fontWeight={fontWeight} fill="#141414" textAnchor="middle">
          Transaction Information
        </text>

        {/* Transaction Information Labels & Values */}
        <text x="6.5" y="367.5">Debit Account</text>
        <text x="443.5" y="367.5" fontSize={debitAccount.length > 33 ? 9.9 : 11.1}>
          {debitAccount}
        </text>

        <text x="6.5" y="385.5">Credit Account</text>
        {creditLines.map((line, i) => (
          <text key={`credit-${i}`} x="443.5" y={385.5 + i * 12.8} fontSize={line.length > 32 ? 9.9 : 11.1}>
            {line}
          </text>
        ))}

        <text x="6.5" y="413">Receiver Name</text>
        {receiverLines.map((line, i) => (
          <text key={`recv-${i}`} x="443.5" y={413 + i * 12.8} fontSize={line.length > 32 ? 9.9 : 11.1}>
            {line}
          </text>
        ))}

        <text x="6.5" y="447.5">Order ID</text>
        <text x="443.5" y="447.5">{orderId}</text>

        <text x="6.5" y="463.5">Transaction Status</text>
        <text x="443.5" y="463.5">{transactionStatus}</text>

        <text x="6.5" y="480">Reference</text>
        <text x="443.5" y="480">{referenceVal}</text>

        {/* Section 2 Heading */}
        <text
          x="328.5"
          y="512.5"
          fill="#ffffff"
          fontSize="12.5"
          fontWeight={fontWeight}
          textAnchor="middle"
        >
          Transaction Details
        </text>

        {/* Table Headers */}
        <g fill="#ffffff" fontSize="12.2" fontWeight={fontWeight}>
          <text x="2.5" y="546.5">Receipt Number</text>
          <text x="294.5" y="546.5">Transaction Date</text>
          <text x="542.5" y="546.5">Amount</text>
        </g>

        {/* Table Data Row — right under purple bar; Amount at x=560 grows RIGHTWARD for big amounts */}
        <text x="19.5" y="571.5">{receiptNumber}</text>
        <text x="302" y="571.5">{transactionDate}</text>
        <text x="560" y="571.5" textAnchor="start">
          {amount}
        </text>

        {/* Fee Breakdown (6 exact screenshot rows — Disaster Response / Contribution wrapped on 2 lines, values left-aligned at x=550) */}
        <text x="442" y="601">Paid amount</text>
        <text x="550" y="601" textAnchor="start">
          {amount}
        </text>

        <text x="442" y="618">Service Charge</text>
        <text x="550" y="618" textAnchor="start">
          {serviceCharge}
        </text>

        <text x="442" y="635">Disaster Response</text>
        <text x="442" y="647">Contribution</text>
        <text x="550" y="640" textAnchor="start">
          {disasterContribution}
        </text>

        <text x="442" y="668">VAT</text>
        <text x="550" y="668" textAnchor="start">
          {vat}
        </text>

        <text x="442" y="685">Tip</text>
        <text x="550" y="685" textAnchor="start">
          {tip}
        </text>

        <text x="442" y="702">Total Paid Amount</text>
        <text x="550" y="702" textAnchor="start">
          {totalPaidAmount}
        </text>

        {/* Bottom Summary Rows — positioned cleanly below Total Paid Amount */}
        <text x="6.5" y="720">Total Amount in word</text>
        {wordsLines.map((line, i) => (
          <text
            key={`words-${i}`}
            x="185.5"
            y={720 + i * 11.5}
            fontSize={line.length > 52 ? 9.8 : 10.9}
          >
            {line}
          </text>
        ))}

        <text x="6.5" y={reasonY}>Payment Reason</text>
        <text x="185.5" y={reasonY}>{paymentReason}</text>

        <text x="6.5" y={channelY}>Payment Channel</text>
        <text x="185.5" y={channelY}>{paymentChannel}</text>

        {/* Footer Texts */}
        <text x="261" y="787" fontSize="13.5" fontWeight={fontWeight} fill="#881288" textAnchor="middle">
          The Bank you can always rely on!
        </text>
        <text x="261" y="813" fontSize="10.8" fontWeight={fontWeight} textAnchor="middle">
          © 2026 Commercial Bank of Ethiopia. All rights reserved
        </text>
      </g>

      {/* Crisp 33x33 Version 4 live QR code (kept sharp, never blurred) */}
      {qrDataUrl && (
        <image href={qrDataUrl} x="519" y="770" width="104" height="104" />
      )}
    </svg>
  );
}
