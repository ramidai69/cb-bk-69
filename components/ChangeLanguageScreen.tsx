'use client';

import React from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { CbeLang } from '@/lib/cbe-ui-i18n';

interface ChangeLanguageScreenProps {
  currentLang: CbeLang;
  onSelectLang: (lang: CbeLang) => void;
  onBack: () => void;
}

/**
 * Authentic CBEBirr Plus "Change Language" screen matching the real app UI:
 * - Purple header (#8d288e) with rounded outline back arrow & centered title
 * - Light grey body (#e1e1e3) with two crisp white rounded cards (English & Amharic)
 */
export default function ChangeLanguageScreen({
  currentLang,
  onSelectLang,
  onBack,
}: ChangeLanguageScreenProps) {
  const options: Array<{
    lang: CbeLang;
    title: string;
    subtitle: string;
  }> = [
    {
      lang: 'en',
      title: 'English',
      subtitle: 'Change the app language to english',
    },
    {
      lang: 'am',
      title: 'Amharic',
      subtitle: 'Change the app language to amharic',
    },
  ];

  return (
    <div className="w-full h-full bg-[#e1e1e3] flex flex-col overflow-hidden select-none">
      {/* Purple Top Bar */}
      <div className="shrink-0 w-full bg-[#8d288e] px-[calc(3.2*var(--cbe-u))] py-[calc(2.8*var(--cbe-u))] flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back"
          className="w-[calc(10.8*var(--cbe-u))] h-[calc(6.8*var(--cbe-u))] rounded-[calc(2.2*var(--cbe-u))] border border-white/40 bg-white/10 flex items-center justify-center text-white active:opacity-60 transition-opacity cursor-pointer"
        >
          <ArrowLeft style={{ width: 'calc(4.4 * var(--cbe-u))', height: 'calc(4.4 * var(--cbe-u))' }} strokeWidth={2.2} />
        </button>

        <h1
          style={{ fontSize: 'calc(3.05 * var(--cbe-u))', fontWeight: 500 }}
          className="text-white tracking-tight text-center leading-none"
        >
          {currentLang === 'am' ? 'ቋንቋ ቀይር' : 'Change Language'}
        </h1>

        {/* Symmetry spacer matching back button width */}
        <div className="w-[calc(10.8*var(--cbe-u))]" aria-hidden="true" />
      </div>

      {/* Language Option Cards */}
      <div className="flex-1 min-h-0 w-full px-[calc(4.6*var(--cbe-u))] pt-[calc(4.6*var(--cbe-u))] space-y-[calc(3.2*var(--cbe-u))] overflow-y-auto">
        {options.map((opt) => (
          <button
            key={opt.lang}
            type="button"
            onClick={() => onSelectLang(opt.lang)}
            className="w-full bg-white rounded-[calc(3.2*var(--cbe-u))] px-[calc(4.2*var(--cbe-u))] py-[calc(3.8*var(--cbe-u))] shadow-[0_1px_5px_rgba(0,0,0,0.06)] flex items-center justify-between gap-[calc(3.5*var(--cbe-u))] text-left active:scale-[0.99] transition-transform cursor-pointer border-0 outline-none"
          >
            {/* Purple Circle Translate Glyph Icon */}
            <div className="w-[calc(8.6*var(--cbe-u))] h-[calc(8.6*var(--cbe-u))] rounded-full bg-[#8d288e] flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 24 24"
                style={{ width: 'calc(4.8 * var(--cbe-u))', height: 'calc(4.8 * var(--cbe-u))' }}
                fill="none"
                stroke="#ffffff"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M5 8l6 6" />
                <path d="M4 14l6-6 2-3" />
                <path d="M2 5h12" />
                <path d="M7 2h1" />
                <path d="M22 22l-5-10-5 10" />
                <path d="M14 18h6" />
              </svg>
            </div>

            {/* Label & Subtitle */}
            <div className="flex-1 min-w-0">
              <div
                style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 700 }}
                className="text-[#18181b] leading-tight"
              >
                {opt.title}
              </div>
              <div
                style={{ fontSize: 'calc(2.35 * var(--cbe-u))', fontWeight: 400 }}
                className="text-[#52525b] mt-[calc(0.6*var(--cbe-u))] leading-snug"
              >
                {opt.subtitle}
              </div>
            </div>

            {/* Right Chevron */}
            <ChevronRight
              style={{ width: 'calc(4.0 * var(--cbe-u))', height: 'calc(4.0 * var(--cbe-u))' }}
              className="text-[#8d288e] shrink-0"
              strokeWidth={2}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
