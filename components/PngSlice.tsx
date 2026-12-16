'use client';

import React from 'react';

interface PngSliceProps {
  src: string;
  alt: string;
  naturalWidth: number;
  naturalHeight: number;
  sliceY: number;
  sliceHeight: number;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}

export function sliceTopPct(
  oldTopPct: number,
  naturalH: number,
  sliceY: number,
  sliceH: number
): string {
  const px = (oldTopPct / 100) * naturalH - sliceY;
  return `${((px / sliceH) * 100).toFixed(4)}%`;
}

export function sliceHeightPct(
  oldHeightPct: number,
  naturalH: number,
  sliceH: number
): string {
  const px = (oldHeightPct / 100) * naturalH;
  return `${((px / sliceH) * 100).toFixed(4)}%`;
}

export function sliceBottomPct(
  oldBottomPct: number,
  naturalH: number,
  sliceH: number
): string {
  const px = (oldBottomPct / 100) * naturalH;
  return `${((px / sliceH) * 100).toFixed(4)}%`;
}

export function PngSlice({
  src,
  alt,
  naturalWidth,
  naturalHeight,
  sliceY,
  sliceHeight,
  className = '',
  style,
  children,
}: PngSliceProps) {
  const topOffsetPct = (-sliceY / sliceHeight) * 100;
  const imgHeightPct = (naturalHeight / sliceHeight) * 100;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: `${naturalWidth} / ${sliceHeight}`,
        flexShrink: 0,
        ...style,
      }}
      className={className}
    >
      <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          draggable={false}
          style={{
            position: 'absolute',
            left: 0,
            top: `${topOffsetPct}%`,
            width: '100%',
            height: `${imgHeightPct}%`,
            maxWidth: 'none',
            maxHeight: 'none',
            pointerEvents: 'none',
          }}
          className="block select-none"
        />
      </div>
      {children}
    </div>
  );
}
