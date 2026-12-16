'use client';

import React from 'react';
import { ChevronRight } from 'lucide-react';

export interface RecentTransferRecipient {
  id: string;
  name: string;
  accountNumber: string;
  subtitle?: string;
  logoSrc?: string;
}

interface RecentTransferAccountsListProps {
  items: RecentTransferRecipient[];
  onSelect: (item: RecentTransferRecipient) => void;
  onDelete: (item: RecentTransferRecipient) => void;
  title?: string;
  maxItems?: number;
  showEmptyState?: boolean;
  topPaddingClass?: string;
}

function EmptyRecentRecordsCard() {
  return (
    <div className="flex-1 min-h-[calc(42*var(--cbe-u))] w-full flex flex-col items-center justify-center px-[calc(6*var(--cbe-u))] pb-[calc(4*var(--cbe-u))] select-none pointer-events-none">
      {/* Exact purple stacked-wallet + person badge icon matching reference PNG */}
      <div className="relative flex flex-col items-center">
        <svg
          viewBox="0 0 110 96"
          style={{ width: 'calc(22 * var(--cbe-u))', height: 'calc(19.2 * var(--cbe-u))' }}
          className="block"
          aria-hidden="true"
        >
          <rect x="30" y="6" width="52" height="6.5" rx="3.25" fill="#8b278e" />
          <rect x="23" y="16" width="66" height="7.5" rx="3.75" fill="#8b278e" />
          <rect x="16" y="27" width="80" height="58" rx="11" fill="#8b278e" />
          <circle cx="20" cy="73" r="17.5" fill="#eeeeee" />
          <circle cx="20" cy="73" r="14.2" fill="#8b278e" />
          <circle cx="20" cy="68.8" r="4.2" fill="#ffffff" />
          <path
            d="M11.8 80.5 C11.8 75.8 15.4 74.2 20 74.2 C24.6 74.2 28.2 75.8 28.2 80.5 Z"
            fill="#ffffff"
          />
        </svg>

        <div className="mt-[calc(-1.4*var(--cbe-u))] bg-white rounded-[calc(2.6*var(--cbe-u))] px-[calc(5.4*var(--cbe-u))] py-[calc(2.8*var(--cbe-u))] shadow-[0_2px_10px_rgba(0,0,0,0.08)]">
          <span
            style={{ fontSize: 'calc(2.95 * var(--cbe-u))', fontWeight: 400 }}
            className="text-[#1c1b1f] whitespace-nowrap leading-none block"
          >
            Empty recent records
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Authentic "Recent" previous-transfer accounts list displayed below the transfer card:
 * - Strictly populated from real completed transfers (never saved accounts)
 * - Supports per-bank/wallet logos, max item cap, lower-centered spacing, and empty PNG state.
 */
export default function RecentTransferAccountsList({
  items,
  onSelect,
  onDelete,
  title = 'Recent',
  maxItems,
  showEmptyState = false,
  topPaddingClass = 'pt-[calc(3.6*var(--cbe-u))]',
}: RecentTransferAccountsListProps) {
  const safeItems = Array.isArray(items) ? items : [];
  const visibleItems =
    typeof maxItems === 'number' && maxItems >= 0
      ? safeItems.slice(0, maxItems)
      : safeItems;

  if (visibleItems.length === 0) {
    return showEmptyState ? <EmptyRecentRecordsCard /> : null;
  }

  return (
    <div className={`w-full px-[calc(4.6*var(--cbe-u))] ${topPaddingClass} pb-[calc(5.5*var(--cbe-u))] select-none`}>
      <div
        style={{ fontSize: 'calc(2.75 * var(--cbe-u))', fontWeight: 500 }}
        className="text-[#18181b] mb-[calc(2.4*var(--cbe-u))] pl-[calc(1*var(--cbe-u))] leading-none"
      >
        {title}
      </div>

      <div className="space-y-[calc(2.2*var(--cbe-u))]">
        {visibleItems.map((item) => (
          <div
            key={item.id}
            role="button"
            tabIndex={0}
            onClick={() => onSelect(item)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(item);
              }
            }}
            className="w-full bg-white rounded-[calc(2.6*var(--cbe-u))] px-[calc(3.6*var(--cbe-u))] py-[calc(3.1*var(--cbe-u))] shadow-[0_1px_5px_rgba(0,0,0,0.07)] flex items-center gap-[calc(3.4*var(--cbe-u))] active:bg-[#faf8fb] transition-colors cursor-pointer"
          >
            {/* Bank / Wallet Specific Logo */}
            <div
              style={{ width: 'calc(5.8 * var(--cbe-u))', height: 'calc(5.8 * var(--cbe-u))' }}
              className="rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-white pointer-events-none select-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.logoSrc || '/assets/cbe_recent_coin_icon.png'}
                alt=""
                className="w-full h-full object-contain pointer-events-none select-none"
                draggable={false}
              />
            </div>

            {/* Recipient Name & Account Number */}
            <div className="flex-1 min-w-0 text-left">
              <div
                style={{ fontSize: 'calc(2.45 * var(--cbe-u))', fontWeight: 700 }}
                className="text-[#18181b] uppercase tracking-wide truncate leading-tight"
              >
                {item.name}
              </div>
              <div
                style={{ fontSize: 'calc(2.4 * var(--cbe-u))', fontWeight: 400 }}
                className="text-[#27272a] mt-[calc(0.55*var(--cbe-u))] truncate leading-tight"
              >
                {item.accountNumber}
              </div>
            </div>

            {/* Right Actions: Delete Sweep Icon + Chevron */}
            <div className="flex items-center gap-[calc(3.2*var(--cbe-u))] shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onDelete(item);
                }}
                aria-label={`Remove ${item.name} from recent`}
                className="p-[calc(1*var(--cbe-u))] text-[#7c7c85] hover:text-[#dc2626] active:scale-90 transition-all cursor-pointer bg-transparent border-0 outline-none flex items-center justify-center"
              >
                {/* Trash-with-lines icon matching CBEBirr screenshot */}
                <svg
                  viewBox="0 0 24 24"
                  style={{ width: 'calc(4.0 * var(--cbe-u))', height: 'calc(4.0 * var(--cbe-u))' }}
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M9 3h6l1 1h3v2H5V4h3l1-1zm-3 5h9v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8z" />
                  <rect x="17" y="9" width="5" height="2" rx="0.6" />
                  <rect x="17" y="13" width="4" height="2" rx="0.6" />
                  <rect x="17" y="17" width="3" height="2" rx="0.6" />
                </svg>
              </button>

              <ChevronRight
                style={{ width: 'calc(3.6 * var(--cbe-u))', height: 'calc(3.6 * var(--cbe-u))' }}
                className="text-[#71717a] pointer-events-none"
                strokeWidth={2}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
