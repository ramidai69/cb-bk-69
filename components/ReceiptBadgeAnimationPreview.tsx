'use client';

import React, { useEffect, useState } from 'react';
import ReceiptBadgeSwap from './ReceiptBadgeSwap';

export default function ReceiptBadgeAnimationPreview() {
  const [viewMode, setViewMode] = useState<'phone' | 'zoom'>('phone');
  const [showCheckmark, setShowCheckmark] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(10);

  useEffect(() => {
    const tick = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setShowCheckmark((curr) => !curr);
          return 10;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, []);

  const handleManualSwap = () => {
    setShowCheckmark((prev) => !prev);
    setSecondsLeft(10);
  };

  return (
    <div className="min-h-screen w-full bg-[#111115] text-white flex flex-col items-center justify-center p-3 sm:p-6 select-none">
      {/* Studio Controls Outside Phone Screen */}
      <div className="w-full max-w-[420px] space-y-2 mb-3">
        <div className="flex items-center justify-between gap-2 bg-[#1e1e26] border border-white/10 rounded-xl p-1.5">
          <button
            type="button"
            onClick={() => setViewMode('phone')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'phone'
                ? 'bg-[#8d288e] text-white shadow-sm'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            Full Receipt Preview
          </button>
          <button
            type="button"
            onClick={() => setViewMode('zoom')}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              viewMode === 'zoom'
                ? 'bg-[#8d288e] text-white shadow-sm'
                : 'text-gray-300 hover:text-white'
            }`}
          >
            Zoomed Center Badge
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 bg-[#1e1e26] border border-white/10 rounded-xl px-3 py-2 text-[11px]">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-[#d36ed4]" />
            <span className="text-gray-200 font-medium">
              {showCheckmark ? 'Checkmark ✓ Active' : 'CBE Birr Plus Active'}
            </span>
            <span className="text-gray-400 font-mono">({secondsLeft}s)</span>
          </div>
          <button
            type="button"
            onClick={handleManualSwap}
            className="px-2.5 py-1 rounded-lg bg-[#8d288e] hover:bg-[#a132a2] text-white font-semibold cursor-pointer transition-colors"
          >
            Test Splash Now
          </button>
        </div>
      </div>

      {viewMode === 'phone' ? (
        <div
          className="relative w-full max-w-[420px] rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-white"
          style={{ aspectRatio: '720 / 1527', containerType: 'inline-size' }}
        >
          {/* Authentic Base Receipt Page PNG */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/receipt_page.png"
            alt="CBEBirr Receipt Preview"
            className="w-full h-full object-fill block pointer-events-none select-none"
            draggable={false}
          />

          {/* Center Badge ONLY: Exact 132x132 spot on 720x1527 (18.3333% w x 8.6444% h) */}
          <ReceiptBadgeSwap
            controlledShowCheckmark={showCheckmark}
            style={{
              position: 'absolute',
              top: '10.8055%',
              left: '40.6944%',
              width: '18.3333%',
              height: '8.6444%',
            }}
          />
        </div>
      ) : (
        <div
          className="relative w-full max-w-[420px] rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-white"
          style={{ aspectRatio: '720 / 480', containerType: 'inline-size' }}
        >
          {/* Real zoomed-in top header slice of receipt_page.png */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/screens/receipt_page.png"
            alt="CBEBirr Receipt Header Zoom"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: 'auto',
            }}
            className="block pointer-events-none select-none"
            draggable={false}
          />

          <ReceiptBadgeSwap
            controlledShowCheckmark={showCheckmark}
            style={{
              position: 'absolute',
              top: '34.375%',
              left: '40.6944%',
              width: '18.3333%',
              height: '27.5%',
            }}
          />
        </div>
      )}
    </div>
  );
}
