'use client';

import React, { useState } from 'react';
import CBETransferLoadingBox from './CBETransferLoadingBox';

export default function LoadingAnimationPreview() {
  const [viewMode, setViewMode] = useState<'phone' | 'zoom'>('phone');

  return (
    <div className="min-h-screen w-full bg-[#111115] text-white flex flex-col items-center justify-center p-3 sm:p-6 select-none">
      {/* Compact Mode Toggle Bar */}
      <div className="w-full max-w-[420px] flex items-center justify-between gap-2 mb-3 bg-[#1e1e26] border border-white/10 rounded-xl p-1.5">
        <button
          type="button"
          onClick={() => setViewMode('phone')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            viewMode === 'phone'
              ? 'bg-[#9a3d99] text-white shadow-sm'
              : 'text-gray-300 hover:text-white'
          }`}
        >
          Full Screen Preview
        </button>
        <button
          type="button"
          onClick={() => setViewMode('zoom')}
          className={`flex-1 py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
            viewMode === 'zoom'
              ? 'bg-[#9a3d99] text-white shadow-sm'
              : 'text-gray-300 hover:text-white'
          }`}
        >
          Zoomed Card Preview
        </button>
      </div>

      {viewMode === 'phone' ? (
        <div
          className="relative w-full max-w-[420px] rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-[#eeeeee]"
          style={{ aspectRatio: '720 / 1527', containerType: 'inline-size' }}
        >
          {/* Authentic Base Wallet Transfer Screen PNG */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/assets/aistudio/loding__d053620a.png"
            alt="Wallet Transfer Loading Preview"
            className="w-full h-full object-fill block pointer-events-none select-none"
            draggable={false}
          />

          {/* Exact Concentric Animated Purple Loading Box overlaid on center card position */}
          <CBETransferLoadingBox
            style={{
              position: 'absolute',
              top: '44.1388%',
              left: '36.1111%',
              width: '27.7778%',
            }}
          />
        </div>
      ) : (
        <div
          className="w-full max-w-[420px] rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-[#f1eaf2] p-10 flex flex-col items-center justify-center gap-6"
          style={{ containerType: 'inline-size' }}
        >
          <div className="w-full flex items-center justify-center py-6">
            <CBETransferLoadingBox
              style={{
                width: '68%',
              }}
              className="rounded-[20px]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
