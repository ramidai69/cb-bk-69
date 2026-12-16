'use client';

import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  Copy,
  Share2,
  Check,
  Smartphone,
  FileText,
} from 'lucide-react';
import { OfficialReceiptCore, OfficialReceiptData } from './OfficialReceiptView';

type PreviewScreen = 'thread' | 'view_all';

interface PreviewMessage {
  id: string;
  text: string;
  time: string;
  dateSubtitle: string;
  simSlot?: 1 | 2;
  truncatedPrefix?: string;
  hasViewAll?: boolean;
  receiptData?: OfficialReceiptData;
}

const SAMPLE_MESSAGES: PreviewMessage[] = [
  {
    id: 'msg-older',
    text: 'Dear Customer, you have received 5,000.00Br. from CBE Account 1000****4321 with reference number TZZ5U3ZT. Your current balance is 11,140.00Br. Thank you!',
    time: '10:39 am',
    dateSubtitle: '10:39 am, 7 Dec',
  },
  {
    id: 'msg-otp',
    text: '<#> 983462 Please keep this code private and do not share it with anyone, including CBE representatives. If you did not request this code, you can safely ignore this message.Your CBEBirr OTP is 983462 Yf9mxp4+Cps',
    time: '2:28 pm',
    dateSubtitle: '2:28 pm, 7 Dec',
    simSlot: 1,
  },
  {
    id: 'msg-wrong-pin',
    text: 'ይቅርታ ያስገቡት ሚስጥር ቁጥር የተሳሳተ ነው። እባክዎ እንደገና ይሞክሩ። እናመሰግናለን!',
    time: '2:55 pm',
    dateSubtitle: '2:55 pm, 7 Dec',
    simSlot: 1,
  },
  {
    id: 'msg-deposit-am',
    text: 'ውድ ደንበኛ የCBE Birr ሂሳብ ላይ 200.00Br. በቀን 07/12/26 15:07 በደረሰኝ ቁጥር DL741XZ58NY ገቢ አድርገዋል።አሁን ያሎት ሂሳብ 201.02Br. ነው።እናመሰግናለን!',
    time: '3:07 pm',
    dateSubtitle: '3:07 pm, 7 Dec',
    simSlot: 1,
  },
  {
    id: 'msg-cbe-transfer',
    text: 'Dear abdu, you have successfully transferred 1.00Br. to 1000662711199-ABDU SIRAJ SEID on 07-12-2026 15:08:24.Txn ID DL781XZ5EAK,FT2634189RQ8.Your CBEBirr account balance is 200.02Br.Thank You for Choosing CBE Birr ! For your feedback please click the link https://shorturl.at/gy3A0 For invoice https://cbepay1.cbe.com.et/aureceipt?TID=DL781XZ5EAK&PH=0965848508',
    truncatedPrefix:
      'Dear abdu, you have successfully transferred 1.00Br. to 1000662711199-ABDU SIRAJ SEID on 07-12-2026 15:08:24.Txn ID DL781XZ5EAK,FT2634189RQ8.Your CBEBirr account balance is 200.02Br.Thank You for Choosing CBE Birr ! For your feedback please click the link https://shorturl.at/gy3A0 For invoice https:',
    time: '3:08 pm',
    dateSubtitle: '3:08 pm, 7 Dec',
    simSlot: 1,
    hasViewAll: true,
    receiptData: {
      ref: 'DL781XZ5EAK',
      orderId: 'DL781XZ5EAK',
      amt: '1.00',
      rec: '1000662711199',
      name: 'ABDU SIRAJ SEID',
      user: 'abdu',
      acc: '0965848508',
      date: '07-12-2026 15:08:24',
      bank: 'Commercial Bank of Ethiopia',
      serviceCharge: '0.00',
      vat: '0.00',
      totalPaid: '1.00',
    },
  },
  {
    id: 'msg-mpesa',
    text: 'Dear abdu, you have made 5.00Br. transfer to MPESA by Account Number 0726288057 - Abdu Siraji Seid on 07/12/26 15:33 with Txn ID DL781XZAJNM. You have paid 0.00Br. for 5% Disaster Risk Response Fund & 15% Tax and Services Charge 0.03Br.. Your CBE Birr account balance is 193.98Br.. Thank you!',
    time: '3:34 pm',
    dateSubtitle: '3:34 pm, 7 Dec',
    simSlot: 1,
  },
];

