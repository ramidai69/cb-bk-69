'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import OfficialReceiptView from '@/components/OfficialReceiptView';
import OfficialDashenReceiptView from '@/components/OfficialDashenReceiptView';

export const dynamic = 'force-dynamic';

function OfficialReceiptBrandRouter() {
  const searchParams = useSearchParams();
  const isDashen = (searchParams?.get('brand') || '').toLowerCase() === 'dashen';
  return isDashen ? <OfficialDashenReceiptView /> : <OfficialReceiptView />;
}

export default function OfficialReceiptPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#6b1d6b] flex items-center justify-center text-white">Loading receipt...</div>}>
      <OfficialReceiptBrandRouter />
    </Suspense>
  );
}
