'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

interface ReceiptBadgeSwapProps {
  /** Override cycle interval in milliseconds (defaults to 10,000ms = 10s) */
  intervalMs?: number;
  /** Optional controlled state for manual preview toggling; when omitted, auto-alternates every 10s */
  controlledShowCheckmark?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Exact in-place receipt badge switcher (Splash Animation Style):
 * Preserves the exact outer size (132x132 on 720x1527), white ring, and center position
 * of the receipt header badge while alternating every 10 seconds between:
 *  - CBE Birr Plus circular logo
 *  - Solid purple circle (#8d288e) with centered white checkmark
 * using a slow circular radial splash reveal + soft outer ripple wave.
 */
export default function ReceiptBadgeSwap({
  intervalMs = 10_000,
  controlledShowCheckmark,
  className = '',
  style,
}: ReceiptBadgeSwapProps) {
  const [internalShowCheckmark, setInternalShowCheckmark] = useState<boolean>(false);

  useEffect(() => {
    if (typeof controlledShowCheckmark === 'boolean') return;
    const timer = setInterval(() => {
      setInternalShowCheckmark((prev) => !prev);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs, controlledShowCheckmark]);

  const showCheckmark =
    typeof controlledShowCheckmark === 'boolean'
      ? controlledShowCheckmark
      : internalShowCheckmark;

  return (
    <div
      style={style}
      className={`rounded-full bg-white pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      {/* Inner 117/132 circle locked strictly via absolute inset (immune to flex aspect-ratio collapse) */}
      <div className="absolute inset-[5.5%] rounded-full overflow-hidden bg-[#8d288e]">
        {/* Splash Layers: Previous face stays solid underneath (z-1) while new face splashes radially outward (z-2) */}
        <AnimatePresence initial={false} mode="sync">
          {showCheckmark ? (
            <motion.div
              key="splash-checkmark"
              initial={{
                clipPath: 'circle(0% at 50% 50%)',
                zIndex: 2,
              }}
              animate={{
                clipPath: 'circle(75% at 50% 50%)',
                zIndex: 2,
              }}
              exit={{
                clipPath: 'circle(75% at 50% 50%)',
                zIndex: 1,
                transition: { duration: 1.2 },
              }}
              transition={{
                clipPath: { duration: 1.15, ease: [0.22, 1, 0.36, 1] },
              }}
              className="absolute inset-0 rounded-full bg-[#8d288e] flex items-center justify-center overflow-hidden"
            >
              <motion.svg
                viewBox="0 0 24 24"
                initial={{ scale: 0.72, opacity: 0.6 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 1, opacity: 1, transition: { duration: 1.2 } }}
                transition={{ duration: 0.95, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                className="w-[74%] h-[74%] block pointer-events-none select-none"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4.6 12.7L9.6 17.7L19.4 7.3"
                  stroke="#ffffff"
                  strokeWidth="2.95"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </motion.svg>
            </motion.div>
          ) : (
            <motion.div
              key="splash-logo"
              initial={{
                clipPath: 'circle(0% at 50% 50%)',
                zIndex: 2,
              }}
              animate={{
                clipPath: 'circle(75% at 50% 50%)',
                zIndex: 2,
              }}
              exit={{
                clipPath: 'circle(75% at 50% 50%)',
                zIndex: 1,
                transition: { duration: 1.2 },
              }}
              transition={{
                clipPath: { duration: 1.15, ease: [0.22, 1, 0.36, 1] },
              }}
              className="absolute inset-0 rounded-full overflow-hidden bg-[#8d288e]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/screens/receipt_page.png"
                alt="CBE Birr Plus"
                style={{
                  position: 'absolute',
                  maxWidth: 'none',
                  width: `${(720 / 117) * 100}%`,
                  height: 'auto',
                  left: `${-(301 / 117) * 100}%`,
                  top: `${-(172 / 117) * 100}%`,
                }}
                className="block pointer-events-none select-none"
                draggable={false}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