function SimBadgeIcon({ slot = 1 }: { slot?: 1 | 2 }) {
  return (
    <svg
      width="11"
      height="13"
      viewBox="0 0 11 13"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-label={`SIM ${slot}`}
    >
      <path
        d="M2 0.5H7.2L10.5 3.8V11.5C10.5 12.0523 10.0523 12.5 9.5 12.5H2C1.44772 12.5 1 12.0523 1 11.5V1.5C1 0.947715 1.44772 0.5 2 0.5Z"
        fill="#1B73E8"
      />
      <text
        x="5.75"
        y="9.6"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="7.6"
        fontWeight="700"
        fontFamily="sans-serif"
      >
        {slot}
      </text>
    </svg>
  );
}

function SamsungAvatar() {
  return (
    <div className="w-[32px] h-[32px] rounded-full bg-[#ef9196] flex items-center justify-center shrink-0 mt-0.5 select-none">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="#ffffff"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <circle cx="12" cy="8.2" r="4" />
        <path d="M4.8 19.6C4.8 16.2 8 14.2 12 14.2C16 14.2 19.2 16.2 19.2 19.6V20.5H4.8V19.6Z" />
      </svg>
    </div>
  );
}

function ViewAllDocumentIcon() {
  return (
    <svg
      width="17"
      height="19"
      viewBox="0 0 18 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <path
        d="M2.5 1.5H11.5L15.5 5.5V17.5C15.5 18.0523 15.0523 18.5 14.5 18.5H2.5C1.94772 18.5 1.5 18.0523 1.5 17.5V2.5C1.5 1.94772 1.94772 1.5 2.5 1.5Z"
        fill="#242424"
      />
      <path d="M11.5 1.5V5.5H15.5" fill="#737373" />
      <rect x="4.2" y="8" width="8.6" height="1.5" rx="0.75" fill="#F1F1F1" />
      <rect x="4.2" y="11" width="8.6" height="1.5" rx="0.75" fill="#F1F1F1" />
      <rect x="4.2" y="14" width="6.2" height="1.5" rx="0.75" fill="#F1F1F1" />
    </svg>
  );
}

