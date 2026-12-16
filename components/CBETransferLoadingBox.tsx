'use client';

import React from 'react';

interface CBETransferLoadingBoxProps {
  className?: string;
  style?: React.CSSProperties;
}

export default function CBETransferLoadingBox({
  className = '',
  style,
}: CBETransferLoadingBoxProps) {
  return (
    <div
      style={{
        aspectRatio: '200 / 134',
        ...style,
      }}
      className={`bg-[#9a3d99] rounded-[13px] shadow-[0_6px_22px_rgba(0,0,0,0.28)] flex items-center justify-center relative select-none pointer-events-none ${className}`}
      role="status"
      aria-label="Loading..."
    >
      {/* Concentric Spinner Box (exact 96/200 = 48% of card width, centered 1:1) */}
      <div className="relative w-[48%] aspect-square flex items-center justify-center pointer-events-none select-none">
        {/* 1. Authentic Stationary Center CBE Birr Logo (exact PNG crop, stationary) */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/aistudio/cbe_birr_center_logo_clean.png"
          alt="CBE Birr"
          className="w-[54%] h-[54%] object-contain pointer-events-none select-none block relative z-10"
          draggable={false}
        />

        {/* 2. Stationary Rings: Inner White Dashed Circle + Inner Thin Yellow Ring + Outer Thin White Ring */}
        <svg
          viewBox="0 0 100 100"
          className="absolute inset-0 w-full h-full pointer-events-none select-none z-10 block"
          aria-hidden="true"
        >
          {/* Inner White Dashed Circle (stationary) */}
          <circle
            cx="50"
            cy="50"
            r="32.4"
            fill="none"
            stroke="#f4f2f6"
            strokeWidth="2.8"
            strokeDasharray="5.8 3.2"
          />

          {/* Inner Thin Yellow Hairline Ring (stationary) */}
          <circle
            cx="50"
            cy="50"
            r="37.5"
            fill="none"
            stroke="#e5bd20"
            strokeWidth="1.2"
          />

          {/* Outer Thin White Solid Circle (stationary) */}
          <circle
            cx="50"
            cy="50"
            r="47.8"
            fill="none"
            stroke="#f4f2f6"
            strokeWidth="1.45"
          />
        </svg>

        {/* 3. ONLY Yellow Arc Segments Animating on Exact Track r=42.4 (Zero Wobble) */}
        <div
          className="absolute inset-0 w-full h-full pointer-events-none select-none z-20"
          style={{
            transformOrigin: '50% 50%',
            animation: 'cbeLoadingArcPrimary 1.4s linear infinite',
            willChange: 'transform',
          }}
        >
          <svg
            viewBox="0 0 100 100"
            className="w-full h-full block pointer-events-none select-none"
            aria-hidden="true"
          >
            {/* Track r=42.4 -> circumference = 266.41 */}
            <circle
              cx="50"
              cy="50"
              r="42.4"
              fill="none"
              stroke="#f2cd18"
              strokeWidth="5.1"
              strokeLinecap="butt"
              strokeDasharray="60 76 34 96.41"
            />
          </svg>
        </div>

        {/* Second Yellow Arc Phase on Exact Same Track r=42.4 for Smooth Sweeping Segments */}
        <div
          className="absolute inset-0 w-full h-full pointer-events-none select-none z-20"
          style={{
            transformOrigin: '50% 50%',
            animation: 'cbeLoadingArcSecondary 2.05s linear infinite',
            willChange: 'transform',
          }}
        >
          <svg
            viewBox="0 0 100 100"
            className="w-full h-full block pointer-events-none select-none"
            aria-hidden="true"
          >
            <circle
              cx="50"
              cy="50"
              r="42.4"
              fill="none"
              stroke="#f2cd18"
              strokeWidth="5.1"
              strokeLinecap="butt"
              strokeDasharray="24 108 46 88.41"
              strokeDashoffset="48"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