function renderStyledSmsText(
  text: string,
  mode: 'thread' | 'view_all',
  onOpenReceipt?: () => void,
  onFeedbackClick?: (url: string) => void
) {
  const underlineClass =
    mode === 'thread'
      ? 'text-[#1558b0] underline decoration-[#1558b0]/85 underline-offset-[2px]'
      : 'text-[#1f1f1f] underline decoration-[#1f1f1f]/80 underline-offset-[3px]';

  // Match full URLs, Samsung-detected date+time spans, FT 7-digit numbers, and mobile/account phone spans
  const tokenRegex =
    /(https?:\/\/[^\s]+|\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}|(?<=\d{2}\/\d{2}\/\d{2}\s)\d{2}:\d{2}|(?<=FT)\d{7}(?=[A-Z0-9]*)|(?<=Account\sNumber\s)07\d{8})/g;

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const isUrl = token.startsWith('http://') || token.startsWith('https://');
    const isReceiptUrl =
      isUrl &&
      (token.includes('aureceipt') ||
        token.includes('cbepay1.cbe.com.et') ||
        token.includes('cbetransaction.cbe'));

    if (isReceiptUrl && onOpenReceipt) {
      parts.push(
        <button
          key={`${match.index}-${token}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenReceipt();
          }}
          className={`${underlineClass} text-left break-all hover:opacity-75 cursor-pointer`}
        >
          {token}
        </button>
      );
    } else if (isUrl) {
      parts.push(
        <button
          key={`${match.index}-${token}`}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFeedbackClick?.(token);
          }}
          className={`${underlineClass} text-left break-all hover:opacity-75 cursor-pointer`}
        >
          {token}
        </button>
      );
    } else {
      parts.push(
        <span key={`${match.index}-${token}`} className={underlineClass}>
          {token}
        </span>
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts;
}

export default function MessagesPreviewStudio() {
  const [screen, setScreen] = useState<PreviewScreen>('thread');
  const [selectedMessage, setSelectedMessage] = useState<PreviewMessage>(
    SAMPLE_MESSAGES[4]
  );
  const [receiptModalData, setReceiptModalData] =
    useState<OfficialReceiptData | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);

  const showPreviewToast = (msg: string) => {
    setToastText(msg);
    setTimeout(() => {
      setToastText((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  const handleOpenViewAll = (msg: PreviewMessage) => {
    setSelectedMessage(msg);
    setScreen('view_all');
  };

  const handleCopyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore clipboard restrictions inside iframe
    }
    showPreviewToast('Copied to clipboard');
  };

  const handleShareText = async (text: string) => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: 'CBEBirr', text });
        return;
      } catch {
        // fallback toast
      }
    }
    showPreviewToast('Share action ready');
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-[#0f1117] text-white">
      <div className="max-w-5xl mx-auto px-4 py-6 sm:py-8 flex flex-col items-center gap-6">
        {/* Top Preview Controls */}
        <div className="w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-[#181b24] border border-white/10 rounded-2xl px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center text-blue-300 shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-semibold text-white">
                CBEBirr Messages UI Preview
              </h1>
              <p className="text-xs text-slate-400">
                Click <span className="text-white font-medium">View all &gt;</span> inside the chat bubble or switch views here.
              </p>
            </div>
          </div>

          <div className="inline-flex bg-[#0f1117] p-1 rounded-xl border border-white/10 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setScreen('thread')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                screen === 'thread'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Normal Chat View
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMessage(SAMPLE_MESSAGES[4]);
                setScreen('view_all');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                screen === 'view_all'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              View all Full Screen
            </button>
          </div>
        </div>

        {/* Main Layout: Phone Frame + Clear Understanding Checklist */}
        <div className="w-full flex flex-col lg:flex-row items-center lg:items-start justify-center gap-8">
          {/* Samsung One UI Phone Viewport */}
          <div className="relative w-[360px] max-w-full h-[760px] rounded-[36px] border-[8px] border-[#242834] shadow-[0_24px_70px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col bg-white shrink-0">
            {/* Android Status Bar */}
            <div
              className={`shrink-0 h-7 px-5 flex items-center justify-between text-[11px] font-medium select-none ${
                screen === 'view_all'
                  ? 'bg-[#f2f2f2] text-[#222222]'
                  : 'bg-[#ffffff] text-[#222222]'
              }`}
            >
              <span>{screen === 'view_all' ? '3:21' : '3:35'}</span>
              <div className="flex items-center gap-1.5 text-[10px] text-[#333]">
                <span>4G</span>
                <span className="tracking-tighter">▲▲</span>
                <span className="inline-block w-3 h-2 border border-[#333] rounded-[2px] relative">
                  <span className="absolute inset-[1px] right-[2px] bg-[#333]" />
                </span>
              </div>
            </div>

            {screen === 'thread' ? (
              /* =======================================================
                 VIEW A: NORMAL CHAT THREAD VIEW (Screenshots 3 & 4)
                 ======================================================= */
              <div className="flex-1 flex flex-col bg-[#ffffff] text-[#1f1f1f] overflow-hidden">
                {/* Top Header */}
                <div className="shrink-0 h-13 px-3.5 flex items-center justify-between bg-[#ffffff]">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => showPreviewToast('Back to inbox')}
                      className="p-1 text-[#1f1f1f] rounded-full hover:bg-black/5 cursor-pointer"
                      aria-label="Back"
                    >
                      <ChevronLeft className="w-6 h-6 stroke-[2]" />
                    </button>
                    <h2 className="text-[20px] font-medium tracking-[-0.01em] text-[#1f1f1f]">
                      CBEBirr
                    </h2>
                  </div>

                  <button
                    type="button"
                    onClick={() => showPreviewToast('Delete messages')}
                    className="px-2 py-1 text-[16px] font-medium text-[#1f1f1f] rounded-lg hover:bg-black/5 cursor-pointer"
                  >
                    Delete
                  </button>
                </div>

                {/* Messages Stream */}
                <div className="flex-1 overflow-y-auto px-3.5 pt-1 pb-5 space-y-3.5 bg-[#ffffff]">
                  {SAMPLE_MESSAGES.map((msg) => {
                    const displayBody =
                      msg.hasViewAll && msg.truncatedPrefix
                        ? msg.truncatedPrefix
                        : msg.text;

                    return (
                      <div key={msg.id} className="flex items-start gap-2.5">
                        <SamsungAvatar />

                        <div className="flex items-end gap-1.5 min-w-0 flex-1">
                          {/* Gray Bubble */}
                          <div className="bg-[#f1f1f1] rounded-[18px] max-w-[238px] overflow-hidden">
                            <div className="px-3.5 pt-2.5 pb-2.5 text-[14.2px] leading-[1.36] text-[#1f1f1f] break-words">
                              {renderStyledSmsText(
                                displayBody,
                                'thread',
                                undefined,
                                (url) => showPreviewToast(`Link: ${url}`)
                              )}
                            </div>

                            {msg.hasViewAll && (
                              <>
                                <div className="mx-3.5 border-t border-[#d8d8d8]" />
                                <button
                                  type="button"
                                  onClick={() => handleOpenViewAll(msg)}
                                  className="w-full px-3.5 py-2.5 flex items-center justify-between hover:bg-black/[0.04] active:bg-black/[0.07] transition-colors cursor-pointer text-left"
                                >
                                  <span className="flex items-center gap-2.5">
                                    <ViewAllDocumentIcon />
                                    <span className="text-[14.5px] font-medium text-[#1f1f1f]">
                                      View all
                                    </span>
                                  </span>
                                  <ChevronRight className="w-[18px] h-[18px] text-[#242424] stroke-[2.2]" />
                                </button>
                              </>
                            )}
                          </div>

                          {/* SIM [1] + Time */}
                          <div className="flex items-center gap-1 pb-0.5 shrink-0 select-none">
                            {msg.simSlot && <SimBadgeIcon slot={msg.simSlot} />}
                            <span className="text-[10.5px] text-[#757575] whitespace-nowrap">
                              {msg.time}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Bottom Gesture Handle */}
                <div className="shrink-0 h-5 bg-[#ffffff] flex items-center justify-center">
                  <div className="w-28 h-1 rounded-full bg-black/15" />
                </div>
              </div>
            ) : (
              /* =======================================================
                 VIEW B: "VIEW ALL" FULL MESSAGE SCREEN (Screenshots 1 & 2)
                 ======================================================= */
              <div className="flex-1 flex flex-col bg-[#f2f2f2] text-[#1f1f1f] overflow-hidden">
                {/* Header */}
                <div className="shrink-0 px-3 py-2.5 flex items-center justify-between bg-[#f2f2f2]">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setScreen('thread')}
                      className="p-1.5 text-[#1f1f1f] rounded-full hover:bg-black/5 cursor-pointer"
                      aria-label="Back to thread"
                    >
                      <ChevronLeft className="w-6 h-6 stroke-[2]" />
                    </button>
                    <div className="flex flex-col">
                      <h2 className="text-[18px] font-semibold leading-tight text-[#1f1f1f]">
                        CBEBirr
                      </h2>
                      <span className="text-[12px] text-[#666666] leading-tight mt-0.5">
                        {selectedMessage.dateSubtitle}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => showPreviewToast('Message options')}
                    className="p-2 text-[#1f1f1f] rounded-full hover:bg-black/5 cursor-pointer"
                    aria-label="More options"
                  >
                    <MoreVertical className="w-5 h-5" />
                  </button>
                </div>

                {/* Full Message Content (with full clickable official receipt URL) */}
                <div className="flex-1 overflow-y-auto px-6 pt-5 pb-8">
                  <div className="text-[16.5px] leading-[1.45] text-[#1f1f1f] break-words">
                    {renderStyledSmsText(
                      selectedMessage.text,
                      'view_all',
                      () => {
                        if (selectedMessage.receiptData) {
                          setReceiptModalData(selectedMessage.receiptData);
                        }
                      },
                      (url) => showPreviewToast(`Feedback link: ${url}`)
                    )}
                  </div>
                </div>

                {/* Bottom Action Bar: Copy text & Share */}
                <div className="shrink-0 bg-[#f2f2f2] pt-2 pb-2 px-6">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyText(selectedMessage.text)}
                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-xl hover:bg-black/5 active:bg-black/10 transition-colors cursor-pointer"
                    >
                      <Copy className="w-[18px] h-[18px] text-[#222222]" />
                      <span className="text-[12px] text-[#555555]">Copy text</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShareText(selectedMessage.text)}
                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-xl hover:bg-black/5 active:bg-black/10 transition-colors cursor-pointer"
                    >
                      <Share2 className="w-[18px] h-[18px] text-[#222222]" />
                      <span className="text-[12px] text-[#555555]">Share</span>
                    </button>
                  </div>

                  <div className="mt-2 flex items-center justify-center">
                    <div className="w-28 h-1 rounded-full bg-black/15" />
                  </div>
                </div>
              </div>
            )}

            {/* Preview Toast */}
            {toastText && (
              <div className="absolute bottom-14 left-1/2 -translate-x-1/2 bg-[#2b2d33] text-white text-xs px-3.5 py-1.5 rounded-full shadow-lg whitespace-nowrap z-30">
                {toastText}
              </div>
            )}
          </div>

          {/* Right Side: Spec Summary Card */}
          <div className="w-full max-w-md space-y-4">
            <div className="bg-[#181b24] border border-white/10 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <FileText className="w-4 h-4 text-blue-400" />
                <span>How Your Screenshots Will Be Built</span>
              </div>

              <div className="space-y-3 text-xs leading-relaxed text-slate-300">
                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5 space-y-1.5">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    1. Normal Chat View (Screenshots 3 &amp; 4)
                  </div>
                  <p>
                    Clean white background, <span className="text-white">&lt; CBEBirr</span> with{' '}
                    <span className="text-white">Delete</span> on the right, coral-pink user avatar, light-gray bubbles, blue SIM <span className="text-white">[1]</span> badge + time at the bottom-right edge, and blue underlines on dates/FT/links.
                  </p>
                  <p className="text-slate-400">
                    Short messages (OTP, wrong PIN, deposit, MPESA) display in full with no button. Long transfer messages truncate right at <code className="text-slate-200">For invoice https:</code> and show the document icon + <span className="text-white">View all &gt;</span> footer.
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-white/[0.04] border border-white/5 space-y-1.5">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    2. View all Full Screen (Screenshots 1 &amp; 2)
                  </div>
                  <p>
                    Clicking <span className="text-white">View all &gt;</span> opens the full-text reader (<span className="text-white">CBEBirr</span> + <span className="text-white">3:08 pm, 7 Dec</span> + 3-dots) with the complete message text together with the full official receipt URL (<code className="text-slate-200">https://cbepay1.cbe.com.et/aureceipt?...</code>) and bottom <span className="text-white">Copy text</span> / <span className="text-white">Share</span> actions.
                  </p>
                  <p className="text-slate-400">
                    Try clicking the official receipt URL inside the <span className="text-white">View all</span> preview — it opens the working receipt page.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Receipt Modal when user clicks the official receipt URL inside View all */}
      {receiptModalData && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center">
          <div className="w-full h-full max-w-[430px] max-h-[860px] bg-white overflow-y-auto relative shadow-2xl sm:rounded-3xl">
            <OfficialReceiptCore
              data={receiptModalData}
              onClose={() => setReceiptModalData(null)}
              isModal
            />
          </div>
        </div>
      )}
    </div>
  );
}
